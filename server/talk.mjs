// Movie talk: one open chat room per movie language, such as Telugu or Hindi, where people talk about films.
// Unlike private chats, a room has no member limit. Test version: kept in memory.
//
// Privacy and safety:
// - Only phones signed in to Huddle's server can read or write. The server works out who wrote a message from the
//   phone's pass; the phone can't claim to be someone else.
// - Everyone sees a message's words, the writer's profile name and the time. Nothing else: no phone number, no account,
//   no pass. Each writer has a room id made from their pass that can't be turned back into it.
// - Messages are deleted after a few hours (HUDDLE_TALK_HOURS, 3 by default). A reported message is held apart, out of
//   sight, for a week (HUDDLE_TALK_REPORT_DAYS) so a report can be looked at, then deleted too.
// - Limits against spam: 500 characters, one message every 1.5 seconds and 15 a minute per person; three reports hide it.
import { createHash, randomUUID } from 'node:crypto';

const KEEP = 300; // the most messages kept per room, however recent
const MAX_TALK_ROOMS = 40;
const MOST_TEXT = 500;
const MOST_NAME = 40;
const ONLINE_MS = 60_000; // someone who looked in the last minute counts as here
const HIDDEN_AFTER = 3; // reports from different people that hide a message
const HOUR = 3_600_000;

/** Rooms are movies-<language>, such as movies-telugu. Nothing else is opened here. */
export const isTalkRoom = (room) => /^movies-[a-z]{2,20}$/.test(room ?? '');

/** A name as shown to everyone: one line, no invisible or control characters, at most 40 letters. */
export const cleanName = (name) => (typeof name === 'string' ? name : '')
  .replace(/[\p{Cc}\p{Cf}\u2028\u2029]/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, MOST_NAME);
/** Words as shown: no invisible or control characters except line breaks, at most 3 blank lines in a row. */
export const cleanText = (text) => (typeof text === 'string' ? text : '')
  .replace(/\r\n?/g, '\n').replace(/[\p{Cf}\u2028\u2029]|(?!\n)\p{Cc}/gu, '').replace(/\n{4,}/g, '\n\n\n').trim();

/**
 * `knows(pass)` says whether a pass belongs to a phone signed in to Huddle's server.
 * `keepHours` and `reportDays` say how long messages, and reported ones, are kept.
 */
