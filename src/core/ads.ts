// Business posts and paid ads on Status. Ads are picked on the phone, from Status cards and posts and never from chats.
import { matcher, tokensOf } from './understand.ts';

/** Health, politics, religion and money troubles are left out on purpose: ads must never be picked by them. */
export const interests = ['Travel', 'Food', 'Shopping', 'Technology', 'Movies', 'Music', 'Sports'] as const;
export type Interest = (typeof interests)[number];

/** Ads by a business on this phone have `isMine`. A post for followers is free and has no `isPaid`. */
export type Ad = { id: string; businessID: string; name: string; title: string; text: string; interest: Interest; isPaid: boolean; endsAt: number; /** What tapping the ad asks the business. */ ask?: string; isMine?: boolean; /** A paid video for the Huddle spot on Status. It never shows among the other ads. */ video?: string };
export type AdChoices = { usesInterests: boolean; added: Interest[]; removed: Interest[]; hidden: string[] };
export const usualAdChoices: AdChoices = { usesInterests: true, added: [], removed: [], hidden: [] };

export const adTitleLength = 40;
export const adTextLength = 120;
const day = 24 * 60 * 60 * 1000;
export const followerPostDays = 1;
/** Sample prices, as a share of the country's monthly Huddle Plus price. Paid once: an ad never renews by itself. */
export const adLengths = [{ days: 1, factor: 1 }, { days: 3, factor: 3 }, { days: 7, factor: 6 }] as const;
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

export const isRunning = (ad: Ad, now: number) => ad.endsAt > now;

export type ShownAd = { ad: Ad; /** The interest it matches, unless it's shown to everyone or it's the person's own. */ because?: Interest };
export const maxAds = 2;

/**
 * Paid ads for the main Status page. Businesses the person follows are left out, because their posts already show in the row on top.
 * Ads that match an interest come alone. With no match, or with interests off, one ad for everyone shows.
 */
export function adsFor(ads: Ad[], { likes, follows, choices, now }: { likes: Interest[]; follows: string[]; choices: AdChoices; now: number }): ShownAd[] {
  const open = ads.filter((ad) => ad.isPaid && !ad.video && isRunning(ad, now) && !choices.hidden.includes(ad.businessID));
  const mine = open.filter((ad) => ad.isMine).slice(0, 1).map((ad) => ({ ad }));
  const others = open.filter((ad) => !ad.isMine && !follows.includes(ad.businessID));
  const matched = choices.usesInterests ? others.filter((ad) => likes.includes(ad.interest)).map((ad) => ({ ad, because: ad.interest })) : [];
  return [...mine, ...(matched.length ? matched : others.slice(0, 1).map((ad) => ({ ad })))].slice(0, maxAds);
}

/** The videos in the Huddle spot: the person's own first, then what they like. Hidden businesses stay hidden. */
export function videoAdsFor(ads: Ad[], { likes, choices, now }: { likes: Interest[]; choices: AdChoices; now: number }): ShownAd[] {
  const rank = (ad: Ad) => (ad.isMine ? 0 : choices.usesInterests && likes.includes(ad.interest) ? 1 : 2);
  return ads.filter((ad) => ad.isPaid && ad.video && isRunning(ad, now) && !choices.hidden.includes(ad.businessID))
    .sort((a, b) => rank(a) - rank(b)).map((ad) => ({ ad, because: rank(ad) === 1 ? ad.interest : undefined }));
}
