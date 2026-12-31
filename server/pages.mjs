// Business pages that people can find: what a business published about itself, its followers, and its chats with
// customers. Each phone with a business publishes one page. Before a page shows, AI checks it is honest, and the
// business's own website is read to see if it names the business. Kept in a file across restarts.
//
// Privacy:
// - A page holds only what the business chose to show: no plan, payments or anything from its chats elsewhere.
// - Followers are kept as codes made from a secret, so no one, the business included, sees who follows. The business
//   sees only how many, and "under 10" for few.
// - A customer's chat with a business is between those two only. The business sees the name the customer gave and
//   their words. Chats with no new message for 90 days are deleted.
// - A business's team: staff join with a one-time code, and only once its owner allows them. Each is kept by a code
//   made from a secret, with the name they chose to show and their role. Customers see only that name.
//
// Team and chats: each new customer chat goes to the available person with the fewest open chats (the owner counts as
// one), and waits in line when everyone is full or away. A chat left unanswered for 10 minutes moves to someone free.
import { createHash, randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { kmBetween } from './ads.mjs';
import { seatsOf, tidyPlan, totalOf } from '../src/core/seatPlans.ts';

export const pageKinds = ['Airline', 'Bus company', 'Cinema', 'Hotel', 'Restaurant', 'Store', 'Clinic', 'Salon', 'Event venue', 'Other'];
export const linkKinds = ['menu', 'shop', 'showtimes', 'flights', 'rooms', 'tickets', 'booking', 'website'];
const fewest = 10;
const day = 86_400_000;
const keepChatDays = 90;
const mostMessages = 300;
const mostText = 1000;
const roles = ['owner', 'manager', 'agent'];
const statuses = ['available', 'busy', 'away'];
/** How long an invite code works: a day, a month or six months. Many people can use one; each still needs the owner's yes. */
const inviteDays = [1, 30, 180];
const mostTries = 5;
const stuckMs = 10 * 60_000;
/** Seats asked for stay held this long for the business to confirm, then go back on sale. */
const seatHoldMs = 30 * 60_000;
const mostSeatsAtOnce = 10;
/** What each kind of business has seats for. */
const seatKindFor = { Cinema: 'cinema', 'Bus company': 'bus', 'Event venue': 'hall' };
const clean = (value, length) => (typeof value === 'string' ? value.replace(/[\u0000-\u0009\u000b-\u001f<>]/g, ' ').replace(/[ \t]+/g, ' ').trim().slice(0, length) : '');
const isNumber = (value, most) => typeof value === 'number' && Number.isFinite(value) && Math.abs(value) <= most;
const link = (value) => (typeof value === 'string' && /^https:\/\/[a-z0-9-]+(\.[a-z0-9-]+)+(:\d+)?(\/[^\s<>]*)?$/i.test(value) ? value.slice(0, 300) : undefined);
const under = (count) => (count > 0 && count < fewest ? 'under 10' : count);
const words = (text) => text.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').split(/[^\p{L}\p{N}]+/u).filter(Boolean);

/** What a business publishes, made safe. Anything else in the request is dropped. */
export function pageOf(body) {
  const name = clean(body?.name, 60);
  const kind = pageKinds.includes(body?.kind) ? body.kind : undefined;
  if (!name || !kind) return undefined;
  const links = Object.fromEntries(linkKinds.map((one) => [one, link(body.links?.[one])]).filter(([, value]) => value));
  const locations = (Array.isArray(body.locations) ? body.locations : []).slice(0, 50).map((place) => ({
    id: clean(place?.id, 40) || randomBytes(4).toString('hex'), name: clean(place?.name, 60), address: clean(place?.address, 120), hours: clean(place?.hours, 60),
    ...(isNumber(place?.at?.lat, 90) && isNumber(place?.at?.lon, 180) && { at: { lat: Math.round(place.at.lat * 1000) / 1000, lon: Math.round(place.at.lon * 1000) / 1000 } }),
  })).filter((place) => place.name || place.address);
  // A logo is a small JPEG, as base64, at most about 60 KB.
  const logo = typeof body.logo === 'string' && body.logo.length <= 80_000 && /^\/9j\/[A-Za-z0-9+/]+={0,2}$/.test(body.logo) ? body.logo : undefined;
  const offer = Number.isInteger(body.offer?.percent) && body.offer.percent >= 1 && body.offer.percent <= 50 ? { percent: body.offer.percent, note: clean(body.offer.note, 60) } : undefined;
  // The booking form is kept as the business made it, within a size limit; phones check it again before showing it.
  const form = body.bookingForm && typeof body.bookingForm === 'object' && JSON.stringify(body.bookingForm).length <= 12_000 ? body.bookingForm : undefined;
  // Seat maps of the business's own kind only, and what customers book on them: movies and their times, bus trips, events.
  const seatKind = seatKindFor[kind];
  const seatPlans = seatKind ? (Array.isArray(body.seatPlans) ? body.seatPlans : []).slice(0, 20).map(tidyPlan).filter((plan) => plan && plan.kind === seatKind && seatsOf(plan).length) : [];
  const showings = (Array.isArray(body.showings) ? body.showings : []).slice(0, 60).map((show) => ({
    id: clean(show?.id, 40), title: clean(show?.title, 60), plan: clean(show?.plan, 40), from: clean(show?.from, 60), to: clean(show?.to, 60),
    times: (Array.isArray(show?.times) ? show.times : []).slice(0, 80).map((time) => ({ id: clean(time?.id, 40), at: Number(time?.at) })).filter((time) => time.id && Number.isFinite(time.at)),
  })).filter((show) => seatKind && show.id && show.title && show.times.length).map((show) => (seatPlans.some((plan) => plan.id === show.plan) ? show : { ...show, plan: '' }));
  return {
    name, kind, about: clean(body.about, 300), history: clean(body.history, 600), links, locations,
    ...(logo && { logo }), ...(offer && { offer }), ...(form && { bookingForm: form }), ...(body.isBrand === true && { isBrand: true }),
    ...(seatPlans.length && { seatPlans }), ...(showings.length && { showings }),
  };
}

/** Free posts to followers: a few a week at most, so following a business never feels like spam. */
const postsADay = 1;
const postsAWeek = 3;
const postDays = 30;

export function makePages({ file, now = Date.now, check, fetchPage, checkPost } = {}) {
  let saved = { secret: randomBytes(24).toString('hex'), pages: {}, chats: {}, tries: {}, seats: {} };
  if (file && existsSync(file)) { try { saved = { ...saved, ...JSON.parse(readFileSync(file, 'utf8')) }; } catch { /* starts again */ } }
  let timer;
  const save = () => {
    if (!file || timer) return;
    timer = setTimeout(() => {
      timer = undefined;
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(`${file}.new`, JSON.stringify(saved), { mode: 0o600 });
      renameSync(`${file}.new`, file);
    }, 1500);
    timer.unref?.();
  };
  const codeOf = (...parts) => createHash('sha256').update([saved.secret, ...parts].join('|')).digest('hex').slice(0, 16);
  // One phone may run a few businesses: each has its own key, sent by the phone.
  const ownedBy = (id, body) => { const key = clean(body?.key, 60); return Object.values(saved.pages).find((page) => page.owner === id && (page.key ?? '') === key); };
  const isShown = (page) => page.status === 'live' && !page.isClosed;

  /** Whether the business's own website names it. */
  const verify = async (name, website) => {
    if (!website || !fetchPage) return false;
    try {
      const html = (await fetchPage(website)).toLowerCase().replace(/&amp;/g, '&');
      const wanted = name.toLowerCase().replace(/[^\p{L}\p{N}&]+/gu, ' ').trim();
      return wanted.length > 1 && html.replace(/[^\p{L}\p{N}&]+/gu, ' ').includes(wanted);
    } catch {
      return false;
    }
  };

  /** What anyone sees: never the owner or the followers. */
  const upcoming = (showings) => showings?.map((show) => ({ ...show, times: show.times.filter((time) => time.at > now() - 15 * 60_000) })).filter((show) => show.times.length);
  const publicOf = (page, id) => ({
    id: page.id, ...page.page, ...(page.page.showings && { showings: upcoming(page.page.showings) }), checked: page.checked, followers: page.followers.length >= 20 ? Math.floor(page.followers.length / 10) * 10 : undefined,
    isFollowing: page.followers.includes(codeOf('follow', page.id, id)), ...(page.owner === id && { isMine: true }),
  });
  const ownerOf = (page) => ({
    ...publicOf(page, page.owner), status: page.status, ...(page.reason && { reason: page.reason }), isClosed: !!page.isClosed, followers: under(page.followers.length),
  });

  const chatKey = (pageID, customer) => codeOf('chat', pageID, customer);
  const tidyChats = () => {
    for (const [key, chat] of Object.entries(saved.chats)) if (now() - chat.at > keepChatDays * day || !saved.pages[chat.page]) delete saved.chats[key];
  };

  /** Who has which seat for one time of a showing: held while the business confirms, or booked. */
  const seatBookOf = (pageID, timeID) => {
    const key = `${pageID}|${timeID}`;
    const book = (saved.seats[key] ??= {});
    for (const [seat, one] of Object.entries(book)) if (one.status === 'held' && one.until <= now()) delete book[seat];
    return book;
  };
  const showingOf = (page, timeID) => {
    for (const show of page.page.showings ?? []) {
      const time = show.times.find((one) => one.id === timeID);
      if (time) return { show, time, plan: page.page.seatPlans?.find((plan) => plan.id === show.plan) };
    }
    return undefined;
  };
  /** A chat's seats, for both sides of the chat to see. */
  const seatsOfChat = (key) => Object.entries(saved.seats).flatMap(([at, book]) => Object.entries(book)
    .filter(([, one]) => one.chat === key && (one.status === 'booked' || one.until > now()))
    .map(([seat, one]) => ({ time: at.split('|')[1], ...(one.tickets ? { tickets: one.tickets } : { seat }), status: one.status })));

  /** A follower's chat with the business, with the business's posts in it, in time order. */
  const withPosts = (page, id, messages) => {
    if (!page.posts?.length || !page.followers.includes(codeOf('follow', page.id, id))) return messages;
    const posts = page.posts.filter((one) => one.at <= now()).map((one) => ({ id: `post-${one.id}`, from: 'business', text: one.text, at: one.at, kind: 'post' }));
    return [...messages, ...posts].sort((a, b) => a.at - b.at);
  };
  /** The page's team, the owner first; made for pages published before teams. */
  const teamOf = (page) => {
    page.team ??= [];
    const owner = codeOf('member', page.id, page.owner);
    if (!page.team.some((one) => one.code === owner)) page.team.unshift({ code: owner, name: 'Owner', role: 'owner', status: 'available', most: 5, at: now() });
    return page.team;
  };
  const memberCode = (page, id) => codeOf('member', page.id, id);
  /** Who is asking for a business's chats: its owner, by their key, or someone on its team, by its page. */
  const actorOf = (id, body) => {
    const owned = body?.page === undefined ? ownedBy(id, body) : undefined;
    const page = owned ?? saved.pages[clean(body?.page, 40)];
    if (!page) return undefined;
    const member = teamOf(page).find((one) => one.code === memberCode(page, id) && (one.role === 'owner' ? page.owner === id : !one.isWaiting));
    return member ? { page, member } : undefined;
  };
  const openChatsOf = (page) => Object.entries(saved.chats).filter(([, chat]) => chat.page === page.id && !chat.isClosed);
  const loadOf = (page, code) => openChatsOf(page).filter(([, chat]) => chat.agent === code).length;
  /** Hands waiting chats to whoever is free, oldest first, and moves chats left unanswered too long. */
  const share = (page) => {
    const team = teamOf(page).filter((one) => !one.isWaiting);
    const chats = openChatsOf(page);
    for (const [, chat] of chats) {
      const agent = team.find((one) => one.code === chat.agent);
      const isStuck = agent && chat.waitingSince && now() - chat.waitingSince > stuckMs;
      if (chat.agent && (!agent || agent.status === 'away' || isStuck)) {
        const free = team.some((one) => one.code !== chat.agent && one.status === 'available' && loadOf(page, one.code) < one.most);
        if (!agent || agent.status === 'away' || free) { chat.movedFrom = chat.agent; chat.agent = undefined; }
      }
    }
    for (const [, chat] of chats.filter(([, one]) => !one.agent).sort(([, a], [, b]) => (a.waitingSince ?? a.at) - (b.waitingSince ?? b.at))) {
      const free = team.filter((one) => one.status === 'available' && loadOf(page, one.code) < one.most)
        .sort((a, b) => loadOf(page, a.code) - loadOf(page, b.code) || (a.lastGiven ?? 0) - (b.lastGiven ?? 0));
      // Someone other than the one who left it, when there is.
      const next = free.find((one) => one.code !== chat.movedFrom) ?? free[0];
      if (!next) break;
      chat.agent = next.code;
      next.lastGiven = now();
    }
  };
  const nameOf = (page, code) => teamOf(page).find((one) => one.code === code)?.name;
  const lineOf = (page, chat) => (chat.agent || chat.isClosed ? undefined
    : 1 + openChatsOf(page).filter(([, one]) => !one.agent && (one.waitingSince ?? one.at) < (chat.waitingSince ?? chat.at)).length);
  const canSee = (member, chat) => member.role !== 'agent' || chat.agent === member.code;
  /** Today's work for one person: kept on the server for their own business only, reset each day. */
  const todayOf = (one) => {
    const today = new Date(now()).toISOString().slice(0, 10);
    if (one.today?.day !== today) {
      // Past days are kept as counts for 30 days, for the owner's "How your business is doing".
      if (one.today?.day) one.history = [...(one.history ?? []), { day: one.today.day, chats: one.today.chats.length, replies: one.today.replies, waitTotal: one.today.waitTotal, waitCount: one.today.waitCount }].slice(-31);
      one.today = { day: today, chats: [], replies: 0, waitTotal: 0, waitCount: 0 };
    }
    return one.today;
  };
  /** The page's counts for today: views (each person once a day), follows, chats, bookings, seats and tickets. */
  const statsDay = (page) => {
    const today = new Date(now()).toISOString().slice(0, 10);
    page.days ??= {};
    if (!page.days[today]) {
      for (const [date, one] of Object.entries(page.days)) {
        if (date < new Date(now() - 90 * day).toISOString().slice(0, 10)) delete page.days[date];
        else if (Array.isArray(one.views)) one.views = one.views.length;
      }
      page.days[today] = { views: [], follows: 0, unfollows: 0, chats: 0, bookings: 0, confirmed: 0, seats: 0, tickets: 0 };
    }
    return page.days[today];
  };
  const bump = (page, kind, count = 1) => { statsDay(page)[kind] += count; };
  const teamView = (page, member) => teamOf(page).filter((one) => member.role !== 'agent' || one.code === member.code).map((one) => {
    const today = todayOf(one);
    return {
      code: one.code, name: one.name, role: one.role, status: one.status, most: one.most, open: loadOf(page, one.code), ...(one.isWaiting && { isWaiting: true }), ...(one.code === member.code && { isMe: true }),
      // How many customers they answered today, their replies, and how long customers waited for their first answer.
      today: { chats: today.chats.length, replies: today.replies, ...(today.waitCount && { waitMs: Math.round(today.waitTotal / today.waitCount) }) },
    };
  });

  return {
    /** Publishes or updates the phone's own page. It shows once AI finds nothing wrong with it. */
    async publish(id, body) {
      const page = pageOf(body);
      if (!page) return { problem: 'request' };
      const mine = ownedBy(id, body);
      const asked = { name: page.name, kind: page.kind, about: page.about, history: page.history, offer: page.offer?.note, locations: page.locations.map((place) => place.name) };
      const changed = !mine || JSON.stringify(asked) !== JSON.stringify(mine.asked);
      const checked = changed && check ? await check(asked) : { ok: mine ? mine.status !== 'rejected' : true, reason: mine?.reason };
      // AI couldn't look: nothing is published until it can.
      if (checked.unavailable) return { problem: 'checking' };
      // Something looks odd, but is allowed: the business is asked first, and publishes if it says it's right.
      if (!checked.ok && !checked.forbidden && body.confirmed !== true) return { ask: clean(checked.reason, 200) || 'Something on this page looks unusual. Is it right?' };
      if (body.isCorrect !== true) return { problem: 'request' };
      // Many small businesses have no website: their page shows as new on Huddle instead of checked.
      const website = page.links.website ?? page.links.menu ?? page.links.shop;
      const isReal = changed ? await verify(page.name, website) : mine?.checked === 'website';
      const next = {
        id: mine?.id ?? `page-${randomBytes(6).toString('hex')}`, owner: id, key: clean(body.key, 60), page, asked, followers: mine?.followers ?? [], isClosed: mine?.isClosed ?? false,
        // Only what isn't allowed at all keeps a page from showing.
        status: checked.forbidden ? 'rejected' : 'live', ...(checked.forbidden && { reason: clean(checked.reason, 200) || 'This page can’t show on Huddle.' }),
        checked: isReal ? 'website' : undefined, createdAt: mine?.createdAt ?? now(), updatedAt: now(),
      };
      saved.pages[next.id] = next;
      save();
      return { page: ownerOf(next) };
    },
    mine(id, body) { const page = ownedBy(id, body); return { page: page ? ownerOf(page) : undefined }; },
    /** Closing for now hides the page; reopening shows it again. */
    setClosed(id, body) {
      const page = ownedBy(id, body);
      if (!page) return { problem: 'request' };
      page.isClosed = body?.isClosed === true;
      save();
      return { page: ownerOf(page) };
    },
    /** Ending the plan takes the page down, with its chats. */
    remove(id, body) {
      const page = ownedBy(id, body);
      if (page) delete saved.pages[page.id];
      tidyChats();
      save();
      return { ok: true };
    },
    /** Pages whose name, kind or words match, nearest first when the phone sent roughly where it is. */
    search(id, body) {
      const asked = words(clean(body?.query, 80));
      const here = isNumber(body?.lat, 90) && isNumber(body?.lon, 180) ? { lat: body.lat, lon: body.lon } : undefined;
      const found = Object.values(saved.pages).filter(isShown).map((page) => {
        const text = words([page.page.name, page.page.kind, page.page.about, ...page.page.locations.map((place) => `${place.name} ${place.address}`)].join(' '));
        const score = asked.length ? asked.filter((word) => text.some((one) => one.startsWith(word))).length / asked.length : 1;
        const km = here ? Math.min(...page.page.locations.filter((place) => place.at).map((place) => kmBetween(here, place.at)), Infinity) : Infinity;
        // Nothing typed: those near you, and those with no place on a map yet, such as a new or online business.
        const isPlaced = page.page.locations.some((place) => place.at);
        return { page, score, km, isPlaced };
      }).filter(({ score, km, isPlaced }) => score >= 1 && (asked.length || km <= 50 || !isPlaced))
        .sort((a, b) => a.km - b.km || b.page.updatedAt - a.page.updatedAt).slice(0, 30);
      return { pages: found.map(({ page, km }) => ({ ...publicOf(page, id), ...(Number.isFinite(km) && { km: Math.round(km * 10) / 10 }) })) };
    },
    get(id, body) {
      const page = saved.pages[clean(body?.id, 40)];
      if (!page || (!isShown(page) && page.owner !== id)) return { problem: 'gone' };
      if (page.owner !== id && isShown(page)) { const views = statsDay(page).views; const code = codeOf('view', page.id, id).slice(0, 10); if (Array.isArray(views) && !views.includes(code) && views.length < 100_000) { views.push(code); save(); } }
      return { page: page.owner === id ? ownerOf(page) : publicOf(page, id) };
    },
    follow(id, body) {
      const page = saved.pages[clean(body?.id, 40)];
      if (!page || page.owner === id) return { problem: 'request' };
      const code = codeOf('follow', page.id, id);
      const wasFollowing = page.followers.includes(code);
      page.followers = page.followers.filter((one) => one !== code);
      if (body.on !== false) page.followers.push(code);
      if (body.on !== false && !wasFollowing) bump(page, 'follows');
      if (body.on === false && wasFollowing) bump(page, 'unfollows');
      save();
      return { page: publicOf(page, id) };
    },

    /**
     * How the business is doing, for its owner and managers: the last 7 or 30 days of page views, follows, chats,
     * bookings, seats and tickets, each teammate's replies and wait times, and posts. Views and follows under 10 show as
     * "under 10". No customer names.
     */
    stats(id, body) {
      const actor = actorOf(id, body);
      if (!actor || actor.member.role === 'agent') return { problem: 'request' };
      const { page } = actor;
      statsDay(page);
      const days = body?.days === 7 ? 7 : 30;
      const dates = Array.from({ length: days }, (_, i) => new Date(now() - (days - 1 - i) * day).toISOString().slice(0, 10));
      const zero = { views: 0, follows: 0, unfollows: 0, chats: 0, bookings: 0, confirmed: 0, seats: 0, tickets: 0 };
      const daily = dates.map((date) => { const one = { ...zero, ...page.days?.[date] }; return { date, ...one, views: Array.isArray(one.views) ? one.views.length : one.views }; });
      const total = Object.fromEntries(Object.keys(zero).map((key) => [key, daily.reduce((sum, one) => sum + one[key], 0)]));
      const team = teamOf(page).map((one) => {
        const today = todayOf(one);
        const kept = [...(one.history ?? []).filter((past) => past.day >= dates[0]), { day: today.day, chats: today.chats.length, replies: today.replies, waitTotal: today.waitTotal, waitCount: today.waitCount }];
        const waits = kept.reduce((sum, past) => sum + past.waitCount, 0);
        return { name: one.name, role: one.role, chats: kept.reduce((sum, past) => sum + past.chats, 0), replies: kept.reduce((sum, past) => sum + past.replies, 0),
          ...(waits && { waitMs: Math.round(kept.reduce((sum, past) => sum + past.waitTotal, 0) / waits) }) };
      });
      const busiest = [...daily].sort((a, b) => b.chats + b.bookings - (a.chats + a.bookings))[0];
      const posts = (page.posts ?? []).filter((one) => one.at >= now() - days * day && one.at <= now()).map((one) => ({ text: one.text.slice(0, 80), at: one.at, seen: one.seen.length >= 20 ? Math.floor(one.seen.length / 10) * 10 : 'under 20' }));
      return {
        days, followers: under(page.followers.length),
        total: { ...total, views: under(total.views), follows: under(total.follows), unfollows: under(total.unfollows) },
        daily: daily.map((one) => ({ date: one.date, views: under(one.views), chats: one.chats, bookings: one.bookings })),
        team, posts, ...(busiest && busiest.chats + busiest.bookings > 0 && { busiest: busiest.date }),
      };
    },

    /** For Huddle's owner: business pages, followers, chats, bookings and posts, as totals. */
    /** Deletes the account's businesses (with their customer chats), their own chats with businesses, and their place on teams and followers. */
    forget(id) {
      for (const [key, page] of Object.entries(saved.pages)) {
        if (page.owner === id) { delete saved.pages[key]; continue; }
        const member = codeOf('member', page.id, id);
        if (page.team) page.team = page.team.filter((one) => one.code !== member);
        const follow = codeOf('follow', page.id, id);
        if (page.followers) page.followers = page.followers.filter((one) => one !== follow);
      }
      for (const [key, chat] of Object.entries(saved.chats)) if (chat.customer === id || !saved.pages[chat.page]) delete saved.chats[key];
      delete saved.tries[id];
      save();
    },
    ownerReport() {
      const all = Object.values(saved.pages);
      const kinds = {};
      for (const page of all.filter(isShown)) kinds[page.page.kind] = (kinds[page.page.kind] ?? 0) + 1;
      const chats = Object.values(saved.chats);
      const messages = chats.flatMap((chat) => chat.messages);
      return {
        pages: all.length, live: all.filter(isShown).length, checked: all.filter((page) => page.checked).length, kinds,
        followers: all.reduce((sum, page) => sum + page.followers.length, 0), team: all.reduce((sum, page) => sum + teamOf(page).length, 0),
        chats: chats.length, messages: messages.length, bookings: messages.filter((one) => one.kind === 'booking').length, confirmed: messages.filter((one) => one.kind === 'confirmed').length,
        posts: all.reduce((sum, page) => sum + (page.posts?.length ?? 0), 0),
      };
    },
    /**
     * The owner or a manager posts to followers: now, or at a day and time up to 4 weeks ahead. AI checks it first, as
     * with business cards. At most one a day and three a week, counted by when they go out.
     */
    async post(id, body) {
      const actor = actorOf(id, body);
      if (!actor || actor.member.role === 'agent') return { problem: 'request' };
      const { page } = actor;
      const text = clean(body?.text, 300);
      const picture = typeof body?.picture === 'string' && body.picture.length <= 200_000 && /^\/9j\/[A-Za-z0-9+/]+={0,2}$/.test(body.picture) ? body.picture : undefined;
      if (!text || (body?.picture !== undefined && !picture)) return { problem: 'request' };
      const asked = Number(body?.at);
      const at = Number.isFinite(asked) && asked > now() ? Math.min(asked, now() + 28 * day) : now();
      const posts = (page.posts ??= []);
      const dayKey = (time) => new Date(time).toISOString().slice(0, 10);
      if (posts.filter((one) => dayKey(one.at) === dayKey(at)).length >= postsADay) return { problem: 'post-day' };
      if (posts.filter((one) => Math.abs(one.at - at) < 7 * day).length >= postsAWeek) return { problem: 'post-week' };
      const checked = checkPost ? await checkPost({ name: page.page.name, title: text.slice(0, 40), text, label: '' }, picture) : { ok: true };
      if (checked.unavailable) return { problem: 'post-checking' };
      if (!checked.ok) return { problem: 'post-rejected', reason: clean(checked.reason, 200) };
      posts.push({ id: randomBytes(5).toString('hex'), text, ...(picture && { picture }), at, by: actor.member.name, seen: [] });
      page.posts = posts.filter((one) => one.at > now() - postDays * day);
      save();
      return this.posts(id, body);
    },
    /** For the owner and managers: posts sent and scheduled, with how many followers saw each (only from 20, in tens). */
    posts(id, body) {
      const actor = actorOf(id, body);
      if (!actor || actor.member.role === 'agent') return { problem: 'request' };
      return { posts: (actor.page.posts ?? []).map((one) => ({ id: one.id, text: one.text, ...(one.picture && { picture: one.picture }), at: one.at, by: one.by,
        ...(one.at > now() && { isScheduled: true }), seen: one.seen.length >= 20 ? Math.floor(one.seen.length / 10) * 10 : one.seen.length ? 'under 20' : 0 })).sort((a, b) => b.at - a.at) };
    },
    cancelPost(id, body) {
      const actor = actorOf(id, body);
      if (!actor || actor.member.role === 'agent') return { problem: 'request' };
      actor.page.posts = (actor.page.posts ?? []).filter((one) => one.id !== clean(body?.post, 20) || one.at <= now());
      save();
      return this.posts(id, body);
    },
    /** Posts from businesses this person follows, newest first, for their Updates. Seeing one counts it, by a code. */
    updates(id) {
      const found = [];
      for (const page of Object.values(saved.pages)) {
        if (!isShown(page) || !page.posts?.length || !page.followers.includes(codeOf('follow', page.id, id))) continue;
        const code = codeOf('seen', page.id, id);
        for (const one of page.posts) {
          if (one.at > now() || one.at < now() - postDays * day) continue;
          if (!one.seen.includes(code)) one.seen.push(code);
          found.push({ id: one.id, page: page.id, name: page.page.name, ...(page.page.logo && { logo: page.page.logo }), text: one.text, ...(one.picture && { picture: one.picture }), at: one.at });
        }
      }
      if (found.length) save();
      return { updates: found.sort((a, b) => b.at - a.at).slice(0, 60) };
    },

    /** A customer writes to a business. Their chat is kept for both until no one writes for 90 days. */
    send(id, body) {
      const page = saved.pages[clean(body?.id, 40)];
      const text = clean(body?.text, mostText);
      if (!page || !isShown(page) || !text) return { problem: 'request' };
      const key = chatKey(page.id, id);
      if (!saved.chats[key] && page.owner !== id) bump(page, 'chats');
      if (body.kind === 'booking' && page.owner !== id) bump(page, 'bookings');
      const chat = (saved.chats[key] ??= { page: page.id, customer: id, name: '', messages: [], at: now(), unread: 0 });
      // The owner can write to their own business to try it, as a customer would; it's marked as a test in their inbox.
      chat.name = page.owner === id ? 'You (test)' : clean(body.name, 40) || chat.name || 'Customer';
      chat.messages = [...chat.messages, { id: randomBytes(5).toString('hex'), from: 'customer', text, at: now(), ...(body.kind === 'booking' && { kind: 'booking' }) }].slice(-mostMessages);
      chat.at = now();
      chat.unread += 1;
      chat.customerSeen = now();
      chat.waitingSince ??= now();
      chat.isClosed = false;
      share(page);
      save();
      return this.chat(id, body);
    },
    /** The customer's own chat with a business. */
    chat(id, body) {
      const page = saved.pages[clean(body?.id, 40)];
      const chat = page && saved.chats[chatKey(page.id, id)];
      if (!chat) return { messages: [] };
      chat.customerSeen = now();
      share(page);
      const line = lineOf(page, chat);
      return { messages: withPosts(page, id, chat.messages), ...(line && { line }), ...(chat.agent && { agent: nameOf(page, chat.agent) }) };
    },
    /** A customer's chats with businesses, newest first, for their Chats list: new is what the business wrote since they last looked. */
    myChats(id) {
      tidyChats();
      const chats = Object.values(saved.chats).filter((chat) => chat.customer === id && saved.pages[chat.page] && isShown(saved.pages[chat.page]))
        .sort((a, b) => b.at - a.at).map((chat) => {
          const shown = saved.pages[chat.page];
          const page = shown.page;
          const last = chat.messages.at(-1);
          return {
            id: chat.page, name: page.name, ...(shown.checked && { checked: true }), kind: page.kind, ...(page.logo && { logo: page.logo }), last: last?.text.slice(0, 120) ?? '', lastFrom: last?.from ?? 'customer', at: chat.at,
            unread: chat.messages.filter((message) => message.from === 'business' && message.at > (chat.customerSeen ?? 0)).length,
          };
        });
      return { chats };
    },
    /**
     * The business's chats, newest first: the customer's name, the last message, how many are new, and who has it.
     * The owner and managers see every chat; an agent sees the chats given to them.
     */
    inbox(id, body) {
      const actor = actorOf(id, body);
      if (!actor) return { chats: [] };
      const { page, member } = actor;
      tidyChats();
      share(page);
      save();
      const chats = Object.entries(saved.chats).filter(([, chat]) => chat.page === page.id && canSee(member, chat)).sort(([, a], [, b]) => b.at - a.at)
        .map(([key, chat]) => ({
          id: key, name: chat.name, last: chat.messages.at(-1)?.text.slice(0, 120) ?? '', at: chat.at, unread: chat.agent === member.code || member.role !== 'agent' ? chat.unread : 0,
          ...(chat.agent && { agent: nameOf(page, chat.agent), isMine: chat.agent === member.code }), ...(chat.isClosed && { isClosed: true }),
          ...(!chat.agent && !chat.isClosed && { line: lineOf(page, chat), waitingMs: now() - (chat.waitingSince ?? chat.at) }),
        }));
      return { chats, team: teamView(page, member), business: page.page.name, role: member.role, ...(page.page.showings?.length && { hasSeats: true }) };
    },
    /** One chat, read by the business: opening it marks it read. */
    thread(id, body) {
      const actor = actorOf(id, body);
      const chat = saved.chats[clean(body?.chat, 40)];
      if (!actor || !chat || chat.page !== actor.page.id || !canSee(actor.member, chat)) return { problem: 'request' };
      if (chat.agent === actor.member.code || actor.member.role === 'owner') chat.unread = 0;
      save();
      const seats = seatsOfChat(clean(body?.chat, 40));
      return { name: chat.name, messages: chat.messages, ...(chat.agent && { agent: nameOf(actor.page, chat.agent), isMine: chat.agent === actor.member.code }), ...(chat.isClosed && { isClosed: true }), ...(seats.length && { seats }) };
    },
    /** Who to tell of a customer's message: the owner, unless the owner wrote it. */
    alertOfSend(id, body) {
      const page = saved.pages[clean(body?.id, 40)];
      const chat = page && saved.chats[chatKey(page.id, id)];
      return page && chat && page.owner !== id ? { to: page.owner, business: page.name, customer: chat.name, page: page.id } : undefined;
    },
    /** Who to tell of a business's answer: the customer. */
    alertOfReply(body) {
      const chat = saved.chats[clean(body?.chat, 40)];
      const page = chat && saved.pages[chat.page];
      return page && chat.customer !== page.owner ? { to: chat.customer, business: page.name, page: page.id } : undefined;
    },
    /** Answering takes a waiting chat; the customer sees the name of whoever answered. */
    reply(id, body) {
      const actor = actorOf(id, body);
      const key = clean(body?.chat, 40);
      const chat = saved.chats[key];
      const text = clean(body?.text, mostText);
      if (!actor || !chat || chat.page !== actor.page.id || !canSee(actor.member, chat) || !text) return { problem: 'request' };
      const { member } = actor;
      if (!chat.agent) { chat.agent = member.code; member.lastGiven = now(); }
      const today = todayOf(member);
      if (!today.chats.includes(key)) today.chats.push(key);
      today.replies += 1;
      if (chat.waitingSince) { today.waitTotal += now() - chat.waitingSince; today.waitCount += 1; }
      chat.messages = [...chat.messages, { id: randomBytes(5).toString('hex'), from: 'business', text, at: now(), by: member.name, ...(body.kind === 'confirmed' && { kind: 'confirmed' }) }].slice(-mostMessages);
      if (body.kind === 'confirmed' && chat.customer !== actor.page.owner) bump(actor.page, 'confirmed');
      // Confirming books the seats this customer asked for.
      if (body.kind === 'confirmed') for (const book of Object.values(saved.seats)) for (const one of Object.values(book)) if (one.chat === key && one.status === 'held' && one.until > now()) { one.status = 'booked'; delete one.until; }
      chat.at = now();
      chat.unread = 0;
      chat.waitingSince = undefined;
      chat.isClosed = false;
      save();
      return this.thread(id, body);
    },
    /** Passes a chat to someone else on the team, or back to the team for whoever is free. */
    transfer(id, body) {
      const actor = actorOf(id, body);
      const chat = saved.chats[clean(body?.chat, 40)];
      if (!actor || !chat || chat.page !== actor.page.id || !canSee(actor.member, chat)) return { problem: 'request' };
      const to = teamOf(actor.page).find((one) => one.code === clean(body?.to, 20) && !one.isWaiting);
      if (body?.to !== 'team' && !to) return { problem: 'request' };
      chat.movedFrom = chat.agent;
      chat.agent = to?.code;
      chat.waitingSince ??= now();
      if (!to) share(actor.page);
      save();
      return this.inbox(id, body);
    },
    /** Closes a chat; it opens again when the customer writes. */
    close(id, body) {
      const actor = actorOf(id, body);
      const chat = saved.chats[clean(body?.chat, 40)];
      if (!actor || !chat || chat.page !== actor.page.id || !canSee(actor.member, chat)) return { problem: 'request' };
      chat.isClosed = true;
      chat.waitingSince = undefined;
      share(actor.page);
      save();
      return this.inbox(id, body);
    },

    /** Seats gone for one time of a showing, and this customer's own. */
    seats(id, body) {
      const page = saved.pages[clean(body?.id, 40)];
      const time = clean(body?.time, 40);
      if (!page || !showingOf(page, time)) return { problem: 'request' };
      const mine = chatKey(page.id, id);
      const book = seatBookOf(page.id, time);
      const seats = Object.keys(book).filter((seat) => !book[seat].tickets);
      return { taken: seats.filter((seat) => book[seat].chat !== mine).sort(), mine: seats.filter((seat) => book[seat].chat === mine).sort() };
    },
    /**
     * A customer asks for seats. They're held for the business to confirm in the chat, where the request goes to
     * whoever is free; confirming books them, and they go back on sale if no one does in 30 minutes.
     */
    bookSeats(id, body) {
      const page = saved.pages[clean(body?.id, 40)];
      const found = page && isShown(page) && showingOf(page, clean(body?.time, 40));
      if (!found || found.time.at < now() - 15 * 60_000) return { problem: 'request' };
      // No seat map: the customer asks for a number of tickets, held the same way until the business confirms.
      if (!found.plan) {
        const tickets = Number(body.tickets);
        if (!Number.isInteger(tickets) || tickets < 1 || tickets > mostSeatsAtOnce) return { problem: 'request' };
        const mine = chatKey(page.id, id);
        const book = seatBookOf(page.id, found.time.id);
        book[`tickets:${mine}`] = { chat: mine, status: 'held', until: now() + seatHoldMs, tickets };
        if (page.owner !== id) bump(page, 'tickets', tickets);
        const lines = [found.show.title, found.show.from && found.show.to ? `${found.show.from} → ${found.show.to}` : '', clean(body.when, 60), `${tickets} ${tickets === 1 ? 'ticket' : 'tickets'}`].filter(Boolean);
        return { ...this.send(id, { id: page.id, name: body.name, text: lines.join('\n'), kind: 'booking' }), tickets };
      }
      const wanted = [...new Set(Array.isArray(body?.seats) ? body.seats.map((seat) => clean(seat, 8)) : [])];
      if (!wanted.length || wanted.length > mostSeatsAtOnce) return { problem: 'request' };
      const all = new Set(seatsOf(found.plan).map((seat) => seat.id));
      if (wanted.some((seat) => !all.has(seat))) return { problem: 'request' };
      const mine = chatKey(page.id, id);
      const book = seatBookOf(page.id, found.time.id);
      const gone = wanted.filter((seat) => book[seat] && book[seat].chat !== mine);
      if (gone.length) return { problem: 'seats-gone', gone };
      // A new ask replaces what this customer was holding for the same time.
      for (const [seat, one] of Object.entries(book)) if (one.chat === mine && one.status === 'held') delete book[seat];
      for (const seat of wanted) if (!book[seat]) book[seat] = { chat: mine, status: 'held', until: now() + seatHoldMs };
      if (page.owner !== id) bump(page, 'seats', wanted.length);
      const total = totalOf(found.plan, wanted);
      const lines = [found.show.title, found.show.from && found.show.to ? `${found.show.from} → ${found.show.to}` : '', clean(body.when, 60), found.plan.name,
        `${wanted.length === 1 ? 'Seat' : 'Seats'}: ${wanted.join(', ')}`, total ? `Total: $${(total / 100).toFixed(2)}` : ''].filter(Boolean);
      const answer = this.send(id, { id: page.id, name: body.name, text: lines.join('\n'), kind: 'booking' });
      return { ...answer, held: wanted };
    },
    /** The business lets a customer's held seats go, such as when it can't take the booking. */
    releaseSeats(id, body) {
      const actor = actorOf(id, body);
      const key = clean(body?.chat, 40);
      if (!actor || saved.chats[key]?.page !== actor.page.id) return { problem: 'request' };
      for (const book of Object.values(saved.seats)) for (const [seat, one] of Object.entries(book)) if (one.chat === key && one.status === 'held') delete book[seat];
      save();
      return this.thread(id, body);
    },
    /** For the business: each upcoming time with its booked and held seats, who has them, and their chat. */
    seatBookings(id, body) {
      const actor = actorOf(id, body);
      if (!actor) return { problem: 'request' };
      const { page } = actor;
      return {
        times: (page.page.showings ?? []).flatMap((show) => show.times.filter((time) => time.at > now() - day).map((time) => {
          const book = seatBookOf(page.id, time.id);
          const plan = page.page.seatPlans?.find((one) => one.id === show.plan);
          return {
            show: show.title, from: show.from, to: show.to, time: time.id, at: time.at, plan: plan?.id, seatsInAll: plan ? seatsOf(plan).length : 0,
            seats: Object.entries(book).map(([seat, one]) => ({ ...(one.tickets ? { tickets: one.tickets, seat: '' } : { seat }), status: one.status, chat: one.chat, name: saved.chats[one.chat]?.name ?? 'Customer' })).sort((a, b) => a.seat.localeCompare(b.seat)),
          };
        })).sort((a, b) => a.at - b.at),
      };
    },

    /** The owner makes a code for staff to join, for a day, a month or six months, or stops one. */
    invite(id, body) {
      const page = ownedBy(id, body);
      if (!page) return { problem: 'request' };
      teamOf(page);
      const live = (page.invites ?? []).filter((one) => one.until > now());
      if (body?.stop) { page.invites = live.filter((one) => one.code !== clean(body.stop, 10)); save(); return { invites: page.invites }; }
      const days = inviteDays.includes(body?.days) ? body.days : 1;
      // Eight digits: a code that works for months must be hard to guess.
      const code = String(10_000_000 + (randomBytes(4).readUInt32BE() % 90_000_000));
      // One code at a time: a new one stops the old, so there's never doubt which to give out.
      page.invites = [{ code, until: now() + days * day, days }];
      save();
      return { code, until: now() + days * day, days, invites: page.invites };
    },
    invites(id, body) { const page = ownedBy(id, body); return { invites: (page?.invites ?? []).filter((one) => one.until > now()) }; },
    /** Someone asks to join with a code. They wait until the owner allows them. Few wrong tries are allowed. */
    join(id, body) {
      const today = new Date(now()).toISOString().slice(0, 10);
      const tries = saved.tries[id]?.day === today ? saved.tries[id] : (saved.tries[id] = { day: today, count: 0 });
      if (tries.count >= mostTries) return { problem: 'too-many' };
      const code = clean(body?.code, 10);
      const name = clean(body?.name, 30);
      const page = Object.values(saved.pages).find((one) => (one.invites ?? []).some((invite) => invite.code === code && invite.until > now()));
      if (!page || !name) { tries.count += 1; save(); return { problem: 'code' }; }
      // The owner is on the team already: their own code just opens their customer chats.
      if (page.owner === id) return { business: page.page.name, page: page.id, isOwner: true, isWaiting: false };
      const team = teamOf(page);
      const mine = memberCode(page, id);
      if (!team.some((one) => one.code === mine)) team.push({ code: mine, name, role: 'agent', status: 'away', most: 3, at: now(), isWaiting: true });
      save();
      return { business: page.page.name, page: page.id, isWaiting: !!team.find((one) => one.code === mine)?.isWaiting };
    },
    /** The businesses this person works for, or asked to. */
    work(id) {
      return {
        places: Object.values(saved.pages).flatMap((page) => {
          const member = (page.team ?? []).find((one) => one.code === memberCode(page, id) && one.role !== 'owner');
          return member ? [{ page: page.id, business: page.page.name, ...(page.page.logo && { logo: page.page.logo }), role: member.role, status: member.status, name: member.name, ...(member.isWaiting && { isWaiting: true }) }] : [];
        }),
      };
    },
    /** The owner allows or turns down someone who asked to join, sets a role, or takes someone off the team. */
    member(id, body) {
      const page = ownedBy(id, body);
      if (!page) return { problem: 'request' };
      const team = teamOf(page);
      const member = team.find((one) => one.code === clean(body?.code, 20) && one.role !== 'owner');
      if (!member) return { problem: 'request' };
      if (body.remove === true) {
        page.team = team.filter((one) => one !== member);
        // Their chats go back to the team at once.
        for (const [, chat] of openChatsOf(page)) if (chat.agent === member.code) { chat.agent = undefined; chat.waitingSince ??= now(); }
        share(page);
      } else {
        if (body.allow === true) { member.isWaiting = false; member.status = 'available'; }
        if (roles.includes(body.role) && body.role !== 'owner') member.role = body.role;
      }
      save();
      return this.inbox(id, body);
    },
    /** Each person sets whether they take chats, and how many at once. Going away hands their chats to others. */
    status(id, body) {
      const actor = actorOf(id, body);
      if (!actor) return { problem: 'request' };
      const { page, member } = actor;
      if (statuses.includes(body?.status)) member.status = body.status;
      if (Number.isInteger(body?.most) && body.most >= 1 && body.most <= 20) member.most = body.most;
      const name = clean(body?.name, 30);
      if (name) member.name = name;
      share(page);
      save();
      return this.inbox(id, body);
    },
  };
}
