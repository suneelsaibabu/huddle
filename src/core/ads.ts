// Business posts and paid ads on Status. Ads are picked on the phone, from Status cards and posts and never from chats.
import type { Language } from './language.ts';
import { matcher, tokensOf } from './understand.ts';

/** Health, politics, religion and money troubles are left out on purpose: ads must never be picked by them. */
export const interests = ['Travel', 'Food', 'Shopping', 'Technology', 'Movies', 'Music', 'Sports', 'Beauty', 'Footwear'] as const;
export type Interest = (typeof interests)[number];

/** Ads by a business on this phone have `isMine`. A post for followers is free and has no `isPaid`. */
export type Ad = { id: string; businessID: string; name: string; title: string; text: string; interest: Interest; isPaid: boolean; endsAt: number;
  /** A promotion bought by time: how long, and when it starts. */ run?: AdRun['id']; startsAt?: number;
  /** The business's own photo, a square JPEG as base64, shown beside the words. */ picture?: string;
  /** How many times it was viewed, from Huddle's server: rounded to tens, and only from 20. */ seenBy?: number;
  /** The business's page on Huddle, which tapping its name opens. */ pageID?: string;
  /** From Huddle's server, by a real business: where and when it shows, and what its button does. */ isReal?: boolean; area?: AdArea; hours?: AdHours; action?: AdAction;
  /** For the business's own: live, turned down (and why), or stopped; how it was checked; and its totals. */ status?: 'live' | 'rejected' | 'stopped'; reason?: string; verified?: 'website' | 'test'; stats?: AdStats; createdAt?: number; /** Views paid for, and seen so far. A post for followers has none. */ views?: number; seen?: number; /** What tapping the ad asks the business. */ ask?: string; isMine?: boolean; /** A paid video for the Huddle spot on Status. It never shows among the other ads. */ video?: string; /** Only people with this country's phone code see it. */ country?: string; /** Only people who use Huddle in this language see it. */ language?: Language };
/** Where an ad shows: the whole country, one state or region, or cities with a distance around each. */
export type AdArea = { kind: 'country'; country: string } | { kind: 'region'; country: string; region: string }
  | { kind: 'cities'; country: string; places: { name: string; lat: number; lon: number }[]; km: number };
/** When an ad shows, in the viewer's own time. Days are 0 for Sunday to 6. */
export type AdHours = { from?: number; to?: number; days?: number[] };
/** What an ad's button does: open the business's website or call it. */
export type AdAction = { kind: 'website' | 'call'; label: string; value: string };
/** A business's own ad on Huddle's server, with what it did: totals only, and "under 10" for small numbers. */
export type AdCount = number | 'under 10';
export type AdStats = { views: AdCount; reached: AdCount; taps: AdCount; follows: AdCount; hides: AdCount; price?: string;
  days: { date: string; views: AdCount; reached: AdCount; taps: AdCount; follows: AdCount; hides: AdCount }[]; places: { name: string; views: number; taps: number }[] };
/** Roughly where the person is, kept on the phone: used only to pick ads here. */
export type Here = { country?: string; region?: string; city?: string; lat?: number; lon?: number };
export type AdChoices = { usesInterests: boolean; added: Interest[]; removed: Interest[]; hidden: string[] };
export const usualAdChoices: AdChoices = { usesInterests: true, added: [], removed: [], hidden: [] };

export const adTitleLength = 40;
export const adTextLength = 120;
const day = 24 * 60 * 60 * 1000;
export const followerPostDays = 1;
/**
 * Ads are priced by views, not by days: a business pays for how many people see it. Sample prices, as a share of the
 * country's monthly price. Paid once: an ad never renews by itself. It stops when its views are used, or after `days`.
 */
export const adLengths = [{ views: 1000, days: 14, factor: 1 }, { views: 5000, days: 14, factor: 4 }, { views: 20000, days: 30, factor: 12 }] as const;
/** A video costs this many times a paid ad without one. */
export const videoFactor = 2;
export const maxVideoSeconds = 30;
/** A video on a status plays up to a minute, as in Instagram; a longer one is trimmed to a minute of it. */
export const statusVideoSeconds = 60;
export type AdLength = (typeof adLengths)[number];
/**
 * A promotion is bought by time: it runs this long from its start, which is now or a day and time the business picks.
 * Sample prices, as a share of the country's monthly price ($5, $10, $25 and $50 in the US).
 */
