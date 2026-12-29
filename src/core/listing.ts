// A business's own data, which each customer's own AI answers from: what it sells, its deals, and every location with its hours.
// Businesses pay Huddle to keep this listed and current, not for AI answers: the customer's own Huddle AI does the asking.
import type { RoomCounts } from './hotels.ts';
import type { BusinessKind } from './business.ts';
import type { Picture } from './pictures.ts';
import type { PageLinks } from './pageLinks.ts';
import type { BookingRules } from './bookings.ts';
import type { SeatPlan } from './seatPlans.ts';
import type { Showing } from './showings.ts';
import { formFor, type BookingForm } from './bookingForm.ts';
import { translate, type Language, type Values } from './language.ts';
import { fold, matcher, tokensOf } from './understand.ts';

export type Point = { latitude: number; longitude: number };
/** One place a customer can go. `hours` are the same every day, such as [6, 24]; a close past 24 runs past midnight. */
export type BrandLocation = {
  id: string; name: string; address: string; at?: Point; hours: [number, number];
  /** Days it's closed, 0 for Sunday. */ closedOn?: number[];
  /** Added to every price here, such as at an airport. */ extra?: number;
  /** Item names or ids not sold here. */ lacks?: string[];
  /** On a brand's page: who runs this location. Customers see it only while its owner's Location plan is on. */
  owner?: LocationOwner;
  /** The owner's local menu: prices that differ from the brand's, by item id, and items sold only here. */
  prices?: Record<string, number>; localItems?: ListedItem[];
  /** Whether customers can book here, such as a table or a pickup time. */ takesBookings?: boolean;
  /** The owner's own picture for this location, in place of the brand's logo. */ logo?: Picture;
  /** Closed for now by its owner, such as for repairs: customers don't see it until it reopens. */ isClosed?: boolean;
};
/** `invited` has a code for the owner to join with. `active` means the owner pays for the location. `ended` hides it again. */
export type LocationOwner = { status: 'invited' | 'active' | 'ended'; name?: string; code?: string; since?: number };
/** Something it sells or runs. `at` is when a scheduled one leaves, such as a flight, in local time like 2026-12-24T09:30. */
export type ListedItem = { id: string; name: string; detail?: string; price: number; category?: string; at?: string; left?: number };
/** `locations` and `items` are ids. Empty means everywhere and everything. */
export type Deal = { id: string; title: string; detail?: string; endsAt?: number; locations?: string[]; items?: string[] };
/** How the data stays current: uploads by hand, a file link read every day or hour, or a live link to the business's own system. */
export type SyncMode = 'upload' | 'daily' | 'hourly' | 'live';
export type Listing = {
  id: string; name: string; kind: BusinessKind; about: string;
  items: ListedItem[]; deals: Deal[]; locations: BrandLocation[];
  sync: SyncMode; syncedAt: number;
  /** The file or system link for daily, hourly and live syncs. */ link?: string;
  /** The business's chat in Huddle, when it has one. */ chatID?: string;
  /** Kept only on this phone, until Huddle checks the business is theirs. */ isMine?: boolean;
  /** A brand pays for its page, shared menu and deals. Each location is added and paid for by its own owner. */ isBrand?: boolean;
  /** The logo the business uploaded. Every location shows it unless its owner sets its own. */ logo?: Picture;
  /** How customers may change or cancel bookings, set by the business. */ bookingRules?: BookingRules;
  /** The business's own seat maps: one for each screen, bus or hall. */ seatPlans?: SeatPlan[];
  /** What customers book on those maps: movies and their times, bus trips, events. */ showings?: Showing[];
  /** What customers fill in when they book: how many people, then the business's own questions. */ bookingForm?: BookingForm;
  /** The brand's story for its page: how it started and what it stands for. */ history?: string;
  /** The business's own website, shown on its page. */ website?: string;
  /** Its own pages, such as its menu or flights: customers open them, and AI reads them, so nothing is typed into Huddle. */ links?: PageLinks;
  /** A small hotel's rooms, run in Huddle: bookings come as requests its owner confirms. */ rooms?: RoomCounts;
  /** A discount the business gives Huddle users, from its own pocket, such as a local restaurant partner's 10% off. */ huddleOffer?: HuddleOffer;
  /** Closed for now by the business: customers and their AI don't find it until it reopens. */ isClosed?: boolean;
  /** New items, offers and news sent to followers' chats, newest first. */ news?: BrandNews[];
  /** When the business launched its page, to welcome it once. */ launchedAt?: number;
};

