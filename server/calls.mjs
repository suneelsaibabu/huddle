// Calls between friends: who called whom, when, voice or video, and how it went (answered, missed, declined or
// cancelled). A call rings for 45 seconds; unanswered, it is missed. Records are kept 60 days so missed calls show on
// every phone of yours, then deleted. Sound and video go through LiveKit once a call is answered (not stored here).
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';

export const ringSeconds = 45;
const keepDays = 60;
const mostADay = 200;

export function makeCalls({ file, now = Date.now } = {}) {
  const saved = file && existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : { calls: [], made: {} };
  let timer;
  const changed = () => {
    if (!file || timer) return;
    timer = setTimeout(() => { timer = undefined; writeFileSync(`${file}.tmp`, JSON.stringify(saved)); renameSync(`${file}.tmp`, file); }, 300);
    timer.unref?.();
  };
  /** Ends calls that rang too long or were left open, and forgets old ones. */
  const tidy = () => {
    const at = now();
    saved.calls = saved.calls.filter((call) => at - call.startedAt < keepDays * 86_400_000);
    for (const call of saved.calls) {
      if (call.state === 'ringing' && at - call.startedAt > ringSeconds * 1000) { call.state = 'missed'; call.endedAt = call.startedAt + ringSeconds * 1000; }
      // An answered call nobody ended (a phone died) ends after 4 hours.
      if (call.state === 'live' && at - call.answeredAt > 4 * 3_600_000) { call.state = 'answered'; call.endedAt = call.answeredAt + 4 * 3_600_000; }
    }
  };
  const find = (id, callID) => { tidy(); return saved.calls.find((call) => call.id === callID && (call.from === id || call.to === id)); };
  const shown = (call, id, nameOf) => ({
    id: call.id, isVideo: call.isVideo, at: call.startedAt, isOutgoing: call.from === id,
    with: nameOf(call.from === id ? call.to : call.from),
    state: call.state, ...(call.answeredAt && { seconds: Math.round(((call.endedAt ?? now()) - call.answeredAt) / 1000) }),
  });
  return {
    /** Rings a friend. The server checks they are friends before calling this. */
    start(id, to, isVideo) {
      tidy();
      const today = new Date(now()).toISOString().slice(0, 10);
      const made = (saved.made[id] = saved.made[id]?.day === today ? saved.made[id] : { day: today, count: 0 });
      if (made.count >= mostADay) return { problem: 'too-many' };
      made.count += 1;
      // Calling someone who is already calling you, or on a call, rings as busy: missed for them.
      const busy = saved.calls.some((call) => ['ringing', 'live'].includes(call.state) && (call.from === to || call.to === to) && !(call.from === to && call.to === id));
      const call = { id: randomBytes(9).toString('hex'), from: id, to, isVideo: !!isVideo, startedAt: now(), state: busy ? 'missed' : 'ringing', ...(busy && { endedAt: now(), wasBusy: true }) };
      saved.calls.push(call);
      changed();
      return { call: { id: call.id, state: call.state, ...(busy && { isBusy: true }) } };
    },
    /** The other person on a call of yours. */
    peerOf(id, callID) { const call = find(id, callID); return call ? (call.from === id ? call.to : call.from) : undefined; },
    /** Calls ringing for you now. */
    ringing(id, nameOf) {
      tidy();
      return { calls: saved.calls.filter((call) => call.to === id && call.state === 'ringing').map((call) => shown(call, id, nameOf)) };
    },
    /** How a call is going, for the caller's screen and the one answering. */
    state(id, body, nameOf) {
      const call = find(id, body?.call);
      return call ? { call: shown(call, id, nameOf) } : { problem: 'gone' };
    },
    answer(id, body, nameOf) {
      const call = find(id, body?.call);
      if (!call || call.to !== id || call.state !== 'ringing') return { problem: 'gone' };
      call.state = 'live'; call.answeredAt = now();
      changed();
      return { call: shown(call, id, nameOf) };
    },
    decline(id, body, nameOf) {
      const call = find(id, body?.call);
      if (!call || call.to !== id || call.state !== 'ringing') return { problem: 'gone' };
      call.state = 'declined'; call.endedAt = now();
      changed();
      return { call: shown(call, id, nameOf) };
    },
    /** Hangs up. Hanging up before an answer is cancelled for the caller and missed for the friend. */
    end(id, body, nameOf) {
      const call = find(id, body?.call);
      if (!call) return { problem: 'gone' };
      if (call.state === 'ringing') { call.state = 'missed'; call.endedAt = now(); }
      if (call.state === 'live') { call.state = 'answered'; call.endedAt = now(); }
      changed();
      return { call: shown(call, id, nameOf) };
    },
    /** Your calls, newest first. For the caller, a missed call shows as "no answer". */
    history(id, nameOf) {
      tidy();
      return { calls: saved.calls.filter((call) => call.from === id || call.to === id).slice(-300).reverse().map((call) => shown(call, id, nameOf)) };
    },
    /** Deletes every call this person made or got. */
    forget(id) {
      saved.calls = saved.calls.filter((call) => call.from !== id && call.to !== id);
      delete saved.made[id];
      changed();
    },
    ownerReport() {
      tidy();
      const today = new Date(now()).toISOString().slice(0, 10);
      const ofToday = saved.calls.filter((call) => new Date(call.startedAt).toISOString().slice(0, 10) === today);
      return { today: ofToday.length, answered: ofToday.filter((call) => call.answeredAt).length, missed: ofToday.filter((call) => call.state === 'missed').length };
    },
  };
}
