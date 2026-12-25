// Business posts and paid ads on Status. Ads are picked on the phone, from Status cards and posts and never from chats.
import type { Language } from './language.ts';
import { matcher, tokensOf } from './understand.ts';

/** Health, politics, religion and money troubles are left out on purpose: ads must never be picked by them. */
export const interests = ['Travel', 'Food', 'Shopping', 'Technology', 'Movies', 'Music', 'Sports'] as const;
export type Interest = (typeof interests)[number];

/** Ads by a business on this phone have `isMine`. A post for followers is free and has no `isPaid`. */
export type Ad = { id: string; businessID: string; name: string; title: string; text: string; interest: Interest; isPaid: boolean; endsAt: number; /** Views paid for, and seen so far. A post for followers has none. */ views?: number; seen?: number; /** What tapping the ad asks the business. */ ask?: string; isMine?: boolean; /** A paid video for the Huddle spot on Status. It never shows among the other ads. */ video?: string; /** Only people with this country's phone code see it. */ country?: string; /** Only people who use Huddle in this language see it. */ language?: Language };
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
export type AdLength = (typeof adLengths)[number];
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

export const isRunning = (ad: Ad, now: number) => ad.endsAt > now && (ad.views === undefined || (ad.seen ?? 0) < ad.views);
/** One more person saw it. */
export const seenOnce = (ad: Ad): Ad => (ad.views === undefined ? ad : { ...ad, seen: (ad.seen ?? 0) + 1 });

export type ShownAd = { ad: Ad; /** The interest it matches, unless it's shown to everyone or it's the person's own. */ because?: Interest };

/** What the phone knows about the person seeing the ads. None of it is sent to the business. */
export type Audience = { likes: Interest[]; country?: string; language: Language; choices: AdChoices; now: number };
export const adsRefreshMs = 60 * 60_000;
/** Every hour another ad comes first, so businesses with the same audience share the best place. */
function takeTurns<Item>(items: Item[], now: number): Item[] {
  const start = items.length ? Math.floor(now / adsRefreshMs) % items.length : 0;
  return [...items.slice(start), ...items.slice(0, start)];
}
const isFor = (ad: Ad, { country, language }: Audience) => (!ad.country || ad.country === country) && (!ad.language || ad.language === language);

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
