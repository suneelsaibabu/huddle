// Dating on Huddle's talk server: people looking for a date, video dates between two of them, hearts, and a private
// chat when both tap the heart. Everything is in memory. Matching happens when someone asks to find a date: the
// longest-waiting person who fits both ways, isn't skipped by either, and hasn't blocked either.
import { Buffer } from 'node:buffer';
import { randomUUID } from 'node:crypto';
import { cleanDatingProfile, datingFits, datingProblem, milesBetween, placeSeenBy } from '../src/core/dating.ts';

const WAIT_MS = 15_000; // someone looking who hasn't asked again for 15 seconds has stopped looking
const DATE_MS = 2 * 3_600_000; // a date is closed after two hours whatever happens
const PHOTO_MAX = 400_000; // bytes; the phone sends about 150 KB
const PHOTOS_EACH = 6; // kept per person: the 3 on the profile, and new ones not saved yet

export function makeDating({ now = Date.now, blocks, block, isBlocked, passFor, addReport, startChat, closeChats }) {
  /** Each person's dating profile, by id. */
  const profiles = new Map();
  /** People looking for a date now: when they last asked, and who they skipped. */
  const waiting = new Map();
  /** Dates between two people, by id. */
  const dates = new Map();
  /** Dating photos, by id: who it's of, the JPEG, and whether it's hidden after a report. Only signed-in phones see them. */
  const photos = new Map();
  const photosOf = (owner) => [...photos.entries()].filter(([, one]) => one.owner === owner);
  /** Removes someone's photos that aren't on their profile, or all of them. */
  const dropPhotos = (owner, keep = []) => { for (const [id] of photosOf(owner)) if (!keep.includes(id)) photos.delete(id); };
  const shownPhotos = (profile) => profile.photos.filter((id) => photos.has(id) && !photos.get(id).hidden);

  const dateOf = (id) => [...dates.values()].find((one) => !one.endedAt && one.people.includes(id) && now() - one.startedAt < DATE_MS);
  const end = (date, how, by) => { if (!date.endedAt) { date.endedAt = now(); date.how = how; date.endedBy = by; } };
  /** What one side sees: the other person's profile, never whether they tapped the heart until both have. */
  const viewOf = (date, me) => {
    const other = date.people.find((one) => one !== me);
    const profile = date.profiles[other];
    return { id: date.id, startedAt: date.startedAt, liked: date.likes.has(me), matched: date.likes.size === 2, chat: date.chat,
      other: { id: other, name: profile.name, age: profile.age, country: profile.country, place: placeSeenBy(profile.place, date.profiles[me].place, date.profiles[me].country), bio: profile.bio, photos: shownPhotos(profiles.get(other) ?? profile) },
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
      const profile = cleanDatingProfile(body.json.profile);
      if (!profile.photos.every((id) => photos.get(id)?.owner === me)) { reply(res, 400, { error: 'A photo didn’t upload. Add it again.' }); return true; }
      dropPhotos(me, profile.photos);
      profiles.set(me, profile);
      reply(res, 200, { profile });
      return true;
    }
    if (path === 'dating/profile' && req.method === 'DELETE') {
      profiles.delete(me); waiting.delete(me); dropPhotos(me);
      const date = dateOf(me);
      if (date) end(date, 'end', me);
      reply(res, 200, {});
      return true;
    }

    // A photo for the dating profile: a JPEG the phone made small. It shows on the profile once the profile is saved.
    if (path === 'dating/photo' && req.method === 'POST') {
      const body = await bodyOf(req, res);
      if (!body) return true;
      const image = body.json?.image;
      const data = typeof image === 'string' && image.length < PHOTO_MAX * 1.4 ? Buffer.from(image, 'base64') : undefined;
      if (!data || data.length < 500 || data.length > PHOTO_MAX || data[0] !== 0xff || data[1] !== 0xd8 || data[2] !== 0xff) { reply(res, 400, { error: 'Couldn’t use that photo. Try another one.' }); return true; }
      const mine = photosOf(me).sort((a, b) => a[1].at - b[1].at);
      const onProfile = profiles.get(me)?.photos ?? [];
      // Too many unsaved: the oldest one not on the profile goes.
      if (mine.length >= PHOTOS_EACH) { const oldest = mine.find(([id]) => !onProfile.includes(id)); if (oldest) photos.delete(oldest[0]); else { reply(res, 429, { error: 'Too many photos.' }); return true; } }
      const id = randomUUID();
      photos.set(id, { owner: me, data, at: now(), hidden: false, reported: false });
      reply(res, 200, { id });
      return true;
    }
    const photoMatch = path.match(/^dating\/photo\/([\w-]{8,80})$/);
    if (photoMatch && req.method === 'GET') {
      const photo = photos.get(photoMatch[1]);
      if (!photo || (photo.hidden && photo.owner !== me)) { reply(res, 404, { error: 'Not found' }); return true; }
      res.writeHead(200, { 'content-type': 'image/jpeg', 'content-length': photo.data.length, 'cache-control': 'private, max-age=86400', 'x-content-type-options': 'nosniff' });
      res.end(photo.data);
      return true;
    }

    // Looking for a date, asked every few seconds while looking. Returns the date once there is one.
    if (path === 'dating/find' && req.method === 'POST') {
      const body = await bodyOf(req, res);
      if (!body) return true;
      const mine = profiles.get(me);
      if (!mine) { reply(res, 400, { error: 'Fill in your Find a friend profile.' }); return true; }
      if (isBlocked(me)) { reply(res, 403, { error: 'blocked' }); return true; }
      const current = dateOf(me);
      if (current) { waiting.delete(me); reply(res, 200, { date: viewOf(current, me) }); return true; }
      const skipped = new Set(Array.isArray(body.json?.skipped) ? body.json.skipped.filter((one) => typeof one === 'string').slice(-200) : []);
      waiting.set(me, { seenAt: now(), since: waiting.get(me)?.since ?? now(), skipped });
      const found = [...waiting.entries()]
        .filter(([id, one]) => id !== me && now() - one.seenAt < WAIT_MS && profiles.has(id) && !dateOf(id) && !skipped.has(id) && !one.skipped.has(me)
          && !blocks(id, me) && !blocks(me, id) && datingFits(mine, profiles.get(id)))
        // Nearest first when both have a place; then whoever has waited longest.
        .sort((a, b) => {
          const near = (id) => (mine.place && profiles.get(id).place ? Math.round(milesBetween(mine.place, profiles.get(id).place)) : Infinity);
          return near(a[0]) - near(b[0]) || a[1].since - b[1].since;
        })[0];
      if (!found) { reply(res, 200, { date: null }); return true; }
      const [other] = found;
      waiting.delete(me); waiting.delete(other);
      const date = { id: randomUUID(), room: `date-${randomUUID()}`, people: [other, me], profiles: { [other]: profiles.get(other), [me]: mine }, likes: new Set(), startedAt: now() };
      dates.set(date.id, date);
      if (dates.size > 20_000) dates.delete(dates.keys().next().value);
      reply(res, 200, { date: viewOf(date, me) });
      return true;
    }
    // A match's full dating profile, for Matches: only for two people who both tapped the heart, and not blocked.
    const matchAsk = /^dating\/match\/([\w-]{1,80})$/.exec(path);
    if (matchAsk && req.method === 'GET') {
      const other = matchAsk[1];
      const isMatch = [...dates.values()].some((one) => one.likes.size === 2 && one.people.includes(me) && one.people.includes(other));
      const profile = profiles.get(other);
      if (!isMatch || !profile || blocks(me, other) || blocks(other, me)) { reply(res, 404, { error: 'This profile isn’t available.' }); return true; }
      reply(res, 200, { profile: { id: other, name: profile.name, age: profile.age, bio: profile.bio, country: profile.country, photos: shownPhotos(profile),
        place: placeSeenBy(profile.place, profiles.get(me)?.place, profiles.get(me)?.country) } });
      return true;
    }
    // Unmatching or reporting a match: they're blocked both ways, so the chat closes and they never meet again.
    const leaveMatch = /^dating\/(unmatch|report)\/([\w-]{1,80})$/.exec(path);
    if (leaveMatch && req.method === 'POST') {
      const body = await bodyOf(req, res);
      if (!body) return true;
      const [, how, other] = leaveMatch;
      const isMatch = [...dates.values()].some((one) => one.likes.size === 2 && one.people.includes(me) && one.people.includes(other));
      if (!isMatch) { reply(res, 404, { error: 'This profile isn’t available.' }); return true; }
      block(me, other);
      closeChats?.(me, other);
      if (how === 'report') {
        const why = String(body.json?.why ?? '').replace(/[\p{Cc}\p{Cf}]/gu, ' ').trim().slice(0, 300);
        if (why === 'Inappropriate photo') for (const id of profiles.get(other)?.photos ?? []) { const photo = photos.get(id); if (photo) { photo.hidden = true; photo.reported = true; } }
        addReport({ call: `match-${other}`, from: me, fromName: profiles.get(me)?.name ?? 'Someone', about: other, aboutName: profiles.get(other)?.name ?? 'Someone', topic: 'dating', why });
      }
      reply(res, 200, {});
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
      if (!date || date.id !== body.json?.date) { reply(res, 404, { error: 'This call has ended.' }); return true; }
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
      if (!date || !date.people.includes(me)) { reply(res, 404, { error: 'This call has ended.' }); return true; }
      const how = ['skip', 'end', 'block', 'report'].includes(body.json?.how) ? body.json.how : 'end';
      const other = date.people.find((one) => one !== me);
      end(date, how, me);
      if (how === 'block' || how === 'report') block(me, other);
      if (how === 'report') {
        const why = String(body.json?.why ?? '').replace(/[\p{Cc}\p{Cf}]/gu, ' ').trim().slice(0, 300);
        // A reported photo is hidden at once, until the owner looks at it on the review page.
        if (why === 'Inappropriate photo') for (const id of profiles.get(other)?.photos ?? []) { const photo = photos.get(id); if (photo) { photo.hidden = true; photo.reported = true; } }
        addReport({ call: date.id, from: me, fromName: date.profiles[me].name, about: other, aboutName: date.profiles[other].name, topic: 'dating', why });
      }
      reply(res, 200, {});
      return true;
    }
    return false;
  };

  return {
    /** Deletes the account's dating profile, photos and dates. */
    forget(id) {
      profiles.delete(id); waiting.delete(id); dropPhotos(id);
      for (const [key, one] of dates) if (one.people.includes(id)) dates.delete(key);
    },
    handle,
    lookingCount,
    /** Someone's main dating photo, for their match's chat list. */
    /** Where `id` is, as `viewer` sees it, for their Matches list: city and state, and a rounded distance. */
    placeOf: (id, viewer) => placeSeenBy(profiles.get(id)?.place, profiles.get(viewer)?.place, profiles.get(viewer)?.country),
    mainPhotoOf: (id) => { const profile = profiles.get(id); return profile ? shownPhotos(profile)[0] : undefined; },
    /** The newest photos for the review page, reported ones first. */
    photoList: () => [...photos.entries()].sort((a, b) => Number(b[1].reported) - Number(a[1].reported) || b[1].at - a[1].at).slice(0, 60)
      .map(([id, one]) => ({ id, name: profiles.get(one.owner)?.name ?? 'Not saved yet', at: one.at, hidden: one.hidden, reported: one.reported, jpeg: one.data.toString('base64') })),
    /** The owner's decision on a photo: hide it for good, or show it again. */
    decidePhoto: (id, decision) => { const photo = photos.get(id); if (!photo || !['hide', 'keep'].includes(decision)) return false; photo.hidden = decision === 'hide'; photo.reported = false; return true; },
    /** Someone blocked by the owner after a report stops being found. */
    drop: (id) => { waiting.delete(id); const date = dateOf(id); if (date) end(date, 'end', id); },
  };
}
