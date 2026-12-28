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
import { createHash, randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { kmBetween } from './ads.mjs';

export const pageKinds = ['Airline', 'Bus company', 'Cinema', 'Hotel', 'Restaurant', 'Store', 'Clinic', 'Salon', 'Event venue', 'Other'];
export const linkKinds = ['menu', 'shop', 'showtimes', 'flights', 'rooms', 'tickets', 'booking', 'website'];
const fewest = 10;
const day = 86_400_000;
const keepChatDays = 90;
const mostMessages = 300;
const mostText = 1000;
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
  return {
    name, kind, about: clean(body.about, 300), history: clean(body.history, 600), links, locations,
    ...(logo && { logo }), ...(offer && { offer }), ...(form && { bookingForm: form }), ...(body.isBrand === true && { isBrand: true }),
  };
}

export function makePages({ file, now = Date.now, check, fetchPage } = {}) {
  let saved = { secret: randomBytes(24).toString('hex'), pages: {}, chats: {} };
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
  const publicOf = (page, id) => ({
    id: page.id, ...page.page, checked: page.checked, followers: page.followers.length >= 20 ? Math.floor(page.followers.length / 10) * 10 : undefined,
    isFollowing: page.followers.includes(codeOf('follow', page.id, id)), ...(page.owner === id && { isMine: true }),
  });
  const ownerOf = (page) => ({
    ...publicOf(page, page.owner), status: page.status, ...(page.reason && { reason: page.reason }), isClosed: !!page.isClosed, followers: under(page.followers.length),
  });

  const chatKey = (pageID, customer) => codeOf('chat', pageID, customer);
  const tidyChats = () => {
    for (const [key, chat] of Object.entries(saved.chats)) if (now() - chat.at > keepChatDays * day || !saved.pages[chat.page]) delete saved.chats[key];
  };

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
      return { page: page.owner === id ? ownerOf(page) : publicOf(page, id) };
    },
    follow(id, body) {
      const page = saved.pages[clean(body?.id, 40)];
      if (!page || page.owner === id) return { problem: 'request' };
      const code = codeOf('follow', page.id, id);
      page.followers = page.followers.filter((one) => one !== code);
      if (body.on !== false) page.followers.push(code);
      save();
      return { page: publicOf(page, id) };
    },

    /** A customer writes to a business. Their chat is kept for both until no one writes for 90 days. */
    send(id, body) {
      const page = saved.pages[clean(body?.id, 40)];
      const text = clean(body?.text, mostText);
      if (!page || !isShown(page) || !text) return { problem: 'request' };
      const key = chatKey(page.id, id);
      const chat = (saved.chats[key] ??= { page: page.id, customer: id, name: '', messages: [], at: now(), unread: 0 });
      // The owner can write to their own business to try it, as a customer would; it's marked as a test in their inbox.
      chat.name = page.owner === id ? 'You (test)' : clean(body.name, 40) || chat.name || 'Customer';
      chat.messages = [...chat.messages, { id: randomBytes(5).toString('hex'), from: 'customer', text, at: now(), ...(body.kind === 'booking' && { kind: 'booking' }) }].slice(-mostMessages);
      chat.at = now();
      chat.unread += 1;
      chat.customerSeen = now();
      save();
      return { messages: chat.messages };
    },
    /** The customer's own chat with a business. */
    chat(id, body) {
      const chat = saved.chats[chatKey(clean(body?.id, 40), id)];
      if (chat) chat.customerSeen = now();
      return { messages: chat?.messages ?? [] };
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
    /** The business's chats, newest first: the customer's name, the last message, and how many are new. */
    inbox(id, body) {
      const page = ownedBy(id, body);
      if (!page) return { chats: [] };
      tidyChats();
      const chats = Object.entries(saved.chats).filter(([, chat]) => chat.page === page.id).sort(([, a], [, b]) => b.at - a.at)
        .map(([key, chat]) => ({ id: key, name: chat.name, last: chat.messages.at(-1)?.text.slice(0, 120) ?? '', at: chat.at, unread: chat.unread }));
      return { chats };
    },
    /** One chat, read by the business: opening it marks it read. */
    thread(id, body) {
      const page = ownedBy(id, body);
      const chat = saved.chats[clean(body?.chat, 40)];
      if (!page || !chat || chat.page !== page.id) return { problem: 'request' };
      chat.unread = 0;
      save();
      return { name: chat.name, messages: chat.messages };
    },
    reply(id, body) {
      const page = ownedBy(id, body);
      const chat = saved.chats[clean(body?.chat, 40)];
      const text = clean(body?.text, mostText);
      if (!page || !chat || chat.page !== page.id || !text) return { problem: 'request' };
      chat.messages = [...chat.messages, { id: randomBytes(5).toString('hex'), from: 'business', text, at: now(), ...(body.kind === 'confirmed' && { kind: 'confirmed' }) }].slice(-mostMessages);
      chat.at = now();
      chat.unread = 0;
      save();
      return { name: chat.name, messages: chat.messages };
    },
  };
}
