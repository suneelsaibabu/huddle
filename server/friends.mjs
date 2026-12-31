// Friends: everyone picks a Huddle username, such as @sam_k. You add someone by their username or their invite link;
// they Accept or Decline. Only friends can start a chat or a call with you (people in a group you share can write to
// you from that group). Phones only ever see usernames and names, never anyone's pass or id.
import { createHmac, randomBytes } from 'node:crypto';
import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';

export const usernameRule = /^[a-z0-9_.]{3,20}$/;
const mostFriends = 1000;
const mostRequestsADay = 40;
const clean = (value, length) => (typeof value === 'string' ? value.replace(/[\u0000-\u001f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, length) : '');
const tidyName = (value) => clean(value, 20).toLowerCase().replace(/^@/, '');
// Names nobody can take, so no one can pass as Huddle or as staff.
const kept = /^(huddle|admin|support|help|staff|official|team|moderator|security)/;

/** "+1 555 010 0199" → "+15550100199". */
export const phoneOf = (text) => { const digits = typeof text === 'string' ? text.replace(/[^\d+]/g, '') : ''; return /^\+\d{8,15}$/.test(digits) ? digits : undefined; };

/**
 * `allowsTestPhones` lets numbers checked with a test code (no Twilio keys) be found by contacts: only while testing
 * on the Mac. Contacts come as SHA-256 of each number; the server keys them again with its own secret, compares them
 * with checked numbers, and keeps none of them.
 */
/** `told(kind, to, from)` hears of a new friend request ('request') or one accepted ('accepted'), for notifications. */
export function makeFriends({ file, now = Date.now, allowsTestPhones = false, told = () => {} } = {}) {
  const saved = file && existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : { people: {}, names: {} };
  saved.secret ??= randomBytes(24).toString('hex');
  saved.phones ??= {};
  const keyOf = (numberHash) => createHmac('sha256', saved.secret).update(numberHash).digest('hex');
  let timer;
  const changed = () => {
    if (!file || timer) return;
    timer = setTimeout(() => { timer = undefined; writeFileSync(`${file}.tmp`, JSON.stringify(saved)); renameSync(`${file}.tmp`, file); }, 300);
    timer.unref?.();
  };
  /** Everyone gets a hidden handle at once, which phones use to name people in requests: nobody picks or sees one. */
  const person = (id) => {
    const me = (saved.people[id] ??= { friends: [], incoming: [], outgoing: [], blocks: [], link: randomBytes(5).toString('hex') });
    if (!me.username) { me.username = `u${randomBytes(6).toString('hex')}`; me.isAutoName = true; saved.names[me.username] = id; changed(); }
    return me;
  };
  const idOf = (username) => saved.names[tidyName(username)];
  const card = (id) => { const one = saved.people[id]; return { username: one?.username, name: one?.name || one?.username }; };
  const drop = (list, id) => list.filter((one) => one !== id);

  return {
    idOf,
    areFriends: (id, other) => !!saved.people[id]?.friends.includes(other),
    usernameOf: (id) => saved.people[id]?.username ?? '',
    nameOf: (id) => saved.people[id]?.name || saved.people[id]?.username || 'Friend',
    /** Your username, name, invite link code, friends and requests. */
    list(id) {
      const me = person(id);
      return {
        ...(me.username && { username: me.username }), name: me.name ?? '', link: me.link,
        hasPhone: !!me.phone && (!me.phone.isTest || allowsTestPhones), isFindable: !me.isHidden,
        friends: me.friends.map(card).sort((a, b) => a.name.localeCompare(b.name)),
        incoming: me.incoming.map(card), outgoing: me.outgoing.map(card),
      };
    },
    /** Picks or changes your username, and the name friends see. */
    setName(id, body) {
      const me = person(id);
      const username = body?.username === undefined ? me.username : tidyName(body.username);
      if (!username || !usernameRule.test(username) || kept.test(username)) return { problem: 'request' };
      if (idOf(username) && idOf(username) !== id) return { problem: 'name-taken' };
      if (me.username && me.username !== username) delete saved.names[me.username];
      if (me.username !== username) delete me.isAutoName;
      me.username = username;
      saved.names[username] = id;
      if (body?.name !== undefined) me.name = clean(body.name, 40);
      changed();
      return this.list(id);
    },
    /** People whose username starts with the words, or whose invite link matches. Blocked people never show. */
    find(id, body) {
      const asked = tidyName(body?.query);
      if (asked.length < 2) return { people: [] };
      const byLink = Object.entries(saved.people).find(([, one]) => one.link === asked);
      // Hidden handles are never searchable: people are found by contacts or an invite code.
      const ids = byLink ? [byLink[0]] : Object.entries(saved.names).filter(([name, who]) => name.startsWith(asked) && !saved.people[who]?.isAutoName).slice(0, 20).map(([, who]) => who);
      return { people: ids.filter((who) => who !== id && saved.people[who]?.username && !saved.people[who].blocks.includes(id) && !person(id).blocks.includes(who)).map(card) };
    },
    /** Sends a friend request, or becomes friends at once when they already asked you. */
    add(id, body) {
      const me = person(id);
      const who = idOf(body?.username) ?? Object.entries(saved.people).find(([, one]) => one.link === clean(body?.link, 20))?.[0];
      if (!who || who === id) return { problem: 'gone' };
      const them = person(who);
      if (them.blocks.includes(id) || me.blocks.includes(who)) return { problem: 'gone' };
      if (me.friends.includes(who)) return this.list(id);
      if (me.friends.length >= mostFriends || them.friends.length >= mostFriends) return { problem: 'full' };
      if (me.incoming.includes(who)) return this.answer(id, { username: them.username, accept: true });
      const today = new Date(now()).toISOString().slice(0, 10);
      me.asked = me.asked?.day === today ? me.asked : { day: today, count: 0 };
      if (me.asked.count >= mostRequestsADay) return { problem: 'too-many' };
      me.asked.count += 1;
      if (!me.outgoing.includes(who)) { me.outgoing.push(who); them.incoming.push(id); told('request', who, id); }
      changed();
      return this.list(id);
    },
    /** Accepts or declines a request. Declining says nothing to the other person. */
    answer(id, body) {
      const me = person(id);
      const who = idOf(body?.username);
      if (!who || !me.incoming.includes(who)) return { problem: 'gone' };
      const them = person(who);
      me.incoming = drop(me.incoming, who);
      them.outgoing = drop(them.outgoing, id);
      if (body.accept) { me.friends.push(who); them.friends.push(id); told('accepted', who, id); }
      changed();
      return this.list(id);
    },
    /** Unfriends, or takes back a request you sent. */
    remove(id, body) {
      const me = person(id);
      const who = idOf(body?.username);
      if (!who) return { problem: 'gone' };
      const them = person(who);
      me.friends = drop(me.friends, who); them.friends = drop(them.friends, id);
      me.outgoing = drop(me.outgoing, who); them.incoming = drop(them.incoming, id);
      changed();
      return this.list(id);
    },
    /** Blocks someone: no longer friends, no requests, and they can't find you. */
    block(id, body) {
      const me = person(id);
      const who = idOf(body?.username);
      if (!who || who === id) return { problem: 'gone' };
      this.remove(id, body);
      me.incoming = drop(me.incoming, who); person(who).outgoing = drop(person(who).outgoing, id);
      if (!me.blocks.includes(who)) me.blocks.push(who);
      changed();
      return this.list(id);
    },
    /** After the code is right: this person's number is theirs. A number moves to whoever checked it last. */
    /** Whether this person checked this number with a code. */
    hasPhone(id, numberHash) { return !!saved.people[id]?.phone && saved.people[id].phone.key === keyOf(numberHash); },
    setPhone(id, numberHash, isTest) {
      const key = keyOf(numberHash);
      const before = saved.phones[key];
      if (before && before !== id && saved.people[before]) delete saved.people[before].phone;
      const me = person(id);
      if (me.phone && me.phone.key !== key) delete saved.phones[me.phone.key];
      me.phone = { key, ...(isTest && { isTest: true }) };
      saved.phones[key] = id;
      changed();
      return this.list(id);
    },
    /** Whether contacts who have your number can find you. On unless you turn it off. */
    setFindable(id, body) { person(id).isHidden = body?.findable === false; changed(); return this.list(id); },
    /** Which of your contacts are on Huddle: their number hash, username and name. Nothing is kept. */
    contacts(id, body) {
      const hashes = Array.isArray(body?.hashes) ? body.hashes.filter((one) => typeof one === 'string' && /^[a-f0-9]{64}$/.test(one)).slice(0, 3000) : [];
      const me = person(id);
      const found = [];
      for (const numberHash of new Set(hashes)) {
        const who = saved.phones[keyOf(numberHash)];
        const them = who && saved.people[who];
        if (!them || who === id || !them.username || them.isHidden || (them.phone?.isTest && !allowsTestPhones)) continue;
        if (them.blocks.includes(id) || me.blocks.includes(who)) continue;
        found.push({ hash: numberHash, ...card(who) });
      }
      return { people: found };
    },
    /** Deletes the account: profile, name, hidden handle and checked number, and takes them out of everyone's lists. */
    forget(id) {
      const me = saved.people[id];
      if (!me) return;
      if (me.username) delete saved.names[me.username];
      if (me.phone && saved.phones[me.phone.key] === id) delete saved.phones[me.phone.key];
      for (const one of Object.values(saved.people)) {
        one.friends = drop(one.friends, id); one.incoming = drop(one.incoming, id); one.outgoing = drop(one.outgoing, id); one.blocks = drop(one.blocks, id);
      }
      delete saved.people[id];
      changed();
    },
    ownerReport() {
      const all = Object.values(saved.people);
      return { people: all.filter((one) => one.username).length, friendships: all.reduce((sum, one) => sum + one.friends.length, 0) / 2 };
    },
  };
}
