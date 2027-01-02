// Live Connect: one-to-one video and group lives with verified people, by topic, in the Live tab.
// This holds what the screens need to know: the topics, the filters, and how many are online for each.

/** What people come to talk about. About purpose, never looks: who they talk with is a filter, not a topic. */
export const connectTopics = [
  { id: 'motivation', title: 'Motivation', about: 'Pep talks, goals and check-ins' },
  { id: 'friendship', title: 'Friendship', about: 'Easy chats and new friends' },
  { id: 'travel', title: 'Travel', about: 'Travelers live from where they are' },
  { id: 'general', title: 'General talk', about: 'Chit chat, news, movies and sports' },
  { id: 'love', title: 'Love and relationships', about: 'Advice on friendship, family and confidence' },
  { id: 'fitness', title: 'Fitness', about: 'Live workouts, yoga and coaching' },
] as const;
export type ConnectTopic = (typeof connectTopics)[number]['id'];

/** Who to talk with. */
export const talkWith = [{ id: 'any', title: 'Anyone' }, { id: 'f', title: 'Women' }, { id: 'm', title: 'Men' }] as const;
export type TalkWith = (typeof talkWith)[number]['id'];

/** Stay in your own country, or meet people anywhere. */
export type ConnectScope = 'my' | 'world';

/** How a provider is online: one-to-one calls, or a group live where only the host is on video. */
export type ConnectMode = 'call' | 'group';

/**
 * Who's online now, from Huddle's server: how many providers for each topic, gender, country and way of talking,
 * keyed `topic|gender|country|mode`, such as `travel|f|IN|group`. Only counts: no names until someone connects.
 */
export type OnlineCounts = Record<string, number>;

export const onlineKey = (topic: ConnectTopic, gender: 'f' | 'm', country: string, mode: ConnectMode) => `${topic}|${gender}|${country}|${mode}`;

/** How many are online for a topic, or all topics, with the filters picked: people to call, and group lives on now. */
export function countOnline(counts: OnlineCounts, { topic, gender = 'any', scope = 'my', country }: { topic?: ConnectTopic; gender?: TalkWith; scope?: ConnectScope; country?: string }) {
  let people = 0;
  let groups = 0;
  for (const [key, n] of Object.entries(counts)) {
    const [itsTopic, itsGender, itsCountry, mode] = key.split('|');
    if (!Number.isFinite(n) || n <= 0) continue;
    if (topic && itsTopic !== topic) continue;
    if (gender !== 'any' && itsGender !== gender) continue;
    if (scope === 'my' && itsCountry !== country) continue;
    if (mode === 'group') groups += n;
    else people += n;
  }
  return { people, groups };
}

/** How many countries have someone online. */
export function countriesOnline(counts: OnlineCounts) {
  return new Set(Object.entries(counts).filter(([, n]) => n > 0).map(([key]) => key.split('|')[2])).size;
}

/**
 * Following people who go live, stars and Live Connect providers alike, kept in the same follow list as businesses.
 * A followed person shows in the circles at the top of Live whenever they're live.
 */
export const liveFollowID = (id: string) => `live:${id}`;
export const followedLiveIDs = (follows: string[]) => follows.filter((one) => one.startsWith('live:')).map((one) => one.slice('live:'.length));

/** Someone followed who's live now, from Huddle's server: a star, or a provider in a Live Connect topic. */
export type FollowedLive = { id: string; name: string; kind: 'star' | 'connect' | 'creator'; title?: string; topic?: ConnectTopic; mode?: ConnectMode; startedAt: number; isCharity?: boolean;
  /** A private live: whether it's started, and whether this person paid (or is a top fan) and joins free. */
  private?: { price: number; isOn: boolean; isPaid: boolean; isFree: boolean } };
/** Someone who goes live, as Huddle's server lists them for search, profiles and the Following list. */
export type StarCard = { id: string; name: string; kind: 'star' | 'connect' | 'creator'; isVerified: boolean; knownFor?: string; field?: StarField; country?: string; followers: number; isLive: boolean; isFollowed: boolean };

// Signing up to go live: Live Connect providers, and stars for Star Live. Free to join. Everyone is 18 or older,
// passes an ID check and a live selfie, and gets the Official badge or the star's tick only after the owner approves
// them on the review page.

export type LiveKind = 'connect' | 'star';

/** The languages people can say they talk in. */
export const liveLanguages = ['English', 'Hindi', 'Telugu', 'Tamil', 'Malayalam', 'Kannada', 'Bengali', 'Marathi', 'Gujarati', 'Punjabi', 'Urdu',
  'Arabic', 'Spanish', 'Italian', 'French', 'German', 'Portuguese', 'Korean', 'Japanese', 'Chinese'] as const;

