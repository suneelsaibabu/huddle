// CineChat, in the Live tab: one open chat room per movie language, such as Telugu or Hindi, where people talk about
// films, and private chats that start only when someone accepts a chat request. Test version: kept in memory.
//
// Privacy and safety:
// - Only phones signed in to Huddle's server can read or write. The server works out who wrote a message from the
//   phone's pass; a phone can't claim to be someone else.
// - Others see a person's profile name, their words and the time. Nothing else: no phone number, account or pass. Each
//   person has an id made from their pass, with a secret that changes each start, so it can't be turned back into it.
// - Room messages are deleted after a few hours (HUDDLE_TALK_HOURS, 3 by default). A reported message is held apart, out
//   of sight, for a week (HUDDLE_TALK_REPORT_DAYS) so it can be checked, then deleted too. Private chats keep a week.
// - A private chat opens only when the other person accepts. They can decline, or block: someone blocked can't send
//   them another request, and an open chat between them closes.
// - Limits against spam: 500 characters; one message every 1.5 seconds and 15 a minute per person; 5 chat requests an
//   hour; three reports hide a message for everyone.
import { createHash, randomUUID } from 'node:crypto';

const KEEP = 300; // the most messages kept per room or chat
const MAX_TALK_ROOMS = 40;
const MAX_THREADS = 5000;
const MOST_TEXT = 500;
const MOST_NAME = 40;
const ONLINE_MS = 60_000; // someone who looked in the last minute counts as here
const TYPING_MS = 6_000;
const HIDDEN_AFTER = 3; // reports from different people that hide a message
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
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
export function makeTalk({ now = Date.now, waitMs = 25_000, knows = () => false, keepHours = 3, reportDays = 7 } = {}) {
  const epoch = randomUUID();
  const rooms = new Map();
  const threads = new Map(); // private chats, by id
  const requests = new Map(); // chat requests, by id
  const blocked = new Map(); // person → the people they blocked
  const asked = new Map(); // person → when they sent requests, for the hourly limit
  const held = []; // reported messages, out of sight
  const keepMs = Math.max(0.1, Number(keepHours) || 3) * HOUR;
  const holdMs = Math.max(1, Number(reportDays) || 7) * DAY;
  const threadMs = 7 * DAY;
  // A different secret each start, so ids can't be matched up with anything else.
  const salt = randomUUID();
  const idOf = (pass) => createHash('sha256').update(`talk:${salt}:${pass}`).digest('base64url').slice(0, 16);
  const blocks = (a, b) => !!blocked.get(a)?.has(b);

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
    const isHidden = (message.reports?.size ?? 0) >= HIDDEN_AFTER;
    const reactions = {};
    const mine = [];
    for (const [emoji, people] of message.reactions ?? []) if (people.size) { reactions[emoji] = people.size; if (people.has(me)) mine.push(emoji); }
    return {
      n: message.n, rev: message.rev, id: message.id, userId: message.userId, name: message.name, text: isHidden ? '' : message.text, sentAt: message.sentAt,
      ...(isHidden && { isHidden: true }), ...(message.replyTo && !isHidden && { replyTo: message.replyTo }),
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
  const inChannel = async (req, res, url, { bodyOf, reply }, channel, me, name, action, lasts, roomName) => {
    tidy(channel, lasts);
    if (req.method === 'GET' && !action) {
      const after = Number(url.searchParams.get('after') ?? 0);
      if (!Number.isInteger(after) || after < 0) return reply(res, 400, { error: 'Bad request' });
      if (name) channel.seen.set(me, { at: now(), name });
      const answer = () => {
        tidy(channel, lasts);
        reply(res, 200, {
          epoch, you: me, keepHours: lasts / HOUR, next: channel.rev, online: here(channel, me).length, people: here(channel, me), typing: typingIn(channel, me),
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
        if (before < HIDDEN_AFTER && found.reports.size >= HIDDEN_AFTER) changed(channel, found);
      }
      return reply(res, 200, {});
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
    if (!isId(sent.id) || !person || !words || words.length > MOST_TEXT) return reply(res, 400, { error: 'Bad request' });
    if (channel.ids.has(sent.id)) return reply(res, 200, { you: me });
    if (!mayPost(channel, me)) return reply(res, 429, { error: 'Slow down a little.' });
    const answering = isId(sent.replyTo) ? message(sent.replyTo) : undefined;
    channel.ids.add(sent.id);
    const made = { n: channel.n++, id: sent.id, userId: me, name: person, text: words, sentAt: now(),
      ...(answering && { replyTo: { id: answering.id, name: answering.name, text: (answering.reports?.size ?? 0) >= HIDDEN_AFTER ? '' : answering.text.slice(0, 90) } }) };
    channel.messages.push(made);
    channel.typing.delete(me);
    if (roomName) channel.seen.set(me, { at: now(), name: person });
    changed(channel, made);
    tidy(channel, lasts);
    return reply(res, 200, { you: me });
  };

  /** A person's chat requests and private chats, for the Live tab. */
  const inboxOf = (me) => {
    const open = (request) => request.status === 'waiting' && now() - request.at < 7 * DAY;
    const all = [...requests.values()];
    const chats = [...threads.values()].filter((thread) => thread.people.includes(me)).map((thread) => {
      const other = thread.people.find((person) => person !== me);
      tidy(thread.channel, threadMs);
      const last = thread.channel.messages.at(-1);
      return { id: thread.id, withId: other, name: thread.names[other], room: thread.room, ...(last && { last: { text: last.text, sentAt: last.sentAt, isMine: last.userId === me } }), at: last?.sentAt ?? thread.at };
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

    // Asking someone met in a room for a private chat.
    if (path === 'requests' && req.method === 'POST') {
      const body = await bodyOf(req, res);
      if (!body) return true;
      const { to, toName, room } = body.json ?? {};
      if (!isId(to) || to === me || !isTalkRoom(room) || !name) { reply(res, 400, { error: 'Bad request' }); return true; }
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
        blocked.set(me, new Set([...(blocked.get(me) ?? []), request.from]));
        reply(res, 200, {});
        return true;
      }
      if (answer === 'decline') { request.status = 'declined'; reply(res, 200, {}); return true; }
      if (threads.size >= MAX_THREADS) { reply(res, 507, { error: 'Too many chats right now.' }); return true; }
      request.status = 'accepted';
      const thread = { id: randomUUID(), people: [request.from, me], names: { [request.from]: request.fromName, [me]: name || request.toName }, room: request.room, at: now(), channel: newChannel() };
      threads.set(thread.id, thread);
      reply(res, 200, { chat: thread.id });
      return true;
    }
    // Blocking someone from a room or a private chat: no more requests from them, and any chat between them closes.
    if (path === 'block' && req.method === 'POST') {
      const body = await bodyOf(req, res);
      if (!body) return true;
      const { who } = body.json ?? {};
      if (!isId(who) || who === me) { reply(res, 400, { error: 'Bad request' }); return true; }
      blocked.set(me, new Set([...(blocked.get(me) ?? []), who]));
      for (const [id, thread] of threads) if (thread.people.includes(me) && thread.people.includes(who)) threads.delete(id);
      for (const request of requests.values()) if (request.from === who && request.to === me && request.status === 'waiting') request.status = 'blocked';
      reply(res, 200, {});
      return true;
    }

    // A private chat: only its two people.
    const chatMatch = path.match(/^chats\/([\w-]{8,80})(?:\/(typing|report|react))?$/);
    if (chatMatch) {
      const thread = threads.get(chatMatch[1]);
      if (!thread || !thread.people.includes(me)) { reply(res, 404, { error: 'This chat has ended.' }); return true; }
      await inChannel(req, res, url, helpers, thread.channel, me, name, chatMatch[2], threadMs);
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
  return talk;
}
