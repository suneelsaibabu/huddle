// Counts LiveKit video minutes, so the owner knows before the free plan runs out. Once a minute it asks LiveKit how
// many people are in each video room (lives, calls, dating video) and adds them up: one person in a room for a minute
// is one minute, the way LiveKit counts. At 70% and 90% of the month's free minutes, and when they run out, it texts
// the owner (HUDDLE_OWNER_PHONES, from TWILIO_FROM). Past 100%, new CineChat lives wait until next month, so they
// don't start and then break. Kept in data/video-use.json.
import { createHmac } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';

const base64url = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
export const warnAt = [0.7, 0.9, 1];

export function makeVideoUse({ livekit = {}, freeMinutes = 5000, file, now = Date.now, fetch: send = fetch, alert = async () => {}, everyMs = 60_000 } = {}) {
  const hasVideo = !!(livekit.url && livekit.key && livekit.secret);
  const monthOf = (at) => new Date(at).toISOString().slice(0, 7);
  let saved = { month: monthOf(now()), minutes: 0, warned: [] };
  try { if (file && existsSync(file)) saved = { ...saved, ...JSON.parse(readFileSync(file, 'utf8')) }; } catch { /* start counting again */ }
  const keep = () => { if (file) try { writeFileSync(file, JSON.stringify(saved)); } catch { /* counted again next minute */ } };
  const fresh = () => { if (saved.month !== monthOf(now())) saved = { month: monthOf(now()), minutes: 0, warned: [] }; };
  const token = () => {
    const at = Math.floor(now() / 1000);
    const unsigned = `${base64url({ alg: 'HS256', typ: 'JWT' })}.${base64url({ iss: livekit.key, nbf: at - 10, exp: at + 120, video: { roomList: true } })}`;
    return `${unsigned}.${createHmac('sha256', livekit.secret).update(unsigned).digest('base64url')}`;
  };
  /** One look at LiveKit: everyone in a video room now adds a minute. */
  const count = async () => {
    if (!hasVideo) return;
    fresh();
    try {
      const response = await send(`${livekit.url.replace(/^ws/, 'http').replace(/\/+$/, '')}/twirp/livekit.RoomService/ListRooms`, {
        method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${token()}` }, body: '{}', signal: AbortSignal.timeout(8000) });
      if (!response.ok) return;
      const { rooms = [] } = await response.json();
      const people = rooms.reduce((sum, room) => sum + (Number(room.num_participants ?? room.numParticipants) || 0), 0);
      if (!people) return;
      saved.minutes += people;
      for (const share of warnAt) {
        if (saved.minutes >= share * freeMinutes && !saved.warned.includes(share)) {
          saved.warned.push(share);
          const text = share >= 1
            ? `Huddle: all ${freeMinutes} free LiveKit video minutes for ${saved.month} are used. New lives wait until next month. To keep video on, add a paid plan in LiveKit or move to our own LiveKit server.`
            : `Huddle: ${Math.round(saved.minutes)} of ${freeMinutes} free LiveKit video minutes used this month (${Math.round(share * 100)}%).`;
          void alert(text).catch(() => {});
        }
      }
      keep();
    } catch { /* LiveKit didn't answer: try again next minute */ }
  };
  const timer = hasVideo && everyMs ? setInterval(() => void count(), everyMs) : undefined;
  timer?.unref?.();
  return {
    count,
    /** For the owner's page: this month's minutes and the free amount. */
    report: () => { fresh(); return { month: saved.month, minutes: Math.round(saved.minutes), freeMinutes, hasVideo }; },
    /** Whether the month's free minutes are used up, so new lives shouldn't start. */
    isPaused: () => { fresh(); return hasVideo && saved.minutes >= freeMinutes; },
    stop: () => clearInterval(timer),
  };
}

/** A text to the owner's phones through Twilio. Needs a Twilio number to send from (TWILIO_FROM). */
export const textOwner = ({ accountSid, authToken, from, to = [], send = fetch, log = console.log }) => async (body) => {
  log(body);
  if (!accountSid || !authToken || !from || !to.length) return;
  for (const phone of to) {
    await send(`https://api.twilio.com/2010-04-01/Accounts/${accountSid}/Messages.json`, {
      method: 'POST', headers: { authorization: `Basic ${Buffer.from(`${accountSid}:${authToken}`).toString('base64')}`, 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ To: phone, From: from, Body: body }).toString(), signal: AbortSignal.timeout(8000) }).catch(() => {});
  }
};

/** An email to the owner through Resend (resend.com, free for 3,000 emails a month). Without a domain set up in Resend,
 * it sends from onboarding@resend.dev, which can only write to the email the Resend account was made with. */
export const emailOwner = ({ key, to, from = 'Huddle <onboarding@resend.dev>', send = fetch, log = console.log }) => async (body) => {
  log(body);
  if (!key || !to) return;
  await send('https://api.resend.com/emails', {
    method: 'POST', headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
    body: JSON.stringify({ from, to: [to], subject: body.split('. ')[0].slice(0, 120), text: body }), signal: AbortSignal.timeout(8000) }).catch(() => {});
};

/** Sends each alert every way that is set up: email, text, or just the server log. */
export const alertOwner = (...ways) => async (body) => { await Promise.all(ways.map((way) => way(body))); };