export const adRuns = [
  { id: '5h', name: '5 hours', ms: 5 * 3_600_000, factor: 1 }, { id: '1d', name: '1 day', ms: day, factor: 2 },
  { id: '3d', name: '3 days', ms: 3 * day, factor: 5 }, { id: '7d', name: '7 days', ms: 7 * day, factor: 10 },
] as const;
export type AdRun = (typeof adRuns)[number];
export const endOf = (days: number, now: number) => now + days * day;

const sample = (businessID: string, name: string, interest: Interest, title: string, text: string, ask: string): Ad =>
  ({ id: `ad-${businessID}`, businessID, name, interest, title, text, ask, isPaid: true, endsAt: Infinity });
export const sampleAds: Ad[] = [
  sample('airline', 'Bluefern Air', 'Travel', 'Dallas this Friday?', 'Ask for prices and book in the chat.', 'Flights to Dallas Friday'),
  sample('restaurant', 'Thistle & Tamarind', 'Food', 'Dinner with friends', 'Tables for up to 8, every day.', 'Table for 4 on Friday'),
  sample('store', 'Pebblewick Store', 'Technology', 'Earbuds with a 24-hour battery', 'Everyday things, delivered to your door.', 'What do you sell?'),
  sample('hotel', 'Quillbrook Hotel', 'Travel', 'A weekend in Austin', 'Rooms in the center of the city.', 'Rooms for Friday'),
  sample('cafe', 'Marigold Café', 'Food', 'Pancakes, any time', 'Breakfast and coffee, all day', 'What’s on the menu?'),
  sample('inn', 'Larkspur Inn', 'Travel', 'Wake up by the water', 'Quiet rooms by the lake', 'Rooms for Friday'),
  sample('electronics', 'Copperline Electronics', 'Technology', 'Low battery?', 'Chargers, speakers and laptop stands', 'What do you sell?'),
  sample('books', 'Inkwell Books', 'Shopping', 'Your next good read', 'Books and gifts, delivered', 'What do you sell?'),
];

const sampleVideo = (businessID: string, title: string, text: string): Ad => {
  const ad = sampleAds.find((item) => item.businessID === businessID)!;
  return { ...ad, id: `video-${businessID}`, title, text, video: businessID };
};
export const sampleVideoAds: Ad[] = [
  sampleVideo('airline', 'See you in the sky', 'Ask for prices and book in the chat.'),
  sampleVideo('restaurant', 'Noodles, hot from the pan', 'Tables for up to 8, every day.'),
  sampleVideo('store', 'Earbuds with a 24-hour battery', 'Everyday things, delivered to your door.'),
];

const words: Record<Interest, ReturnType<typeof matcher>> = {
  Travel: matcher('travel* trip* flight* fly flying airport* hotel* vacation* holiday* viaj* vuelo* viagg* volo voli ప్రయాణ* ట్రిప్* यात्रा* ट्रिप*'),
  Food: matcher('food* dinner* lunch* restaurant* cook* recipe* pizza* biryani* comida* cena* cibo ఫుడ్* భోజన* खाना खाने*'),
  Shopping: matcher('shop shops shopping store stores fashion* deal deals clothes compra* moda షాపింగ్* शॉपिंग*'),
  Technology: matcher('tech* phone* gadget* laptop* computer* earbud* tecnolog* టెక్నాలజీ* टेक्नोलॉजी*'),
  Movies: matcher('movie* film* cinema* pelicula* సినిమా* फिल्म* मूवी*'),
  Music: matcher('music* song* concert* musica సంగీత* संगीत* गाना गाने'),
  Sports: matcher('sport* cricket* football* soccer* basketball* tennis* baseball* deporte* calcio క్రికెట్* క్రీడ* क्रिकेट* खेल*'),
  Beauty: matcher('beauty makeup make-up skincare skin lipstick perfume fragrance cologne belleza maquillaje bellezza trucco బ్యూటీ* मेकअप* ब्यूटी*'),
  Footwear: matcher('shoe shoes sneaker* footwear sandal* slipper* flip-flop* trainers boots zapat* scarpe చెప్పులు* షూ* जूते* चप्पल*'),
};
/** The interests that a card's name or a post is about. */
export const interestsIn = (texts: string[]): Interest[] => {
  const tokens = texts.map(tokensOf).flat();
  return interests.filter((interest) => tokens.some(words[interest]));
};

