// Everyone's public Huddle profile: a photo, name, a few words, interests, languages, country and maybe city, with
// followers. Separate from the dating profile, which only matches see. The phone number is never part of it.
// Who can see it: everyone, only people they follow, or only them. Kept in memory, like the rest of this server.
import { Buffer } from 'node:buffer';
import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { offApp } from '../src/core/dating.ts';

const PHOTO_MAX = 400_000;
const interestsAllowed = ['motivation', 'friendship', 'travel', 'general', 'love', 'fitness', 'movies', 'music', 'sports', 'food', 'books', 'gaming', 'tech', 'art'];
const visibilities = ['everyone', 'followers', 'me'];
const tidy = (text, most) => (typeof text === 'string' ? text : '').replace(/[\p{Cc}\p{Cf}]/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, most);

/** A profile as sent by the phone, checked, or why it can't be saved. */
export function readProfile(sent) {
  const name = tidy(sent?.name, 40);
  const bio = tidy(sent?.bio, 160);
  const city = tidy(sent?.city, 60) || undefined;
  const country = typeof sent?.country === 'string' && /^[A-Z]{2}$/.test(sent.country) ? sent.country : undefined;
  const interests = Array.isArray(sent?.interests) ? [...new Set(sent.interests.filter((one) => interestsAllowed.includes(one)))].slice(0, 6) : [];
  const languages = Array.isArray(sent?.languages) ? [...new Set(sent.languages.filter((one) => typeof one === 'string' && /^[A-Za-z ]{2,20}$/.test(one)))].slice(0, 6) : [];
  const visibility = visibilities.includes(sent?.visibility) ? sent.visibility : 'everyone';
  if (name.length < 2) return { problem: 'Add your name.' };
  if (offApp.test(`${name} ${bio} ${city ?? ''}`)) return { problem: 'Leave out phone numbers, links and other apps. People reach you on Huddle.' };
  return { profile: { name, bio, city, country, interests, languages, visibility, photo: typeof sent?.photo === 'string' ? sent.photo : undefined } };
}

