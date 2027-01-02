// CineChat, in the Live tab: one open chat room per movie language, such as Telugu or Hindi, where people talk about
// films, and private chats that start only when someone accepts a chat request. Test version: kept in memory.
//
// Privacy and safety:
// - Only phones signed in to Huddle's server can read or write. The server works out who wrote a message from the
//   phone's pass; a phone can't claim to be someone else.
// - Others see a person's profile name, their words and the time. Nothing else: no phone number, account or pass. Each
//   person has an id made from their pass, with a secret that changes each start, so it can't be turned back into it.
// - Room messages are deleted after a few hours (HUDDLE_TALK_HOURS, 3 by default). A reported message is held apart, out
//   of sight, for a week (HUDDLE_TALK_REPORT_DAYS) so it can be checked, then deleted too.
// - A private chat no one has written in for 30 days is deleted, with a notice in it 2 days before.
// - A private chat opens only when the other person accepts. They can decline, or block: someone blocked can't send
//   them another request, and an open chat between them closes.
// - Limits against spam: 500 characters; one message every 1.5 seconds and 15 a minute per person; 5 chat requests an
//   hour; three reports hide a message for everyone.
// - A reported message is checked by AI against the rules. If it breaks them, it's hidden for everyone and its writer
//   can't write or send chat requests anywhere in CineChat for 24 hours; a second time within 90 days, for a week. Never
//   for life. When AI can't say, the owner decides on the review page, which only this computer can open.
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join as joinPath } from 'node:path';
import { makeDating } from './dating.mjs';
import { makeSpotlight } from './spotlight.mjs';
import { makeGoLive } from './golive.mjs';
import { makeRoomLive } from './roomlive.mjs';
import { makePeople } from './people.mjs';
import { starFieldOf, starFields } from '../src/core/liveConnect.ts';

const KEEP = 300; // the most messages kept per room or chat
const MAX_TALK_ROOMS = 40;
const MAX_THREADS = 5000;
const MOST_TEXT = 500;
const MOST_NAME = 40;
const ONLINE_MS = 60_000; // someone who looked in the last minute counts as here
const TYPING_MS = 6_000;
// Photos, 30-second clips and voice notes, in private chats only for now. Each is checked before anyone sees it:
// a photo by AI, a clip by AI looking at frames from it, a voice note turned into words and checked like a message.
// What AI turns down is never shown, and counts as breaking the rules. They go after 7 days.
export const talkMedia = {
  photo: { mostBytes: 700_000, formats: ['jpg'] },
  video: { mostBytes: 6_500_000, mostSeconds: 31, formats: ['mp4', 'mov'] },
  voice: { mostBytes: 1_000_000, mostSeconds: 61, formats: ['m4a'] },
};
const MEDIA_DAYS = 7;
const MEDIA_A_DAY = 60_000_000; // bytes one person may send in a day
const MEDIA_IN_MEMORY = 400_000_000; // bytes kept at once, across everyone
const isMediaID = (value) => typeof value === 'string' && /^[a-f0-9]{24}$/.test(value);
const HIDDEN_AFTER = 3; // reports from different people that hide a message
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const QUIET_DAYS = 30; // a private chat with no messages for this long is deleted
const STRIKE_DAYS = 90; // a second strike within this long gets the longer block
/** How long a writer is blocked from CineChat: 24 hours the first time, a week after that. */
export const blockFor = (strikes) => (strikes <= 1 ? DAY : 7 * DAY);
/** GIFs come only from GIPHY's own picture servers, over https. */
export const isGifURL = (url) => typeof url === 'string' && url.length < 400 && /^https:\/\/(media\d?\.giphy\.com|i\.giphy\.com)\/[\w./?=&%-]+$/.test(url);
const isSticker = (id) => typeof id === 'string' && /^[a-z0-9-]{1,30}$/.test(id);
/** The reactions people can add. */
export const talkReactions = ['❤️', '😂', '🔥', '👍', '😮', '😢'];

/** Rooms are movies-<language>, such as movies-telugu. Nothing else is opened as a room. */
export const isTalkRoom = (room) => /^movies-[a-z]{2,20}$/.test(room ?? '');

/** A name as shown to everyone: one line, no invisible or control characters, at most 40 letters. */
export const cleanName = (name) => (typeof name === 'string' ? name : '')
  .replace(/[\p{Cc}\p{Cf}\u2028\u2029]/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, MOST_NAME);
/** Words as shown: no invisible or control characters except line breaks, at most 3 blank lines in a row. */
export const cleanText = (text) => (typeof text === 'string' ? text : '')
  .replace(/\r\n?/g, '\n').replace(/[\p{Cf}\u2028\u2029]|(?!\n)\p{Cc}/gu, '').replace(/\n{4,}/g, '\n\n\n').trim();
const isId = (value) => typeof value === 'string' && /^[\w-]{1,80}$/.test(value);

/** A room or a private chat: its messages in order, who's here and who's typing. */
const newChannel = () => ({ rev: 1, n: 1, messages: [], ids: new Set(), seen: new Map(), typing: new Map(), sent: new Map(), waiting: new Set() });

/**
 * `knows(pass)` says whether a pass belongs to a phone signed in to Huddle's server.
 * `keepHours` and `reportDays` say how long room messages, and reported ones, are kept.
 */