/** A message a business sends to everyone who follows it: something new, an offer, or news. */
export type HuddleOffer = { percent: number; /** Such as "on orders over $20" or "weekdays only". */ note?: string };
export const mostOfferPercent = 50;
/** A discount between 1% and half, with a short note. */
export function tidyOffer(percent: number, note = ''): HuddleOffer | undefined {
  const whole = Math.round(percent);
  if (!(whole >= 1 && whole <= mostOfferPercent)) return undefined;
  const tidy = note.trim().replace(/\s+/g, ' ').slice(0, 60);
  return { percent: whole, ...(tidy && { note: tidy }) };
}
export const offerCents = (offer: HuddleOffer | undefined, cents: number) => (offer ? Math.round((cents * offer.percent) / 100) : 0);

export type BrandNews = { id: string; at: number; kind: NewsKind; text: string };
export const newsKinds = ['New item', 'Offer', 'News'] as const;
export type NewsKind = (typeof newsKinds)[number];
export const mostNews = 20;
/** Every business's news, newest first, with the chat it arrives in. */
export const newsFeed = (listings: Listing[]) => listings.flatMap((listing) => (listing.isClosed || !listing.chatID ? [] : (listing.news ?? []).map((news) => ({ news, listing, chatID: listing.chatID! }))))
  .sort((a, b) => b.news.at - a.news.at);
export const longestNews = 280;

/** Sends news to followers: kept newest first, at most 20. Empty or over-long text isn't sent. */
export function postNews(listing: Listing, kind: NewsKind, text: string, now: number): Listing | undefined {
  const tidy = text.replace(/\s+/g, ' ').trim();
  if (!tidy || tidy.length > longestNews || !newsKinds.includes(kind)) return undefined;
  return { ...listing, news: [{ id: `news-${now}`, at: now, kind, text: tidy }, ...(listing.news ?? [])].slice(0, mostNews) };
}

/** What each kind of business calls what it sells, so every business gets the same tools in its own words. */
export const wordsFor = (kind: BusinessKind) => kindWords[kind] ?? kindWords.Other!;
const kindWords: Partial<Record<BusinessKind, { list: string; item: string; place: string }>> = {
  Restaurant: { list: 'Menu', item: 'menu item', place: 'restaurant' },
  Store: { list: 'Products', item: 'product', place: 'store' },
  Hotel: { list: 'Rooms', item: 'room', place: 'hotel' },
  Airline: { list: 'Flights', item: 'flight', place: 'airport desk' },
  'Bus company': { list: 'Trips', item: 'trip', place: 'bus stop' },
  Cinema: { list: 'Shows', item: 'show', place: 'cinema' },
  'Event venue': { list: 'Events', item: 'event', place: 'venue' },
  Clinic: { list: 'Services', item: 'service', place: 'clinic' },
  Salon: { list: 'Services', item: 'service', place: 'salon' },
  Other: { list: 'Products and services', item: 'item', place: 'location' },
};

// Brands and their location owners

/** Whether customers see a location. A brand's shows only once its owner has joined and pays. */
export const isShown = (listing: Pick<Listing, 'isBrand' | 'isClosed'>, location: BrandLocation) =>
  !listing.isClosed && !location.isClosed && (!listing.isBrand || location.owner?.status === 'active');

/** A code for a location's owner to join a brand with, such as K7P2QX. No 0, O, 1 or I, so it reads clearly. */
export const inviteCode = (random = Math.random) => Array.from({ length: 6 }, () => '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'[Math.floor(random() * 32)]).join('');

/** A brand invites the owner of a new location. Customers don't see it until the owner joins. */
export function inviteOwner(listing: Listing, location: Omit<BrandLocation, 'owner'>, code: string): Listing {
  return { ...listing, locations: [...listing.locations, { ...location, owner: { status: 'invited', code } }] };
}

/** The location a code invites an owner to, in any of these brands. */
export function invitedBy(listings: Listing[], code: string): { listing: Listing; location: BrandLocation } | undefined {
  const given = code.replace(/\s/g, '').toUpperCase();
  for (const listing of listings) {
    const location = listing.isBrand ? listing.locations.find(({ owner }) => owner?.status === 'invited' && owner.code === given) : undefined;
    if (given.length >= 6 && location) return { listing, location };
  }
  return undefined;
}

/** The owner joins: the location shows to customers, under the owner's name, from now. The code can't be used again. */
export const claimed = (location: BrandLocation, ownerName: string, now: number): BrandLocation => ({ ...location, owner: { status: 'active', name: ownerName.trim(), since: now } });
/** The owner ends their plan, so customers don't see the location. */
export const ended = (location: BrandLocation): BrandLocation => ({ ...location, owner: { ...location.owner, status: 'ended', code: undefined } });
/** The brand's listing with one location as its owner keeps it. */
export const withLocation = (listing: Listing, location: BrandLocation): Listing =>
  ({ ...listing, locations: listing.locations.some(({ id }) => id === location.id) ? listing.locations.map((item) => (item.id === location.id ? location : item)) : [...listing.locations, location] });