export function makePeople({ file, now, blocks, block, followersOf, followingOf, cardOf, startChat, addReport }) {
  const profiles = new Map();
  const photos = new Map();
  // Profiles and their photos are kept on disk, so they stay through server restarts and updates.
  if (file && existsSync(file)) {
    try {
      const saved = JSON.parse(readFileSync(file, 'utf8'));
      for (const [id, one] of Object.entries(saved.profiles ?? {})) profiles.set(id, one);
      for (const [id, one] of Object.entries(saved.photos ?? {})) photos.set(id, { ...one, data: Buffer.from(one.data, 'base64') });
    } catch { /* starts empty */ }
  }
  let timer;
  const changed = () => {
    if (!file || timer) return;
    timer = setTimeout(() => {
      timer = undefined;
      const photosOut = Object.fromEntries([...photos].map(([id, one]) => [id, { ...one, data: one.data.toString('base64') }]));
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(`${file}.tmp`, JSON.stringify({ profiles: Object.fromEntries(profiles), photos: photosOut }), { mode: 0o600 });
      renameSync(`${file}.tmp`, file);
    }, 500);
    timer.unref?.();
  };
  /** People someone removed from their followers: they stay out even when their phone sends its list again. */
  const removed = new Map();
  /** New followers since the person last looked, for "Priya followed you". */
  const newFollowers = new Map();

  const follows = (a, b) => !!followingOf.get(a)?.has(b);
  const canSee = (id, me) => {
    if (id === me) return true;
    if (blocks(id, me) || blocks(me, id)) return false;
    const visibility = profiles.get(id)?.visibility ?? 'everyone';
    return visibility === 'everyone' || (visibility === 'followers' && follows(id, me));
  };
  const shownPhoto = (id) => { const photo = photos.get(profiles.get(id)?.photo); return photo && !photo.hidden ? profiles.get(id).photo : undefined; };
  /** Someone as `me` sees them: a card for anyone known, and the rest of the profile only if they may see it. */
  const viewOf = (id, me) => {
    const card = cardOf(id, me);
    const profile = profiles.get(id);
    if (!card && !profile) return undefined;
    if (blocks(id, me) || blocks(me, id)) return undefined;
    const isOpen = canSee(id, me);
    return {
      id, name: profile?.name ?? card.name, kind: card?.kind ?? 'person', isVerified: !!card?.isVerified, knownFor: card?.knownFor, field: card?.field,
      photo: isOpen ? shownPhoto(id) : undefined, bio: isOpen ? profile?.bio : undefined, city: isOpen ? profile?.city : undefined, country: isOpen ? profile?.country ?? card?.country : undefined,
      interests: isOpen ? profile?.interests ?? [] : [], languages: isOpen ? profile?.languages ?? [] : [], isPrivate: !isOpen,
      canFollow: id !== me && (profile?.visibility ?? 'everyone') !== 'me',
      followers: followersOf.get(id)?.size ?? 0, following: followingOf.get(id)?.size ?? 0,
      isFollowed: follows(me, id), followsMe: follows(id, me), isFriend: follows(me, id) && follows(id, me), isLive: !!card?.isLive,
    };
  };
  const listOf = (ids, me) => [...ids].map((id) => viewOf(id, me)).filter(Boolean).slice(0, 300)
    .map(({ id, name, kind, isVerified, knownFor, photo, isFollowed, followsMe, isLive, isPrivate }) => ({ id, name, kind, isVerified, knownFor, photo, isFollowed, followsMe, isLive, isPrivate }));

  /** Only ids this person may follow: not someone who removed them, nor anyone with "Only me". Notes new followers. */
  const allowedFollows = (me, ids) => {
    const before = followingOf.get(me) ?? new Set();
    const allowed = ids.filter((id) => !removed.get(id)?.has(me) && profiles.get(id)?.visibility !== 'me' && !blocks(id, me));
    for (const id of allowed) if (!before.has(id)) newFollowers.set(id, [...(newFollowers.get(id) ?? []).filter((one) => one.id !== me), { id: me, at: now() }].slice(-50));
    return allowed;
  };

  const handle = async (path, req, res, me, name, { bodyOf, reply }) => {
    if (path === 'people/me' && req.method === 'GET') {
      // ?peek=1 is the phone sending its profile: new followers stay new until the person looks.
      const fresh = (newFollowers.get(me) ?? []).map(({ id, at }) => ({ ...viewOf(id, me), at })).filter((one) => one.id);
      if (!new URL(req.url, 'http://x').searchParams.has('peek')) newFollowers.delete(me);
      reply(res, 200, { profile: profiles.get(me) ?? null, view: viewOf(me, me) ?? null, newFollowers: fresh });
      return true;
    }
    if (path === 'people/me' && req.method === 'POST') {
      const body = await bodyOf(req, res);
      if (!body) return true;
      const read = readProfile(body.json);
      if (read.problem) { reply(res, 400, { error: read.problem }); return true; }
      if (read.profile.photo && photos.get(read.profile.photo)?.owner !== me) read.profile.photo = profiles.get(me)?.photo;
      for (const [id, photo] of photos) if (photo.owner === me && id !== read.profile.photo) photos.delete(id);
      profiles.set(me, { ...read.profile, at: now() });
      changed();
      // "Only me": nobody follows them any more.
      if (read.profile.visibility === 'me') for (const follower of followersOf.get(me) ?? []) { followingOf.get(follower)?.delete(me); }
      if (read.profile.visibility === 'me') followersOf.delete(me);
      reply(res, 200, { profile: profiles.get(me) });
      return true;
    }
    if (path === 'people/photo' && req.method === 'POST') {
      const body = await bodyOf(req, res);
      if (!body) return true;
      const data = typeof body.json?.image === 'string' ? Buffer.from(body.json.image, 'base64') : undefined;
      if (!data || data.length < 500 || data.length > PHOTO_MAX || data[0] !== 0xff || data[1] !== 0xd8) { reply(res, 400, { error: 'Couldn’t use that photo. Try another.' }); return true; }
      for (const [id, photo] of photos) if (photo.owner === me && id !== profiles.get(me)?.photo) photos.delete(id);
      const id = randomUUID();
      photos.set(id, { owner: me, data, at: now(), hidden: false, reported: false });
      changed();
      reply(res, 200, { photo: id });
      return true;
    }
    const photoAsk = /^people\/photo\/([\w-]{8,80})$/.exec(path);
    if (photoAsk && req.method === 'GET') {
      const photo = photos.get(photoAsk[1]);
      if (!photo || (photo.hidden && photo.owner !== me) || !canSee(photo.owner, me)) { reply(res, 404, { error: 'Not found' }); return true; }
      res.writeHead(200, { 'content-type': 'image/jpeg', 'cache-control': 'private, max-age=3600' });
      res.end(photo.data);
      return true;
    }
    // Removing a follower: they stop following, and can't follow again unless the person follows them.
    const removing = /^people\/followers\/([\w-]{1,80})\/remove$/.exec(path);
    if (removing && req.method === 'POST') {
      const who = removing[1];
      removed.set(me, new Set([...(removed.get(me) ?? []), who]));
      followingOf.get(who)?.delete(me);
      followersOf.get(me)?.delete(who);
      reply(res, 200, {});
      return true;
    }
    const asked = /^people\/([\w-]{1,80})(?:\/(followers|following|chat|report))?$/.exec(path);
    if (!asked || asked[1] === 'me' || asked[1] === 'photo') return false;
    const [, id, part] = asked;
    const view = viewOf(id, me);
    if (!view) { reply(res, 404, { error: 'This profile isn’t available.' }); return true; }
    if (!part && req.method === 'GET') { reply(res, 200, { person: view }); return true; }
    if ((part === 'followers' || part === 'following') && req.method === 'GET') {
      if (view.isPrivate) { reply(res, 403, { error: 'This profile is private.' }); return true; }
      reply(res, 200, { people: listOf(part === 'followers' ? followersOf.get(id) ?? [] : followingOf.get(id) ?? [], me) });
      return true;
    }
    // Friends, who follow each other, can start a private chat; one between them already is kept.
    if (part === 'chat' && req.method === 'POST') {
      if (!view.isFriend) { reply(res, 403, { error: 'Follow each other to message.' }); return true; }
      const chat = startChat(me, id, { [me]: profiles.get(me)?.name ?? name ?? 'Someone', [id]: view.name });
      if (!chat) { reply(res, 507, { error: 'Too many chats right now.' }); return true; }
      reply(res, 200, { chat });
      return true;
    }
    // A report blocks them too. A reported photo is hidden at once, until it's looked at on the review page.
    if (part === 'report' && req.method === 'POST') {
      const body = await bodyOf(req, res);
      if (!body) return true;
      const why = tidy(body.json?.why, 300);
      block(me, id);
      followingOf.get(me)?.delete(id);
      followersOf.get(id)?.delete(me);
      const photo = photos.get(profiles.get(id)?.photo);
      if (photo && why === 'Inappropriate photo') { photo.hidden = true; photo.reported = true; }
      addReport({ call: `profile-${id}`, from: me, fromName: profiles.get(me)?.name ?? name ?? 'Someone', about: id, aboutName: view.name, topic: 'profile', why });
      reply(res, 200, {});
      return true;
    }
    return false;
  };

  return {
    /** Deletes the account's profile and photos. */
    forget(id) {
      profiles.delete(id); removed.delete(id); newFollowers.delete(id);
      for (const [key, one] of photos) if (one.owner === id) photos.delete(key);
      changed();
    },
    handle, allowedFollows,
    nameOf: (id) => profiles.get(id)?.name,
    photoList: () => [...photos.entries()].map(([id, one]) => ({ id, owner: one.owner, name: profiles.get(one.owner)?.name ?? '', at: one.at, hidden: one.hidden, reported: one.reported, image: one.data.toString('base64') }))
      .sort((a, b) => Number(b.reported) - Number(a.reported) || b.at - a.at).slice(0, 60),
    decidePhoto: (id, decision) => { const photo = photos.get(id); if (!photo) return false; photo.hidden = decision === 'hide'; photo.reported = false; changed(); return true; },
  };
}
