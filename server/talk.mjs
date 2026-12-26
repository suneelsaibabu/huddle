// Movie talk: one open chat room per movie language, such as Telugu or Hindi, where anyone can talk about films.
// Unlike private chats, a room has no member limit. Test version: kept in memory, the newest messages only.
import { randomUUID } from 'node:crypto';

const KEEP = 300; // messages kept per room
const MAX_TALK_ROOMS = 40;
const MOST_TEXT = 500;
const MOST_NAME = 40;
const ONLINE_MS = 60_000; // someone who looked in the last minute counts as here
const HIDDEN_AFTER = 3; // reports from different people that hide a message

/** Rooms are movies-<language>, such as movies-telugu. Nothing else is opened here. */
export const isTalkRoom = (room) => /^movies-[a-z]{2,20}$/.test(room ?? '');

export function makeTalk({ now = Date.now, waitMs = 25_000 } = {}) {
  const epoch = randomUUID();
  const rooms = new Map();
  const roomFor = (name) => {
    let room = rooms.get(name);
    if (!room && rooms.size < MAX_TALK_ROOMS) {
      room = { next: 1, messages: [], ids: new Set(), seen: new Map(), sent: new Map(), waiting: new Set() };
      rooms.set(name, room);
    }
    return room;
  };
  const online = (room) => {
    const since = now() - ONLINE_MS;
    for (const [user, at] of room.seen) if (at < since) room.seen.delete(user);
    return room.seen.size;
  };
  /** What a phone is shown: hidden messages keep their place with no words. */
  const shown = (message) => (message.reports?.size >= HIDDEN_AFTER ? { ...message, text: '', isHidden: true, reports: undefined } : { ...message, reports: undefined });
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
  return async function talk(req, res, url, { bodyOf, reply }) {
    const match = url.pathname.match(/^\/talk\/([a-z0-9-]{3,40})(\/report)?$/);
    if (!match) return false;
    const [, name, report] = match;
    if (!isTalkRoom(name)) { reply(res, 404, { error: 'Not found' }); return true; }
    const room = roomFor(name);
    if (!room) { reply(res, 507, { error: 'Too many rooms right now.' }); return true; }

    if (req.method === 'GET' && !report) {
      const user = url.searchParams.get('user') ?? '';
      const after = Number(url.searchParams.get('after') ?? 0);
      if (!/^[\w-]{1,80}$/.test(user) || !Number.isInteger(after) || after < 0) { reply(res, 400, { error: 'Bad request' }); return true; }
      room.seen.set(user, now());
      const answer = () => reply(res, 200, { epoch, next: room.next, online: online(room), messages: room.messages.filter((message) => message.n >= after).map(shown) });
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
      const { messageId, by } = sent;
      const message = room.messages.find((one) => one.id === messageId);
      if (typeof by !== 'string' || !/^[\w-]{1,80}$/.test(by) || !message) { reply(res, 400, { error: 'Bad request' }); return true; }
      if (by !== message.userId) (message.reports ??= new Set()).add(by);
      wake(room);
      reply(res, 200, {});
      return true;
    }

    const { id, userId, name: who, text } = sent;
    const words = typeof text === 'string' ? text.trim() : '';
    const person = typeof who === 'string' ? who.trim().slice(0, MOST_NAME) : '';
    if (typeof id !== 'string' || !/^[\w-]{1,80}$/.test(id) || typeof userId !== 'string' || !/^[\w-]{1,80}$/.test(userId) || !person || !words || words.length > MOST_TEXT) {
      reply(res, 400, { error: 'Bad request' });
      return true;
    }
    if (room.ids.has(id)) { reply(res, 200, {}); return true; }
    if (!mayPost(room, userId)) { reply(res, 429, { error: 'Slow down a little.' }); return true; }
    room.ids.add(id);
    room.messages.push({ n: room.next++, id, userId, name: person, text: words, sentAt: now() });
    if (room.messages.length > KEEP) room.ids.delete(room.messages.shift().id);
    room.seen.set(userId, now());
    wake(room);
    reply(res, 200, {});
    return true;
  };
}