/** What a person likes: found in their cards and posts, then changed by their own choices. */
export function interestsOf(texts: string[], { added, removed }: AdChoices): Interest[] {
  const found = interestsIn(texts);
  return interests.filter((interest) => !removed.includes(interest) && (added.includes(interest) || found.includes(interest)));
}

export const isRunning = (ad: Ad, now: number) => (ad.startsAt ?? 0) <= now && ad.endsAt > now && (ad.views === undefined || (ad.seen ?? 0) < ad.views);
/** One more person saw it. */
export const seenOnce = (ad: Ad): Ad => (ad.views === undefined ? ad : { ...ad, seen: (ad.seen ?? 0) + 1 });

export type ShownAd = { ad: Ad; /** The interest it matches, unless it's shown to everyone or it's the person's own. */ because?: Interest };

/** What the phone knows about the person seeing the ads. None of it is sent to the business. */
export type Audience = { likes: Interest[]; country?: string; language: Language; choices: AdChoices; now: number; here?: Here; /** How many app openings today showed each ad. */ shows?: Record<string, number> };
export const adsRefreshMs = 60 * 60_000;
/** Every hour another ad comes first, so businesses with the same audience share the best place. */
function takeTurns<Item>(items: Item[], now: number): Item[] {
  const start = items.length ? Math.floor(now / adsRefreshMs) % items.length : 0;
  return [...items.slice(start), ...items.slice(0, start)];
}
/** Whether the person is in the ad's area. Worked out on the phone: where the person is never leaves it for this. */
export function isInArea(area: AdArea | undefined, here: Here | undefined): boolean {
  if (!area) return true;
  if (!here?.country || here.country !== area.country) return false;
  if (area.kind === 'country') return true;
  if (area.kind === 'region') return !!here.region && here.region.toLowerCase() === area.region.toLowerCase();
  if (here.lat === undefined || here.lon === undefined) return false;
  return area.places.some((place) => kmBetween(place, { lat: here.lat!, lon: here.lon! }) <= area.km);
}
/** Whether it's one of the ad's hours and days, in the person's own time. */
export const isOnNow = (hours: AdHours | undefined, at: Date) => !hours
  || ((!hours.days?.length || hours.days.includes(at.getDay())) && (hours.from === undefined || hours.to === undefined || (at.getHours() >= hours.from && at.getHours() < hours.to)));
export function kmBetween(a: { lat: number; lon: number }, b: { lat: number; lon: number }) {
  const rad = (deg: number) => (deg * Math.PI) / 180;
  const [dLat, dLon] = [rad(b.lat - a.lat), rad(b.lon - a.lon)];
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}
/** Each ad shows on at most this many app openings a day, so the same one doesn't follow a person around. */
export const mostShowsADay = 2;
const isFor = (ad: Ad, { country, language, here, now, shows }: Audience) => (ad.isReal ? isInArea(ad.area, here) && isOnNow(ad.hours, new Date(now)) && (shows?.[ad.id] ?? 0) < mostShowsADay
  : !ad.country || ad.country === country) && (!ad.language || ad.language === language);

/** The person's own first, then ads for what they like, then the rest. Ads for another country or language, and hidden businesses, never show. */
function ranked(ads: Ad[], audience: Audience): ShownAd[] {
  const { likes, choices, now } = audience;
  const open = ads.filter((ad) => ad.isPaid && isRunning(ad, now));
  const others = open.filter((ad) => !ad.isMine && isFor(ad, audience) && !choices.hidden.includes(ad.businessID));
  const isLiked = (ad: Ad) => choices.usesInterests && likes.includes(ad.interest);
  return [
    ...open.filter((ad) => ad.isMine).map((ad) => ({ ad })),
    ...takeTurns(others.filter(isLiked), now).map((ad) => ({ ad, because: ad.interest })),
    ...takeTurns(others.filter((ad) => !isLiked(ad)), now).map((ad) => ({ ad })),
  ];
}

/** Paid ads for the main Status page. Businesses the person follows are left out, because their posts already show in the row on top. */
export const adsFor = (ads: Ad[], { follows, ...audience }: Audience & { follows: string[] }) =>
  ranked(ads.filter((ad) => !ad.video && (ad.isMine || !follows.includes(ad.businessID))), audience);

/** The videos in the Huddle spot. */
export const videoAdsFor = (ads: Ad[], audience: Audience) => ranked(ads.filter((ad) => ad.video), audience);