export function makeTalk({ now = Date.now, waitMs = 25_000, knows = () => false, keepHours = 3, reportDays = 7 } = {}) {
  const epoch = randomUUID();
  const rooms = new Map();
  /** Reported messages, out of sight, until they're looked at or a week has gone. */
  const held = [];
  const keepMs = Math.max(0.1, Number(keepHours) || 3) * HOUR;
  const holdMs = Math.max(1, Number(reportDays) || 7) * 24 * HOUR;
  // A different secret each start, so room ids can't be matched up with anything else.
  const salt = randomUUID();
  const idOf = (pass) => createHash('sha256').update(`talk:${salt}:${pass}`).digest('base64url').slice(0, 16);

  const roomFor = (name) => {
    let room = rooms.get(name);
    if (!room && rooms.size < MAX_TALK_ROOMS) {
      room = { next: 1, messages: [], ids: new Set(), seen: new Map(), sent: new Map(), waiting: new Set() };
      rooms.set(name, room);
    }
    return room;
  };
  /** Old messages go: from the room after a few hours, from the held reports after a week. */
  const tidy = (room) => {
    const oldest = now() - keepMs;
    while (room.messages.length && (room.messages[0].sentAt < oldest || room.messages.length > KEEP)) {
      const gone = room.messages.shift();
      room.ids.delete(gone.id);
      if (gone.reports?.size) held.push({ ...gone, reports: [...gone.reports], heldAt: now() });
    }
    while (held.length && held[0].heldAt < now() - holdMs) held.shift();
    if (held.length > 2000) held.splice(0, held.length - 2000);
  };
  const online = (room) => {
    const since = now() - ONLINE_MS;
    for (const [user, at] of room.seen) if (at < since) room.seen.delete(user);
    return room.seen.size;
  };
  /** What a phone is shown: the words, name and time. A hidden message keeps its place with no words. */
  const shown = ({ n, id, userId, name, text, sentAt, reports }) => (reports?.size >= HIDDEN_AFTER
    ? { n, id, userId, name, text: '', sentAt, isHidden: true }
    : { n, id, userId, name, text, sentAt });
  const wake = (room) => { for (const finish of [...room.waiting]) finish(); };

  /** Too many messages too fast is refused: one every 1.5 seconds, 15 a minute. */
  const mayPost = (room, user) => {
    const times = (room.sent.get(user) ?? []).filter((at) => now() - at < 60_000);
    if (times.length >= 15 || (times.length && now() - times[times.length - 1] < 1500)) return false;
    room.sent.set(user, [...times, now()]);
    if (room.sent.size > 5000) room.sent.clear();
    return true;
  };

  /** Answers /talk/... and says whether it did. */
  const talk = async (req, res, url, { bodyOf, reply }) => {
    const match = url.pathname.match(/^\/talk\/([a-z0-9-]{3,40})(\/report)?$/);
    if (!match) return false;
    const [, name, report] = match;
    if (!isTalkRoom(name)) { reply(res, 404, { error: 'Not found' }); return true; }
    // Signed-in phones only.
    const pass = req.headers.authorization?.match(/^Bearer (\S{20,200})$/)?.[1];
    if (!pass || !knows(pass)) { reply(res, 401, { error: 'Sign in to Huddle to join movie talk.' }); return true; }
    const me = idOf(pass);
    const room = roomFor(name);
    if (!room) { reply(res, 507, { error: 'Too many rooms right now.' }); return true; }
    tidy(room);

    if (req.method === 'GET' && !report) {
      const after = Number(url.searchParams.get('after') ?? 0);
      if (!Number.isInteger(after) || after < 0) { reply(res, 400, { error: 'Bad request' }); return true; }
      room.seen.set(me, now());
      const answer = () => { tidy(room); reply(res, 200, { epoch, you: me, keepHours: keepMs / HOUR, next: room.next, online: online(room), messages: room.messages.filter((message) => message.n >= after).map(shown) }); };
      if (url.searchParams.get('wait') !== '1' || after < room.next) { answer(); return true; }
      const finish = () => { clearTimeout(timer); room.waiting.delete(finish); if (!res.destroyed) answer(); };
      const timer = setTimeout(finish, waitMs);
      room.waiting.add(finish);
      res.on('close', () => { clearTimeout(timer); room.waiting.delete(finish); });
      return true;
    }
    if (req.method !== 'POST') { reply(res, 405, { error: 'Not allowed' }); return true; }
    const body = await bodyOf(req, res);
    if (!body) return true;
    const sent = body.json ?? {};

    if (report) {
      const message = room.messages.find((one) => one.id === sent.messageId);
      if (!message) { reply(res, 400, { error: 'Bad request' }); return true; }
      // The writer's own reports don't count.
      if (me !== message.userId) (message.reports ??= new Set()).add(me);
      reply(res, 200, {});
      return true;
    }

    const words = cleanText(sent.text);
    const person = cleanName(sent.name);
    if (typeof sent.id !== 'string' || !/^[\w-]{1,80}$/.test(sent.id) || !person || !words || words.length > MOST_TEXT) {
      reply(res, 400, { error: 'Bad request' });
      return true;
    }
    if (room.ids.has(sent.id)) { reply(res, 200, { you: me }); return true; }
    if (!mayPost(room, me)) { reply(res, 429, { error: 'Slow down a little.' }); return true; }
    room.ids.add(sent.id);
    room.messages.push({ n: room.next++, id: sent.id, userId: me, name: person, text: words, sentAt: now() });
    tidy(room);
    room.seen.set(me, now());
    wake(room);
    reply(res, 200, { you: me });
    return true;
  };
  /** For whoever reviews reports: what's held now. Not reachable from the internet. */
  talk.heldReports = () => held.map((message) => ({ ...message }));
  return talk;
}
