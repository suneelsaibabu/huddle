// Live Reels: which lives someone sees, and in what order. Language first, then their region, then what they like to
// watch. What they like isn't asked: this phone learns it from what they watch, skip and follow. On day one the phone's
// language and country decide.

/** The languages a live can be in, by short code, with their English names. */
export const liveLanguages: { id: string; name: string }[] = [
  { id: 'te', name: 'Telugu' }, { id: 'hi', name: 'Hindi' }, { id: 'ta', name: 'Tamil' }, { id: 'kn', name: 'Kannada' },
  { id: 'ml', name: 'Malayalam' }, { id: 'mr', name: 'Marathi' }, { id: 'bn', name: 'Bengali' }, { id: 'gu', name: 'Gujarati' },
  { id: 'pa', name: 'Punjabi' }, { id: 'ur', name: 'Urdu' }, { id: 'en', name: 'English' }, { id: 'es', name: 'Spanish' },
  { id: 'pt', name: 'Portuguese' }, { id: 'fr', name: 'French' }, { id: 'de', name: 'German' }, { id: 'it', name: 'Italian' },
  { id: 'ar', name: 'Arabic' }, { id: 'zh', name: 'Chinese' }, { id: 'ja', name: 'Japanese' }, { id: 'ko', name: 'Korean' },
];
export const liveLanguageName = (id?: string) => liveLanguages.find((one) => one.id === id)?.name;

/** The languages spoken most in a country, most spoken first. English is added last where it isn't listed. */
const countryLanguages: Record<string, string[]> = {
  IN: ['hi', 'te', 'ta', 'kn', 'ml', 'mr', 'bn', 'gu', 'pa', 'ur', 'en'],
  PK: ['ur', 'pa', 'en'], BD: ['bn', 'en'], LK: ['ta', 'en'], NP: ['hi', 'en'],
  US: ['en', 'es'], CA: ['en', 'fr'], GB: ['en'], AU: ['en'], IE: ['en'], NZ: ['en'],
  ES: ['es'], MX: ['es'], AR: ['es'], CO: ['es'], CL: ['es'], PE: ['es'], BR: ['pt'], PT: ['pt'],
  FR: ['fr'], DE: ['de'], IT: ['it'], AE: ['ar', 'en', 'hi'], SA: ['ar'], EG: ['ar'], CN: ['zh'], JP: ['ja'], KR: ['ko'],
};

/**
 * The language chips for someone, in order: the phone's language first, then the app's language, then the country's
 * languages. Only languages a live can be in.
 */
export function languageChips(country: string | undefined, phone: string | undefined, appLanguage?: string) {
  const order = [phone, appLanguage, ...(countryLanguages[country?.toUpperCase() ?? ''] ?? []), 'en'];
  return [...new Set(order.filter((one): one is string => !!one && liveLanguages.some((language) => language.id === one)))];
}

/** The phone's own language as a short code, such as te from te-IN. */
export function phoneLanguageCode(locale: string) { return locale.toLowerCase().split(/[-_]/)[0] || undefined; }

/** What this phone learned someone likes: a score for each topic. */
export type Interest = Record<string, number>;
const most = 20;
/** Watched for a while, skipped quickly, or followed: the topic's score moves, kept between -most and most. */
export function learn(interest: Interest, topic: string | undefined, what: 'watch' | 'skip' | 'follow'): Interest {
  if (!topic) return interest;
  const step = what === 'follow' ? 3 : what === 'watch' ? 1 : -1;
  return { ...interest, [topic]: Math.max(-most, Math.min(most, (interest[topic] ?? 0) + step)) };
}

export type ReelLive = { id: string; name: string; viewers: number; startedAt: number; isStar?: boolean; topic?: string; country?: string; language?: string };
export type ReelsChoice = {
  scope: 'country' | 'world';
  /** The chip picked, if any. With none, the whole country shows. */
  language?: string;
  country?: string;
  /** This person's languages, most wanted first: the chips' order. */
  languages: string[];
  interest: Interest;
};

/**
 * The lives for Reels, in order.
 * - My country: lives from this country, and stars in one of this person's languages wherever they are. Far-away
 *   lives that aren't stars show only in World.
 * - A chip: only lives in that language.
 * - The order: the person's languages first (the phone's first), then their own country, then what they like, then
 *   the busiest.
 * - Stars show now and then: at most one in every five, so Reels stays mostly everyone else.
 */
export function reelsOrder<L extends ReelLive>(lives: L[], choice: ReelsChoice): L[] {
  const speaks = (live: L) => !!live.language && choice.languages.includes(live.language);
  const shown = lives.filter((live) => {
    if (choice.language && live.language !== choice.language) return false;
    if (choice.scope === 'world') return true;
    return (!!choice.country && live.country === choice.country) || (!!live.isStar && speaks(live));
  });
  const languageRank = (live: L) => { const at = live.language ? choice.languages.indexOf(live.language) : -1; return at < 0 ? choice.languages.length : at; };
  const sorted = [...shown].sort((a, b) => languageRank(a) - languageRank(b)
    || Number(b.country === choice.country) - Number(a.country === choice.country)
    || (choice.interest[b.topic ?? ''] ?? 0) - (choice.interest[a.topic ?? ''] ?? 0)
    || b.viewers - a.viewers || a.startedAt - b.startedAt);
  const stars = sorted.filter((live) => live.isStar);
  const others = sorted.filter((live) => !live.isStar);
  const order: L[] = [];
  for (const [at, live] of others.entries()) {
    order.push(live);
    if (at % 4 === 3 && stars.length) order.push(stars.shift()!);
  }
  // Few others: stars fill the rest, so Reels isn't empty while stars are live.
  return [...order, ...stars];
}