/** `judge(words)` is AI's verdict on a reported message: 'breaks', 'fine', or undefined when it can't say. */
export function makeTalk({ usage, referrals, now = Date.now, waitMs = 25_000, knows = () => false, keepHours = 3, reportDays = 7, judge = async () => undefined, checkMedia = async () => undefined, isNewPass = () => false, planOfPass = () => 'free', isVideoPaused = () => false, isOwnerPass = () => false, livekit = {}, autoApprove = false, allowsTestPurchases = false, callsFree, moviesKey, spotlightFetcher, charities, folder } = {}) {
  const epoch = randomUUID();
  const rooms = new Map();
  const threads = new Map(); // private chats, by id
  const requests = new Map(); // chat requests, by id
  const blocked = new Map(); // person → the people they blocked
  const asked = new Map(); // person → when they sent requests, for the hourly limit
  const held = []; // reported messages, out of sight
  const media = new Map(); // mediaID → { kind, format, data, by, threadId, at }
  const mediaSent = new Map(); // person → { day, bytes }
  let mediaBytes = 0;
  const dropMedia = (test) => { for (const [id, one] of media) if (test(one)) { media.delete(id); mediaBytes -= one.data.length * 0.75; } };
  const tidyMedia = () => dropMedia((one) => now() - one.at > MEDIA_DAYS * DAY || !threads.has(one.threadId));
  const cases = new Map(); // reported messages, by id, with AI's verdict and what was done, for the review page
  const strikes = new Map(); // person → when their messages were found to break the rules
  const blockedUntil = new Map(); // person → when they can write again
  const reportsAgainst = new Map(); // person → everyone who reported them
  const keepMs = Math.max(0.1, Number(keepHours) || 3) * HOUR;
  const holdMs = Math.max(1, Number(reportDays) || 7) * DAY;
  const threadMs = QUIET_DAYS * DAY;
  // A different secret each start, so ids can't be matched up with anything else.
  // Kept on disk, so a person keeps the same id, and their profile, when the server restarts for an update.
  const saltFile = folder && joinPath(folder, 'talk-salt');
  const salt = (saltFile && existsSync(saltFile) && readFileSync(saltFile, 'utf8').trim()) || randomUUID();
  if (saltFile && !existsSync(saltFile)) { mkdirSync(folder, { recursive: true }); writeFileSync(saltFile, salt, { mode: 0o600 }); }
  const idOf = (pass) => createHash('sha256').update(`talk:${salt}:${pass}`).digest('base64url').slice(0, 16);
  const blocks = (a, b) => !!blocked.get(a)?.has(b);
  // Who each person blocked, with the name they had, kept on disk so a block lasts through server restarts and the
  // Blocked list in Settings can show names.
  const blockFile = folder && joinPath(folder, 'blocks.json');
  const blockedNames = new Map(); // blocked person → the name they had when blocked
  try {
    if (blockFile && existsSync(blockFile)) {
      const kept = JSON.parse(readFileSync(blockFile, 'utf8'));
      for (const [who, list] of Object.entries(kept.blocked ?? {})) blocked.set(who, new Set(list));
      for (const [who, name] of Object.entries(kept.names ?? {})) blockedNames.set(who, name);
    }
  } catch { /* starts empty */ }
  const saveBlocks = () => {
    if (!blockFile) return;
    try {
      mkdirSync(folder, { recursive: true });
      writeFileSync(blockFile, JSON.stringify({ blocked: Object.fromEntries([...blocked].map(([who, list]) => [who, [...list]])), names: Object.fromEntries(blockedNames) }), { mode: 0o600 });
    } catch { /* tried again at the next change */ }
  };
  const addBlock = (me, who, name) => {
    blocked.set(me, new Set([...(blocked.get(me) ?? []), who]));
    if (name) blockedNames.set(who, String(name).replace(/[\p{Cc}\p{Cf}]/gu, ' ').trim().slice(0, 60));
    saveBlocks();
  };

  const roomFor = (name) => {
    let room = rooms.get(name);
    if (!room && rooms.size < MAX_TALK_ROOMS) { room = newChannel(); rooms.set(name, room); }
    return room;
  };
  /** Old messages go: from a room after a few hours, from a private chat after a week, from held reports after a week. */
  const tidy = (channel, lasts = keepMs) => {
    const oldest = now() - lasts;
    while (channel.messages.length && (channel.messages[0].sentAt < oldest || channel.messages.length > KEEP)) {
      const gone = channel.messages.shift();
      channel.ids.delete(gone.id);
      if (gone.reports?.size) held.push({ id: gone.id, userId: gone.userId, name: gone.name, text: gone.text, sentAt: gone.sentAt, reports: [...gone.reports], heldAt: now() });
    }
    while (held.length && held[0].heldAt < now() - holdMs) held.shift();
    if (held.length > 2000) held.splice(0, held.length - 2000);
  };
  const here = (channel, me) => {
    const since = now() - ONLINE_MS;
    for (const [user, seen] of channel.seen) if (seen.at < since) channel.seen.delete(user);
    return [...channel.seen].filter(([user]) => !blocks(me, user)).slice(0, 60).map(([userId, { name }]) => ({ userId, name }));
  };
  const typingIn = (channel, me) => [...channel.typing]
    .filter(([user, { at }]) => user !== me && now() - at < TYPING_MS && !blocks(me, user)).slice(0, 4).map(([userId, { name }]) => ({ userId, name }));
  /** What a phone is shown: the words, name, time, the message it answers and its reactions. A hidden one has no words. */
  const shown = (message, me) => {
    const isHidden = message.removed || (message.reports?.size ?? 0) >= HIDDEN_AFTER;
    const reactions = {};
    const mine = [];
    for (const [emoji, people] of message.reactions ?? []) if (people.size) { reactions[emoji] = people.size; if (people.has(me)) mine.push(emoji); }
    return {
      n: message.n, rev: message.rev, id: message.id, userId: message.userId, name: message.name, text: isHidden ? '' : message.text, sentAt: message.sentAt,
      ...(isHidden && { isHidden: true }), ...(message.replyTo && !isHidden && { replyTo: message.replyTo }),
      ...(message.sticker && !isHidden && { sticker: message.sticker }), ...(message.gif && !isHidden && { gif: message.gif }),
      ...(message.media && !isHidden && { media: { ...message.media, ...(!media.has(message.media.id) && { isGone: true }) } }),
      ...(Object.keys(reactions).length && { reactions, mine }),
    };
  };
  const wake = (channel) => { for (const finish of [...channel.waiting]) finish(); };
  const changed = (channel, message) => { message.rev = channel.rev++; wake(channel); };

  /** Too many messages too fast is refused: one every 1.5 seconds, 15 a minute. */
  const mayPost = (channel, user) => {
    const times = (channel.sent.get(user) ?? []).filter((at) => now() - at < 60_000);
    if (times.length >= 15 || (times.length && now() - times[times.length - 1] < 1500)) return false;
    channel.sent.set(user, [...times, now()]);
    if (channel.sent.size > 5000) channel.sent.clear();
    return true;
  };

  /** Reading, writing, reacting, typing and reporting, the same in a room and a private chat. */
  const inChannel = async (req, res, url, { bodyOf, reply, pass }, channel, me, name, action, lasts, roomName) => {
    tidy(channel, lasts);
    if (req.method === 'GET' && !action) {
      const after = Number(url.searchParams.get('after') ?? 0);
      if (!Number.isInteger(after) || after < 0) return reply(res, 400, { error: 'Bad request' });
      if (name) channel.seen.set(me, { at: now(), name });
      const answer = () => {
        tidy(channel, lasts);
        reply(res, 200, {
          epoch, you: me, keepHours: lasts / HOUR, ...(channel.thread && { endsAt: channel.thread.lastAt + threadMs }), ...(roomName && roomLive.summaryOf(roomName) && { live: roomLive.summaryOf(roomName) }),
          ...((blockedUntil.get(me) ?? 0) > now() && { blockedUntil: blockedUntil.get(me) }), next: channel.rev, online: here(channel, me).length, people: here(channel, me), typing: typingIn(channel, me),
          messages: channel.messages.filter((message) => message.rev >= after && !blocks(me, message.userId)).map((message) => shown(message, me)),
        });
      };
      if (url.searchParams.get('wait') !== '1' || after < channel.rev) return answer();
      const finish = () => { clearTimeout(timer); channel.waiting.delete(finish); if (!res.destroyed) answer(); };
      const timer = setTimeout(finish, waitMs);
      channel.waiting.add(finish);
      res.on('close', () => { clearTimeout(timer); channel.waiting.delete(finish); });
      return;
    }
    if (req.method !== 'POST') return reply(res, 405, { error: 'Not allowed' });
    const body = await bodyOf(req, res);
    if (!body) return;
    const sent = body.json ?? {};
    const message = (id) => channel.messages.find((one) => one.id === id);

    if (action === 'typing') {
      if (name) { channel.typing.set(me, { at: now(), name }); wake(channel); }
      return reply(res, 200, {});
    }
    if (action === 'report') {
      const found = message(sent.messageId);
      if (!found) return reply(res, 400, { error: 'Bad request' });
      // The writer's own reports don't count.
      if (me !== found.userId) {
        const before = found.reports?.size ?? 0;
        (found.reports ??= new Set()).add(me);
        reportsAgainst.set(found.userId, new Set([...(reportsAgainst.get(found.userId) ?? []), me]));
        if (before < HIDDEN_AFTER && found.reports.size >= HIDDEN_AFTER) changed(channel, found);
        // The first report has AI check the message; the answer comes later, so the reporter doesn't wait.
        if (!before) void review(channel, found, roomName);
        else { const one = cases.get(found.id); if (one) one.reports = found.reports.size; }
      }
      return reply(res, 200, {});
    }
    if (action === 'media') {
      // Private chats only, until rooms have child-safety scanning. Not in someone's first day on Huddle.
      if (!channel.thread) return reply(res, 403, { error: 'media-off' });
      const until = blockedUntil.get(me) ?? 0;
      if (until > now()) return reply(res, 403, { error: 'blocked', until });
      if (isNewPass(pass)) return reply(res, 403, { error: 'too-new' });
      const kind = Object.hasOwn(talkMedia, sent.kind) ? sent.kind : undefined;
      const rules = kind && talkMedia[kind];
      const data = typeof sent.data === 'string' && /^[A-Za-z0-9+/]+={0,2}$/.test(sent.data) ? sent.data : '';
      const bytes = Math.floor(data.length * 0.75);
      const seconds = Number(sent.seconds);
      if (!rules || !data || !rules.formats.includes(sent.format) || (rules.mostSeconds && !(seconds > 0 && seconds <= rules.mostSeconds))) return reply(res, 400, { error: 'Bad request' });
      if (bytes > rules.mostBytes) return reply(res, 413, { error: 'too-big' });
      const day = new Date(now()).toISOString().slice(0, 10);
      const today = mediaSent.get(me)?.day === day ? mediaSent.get(me) : { day, bytes: 0 };
      if (today.bytes + bytes > MEDIA_A_DAY) return reply(res, 429, { error: 'too-many' });
      tidyMedia();
      if (mediaBytes + bytes > MEDIA_IN_MEMORY) return reply(res, 507, { error: 'busy' });
      today.bytes += bytes;
      mediaSent.set(me, today);
      if (mediaSent.size > 20_000) mediaSent.clear();
      let verdict;
      try { verdict = await checkMedia({ kind, format: sent.format, data }); } catch { verdict = undefined; }
      // Nothing shows unless AI said it's fine.
      if (verdict === 'breaks') {
        const blockedTill = strike(me);
        cases.set(`media-${randomUUID()}`, { id: `media-${now()}`, userId: me, name, text: `[${kind} turned down before it was shown]`, where: 'a private chat', sentAt: now(), reports: 0, verdict: 'breaks', status: 'blocked', until: blockedTill, at: now() });
        return reply(res, 422, { error: 'not-allowed', until: blockedTill });
      }
      if (verdict !== 'fine') return reply(res, 503, { error: 'check-off' });
      const mediaID = randomBytes(12).toString('hex');
      media.set(mediaID, { kind, format: sent.format, data, by: me, threadId: channel.thread.id, at: now() });
      mediaBytes += bytes;
      return reply(res, 200, { mediaID });
    }
    if (action === 'react') {
      const found = message(sent.messageId);
      if (!found || !talkReactions.includes(sent.emoji)) return reply(res, 400, { error: 'Bad request' });
      found.reactions ??= new Map();
      const people = found.reactions.get(sent.emoji) ?? new Set();
      if (people.has(me)) people.delete(me); else people.add(me);
      found.reactions.set(sent.emoji, people);
      changed(channel, found);
      return reply(res, 200, {});
    }

    const words = cleanText(sent.text);
    const person = cleanName(sent.name);
    // A sticker from Huddle's own set, or a GIF from GIPHY, with or without words.
    const sticker = isSticker(sent.sticker) ? sent.sticker : undefined;
    const gif = sent.gif && isGifURL(sent.gif.url) && Number.isInteger(sent.gif.width) && Number.isInteger(sent.gif.height) && sent.gif.width > 0 && sent.gif.height > 0 && sent.gif.width < 4000 && sent.gif.height < 4000
      ? { url: sent.gif.url, width: sent.gif.width, height: sent.gif.height, ...(typeof sent.gif.title === 'string' && { title: cleanName(sent.gif.title).slice(0, 40) }) } : undefined;
    // A photo, clip or voice note this person uploaded to this chat, already checked.
    const upload = channel.thread && isMediaID(sent.media?.id) ? media.get(sent.media.id) : undefined;
    const attached = upload && upload.by === me && upload.threadId === channel.thread.id ? {
      id: sent.media.id, kind: upload.kind,
      ...(upload.kind !== 'voice' && Number.isInteger(sent.media.width) && Number.isInteger(sent.media.height) && sent.media.width > 0 && sent.media.height > 0 && sent.media.width < 10000 && sent.media.height < 10000 && { width: sent.media.width, height: sent.media.height }),
      ...(Number(sent.media.seconds) > 0 && Number(sent.media.seconds) < 62 && { seconds: Math.round(Number(sent.media.seconds)) }),
      // A voice note's waveform: up to 40 bars, each 0 to 1.
      ...(upload.kind === 'voice' && Array.isArray(sent.media.bars) && sent.media.bars.length <= 40 && sent.media.bars.every((bar) => typeof bar === 'number' && bar >= 0 && bar <= 1) && { bars: sent.media.bars }),
    } : undefined;
    if (sent.media !== undefined && !attached) return reply(res, 400, { error: 'Bad request' });
    if (!isId(sent.id) || !person || (!words && !sticker && !gif && !attached) || words.length > MOST_TEXT) return reply(res, 400, { error: 'Bad request' });
    if (channel.ids.has(sent.id)) return reply(res, 200, { you: me });
    const until = blockedUntil.get(me) ?? 0;
    if (until > now()) return reply(res, 403, { error: 'blocked', until });
    if (!mayPost(channel, me)) return reply(res, 429, { error: 'Slow down a little.' });
    const answering = isId(sent.replyTo) ? message(sent.replyTo) : undefined;
    channel.ids.add(sent.id);
    const made = { n: channel.n++, id: sent.id, userId: me, name: person, text: words, sentAt: now(), ...(sticker && { sticker }), ...(gif && { gif }), ...(attached && { media: attached }),
      ...(answering && { replyTo: { id: answering.id, name: answering.name, text: (answering.reports?.size ?? 0) >= HIDDEN_AFTER ? '' : answering.text.slice(0, 90) } }) };
    channel.messages.push(made);
    channel.typing.delete(me);
    if (roomName) channel.seen.set(me, { at: now(), name: person });
    changed(channel, made);
    tidy(channel, lasts);
    if (channel.thread) channel.thread.lastAt = now();
    return reply(res, 200, { you: me });
  };

  /** Blocks a writer from all of CineChat for 24 hours, or a week if they broke the rules before within 90 days. */
  const strike = (user) => {
    const recent = (strikes.get(user) ?? []).filter((at) => now() - at < STRIKE_DAYS * DAY);
    recent.push(now());
    strikes.set(user, recent);
    const until = now() + blockFor(recent.length);
    blockedUntil.set(user, Math.max(blockedUntil.get(user) ?? 0, until));
    return until;
  };
  /** AI checks a reported message. Breaking the rules hides it for everyone and blocks the writer for a while. */
  const review = async (channel, message, roomName) => {
    const one = { id: message.id, userId: message.userId, name: message.name, text: message.text || message.gif?.title || '', where: roomName ?? 'a private chat',
      sentAt: message.sentAt, reports: message.reports?.size ?? 1, status: 'checking', at: now() };
    cases.set(message.id, one);
    if (cases.size > 2000) cases.delete(cases.keys().next().value);
    let verdict;
    try { verdict = await judge(one.text); } catch { verdict = undefined; }
    one.verdict = verdict ?? 'unsure';
    if (verdict === 'breaks') {
      message.removed = true;
      changed(channel, message);
      one.status = 'blocked';
      one.until = strike(message.userId);
    } else one.status = verdict === 'fine' ? 'kept' : 'waiting';
  };

  /** A person's chat requests and private chats, for the Live tab. */
  /** A private chat no one has written in for 30 days goes, with everything in it. */
  const dropQuiet = () => { for (const [id, thread] of threads) if (now() - thread.lastAt > threadMs) threads.delete(id); };
  const inboxOf = (me) => {
    dropQuiet();
    const open = (request) => request.status === 'waiting' && now() - request.at < 7 * DAY;
    const all = [...requests.values()];
    const chats = [...threads.values()].filter((thread) => thread.people.includes(me)).map((thread) => {
      const other = thread.people.find((person) => person !== me);
      tidy(thread.channel, threadMs);
      const last = thread.channel.messages.at(-1);
      return { id: thread.id, withId: other, name: thread.names[other], room: thread.room, endsAt: thread.lastAt + threadMs, ...(thread.room === 'dating' && { photo: dating.mainPhotoOf(other), place: dating.placeOf(other, me) }),
        ...(last && { last: { text: last.text, sentAt: last.sentAt, isMine: last.userId === me, ...(last.sticker && { kind: 'sticker' }), ...(last.gif && { kind: 'gif' }), ...(last.media && { kind: last.media.kind }) } }), at: last?.sentAt ?? thread.at };
    }).sort((a, b) => b.at - a.at);
    return {
      epoch, you: me,
      incoming: all.filter((request) => request.to === me && open(request) && !blocks(me, request.from)).map(({ id, from, fromName, room, at }) => ({ id, fromId: from, name: fromName, room, at })),
      outgoing: all.filter((request) => request.from === me && request.status !== 'accepted' && now() - request.at < 7 * DAY)
        // A decline or a block both read as "not accepted", so the sender isn't told which.
        .map(({ id, to, toName, room, status, at }) => ({ id, toId: to, name: toName, room, status: status === 'waiting' ? 'waiting' : 'declined', at })),
      chats,
    };
  };

  /**
   * Sign-ups to go live: Live Connect providers and stars, by the person's id. Each waits for the owner on the review
   * page, who approves it (the Official badge, or a star's tick) or declines it with a reason. Kept in memory for now,
   * like the rest of CineChat. ID images never come here: they stay with the ID check partner once one is connected.
   */
  const applications = new Map();
  const applied = new Map(); // when each person sent a sign-up, to slow down repeats
  const liveTopics = ['motivation', 'friendship', 'travel', 'general', 'love', 'fitness'];
  const offApp = /(\+?\d[\d\s().-]{7,}\d)|([\w.+-]+@[\w-]+\.[\w.]+)|(https?:\/\/|www\.)|(\b[\w-]+\.(com|in|net|org|me|io|co|ly|link)\b)|(@[a-z0-9_.]{3,})|\b(whats ?app|telegram|insta(gram)?|snap(chat)?|signal|wechat|line id|paytm|gpay|upi)\b/i;
  const ageOn = (birth, today) => {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(birth ?? '');
    if (!match) return undefined;
    const [year, month, day] = match.slice(1).map(Number);
    const date = new Date(Date.UTC(year, month - 1, day));
    if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day || year < 1900) return undefined;
    return today.getUTCFullYear() - year - (today.getUTCMonth() + 1 < month || (today.getUTCMonth() + 1 === month && today.getUTCDate() < day) ? 1 : 0);
  };
  /** A sign-up as sent by the phone, checked and tidied, or the reason it can't be taken. */
  const readApplication = (form) => {
    const kind = form?.kind === 'star' ? 'star' : form?.kind === 'connect' ? 'connect' : undefined;
    if (!kind) return { problem: 'Bad request' };
    const name = cleanName(form.name);
    const bio = cleanText(form.bio).slice(0, 300);
    const knownFor = cleanName(form.knownFor ?? '').slice(0, 80);
    const link = typeof form.link === 'string' && /^https:\/\/[^\s]{4,200}$/.test(form.link.trim()) ? form.link.trim() : undefined;
    const topics = Array.isArray(form.topics) ? [...new Set(form.topics.filter((topic) => liveTopics.includes(topic)))].slice(0, 3) : [];
    const languages = Array.isArray(form.languages) ? [...new Set(form.languages.filter((language) => typeof language === 'string' && /^[A-Za-z ]{2,20}$/.test(language)))].slice(0, 6) : [];
    const gender = form.gender === 'f' || form.gender === 'm' ? form.gender : undefined;
    const country = typeof form.country === 'string' && /^[A-Z]{2}$/.test(form.country) ? form.country : undefined;
    const age = ageOn(form.birth, new Date(now()));
    if (name.length < 2 || !country || languages.length === 0 || bio.length < 20) return { problem: 'Fill in every part of the form.' };
    if (kind === 'connect' && (topics.length === 0 || !gender)) return { problem: 'Fill in every part of the form.' };
    if (kind === 'star' && knownFor.length < 2) return { problem: 'Say what you’re known for.' };
    if (age === undefined || age > 120) return { problem: 'Write your date of birth.' };
    if (age < 18) return { problem: 'You need to be 18 or older to go live on Huddle.' };
    if (offApp.test(`${name} ${bio} ${knownFor}`)) return { problem: 'Leave out phone numbers, emails, links and other apps. People reach you on Huddle.' };
    if (form.agreed !== true) return { problem: 'Agree to the rules to send it.' };
    return { form: { kind, name, bio, knownFor: kind === 'star' ? knownFor : undefined, field: kind === 'star' ? starFieldOf(form.field, knownFor) : undefined, link: kind === 'star' ? link : undefined, topics, languages, gender, hidesGender: form.hidesGender === true, country, birth: form.birth } };
  };
  /** Going online, matching people with providers, and calls: see golive.mjs. */
  const goLive = makeGoLive({ now, usage, referrals, livekit, allowsTestPurchases, callsFree, folder, ...(charities && { charities }), applicationOf: (id) => applications.get(id), blocks,
    block: (me, who) => addBlock(me, who), isBlocked: (id) => (blockedUntil.get(id) ?? 0) > now() });
  /** CineChat Live: one live at a time in a room, with a host and up to 3 speakers. See roomlive.mjs. */
  const roomLive = makeRoomLive({ now, livekit, judge, isNew: isNewPass, planOf: planOfPass, isVideoPaused, isOwner: isOwnerPass, blockedUntil: (id) => blockedUntil.get(id) ?? 0,
    report: (one) => { cases.set(one.id, { ...one, sentAt: now(), reports: 1, status: 'waiting', verdict: 'unsure', at: now() }); if (cases.size > 2000) cases.delete(cases.keys().next().value); } });
  /** Who follows whom, from each phone's own list, to count followers. Kept in memory: a restart clears it until phones send again. */
  const followingOf = new Map();
  const followersOf = new Map();
  /** A person who goes live, as a card: an approved star or provider from their sign-up, else the name they last went live with. */
  const starCard = (id, me) => {
    const one = applications.get(id);
    const approved = one?.status === 'approved' ? one : undefined;
    const live = goLive.liveNow(id);
    const name = approved?.name ?? live?.name ?? people.nameOf(id) ?? goLive.nameOf(id);
    if (!name) return undefined;
    return { id, name, kind: approved?.kind ?? 'creator', isVerified: approved?.kind === 'star', knownFor: approved?.kind === 'star' ? approved.knownFor : undefined,
      field: approved?.kind === 'star' ? starFieldOf(approved.field, approved.knownFor) : undefined, country: approved?.country, followers: followersOf.get(id)?.size ?? 0,
      isLive: !!live, isFollowed: (followingOf.get(me) ?? new Set()).has(id) };
  };
  /** A private chat between two people: from a match in Dating, or Friends who follow each other. One between the same two is kept. */
  const startChat = (a, b, names, room) => {
    const together = [...threads.values()].find((thread) => thread.people.includes(a) && thread.people.includes(b));
    if (together) return together.id;
    if (threads.size >= MAX_THREADS) return undefined;
    const thread = { id: randomUUID(), people: [a, b], names, room, at: now(), lastAt: now(), channel: newChannel() };
    thread.channel.thread = thread;
    threads.set(thread.id, thread);
    return thread.id;
  };
  const setFollows = (me, asked) => {
    const ids = people.allowedFollows(me, asked);
    for (const id of followingOf.get(me) ?? []) followersOf.get(id)?.delete(me);
    followingOf.set(me, new Set(ids));
    for (const id of ids) followersOf.set(id, (followersOf.get(id) ?? new Set()).add(me));
    if (followingOf.size > 100_000) followingOf.delete(followingOf.keys().next().value);
  };
  /** CineChat's Cinema spotlight on the Live screen: see spotlight.mjs. */
  const spotlight = makeSpotlight({ key: moviesKey, now, ...(spotlightFetcher && { fetcher: spotlightFetcher }) });
  /** Video dates between people, and a private chat when both tap the heart: see dating.mjs. */
  const dating = makeDating({ now, blocks, passFor: goLive.passFor, addReport: goLive.addReport,
    block: (me, who) => addBlock(me, who), isBlocked: (id) => (blockedUntil.get(id) ?? 0) > now(),
    startChat: (a, b, names) => startChat(a, b, names, 'dating'),
    closeChats: (a, b) => { for (const [id, thread] of threads) if (thread.people.includes(a) && thread.people.includes(b)) threads.delete(id); } });
  /** Everyone's public profile and who follows whom: see people.mjs. */
  const people = makePeople({ file: folder && joinPath(folder, 'people.json'), now, blocks, block: (me, who) => addBlock(me, who), followersOf, followingOf,
    cardOf: (id, me) => starCard(id, me), startChat: (a, b, names) => startChat(a, b, names, 'friends'), addReport: goLive.addReport });

  /** What the phone sees of its own sign-up. */
  const ownView = (one) => one && { id: one.id, kind: one.kind, name: one.name, bio: one.bio, knownFor: one.knownFor, field: one.field, link: one.link, topics: one.topics, languages: one.languages,
    gender: one.gender, hidesGender: !!one.hidesGender, country: one.country, birth: one.birth, agreed: true, status: one.status, note: one.note, at: one.at, decidedAt: one.decidedAt, idCheck: one.idCheck };

  /** Answers /talk/... and says whether it did. */
  const talk = async (req, res, url, helpers) => {
    if (!url.pathname.startsWith('/talk/')) return false;
    const { bodyOf, reply } = helpers;
    // Signed-in phones only.
    const pass = req.headers.authorization?.match(/^Bearer (\S{20,200})$/)?.[1];
    if (!pass || !knows(pass)) { reply(res, 401, { error: 'Sign in to Huddle to join CineChat.' }); return true; }
    const me = idOf(pass);
    // The person's profile name, sent by the phone with each look, so the room can show who's here.
    const name = cleanName(decodeURIComponent(String(req.headers['x-talk-name'] ?? '').slice(0, 200)));
    const path = url.pathname.slice('/talk/'.length);

    // The rooms, with how many are in each right now.
    if (path === 'rooms' && req.method === 'GET') {
      const summary = {};
      for (const [roomName, room] of rooms) { tidy(room); summary[roomName] = { online: here(room, me).length, messages: room.messages.length }; }
      reply(res, 200, { epoch, rooms: summary });
      return true;
    }
    if (path === 'inbox' && req.method === 'GET') { reply(res, 200, inboxOf(me)); return true; }
    // Which of the people this phone follows are live now: stars, and Live Connect providers in any topic.
    // The phone sends the ids it follows and gets back only those live. The list is also kept, in memory only, to
    // count each person's followers; only the count is ever shown, never who follows whom.
    if (path === 'live/followed' && req.method === 'POST') {
      const body = await bodyOf(req, res);
      if (!body) return true;
      const ids = Array.isArray(body.json?.ids) ? body.json.ids.filter(isId).slice(0, 300) : [];
      setFollows(me, ids.filter((id) => id !== me));
      const live = [];
      for (const id of ids) {
        const one = goLive.liveNow(id);
        if (one && !blocks(id, me) && !blocks(me, id)) live.push({ id, name: one.name, kind: one.kind, title: one.title, topic: one.topic, mode: one.mode, startedAt: one.startedAt, isCharity: !!one.charity, private: goLive.privateFor(id, me) ?? undefined });
      }
      // Everyone followed, for the Following list: who they are, live or not. Someone never seen on Huddle is left out.
      const people = ids.filter((id) => !blocks(id, me) && !blocks(me, id)).map((id) => starCard(id, me)).filter(Boolean);
      reply(res, 200, { live: live.sort((a, b) => b.startedAt - a.startedAt), people });
      return true;
    }
    // How many people follow someone, for their profile.
    const followersAsk = /^live\/followers\/([\w-]{1,80})$/.exec(path);
    if (followersAsk && req.method === 'GET') { reply(res, 200, { followers: followersOf.get(followersAsk[1])?.size ?? 0 }); return true; }
    // Signing up to go live: the person's own sign-up, sending one, and taking it back.
    if (path === 'live/me' && req.method === 'GET') { reply(res, 200, { application: ownView(applications.get(me)) ?? null }); return true; }
    if (path === 'live/me' && req.method === 'DELETE') { applications.delete(me); reply(res, 200, { application: null }); return true; }
    // A host's own choice, changed any time with no new review: not shown when callers pick Women or Men, only under Anyone.
    if (path === 'live/gender-filter' && req.method === 'POST') {
      const body = await bodyOf(req, res);
      if (!body) return true;
      const one = applications.get(me);
      if (!one) { reply(res, 404, { error: 'Sign up first.' }); return true; }
      one.hidesGender = body.json?.hides === true;
      reply(res, 200, { application: ownView(one) });
      return true;
    }
    if (path === 'live/apply' && req.method === 'POST') {
      const body = await bodyOf(req, res);
      if (!body) return true;
      if ((blockedUntil.get(me) ?? 0) > now()) { reply(res, 403, { error: 'blocked', until: blockedUntil.get(me) }); return true; }
      const times = (applied.get(me) ?? []).filter((at) => now() - at < HOUR);
      if (times.length >= 5) { reply(res, 429, { error: 'You’ve sent this a lot. Try again later.' }); return true; }
      const { form, problem } = readApplication(body.json);
      if (problem) { reply(res, 400, { error: problem }); return true; }
      const before = applications.get(me);
      // An approved person who changes their details goes back to review, so the badge always matches what was checked.
      applied.set(me, [...times, now()]);
      // One-to-one calls start at once, like Go live (the ID check comes with the first withdrawal); the blue tick waits for review.
      const isNow = autoApprove || form.kind === 'connect';
      const one = { id: before?.id ?? randomUUID(), userId: me, ...form, status: isNow ? 'approved' : 'waiting', note: undefined, at: now(), decidedAt: isNow ? now() : undefined, idCheck: form.kind === 'connect' ? 'at-withdraw' : 'not-connected' };
      // HUDDLE_AUTO_APPROVE=1, for testing on one computer only: a sign-up is approved as soon as it's sent.
      applications.set(me, one);
      if (applications.size > 20_000) applications.delete(applications.keys().next().value);
      reply(res, 200, { application: ownView(one) });
      return true;
    }
    if ((path.startsWith('live/') || path.startsWith('connect/')) && await goLive.handle(path, req, res, me, name, { ...helpers, pass })) return true;
    if (path.startsWith('roomlive/') && await roomLive.handle(path, req, res, me, name, { ...helpers, pass })) return true;
    if (path.startsWith('dating/') && await dating.handle(path, req, res, me, name, helpers)) return true;
    if (path === 'spotlight') return spotlight.handle(req, res, helpers);
    if (path.startsWith('people/') && await people.handle(path, req, res, me, name, helpers)) return true;
    // Star Live: verified stars live with fans now, newest first. Stars get their tick on the Mac review page;
    // until one is approved and goes live, it's empty.
    // Stars on Huddle: approved stars only, by most followers, found by name or what they're known for, and by field.
    if (path === 'stars' && req.method === 'GET') {
      const asked = new URL(req.url, 'http://x').searchParams;
      const words = String(asked.get('q') ?? '').trim().toLowerCase().slice(0, 40);
      const field = starFields.includes(asked.get('field')) ? asked.get('field') : undefined;
      const stars = [...applications.entries()].filter(([id, one]) => one.kind === 'star' && one.status === 'approved' && id !== me && !blocks(id, me) && !blocks(me, id))
        .map(([id]) => starCard(id, me)).filter(Boolean)
        .filter((one) => (!field || one.field === field) && (!words || one.name.toLowerCase().includes(words) || (one.knownFor ?? '').toLowerCase().includes(words)))
        .sort((a, b) => Number(b.isLive) - Number(a.isLive) || b.followers - a.followers || a.name.localeCompare(b.name)).slice(0, 50);
      reply(res, 200, { stars });
      return true;
    }
    // One person's page: who they are, followers, and their live now if they're on.
    const starAsk = /^stars\/([\w-]{1,80})$/.exec(path);
    if (starAsk && starAsk[1] !== 'live' && req.method === 'GET') {
      const id = starAsk[1];
      const card = !blocks(id, me) && !blocks(me, id) ? starCard(id, me) : undefined;
      if (!card) { reply(res, 404, { error: 'Not found' }); return true; }
      const one = applications.get(id);
      const live = goLive.liveNow(id);
      reply(res, 200, { star: { ...card, bio: one?.status === 'approved' ? one.bio : undefined, languages: one?.status === 'approved' ? one.languages : undefined },
        live: live && live.mode === 'group' ? { title: live.title, viewers: live.viewers, startedAt: live.startedAt, topic: live.topic, isCharity: !!live.charity, private: goLive.privateFor(id, me) ?? undefined } : null });
      return true;
    }
    if (path === 'stars/live' && req.method === 'GET') {
      const live = goLive.starsLive().filter((star) => !blocks(star.id, me) && !blocks(me, star.id)).slice(0, 200)
        .map(({ id, name, title, viewers, startedAt, kind, topic, charity, country, language }) => ({ id, name, title, viewers, startedAt, isStar: kind === 'star', isOfficial: kind === 'connect', topic, isCharity: !!charity, country, language }));
      reply(res, 200, { live });
      return true;
    }
    // Live Connect: how many verified providers are online, by topic, gender, country and way of talking.
    // Only counts, no names. Providers go online once sign-up and approval are built; until then it's empty.
    if (path === 'connect/online' && req.method === 'GET') {
      const online = {};
      for (const provider of goLive.connectOnline()) {
        const key = `${provider.topic}|${provider.gender}|${provider.country}|${provider.mode}`;
        online[key] = (online[key] ?? 0) + 1;
      }
      reply(res, 200, { online });
      return true;
    }

    // Asking someone met in a room for a private chat.
    if (path === 'requests' && req.method === 'POST') {
      const body = await bodyOf(req, res);
      if (!body) return true;
      const { to, toName, room } = body.json ?? {};
      if (!isId(to) || to === me || !isTalkRoom(room) || !name) { reply(res, 400, { error: 'Bad request' }); return true; }
      if ((blockedUntil.get(me) ?? 0) > now()) { reply(res, 403, { error: 'blocked', until: blockedUntil.get(me) }); return true; }
      const times = (asked.get(me) ?? []).filter((at) => now() - at < HOUR);
      if (times.length >= 5) { reply(res, 429, { error: 'You’ve sent a lot of chat requests. Try again later.' }); return true; }
      const already = [...requests.values()].find((request) => request.status === 'waiting' && ((request.from === me && request.to === to) || (request.from === to && request.to === me)));
      const together = [...threads.values()].find((thread) => thread.people.includes(me) && thread.people.includes(to));
      if (together) { reply(res, 200, { chat: together.id }); return true; }
      if (already) { reply(res, 200, { request: already.id }); return true; }
      asked.set(me, [...times, now()]);
      const id = randomUUID();
      // Someone who blocked the sender never sees it; the sender isn't told.
      requests.set(id, { id, from: me, fromName: name, to, toName: cleanName(toName) || 'Someone', room, status: blocks(to, me) ? 'blocked' : 'waiting', at: now() });
      if (requests.size > 20_000) requests.delete(requests.keys().next().value);
      reply(res, 200, { request: id });
      return true;
    }
    const answerMatch = path.match(/^requests\/([\w-]{8,80})$/);
    if (answerMatch && req.method === 'POST') {
      const body = await bodyOf(req, res);
      if (!body) return true;
      const request = requests.get(answerMatch[1]);
      const { answer } = body.json ?? {};
      if (!request || request.to !== me || request.status !== 'waiting' || !['accept', 'decline', 'block'].includes(answer)) { reply(res, 400, { error: 'Bad request' }); return true; }
      if (answer === 'block') {
        request.status = 'blocked';
        addBlock(me, request.from, request.fromName);
        reply(res, 200, {});
        return true;
      }
      if (answer === 'decline') { request.status = 'declined'; reply(res, 200, {}); return true; }
      if (threads.size >= MAX_THREADS) { reply(res, 507, { error: 'Too many chats right now.' }); return true; }
      request.status = 'accepted';
      const thread = { id: randomUUID(), people: [request.from, me], names: { [request.from]: request.fromName, [me]: name || request.toName }, room: request.room, at: now(), lastAt: now(), channel: newChannel() };
      thread.channel.thread = thread;
      threads.set(thread.id, thread);
      reply(res, 200, { chat: thread.id });
      return true;
    }
    // Blocking someone from a room or a private chat: no more requests from them, and any chat between them closes.
    if (path === 'block' && req.method === 'POST') {
      const body = await bodyOf(req, res);
      if (!body) return true;
      const { who, name: theirName } = body.json ?? {};
      if (!isId(who) || who === me) { reply(res, 400, { error: 'Bad request' }); return true; }
      addBlock(me, who, theirName);
      for (const [id, thread] of threads) if (thread.people.includes(me) && thread.people.includes(who)) threads.delete(id);
      for (const request of requests.values()) if (request.from === who && request.to === me && request.status === 'waiting') request.status = 'blocked';
      reply(res, 200, {});
      return true;
    }

    // The people this person blocked, for Settings, and unblocking one of them.
    if (path === 'blocks' && req.method === 'GET') {
      reply(res, 200, { blocked: [...(blocked.get(me) ?? [])].map((id) => ({ id, name: blockedNames.get(id) ?? people.nameOf(id) ?? goLive.nameOf(id) ?? 'Someone' })) });
      return true;
    }
    if (path === 'unblock' && req.method === 'POST') {
      const body = await bodyOf(req, res);
      if (!body) return true;
      const { who } = body.json ?? {};
      if (!isId(who)) { reply(res, 400, { error: 'Bad request' }); return true; }
      blocked.get(me)?.delete(who);
      if (blocked.get(me)?.size === 0) blocked.delete(me);
      saveBlocks();
      reply(res, 200, {});
      return true;
    }

    // Deleting everything CineChat has from this person: their room messages, private chats and requests. A reported
    // message stays held for its week, and a block for its time, so deleting can't be used to dodge them.
    if (path === 'forget' && req.method === 'POST') {
      for (const room of rooms.values()) {
        room.messages = room.messages.filter((message) => message.userId !== me || message.reports?.size);
        room.ids = new Set(room.messages.map((message) => message.id));
        room.seen.delete(me); room.typing.delete(me); room.rev++;
        wake(room);
      }
      for (const [id, thread] of threads) if (thread.people.includes(me)) threads.delete(id);
      dropMedia((one) => one.by === me || !threads.has(one.threadId));
      for (const [id, request] of requests) if (request.from === me || request.to === me) requests.delete(id);
      blocked.delete(me); saveBlocks();
      asked.delete(me);
      reply(res, 200, {});
      return true;
    }

    // A private chat: only its two people.
    dropQuiet();
    const chatMatch = path.match(/^chats\/([\w-]{8,80})(?:\/(typing|report|react|media))?$/);
    const mediaMatch = path.match(/^chats\/([\w-]{8,80})\/media\/([a-f0-9]{24})$/);
    if (mediaMatch && req.method === 'GET') {
      // A photo, clip or voice note: only for the two people in the chat.
      const thread = threads.get(mediaMatch[1]);
      tidyMedia();
      const one = media.get(mediaMatch[2]);
      if (!thread || !thread.people.includes(me) || !one || one.threadId !== thread.id) { reply(res, 404, { error: 'gone' }); return true; }
      reply(res, 200, { kind: one.kind, format: one.format, data: one.data });
      return true;
    }
    if (chatMatch) {
      const thread = threads.get(chatMatch[1]);
      if (!thread || !thread.people.includes(me)) { reply(res, 404, { error: 'This chat has ended.' }); return true; }
      await inChannel(req, res, url, { ...helpers, pass }, thread.channel, me, name, chatMatch[2], threadMs);
      return true;
    }

    // A language room.
    const roomMatch = path.match(/^([a-z0-9-]{3,40})(?:\/(typing|report|react))?$/);
    if (!roomMatch || !isTalkRoom(roomMatch[1])) { reply(res, 404, { error: 'Not found' }); return true; }
    const room = roomFor(roomMatch[1]);
    if (!room) { reply(res, 507, { error: 'Too many rooms right now.' }); return true; }
    await inChannel(req, res, url, helpers, room, me, name, roomMatch[2], keepMs, roomMatch[1]);
    return true;
  };
  /** For whoever reviews reports: what's held now. Not reachable from the internet. */
  talk.heldReports = () => held.map((message) => ({ ...message }));
  /** The review page: every reported message, newest first, with how often its writer was reported and whether they're blocked. */
  talk.cases = () => [...cases.values()].reverse().map((one) => ({ ...one, reportsAgainst: reportsAgainst.get(one.userId)?.size ?? 0,
    strikes: (strikes.get(one.userId) ?? []).filter((at) => now() - at < STRIKE_DAYS * DAY).length, blockedUntil: (blockedUntil.get(one.userId) ?? 0) > now() ? blockedUntil.get(one.userId) : undefined }));
  /** The review page: reports from calls, and the owner's decision on one. */
  talk.callReports = () => goLive.reports();
  talk.decideCallReport = (id, decision) => {
    const about = goLive.reports().find((one) => one.id === id)?.about;
    const isDone = goLive.decideReport(id, decision, strike);
    if (isDone && decision === 'block' && about) dating.drop(about);
    return isDone;
  };
  talk.hasVideo = goLive.hasVideo;
  talk.datingPhotos = () => dating.photoList();
  talk.profilePhotos = () => people.photoList();
  /** Deletes the account from CineChat, Live and dating: sign-ups, follows, private chats, requests, blocks and room messages. */
  talk.forget = (pass) => {
    const me = idOf(pass);
    applications.delete(me); applied.delete(me); asked.delete(me); strikes.delete(me); blockedUntil.delete(me); reportsAgainst.delete(me); blocked.delete(me); saveBlocks();
    for (const who of blocked.values()) who.delete(me);
    for (const id of followingOf.get(me) ?? []) followersOf.get(id)?.delete(me);
    for (const id of followersOf.get(me) ?? []) followingOf.get(id)?.delete(me);
    followingOf.delete(me); followersOf.delete(me);
    for (const [id, thread] of threads) if (thread.people.includes(me)) threads.delete(id);
    for (const [id, request] of requests) if (request.from === me || request.to === me) requests.delete(id);
    for (const room of rooms.values()) {
      room.messages = room.messages.filter((one) => { const isMine = one.userId === me; if (isMine) room.ids.delete(one.id); return !isMine; });
      room.rev += 1;
    }
    people.forget(me); dating.forget(me); goLive.forget(me); roomLive.forget(me);
  };
  talk.decideProfilePhoto = (id, decision) => people.decidePhoto(id, decision);
  talk.charityLives = () => goLive.charityLives();
  talk.charityTotals = () => goLive.charityTotals();
  talk.resumeCharity = (hostId) => goLive.resumeCharity(hostId);
  talk.confirmCharityGift = (message) => goLive.confirmGift(message);
  talk.charityPartner = () => goLive.charityPartner();
  talk.isCharityPartnerAddress = (given) => goLive.isPartnerAddress(given);
  talk.decideDatingPhoto = (id, decision) => dating.decidePhoto(id, decision);
  /** The review page: sign-ups to go live, waiting ones first, then the newest. */
  talk.applications = () => [...applications.values()].sort((a, b) => (a.status === 'waiting' ? 0 : 1) - (b.status === 'waiting' ? 0 : 1) || b.at - a.at)
    .map((one) => ({ ...one, age: ageOn(one.birth, new Date(now())) }));
  /** The owner's decision on a sign-up: approve it, which gives the badge or tick, or decline it with a reason they see. */
  talk.decideApplication = (id, decision, note) => {
    const one = [...applications.values()].find((application) => application.id === id);
    if (!one || !['approve', 'decline'].includes(decision)) return false;
    one.status = decision === 'approve' ? 'approved' : 'declined';
    one.note = decision === 'decline' ? (cleanText(note ?? '').slice(0, 300) || 'Your sign-up wasn’t approved this time.') : undefined;
    one.decidedAt = now();
    return true;
  };
  /** The owner's decision on a case: block the writer (24 hours, or a week for a repeat), keep the message, or lift a block. */
  talk.decide = (id, decision) => {
    const one = cases.get(id);
    if (!one) return false;
    const found = [...rooms.values(), ...[...threads.values()].map((thread) => thread.channel)].map((channel) => [channel, channel.messages.find((message) => message.id === id)]).find(([, message]) => message);
    if (decision === 'block') {
      if (found) { found[1].removed = true; changed(found[0], found[1]); }
      one.until = strike(one.userId);
      one.status = 'blocked';
    } else if (decision === 'keep') {
      one.status = 'kept';
    } else if (decision === 'lift') {
      blockedUntil.delete(one.userId);
      one.status = 'lifted';
    } else return false;
    one.decidedBy = 'owner';
    return true;
  };
  talk.save = () => goLive.save();
  return talk;
}
