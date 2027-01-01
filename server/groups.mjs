// Community groups: real group chats on Huddle's server, for any topic. Anyone can find and join a public group; a
// private one is joined only with its invite code. Members see each other's display names, never phone numbers. The
// person who makes a group is its admin, and can make others admins. Reported messages are checked by AI. Travel
// groups also have Trips, where members post when and where they travel, such as to help an elder on the same flight,
// and can message each other privately. Kept in a file across restarts. People are known by the AI server's id.
import { isGifURL } from './talk.mjs';
import { createHash, randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { lastWeekOf, predictionLimits, tidyPrediction, weekOf } from '../src/core/predictions.ts';
import { partyLimits, songOrder, tally, tidyRound, tidySong } from '../src/core/partyGames.ts';

export const groupKinds = [
  'Travel companions', 'Students', 'Neighbors', 'Jobs and referrals', 'Parents and family', 'Seniors', 'Sports and fitness', 'Hobbies',
  'Faith and culture', 'Language exchange', 'Food and cooking', 'Pets', 'Health and support', 'Local events', 'Other',
];
export const tripTags = ['Looking for a companion', 'Happy to help an elder', 'First trip'];
export const mostMembers = 1000;
/** Members show to people outside a group only from this many; smaller groups are "new". */
export const fewestShown = 20;
const day = 86_400_000;
const keepDays = 90;
const mostMessages = 3000;
const mostText = 2000;
const mostPicture = 200_000;
const mostGroupsMade = 5; // a day, by one person
const mostMessagesAMinute = 20;
const clean = (value, length) => (typeof value === 'string' ? value.replace(/[\u0000-\u0009\u000b-\u001f<>]/g, ' ').replace(/[ \t]+/g, ' ').trim().slice(0, length) : '');
const isPicture = (value) => typeof value === 'string' && value.length <= mostPicture && /^\/9j\/[A-Za-z0-9+/]+={0,2}$/.test(value);
/** A shared document of any kind, but not apps or scripts, at most about 3 MB. Kept for the last 200 files of a group. */
const mostFile = 4_200_000; // base64 of about 3 MB
const notAllowed = /\.(exe|msi|bat|cmd|com|scr|ps1|sh|apk|ipa|app|dmg|pkg|jar|vbs|js)$/i;
const fileOf = (file) => (file && typeof file.name === 'string' && file.name.trim() && !notAllowed.test(file.name.trim()) && typeof file.data === 'string' && file.data.length <= mostFile && /^[A-Za-z0-9+/]+={0,2}$/.test(file.data)
  ? { name: clean(file.name, 120), size: Math.floor(file.data.length * 0.75) } : undefined);
const isDay = (value) => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value);
const newID = () => randomBytes(6).toString('hex');