export const syncEveryMs: Record<SyncMode, number | undefined> = { upload: undefined, daily: 86_400_000, hourly: 3_600_000, live: 60_000 };
/** Data that's only uploaded by hand is old after a month. The rest is old once two syncs have been missed. */
export function isStale({ sync, syncedAt }: Pick<Listing, 'sync' | 'syncedAt'>, now: number): boolean {
  const every = syncEveryMs[sync];
  return now - syncedAt > (every ? every * 2 : 30 * 86_400_000);
}

// Places, distance and hours

/** Straight-line miles between two points. */
export function milesBetween(a: Point, b: Point): number {
  const radians = (degrees: number) => (degrees * Math.PI) / 180;
  const [dLat, dLng] = [radians(b.latitude - a.latitude), radians(b.longitude - a.longitude)];
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(radians(a.latitude)) * Math.cos(radians(b.latitude)) * Math.sin(dLng / 2) ** 2;
  return Math.round(3958.8 * 2 * Math.asin(Math.sqrt(h)) * 10) / 10;
}

export type OpenState = { isOpen: boolean; always?: boolean; /** Hour it closes, while open. */ until?: number; /** Hour it next opens, while closed. */ opensAt?: number };

/** Whether a location is open at a time, and until when. */
export function openState({ hours: [open, close], closedOn = [] }: BrandLocation, at: Date): OpenState {
  if (open <= 0 && close >= 24 && !closedOn.length) return { isOpen: true, always: true };
  const day = at.getDay();
  const hour = at.getHours() + at.getMinutes() / 60;
  const isOpenDay = (weekday: number) => !closedOn.includes((weekday + 7) % 7);
  if (isOpenDay(day) && hour >= open && hour < close) return { isOpen: true, until: close % 24 };
  // Still open from last night.
  if (close > 24 && isOpenDay(day - 1) && hour < close - 24) return { isOpen: true, until: close - 24 };
  return { isOpen: false, opensAt: open };
}

/** The listing's locations customers see, nearest first. Without a point, they keep their order. */
export function locationsByDistance(listing: Listing, here?: Point) {
  const all = listing.locations.filter((location) => isShown(listing, location)).map((location) => ({ location, miles: here && location.at ? milesBetween(here, location.at) : undefined }));
  return here ? all.sort((a, b) => (a.miles ?? Infinity) - (b.miles ?? Infinity)) : all;
}

const sells = (location: BrandLocation, item: ListedItem) => !location.lacks?.some((lack) => lack === item.id || fold(lack) === fold(item.name));
/** What one location sells, at its own prices: the brand's menu with this location's changes, and what it sells on its own. */
export const itemsAt = ({ items }: Listing, location: BrandLocation): ListedItem[] => [
  ...items.filter((item) => sells(location, item)).map((item) => ({ ...item, price: (location.prices?.[item.id] ?? item.price) + (location.extra ?? 0) })),
  ...(location.localItems ?? []),
];
/** Deals that are on now at a location. */
export const dealsAt = ({ deals }: Listing, location: BrandLocation, now: number): Deal[] =>
  deals.filter((deal) => (!deal.endsAt || deal.endsAt > now) && (!deal.locations?.length || deal.locations.includes(location.id)));

// Reading an uploaded sheet

const headings = {
  type: ['type', 'kind', 'row'],
  name: ['name', 'item', 'product', 'dish', 'title', 'flight', 'location', 'store', 'branch'],
  price: ['price', 'cost', 'fare', 'amount'],
  detail: ['detail', 'details', 'description', 'about', 'notes'],
  category: ['category', 'section', 'group'],
  at: ['departs', 'departure', 'time', 'date', 'leaves'],
  left: ['left', 'seats', 'stock', 'available'],
  address: ['address', 'street'],
  latitude: ['latitude', 'lat'],
  longitude: ['longitude', 'lng', 'lon', 'long'],
  hours: ['hours', 'open', 'opening hours', 'timings'],
  deal: ['deal', 'discount', 'offer', 'promo', 'special'],
  ends: ['ends', 'until', 'expires', 'end date'],
} as const;
type Heading = keyof typeof headings;

/** "6-23", "6:30 - 22:00", "6am-11pm", "11 AM to 2 AM" or "24 hours". */
export function hoursIn(text: string): [number, number] | undefined {
  if (/24\s*(hours|hrs|h)\b|always|open all/i.test(text)) return [0, 24];
  const times = [...text.toLowerCase().matchAll(/(\d{1,2})(?::(\d\d))?\s*(am|pm|a\.m\.|p\.m\.)?/g)].slice(0, 2);
  if (times.length < 2) return undefined;
  const [open, close] = times.map(([, hour, minutes = '0', half]) => {
    let value = Number(hour) % (half ? 12 : 25) + Number(minutes) / 60;
    if (half?.startsWith('p')) value += 12;
    return value;
  });
  if (!(open < 24 && close <= 24)) return undefined;
  // Closing at or before opening runs past midnight.
  return [open, close <= open ? close + 24 : close];
}

