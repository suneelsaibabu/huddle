import { existsSync, readFileSync, writeFileSync } from 'node:fs';
// Test server. Chats: keeps each room's events in order, in memory. AI: see ai.mjs, on when server/.env has a Claude key.
// Start with: npm run server
import { createServer } from 'node:http';
import { randomUUID } from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { makeTalk } from './talk.mjs';
import { makeReview } from './review.mjs';
import { makeHealth } from './health.mjs';
import { inviteRoute } from './invitePage.mjs';
import { makeGoals, weeklySummary } from './statsMore.mjs';
import { monthTotals } from './ownerStats.mjs';
import { alertOwner, emailOwner, makeVideoUse, textOwner } from './videouse.mjs';
import { makeDealStats } from './dealStats.mjs';
import { makePollStats } from './pollStats.mjs';
import { makePush } from './push.mjs';
import { makeVoip } from './voip.mjs';
import { makeUsage } from './usage.mjs';
import { makeReferrals } from './referrals.mjs';
import { makeOwnerStats } from './ownerStats.mjs';
import { makeGifs } from './gifs.mjs';
import { makeMusic } from './music.mjs';
import { makeCharities, webhookSecret } from './charities.mjs';
import { confirm, hold, isPerson, isSeatKey, isSeatName, maxSeatsAtOnce, newBook, release, viewFor } from '../src/core/seatHolds.ts';

// Room for a shared doc or sheet of a few hundred rows.
const MAX_BODY = 512 * 1024;
/** A floor plan sent as a PDF can be bigger; only that one path takes it. */
const bigBodies = { '/ai/me/photo': 1024 * 1024, '/ai/hear': 3 * 1024 * 1024, '/ai/splits/receipt': 3 * 1024 * 1024, '/ai/seats/read': 6 * 1024 * 1024, '/ai/schedule/read': 6 * 1024 * 1024, '/ai/groups/send': 5 * 1024 * 1024, '/ai/files/put': 5 * 1024 * 1024 };
const MAX_EVENTS = 10_000;
const MAX_ROOMS = 200;
const MAX_SEAT_BOOKS = 5_000;

