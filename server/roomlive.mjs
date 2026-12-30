// CineChat Live: anyone past their first day can start one live in a CineChat room, about a topic they name, like
// "Nani movie discussion". The room shows it at the top; fans join to watch, list who's watching and comment. Whoever
// started it is the host: they can bring up to 3 people who raised a hand onto the stage to speak, take them off,
// remove someone from the live, hide comments, and end it.
//
// Starting a live is for Huddle Plus: one a day, up to 2 hours, up to 50 watching. Live Pro (later, paid on top)
// allows up to 500 watching. Watching and commenting are free for everyone. Each live ends by itself when the host
// leaves or no one has watched for 5 minutes. LiveKit charges for every person watching, so these keep the cost
// below what the plans bring in (docs/NUMBERS-AND-REFERRALS.md). Video goes through LiveKit, as
// for Live Connect; without LiveKit keys everything works except the video. Kept in memory.
import { createHmac, randomUUID } from 'node:crypto';
import { liveKitToken } from './golive.mjs';

export const roomLiveRules = { mostWatching: { plus: 50, pro: 500 }, mostSpeakers: 3, mostMinutes: 120, emptyMinutes: 5, aDay: 1, mostTopic: 80, mostComment: 150 };
const SEEN_MS = 45_000; // someone who hasn't checked in for 45 seconds has left
const HOST_BACK_MS = 3 * 60_000; // a host whose phone dropped has 3 minutes to come back to the same live
const DAY = 86_400_000;
const KEEP_COMMENTS = 200;
const clean = (text, most) => (typeof text === 'string' ? text.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, most) : '');
const base64url = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');

/** A LiveKit pass that may change a room's people: to take someone off the stage, remove them, or close the room. */
function adminToken({ key, secret, room, now }) {
  const at = Math.floor(now / 1000);
  const unsigned = `${base64url({ alg: 'HS256', typ: 'JWT' })}.${base64url({ iss: key, nbf: at - 10, exp: at + 600, video: { room, roomAdmin: true } })}`;
  return `${unsigned}.${createHmac('sha256', secret).update(unsigned).digest('base64url')}`;
}

/**
 * `judge(words)` is AI's verdict on a topic or reported comment; `isNew(pass)` and `planOf(pass)` ('free', 'plus' or
 * 'pro') come from the AI server; `blockedUntil(me)` is the CineChat block; `report(one)` adds to the review page.
 */