export function makeGroups({ usernameOf = () => undefined, file, now = Date.now, judge = async () => undefined } = {}) {
  let saved = { secret: randomBytes(24).toString('hex'), groups: {}, invites: {}, made: {}, photos: {} };
  if (file && existsSync(file)) { try { saved = { ...saved, ...JSON.parse(readFileSync(file, 'utf8')) }; } catch { /* starts again */ } }
  let isDirty = false;
  const save = () => {
    if (!file || !isDirty) return;
    isDirty = false;
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(`${file}.new`, JSON.stringify(saved));
    renameSync(`${file}.new`, file);
  };
  const timer = file ? setInterval(save, 10_000) : undefined;
  timer?.unref?.();
  const changed = () => { isDirty = true; };
  // Each person's own small profile picture (a JPEG in base64), shown to the people they chat with.
  saved.photos ??= {};
  saved.fullPhotos ??= {};
  const mostFullPhoto = 420_000;
  const photoOf = (who) => saved.photos[who];
  // When each person last had Huddle open, from its calls here: online while the app is open and checking, last seen after.
  const lastActive = new Map();
  const onlineFor = 45_000;
  const wasActive = (id) => { lastActive.set(id, now()); if (lastActive.size > 50_000) lastActive.clear(); };
  /** Emoji reactions: one short emoji each, no letters. */
  const isEmoji = (value) => typeof value === 'string' && value.length > 0 && value.length <= 8 && /\p{Extended_Pictographic}/u.test(value) && !/[\p{L}\p{N}<>]/u.test(value);
  const gifOf = (gif) => (gif && isGifURL(gif.url) && Number.isInteger(gif.width) && Number.isInteger(gif.height) && gif.width > 0 && gif.height > 0 && gif.width < 4000 && gif.height < 4000
    ? { url: gif.url, width: gif.width, height: gif.height } : undefined);
  /** A voice note: its sound (base64, at most about a minute) and how long it is, with the bars its picture shows. */
  const voiceOf = (voice) => (voice && typeof voice.audio === 'string' && voice.audio.length >= 200 && voice.audio.length <= 1_600_000 && /^[A-Za-z0-9+/]+={0,2}$/.test(voice.audio)
    && Number.isFinite(voice.seconds) && voice.seconds > 0 && voice.seconds <= 130 && Array.isArray(voice.bars) && voice.bars.length <= 64 && voice.bars.every((bar) => Number.isFinite(bar) && bar >= 0 && bar <= 1)
    ? { seconds: Math.round(voice.seconds), bars: voice.bars.map((bar) => Math.round(bar * 100) / 100) } : undefined);
  const summary = (one) => (one.isUnsent ? 'Message deleted' : one.text ? one.text : one.voice ? '🎤 Voice message' : one.gif ? 'GIF' : one.file ? `📄 ${one.file.name}` : '📷');
  /** For my own message: read once everyone else opened the chat after it, delivered once their app got it. */
  const statusOf = (group, one) => {
    const others = Object.keys(group.members).filter((who) => who !== one.from);
    if (!others.length) return undefined;
    if (others.every((who) => (group.members[who].seen ?? 0) >= one.seq && !group.members[who].hidesReads)) return 'read';
    return others.every((who) => (group.members[who].got ?? 0) >= one.seq) ? 'delivered' : 'sent';
  };

  /** What others see of a person in a group: a code made for that group only, so no one can follow them between groups. */
  const codeOf = (group, id) => createHash('sha256').update(`${saved.secret}|${group.id}|${id}`).digest('base64url').slice(0, 10);
  const memberOf = (group, id) => group.members[id];
  const nameOf = (group, id) => group.members[id]?.name || 'Member';
  const byCode = (group, code) => Object.keys(group.members).find((id) => codeOf(group, id) === code);
  const isAdmin = (group, id) => memberOf(group, id)?.role === 'admin';
  const count = (group) => Object.keys(group.members).length;

  /** Messages older than 90 days go; so does a group with no members. */
  const tidy = (group) => {
    const oldest = now() - keepDays * day;
    if (group.messages.length && group.messages[0].at < oldest) group.messages = group.messages.filter((one) => one.at >= oldest);
    group.trips = (group.trips ?? []).filter((one) => one.day >= new Date(now() - day).toISOString().slice(0, 10));
  };
  const groupOf = (id) => { const group = saved.groups[clean(id, 40)]; if (group) tidy(group); return group; };

  /** A group as someone outside it sees it in search. */
  const outside = (group) => ({
    id: group.id, name: group.name, kind: group.kind, about: group.about, ...(group.city && { city: group.city }), ...(group.picture && { picture: group.picture }),
    isPublic: group.isPublic, members: count(group) >= fewestShown ? count(group) : 'new', ...(group.isDirect && { isDirect: true }), ...(group.isSelf && { isSelf: true }),
  });
  /** As a member sees it: exact members, their role, the invite code for admins, and what's new. */
  const inside = (group, id) => {
    const me = memberOf(group, id);
    const shown = group.messages.filter((one) => !one.isHidden && !me.blocks?.includes(one.from) && !me.hides?.includes(one.id));
    const last = shown.at(-1);
    const other = group.isDirect ? Object.keys(group.members).find((one) => one !== id) : undefined;
    return {
      ...outside(group), members: count(group), role: me.role, isMember: true, ...(me.isMuted && { isMuted: true }),
      ...(group.isDirect && { name: other ? nameOf(group, other) : group.name, about: group.about, ...(other && usernameOf(other) && { withUsername: usernameOf(other) }), ...(other && photoOf(other) && { photo: photoOf(other) }) }),
      ...(group.isDirect && other && !group.members[other]?.hidesSeen && !me.hidesSeen && lastActive.has(other) && (now() - lastActive.get(other) < onlineFor ? { isOnline: true } : { lastSeen: lastActive.get(other) })),
      ...((me.role === 'admin' || group.isPublic) && !group.isDirect && { invite: group.invite }),
      ...(last && { last: { text: summary(last).slice(0, 120), ...(last.from === id && !last.isUnsent && statusOf(group, last) && { status: statusOf(group, last) }), name: last.from === id ? '' : nameOf(group, last.from), at: last.at } }),
      unread: shown.filter((one) => (one.seq ?? 0) > (me.seen ?? 0) && one.from !== id).length, at: last?.at ?? group.createdAt,
    };
  };
  const reactionsOf = (one, id) => {
    const counts = {};
    for (const [who, emoji] of Object.entries(one.reactions ?? {})) { counts[emoji] ??= { emoji, count: 0 }; counts[emoji].count += 1; if (who === id) counts[emoji].isMine = true; }
    return Object.values(counts);
  };
  const messageView = (group, one, id) => one.isUnsent ? { id: one.id, from: codeOf(group, one.from), name: nameOf(group, one.from), isMine: one.from === id, at: one.at, isUnsent: true } : ({
    id: one.id, from: codeOf(group, one.from), name: nameOf(group, one.from), isMine: one.from === id, at: one.at,
    ...(one.text && { text: one.text }), ...(one.picture && { picture: one.picture }), ...(one.file && { file: one.file }), ...(one.gif && { gif: one.gif }), ...(one.voice && { voice: one.voice }), ...(one.prediction && { prediction: one.prediction }),
    ...(one.editedAt && { isEdited: true }), ...(one.isForwarded && { isForwarded: true }), ...(one.reactions && Object.keys(one.reactions).length && { reactions: reactionsOf(one, id) }),
    ...(one.from === id && statusOf(group, one) && { status: statusOf(group, one) }), ...(isAdmin(group, one.from) && !group.isDirect && { isAdmin: true }),
    ...(one.replyTo && (() => { const to = group.messages.find((message) => message.id === one.replyTo); return to && !to.isHidden ? { reply: { id: to.id, name: nameOf(group, to.from), text: summary(to).slice(0, 100) } } : {}; })()),
  });
  const welcome = (group, id) => {
    const me = memberOf(group, id);
    return group.messages.filter((one) => !one.isHidden && !me.blocks?.includes(one.from) && !me.hides?.includes(one.id)).slice(-200).map((one) => messageView(group, one, id));
  };
  const newGroup = (fields) => {
    const group = { id: `group-${newID()}`, invite: `G${randomBytes(4).toString('hex').toUpperCase()}`, createdAt: now(), members: {}, messages: [], trips: [], ...fields };
    saved.groups[group.id] = group;
    saved.invites[group.invite] = group.id;
    return group;
  };
  const gameOf = (group) => (group.game ??= { questions: [], points: {} });
  /** Rounds that have closed get their points once, and the answer goes in the chat. */
  const settleRounds = (group, api) => {
    const game = gameOf(group);
    for (const one of game.rounds ?? []) {
      if (one.isScored || one.isRemoved || now() < one.closesAt) continue;
      one.isScored = true;
      const week = weekOf(now());
      const add = (who) => { if (memberOf(group, who)) { game.points[week] = { ...game.points[week] }; game.points[week][who] = (game.points[week][who] ?? 0) + 1; } };
      let line;
      if (one.kind === 'truths') {
        const right = Object.entries(one.guesses).filter(([, pick]) => pick === one.lie).map(([who]) => who);
        right.forEach(add);
        line = `🤥 The lie was: ${one.lines[one.lie]}\n🏆 ${right.length ? right.slice(0, 10).map((who) => nameOf(group, who)).join(', ') : '0'}`;
      } else if (one.kind === 'song') {
        const owners = Object.keys(one.songs).filter((who) => memberOf(group, who));
        if (owners.length >= partyLimits.fewestSongs) {
          for (const [who, guesses] of Object.entries(one.guesses)) for (const owner of owners) if (guesses[one.songs[owner].id] === owner && who !== owner) add(who);
          line = `🎵 Whose song? The answers are out in Games.\n${owners.slice(0, 15).map((who) => `• ${one.songs[who].title}: ${nameOf(group, who)}`).join('\n')}`;
        }
      } else {
        const results = tally(Object.fromEntries(Object.entries(one.votes).map(([who, pick]) => [who, pick])), one.choices.map((who) => ({ code: who, name: nameOf(group, who) })));
        if (results.length) line = `🗳️ ${one.question}\n👉 ${results[0].name} (${results[0].votes})`;
      }
      for (const old of Object.keys(game.points)) if (old < lastWeekOf(now())) delete game.points[old];
      if (line && memberOf(group, one.by)) api.send(one.by, { id: group.id, text: line });
      changed();
    }
  };
  const words = (text) => clean(text, 80).toLowerCase().split(/\s+/).filter(Boolean);

  return {
    /** Makes a group, with the person who made it as its admin. */
    create(id, body) {
      const name = clean(body?.name, 60);
      const kind = groupKinds.includes(body?.kind) ? body.kind : undefined;
      if (!name || !kind || (body.picture !== undefined && !isPicture(body.picture))) return { problem: 'request' };
      const today = new Date(now()).toISOString().slice(0, 10);
      const made = (saved.made[id] = saved.made[id]?.day === today ? saved.made[id] : { day: today, count: 0 });
      if (made.count >= mostGroupsMade) return { problem: 'too-many' };
      const taken = Object.values(saved.groups).find((one) => one.isPublic && !one.isDirect && one.name.toLowerCase() === name.toLowerCase() && one.kind === kind);
      if (taken && body.isPublic !== false) return { problem: 'name-taken', group: outside(taken) };
      made.count += 1;
      const group = newGroup({ name, kind, about: clean(body.about, 300), city: clean(body.city, 60), isPublic: body.isPublic !== false, ...(body.picture && { picture: body.picture }) });
      group.members[id] = { name: clean(body.myName, 40) || 'Member', role: 'admin', joinedAt: now(), seen: 0 };
      changed();
      return { group: inside(group, id) };
    },
    /** Public groups whose words match, biggest first. Private groups never show. */
    find(id, body) {
      const asked = words(body?.query);
      const kind = groupKinds.includes(body?.kind) ? body.kind : undefined;
      const found = Object.values(saved.groups).filter((group) => group.isPublic && !group.isDirect && count(group) && (!kind || group.kind === kind)).filter((group) => {
        const text = `${group.name} ${group.kind} ${group.about} ${group.city ?? ''}`.toLowerCase();
        return asked.every((word) => text.includes(word));
      }).sort((a, b) => count(b) - count(a)).slice(0, 50);
      return { groups: found.map((group) => (memberOf(group, id) ? inside(group, id) : outside(group))) };
    },
    /** The person's groups and private trip chats, newest message first. */
    mine(id) {
      wasActive(id);
      // Huddle got everything up to now, so the senders see two ticks.
      const groups = Object.values(saved.groups).filter((group) => memberOf(group, id)).map((group) => {
        tidy(group); const me = memberOf(group, id);
        if ((me.got ?? 0) < (group.seq ?? 0)) { me.got = group.seq; changed(); }
        return inside(group, id);
      });
      return { groups: groups.sort((a, b) => b.at - a.at) };
    },
    get(id, body) {
      const group = groupOf(body?.id) ?? saved.groups[saved.invites[clean(body?.invite, 12).toUpperCase()]];
      if (!group || (group.isDirect && !memberOf(group, id))) return { problem: 'gone' };
      if (!group.isPublic && !memberOf(group, id) && clean(body?.invite, 12).toUpperCase() !== group.invite) return { problem: 'gone' };
      return { group: memberOf(group, id) ? inside(group, id) : outside(group) };
    },
    /** Joins a public group, or a private one with its invite code. */
    join(id, body) {
      const invite = clean(body?.invite, 12).toUpperCase();
      const group = invite ? saved.groups[saved.invites[invite]] : groupOf(body?.id);
      if (!group || group.isDirect || (!group.isPublic && invite !== group.invite)) return { problem: 'gone' };
      if (group.removed?.includes(codeOf(group, id))) return { problem: 'removed' };
      if (!memberOf(group, id)) {
        if (count(group) >= mostMembers) return { problem: 'full' };
        group.members[id] = { name: clean(body.myName, 40) || 'Member', role: 'member', joinedAt: now(), seen: 0 };
        changed();
      }
      return { group: inside(group, id), messages: welcome(group, id) };
    },
    leave(id, body) {
      const group = groupOf(body?.id);
      if (!group || !memberOf(group, id)) return { ok: true };
      const wasAdmin = isAdmin(group, id);
      delete group.members[id];
      // The longest member takes over when the last admin leaves, so a group always has one.
      if (wasAdmin && !Object.values(group.members).some((one) => one.role === 'admin')) {
        const next = Object.values(group.members).sort((a, b) => a.joinedAt - b.joinedAt)[0];
        if (next) next.role = 'admin';
      }
      if (!count(group)) { delete saved.invites[group.invite]; delete saved.groups[group.id]; }
      changed();
      return { ok: true };
    },
    /** The chat: the last 200 messages, newest last, and the group. Marks them read. */
    messages(id, body) {
      const group = groupOf(body?.id);
      if (!group || !memberOf(group, id)) return { problem: 'gone' };
      const me = memberOf(group, id);
      const name = clean(body.myName, 40);
      if (name && name !== me.name) me.name = name;
      me.seen = group.seq ?? 0;
      me.got = group.seq ?? 0;
      wasActive(id);
      changed();
      // An open chat asks every few seconds: when nothing changed since the phone's copy, only "same" goes back, so
      // the phone downloads and redraws nothing.
      const answer = { group: inside(group, id), messages: welcome(group, id) };
      const version = createHash('sha1').update(JSON.stringify(answer)).digest('hex').slice(0, 16);
      return body?.known === version ? { same: true, version } : { ...answer, version };
    },
    /** `prediction` comes only from the Prediction game here, never from a phone: it makes the message a card to guess on. */
    send(id, body, prediction) {
      const group = groupOf(body?.id);
      const me = group && memberOf(group, id);
      const text = clean(body?.text, mostText);
      const picture = body?.picture;
      const file = body?.file === undefined ? undefined : fileOf(body.file);
      const gif = body?.gif === undefined ? undefined : gifOf(body.gif);
      if (body?.gif !== undefined && !gif) return { problem: 'request' };
      const voice = body?.voice === undefined ? undefined : voiceOf(body.voice);
      if (body?.voice !== undefined && !voice) return { problem: 'request' };
      if (!me || (!text && !picture && !file && !gif && !voice) || (picture !== undefined && !isPicture(picture)) || (body?.file !== undefined && !file)) return { problem: 'request' };
      const recent = group.messages.filter((one) => one.from === id && one.at > now() - 60_000).length;
      if (recent >= mostMessagesAMinute) return { problem: 'too-fast' };
      const replyTo = group.messages.some((one) => one.id === body.replyTo) ? body.replyTo : undefined;
      group.seq = (group.seq ?? 0) + 1;
      const message = { id: newID(), seq: group.seq, from: id, text, ...(picture && { picture }), ...(file && { file }), ...(gif && { gif }), ...(voice && { voice }), ...(prediction && { prediction }), ...(replyTo && { replyTo }), ...(body.isForwarded === true && { isForwarded: true }), at: now() };
      group.messages = [...group.messages, message].slice(-mostMessages);
      if (file || voice) {
        group.files = { ...group.files, [message.id]: file ? body.file.data : body.voice.audio };
        const kept = Object.keys(group.files);
        for (const old of kept.slice(0, Math.max(0, kept.length - 200))) delete group.files[old];
      }
      me.seen = group.seq ?? 0;
      changed();
      return { group: inside(group, id), messages: welcome(group, id) };
    },
    /**
     * Change one message: edit or unsend your own, react with an emoji (again to take it back), or hide any for yourself.
     * Edits are for 24 hours, like other chat apps; unsending leaves "Message deleted" for everyone.
     */
    change(id, body) {
      const group = groupOf(body?.id);
      const me = group && memberOf(group, id);
      const message = me && group.messages.find((one) => one.id === body.message && !one.isHidden);
      if (!message) return { problem: 'gone' };
      const isMine = message.from === id;
      if (body.action === 'edit') {
        const text = clean(body.text, mostText);
        if (!isMine || message.isUnsent || !text || now() - message.at > day) return { problem: 'request' };
        message.text = text; message.editedAt = now();
      } else if (body.action === 'unsend') {
        if (!isMine) return { problem: 'request' };
        message.isUnsent = true;
        for (const key of ['text', 'picture', 'file', 'gif', 'voice', 'reactions', 'replyTo']) delete message[key];
        if (group.files) delete group.files[message.id];
      } else if (body.action === 'react') {
        if (message.isUnsent || (body.emoji !== '' && !isEmoji(body.emoji))) return { problem: 'request' };
        const reactions = { ...message.reactions };
        if (!body.emoji || reactions[id] === body.emoji) delete reactions[id]; else reactions[id] = body.emoji;
        message.reactions = reactions;
      } else if (body.action === 'hide') {
        me.hides = [...(me.hides ?? []).filter((one) => one !== message.id), message.id].slice(-2000);
      } else return { problem: 'request' };
      changed();
      return { group: inside(group, id), messages: welcome(group, id) };
    },
    /** Privacy: hide your last seen and online, or your read ticks; hiding yours hides theirs from you, as in WhatsApp. */
    privacy(id, body) {
      for (const group of Object.values(saved.groups)) {
        const me = memberOf(group, id);
        if (!me) continue;
        if (typeof body?.hidesSeen === 'boolean') me.hidesSeen = body.hidesSeen;
        if (typeof body?.hidesReads === 'boolean') me.hidesReads = body.hidesReads;
      }
      changed();
      return { ok: true };
    },
    /** A shared document's contents, for a member to open. */
    file(id, body) {
      const group = groupOf(body?.id);
      const message = group && memberOf(group, id) && group.messages.find((one) => one.id === body.message && (one.file || one.voice) && !one.isHidden && !one.isUnsent);
      const data = message && group.files?.[message.id];
      return data ? { name: message.file?.name ?? 'Voice message.m4a', data } : { problem: 'gone' };
    },
    /** Everyone in the group, admins first, by their display names. */
    members(id, body) {
      const group = groupOf(body?.id);
      if (!group || !memberOf(group, id)) return { problem: 'gone' };
      const list = Object.entries(group.members).map(([who, one]) => ({ code: codeOf(group, who), name: one.name, role: one.role, ...(photoOf(who) && { photo: photoOf(who) }), ...(who === id && { isMe: true }), ...(memberOf(group, id).blocks?.includes(who) && { isBlocked: true }) }));
      return { members: list.sort((a, b) => (a.role === b.role ? a.name.localeCompare(b.name) : a.role === 'admin' ? -1 : 1)) };
    },
    /** For admins: change the name, about, city, picture or who can find it. */
    edit(id, body) {
      const group = groupOf(body?.id);
      if (!group || !isAdmin(group, id) || group.isDirect) return { problem: 'request' };
      const name = body.name === undefined ? group.name : clean(body.name, 60);
      if (!name || (body.picture !== undefined && body.picture !== null && !isPicture(body.picture))) return { problem: 'request' };
      Object.assign(group, { name, ...(body.about !== undefined && { about: clean(body.about, 300) }), ...(body.city !== undefined && { city: clean(body.city, 60) }), ...(typeof body.isPublic === 'boolean' && { isPublic: body.isPublic }) });
      if (body.picture === null) delete group.picture; else if (body.picture) group.picture = body.picture;
      changed();
      return { group: inside(group, id) };
    },
    /** For admins: remove a member, make one an admin, or delete a message. */
    admin(id, body) {
      const group = groupOf(body?.id);
      if (!group || !isAdmin(group, id) || group.isDirect) return { problem: 'request' };
      if (body.action === 'delete') {
        const message = group.messages.find((one) => one.id === body.message);
        if (!message) return { problem: 'request' };
        message.isHidden = true;
      } else {
        const who = byCode(group, clean(body.member, 12));
        if (!who || who === id) return { problem: 'request' };
        if (body.action === 'remove') { delete group.members[who]; group.removed = [...(group.removed ?? []), codeOf(group, who)].slice(-500); }
        else if (body.action === 'admin') group.members[who].role = 'admin';
        else if (body.action === 'unadmin') group.members[who].role = 'member';
        else return { problem: 'request' };
      }
      changed();
      return { group: inside(group, id), messages: welcome(group, id) };
    },
    /** Mute this group's notifications, or block a member so their messages don't show for you. */
    choose(id, body) {
      const group = groupOf(body?.id);
      const me = group && memberOf(group, id);
      if (!me) return { problem: 'request' };
      if (typeof body.isMuted === 'boolean') me.isMuted = body.isMuted;
      const who = body.block ? byCode(group, clean(body.block, 12)) : body.unblock ? byCode(group, clean(body.unblock, 12)) : undefined;
      if (who && who !== id) me.blocks = body.block ? [...new Set([...(me.blocks ?? []), who])] : (me.blocks ?? []).filter((one) => one !== who);
      changed();
      return { group: inside(group, id), messages: welcome(group, id) };
    },
    /** Anyone can report a message. AI checks it: one that breaks the rules is hidden for everyone. */
    async report(id, body) {
      const group = groupOf(body?.id);
      const message = group && memberOf(group, id) && group.messages.find((one) => one.id === body.message && !one.isHidden);
      if (!message) return { problem: 'request' };
      message.reports = [...new Set([...(message.reports ?? []), id])];
      const verdict = message.text ? await judge(message.text) : undefined;
      // Three reports hide a photo, or a message AI couldn't check.
      if (verdict === 'breaks' || (verdict === undefined && message.reports.length >= 3)) message.isHidden = true;
      changed();
      return { isHidden: !!message.isHidden, verdict: verdict ?? 'unsure' };
    },
    /** Travel groups: who's traveling when, from the coming days on. */
    trips(id, body) {
      const group = groupOf(body?.id);
      if (!group || !memberOf(group, id) || group.kind !== 'Travel companions') return { problem: 'request' };
      return { trips: group.trips.sort((a, b) => a.day.localeCompare(b.day)).map((one) => ({ id: one.id, day: one.day, from: one.from, to: one.to, ...(one.flight && { flight: one.flight }), text: one.text, tag: one.tag, name: nameOf(group, one.by), member: codeOf(group, one.by), ...(one.by === id && { isMine: true }) })) };
    },
    postTrip(id, body) {
      const group = groupOf(body?.id);
      const from = clean(body?.from, 40); const to = clean(body?.to, 40);
      const today = new Date(now()).toISOString().slice(0, 10);
      if (!group || !memberOf(group, id) || group.kind !== 'Travel companions' || !isDay(body?.day) || body.day < today || body.day > new Date(now() + 367 * day).toISOString().slice(0, 10)
        || !from || !to || !tripTags.includes(body.tag)) return { problem: 'request' };
      if (group.trips.filter((one) => one.by === id).length >= 5) return { problem: 'too-many' };
      group.trips.push({ id: newID(), by: id, day: body.day, from, to, flight: clean(body.flight, 10).toUpperCase().replace(/[^A-Z0-9 ]/g, ''), text: clean(body.text, 300), tag: body.tag });
      changed();
      return this.trips(id, body);
    },
    removeTrip(id, body) {
      const group = groupOf(body?.id);
      if (!group) return { problem: 'request' };
      group.trips = group.trips.filter((one) => !(one.id === body.trip && (one.by === id || isAdmin(group, id))));
      changed();
      return this.trips(id, body);
    },
    /** A private chat between two members of a group, such as about a trip. The same two always get the same chat. */
    direct(id, body) {
      const group = groupOf(body?.id);
      const who = group && memberOf(group, id) ? byCode(group, clean(body.member, 12)) : undefined;
      if (!who || who === id || memberOf(group, who)?.blocks?.includes(id)) return { problem: 'request' };
      const key = createHash('sha256').update(`${saved.secret}|direct|${[id, who].sort().join('|')}`).digest('hex').slice(0, 12);
      let chat = Object.values(saved.groups).find((one) => one.isDirect && one.directKey === key);
      if (!chat) {
        chat = newGroup({ name: 'Private chat', kind: group.kind, about: `From ${group.name}`, isPublic: false, isDirect: true, directKey: key });
        chat.members[id] = { name: memberOf(group, id).name, role: 'member', joinedAt: now(), seen: 0 };
        chat.members[who] = { name: memberOf(group, who).name, role: 'member', joinedAt: now(), seen: 0 };
        changed();
      }
      return { group: inside(chat, id), messages: welcome(chat, id) };
    },
    /** Message yourself: a chat with only you in it, for notes, documents and links. Everyone has one, made the first time. */
    selfChat(id, myName) {
      const key = createHash('sha256').update(`${saved.secret}|self|${id}`).digest('hex').slice(0, 12);
      let chat = Object.values(saved.groups).find((one) => one.isSelf && one.directKey === key);
      if (!chat) {
        chat = newGroup({ name: 'You', kind: 'Other', about: 'Message yourself', isPublic: false, isDirect: true, isSelf: true, directKey: key });
        chat.members[id] = { name: clean(myName, 40) || 'You', role: 'member', joinedAt: now(), seen: 0 };
        changed();
      }
      return { group: inside(chat, id), messages: welcome(chat, id) };
    },
    /**
     * The messages this person can see, for Huddle AI in the chat: only from when they joined, never ones deleted, hidden
     * by a report or an admin, hidden for themselves, or from someone they blocked. `from` and `to` limit them to a time.
     */
    linesFor(id, body, { from = 0, to = Infinity, most = 400 } = {}) {
      const group = groupOf(body?.id);
      const me = group && memberOf(group, id);
      if (!me) return undefined;
      const since = Math.max(me.joinedAt ?? 0, from);
      const lines = group.messages
        .filter((one) => one.at >= since && one.at < to && !one.isHidden && !one.isUnsent && !me.blocks?.includes(one.from) && !me.hides?.includes(one.id))
        .slice(-most)
        .map((one) => ({ at: one.at, from: one.from === id ? 'You' : nameOf(group, one.from), text: summary(one).slice(0, 600) }));
      return { lines, isDirect: !!group.isDirect, name: group.isDirect ? undefined : group.name };
    },
    /** For Splits: the chat's name as this person sees it, whether they're in it, and its members by account. */
    splitInfo(id, groupID) {
      const group = groupOf(groupID);
      if (!group) return undefined;
      const other = group.isDirect ? Object.keys(group.members).find((who) => who !== id) : undefined;
      return { isMember: !!memberOf(group, id), isDirect: !!group.isDirect, isSelf: !!group.isSelf, name: other ? nameOf(group, other) : group.name, members: Object.keys(group.members).map((who) => ({ id: who, name: nameOf(group, who) })) };
    },
    /** Who gets a notification for a new message: members who haven't muted the chat or blocked the sender. */
    alertFor(groupID, from) {
      const group = groupOf(groupID);
      if (!group || group.isSelf || !memberOf(group, from)) return undefined;
      const ids = Object.entries(group.members).filter(([who, one]) => who !== from && !one.isMuted && !one.blocks?.includes(from)).map(([who]) => who).slice(0, 1000);
      return { ids, isDirect: !!group.isDirect, name: group.name, from: nameOf(group, from) };
    },
    /** How many chats have something new for this person, for the number on Huddle's icon. */
    unreadChats(id) {
      let count = 0;
      for (const group of Object.values(saved.groups)) { const me = group.members[id]; if (me && !me.isMuted && (group.seq ?? 0) > (me.seen ?? 0)) count += 1; }
      return count;
    },
    /** The other person in a private chat of yours, for calling them. */
    otherInDirect(id, groupID) {
      const group = groupOf(groupID);
      return group?.isDirect && memberOf(group, id) ? Object.keys(group.members).find((one) => one !== id) : undefined;
    },
    /** A private chat between two friends. The server checks they are friends before calling this. */
    friendChat(id, other, names) {
      const key = createHash('sha256').update(`${saved.secret}|friend|${[id, other].sort().join('|')}`).digest('hex').slice(0, 12);
      let chat = Object.values(saved.groups).find((one) => one.isDirect && one.directKey === key);
      if (!chat) {
        chat = newGroup({ name: 'Private chat', kind: 'Other', about: '', isPublic: false, isDirect: true, directKey: key });
        chat.members[id] = { name: clean(names.mine, 40) || 'Friend', role: 'member', joinedAt: now(), seen: 0 };
        chat.members[other] = { name: clean(names.theirs, 40) || 'Friend', role: 'member', joinedAt: now(), seen: 0 };
        changed();
      }
      return { group: inside(chat, id), messages: welcome(chat, id) };
    },
    /** A private group of friends, made by `id` as its admin. Joined only by being added or by its code. */
    withFriends(id, body, myName, friends) {
      const name = clean(body?.name, 60);
      if (!name || !friends.length || (body.picture !== undefined && !isPicture(body.picture))) return { problem: 'request' };
      const today = new Date(now()).toISOString().slice(0, 10);
      const made = (saved.made[id] = saved.made[id]?.day === today ? saved.made[id] : { day: today, count: 0 });
      if (made.count >= mostGroupsMade) return { problem: 'too-many' };
      made.count += 1;
      const group = newGroup({ name, kind: 'Other', about: '', isPublic: false, ...(body.picture && { picture: body.picture }) });
      group.members[id] = { name: clean(myName, 40) || 'Member', role: 'admin', joinedAt: now(), seen: 0 };
      for (const one of friends.slice(0, mostMembers - 1)) group.members[one.id] = { name: clean(one.name, 40) || 'Member', role: 'member', joinedAt: now(), seen: 0 };
      changed();
      return { group: inside(group, id) };
    },
    // The Prediction game (see src/core/predictions.ts). Guesses stay here, on the server, until the answer is out.
    /** The group's questions, newest first, and this week's points board. */
    predictions(id, body) {
      const group = groupOf(body?.id);
      if (!group || !memberOf(group, id) || group.isDirect) return { problem: 'gone' };
      const game = gameOf(group);
      settleRounds(group, this);
      const members = count(group);
      // Turned off by an admin: only questions already answered stay.
      const shown = game.questions.filter((one) => !one.isRemoved && (one.answer !== undefined || (!game.isOff && one.closesAt > now() - 30 * day)));
      const questions = shown.sort((a, b) => b.at - a.at).slice(0, 50).map((one) => {
        const isAnswered = one.answer !== undefined;
        return {
          id: one.id, question: one.question, options: one.options, closesAt: one.closesAt, at: one.at, by: nameOf(group, one.by), isMine: one.by === id,
          canAnswer: !isAnswered && (one.by === id || isAdmin(group, id)), canRemove: one.by === id || isAdmin(group, id),
          guessed: Object.keys(one.guesses).length, members, ...(one.guesses[id] !== undefined && { myGuess: one.guesses[id] }),
          ...(isAnswered && { answer: one.answer, picks: one.options.map((_, i) => Object.entries(one.guesses).filter(([, pick]) => pick === i).map(([who]) => (who === id ? 'You' : nameOf(group, who)))) }),
        };
      });
      const rowsOf = (week) => Object.entries(game.points[week] ?? {}).filter(([who]) => memberOf(group, who)).map(([who, points]) => ({ code: codeOf(group, who), name: nameOf(group, who), points, isMe: who === id }));
      const board = rowsOf(weekOf(now())).sort((a, b) => b.points - a.points || a.name.localeCompare(b.name));
      const last = rowsOf(lastWeekOf(now())).sort((a, b) => b.points - a.points || a.name.localeCompare(b.name))[0];
      return { questions, board, ...(last && { lastCrown: { name: last.name, points: last.points, isMe: last.isMe } }), ...(game.isOff && { gamesOff: true }), isAdmin: isAdmin(group, id) };
    },
    /** A new question. Its writer's name shows on it, and a line goes in the chat so everyone knows. */
    askPrediction(id, body) {
      const group = groupOf(body?.id);
      const me = group && memberOf(group, id);
      if (!me || group.isDirect) return { problem: 'request' };
      const game = gameOf(group);
      if (game.isOff) return { problem: 'games-off' };
      const tidied = tidyPrediction(body, now());
      if ('problem' in tidied) return tidied;
      if (game.questions.filter((one) => one.by === id && !one.isRemoved && one.answer === undefined).length >= predictionLimits.openPerMember) return { problem: 'too-many' };
      const question = { id: newID(), by: id, at: now(), ...tidied, guesses: {} };
      game.questions.push(question);
      game.questions = game.questions.slice(-300);
      // A card in the chat that everyone can guess on, like a poll. The text is for phones on older versions.
      this.send(id, { id: group.id, text: `🔮 Prediction: ${tidied.question}\n${tidied.options.map((one) => `• ${one}`).join('\n')}` }, question.id);
      changed();
      return this.predictions(id, body);
    },
    /** A guess, or a changed one, until guessing closes or the answer is out. */
    guess(id, body) {
      const group = groupOf(body?.id);
      const one = group && memberOf(group, id) && gameOf(group).questions.find((item) => item.id === body.question && !item.isRemoved);
      const pick = Number(body?.option);
      if (!one || one.answer !== undefined || now() >= one.closesAt || !Number.isInteger(pick) || pick < 0 || pick >= one.options.length) return { problem: 'request' };
      one.guesses[id] = pick;
      changed();
      return this.predictions(id, body);
    },
    /** The right answer, by the question's writer or an admin: each right guess is a point on this week's board. */
    answerPrediction(id, body) {
      const group = groupOf(body?.id);
      const one = group && memberOf(group, id) && gameOf(group).questions.find((item) => item.id === body.question && !item.isRemoved);
      const pick = Number(body?.option);
      if (!one || one.answer !== undefined || !(one.by === id || isAdmin(group, id)) || !Number.isInteger(pick) || pick < 0 || pick >= one.options.length) return { problem: 'request' };
      one.answer = pick;
      one.answeredAt = now();
      const game = gameOf(group);
      const week = weekOf(now());
      const right = Object.entries(one.guesses).filter(([, guess]) => guess === pick).map(([who]) => who);
      game.points[week] = { ...game.points[week] };
      for (const who of right) game.points[week][who] = (game.points[week][who] ?? 0) + 1;
      // Only this week and last week are kept.
      for (const old of Object.keys(game.points)) if (old < lastWeekOf(now())) delete game.points[old];
      const names = right.map((who) => nameOf(group, who));
      // The answer shows as the same game card, now with the winners; the text stays for chat lists and notifications.
      this.send(id, { id: group.id, text: `🔮 ${one.question}\n✅ ${one.options[pick]}\n🏆 ${names.length ? `${names.slice(0, 10).join(', ')}${names.length > 10 ? ` +${names.length - 10}` : ''}` : 'Nobody got it'}` }, one.id);
      changed();
      return this.predictions(id, body);
    },
    /** The writer takes back their own question; an admin can remove anyone's. */
    removePrediction(id, body) {
      const group = groupOf(body?.id);
      const one = group && memberOf(group, id) && gameOf(group).questions.find((item) => item.id === body.question);
      if (!one || !(one.by === id || isAdmin(group, id))) return { problem: 'request' };
      one.isRemoved = true;
      changed();
      return this.predictions(id, body);
    },
    /** For admins: turn the group's games off, which hides every open question, or on again. */
    setGames(id, body) {
      const group = groupOf(body?.id);
      if (!group || !isAdmin(group, id) || group.isDirect || typeof body.isOff !== 'boolean') return { problem: 'request' };
      gameOf(group).isOff = body.isOff;
      changed();
      return this.predictions(id, body);
    },
    // The other games: Most likely, Two truths and a lie, Whose song? (see src/core/partyGames.ts). Votes, the lie, the
    // songs' owners and guesses stay here until the round closes; then the right guesses become points on the board.
    /** The group's rounds, newest first, as this person may see them. */
    rounds(id, body) {
      const group = groupOf(body?.id);
      if (!group || !memberOf(group, id) || group.isDirect) return { problem: 'gone' };
      const game = gameOf(group);
      settleRounds(group, this);
      const members = count(group);
      const choice = (who) => ({ code: codeOf(group, who), name: nameOf(group, who), isMe: who === id });
      const shown = (game.rounds ?? []).filter((one) => !one.isRemoved && (one.closesAt <= now() ? one.closesAt > now() - 30 * day : !game.isOff));
      const rounds = shown.sort((a, b) => b.at - a.at).slice(0, 40).map((one) => {
        const base = { id: one.id, kind: one.kind, by: nameOf(group, one.by), isMine: one.by === id, at: one.at, closesAt: one.closesAt, canRemove: one.by === id || isAdmin(group, id), members };
        if (one.kind === 'likely') {
          const choices = one.choices.filter((who) => memberOf(group, who)).map(choice);
          const votes = Object.fromEntries(Object.entries(one.votes).filter(([who]) => memberOf(group, who)).map(([who, pick]) => [who, codeOf(group, pick)]));
          const isDone = now() >= one.closesAt || Object.keys(votes).length >= members;
          return { ...base, question: one.question, choices, voted: Object.keys(votes).length, isDone, ...(one.votes[id] && { myVote: codeOf(group, one.votes[id]) }), ...(isDone && { results: tally(votes, choices) }) };
        }
        if (one.kind === 'truths') {
          const isDone = now() >= one.closesAt;
          const right = Object.entries(one.guesses).filter(([, pick]) => pick === one.lie).map(([who]) => (who === id ? 'You' : nameOf(group, who)));
          return { ...base, lines: one.lines, guessed: Object.keys(one.guesses).length, isDone, ...(one.guesses[id] !== undefined && { myGuess: one.guesses[id] }), ...((isDone || one.by === id) && { lie: one.lie }), ...(isDone && { rightNames: right }) };
        }
        const phase = now() < one.addUntil ? 'adding' : now() < one.closesAt ? 'guessing' : 'done';
        const owners = Object.keys(one.songs).filter((who) => memberOf(group, who));
        const tooFew = phase !== 'adding' && owners.length < partyLimits.fewestSongs;
        const mine = one.songs[id];
        const songs = phase === 'adding' || tooFew ? undefined : songOrder(owners.map((who) => ({ who, ...one.songs[who] })), one.id).map((song) => {
          const myGuess = one.guesses[id]?.[song.id];
          return {
            id: song.id, title: song.title, ...(song.link && { link: song.link }), isMine: song.who === id, ...(myGuess && memberOf(group, myGuess) && { myGuess: codeOf(group, myGuess) }),
            ...(phase === 'done' && { owner: choice(song.who), rightCount: Object.values(one.guesses).filter((guesses) => guesses[song.id] === song.who).length }),
          };
        });
        return { ...base, addUntil: one.addUntil, phase, isDone: phase === 'done', added: owners.length, ...(mine && { mySong: { title: mine.title, ...(mine.link && { link: mine.link }) } }), ...(songs && { songs, choices: owners.map(choice) }), ...(tooFew && { tooFew: true }) };
      });
      return { rounds, ...(game.isOff && { gamesOff: true }), isAdmin: isAdmin(group, id) };
    },
    /** A new round. A line goes in the chat so everyone knows; a lie stays secret. */
    startRound(id, body) {
      const group = groupOf(body?.id);
      if (!group || !memberOf(group, id) || group.isDirect) return { problem: 'request' };
      const game = gameOf(group);
      if (game.isOff) return { problem: 'games-off' };
      const tidied = tidyRound(body, now());
      if ('problem' in tidied) return tidied;
      game.rounds ??= [];
      if (game.rounds.filter((one) => one.by === id && one.kind === tidied.kind && !one.isRemoved && one.closesAt > now()).length >= partyLimits.openPerMember) return { problem: 'too-many-rounds' };
      const round = { id: newID(), by: id, at: now(), ...tidied };
      if (tidied.kind === 'likely') Object.assign(round, { choices: Object.keys(group.members).slice(0, partyLimits.mostChoices), votes: {} });
      if (tidied.kind === 'truths') round.guesses = {};
      if (tidied.kind === 'song') Object.assign(round, { songs: {}, guesses: {} });
      game.rounds.push(round);
      game.rounds = game.rounds.slice(-200);
      const line = tidied.kind === 'likely' ? `🗳️ ${tidied.question}\nVote in Games. Nobody sees who you picked.`
        : tidied.kind === 'truths' ? `🤥 Two truths and a lie\n${tidied.lines.map((one, i) => `${i + 1}. ${one}`).join('\n')}\nGuess the lie in Games.`
        : '🎵 Whose song? Add your favourite song in Games. Nobody sees whose is whose.';
      this.send(id, { id: group.id, text: line });
      changed();
      return this.rounds(id, body);
    },
    /** A vote, a guess, or a song, until the round closes. Each can be changed until then. */
    playRound(id, body) {
      const group = groupOf(body?.id);
      const one = group && memberOf(group, id) && (gameOf(group).rounds ?? []).find((item) => item.id === body.round && !item.isRemoved);
      if (!one || now() >= one.closesAt) return { problem: 'request' };
      const whoIs = (code) => Object.keys(group.members).find((who) => codeOf(group, who) === code);
      if (one.kind === 'likely') {
        const pick = whoIs(body.vote);
        if (!pick || !one.choices.includes(pick)) return { problem: 'request' };
        one.votes[id] = pick;
      } else if (one.kind === 'truths') {
        const pick = Number(body.guess);
        if (one.by === id || !Number.isInteger(pick) || pick < 0 || pick > 2) return { problem: 'request' };
        one.guesses[id] = pick;
      } else if (now() < one.addUntil) {
        const song = tidySong(body.song ?? {});
        if (!song) return { problem: 'request' };
        one.songs[id] = { id: one.songs[id]?.id ?? newID(), ...song };
      } else {
        const song = Object.entries(one.songs).find(([, item]) => item.id === body.song);
        const pick = whoIs(body.owner);
        if (!song || !pick || !one.songs[pick] || song[0] === id) return { problem: 'request' };
        one.guesses[id] = { ...one.guesses[id], [song[1].id]: pick };
      }
      changed();
      return this.rounds(id, body);
    },
    /** The writer takes back their round; an admin can remove anyone's. */
    removeRound(id, body) {
      const group = groupOf(body?.id);
      const one = group && memberOf(group, id) && (gameOf(group).rounds ?? []).find((item) => item.id === body.round);
      if (!one || !(one.by === id || isAdmin(group, id))) return { problem: 'request' };
      one.isRemoved = true;
      changed();
      return this.rounds(id, body);
    },
    /** For the owner's dashboard. */
    /**
     * Deletes the account's part in groups: their messages and files go, direct chats with them go for both people,
     * and they leave every group (the longest member becomes admin; an empty group goes). Counted for the dashboard.
     */
    /** Sets or removes the person's own picture, which the people they chat with see. */
    setPhoto(id, body) {
      const picture = body?.picture;
      if (picture === null) { delete saved.photos[id]; delete saved.fullPhotos[id]; }
      else if (typeof picture === 'string' && picture.length <= 60_000 && isPicture(picture)) {
        saved.photos[id] = picture;
        // A sharp copy for when someone opens the picture full size; only sent then, so chat lists stay small.
        const full = body?.full;
        if (typeof full === 'string' && full.length <= mostFullPhoto && /^\/9j\/[A-Za-z0-9+/]+={0,2}$/.test(full)) saved.fullPhotos[id] = full;
        else delete saved.fullPhotos[id];
      } else return { problem: 'request' };
      changed();
      return { ok: true };
    },
    photoOf,
    /** The sharp copy of the friend's picture in a one-to-one chat you're in, for opening it full size. */
    fullPhoto(id, body) {
      const group = typeof body?.id === 'string' ? saved.groups[body.id] : undefined;
      if (!group?.members?.[id] || !group.isDirect) return { problem: 'missing' };
      const other = Object.keys(group.members).find((who) => who !== id);
      const picture = other ? saved.fullPhotos[other] ?? saved.photos[other] : undefined;
      return picture ? { picture } : { problem: 'missing' };
    },
    forget(id) {
      delete saved.photos[id];
      delete saved.fullPhotos[id];
      delete saved.made[id];
      for (const group of Object.values(saved.groups)) {
        for (const member of Object.values(group.members)) if (member.blocks?.includes(id)) member.blocks = member.blocks.filter((one) => one !== id);
        if (!group.members[id]) continue;
        if (group.isDirect) { delete saved.invites[group.invite]; delete saved.groups[group.id]; continue; }
        for (const message of group.messages) if (message.from === id && group.files) delete group.files[message.id];
        group.messages = group.messages.filter((one) => one.from !== id);
        group.trips = (group.trips ?? []).filter((one) => one.by !== id);
        this.leave(id, { id: group.id });
      }
      saved.deletedAccounts = (saved.deletedAccounts ?? 0) + 1;
      changed();
      save();
    },
    ownerReport() {
      const all = Object.values(saved.groups);
      const real = all.filter((one) => !one.isDirect);
      return { groups: real.length, public: real.filter((one) => one.isPublic).length, members: real.reduce((sum, one) => sum + count(one), 0), directChats: all.length - real.length,
        messages: all.reduce((sum, one) => sum + one.messages.length, 0), deletedAccounts: saved.deletedAccounts ?? 0, kinds: Object.fromEntries(groupKinds.map((kind) => [kind, real.filter((one) => one.kind === kind).length]).filter(([, n]) => n)) };
    },
    save,
  };
}
