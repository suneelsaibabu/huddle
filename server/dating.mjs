// Dating on Huddle's talk server: people looking for a date, video dates between two of them, hearts, and a private
// chat when both tap the heart. Everything is in memory. Matching happens when someone asks to find a date: the
// longest-waiting person who fits both ways, isn't skipped by either, and hasn't blocked either.
import { randomUUID } from 'node:crypto';
import { cleanDatingProfile, datingFits, datingProblem } from '../src/core/dating.ts';

const WAIT_MS = 15_000; // someone looking who hasn't asked again for 15 seconds has stopped looking
const DATE_MS = 2 * 3_600_000; // a date is closed after two hours whatever happens

export function makeDating({ now = Date.now, blocks, block, isBlocked, passFor, addReport, startChat }) {
  /** Each person's dating profile, by id. */
  const profiles = new Map();
  /** People looking for a date now: when they last asked, and who they skipped. */
  const waiting = new Map();
  /** Dates between two people, by id. */
  const dates = new Map();

  const dateOf = (id) => [...dates.values()].find((one) => !one.endedAt && one.people.includes(id) && now() - one.startedAt < DATE_MS);
  const end = (date, how, by) => { if (!date.endedAt) { date.endedAt = now(); date.how = how; date.endedBy = by; } };
  /** What one side sees: the other person's profile, never whether they tapped the heart until both have. */
  const viewOf = (date, me) => {
    const other = date.people.find((one) => one !== me);
    const profile = date.profiles[other];
    return { id: date.id, startedAt: date.startedAt, liked: date.likes.has(me), matched: date.likes.size === 2, chat: date.chat,
      other: { id: other, name: profile.name, age: profile.age, country: profile.country, bio: profile.bio },
      video: passFor(date.room, me, date.profiles[me].name, true) ?? null };
  };

  /** How many are in Dating now, looking or on a date, for the Live screen. */
  const lookingCount = () => [...waiting.values()].filter((one) => now() - one.seenAt < WAIT_MS).length
    + 2 * [...dates.values()].filter((one) => !one.endedAt && now() - one.startedAt < DATE_MS).length;

  const handle = async (path, req, res, me, _name, { bodyOf, reply }) => {
    if (path === 'dating/profile' && req.method === 'GET') { reply(res, 200, { profile: profiles.get(me) ?? null }); return true; }
    if (path === 'dating/profile' && req.method === 'POST') {
      const body = await bodyOf(req, res);
      if (!body) return true;
      const problem = datingProblem(body.json?.profile);
      if (problem) { reply(res, 400, { error: problem }); return true; }
      profiles.set(me, cleanDatingProfile(body.json.profile));
      reply(res, 200, { profile: profiles.get(me) });
      return true;
    }
    if (path === 'dating/profile' && req.method === 'DELETE') {
      profiles.delete(me); waiting.delete(me);
      const date = dateOf(me);
      if (date) end(date, 'end', me);
      reply(res, 200, {});
      return true;
    }

    // Looking for a date, asked every few seconds while looking. Returns the date once there is one.
    if (path === 'dating/find' && req.method === 'POST') {
      const body = await bodyOf(req, res);
      if (!body) return true;
      const mine = profiles.get(me);
      if (!mine) { reply(res, 400, { error: 'Fill in your dating profile.' }); return true; }
      if (isBlocked(me)) { reply(res, 403, { error: 'blocked' }); return true; }
      const current = dateOf(me);
      if (current) { waiting.delete(me); reply(res, 200, { date: viewOf(current, me) }); return true; }
      const skipped = new Set(Array.isArray(body.json?.skipped) ? body.json.skipped.filter((one) => typeof one === 'string').slice(-200) : []);
      waiting.set(me, { seenAt: now(), since: waiting.get(me)?.since ?? now(), skipped });
      const found = [...waiting.entries()]
        .filter(([id, one]) => id !== me && now() - one.seenAt < WAIT_MS && profiles.has(id) && !dateOf(id) && !skipped.has(id) && !one.skipped.has(me)
          && !blocks(id, me) && !blocks(me, id) && datingFits(mine, profiles.get(id)))
        .sort((a, b) => a[1].since - b[1].since)[0];
      if (!found) { reply(res, 200, { date: null }); return true; }
      const [other] = found;
      waiting.delete(me); waiting.delete(other);
      const date = { id: randomUUID(), room: `date-${randomUUID()}`, people: [other, me], profiles: { [other]: profiles.get(other), [me]: mine }, likes: new Set(), startedAt: now() };
      dates.set(date.id, date);
      if (dates.size > 20_000) dates.delete(dates.keys().next().value);
      reply(res, 200, { date: viewOf(date, me) });
      return true;
    }
    if (path === 'dating/count' && req.method === 'GET') { reply(res, 200, { looking: lookingCount() }); return true; }
    if (path === 'dating/stop' && req.method === 'POST') { waiting.delete(me); reply(res, 200, {}); return true; }

    // The date someone is on, and whether the other person left.
    if (path === 'dating/date' && req.method === 'GET') {
      const date = dateOf(me);
      const last = [...dates.values()].filter((one) => one.people.includes(me)).sort((a, b) => b.startedAt - a.startedAt)[0];
      reply(res, 200, { date: date ? viewOf(date, me) : null,
        ended: !date && last?.endedAt && now() - last.endedAt < 60_000 ? { id: last.id, how: last.endedBy === me ? 'me' : 'them', matched: last.likes.size === 2, chat: last.chat } : null });
      return true;
    }

    // The heart: once both tap it, they match and a private chat opens for them.
    if (path === 'dating/like' && req.method === 'POST') {
      const body = await bodyOf(req, res);
      if (!body) return true;
      const date = dateOf(me);
      if (!date || date.id !== body.json?.date) { reply(res, 404, { error: 'This date has ended.' }); return true; }
      date.likes.add(me);
      if (date.likes.size === 2 && !date.chat) {
        const [a, b] = date.people;
        date.chat = startChat(a, b, { [a]: date.profiles[a].name, [b]: date.profiles[b].name });
      }
      reply(res, 200, { date: viewOf(date, me) });
      return true;
    }

    // Leaving: skip (look for the next date), end, block, or report. A report blocks too.
    if (path === 'dating/leave' && req.method === 'POST') {
      const body = await bodyOf(req, res);
      if (!body) return true;
      const date = dates.get(body.json?.date);
      if (!date || !date.people.includes(me)) { reply(res, 404, { error: 'This date has ended.' }); return true; }
      const how = ['skip', 'end', 'block', 'report'].includes(body.json?.how) ? body.json.how : 'end';
      const other = date.people.find((one) => one !== me);
      end(date, how, me);
      if (how === 'block' || how === 'report') block(me, other);
      if (how === 'report') {
        const why = String(body.json?.why ?? '').replace(/[\p{Cc}\p{Cf}]/gu, ' ').trim().slice(0, 300);
        addReport({ call: date.id, from: me, fromName: date.profiles[me].name, about: other, aboutName: date.profiles[other].name, topic: 'dating', why });
      }
      reply(res, 200, {});
      return true;
    }
    return false;
  };

  return {
    handle,
    lookingCount,
    /** Someone blocked by the owner after a report stops being found. */
    drop: (id) => { waiting.delete(id); const date = dateOf(id); if (date) end(date, 'end', id); },
  };
}
