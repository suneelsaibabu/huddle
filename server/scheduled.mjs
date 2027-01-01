// Messages written now and sent later: "Happy birthday!" at midnight on Friday. Huddle's server keeps them and sends
// them at their time, even when the phone is off. Only the person who wrote one sees it until it sends; they can change
// or cancel it before then. Kept in scheduled.json beside the chats.
// A reminder is the same, but it isn't sent to anyone: at its time only its writer gets an alert ("Call Sundar").
// A message can also tell its writer when it has gone (`tellMe`).
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

const minute = 60_000;
const day = 24 * 60 * minute;
/** The soonest a message can be set for, and the furthest ahead. */
export const scheduleLimits = { soonest: minute, furthest: 366 * day, perChat: 20, mostText: 2000 };

export function makeScheduled({ file, now = Date.now, groups, sent = () => {}, alert = () => {}, every = 20_000 } = {}) {
  /** @type {{ id: string; from: string; chat: string; text: string; at: number; made: number; kind?: 'message' | 'reminder'; tellMe?: boolean }[]} */
  let list = [];
  if (file && existsSync(file)) { try { const saved = JSON.parse(readFileSync(file, 'utf8')); if (Array.isArray(saved)) list = saved; } catch { /* starts empty */ } }
  const save = () => {
    if (!file) return;
    try { mkdirSync(dirname(file), { recursive: true }); writeFileSync(`${file}.new`, JSON.stringify(list)); renameSync(`${file}.new`, file); } catch { /* tried again next change */ }
  };
  const view = (one) => ({ id: one.id, text: one.text, at: one.at, kind: one.kind ?? 'message', tellMe: !!one.tellMe });
  const mine = (from, chat) => list.filter((one) => one.from === from && one.chat === chat).sort((a, b) => a.at - b.at).map(view);
  const cleanText = (text) => (typeof text === 'string' ? text.trim().slice(0, scheduleLimits.mostText) : '');
  const timeProblem = (at) => (typeof at !== 'number' || !Number.isFinite(at) ? 'request' : at < now() + scheduleLimits.soonest ? 'too-soon' : at > now() + scheduleLimits.furthest ? 'too-far' : undefined);
  // Only someone in the chat can schedule into it: the same check as sending.
  const isMember = (from, chat) => { try { return !groups.get(from, { id: chat }).problem; } catch { return false; } };

  /** Sends every message whose time has come. A chat they've left, or a message the chat turns down, is dropped. */
  const sendDue = () => {
    const due = list.filter((one) => one.at <= now());
    if (!due.length) return;
    list = list.filter((one) => one.at > now());
    save();
    for (const one of due) {
      try {
        // A reminder alerts only its writer, if they're still in the chat.
        if (one.kind === 'reminder') { if (isMember(one.from, one.chat)) alert(one.from, { kind: 'reminder', chat: one.chat, text: one.text }); continue; }
        const result = groups.send(one.from, { id: one.chat, text: one.text });
        if (result?.problem) continue;
        sent(one.from, { id: one.chat, text: one.text });
        if (one.tellMe) alert(one.from, { kind: 'sent', chat: one.chat, text: one.text });
      } catch { /* dropped */ }
    }
  };
  const timer = every ? setInterval(sendDue, every) : undefined;
  timer?.unref?.();

  return {
    sendDue,
    /** The messages this person has waiting in a chat, soonest first. */
    list(from, body) {
      if (!isMember(from, body?.id)) return { problem: 'gone' };
      return { scheduled: mine(from, body.id) };
    },
    add(from, body) {
      const chat = body?.id;
      const text = cleanText(body?.text);
      if (!text || !isMember(from, chat)) return { problem: 'request' };
      const wrong = timeProblem(body?.at);
      if (wrong) return { problem: wrong };
      if (list.filter((one) => one.from === from && one.chat === chat).length >= scheduleLimits.perChat) return { problem: 'too-many' };
      list.push({ id: randomBytes(8).toString('hex'), from, chat, text, at: Math.round(body.at), made: now(), kind: body?.kind === 'reminder' ? 'reminder' : 'message', tellMe: body?.kind !== 'reminder' && body?.tellMe !== false });
      save();
      return { scheduled: mine(from, chat) };
    },
    change(from, body) {
      const one = list.find((item) => item.id === body?.scheduled && item.from === from && item.chat === body?.id);
      if (!one) return { problem: 'gone' };
      const text = body.text === undefined ? one.text : cleanText(body.text);
      const at = body.at === undefined ? one.at : body.at;
      const wrong = body.at === undefined ? undefined : timeProblem(at);
      if (!text) return { problem: 'request' };
      if (wrong) return { problem: wrong };
      one.text = text; one.at = Math.round(at);
      if (body.kind === 'reminder' || body.kind === 'message') one.kind = body.kind;
      if (typeof body.tellMe === 'boolean') one.tellMe = body.tellMe;
      if (one.kind === 'reminder') one.tellMe = false;
      save();
      return { scheduled: mine(from, one.chat) };
    },
    remove(from, body) {
      const before = list.length;
      list = list.filter((item) => !(item.id === body?.scheduled && item.from === from && item.chat === body?.id));
      if (list.length !== before) save();
      return { scheduled: mine(from, body?.id) };
    },
    /** A deleted account's waiting messages go with it. */
    forget(from) { const before = list.length; list = list.filter((one) => one.from !== from); if (list.length !== before) save(); },
    stop() { if (timer) clearInterval(timer); },
  };
}