/** What someone fills in to apply. */
export type LiveForm = {
  kind: LiveKind; name: string; bio: string; topics: ConnectTopic[]; languages: string[]; gender?: 'f' | 'm'; /** Not shown when callers pick Women or Men, only under Anyone. */ hidesGender?: boolean;
  country: string; birth: string; knownFor?: string; field?: StarField; link?: string; agreed: boolean;
};

/** What a star does, for searching stars: Actors, Singers, Players, Creators. */
export const starFields = ['actor', 'singer', 'player', 'creator', 'other'] as const;
export type StarField = (typeof starFields)[number];
export const starFieldNames: Record<StarField, string> = { actor: 'Actor', singer: 'Singer', player: 'Player', creator: 'Creator', other: 'Star' };
/** A star's field from what they picked, or, for those from before, a guess from what they're known for. */
export function starFieldOf(field: unknown, knownFor = ''): StarField {
  if (starFields.includes(field as StarField)) return field as StarField;
  if (/actor|actress|film|movie|cinema|hero|tv|serial|director/i.test(knownFor)) return 'actor';
  if (/sing|music|rapper|band|composer|playback/i.test(knownFor)) return 'singer';
  if (/player|cricket|football|soccer|tennis|athlete|sport|chess|boxer|nba|nfl/i.test(knownFor)) return 'player';
  if (/creator|youtube|influencer|vlog|streamer|podcast|comedian|instagram/i.test(knownFor)) return 'creator';
  return 'other';
}

/** Their application as the server keeps it, with where it is in review. */
export type LiveApplication = LiveForm & { id: string; status: 'waiting' | 'approved' | 'declined'; note?: string; at: number; decidedAt?: number; idCheck: 'not-connected' | 'passed' | 'failed' };

/** The IDs that can be checked in a country: Aadhaar or PAN in India, a passport or driving licence elsewhere. */
export const idTypesFor = (country?: string) => (country === 'IN' ? ['Aadhaar', 'PAN card', 'Passport', 'Driving licence'] : ['Passport', 'Driving licence', 'National ID card']);

/** Age in whole years on a day, from a birth date written YYYY-MM-DD; undefined if it isn't a real date. */
export function ageOn(birth: string, today: Date) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(birth);
  if (!match) return undefined;
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day || year < 1900) return undefined;
  let age = today.getUTCFullYear() - year;
  if (today.getUTCMonth() + 1 < month || (today.getUTCMonth() + 1 === month && today.getUTCDate() < day)) age -= 1;
  return age;
}

/**
 * Whether words hold a way to reach someone outside Huddle: a phone number, an email, a link or a handle. Those
 * are blocked in bios and live chat, because that's where fraud and exploitation start. A star's own public page
 * goes in its own field, which only the owner sees while reviewing.
 */
export const hasOffAppContact = (text: string) =>
  /(\+?\d[\d\s().-]{7,}\d)|([\w.+-]+@[\w-]+\.[\w.]+)|(https?:\/\/|www\.)|(\b[\w-]+\.(com|in|net|org|me|io|co|ly|link)\b)|(@[a-z0-9_.]{3,})|\b(whats ?app|telegram|insta(gram)?|snap(chat)?|signal|wechat|line id|paytm|gpay|upi)\b/i.test(text);

/** What's wrong with a form, in words to show, or undefined when it can be sent. */
export function formProblem(form: LiveForm, today: Date): string | undefined {
  if (form.name.trim().length < 2) return 'Write the name people will see.';
  if (form.kind === 'connect' && form.topics.length === 0) return 'Pick at least one topic.';
  if (form.topics.length > 3) return 'Pick up to three topics.';
  if (form.languages.length === 0) return 'Pick the languages you talk in.';
  if (form.kind === 'connect' && !form.gender) return 'Say whether people should find you under Women or Men.';
  if (form.kind === 'star' && (form.knownFor ?? '').trim().length < 2) return 'Say what you’re known for.';
  if (form.link && !/^https:\/\/[^\s]{4,200}$/.test(form.link.trim())) return 'Your public page should be a link starting with https://';
  const age = ageOn(form.birth, today);
  if (age === undefined) return 'Write your date of birth.';
  if (age < 18) return 'You need to be 18 or older to go live on Huddle.';
  if (age > 120) return 'Check your date of birth.';
  if (form.bio.trim().length < 20) return 'Write a few words about yourself, at least 20 letters.';
  if (hasOffAppContact(`${form.name} ${form.bio} ${form.knownFor ?? ''}`)) return 'Leave out phone numbers, emails, links and other apps. People reach you on Huddle.';
  if (!form.agreed) return 'Agree to the rules to send it.';
  return undefined;
}