export function makeRoomLive({ now = Date.now, livekit = {}, judge = async () => undefined, isNew = () => false, planOf = () => 'free', isVideoPaused = () => false, isOwner = () => false, blockedUntil = () => 0, report = () => {}, fetch: send = fetch } = {}) {
  const lives = new Map(); // room → live
  const hosted = new Map(); // person → { day, count }
  const hasVideo = !!(livekit.url && livekit.key && livekit.secret);
  const videoRoom = (live) => `cinechat-${live.id}`;
  /** Asks LiveKit to change the room; video only, so a failure is ignored. */
  const tellLiveKit = (live, method, body) => {
    if (!hasVideo) return;
    const url = `${livekit.url.replace(/^ws/, 'http').replace(/\/+$/, '')}/twirp/livekit.RoomService/${method}`;
    void send(url, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${adminToken({ ...livekit, room: videoRoom(live), now: now() })}` },
      body: JSON.stringify({ room: videoRoom(live), ...body }), signal: AbortSignal.timeout(5000) }).catch(() => {});
  };
  const end = (room, why) => {
    const live = lives.get(room);
    if (!live) return;
    lives.delete(room);
    live.endedWhy = why;
    tellLiveKit(live, 'DeleteRoom', {});
  };
  const watchingOf = (live) => [...live.viewers].filter(([, one]) => now() - one.seenAt < SEEN_MS);
  /** Ends a live whose time is up, whose host left, or that no one has watched for a while. */
  const check = (room) => {
    const live = lives.get(room);
    if (!live) return undefined;
    if (now() >= live.endsAt) { end(room, 'time'); return undefined; }
    if (now() - live.hostSeenAt > HOST_BACK_MS) { end(room, 'host-left'); return undefined; }
    // A speaker who left the live (closed the app, lost signal) frees their place on stage for someone else.
    for (const id of live.stage) if (!(now() - (live.viewers.get(id)?.seenAt ?? 0) < SEEN_MS)) live.stage.delete(id);
    for (const id of live.hands.keys()) if (!(now() - (live.viewers.get(id)?.seenAt ?? 0) < SEEN_MS)) live.hands.delete(id);
    if (watchingOf(live).some(([id]) => id !== live.host)) live.lastWatchedAt = now();
    if (now() - live.lastWatchedAt > roomLiveRules.emptyMinutes * 60_000) { end(room, 'empty'); return undefined; }
    return live;
  };
  const pass = (live, me, name) => (hasVideo ? { url: livekit.url, token: liveKitToken({ ...livekit, room: videoRoom(live), identity: me, name, canPublish: me === live.host || live.stage.has(me), now: now() }) } : null);
  /** What a phone sees of a live. */
  const viewOf = (live, me, name, after = 0) => {
    const watching = watchingOf(live);
    const isHost = me === live.host;
    return {
      id: live.id, topic: live.topic, host: { userId: live.host, name: live.hostName }, startedAt: live.startedAt, endsAt: live.endsAt,
      isHost, isOnStage: live.stage.has(me), hasHand: live.hands.has(me), watching: watching.length,
      // The host's phone dropped: the live waits for them, and viewers see they're reconnecting.
      ...(now() - live.hostSeenAt > SEEN_MS && { isHostAway: true }),
      stage: [live.host, ...live.stage].map((id) => ({ userId: id, name: id === live.host ? live.hostName : live.viewers.get(id)?.name ?? 'Speaker' })),
      // The list of who's watching: hands raised first, for the host to choose from.
      people: watching.sort(([a], [b]) => Number(live.hands.has(b)) - Number(live.hands.has(a))).slice(0, 100)
        .map(([userId, one]) => ({ userId, name: one.name, ...(live.hands.has(userId) && { hasHand: true }), ...(live.stage.has(userId) && { isOnStage: true }) })),
      comments: live.comments.filter((one) => one.seq > after && !one.isHidden).map(({ id, seq, userId, name: who, text, isHost: byHost }) => ({ id, seq, userId, name: who, text, ...(byHost && { isHost: true }) })),
      next: live.seq, video: pass(live, me, name), hasVideo, mostWatching: live.mostWatching, ...(isHost && { hands: live.hands.size }),
    };
  };

  /** Answers `roomlive/<room>/<action>`; true when it handled the request. */
  const handle = async (path, req, res, me, name, { bodyOf, reply, pass: phonePass }) => {
    const match = /^roomlive\/([a-z0-9-]{3,40})\/(start|watch|comment|hand|stage|remove|hide|end|report)$/.exec(path);
    if (!match) return false;
    if (req.method !== 'POST') { reply(res, 405, { error: 'Not allowed' }); return true; }
    const [, room, action] = match;
    const body = await bodyOf(req, res);
    if (!body) return true;
    const sent = body.json ?? {};
    const live = check(room);

    if (action === 'start') {
      if (live) { reply(res, 409, { error: 'live-already' }); return true; }
      // The month's free video minutes are used up: lives wait until next month instead of breaking.
      if (isVideoPaused()) { reply(res, 503, { error: 'video-paused' }); return true; }
      const until = blockedUntil(me);
      if (until > now()) { reply(res, 403, { error: 'blocked', until }); return true; }
      if (isNew(phonePass)) { reply(res, 403, { error: 'too-new' }); return true; }
      if (!name) { reply(res, 400, { error: 'Bad request' }); return true; }
      const topic = clean(sent.topic, roomLiveRules.mostTopic);
      if (topic.length < 3) { reply(res, 400, { error: 'topic' }); return true; }
      const plan = planOf(phonePass);
      if (plan !== 'plus' && plan !== 'pro') { reply(res, 402, { error: 'plus-only' }); return true; }
      const day = new Date(now()).toISOString().slice(0, 10);
      const today = hosted.get(me)?.day === day ? hosted.get(me) : { day, count: 0 };
      // The owner's numbers (HUDDLE_OWNER_PHONES) can start as many lives as they like, for testing.
      // Ended by mistake, or the phone dropped for too long: the same live can start again until its 2 hours are up,
      // and it doesn't count as another live that day.
      const isRestart = !!today.windowEndsAt && today.windowEndsAt - now() > 60_000;
      if (today.count >= roomLiveRules.aDay && !isRestart && !isOwner(phonePass)) { reply(res, 429, { error: 'host-limit' }); return true; }
      // The topic is checked by AI first, like a message.
      let verdict;
      try { verdict = await judge(topic); } catch { verdict = undefined; }
      if (verdict === 'breaks') { reply(res, 422, { error: 'topic-rules' }); return true; }
      const endsAt = isRestart ? today.windowEndsAt : now() + roomLiveRules.mostMinutes * 60_000;
      if (!isRestart) { today.count += 1; today.windowEndsAt = endsAt; }
      hosted.set(me, today);
      if (hosted.size > 50_000) hosted.clear();
      const made = { id: randomUUID(), room, host: me, hostName: name, topic, mostWatching: roomLiveRules.mostWatching[plan], startedAt: now(), endsAt, hostSeenAt: now(), lastWatchedAt: now(),
        stage: new Set(), hands: new Map(), viewers: new Map([[me, { name, seenAt: now() }]]), removed: new Set(), comments: [], seq: 0, lastComment: new Map() };
      lives.set(room, made);
      reply(res, 200, { live: viewOf(made, me, name) });
      return true;
    }
    if (!live) { reply(res, 404, { error: 'ended' }); return true; }
    if (live.removed.has(me)) { reply(res, 403, { error: 'removed' }); return true; }
    const isHost = me === live.host;

    if (action === 'watch') {
      // Sent every 15 seconds while the live is open: counts as watching, and brings what's new.
      if (!live.viewers.has(me) && watchingOf(live).length >= live.mostWatching + 1) { reply(res, 429, { error: 'full' }); return true; }
      live.viewers.set(me, { name: name || live.viewers.get(me)?.name || 'Someone', seenAt: now() });
      if (isHost) live.hostSeenAt = now();
      if (watchingOf(live).some(([id]) => id !== live.host)) live.lastWatchedAt = now();
      const after = Number(sent.after);
      reply(res, 200, { live: viewOf(live, me, name, Number.isInteger(after) && after >= 0 ? after : 0) });
      return true;
    }
    if (action === 'comment') {
      const text = clean(sent.text, roomLiveRules.mostComment);
      const until = blockedUntil(me);
      if (until > now()) { reply(res, 403, { error: 'blocked', until }); return true; }
      if (!text || !live.viewers.has(me)) { reply(res, 400, { error: 'Bad request' }); return true; }
      if (now() - (live.lastComment.get(me) ?? 0) < 2000) { reply(res, 429, { error: 'Slow down a little.' }); return true; }
      live.lastComment.set(me, now());
      live.comments.push({ id: randomUUID(), seq: ++live.seq, userId: me, name: name || live.viewers.get(me)?.name || 'Someone', text, isHost });
      if (live.comments.length > KEEP_COMMENTS) live.comments.shift();
      reply(res, 200, {});
      return true;
    }
    if (action === 'hand') {
      if (sent.up === true && !live.stage.has(me) && !isHost) live.hands.set(me, now()); else live.hands.delete(me);
      reply(res, 200, {});
      return true;
    }
    if (action === 'stage') {
      // The host brings someone up or takes them down; a speaker can step down (self).
      const who = sent.self === true ? me : typeof sent.userId === 'string' ? sent.userId : '';
      if (!isHost && !(who === me && sent.on === false)) { reply(res, 403, { error: 'host-only' }); return true; }
      if (sent.on === true) {
        if (!watchingOf(live).some(([id]) => id === who) || who === live.host) { reply(res, 400, { error: 'Bad request' }); return true; }
        if (live.stage.size >= roomLiveRules.mostSpeakers) { reply(res, 409, { error: 'stage-full' }); return true; }
        live.stage.add(who);
        live.hands.delete(who);
      } else {
        live.stage.delete(who);
        tellLiveKit(live, 'UpdateParticipant', { identity: who, permission: { canSubscribe: true, canPublish: false, canPublishData: true } });
      }
      reply(res, 200, { live: viewOf(live, me, name) });
      return true;
    }
    if (action === 'remove') {
      const who = typeof sent.userId === 'string' ? sent.userId : '';
      if (!isHost || !who || who === me) { reply(res, 403, { error: 'host-only' }); return true; }
      live.removed.add(who); live.stage.delete(who); live.hands.delete(who); live.viewers.delete(who);
      live.comments = live.comments.filter((one) => one.userId !== who);
      tellLiveKit(live, 'RemoveParticipant', { identity: who });
      reply(res, 200, { live: viewOf(live, me, name) });
      return true;
    }
    if (action === 'hide') {
      const found = live.comments.find((one) => one.id === sent.id);
      if (!isHost || !found) { reply(res, 403, { error: 'host-only' }); return true; }
      found.isHidden = true;
      reply(res, 200, {});
      return true;
    }
    if (action === 'end') {
      if (!isHost) { reply(res, 403, { error: 'host-only' }); return true; }
      end(room, 'host');
      reply(res, 200, {});
      return true;
    }
    // report: the live, or one comment in it, goes to the review page.
    const comment = live.comments.find((one) => one.id === sent.id);
    report({ id: `live-${live.id}-${comment?.id ?? 'live'}`, userId: comment?.userId ?? live.host, name: comment?.name ?? live.hostName,
      text: comment ? comment.text : `Live: ${live.topic}`, where: `CineChat Live in ${room}`, reason: clean(sent.reason, 200), by: me });
    reply(res, 200, {});
    return true;
  };

  return {
    handle,
    /** What a room shows at its top while a live is on. */
    summaryOf: (room) => { const live = check(room); return live ? { topic: live.topic, hostName: live.hostName, hostId: live.host, watching: watchingOf(live).length, startedAt: live.startedAt, ...(now() - live.hostSeenAt > SEEN_MS && { isHostAway: true }) } : undefined; },
    forget: (id) => { for (const [room, live] of lives) if (live.host === id) end(room, 'host'); hosted.delete(id); },
  };
}