const priceIn = (text: string) => { const value = Number(text.replace(/[^0-9.]/g, '')); return text.trim() && Number.isFinite(value) ? value : undefined; };
const slug = (text: string, taken: Set<string>) => {
  const base = fold(text).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 30) || 'row';
  let id = base;
  for (let i = 2; taken.has(id); i++) id = `${base}-${i}`;
  taken.add(id);
  return id;
};

export type ReadData = { items: ListedItem[]; locations: BrandLocation[]; deals: Deal[]; problems: { text: string; values?: Values }[] };

/**
 * Reads a sheet a business uploaded, with a header row. Each row is an item, a location or a deal: by its "type" column, or else by which
 * columns it fills (an address makes a location, a deal or discount makes a deal). Rows it can't use are named in `problems`.
 */
export function readRows(rows: string[][], now = Date.now()): ReadData {
  const read: ReadData = { items: [], locations: [], deals: [], problems: [] };
  const [header = [], ...body] = rows;
  const column = new Map<Heading, number>();
  header.forEach((cell, i) => {
    const name = fold(cell).replace(/[^a-z ]/g, '').trim();
    const heading = (Object.keys(headings) as Heading[]).find((key) => !column.has(key) && (headings[key] as readonly string[]).includes(name));
    if (heading) column.set(heading, i);
  });
  if (!column.has('name') && !column.has('deal')) {
    read.problems.push({ text: 'The first row needs column names, such as Name, Price, Address, Hours or Deal.' });
    return read;
  }
  const ids = new Set<string>();
  body.forEach((row, i) => {
    const cell = (heading: Heading) => (column.has(heading) ? (row[column.get(heading)!] ?? '').trim() : '');
    if (!row.some((value) => value.trim())) return;
    const line = i + 2;
    const type = fold(cell('type'));
    const kind = type.startsWith('loc') || type.startsWith('store') || type.startsWith('branch') ? 'location'
      : type.startsWith('deal') || type.startsWith('offer') || type.startsWith('discount') ? 'deal'
        : type ? 'item' : cell('address') || cell('latitude') ? 'location' : cell('deal') ? 'deal' : 'item';
    if (kind === 'location') {
      const name = cell('name') || cell('address');
      const hours = hoursIn(cell('hours'));
      const [latitude, longitude] = [Number(cell('latitude')), Number(cell('longitude'))];
      const hasPoint = !!cell('latitude') && !!cell('longitude') && Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180;
      if (!name) return read.problems.push({ text: 'Row {line}: a location needs a name or address.', values: { line } });
      if (!hours) return read.problems.push({ text: 'Row {line}: add hours to {name}, such as 6-23 or 24 hours.', values: { line, name } });
      if (!hasPoint) read.problems.push({ text: 'Row {line}: {name} has no latitude and longitude, so nearby search can’t place it.', values: { line, name } });
      read.locations.push({ id: slug(name, ids), name, address: cell('address'), hours, ...(hasPoint && { at: { latitude, longitude } }) });
    } else if (kind === 'deal') {
      const title = cell('deal') || cell('name');
      const ends = cell('ends') ? Date.parse(cell('ends')) : NaN;
      if (!title) return read.problems.push({ text: 'Row {line}: a deal needs words, such as “Fries free with any burger”.', values: { line } });
      if (Number.isFinite(ends) && ends < now) return read.problems.push({ text: 'Row {line}: that deal has already ended.', values: { line } });
      read.deals.push({ id: slug(title, ids), title, ...(cell('detail') && { detail: cell('detail') }), ...(Number.isFinite(ends) && { endsAt: ends }) });
    } else {
      const name = cell('name');
      const price = priceIn(cell('price'));
      const left = priceIn(cell('left'));
      const at = cell('at');
      if (!name) return read.problems.push({ text: 'Row {line}: an item needs a name.', values: { line } });
      if (price === undefined) return read.problems.push({ text: 'Row {line}: add a price to {name}. Use 0 for free.', values: { line, name } });
      read.items.push({
        id: slug(name, ids), name, price, ...(cell('detail') && { detail: cell('detail') }), ...(cell('category') && { category: cell('category') }),
        ...(at && Number.isFinite(Date.parse(at)) && { at }), ...(left !== undefined && { left }),
      });
    }
    return undefined;
  });
  if (!read.items.length && !read.locations.length && !read.deals.length && !read.problems.length) read.problems.push({ text: 'This sheet has no rows under its column names.' });
  return read;
}

/** What an upload or a sync changes. A section that came back empty keeps what was there. */
export function withData(listing: Listing, data: Partial<Pick<Listing, 'items' | 'locations' | 'deals'>>, now: number): Listing {
  return {
    ...listing, syncedAt: now,
    ...(data.items?.length && { items: data.items }), ...(data.locations?.length && { locations: data.locations }), ...(data.deals?.length && { deals: data.deals }),
  };
}