export function makeServer({ waitMs = 25_000, ai, usage, referrals, isBehindProxy = false, now = Date.now, talkHours, talkReportDays, giphyKey, gifFetcher, music: musicSetup, livekit, videoUse, ownerEmail, dataDir, webOrigins = ['http://localhost:8081'], moviesKey, spotlightFetcher, charities, liveTestPurchases = process.env.HUDDLE_TEST_PURCHASES === '1' && process.env.HUDDLE_TEST_DATA === '1', callsFree } = {}) {
  const epoch = randomUUID(); // tells phones when a restart has wiped the rooms
  const rooms = new Map();
  // CineChat rooms and private chats: see talk.mjs. Only phones with a pass from Huddle's server may join; messages last
  // `talkHours`, reported ones `talkReportDays`. AI checks reported messages; the owner decides the rest on /review.
  const knows = (pass) => !!ai?.knowsPhone?.(pass);
  const talk = makeTalk({ folder: dataDir, usage, referrals, now, waitMs, knows, keepHours: talkHours, reportDays: talkReportDays, judge: (words) => ai?.judgeTalk?.(words), checkMedia: (sent) => ai?.checkTalkMedia?.(sent), isNewPass: (pass) => (ai?.isNewPhone ? ai.isNewPhone(pass) && !(ai.isOwnerPass?.(pass)) : true), planOfPass: (pass) => ai?.planOfPhone?.(pass) ?? 'free', isVideoPaused: () => !!videoUse?.isPaused(), isOwnerPass: (pass) => !!ai?.isOwnerPass?.(pass), livekit, autoApprove: process.env.HUDDLE_AUTO_APPROVE === '1' && process.env.HUDDLE_TEST_DATA === '1', allowsTestPurchases: liveTestPurchases, callsFree, moviesKey, spotlightFetcher, charities });
  const health = makeHealth({ now });
  const goals = makeGoals({ file: dataDir && `${dataDir}/goals.json` });
  // The Monday email to the owner: checked every hour, sent once a week, only when email is set up (Resend).
  if (ownerEmail) {
    const sentFile = dataDir && `${dataDir}/weekly-sent.json`;
    let lastWeek = '';
    try { lastWeek = JSON.parse(readFileSync(sentFile, 'utf8')).week ?? ''; } catch { lastWeek = ''; }
    const weekly = setInterval(() => {
      const at = new Date(now());
      const week = at.toISOString().slice(0, 10);
      if (at.getUTCDay() !== 1 || at.getUTCHours() < 8 || lastWeek === week) return;
      lastWeek = week;
      try { writeFileSync(sentFile, JSON.stringify({ week })); } catch { /* sent again after a restart at most */ }
      const report = usage?.report(7);
      const money = ai?.aiMoney?.();
      const days = Object.entries(money?.days ?? {}).filter(([day]) => day >= new Date(now() - 7 * 86_400_000).toISOString().slice(0, 10));
      const spentAI = days.reduce((sum, [, value]) => sum + value, 0);
      const moneyIn = (report?.money ?? []).reduce((sum, one) => sum + one.cents, 0) / 100;
      const video = videoUse?.report();
      const videoLeft = video?.hasVideo ? Math.max(0, video.freeMinutes - video.minutes) : undefined;
      const warnings = [];
      if (video?.hasVideo && video.minutes >= video.freeMinutes * 0.7) warnings.push(`LiveKit: only ${videoLeft} free video minutes left this month.`);
      if (ai?.spending?.()?.outOfCreditAt) warnings.push('Claude ran out of credit: add credit in the Claude Console.');
      void ownerEmail(weeklySummary({ week, people: report?.week ?? 0, newPeople: report?.newInAll ?? 0, moneyIn, ai: spentAI,
        profit: moneyIn * 0.85 - spentAI - (14 + 99 / 12 + 11.2 / 12) / 4.3, payingNow: ai?.plusReport?.()?.payingNow ?? 0, videoLeft, warnings }));
    }, 3_600_000);
    weekly.unref?.();
  }
  const ownerStats = makeOwnerStats({ health: health.report, goals, plusReport: ai?.plusReport, isBehindProxy, password: process.env.HUDDLE_STATS_PASSWORD, usage, referrals, groups: ai?.groups, pages: ai?.pages, ads: ai?.adsReport, spending: ai?.spending, videoUse: videoUse?.report, aiMoney: ai?.aiMoney, codesSent: ai?.codesSent,
    keys: { twilio: !!process.env.TWILIO_AUTH_TOKEN, resend: !!(process.env.RESEND_API_KEY && process.env.HUDDLE_OWNER_EMAIL) },
    aiCredit: { credit: Number(process.env.HUDDLE_AI_CREDIT_USD) || 0, since: /^\d{4}-\d{2}-\d{2}$/.test(process.env.HUDDLE_AI_CREDIT_SINCE ?? '') ? process.env.HUDDLE_AI_CREDIT_SINCE : undefined } });
  const review = makeReview({ talk, isBehindProxy, dealStats: ai?.dealStats, pollStats: ai?.pollStats, spending: ai?.spending, videoUse: videoUse?.report });
  const gifs = makeGifs({ key: giphyKey, knows, now, ...(gifFetcher && { fetcher: gifFetcher }) });
  // Songs for Status, from Apple Music: off until the owner adds the MusicKit key.
  const music = makeMusic({ knows, now, ...musicSetup });
  // Who has which seat, by show or trip. Test version: kept in memory, so a restart frees every seat.
  const seatBooks = new Map();
  const bookFor = (key, isMaking) => {
    let book = seatBooks.get(key);
    if (!book && isMaking && seatBooks.size < MAX_SEAT_BOOKS) { book = newBook(); seatBooks.set(key, book); }
    return book;
  };

  const reply = (res, status, body) => {
    res.writeHead(status, { 'content-type': 'application/json' });
    res.end(JSON.stringify(body));
  };

  // The first two people in a room keep it; anyone else is turned away.
  const enter = (code, user) => {
    let room = rooms.get(code);
    if (!room) {
      if (rooms.size >= MAX_ROOMS) return null;
      room = { users: new Set(), events: [], ids: new Set(), waiting: new Set() };
      rooms.set(code, room);
    }
    if (!room.users.has(user) && room.users.size >= 2) return null;
    room.users.add(user);
    return room;
  };

  /** What was sent, or nothing after an answer that it's too long. */
  const bodyOf = async (req, res) => {
    const chunks = [];
    let size = 0;
    const pathname = new URL(req.url ?? '/', 'http://huddle').pathname;
    // A CineChat photo, clip or voice note: up to a 6.5 MB clip, in base64.
    const most = bigBodies[pathname] ?? (/^\/talk\/chats\/[\w-]{8,80}\/media$/.test(pathname) ? 9 * 1024 * 1024 : MAX_BODY);
    for await (const chunk of req) {
      size += chunk.length;
      // Too long: the rest is read and dropped, so the answer reaches the sender instead of a cut connection. Far too
      // long is cut off.
      if (size > most + 2 * 1024 * 1024) break;
      if (size <= most) chunks.push(chunk);
    }
    if (size > most) { res.setHeader('connection', 'close'); reply(res, 413, { error: 'That message is too long.' }); return undefined; }
    try { return { json: JSON.parse(Buffer.concat(chunks)) }; } catch { return { json: undefined }; }
  };

  const server = createServer(async (req, res) => {
    try {
      // Huddle on the web (the local preview, later Huddle's own web address) may call the server. Only the listed
      // addresses: sign-in is a token in the Authorization header, never a cookie, so other sites can't act for anyone.
      const origin = req.headers.origin;
      if (origin && webOrigins.includes(origin)) {
        res.setHeader('access-control-allow-origin', origin);
        res.setHeader('vary', 'Origin');
        res.setHeader('access-control-allow-headers', 'authorization, content-type, x-talk-name');
        res.setHeader('access-control-allow-methods', 'GET, POST, PUT, DELETE, OPTIONS');
        res.setHeader('access-control-max-age', '600');
        if (req.method === 'OPTIONS') { res.writeHead(204); res.end(); return; }
      }
      const url = new URL(req.url, 'http://localhost');
      // The front page just says the server is up, so a browser visit doesn't look broken.
      if ((url.pathname.startsWith('/i/') || url.pathname === '/.well-known/apple-app-site-association') && req.method === 'GET' && inviteRoute(url, res, { appStore: process.env.HUDDLE_APP_STORE_URL, playStore: process.env.HUDDLE_PLAY_STORE_URL, testFlight: process.env.HUDDLE_TESTFLIGHT_URL })) return;
      if (url.pathname === '/' && req.method === 'GET') return reply(res, 200, { ok: true, name: 'Huddle server', site: 'https://huddlechat.org' });
      // Songs for lives, from Huddle's own library: open to anyone, as phones play them without a sign-in header. Parts
      // of a file are sent when asked (Range), as iPhone's player needs.
      const songFile = /^\/live-music\/([a-z0-9-]{1,60}\.m4a)$/.exec(url.pathname);
      if (songFile && (req.method === 'GET' || req.method === 'HEAD')) {
        const file = new URL(`./music/${songFile[1]}`, import.meta.url);
        if (!existsSync(file)) return reply(res, 404, { error: 'Not found' });
        const data = readFileSync(file);
        const range = /^bytes=(\d*)-(\d*)$/.exec(String(req.headers.range ?? ''));
        const start = range && range[1] ? Math.min(Number(range[1]), data.length - 1) : 0;
        const end = range && range[2] ? Math.min(Number(range[2]), data.length - 1) : data.length - 1;
        res.writeHead(range ? 206 : 200, { 'Content-Type': 'audio/mp4', 'Accept-Ranges': 'bytes', 'Cache-Control': 'public, max-age=604800', 'Content-Length': end - start + 1,
          ...(range && { 'Content-Range': `bytes ${start}-${end}/${data.length}` }) });
        res.end(req.method === 'HEAD' ? undefined : data.subarray(start, end + 1));
        return;
      }
      if (url.pathname.startsWith('/ai/')) {
        if (!ai) return reply(res, 503, { code: 'off' });
        const body = req.method === 'POST' ? await bodyOf(req, res) : {};
        if (!body) return;
        if (req.method === 'POST' && (!body.json || typeof body.json !== 'object')) return reply(res, 400, { code: 'request' });
        // The last address in the header is the one the hosting service saw. Earlier ones can be made up.
        const forwarded = isBehindProxy ? String(req.headers['x-forwarded-for'] ?? '').split(',').pop().trim() : '';
        const askedAt = Date.now();
        const answer = await ai({
          method: req.method, path: url.pathname.slice(4), body: body.json ?? {},
          token: req.headers.authorization?.match(/^Bearer (\S+)$/)?.[1], address: forwarded || req.socket.remoteAddress,
        });
        health.seen(Date.now() - askedAt, answer.status);
        // Refusals are logged while testing, to see why something didn't load.
        if (process.env.HUDDLE_NO_LIMITS === '1') console.log(`AI ${req.method} ${req.url} → ${answer.status} ${answer.body?.code ?? ''}`);
        if (url.pathname === '/ai/account/delete' && answer.status === 200) talk.forget(req.headers.authorization?.match(/^Bearer (\S+)$/)?.[1] ?? '');
        return reply(res, answer.status, answer.body);
      }
      const seats = url.pathname.match(/^\/seats\/(.+?)(?:\/(hold|release|book))?$/);
      if (seats) {
        const [, key, action] = seats;
        if (!isSeatKey(key)) return reply(res, 400, { error: 'Bad request' });
        if (req.method === 'GET' && !action) {
          const by = url.searchParams.get('by');
          if (!isPerson(by)) return reply(res, 400, { error: 'Bad request' });
          const book = bookFor(key, false);
          return reply(res, 200, book ? viewFor(book, by, now()) : { taken: [], mine: [], booked: [] });
        }
        if (req.method !== 'POST' || !action) return reply(res, 405, { error: 'Not allowed' });
        const body = await bodyOf(req, res);
        if (!body) return;
        const { by, seats: wanted } = body.json ?? {};
        if (!isPerson(by)) return reply(res, 400, { error: 'Bad request' });
        const book = bookFor(key, action === 'hold');
        if (!book) return reply(res, action === 'hold' ? 507 : 200, action === 'hold' ? { error: 'Too many shows right now.' } : { taken: [], mine: [], booked: [] });
        if (action === 'hold') {
          if (!Array.isArray(wanted) || !wanted.length || wanted.length > maxSeatsAtOnce || !wanted.every(isSeatName)) return reply(res, 400, { error: 'Bad request' });
          const held = hold(book, wanted, by, now());
          return reply(res, held.ok ? 200 : 409, held.ok ? held.view : { gone: held.gone, ...held.view });
        }
        if (action === 'release') { release(book, by); return reply(res, 200, viewFor(book, by, now())); }
        const booked = confirm(book, by, now());
        return reply(res, booked.ok ? 200 : 409, { ...viewFor(book, by, now()), ...(!booked.ok && { expired: true }) });
      }
      // The charity partner's message that a gift went through, sent to a secret address only it knows.
      const partnerGift = url.pathname.match(/^\/charity\/every-org\/([a-f0-9]{48})$/);
      if (partnerGift && req.method === 'POST') {
        if (!talk.isCharityPartnerAddress?.(partnerGift[1])) return reply(res, 404, { error: 'Not found' });
        const body = await bodyOf(req, res);
        if (!body) return;
        return reply(res, 200, { ok: true, result: talk.confirmCharityGift?.(body.json) ?? 'ignored' });
      }
      if (url.pathname.startsWith('/talk/') && await talk(req, res, url, { bodyOf, reply })) return;
      if ((url.pathname === '/stats' || url.pathname === '/stats/goals') && await ownerStats(req, res, url, { reply })) return;
      if (url.pathname.startsWith('/review') && await review(req, res, url, { bodyOf, reply })) return;
      if (url.pathname === '/gifs' && await gifs(req, res, url, { reply })) return;
      if (url.pathname.startsWith('/music/') && await music(req, res, url, { reply })) return;
      const code = url.pathname.match(/^\/rooms\/([a-z0-9-]{4,40})\/events$/)?.[1];
      if (!code) return reply(res, 404, { error: 'Not found' });

      if (req.method === 'GET') {
        const user = url.searchParams.get('user');
        const after = Number(url.searchParams.get('after') ?? 0);
        if (!user || !Number.isInteger(after) || after < 0) return reply(res, 400, { error: 'Bad request' });
        const room = enter(code, user);
        if (!room) return reply(res, 403, { error: 'This room is full.' });
        const answer = () => reply(res, 200, { epoch, next: room.events.length, events: room.events.slice(after) });
        if (url.searchParams.get('wait') !== '1' || after !== room.events.length) return answer();
        const finish = () => {
          clearTimeout(timer);
          room.waiting.delete(finish);
          if (!res.destroyed) answer();
        };
        const timer = setTimeout(finish, waitMs);
        room.waiting.add(finish);
        res.on('close', () => { clearTimeout(timer); room.waiting.delete(finish); });
        return;
      }

      if (req.method === 'POST') {
        const body = await bodyOf(req, res);
        if (!body) return;
        const event = body.json;
        if (typeof event?.id !== 'string' || typeof event.sender !== 'string' || !event.event) {
          return reply(res, 400, { error: 'Bad request' });
        }
        const room = enter(code, event.sender);
        if (!room) return reply(res, 403, { error: 'This room is full.' });
        if (!room.ids.has(event.id)) {
          if (room.events.length >= MAX_EVENTS) return reply(res, 507, { error: 'This room has reached its limit.' });
          room.ids.add(event.id);
          room.events.push(event);
          for (const finish of [...room.waiting]) finish();
        }
        return reply(res, 200, {});
      }
      reply(res, 405, { error: 'Not allowed' });
    } catch {
      if (!res.headersSent) reply(res, 500, { error: 'Server error' });
    }
  });
  // Coins and earnings are written to disk as the server stops, so nothing is lost.
  server.on('close', () => talk.save?.());
  return server;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const port = Number(process.env.PORT ?? 8787);
  const host = process.env.HOST ?? '127.0.0.1'; // HOST=0.0.0.0 lets phones on your Wi-Fi connect
  const { ANTHROPIC_API_KEY, OPENAI_API_KEY, GOOGLE_PLACES_KEY, TICKETMASTER_KEY, TMDB_API_KEY, GOOGLE_SEARCH_KEY, GOOGLE_SEARCH_ID, HUDDLE_AI_DAILY_USD, HUDDLE_TEST_PURCHASES, HUDDLE_BEHIND_PROXY, HUDDLE_AI_FILE, HUDDLE_NO_LIMITS } = process.env;
  // HUDDLE_TEST_DATA=1 only on the Mac: pretend businesses, codes shown on screen, made-up charities, free test purchases
  // and instant approvals. The real server leaves it out, so none of that exists there.
  const testData = process.env.HUDDLE_TEST_DATA === '1';
  let ai;
  const usage = makeUsage({ file: fileURLToPath(new URL('./data/usage.json', import.meta.url)) });
  const referrals = makeReferrals({ file: fileURLToPath(new URL('./data/referrals.json', import.meta.url)) });
  if (ANTHROPIC_API_KEY) {
    const { businesses } = testData ? await (await import('./pretend-businesses.mjs')).startPretendBusinesses() : { businesses: {} };
    const [{ default: Anthropic }, { makeAI }, { makeEar }] = await Promise.all([import('@anthropic-ai/sdk'), import('./ai.mjs'), import('./hear.mjs')]);
    ai = makeAI({
      claude: new Anthropic({ timeout: 60_000, maxRetries: 1 }), livekit: { url: process.env.LIVEKIT_URL, key: process.env.LIVEKIT_API_KEY, secret: process.env.LIVEKIT_API_SECRET }, hear: OPENAI_API_KEY ? makeEar({ key: OPENAI_API_KEY }) : undefined, placesKey: GOOGLE_PLACES_KEY, eventsKey: TICKETMASTER_KEY, moviesKey: TMDB_API_KEY, imageSearch: GOOGLE_SEARCH_KEY && GOOGLE_SEARCH_ID ? { key: GOOGLE_SEARCH_KEY, id: GOOGLE_SEARCH_ID } : undefined, businesses, dailyDollars: Number(HUDDLE_AI_DAILY_USD || 2), trialDays: Number(process.env.HUDDLE_PLUS_TRIAL_DAYS ?? 15),
      allowsTestPurchases: HUDDLE_TEST_PURCHASES === '1' && testData, noLimits: HUDDLE_NO_LIMITS === '1', ownerPhones: (process.env.HUDDLE_OWNER_PHONES ?? '').split(',').map((phone) => phone.trim()).filter(Boolean), testerPhones: (process.env.HUDDLE_TESTER_PHONES ?? '').split(',').map((phone) => phone.trim()).filter(Boolean), teamDollars: Number(process.env.HUDDLE_TEAM_DAILY_USD || HUDDLE_AI_DAILY_USD || 2), testData, file: HUDDLE_AI_FILE || fileURLToPath(new URL('./data/ai.json', import.meta.url)),
      usage, referrals,
      dealStats: makeDealStats({ file: fileURLToPath(new URL('./data/deal-stats.json', import.meta.url)) }),
      pollStats: makePollStats({ file: fileURLToPath(new URL('./data/poll-stats.json', import.meta.url)) }),
      push: makePush({ file: fileURLToPath(new URL('./data/push.json', import.meta.url)) }),
      voip: makeVoip({ file: fileURLToPath(new URL('./data/voip.json', import.meta.url)), keyID: process.env.APNS_KEY_ID, teamID: process.env.APNS_TEAM_ID, keyFile: process.env.APNS_KEY_FILE, topic: process.env.APNS_TOPIC }),
      adsFile: fileURLToPath(new URL('./data/ads.json', import.meta.url)),
      pagesFile: fileURLToPath(new URL('./data/pages.json', import.meta.url)),
      groupsFile: fileURLToPath(new URL('./data/groups.json', import.meta.url)),
      friendsFile: fileURLToPath(new URL('./data/friends.json', import.meta.url)),
      callsFile: fileURLToPath(new URL('./data/calls.json', import.meta.url)),
      twilio: { accountSid: process.env.TWILIO_ACCOUNT_SID, authToken: process.env.TWILIO_AUTH_TOKEN, serviceSid: process.env.TWILIO_VERIFY_SID },
      filesFolder: fileURLToPath(new URL('./data/files', import.meta.url)),
    });
  }
  // How long movie talk keeps messages, and reported ones, can be changed in server/.env.
  makeServer({ ai, usage, referrals, isBehindProxy: HUDDLE_BEHIND_PROXY === '1', talkHours: process.env.HUDDLE_TALK_HOURS, talkReportDays: process.env.HUDDLE_TALK_REPORT_DAYS, giphyKey: process.env.GIPHY_API_KEY, moviesKey: process.env.TMDB_API_KEY,
    music: { keyId: process.env.APPLE_MUSIC_KEY_ID, teamId: process.env.APPLE_TEAM_ID, keyFile: process.env.APPLE_MUSIC_KEY_FILE, onPosts: process.env.HUDDLE_MUSIC_ON_POSTS !== '0', log: console.log },
    livekit: { url: process.env.LIVEKIT_URL, key: process.env.LIVEKIT_API_KEY, secret: process.env.LIVEKIT_API_SECRET },
    dataDir: fileURLToPath(new URL('./data', import.meta.url)),
    ...(process.env.RESEND_API_KEY && process.env.HUDDLE_OWNER_EMAIL && { ownerEmail: emailOwner({ key: process.env.RESEND_API_KEY, to: process.env.HUDDLE_OWNER_EMAIL, from: process.env.RESEND_FROM || undefined, log: () => {} }) }),
    // Video minutes, counted so the owner gets a text at 70% and 90% of LiveKit's free minutes.
    webOrigins: (process.env.HUDDLE_WEB_ORIGINS || 'http://localhost:8081').split(',').map((origin) => origin.trim()).filter(Boolean),
    videoUse: makeVideoUse({ livekit: { url: process.env.LIVEKIT_URL, key: process.env.LIVEKIT_API_KEY, secret: process.env.LIVEKIT_API_SECRET },
      freeMinutes: Number(process.env.LIVEKIT_FREE_MINUTES || 5000), file: fileURLToPath(new URL('./data/video-use.json', import.meta.url)),
      // Email (Resend) when RESEND_API_KEY and HUDDLE_OWNER_EMAIL are set; a text too once Twilio has a number (TWILIO_FROM).
      alert: alertOwner(
        emailOwner({ key: process.env.RESEND_API_KEY, to: process.env.HUDDLE_OWNER_EMAIL, from: process.env.RESEND_FROM || undefined, log: () => {} }),
        textOwner({ accountSid: process.env.TWILIO_ACCOUNT_SID, authToken: process.env.TWILIO_AUTH_TOKEN, from: process.env.TWILIO_FROM,
          to: (process.env.HUDDLE_OWNER_PHONES ?? '').split(',').map((phone) => phone.trim()).filter(Boolean) })) }),
    charities: makeCharities({ key: process.env.EVERY_ORG_KEY, webhookToken: process.env.EVERY_ORG_WEBHOOK_TOKEN, isStaging: process.env.EVERY_ORG_STAGING === '1', allowsTest: testData,
      secret: webhookSecret(fileURLToPath(new URL('./data/charity-webhook-secret', import.meta.url))) }) }).listen(port, host, () => {
    console.log(`Huddle test server on http://${host}:${port}`);
    console.log(`Charity lives: ${process.env.EVERY_ORG_KEY ? `Every.org${process.env.EVERY_ORG_STAGING === '1' ? ' staging (test cards, no money moves)' : ''}, gifts confirmed ${process.env.EVERY_ORG_WEBHOOK_TOKEN ? 'by webhook (address on the review page)' : 'only after EVERY_ORG_WEBHOOK_TOKEN is set'}` : 'test mode, no EVERY_ORG_KEY'}.`);
    console.log(`CineChat reports: open http://localhost:${port}/review on this computer. GIF search: ${process.env.GIPHY_API_KEY ? 'on' : 'off, no GIPHY_API_KEY'}. Songs: ${process.env.APPLE_MUSIC_KEY_ID && process.env.APPLE_TEAM_ID && process.env.APPLE_MUSIC_KEY_FILE ? 'on' : 'off, no APPLE_MUSIC_KEY_ID, APPLE_TEAM_ID and APPLE_MUSIC_KEY_FILE'}. Live video: ${process.env.LIVEKIT_API_SECRET ? 'on' : 'off, no LIVEKIT_URL, LIVEKIT_API_KEY and LIVEKIT_API_SECRET'}. Owner alerts: ${process.env.RESEND_API_KEY && process.env.HUDDLE_OWNER_EMAIL ? 'email on' : 'email off, no RESEND_API_KEY and HUDDLE_OWNER_EMAIL'}.`);
    console.log(ai ? `Huddle AI is on, up to $${Number(HUDDLE_AI_DAILY_USD || 2)} a day. Real places: ${GOOGLE_PLACES_KEY ? 'on' : 'off, no Google key'}. Real events: ${TICKETMASTER_KEY ? 'on' : 'off, no Ticketmaster key'}. Movie posters and trailers from TMDB: ${TMDB_API_KEY ? 'on' : 'off, no TMDB key'}. Google image search: ${GOOGLE_SEARCH_KEY && GOOGLE_SEARCH_ID ? 'on' : 'off, no GOOGLE_SEARCH_KEY and GOOGLE_SEARCH_ID'}. Clear voice-to-text: ${OPENAI_API_KEY ? 'on' : 'off, no OpenAI key'}. Test data: ${testData ? 'on (pretend businesses, on-screen codes)' : 'off'}.${HUDDLE_NO_LIMITS === '1' ? ' Testing (HUDDLE_NO_LIMITS=1): no answer limits, no daily dollar limit, test purchases on.' : ''}` : 'Huddle AI is off: server/.env has no ANTHROPIC_API_KEY.');
  });
}
