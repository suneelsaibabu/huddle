// Going live, for Live Connect and Star Live: approved providers go online for one-to-one calls or a group live,
// and approved stars go on a group live. A person connecting in a topic is matched with an online provider who isn't
// on another call. Either side can skip or end; either can report or block the other.
//
// Video itself goes through LiveKit. This server only says who may join which room, with a short-lived pass (a token)
// signed with LIVEKIT_API_SECRET. Without LIVEKIT_URL, LIVEKIT_API_KEY and LIVEKIT_API_SECRET in server/.env, calls
// still match, skip and end, and the phone says video isn't set up. Test version: kept in memory.
import { productOf } from './catalog.mjs';
import { createHmac, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join as joinPath } from 'node:path';
import { liveFilterIds } from '../src/core/liveStage.ts';
import { offApp } from '../src/core/dating.ts';
import { charityProblem, donationProblem } from '../src/core/charity.ts';
import { makeCharities } from './charities.mjs';
import { callExtension, callsAreFree, coinPacks, giftOf, hostDays, hostEarns, skipPack, isPlanItem, planDays, priceOf, purchaseProblem, walletOf } from '../src/core/livePlans.ts';

const CHAT_LENGTH = 150;
const CHAT_KEEP = 300;
/** A live's comments and join notes, newest last, numbered so phones ask only for what's new. */
const newChat = () => ({ lines: [], seq: 0, pinned: undefined, lastBy: new Map(), hiddenFor: new Map(), hiddenIds: [] });
const addLine = (chat, line) => {
  const one = { id: randomUUID(), seq: ++chat.seq, ...line };
  chat.lines.push(one);
  if (chat.lines.length > CHAT_KEEP) chat.lines.shift();
  return one;
};
const lineView = ({ id, seq, kind, from, name, text, isHost, gift, amount }) => ({ id, seq, kind, from, name, ...(text && { text }), ...(isHost && { isHost }), ...(gift && { gift }), ...(amount && { amount }) });
/** Private lives: the prices a host can pick, the longest countdown, the free look for newcomers, and who's a top fan. */
export const privatePrices = [10, 20, 50, 100, 200, 500];
const previewMs = 30_000, topFanCoins = 100, mostCountdownMinutes = 60;
const ONLINE_MS = 60_000; // an online provider who hasn't checked in for a minute is gone
const CALL_MS = 2 * 3_600_000; // a call is closed after two hours whatever happens
const TOKEN_MS = 2 * 3_600_000;
const PENDING_MS = 24 * 3_600_000; // a gift started on the partner's page is matched for a day
const PENDING_KEEP = 20_000;
const donationMostConfirmed = 100_000; // the partner may take more than Huddle offers; beyond this, someone checks
const topics = ['motivation', 'friendship', 'travel', 'general', 'love', 'fitness'];

const base64url = (value) => Buffer.from(typeof value === 'string' ? value : JSON.stringify(value)).toString('base64url');

/** A LiveKit pass to one room, as LiveKit expects it: a JWT signed with the API secret. */
export function liveKitToken({ key, secret, room, identity, name, canPublish, now }) {
  const at = Math.floor(now / 1000);
  const body = { iss: key, sub: identity, name, nbf: at - 10, exp: at + TOKEN_MS / 1000,
    video: { room, roomJoin: true, canPublish, canSubscribe: true, canPublishData: true } };
  const unsigned = `${base64url({ alg: 'HS256', typ: 'JWT' })}.${base64url(body)}`;
  return `${unsigned}.${createHmac('sha256', secret).update(unsigned).digest('base64url')}`;
}

/**
 * The going-live part of the talk server. It needs, from talk.mjs: each person's sign-up, whether one blocked the
 * other, the block list to add to, and the strike rule (24 hours, then a week) for someone reported and found at fault.
 */