// A live link to a business's own system

/** Changes a business's system reports: new prices, seats or stock left, and deals. */
export type LiveUpdate = { items?: { id: string; price?: number; left?: number }[]; deals?: Deal[] };
export type LiveSource = (link: string, listing: Listing) => Promise<LiveUpdate>;

/** Only secure links to a business's own system. */
export const isLiveLink = (link: string) => /^https:\/\/[a-z0-9.-]+\.[a-z]{2,}(\/\S*)?$/i.test(link.trim());

export function applyLive(listing: Listing, { items = [], deals }: LiveUpdate, now: number): Listing {
  const changes = new Map(items.map((item) => [item.id, item]));
  return {
    ...listing, syncedAt: now,
    items: listing.items.map((item) => {
      const change = changes.get(item.id);
      return change ? { ...item, ...(Number.isFinite(change.price) && change.price! >= 0 && { price: change.price }), ...(Number.isFinite(change.left) && { left: Math.max(0, change.left!) }) } : item;
    }),
    ...(deals && { deals }),
  };
}

/**
 * A stand-in for a business's own system, for the test version only: nothing is fetched. A real live link would be read by Huddle's
 * server, with the business's key, so prices and seats stay right to the minute.
 */
export const sampleLiveSource = (now = Date.now): LiveSource => async (link, listing) => {
  if (!isLiveLink(link)) throw new Error('Use your system’s https link.');
  const minute = Math.floor(now() / 60_000);
  return {
    items: listing.items.slice(0, 3).map((item, i) => ({ id: item.id, ...(item.left !== undefined ? { left: Math.max(0, item.left - ((minute + i) % 3)) } : { price: item.price }) })),
    deals: listing.deals,
  };
};

// What a customer's AI can answer from the data

const ask = {
  deal: matcher('deal deals discount* offer offers coupon* promo* sale special* oferta* descuento* promocion* sconto sconti offerta offerte ఆఫర్* డిస్కౌంట్* ऑफर* छूट डिस्काउंट*'),
  hours: matcher('open opens close closes closing closed hours timing* abierto abre cierra horario* aperto apre chiude orari* తెరిచి* మూసి* టైమింగ్* खुला खुली खुलता बंद समय'),
  where: matcher('where near nearest closest nearby location* address donde cerca dove vicino* indirizzo ఎక్కడ దగ్గర* कहाँ कहां पास नज़दीक'),
  price: matcher('price* prices cost* much fare* precio* cuesta prezz* costa ధర* कीमत* किराया*'),
  menu: matcher('menu* sell sells serve serves carry have has stock tienen venden hanno vendete మెనూ* మెను* ఉందా मेन्यू* मेनू* है'),
  next: matcher('next schedule departure* depart* leave* flight* proximo prossimo తదుపరి అగలి अगला अगली'),
  allergy: matcher('allerg* alerg* gluten vegan* halal kosher nut nuts peanut* అలెర్జీ* ఎలర్జీ* एलर्जी*'),
};

/** What a question asks about, so a business's chat can answer hours, deals and places from its data and leave ordering to its own flow. */
export function asksAbout(question: string) {
  const tokens = tokensOf(question);
  const has = (test: ReturnType<typeof matcher>) => tokens.some(test);
  return { deal: has(ask.deal), hours: has(ask.hours), where: has(ask.where), price: has(ask.price), menu: has(ask.menu), next: has(ask.next), allergy: has(ask.allergy) };
}

export type ListingMatch = {
  listingID: string; name: string; location: BrandLocation; miles?: number; open: OpenState;
  items: ListedItem[]; deals: Deal[]; chatID?: string; isMine?: boolean;
};
/** Sentences in English with their blanks, so the app shows them in the person's language. */
export type ListingReply = { parts: { text: string; values?: Values }[]; matches: ListingMatch[]; /** Only the business's people can answer this: offer its chat or a call. */ handoff?: ListingMatch };
export type ListingOptions = { here?: Point; now?: Date; /** How an hour such as 23 is shown, such as "11 PM". */ clock?: (hour: number) => string };

/** A reply's sentences in one language. */
export const listingText = ({ parts }: ListingReply, language: Language) => parts.map(({ text, values }) => translate(language, text, values)).join(' ');

export const englishClock = (hour: number) => {
  const whole = Math.floor(hour) % 24;
  const minutes = Math.round((hour - Math.floor(hour)) * 60);
  return `${whole % 12 || 12}${minutes ? `:${String(minutes).padStart(2, '0')}` : ''} ${whole < 12 ? 'AM' : 'PM'}`;
};

