// Calls between friends: who called whom, when, voice or video, and how it went (answered, missed, declined or
// cancelled). A call rings for 45 seconds; unanswered, it is missed. Records are kept 60 days so missed calls show on
// every phone of yours, then deleted. Sound and video go through LiveKit once a call is answered (not stored here).
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';

export const ringSeconds = 45;
/** A group call holds at most this many people at once, on sound and video. */
export const groupCallMost = 8;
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
      if (!call.isGroup && call.state === 'live' && at - call.answeredAt > 4 * 3_600_000) { call.state = 'answered'; call.endedAt = call.answeredAt + 4 * 3_600_000; }
      if (call.isGroup && call.state === 'live') {
        for (const one of Object.values(call.members)) if (one.state === 'ringing' && at - (one.rangAt ?? call.startedAt) > ringSeconds * 1000) one.state = 'missed';
        const isOld = at - call.startedAt > 4 * 3_600_000;
        if (isOld || !Object.values(call.members).some((one) => one.state === 'joined')) endGroup(call, isOld ? call.startedAt + 4 * 3_600_000 : at);
      }
    }
  };
  /** A group call with no one left on it is over: anyone still ringing missed it. */
  const endGroup = (call, at = now()) => {
    call.state = 'ended'; call.endedAt = at;
    for (const one of Object.values(call.members)) { if (one.state === 'ringing') one.state = 'missed'; if (one.state === 'joined') { one.state = 'left'; one.leftAt = at; } }
  };
  const isIn = (call, id) => (call.isGroup ? !!call.members[id] : call.from === id || call.to === id);
  /** How a group call is for one person: ringing for them, on it, or over (answered if they joined, else missed). */
  const stateFor = (call, id) => {
    const me = call.members[id];
    if (!me) return 'missed';
    if (me.state === 'ringing') return 'ringing';
    if (me.state === 'joined') return 'live';
    if (me.state === 'declined') return 'declined';
    return me.joinedAt ? 'answered' : 'missed';
  };
  const find = (id, callID) => { tidy(); return saved.calls.find((call) => call.id === callID && isIn(call, id)); };
  const shown = (call, id, nameOf) => (call.isGroup ? {
    id: call.id, isVideo: call.isVideo, at: call.startedAt, isOutgoing: call.from === id, isGroup: true, group: call.group,
    with: { name: call.name }, from: nameOf(call.from),
    // Who is on it now, for the faces on the call screen.
    people: Object.entries(call.members).filter(([who, one]) => one.state === 'joined' && who !== id).map(([who]) => nameOf(who)),
    state: stateFor(call, id), ...(call.members[id]?.joinedAt && { seconds: Math.round(((call.members[id].leftAt ?? call.endedAt ?? now()) - call.members[id].joinedAt) / 1000) }),
  } : {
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
      const busy = saved.calls.some((call) => (call.isGroup ? call.state === 'live' && call.members[to]?.state === 'joined' : ['ringing', 'live'].includes(call.state) && (call.from === to || call.to === to) && !(call.from === to && call.to === id)));
      const call = { id: randomBytes(9).toString('hex'), key: randomBytes(12).toString('hex'), from: id, to, isVideo: !!isVideo, startedAt: now(), state: busy ? 'missed' : 'ringing', ...(busy && { endedAt: now(), wasBusy: true }) };
      saved.calls.push(call);
      changed();
      return { call: { id: call.id, state: call.state, ...(busy && { isBusy: true }) } };
    },
    /**
     * Starts a group call, or joins the one already going in that group. `others` are the members to ring, checked by
     * the server. Answers the call and, for a new one, who to ring.
     */
    startGroup(id, group, name, others, isVideo) {
      tidy();
      const going = saved.calls.find((call) => call.isGroup && call.group === group && call.state === 'live');
      if (going) {
        const me = (going.members[id] ??= { state: 'ringing' });
        if (me.state !== 'joined') {
          if (Object.values(going.members).filter((one) => one.state === 'joined').length >= groupCallMost) return { problem: 'full' };
          me.state = 'joined'; me.joinedAt ??= now(); delete me.leftAt;
        }
        changed();
        return { call: { id: going.id, state: 'live', isGroup: true }, ring: [] };
      }
      const today = new Date(now()).toISOString().slice(0, 10);
      const made = (saved.made[id] = saved.made[id]?.day === today ? saved.made[id] : { day: today, count: 0 });
      if (made.count >= mostADay) return { problem: 'too-many' };
      made.count += 1;
      const ring = [...new Set(others)].filter((who) => who !== id).slice(0, 256);
      const call = {
        id: randomBytes(9).toString('hex'), isGroup: true, group, name: String(name ?? '').slice(0, 80), from: id, isVideo: !!isVideo, startedAt: now(), state: 'live',
        members: { [id]: { state: 'joined', joinedAt: now() }, ...Object.fromEntries(ring.map((who) => [who, { state: 'ringing', rangAt: now(), key: randomBytes(12).toString('hex') }])) },
      };
      saved.calls.push(call);
      changed();
      return { call: { id: call.id, state: 'live', isGroup: true }, ring };
    },
    /** Who is still being rung on a group call, to stop their phones ringing once it ends. */
    ringingOn(callID) { const call = saved.calls.find((one) => one.id === callID && one.isGroup); return call ? Object.entries(call.members).filter(([, one]) => one.state === 'ringing').map(([who]) => who) : []; },
    /**
     * The one-time key that lets a ringing phone decline from its notification, without Huddle open or signed in.
     * It only ever declines that one call for that one person.
     */
    declineKeyOf(callID, who) { const call = saved.calls.find((one) => one.id === callID); return call?.isGroup ? call.members[who]?.key : call?.to === who ? call.key : undefined; },
    declineByKey(body, nameOf) {
      const call = saved.calls.find((one) => one.id === body?.call);
      const key = typeof body?.key === 'string' ? body.key : '';
      if (!call || key.length < 20) return { problem: 'gone' };
      const who = call.isGroup ? Object.keys(call.members).find((one) => call.members[one].key === key) : call.key === key ? call.to : undefined;
      return who ? this.decline(who, { call: call.id }, nameOf) : { problem: 'gone' };
    },
    /** Whether a call is a group call. */
    isGroupCall(callID) { return !!saved.calls.find((one) => one.id === callID)?.isGroup; },
    /** The other person on a call of yours. */
    peerOf(id, callID) { const call = find(id, callID); return call && !call.isGroup ? (call.from === id ? call.to : call.from) : undefined; },
    /** Calls ringing for you now. */
    ringing(id, nameOf) {
      tidy();
      return { calls: saved.calls.filter((call) => (call.isGroup ? call.state === 'live' && call.members[id]?.state === 'ringing' : call.to === id && call.state === 'ringing')).map((call) => shown(call, id, nameOf)) };
    },
    /** How a call is going, for the caller's screen and the one answering. */
    state(id, body, nameOf) {
      const call = find(id, body?.call);
      return call ? { call: shown(call, id, nameOf) } : { problem: 'gone' };
    },
    answer(id, body, nameOf) {
      const call = find(id, body?.call);
      if (call?.isGroup) {
        const me = call.members[id];
        if (call.state !== 'live' || !me || me.state === 'joined') return me?.state === 'joined' && call.state === 'live' ? { call: shown(call, id, nameOf) } : { problem: 'gone' };
        if (Object.values(call.members).filter((one) => one.state === 'joined').length >= groupCallMost) return { problem: 'full' };
        me.state = 'joined'; me.joinedAt ??= now(); delete me.leftAt;
        changed();
        return { call: shown(call, id, nameOf) };
      }
      // Answered twice (iPhone's call screen, then Huddle trying again): the call that's on is the answer.
      if (call && call.to === id && call.state === 'live') return { call: shown(call, id, nameOf) };
      if (!call || call.to !== id || call.state !== 'ringing') return { problem: 'gone' };
      call.state = 'live'; call.answeredAt = now();
      changed();
      return { call: shown(call, id, nameOf) };
    },
    decline(id, body, nameOf) {
      const call = find(id, body?.call);
      if (call?.isGroup) {
        if (call.members[id]?.state !== 'ringing') return { problem: 'gone' };
        call.members[id].state = 'declined';
        changed();
        return { call: shown(call, id, nameOf) };
      }
      if (!call || call.to !== id || call.state !== 'ringing') return { problem: 'gone' };
      call.state = 'declined'; call.endedAt = now();
      changed();
      return { call: shown(call, id, nameOf) };
    },
    /** Hangs up. Hanging up before an answer is cancelled for the caller and missed for the friend. */
    end(id, body, nameOf) {
      const call = find(id, body?.call);
      if (!call) return { problem: 'gone' };
      // Leaving a group call: it goes on for the others, and ends when the last one leaves.
      if (call.isGroup) {
        const me = call.members[id];
        if (me?.state === 'joined') { me.state = 'left'; me.leftAt = now(); }
        else if (me?.state === 'ringing') me.state = 'declined';
        if (call.state === 'live' && !Object.values(call.members).some((one) => one.state === 'joined')) endGroup(call);
        changed();
        return { call: shown(call, id, nameOf), ...(call.state === 'ended' && { isOver: true }) };
      }
      if (call.state === 'ringing') { call.state = 'missed'; call.endedAt = now(); }
      if (call.state === 'live') { call.state = 'answered'; call.endedAt = now(); }
      changed();
      return { call: shown(call, id, nameOf) };
    },
    /** Your calls, newest first. For the caller, a missed call shows as "no answer". */
    history(id, nameOf) {
      tidy();
      return { calls: saved.calls.filter((call) => isIn(call, id)).slice(-300).reverse().map((call) => shown(call, id, nameOf)) };
    },
    /** Deletes every call this person made or got. */
    forget(id) {
      saved.calls = saved.calls.filter((call) => (call.isGroup ? call.from !== id : call.from !== id && call.to !== id));
      for (const call of saved.calls) if (call.isGroup) delete call.members[id];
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