export function makeGoLive({ now = Date.now, usage, referrals, applicationOf, blocks, block, isBlocked, livekit = {}, allowsTestPurchases = false, callsFree = callsAreFree, folder, charities = makeCharities({ now }) }) {
  /** Each person's trial, plan, coins and purchases, by id. */
  const wallets = new Map();
  // When each host first went live: their 15 free days count from then. Kept on disk, so a restart or a reinstall
  // doesn't start them again.
  const hostFile = folder && joinPath(folder, 'hosts.json');
  const hostSince = new Map();
  try { if (hostFile && existsSync(hostFile)) for (const [id, at] of Object.entries(JSON.parse(readFileSync(hostFile, 'utf8')))) if (Number.isFinite(at)) hostSince.set(id, at); } catch { /* starts empty */ }
  const saveHosts = () => {
    if (!hostFile) return;
    try { mkdirSync(folder, { recursive: true }); writeFileSync(hostFile, JSON.stringify(Object.fromEntries(hostSince))); } catch { /* tried again at the next change */ }
  };
  const hostView = (id) => hostDays(hostSince.get(id), now());
  const recordOf = (id) => { let one = wallets.get(id); if (!one) { one = { coins: 0, skips: [], history: [] }; wallets.set(id, one); } return one; };
  // Coins, earnings and purchases are kept on disk, so a restart or an update never loses a host's earnings. Written
  // every 20 seconds when something changed, and when the server stops.
  const walletFile = folder && joinPath(folder, 'wallets.json');
  try { if (walletFile && existsSync(walletFile)) for (const [id, one] of Object.entries(JSON.parse(readFileSync(walletFile, 'utf8')))) if (one && typeof one === 'object') wallets.set(id, one); } catch { /* starts empty */ }
  let lastSaved = walletFile ? JSON.stringify(Object.fromEntries(wallets)) : '';
  const saveWallets = () => {
    if (!walletFile) return;
    const now = JSON.stringify(Object.fromEntries(wallets));
    if (now === lastSaved) return;
    try { mkdirSync(folder, { recursive: true }); writeFileSync(walletFile, now); lastSaved = now; } catch { /* tried again soon */ }
  };
  if (walletFile) { setInterval(saveWallets, 20_000).unref(); process.once('SIGTERM', () => { saveWallets(); process.exit(0); }); }
  const countryOf = (value) => (typeof value === 'string' && /^[A-Z]{2}$/.test(value) ? value : undefined);
  // Songs and filters on a live. The host picks them; each viewer's phone plays the song itself, timed to the host, and
  // draws the filter over the video. Only songs from Huddle's own library (server/music), which are free to use.
  const library = (() => { try { return JSON.parse(readFileSync(new URL('./music/library.json', import.meta.url), 'utf8')).songs ?? []; } catch { return []; } })();
  const liveFilters = liveFilterIds;
  // The host's songs play one after another, then round again. `songAt` is when the first started; older apps get
  // the song playing now and when it started, so they stay in step too.
  const songView = (song) => ({ id: song.id, title: song.title, seconds: song.seconds, url: `/live-music/${song.file}` });
  const stageView = (host) => {
    const stage = host?.stage;
    const ids = stage?.songs ?? (stage?.song ? [stage.song] : []);
    const playlist = ids.map((id) => library.find((one) => one.id === id)).filter(Boolean);
    const total = playlist.reduce((sum, one) => sum + one.seconds, 0);
    let song = playlist[0], songAt = stage?.songAt ?? 0;
    if (total > 0) {
      const round = Math.floor(Math.max(0, now() - songAt) / 1000 / total);
      let into = Math.max(0, now() - songAt) / 1000 - round * total;
      let started = songAt + round * total * 1000;
      for (const one of playlist) { if (into < one.seconds) { song = one; break; } into -= one.seconds; started += one.seconds * 1000; }
      songAt = started;
    }
    return { song: song ? songView(song) : null, playlist: playlist.map(songView), playlistAt: stage?.songAt ?? 0, isOn: !!stage?.isOn && !!song,
      volume: stage?.volume ?? 0.7, songAt, filter: stage?.filter ?? 'none', now: now() };
  };
  /** The language a live is in, as a short code such as te or hi, picked by the host. */
  const languageOf = (value) => (typeof value === 'string' && /^[a-z]{2,3}$/.test(value) ? value : undefined);
  /** Providers online for Live Connect, by id. */
  const connectOnline = new Map();
  /** Stars and providers on a group live, by id. Star Live lists the stars. */
  const groupLives = new Map();
  /** One-to-one calls, by id: the provider, the person who connected, the topic and when it started. */
  const calls = new Map();
  /** Reports from calls, for the review page. */
  const reports = [];
  const lastNames = new Map();
  /** Each host's charity lives, all time: how many, and how much was raised. */
  const charityTotals = new Map();
  /** A live's charity as everyone sees it: the charity, the goal, what's raised, and the biggest donors who gave their name. */
  /** Gifts a fan started on the partner's page, by Huddle's id for each, until the partner says it went through. */
  const pendingGifts = new Map();
  /** The partner's ids for gifts already counted, so one can't be counted twice. */
  const countedCharges = new Set();
  /**
   * A private live, as one person sees it. The host picks a price and when it starts; until then it's free. After
   * that, people who paid once for this live, top fans (100+ coins in gifts) and the host watch; someone who arrives
   * after it went private gets a 30-second free preview, once; everyone else sees it blurred. Off again: free for all.
   */
  const privateView = (host, me) => {
    const lock = host?.private;
    if (!lock) return null;
    const isPaid = host.paid?.has(me) ?? false;
    const isFree = me === host.id || (host.gifters?.get(me)?.coins ?? 0) >= topFanCoins;
    const first = host.firstSeen?.get(me);
    const previewLeft = first !== undefined && first >= lock.at && !isPaid && !isFree ? Math.max(0, first + previewMs - now()) : 0;
    return { price: lock.price, startsIn: Math.max(0, lock.at - now()), isOn: now() >= lock.at, isPaid, isFree, previewLeft,
      ...(me === host.id && { paidCount: host.paid?.size ?? 0, earned: lock.earned ?? 0 }) };
  };
  const charityView = (host) => {
    const one = host?.charity;
    const charity = one?.info;
    if (!charity) return null;
    return { id: charity.id, name: charity.name, cause: charity.cause ?? null, country: charity.country, ein: charity.ein ?? null, logo: charity.logo ?? null, website: charity.website ?? null,
      goal: one.goal ?? null, why: one.why ?? null, raised: one.raised, donors: one.donors.size,
      isPaused: one.isPaused, isTest: charities.isTest, partner: charities.partner ?? null, isStaging: charities.isStaging,
      topDonors: [...one.donors.values()].filter((donor) => !donor.isAnonymous).sort((a, b) => b.amount - a.amount).slice(0, 3).map(({ name, amount }) => ({ name, amount })) };
  };
  const hasVideo = !!(livekit.url && livekit.key && livekit.secret);
  const fresh = (one) => one && now() - one.seenAt < ONLINE_MS;
  const callOf = (id) => {
    const call = [...calls.values()].find((one) => !one.endedAt && (one.provider === id || one.user === id) && now() - one.startedAt < CALL_MS);
    // A call ends when its time is up: 5 minutes on the free trial, longer with coins, no limit with Plus.
    if (call && call.endsAt && now() >= call.endsAt) { endCall(call, 'time'); return undefined; }
    return call;
  };
  const passFor = (room, identity, name, canPublish) => (hasVideo
    ? { url: livekit.url, token: liveKitToken({ key: livekit.key, secret: livekit.secret, room, identity, name, canPublish, now: now() }) } : undefined);
  /** What one side of a call sees of it: the other person's public profile, the room and its pass. */
  const viewOf = (call, me) => {
    const other = call.provider === me ? call.user : call.provider;
    const profile = call.provider === me ? { name: call.userName } : publicProfile(applicationOf(call.provider));
    return { id: call.id, topic: call.topic, startedAt: call.startedAt, endsAt: call.endsAt, isProvider: call.provider === me, other: { id: other, ...profile }, gifts: (call.gifts ?? []).slice(-5), video: passFor(call.room, me, call.provider === me ? profileName(me) : call.userName, true) };
  };
  const profileName = (id) => applicationOf(id)?.name ?? 'Provider';
  const publicProfile = (application) => application && { name: application.name, bio: application.bio, topics: application.topics, languages: application.languages,
    country: application.country, kind: application.kind, knownFor: application.knownFor, isOfficial: application.status === 'approved' };
  const endCall = (call, how) => { if (!call.endedAt) { call.endedAt = now(); call.how = how; } };

  /** Adds a gift to a live's charity: its total, the donor, a line in the chat, and the host's all-time total. */
  const countGift = (host, { from, name, isAnonymous, amount }) => {
    const donor = host.charity.donors.get(from) ?? { name, amount: 0, isAnonymous };
    donor.amount += amount; donor.name = name; donor.isAnonymous = isAnonymous;
    host.charity.donors.set(from, donor);
    host.charity.raised += amount;
    host.charity.count += 1;
    addLine(host.chat, { kind: 'donation', from: isAnonymous ? 'someone' : from, name, amount });
  };
  const addToTotals = (hostId, amount) => {
    const totals = charityTotals.get(hostId) ?? { raised: 0, lives: 1 };
    totals.raised = Math.round((totals.raised + amount) * 100) / 100;
    charityTotals.set(hostId, totals);
  };
  /**
   * The partner's message that a gift went through. It counts once, only if it matches a gift Huddle started, and
   * only for what the partner says was given. A gift after the live ended still counts toward the host's total.
   */
  const confirmGift = (message) => {
    const gift = typeof message?.partnerDonationId === 'string' ? pendingGifts.get(message.partnerDonationId) : undefined;
    const charge = typeof message?.chargeId === 'string' ? message.chargeId.slice(0, 120) : '';
    const amount = Math.round(Number(message?.amount) * 100) / 100;
    if (!gift || !charge || countedCharges.has(charge)) return 'ignored';
    if (message.currency && String(message.currency).toUpperCase() !== 'USD') return 'ignored';
    if (!Number.isFinite(amount) || amount <= 0 || amount > donationMostConfirmed) return 'ignored';
    const host = groupLives.get(gift.hostId);
    if (host?.charity && message.toNonprofit?.slug && host.charity.info?.slug && message.toNonprofit.slug !== host.charity.info.slug) return 'ignored';
    countedCharges.add(charge);
    pendingGifts.delete(message.partnerDonationId);
    if (host?.charity && host.startedAt === gift.startedAt) countGift(host, { ...gift, amount });
    addToTotals(gift.hostId, amount);
    return 'counted';
  };

  /** Answers /talk/live/... and /talk/connect/... for going live and calls, and says whether it did. */
  const handle = async (path, req, res, me, name, { bodyOf, reply, pass }) => {
    // Going live or online, sent every 20 seconds to stay listed. Anyone signed in can go live to an audience (only
    // the host on video, like Instagram Live). Taking one-to-one calls needs an approved provider: ID checked, 18+.
    if (path === 'live/online' && req.method === 'POST') {
      const body = await bodyOf(req, res);
      if (!body) return true;
      const application = applicationOf(me);
      const approved = application?.status === 'approved' ? application : undefined;
      if (isBlocked(me)) { reply(res, 403, { error: 'blocked' }); return true; }
      // One-to-one calls when asked for, or by default for an approved provider; otherwise a live to an audience.
      const mode = body.json?.mode === 'call' || (!body.json?.mode && approved?.kind === 'connect') ? 'call' : 'group';
      if (mode === 'call' && approved?.kind !== 'connect') { reply(res, 403, { error: 'Taking one-to-one calls needs an ID check first.' }); return true; }
      if (!approved && !name) { reply(res, 400, { error: 'Set your name in your profile first.' }); return true; }
      // A blue tick for an approved star; the Official badge for an approved provider; else a person going live.
      const kind = approved?.kind ?? 'creator';
      const topic = topics.includes(body.json?.topic) && (!approved?.topics?.length || approved.topics.includes(body.json.topic)) ? body.json.topic
        : mode === 'call' ? approved.topics[0] : undefined;
      const title = String(body.json?.title ?? '').replace(/[\p{Cc}\p{Cf}]/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 80);
      const place = mode === 'group' ? groupLives : connectOnline;
      const other = mode === 'group' ? connectOnline : groupLives;
      other.delete(me);
      const before = place.get(me);
      // A charity live: picked from the list when the live starts, and fixed after that, so the goal can't be moved.
      let charity = mode === 'group' ? before?.charity : undefined;
      if (mode === 'group' && !before && body.json?.charity) {
        const asked = { charity: body.json.charity.charity, goal: body.json.charity.goal ?? undefined, why: typeof body.json.charity.why === 'string' ? body.json.charity.why.replace(/[\p{Cc}\p{Cf}]/gu, ' ').replace(/\s+/g, ' ').trim() || undefined : undefined };
        const country = countryOf(body.json?.country) ?? approved?.country;
        if (!charities.servesHost(country)) { reply(res, 400, { error: 'Charity lives are coming soon in your country.' }); return true; }
        let found;
        try { found = await charities.find(asked.charity); } catch { reply(res, 503, { error: 'Couldn’t check the charity. Try again.' }); return true; }
        const problem = charityProblem(asked, found) ?? (asked.why && offApp.test(asked.why) ? 'Leave out phone numbers, links and other apps.' : undefined);
        if (problem) { reply(res, 400, { error: problem }); return true; }
        charity = { ...asked, info: found, raised: 0, donors: new Map(), count: 0, isPaused: false };
        const totals = charityTotals.get(me) ?? { raised: 0, lives: 0 };
        totals.lives += 1;
        charityTotals.set(me, totals);
      }
      if (!place.get(me)) usage?.record(me, { quiet: true, events: { liveStart: 1, ...(kind === 'star' && { starLive: 1 }) } });
      lastNames.set(me, approved?.name ?? name);
      if (!hostSince.has(me)) { hostSince.set(me, now()); saveHosts(); }
      place.set(me, { id: me, name: approved?.name ?? name, kind, isVerified: !!approved, topic, gender: approved?.hidesGender ? undefined : approved?.gender, mode,
        // A live to an audience shows in Reels by its country and language; one-to-one calls keep the checked country.
        country: mode === 'group' ? countryOf(body.json?.country) ?? approved?.country ?? before?.country : approved?.country,
        language: mode === 'group' ? languageOf(body.json?.language) ?? before?.language : undefined, title: title || before?.title || '',
        startedAt: before?.startedAt ?? now(), seenAt: now(), viewers: before?.viewers ?? new Map(), chat: before?.chat ?? newChat(), stage: before?.stage, gifters: before?.gifters ?? new Map(), earned: before?.earned ?? 0, charity,
        private: before?.private, paid: before?.paid ?? new Set(), firstSeen: before?.firstSeen ?? new Map() });
      const call = callOf(me);
      reply(res, 200, { online: { id: me, mode, topic, title: place.get(me).title, startedAt: place.get(me).startedAt, earned: place.get(me).earned, charity: charityView(place.get(me)), private: privateView(place.get(me), me) },
        call: call ? viewOf(call, me) : null, video: mode === 'group' ? passFor(`group-${me}`, me, approved?.name ?? name, true) ?? null : null, hasVideo });
      return true;
    }
    // The songs a host can add, and the host changing the song, its on/off and volume, or the filter.
    // A host's free days: not started until their first live, then counted down from 15.
    if (path === 'live/host' && req.method === 'GET') { reply(res, 200, { host: hostView(me) }); return true; }
    if (path === 'live/music' && req.method === 'GET') {
      reply(res, 200, { songs: library.map(({ id, title, mood, seconds, file }) => ({ id, title, mood, seconds, url: `/live-music/${file}` })), filters: liveFilters });
      return true;
    }
    // What's playing on a live and its filter, asked every few seconds by viewers.
    const stageOf = /^live\/stage\/([\w-]{1,80})$/.exec(path);
    if (stageOf && req.method === 'GET') {
      const host = groupLives.get(stageOf[1]);
      if (!fresh(host) || blocks(host.id, me) || blocks(me, host.id)) { reply(res, 404, { error: 'This live has ended.' }); return true; }
      reply(res, 200, { stage: stageView(host) });
      return true;
    }
    if (path === 'live/stage' && req.method === 'POST') {
      const body = await bodyOf(req, res);
      if (!body) return true;
      const host = groupLives.get(me);
      if (!fresh(host)) { reply(res, 404, { error: 'You’re not live.' }); return true; }
      const before = host.stage ?? { volume: 0.7, filter: 'none', isOn: false, songAt: 0 };
      const asked = body.json ?? {};
      // Up to 4 songs, in the order picked; one song (older apps) is a list of one.
      const beforeSongs = before.songs ?? (before.song ? [before.song] : []);
      const songs = Array.isArray(asked.songs) ? [...new Set(asked.songs.filter((id) => library.some((one) => one.id === id)))].slice(0, 4)
        : asked.song === null ? [] : library.some((one) => one.id === asked.song) ? [asked.song] : beforeSongs;
      const song = songs[0];
      const isOn = typeof asked.isOn === 'boolean' ? asked.isOn && !!song : before.isOn && !!song;
      const volume = Number.isFinite(asked.volume) ? Math.max(0, Math.min(1, asked.volume)) : before.volume;
      const filter = liveFilters.includes(asked.filter) ? asked.filter : before.filter;
      // A new song, or turning it on, starts it from the beginning for everyone.
      // New songs start from the beginning. Off pauses them for everyone; on again goes on from the same place.
      const isNewSongs = songs.join(',') !== beforeSongs.join(',');
      const pausedFor = isNewSongs ? undefined : !isOn && before.isOn ? now() - before.songAt : before.pausedFor;
      const songAt = isNewSongs ? now() : isOn && !before.isOn ? now() - (before.pausedFor ?? 0) : before.songAt;
      host.stage = { songs, isOn, volume, filter, songAt, ...(pausedFor !== undefined && !isOn && { pausedFor }) };
      reply(res, 200, { stage: stageView(host) });
      return true;
    }
    if (path === 'live/offline' && req.method === 'POST') {
      connectOnline.delete(me);
      groupLives.delete(me);
      const call = callOf(me);
      if (call) endCall(call, 'offline');
      reply(res, 200, {});
      return true;
    }

    // The call someone is on, if any: how a provider waiting online learns someone connected, and how either side
    // learns the other one left.
    if (path === 'connect/call' && req.method === 'GET') {
      const call = callOf(me);
      const last = [...calls.values()].filter((one) => one.provider === me || one.user === me).sort((a, b) => b.startedAt - a.startedAt)[0];
      reply(res, 200, { call: call ? viewOf(call, me) : null, ended: !call && last?.endedAt && now() - last.endedAt < 60_000 ? { id: last.id, how: last.how } : null, hasVideo });
      return true;
    }

    // Connecting: the next online provider in the topic, with the filters picked, skipping those just skipped.
    if (path === 'connect/find' && req.method === 'POST') {
      const body = await bodyOf(req, res);
      if (!body) return true;
      if (isBlocked(me)) { reply(res, 403, { error: 'blocked' }); return true; }
      if (!name) { reply(res, 400, { error: 'Set your name in your profile first.' }); return true; }
      const { topic, gender, scope, country } = body.json ?? {};
      const record = recordOf(me);
      const wallet = walletOf(record, now(), countryOf(country), callsFree);
      if (!wallet.canCall) { reply(res, 402, { error: 'needs-plan', wallet }); return true; }
      const skipped = new Set(Array.isArray(body.json?.skipped) ? body.json.skipped.slice(0, 200) : []);
      const current = callOf(me);
      if (current) endCall(current, 'skip');
      const busy = new Set([...calls.values()].filter((call) => !call.endedAt && now() - call.startedAt < CALL_MS).flatMap((call) => [call.provider, call.user]));
      const found = [...connectOnline.values()].filter((one) => fresh(one) && one.id !== me && one.mode === 'call' && !busy.has(one.id) && !skipped.has(one.id)
        && (!topics.includes(topic) || one.topic === topic) && (gender !== 'f' && gender !== 'm' ? true : one.gender === gender)
        && (scope === 'world' || !country || one.country === country) && !blocks(one.id, me) && !blocks(me, one.id))
        .sort((a, b) => a.seenAt - b.seenAt)[0];
      if (!found) { reply(res, 200, { call: null, hasVideo }); return true; }
      record.trialStartedAt ??= now(); // the trial starts with the first call
      const minutes = walletOf(record, now(), countryOf(country), callsFree).callMinutes;
      const call = { id: randomUUID(), room: `call-${randomUUID()}`, provider: found.id, user: me, userName: name, topic: found.topic, startedAt: now(),
        ...(minutes && { endsAt: now() + minutes * 60_000 }) };
      calls.set(call.id, call);
      if (calls.size > 20_000) calls.delete(calls.keys().next().value);
      reply(res, 200, { call: viewOf(call, me), hasVideo });
      return true;
    }

    // More skips on the free trial: 10 for 20 coins.
    if (path === 'live/skips' && req.method === 'POST') {
      const body = await bodyOf(req, res);
      if (!body) return true;
      const record = recordOf(me);
      const country = countryOf(body.json?.country);
      if (record.coins < skipPack.coins) { reply(res, 402, { error: 'no-coins', wallet: walletOf(record, now(), country, callsFree) }); return true; }
      record.coins -= skipPack.coins;
      record.boughtSkips = (record.boughtSkips ?? 0) + skipPack.skips;
      reply(res, 200, { wallet: walletOf(record, now(), country, callsFree) });
      return true;
    }

    // More time on a call that has a time limit: 10 minutes for 30 coins, paid by the person who connected.
    if (path === 'connect/extend' && req.method === 'POST') {
      const body = await bodyOf(req, res);
      if (!body) return true;
      const call = callOf(me);
      if (!call || call.id !== body.json?.call || call.user !== me) { reply(res, 404, { error: 'No such call' }); return true; }
      const record = recordOf(me);
      const country = countryOf(body.json?.country);
      if (!call.endsAt) { reply(res, 200, { call: viewOf(call, me), wallet: walletOf(record, now(), country, callsFree) }); return true; }
      if (record.coins < callExtension.coins) { reply(res, 402, { error: 'no-coins', wallet: walletOf(record, now(), country, callsFree) }); return true; }
      record.coins -= callExtension.coins;
      call.endsAt += callExtension.minutes * 60_000;
      reply(res, 200, { call: viewOf(call, me), wallet: walletOf(record, now(), country, callsFree) });
      return true;
    }

    // Leaving a call: skip (the person connecting goes on to the next), end, block or report. A report blocks too.
    if (path === 'connect/leave' && req.method === 'POST') {
      const body = await bodyOf(req, res);
      if (!body) return true;
      const call = calls.get(body.json?.call);
      if (!call || (call.provider !== me && call.user !== me)) { reply(res, 404, { error: 'No such call' }); return true; }
      const how = ['skip', 'end', 'block', 'report'].includes(body.json?.how) ? body.json.how : 'end';
      const other = call.provider === me ? call.user : call.provider;
      if (how === 'skip' && call.user === me) {
        const record = recordOf(me);
        const wallet = walletOf(record, now(), countryOf(body.json?.country), callsFree);
        if (!wallet.canSkip) { reply(res, 402, { error: 'no-skips', wallet }); return true; }
        // Today's free skips go first, then bought ones.
        if (!wallet.plan && wallet.trial.skipsLeft <= (record.boughtSkips ?? 0)) record.boughtSkips = Math.max(0, (record.boughtSkips ?? 0) - 1);
        else record.skips = [...record.skips.filter((at) => now() - at < 86_400_000 * 2), now()];
      }
      endCall(call, how);
      if (how === 'block' || how === 'report') block(me, other);
      if (how === 'report') {
        const why = String(body.json?.why ?? '').replace(/[\p{Cc}\p{Cf}]/gu, ' ').trim().slice(0, 300);
        reports.unshift({ id: randomUUID(), call: call.id, from: me, fromName: call.provider === me ? profileName(me) : call.userName, about: other,
          aboutName: call.provider === me ? call.userName : profileName(other), topic: call.topic, why, at: now(), status: 'waiting' });
        if (reports.length > 2000) reports.pop();
      }
      reply(res, 200, {});
      return true;
    }

    // The person's trial, plan, coins and purchases.
    if (path === 'live/wallet' && req.method === 'GET') {
      reply(res, 200, { wallet: walletOf(recordOf(me), now(), countryOf(new URL(req.url, 'http://x').searchParams.get('country')), callsFree), canBuy: allowsTestPurchases });
      return true;
    }
    // A test purchase: the plan for a month or a year, or a coin pack. Only with HUDDLE_TEST_PURCHASES=1; no money moves. The
    // finished app buys through Apple or Google, and this server checks the store's receipt before adding anything.
    if (path === 'live/buy' && req.method === 'POST') {
      const body = await bodyOf(req, res);
      if (!body) return true;
      if (!allowsTestPurchases) { reply(res, 501, { error: 'Buying needs the App Store or Google Play version of Huddle.' }); return true; }
      const item = body.json?.item;
      const country = countryOf(body.json?.country);
      if (!isPlanItem(item) && !coinPacks.some((pack) => pack.id === item)) { reply(res, 400, { error: 'No such item' }); return true; }
      const record = recordOf(me);
      const problem = purchaseProblem(record, item, now(), country);
      if (problem) { reply(res, 409, { error: problem }); return true; }
      const { amount, currency } = priceOf(item, country);
      record.currency ??= currency;
      const pack = coinPacks.find((one) => one.id === item);
      if (isPlanItem(item)) record.plan = { until: now() + planDays[item] * 86_400_000, country: country ?? 'US', item };
      else record.coins += pack.coins + pack.bonus;
      record.history.unshift({ id: randomUUID(), item, amount, currency, coins: pack ? pack.coins + pack.bonus : undefined, at: now() });
      // Invite credit pays first when asked, in US dollars only for now. The rest is the purchase.
      const cents = currency === 'USD' ? Math.round(amount * 100) : 0;
      const payer = referrals?.idOfPass(pass);
      const taken = payer && body.json?.useCredit === true ? referrals.spend(payer, cents) : 0;
      if (payer) referrals.purchased(payer, currency === 'USD' ? cents - taken : 1);
      // For the owner's totals: dollars only, so currencies aren't mixed; other currencies are counted as purchases.
      usage?.record(me, { quiet: true, events: {}, money: currency === 'USD' && cents - taken > 0 ? [{ kind: pack ? 'coins' : 'plus', product: productOf(item), cents: cents - taken, isTest: true }] : [] });
      record.history = record.history.slice(0, 200);
      reply(res, 200, { wallet: walletOf(record, now(), country, callsFree) });
      return true;
    }
    // Ending the plan: it stops now, in the test version.
    if (path === 'live/plan' && req.method === 'DELETE') {
      const record = recordOf(me);
      record.plan = undefined;
      reply(res, 200, { wallet: walletOf(record, now(), countryOf(new URL(req.url, 'http://x').searchParams.get('country')), callsFree) });
      return true;
    }
    // A monthly spending limit, in the country's money, or none.
    if (path === 'live/limit' && req.method === 'POST') {
      const body = await bodyOf(req, res);
      if (!body) return true;
      const record = recordOf(me);
      const limit = body.json?.limit;
      record.limit = typeof limit === 'number' && Number.isFinite(limit) && limit > 0 && limit < 10_000_000 ? limit : undefined;
      reply(res, 200, { wallet: walletOf(record, now(), countryOf(body.json?.country), callsFree) });
      return true;
    }

    // Watching a group live: the host's room, to watch and not be on camera. Sent again every 20 seconds to count as watching.
    const watching = /^live\/watch\/([\w-]{1,80})$/.exec(path);
    if (watching && req.method === 'POST') {
      const host = groupLives.get(watching[1]);
      if (!fresh(host)) { reply(res, 404, { error: 'This live has ended.' }); return true; }
      if (blocks(host.id, me) || blocks(me, host.id)) { reply(res, 403, { error: 'You can’t watch this live.' }); return true; }
      if (!host.viewers.has(me) && host.chat) addLine(host.chat, { kind: 'join', from: me, name: name || 'Someone' });
      host.viewers.set(me, now());
      if (host.firstSeen && !host.firstSeen.has(me)) host.firstSeen.set(me, now());
      reply(res, 200, { live: { id: host.id, name: host.name, title: host.title, kind: host.kind, isVerified: host.isVerified, topic: host.topic, startedAt: host.startedAt, viewers: viewersOf(host), charity: charityView(host), charityTotals: charityTotals.get(host.id) ?? null },
        profile: publicProfile(applicationOf(host.id)), video: passFor(`group-${host.id}`, me, name || 'Viewer', false) ?? null, hasVideo, stage: stageView(host), private: privateView(host, me) });
      return true;
    }
    // A donation to a charity live. TEST MODE: pretend, no money moves. With a donation partner, the person pays on the
    // partner's own page instead, and the partner tells this server, which adds it here the same way.
    const donating = /^live\/donate\/([\w-]{1,80})$/.exec(path);
    if (donating && req.method === 'POST') {
      const body = await bodyOf(req, res);
      if (!body) return true;
      const host = groupLives.get(donating[1]);
      if (!fresh(host) || !host.charity || !host.viewers.has(me)) { reply(res, 404, { error: 'This live has ended.' }); return true; }
      if (host.id === me) { reply(res, 400, { error: 'You can’t donate to your own live here.' }); return true; }
      if (blocks(host.id, me) || blocks(me, host.id)) { reply(res, 403, { error: 'You can’t donate here.' }); return true; }
      if (host.charity.isPaused) { reply(res, 423, { error: 'Donations on this live are paused while Huddle checks a report.' }); return true; }
      const amount = body.json?.amount;
      const problem = donationProblem(amount);
      if (problem) { reply(res, 400, { error: problem }); return true; }
      const isAnonymous = body.json?.anonymous === true;
      const shown = isAnonymous ? 'Someone' : (name || 'Someone');
      // With the partner: the fan pays on the partner's page, and nothing counts until the partner says it went through.
      if (!charities.isTest) {
        const donationId = randomUUID();
        for (const [id, one] of pendingGifts) if (now() - one.at > PENDING_MS) pendingGifts.delete(id);
        if (pendingGifts.size >= PENDING_KEEP) { reply(res, 503, { error: 'Too many donations at once. Try again soon.' }); return true; }
        pendingGifts.set(donationId, { hostId: host.id, startedAt: host.startedAt, from: me, name: shown, isAnonymous, at: now() });
        reply(res, 200, { url: charities.donateLink(host.charity.info, amount, donationId), isTest: false });
        return true;
      }
      countGift(host, { from: me, name: shown, isAnonymous, amount });
      addToTotals(host.id, amount);
      reply(res, 200, { charity: charityView(host), isTest: true });
      return true;
    }
    // The charities a host can pick from, and whether charity lives are open to a host in their country.
    if (path === 'live/charities' && req.method === 'GET') {
      const params = new URL(req.url, 'http://x').searchParams;
      const country = countryOf(params.get('country')) ?? applicationOf(me)?.country;
      if (!charities.servesHost(country)) { reply(res, 200, { charities: [], isTest: charities.isTest, partner: charities.partner ?? null, isOpen: false }); return true; }
      try {
        reply(res, 200, { charities: await charities.search(params.get('q')), isTest: charities.isTest, partner: charities.partner ?? null, isStaging: charities.isStaging, isOpen: true });
      } catch { reply(res, 503, { error: 'Couldn’t reach the charity list. Try again.' }); }
      return true;
    }
    // A gift, in coins, to the host of a live being watched or to the other person on a call. The host earns their
    // share (see livePlans.ts); everyone on the live sees who sent what; the biggest givers show at the top.
    // The host makes their live private: a price, and when (1 to 60 minutes from now, or now). Sent again to change
    // the time; DELETE makes it public again. Paid people stay paid for the rest of this live.
    if (path === 'live/private' && (req.method === 'POST' || req.method === 'DELETE')) {
      const host = groupLives.get(me);
      if (!fresh(host)) { reply(res, 404, { error: 'You’re not live.' }); return true; }
      if (req.method === 'DELETE') { host.private = undefined; reply(res, 200, { private: null }); return true; }
      const body = await bodyOf(req, res);
      if (!body) return true;
      if (host.charity) { reply(res, 400, { error: 'A charity live stays free for everyone.' }); return true; }
      const price = Number(body.json?.price ?? host.private?.price);
      if (!privatePrices.includes(price)) { reply(res, 400, { error: 'Pick a price.' }); return true; }
      const minutes = Number(body.json?.minutes);
      if (!(minutes >= 0 && minutes <= mostCountdownMinutes)) { reply(res, 400, { error: 'Pick when it goes private.' }); return true; }
      host.private = { price, at: now() + Math.round(minutes * 60_000), earned: host.private?.earned ?? 0 };
      reply(res, 200, { private: privateView(host, me) });
      return true;
    }
    // Paying once to watch the rest of a private live, early or after it went private.
    const payPath = /^live\/pay\/([\w-]{1,80})$/.exec(path);
    if (payPath && req.method === 'POST') {
      const body = await bodyOf(req, res);
      if (!body) return true;
      const host = groupLives.get(payPath[1]);
      if (!fresh(host) || !host.viewers.has(me)) { reply(res, 404, { error: 'This live has ended.' }); return true; }
      if (!host.private) { reply(res, 400, { error: 'This live is free now.' }); return true; }
      const view = privateView(host, me);
      const record = recordOf(me);
      const country = countryOf(body.json?.country);
      if (view.isPaid || view.isFree) { reply(res, 200, { private: view, wallet: walletOf(record, now(), country, callsFree) }); return true; }
      const price = host.private.price;
      if (record.coins < price) { reply(res, 402, { error: 'no-coins', wallet: walletOf(record, now(), country, callsFree) }); return true; }
      record.coins -= price;
      const earns = hostEarns(price);
      const receiver = recordOf(host.id);
      receiver.earned = (receiver.earned ?? 0) + earns;
      host.earned += earns;
      host.private.earned = (host.private.earned ?? 0) + earns;
      host.paid.add(me);
      usage?.record(me, { quiet: true, events: { livePrivatePaid: 1 } });
      reply(res, 200, { private: privateView(host, me), wallet: walletOf(record, now(), country, callsFree) });
      return true;
    }
    const giftPath = /^live\/gift\/([\w-]{1,80})$/.exec(path);
    if (giftPath && req.method === 'POST') {
      const body = await bodyOf(req, res);
      if (!body) return true;
      const [, to] = giftPath;
      const gift = giftOf(body.json?.gift);
      if (!gift) { reply(res, 400, { error: 'Pick a gift.' }); return true; }
      if (to === me) { reply(res, 400, { error: 'You can’t send yourself a gift.' }); return true; }
      if (blocks(to, me) || blocks(me, to)) { reply(res, 403, { error: 'You can’t send a gift here.' }); return true; }
      const host = groupLives.get(to);
      const call = callOf(me);
      const isLive = fresh(host) && host.viewers.has(me);
      const isCall = !!call && (call.provider === to || call.user === to);
      if (!isLive && !isCall) { reply(res, 404, { error: 'This live has ended.' }); return true; }
      const record = recordOf(me);
      const country = countryOf(body.json?.country);
      if (record.coins < gift.coins) { reply(res, 402, { error: 'no-coins', wallet: walletOf(record, now(), country, callsFree) }); return true; }
      record.coins -= gift.coins;
      usage?.record(me, { quiet: true, events: { liveGift: 1 } });
      const earns = hostEarns(gift.coins);
      const receiver = recordOf(to);
      receiver.earned = (receiver.earned ?? 0) + earns;
      const from = name || 'Someone';
      if (isLive) {
        host.earned += earns;
        const giver = host.gifters.get(me) ?? { name: from, coins: 0 };
        giver.coins += gift.coins; giver.name = from;
        host.gifters.set(me, giver);
        addLine(host.chat, { kind: 'gift', from: me, name: from, gift: gift.id });
      } else {
        call.gifts = [...(call.gifts ?? []), { id: randomUUID(), from: me, name: from, gift: gift.id, at: now() }].slice(-20);
      }
      reply(res, 200, { wallet: walletOf(record, now(), country, callsFree) });
      return true;
    }
    // Comments on a live: anyone watching (or the host) can read and write them; the host can pin one or hide any.
    // Short, with no links, phone numbers or other apps, at most one every 2 seconds per person.
    const chatPath = /^live\/chat\/([\w-]{1,80})(?:\/([\w-]{1,80})\/(pin|unpin|hide|report))?$/.exec(path);
    if (chatPath) {
      const [, hostId, lineId, action] = chatPath;
      const host = groupLives.get(hostId);
      if (!fresh(host) || !host.chat) { reply(res, 404, { error: 'This live has ended.' }); return true; }
      if (blocks(host.id, me) || blocks(me, host.id)) { reply(res, 403, { error: 'You can’t watch this live.' }); return true; }
      const chat = host.chat;
      if (req.method === 'GET' && !action) {
        const after = Math.max(0, Number(new URL(req.url, 'http://x').searchParams.get('after')) || 0);
        const hidden = chat.hiddenFor.get(me);
        reply(res, 200, { lines: chat.lines.filter((line) => line.seq > after && !line.isHidden && !hidden?.has(line.id) && !blocks(me, line.from)).map(lineView),
          pinned: chat.pinned && !chat.pinned.isHidden ? lineView(chat.pinned) : null, hidden: [...chat.hiddenIds, ...(hidden ?? [])].slice(-200), seq: chat.seq, isHost: me === host.id,
          topGifters: [...host.gifters.values()].sort((a, b) => b.coins - a.coins).slice(0, 3), ...(me === host.id && { earned: host.earned }), charity: charityView(host), stage: stageView(host) });
        return true;
      }
      if (req.method !== 'POST') { reply(res, 405, { error: 'Not allowed' }); return true; }
      const body = await bodyOf(req, res);
      if (!body) return true;
      if (!action) {
        const text = String(body.json?.text ?? '').replace(/[\p{Cc}\p{Cf}]/gu, ' ').replace(/\s+/g, ' ').trim();
        if (!text) { reply(res, 400, { error: 'Write something first.' }); return true; }
        if (text.length > CHAT_LENGTH) { reply(res, 400, { error: 'Keep it to 150 characters.' }); return true; }
        if (offApp.test(text)) { reply(res, 400, { error: 'Leave out phone numbers, links and other apps.' }); return true; }
        if (now() - (chat.lastBy.get(me) ?? 0) < 2000) { reply(res, 429, { error: 'Slow down a little.' }); return true; }
        chat.lastBy.set(me, now());
        if (chat.lastBy.size > 5000) chat.lastBy.clear();
        const line = addLine(chat, { kind: 'comment', from: me, name: (me === host.id ? host.name : name) || 'Someone', text, isHost: me === host.id });
        reply(res, 200, { line: lineView(line) });
        return true;
      }
      const line = chat.lines.find((one) => one.id === lineId);
      if (!line || line.kind !== 'comment') { reply(res, 404, { error: 'Not found' }); return true; }
      if (action === 'report') {
        chat.hiddenFor.set(me, (chat.hiddenFor.get(me) ?? new Set()).add(line.id));
        const why = String(body.json?.why ?? '').replace(/[\p{Cc}\p{Cf}]/gu, ' ').trim().slice(0, 300);
        reports.unshift({ id: randomUUID(), call: `live-${hostId}`, from: me, fromName: name || 'Viewer', about: line.from, aboutName: line.name, topic: 'live comment', why: why ? `${why}: “${line.text}”` : `“${line.text}”`, at: now(), status: 'waiting' });
        if (reports.length > 2000) reports.pop();
        reply(res, 200, {});
        return true;
      }
      if (me !== host.id) { reply(res, 403, { error: 'Only the host can do that.' }); return true; }
      if (action === 'pin') chat.pinned = line;
      if (action === 'unpin' && chat.pinned?.id === line.id) chat.pinned = undefined;
      if (action === 'hide') { line.isHidden = true; chat.hiddenIds = [...chat.hiddenIds, line.id].slice(-100); if (chat.pinned?.id === line.id) chat.pinned = undefined; }
      reply(res, 200, {});
      return true;
    }
    // Reporting or blocking the host of a live from their profile: they're hidden from this person, and a report
    // goes to Huddle's review page.
    const leaving = /^live\/(report|block)\/([\w-]{1,80})$/.exec(path);
    if (leaving && req.method === 'POST') {
      const body = await bodyOf(req, res);
      if (!body) return true;
      const [, how, hostId] = leaving;
      const host = groupLives.get(hostId);
      if (!host || hostId === me) { reply(res, 404, { error: 'This live has ended.' }); return true; }
      block(me, hostId);
      if (how === 'report') {
        const why = String(body.json?.why ?? '').replace(/[\p{Cc}\p{Cf}]/gu, ' ').trim().slice(0, 300);
        // A charity live reported as misleading stops taking donations until Huddle has looked.
        if (host.charity && why === 'Misleading fundraiser') host.charity.isPaused = true;
        reports.unshift({ id: randomUUID(), call: `live-${hostId}`, from: me, fromName: name || 'Viewer', about: hostId, aboutName: host.name, topic: host.topic ?? 'live', why, at: now(), status: 'waiting' });
        if (reports.length > 2000) reports.pop();
      }
      host.viewers.delete(me);
      reply(res, 200, {});
      return true;
    }
    return false;
  };
  const viewersOf = (host) => [...host.viewers.values()].filter((at) => now() - at < ONLINE_MS).length;

  return {
    /** Deletes the account's coins, plan, purchases and live state. Apple subscriptions are cancelled in iPhone Settings. */
    /** Writes coins and earnings to disk now, as the server stops. */
    save: saveWallets,
    forget(id) { wallets.delete(id); if (hostSince.delete(id)) saveHosts(); connectOnline.delete(id); groupLives.delete(id); lastNames.delete(id); charityTotals.delete(id); },
    handle,
    /** Live Connect providers online now, for the counts by topic. */
    connectOnline: () => [...connectOnline.values(), ...[...groupLives.values()].filter((one) => one.kind === 'connect' && one.topic)].filter(fresh),
    /** Everyone live to an audience now: stars with the blue tick first, then by how many are watching. */
    starsLive: () => [...groupLives.values()].filter(fresh).map((one) => ({ ...one, viewers: viewersOf(one) }))
      .sort((a, b) => Number(b.kind === 'star') - Number(a.kind === 'star') || b.viewers - a.viewers || b.startedAt - a.startedAt),
    /** Whether someone is live now, for the circles of people followed. */
    /** The name someone last went live or online with, for the Following list when they're off. */
    nameOf: (id) => lastNames.get(id),
    /** Whether someone's live is private, for the Following list and profiles. */
    privateFor: (id, me) => privateView(groupLives.get(id), me),
    liveNow: (id) => { const one = groupLives.get(id) ?? connectOnline.get(id); return fresh(one) ? { ...one, viewers: one.viewers ? viewersOf(one) : 0 } : undefined; },
    /** Reports from calls, for the review page. */
    reports: () => reports,
    /** A report from somewhere else that has calls, such as Dating. */
    /** Charity lives on now, and every host's totals, for the review page. */
    charityLives: () => [...groupLives.values()].filter((host) => fresh(host) && host.charity).map((host) => ({ host: host.name, hostId: host.id, ...charityView(host) })),
    charityTotals: () => [...charityTotals.entries()].map(([hostId, totals]) => ({ hostId, name: groupLives.get(hostId)?.name ?? applicationOf(hostId)?.name ?? hostId, ...totals })),
    confirmGift,
    charityPartner: () => ({ partner: charities.partner ?? null, isTest: charities.isTest, isStaging: charities.isStaging, hasWebhook: charities.hasWebhook, webhookPath: charities.webhookPath }),
    isPartnerAddress: (given) => charities.isPartnerAddress(given),
    resumeCharity: (hostId) => { const host = groupLives.get(hostId); if (host?.charity) host.charity.isPaused = false; },
    addReport: (report) => { reports.unshift({ id: randomUUID(), ...report, at: now(), status: 'waiting' }); if (reports.length > 2000) reports.pop(); },
    /** A video pass for a room, when video is on. */
    passFor,
    /** The owner's decision on a call report: block the reported person (24 hours, then a week), or keep. */
    decideReport: (id, decision, strike) => {
      const one = reports.find((report) => report.id === id);
      if (!one || !['block', 'keep'].includes(decision)) return false;
      if (decision === 'block') { one.until = strike(one.about); connectOnline.delete(one.about); groupLives.delete(one.about); }
      one.status = decision === 'block' ? 'blocked' : 'kept';
      return true;
    },
    hasVideo,
  };
}