const stem = (word: string) => word.replace(/(es|s)$/, '');
const common = new Set(['the', 'and', 'with', 'for', 'you', 'your', 'have', 'has', 'what', 'menu', 'price', 'much', 'how', 'does', 'any', 'sell', 'serve', 'there',
  'near', 'cost', 'today', 'tonight', 'now', 'get', 'can', 'who', 'deal', 'open', 'where', 'this', 'that', 'some', 'want', 'need', 'one', 'all',
  'anything', 'something', 'food', 'eat', 'drink', 'thing', 'item', 'list', 'show', 'tell', 'please', 'their', 'they', 'are', 'there', 'here', 'still', 'right'].map(stem));
const wordsOf = (text: string) => tokensOf(text).map(({ plain }) => stem(plain)).filter((word) => word.length >= 3 && !common.has(word));
/** Items whose name, kind or section the question names. "burger" finds a cheeseburger too. */
const itemsNamed = (listing: Listing, question: string) => {
  const asked = wordsOf(question);
  const local = listing.locations.filter((location) => isShown(listing, location)).flatMap((location) => location.localItems ?? []);
  return [...listing.items, ...local].filter((item) => wordsOf(`${item.name} ${item.category ?? ''}`).some((word) => asked.some((wanted) => wanted === word || (wanted.length >= 5 && word.includes(wanted)))));
};
const isNamed = (listing: Listing, question: string) => {
  const asked = ` ${fold(question)} `;
  return asked.includes(` ${fold(listing.name)} `) || asked.includes(` ${fold(listing.name.split(' ')[0])} `);
};

/**
 * Answers a customer from what businesses listed, on the phone, with no AI. Returns nothing when the question isn't about any listed
 * business, so other answers can try. When a named business's data can't answer it, the reply hands off to that business's people.
 */
export function answerFromListings(question: string, listings: Listing[], { here, now = new Date(), clock = englishClock }: ListingOptions = {}): ListingReply | undefined {
  const wants = asksAbout(question);
  const named = listings.filter((listing) => isNamed(listing, question));
  const withItems = (named.length ? named : listings).map((listing) => ({ listing, items: itemsNamed(listing, question) }));
  const byItem = withItems.filter(({ items }) => items.length);
  // Only deals can be asked about with no business or item named, as in "any deals near me?" A thing named that nobody lists, as in
  // "deals on pizza", is left to the rest of Huddle AI.
  const asksAnything = !subjectsOf(question).some((word) => !listings.some((listing) => isNamedWord(listing, word)));
  const candidates = named.length ? withItems : byItem.length ? byItem : wants.deal && asksAnything ? listings.map((listing) => ({ listing, items: [] as ListedItem[] })) : [];
  if (!candidates.length) return undefined;
  // "Order chicken" is left to food ordering. Only questions about the data are answered here.
  const isAboutData = wants.deal || wants.hours || wants.where || wants.price || wants.menu || wants.next;
  if ((!isAboutData && !wants.allergy) || (wants.allergy && !named.length)) return undefined;

  const at = now.getTime();
  const matches: ListingMatch[] = candidates.flatMap(({ listing, items }) => {
    const nearest = locationsByDistance(listing, here).find(({ location }) => !items.length || items.some((item) => itemsAt(listing, location).some((sold) => sold.id === item.id)));
    if (!nearest) return [];
    const sold = itemsAt(listing, nearest.location);
    const shown = items.length ? sold.filter((item) => items.some((wanted) => wanted.id === item.id)) : wants.menu || wants.price ? sold.slice(0, 4) : [];
    const deals = dealsAt(listing, nearest.location, at).filter((deal) => !items.length || !deal.items?.length || deal.items.some((id) => items.some((item) => item.id === id)));
    return [{ listingID: listing.id, name: listing.name, location: nearest.location, miles: nearest.miles, open: openState(nearest.location, now), items: shown, deals, chatID: listing.chatID, isMine: listing.isMine }];
  }).filter((match) => !wants.deal || named.length || match.deals.length)
    .sort((a, b) => (a.miles ?? Infinity) - (b.miles ?? Infinity)).slice(0, 3);

  const parts: ListingReply['parts'] = [];
  const first = matches[0];
  const handoff = (text: string) => ({ parts: [...parts, { text, values: { business: named[0].name } }], matches, handoff: matches.find((match) => match.listingID === named[0].id) });
  // Health questions are never guessed from a menu.
  if (wants.allergy && named.length) return handoff('For allergies and diets, ask a person at {business}. I don’t want to guess from their menu.');
  if (!first) return wants.deal ? { parts: [{ text: 'None of the businesses near you list a deal on that right now.' }], matches } : undefined;
  // "Does Tumbleweed have onion rings?" names something its data doesn't list, so only its people can say.
  const isUnlisted = named.length > 0 && !candidates.some(({ items }) => items.length) && wordsOf(question).some((word) => !isNamedWord(named[0], word));
  if (isUnlisted && (wants.menu || wants.price) && !wants.deal && !wants.hours && !wants.where) return handoff('{business}’s listed data doesn’t answer that. You can chat with them or call.');

  const where = { business: first.name, place: first.location.name };
  if (wants.deal) {
    const deal = first.deals[0];
    parts.push(deal ? { text: 'The closest deal is at {business}, {place}: {deal}.', values: { ...where, deal: deal.title } } : { text: '{business} lists no deals at {place} right now.', values: where });
  }
  if (wants.hours || (wants.where && !first.items.length)) {
    const { open } = first;
    parts.push(open.always ? { text: '{business} at {place} is open 24 hours.', values: where }
      : open.isOpen ? { text: '{business} at {place} is open until {time}.', values: { ...where, time: clock(open.until!) } }
        : { text: '{business} at {place} is closed now. It opens at {time}.', values: { ...where, time: clock(open.opensAt!) } });
  }
  if (wants.where) {
    parts.push(first.miles === undefined ? { text: 'It’s at {address}.', values: { address: first.location.address } }
      : { text: 'It’s at {address}, {miles} miles away.', values: { address: first.location.address, miles: first.miles } });
  }
  const scheduled = first.items.filter((item) => item.at && Date.parse(item.at) > at).sort((a, b) => Date.parse(a.at!) - Date.parse(b.at!));
  if (wants.next && scheduled.length) {
    const next = scheduled[0];
    const leaves = new Date(next.at!);
    parts.push({ text: 'The next one is {item} at {time}, {price}.', values: { item: next.name, time: clock(leaves.getHours() + leaves.getMinutes() / 60), price: `$${next.price}` } });
  } else if (first.items.length) {
    const list = first.items.map((item) => `${item.name} $${item.price}${item.left !== undefined && item.left <= 5 ? ` (${item.left} left)` : ''}`).join(', ');
    parts.push({ text: '{business} at {place} has {items}.', values: { ...where, items: list } });
  }
  if (!parts.length) return named.length ? handoff('{business}’s listed data doesn’t answer that. You can chat with them or call.') : undefined;
  return { parts, matches };
}

