// Going live, for Live Connect and Star Live: approved providers go online for one-to-one calls or a group live,
// and approved stars go on a group live. A person connecting in a topic is matched with an online provider who isn't
// on another call. Either side can skip or end; either can report or block the other.
//
// Video itself goes through LiveKit. This server only says who may join which room, with a short-lived pass (a token)
// signed with LIVEKIT_API_SECRET. Without LIVEKIT_URL, LIVEKIT_API_KEY and LIVEKIT_API_SECRET in server/.env, calls
// still match, skip and end, and the phone says video isn't set up. Test version: kept in memory.
import { createHmac, randomUUID } from 'node:crypto';

const ONLINE_MS = 60_000; // an online provider who hasn't checked in for a minute is gone
const CALL_MS = 2 * 3_600_000; // a call is closed after two hours whatever happens
const TOKEN_MS = 2 * 3_600_000;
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
export function makeGoLive({ now = Date.now, applicationOf, blocks, block, isBlocked, livekit = {} }) {
  /** Providers online for Live Connect, by id. */
  const connectOnline = new Map();
  /** Stars and providers on a group live, by id. Star Live lists the stars. */
  const groupLives = new Map();
  /** One-to-one calls, by id: the provider, the person who connected, the topic and when it started. */
  const calls = new Map();
  /** Reports from calls, for the review page. */
  const reports = [];
  const hasVideo = !!(livekit.url && livekit.key && livekit.secret);
  const fresh = (one) => one && now() - one.seenAt < ONLINE_MS;
  const callOf = (id) => [...calls.values()].find((call) => !call.endedAt && (call.provider === id || call.user === id) && now() - call.startedAt < CALL_MS);
  const passFor = (room, identity, name, canPublish) => (hasVideo
    ? { url: livekit.url, token: liveKitToken({ key: livekit.key, secret: livekit.secret, room, identity, name, canPublish, now: now() }) } : undefined);
  /** What one side of a call sees of it: the other person's public profile, the room and its pass. */
  const viewOf = (call, me) => {
    const other = call.provider === me ? call.user : call.provider;
    const profile = call.provider === me ? { name: call.userName } : publicProfile(applicationOf(call.provider));
    return { id: call.id, topic: call.topic, startedAt: call.startedAt, isProvider: call.provider === me, other: { id: other, ...profile }, video: passFor(call.room, me, call.provider === me ? profileName(me) : call.userName, true) };
  };
  const profileName = (id) => applicationOf(id)?.name ?? 'Provider';
  const publicProfile = (application) => application && { name: application.name, bio: application.bio, topics: application.topics, languages: application.languages,
    country: application.country, kind: application.kind, knownFor: application.knownFor, isOfficial: application.status === 'approved' };
  const endCall = (call, how) => { if (!call.endedAt) { call.endedAt = now(); call.how = how; } };

  /** Answers /talk/live/... and /talk/connect/... for going live and calls, and says whether it did. */
  const handle = async (path, req, res, me, name, { bodyOf, reply }) => {
    // Going online, for an approved provider or star; sent every 20 seconds while online, to stay listed.
    if (path === 'live/online' && req.method === 'POST') {
      const body = await bodyOf(req, res);
      if (!body) return true;
      const application = applicationOf(me);
      if (application?.status !== 'approved') { reply(res, 403, { error: 'Only approved providers and stars can go live.' }); return true; }
      if (isBlocked(me)) { reply(res, 403, { error: 'blocked' }); return true; }
      const isStar = application.kind === 'star';
      const mode = isStar || body.json?.mode === 'group' ? 'group' : 'call';
      const topic = isStar ? undefined : topics.includes(body.json?.topic) && application.topics.includes(body.json.topic) ? body.json.topic : application.topics[0];
      const title = String(body.json?.title ?? '').replace(/[\p{Cc}\p{Cf}]/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 80);
      const place = mode === 'group' ? groupLives : connectOnline;
      const other = mode === 'group' ? connectOnline : groupLives;
      other.delete(me);
      const before = place.get(me);
      place.set(me, { id: me, name: application.name, kind: application.kind, topic, gender: application.gender, country: application.country, mode, title: title || before?.title || '',
        startedAt: before?.startedAt ?? now(), seenAt: now(), viewers: before?.viewers ?? new Map() });
      const call = callOf(me);
      reply(res, 200, { online: { mode, topic, title: place.get(me).title, startedAt: place.get(me).startedAt },
        call: call ? viewOf(call, me) : null, video: mode === 'group' ? passFor(`group-${me}`, me, application.name, true) ?? null : null, hasVideo });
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
      const skipped = new Set(Array.isArray(body.json?.skipped) ? body.json.skipped.slice(0, 200) : []);
      const current = callOf(me);
      if (current) endCall(current, 'skip');
      const busy = new Set([...calls.values()].filter((call) => !call.endedAt && now() - call.startedAt < CALL_MS).flatMap((call) => [call.provider, call.user]));
      const found = [...connectOnline.values()].filter((one) => fresh(one) && one.id !== me && one.mode === 'call' && !busy.has(one.id) && !skipped.has(one.id)
        && (!topics.includes(topic) || one.topic === topic) && (gender !== 'f' && gender !== 'm' ? true : one.gender === gender)
        && (scope === 'world' || !country || one.country === country) && !blocks(one.id, me) && !blocks(me, one.id))
        .sort((a, b) => a.seenAt - b.seenAt)[0];
      if (!found) { reply(res, 200, { call: null, hasVideo }); return true; }
      const call = { id: randomUUID(), room: `call-${randomUUID()}`, provider: found.id, user: me, userName: name, topic: found.topic, startedAt: now() };
      calls.set(call.id, call);
      if (calls.size > 20_000) calls.delete(calls.keys().next().value);
      reply(res, 200, { call: viewOf(call, me), hasVideo });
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

    // Watching a group live: the host's room, to watch and not be on camera. Sent again every 20 seconds to count as watching.
    const watching = /^live\/watch\/([\w-]{1,80})$/.exec(path);
    if (watching && req.method === 'POST') {
      const host = groupLives.get(watching[1]);
      if (!fresh(host)) { reply(res, 404, { error: 'This live has ended.' }); return true; }
      if (blocks(host.id, me)) { reply(res, 403, { error: 'You can’t watch this live.' }); return true; }
      host.viewers.set(me, now());
      reply(res, 200, { live: { id: host.id, name: host.name, title: host.title, kind: host.kind, topic: host.topic, startedAt: host.startedAt, viewers: viewersOf(host) },
        profile: publicProfile(applicationOf(host.id)), video: passFor(`group-${host.id}`, me, name || 'Viewer', false) ?? null, hasVideo });
      return true;
    }
    return false;
  };
  const viewersOf = (host) => [...host.viewers.values()].filter((at) => now() - at < ONLINE_MS).length;

  return {
    handle,
    /** Live Connect providers online now, for the counts by topic. */
    connectOnline: () => [...connectOnline.values(), ...[...groupLives.values()].filter((one) => one.kind === 'connect')].filter(fresh),
    /** Stars on a group live now, for Star Live. */
    starsLive: () => [...groupLives.values()].filter((one) => one.kind === 'star' && fresh(one)).map((one) => ({ ...one, viewers: viewersOf(one) })),
    /** Whether someone is live now, for the circles of people followed. */
    liveNow: (id) => { const one = groupLives.get(id) ?? connectOnline.get(id); return fresh(one) ? { ...one, viewers: one.viewers ? viewersOf(one) : 0 } : undefined; },
    /** Reports from calls, for the review page. */
    reports: () => reports,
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