const isNamedWord = (listing: Listing, word: string) => wordsOf(listing.name).includes(word);
/** The words of a question that name something, leaving out what it asks, such as "deal" or "open". */
const subjectsOf = (question: string) => tokensOf(question).filter((token) => !Object.values(ask).some((test) => test(token))).map(({ plain }) => stem(plain)).filter((word) => word.length >= 3 && !common.has(word));

/** Every listing near a point, nearest location first, for "near me" pages. */
export function nearbyListings(listings: Listing[], here: Point | undefined, now = new Date()): ListingMatch[] {
  return listings.flatMap((listing) => {
    const nearest = locationsByDistance(listing, here)[0];
    return nearest ? [{ listingID: listing.id, name: listing.name, location: nearest.location, miles: nearest.miles, open: openState(nearest.location, now), items: [], deals: dealsAt(listing, nearest.location, now.getTime()), chatID: listing.chatID, isMine: listing.isMine }] : [];
  }).sort((a, b) => (a.miles ?? Infinity) - (b.miles ?? Infinity));
}

// Sample data: made-up businesses in Austin, so the test version shows how it works.

/** The code that invites a new owner to Tumbleweed Burgers' Downtown location, in the test version. */
export const sampleInviteCode = 'TWD4K8';

/** Where distances are measured from when the phone is far away or won't say. Downtown Austin. */
export const samplePoint: Point = { latitude: 30.2672, longitude: -97.7431 };
const near = (latitude: number, longitude: number): Point => ({ latitude: samplePoint.latitude + latitude, longitude: samplePoint.longitude + longitude });

export const sampleListings = (now = Date.now()): Listing[] => [
  {
    id: 'drive', chatID: 'drive', name: 'Tumbleweed Burgers', kind: 'Restaurant', about: 'Drive-through burgers', sync: 'live', syncedAt: now, link: 'https://api.tumbleweed.example/menu', isBrand: true,
    items: [
      ['Cheeseburger', 'With lettuce, tomato and pickles', 6], ['Chicken sandwich', 'Crispy, with slaw', 7], ['Fries', 'Salted', 3], ['Vanilla shake', '16 ounces', 5],
      ['Iced tea', 'Unsweetened', 2], ['Coffee', 'Hot, 12 ounces', 2], ['Grilled chicken wrap', 'With greens and lime', 8],
    ].map(([name, detail, price], i) => ({ id: `i${i}`, name: name as string, detail: detail as string, price: price as number, category: i < 2 || i === 6 ? 'Burgers and sandwiches' : 'Sides and drinks' })),
    deals: [
      { id: 'two-burgers', title: '2 cheeseburgers for $10', items: ['i0'] },
      { id: 'shake-fries', title: 'Free fries with any shake', locations: ['riverside'], items: ['i2', 'i3'] },
    ],
    news: [
      { id: 'news-wrap', at: now - 2 * 3_600_000, kind: 'New item', text: 'New on the menu: the grilled chicken wrap, with greens and lime. $8 at every location.' },
      { id: 'news-burgers', at: now - 26 * 3_600_000, kind: 'Offer', text: '2 cheeseburgers for $10, all week.' },
    ],
    locations: [
      { id: 'riverside', name: 'Riverside', address: '214 Sample Street', at: near(-0.008, 0.009), hours: [6, 24], owner: { status: 'active', name: 'Dana' }, takesBookings: true },
      { id: 'hilltop', name: 'Hilltop', address: '90 Example Avenue', at: near(0.03, -0.012), hours: [6, 23], lacks: ['Chicken sandwich'], owner: { status: 'active', name: 'Ravi' } },
      { id: 'airport', name: 'Airport', address: '7 Test Road', at: near(-0.06, 0.07), hours: [0, 24], extra: 1, lacks: ['Vanilla shake', 'Iced tea'], owner: { status: 'active', name: 'Lucia' } },
      // Invited but not joined yet, so customers don't see it. Its code is shown on the sign-up page, to try joining as its owner.
      { id: 'downtown', name: 'Downtown', address: '31 Sample Plaza', at: near(0.005, -0.002), hours: [7, 22], owner: { status: 'invited', code: sampleInviteCode } },
    ],
  },
  {
    id: 'restaurant', chatID: 'restaurant', name: 'Thistle & Tamarind', kind: 'Restaurant', about: 'Dinner every day', sync: 'daily', syncedAt: now,
    items: [{ id: 'noodles', name: 'Tamarind noodles', price: 14 }, { id: 'squash', name: 'Roast squash', price: 16 }, { id: 'stew', name: 'Lamb stew', price: 21 }],
    deals: [{ id: 'early', title: 'Dinner before 6 PM is 15% off' }],
    bookingForm: formFor('Restaurant'), huddleOffer: { percent: 10, note: 'Weekdays before 6 pm' },
    news: [{ id: 'news-early', at: now - 5 * 3_600_000, kind: 'Offer', text: 'Dinner before 6 PM is 15% off, every day this month.' }],
    locations: [{ id: 'main', name: 'Main Street', address: '12 Sample Lane', at: near(0.004, -0.003), hours: [12, 23] }],
  },
  {
    id: 'cafe', chatID: 'cafe', name: 'Marigold Café', kind: 'Restaurant', about: 'Breakfast and coffee, all day', sync: 'upload', syncedAt: now,
    items: [{ id: 'pancakes', name: 'Pancakes', price: 11 }, { id: 'toast', name: 'Avocado toast', price: 12 }, { id: 'coffee', name: 'Coffee', price: 4 }],
    deals: [],
    locations: [
      { id: 'east', name: 'East Side', address: '48 Example Road', at: near(0.002, 0.02), hours: [7, 15] },
      { id: 'campus', name: 'Campus', address: '3 Test Avenue', at: near(0.018, 0.001), hours: [7, 20], closedOn: [0] },
    ],
  },
  {
    id: 'hotel', chatID: 'hotel', name: 'Quillbrook Hotel', kind: 'Hotel', about: 'Rooms in the center of Austin', sync: 'hourly', syncedAt: now,
    items: [{ id: 'queen', name: 'Queen room', detail: 'Sleeps 2', price: 129, category: 'Rooms' }, { id: 'king', name: 'King room', detail: 'Sleeps 2', price: 159, category: 'Rooms' }, { id: 'suite', name: 'Family suite', detail: 'Sleeps 4', price: 219, category: 'Rooms' }],
    deals: [{ id: 'third-night', title: 'Third night 20% off' }],
    // Also books on its own site, to show customers both ways.
    bookingForm: { ...formFor('Hotel'), siteLink: 'https://quillbrook.example/book' }, rooms: { usual: 6, byDay: {} },
    locations: [{ id: 'downtown', name: 'Downtown', address: '500 Sample Boulevard', at: near(0.001, 0.001), hours: [0, 24] }],
  },
  {
    id: 'store', chatID: 'store', name: 'Pebblewick Store', kind: 'Store', about: 'Everyday things', sync: 'hourly', syncedAt: now,
    items: [{ id: 'earbuds', name: 'Wireless earbuds', price: 49, left: 4 }, { id: 'backpack', name: 'Everyday backpack', price: 64, left: 12 }, { id: 'lamp', name: 'Desk lamp', price: 38, left: 20 }],
    deals: [{ id: 'lamp-off', title: '$5 off desk lamps this week', items: ['lamp'] }],
    locations: [{ id: 'north', name: 'North', address: '88 Example Street', at: near(0.05, 0.004), hours: [8, 20] }],
  },
];
