// Live Connect: one-to-one video and group lives with verified people, by topic, in the Live tab.
// This holds what the screens need to know: the topics, the filters, and how many are online for each.

/** What people come to talk about. About purpose, never looks: who they talk with is a filter, not a topic. */
export const connectTopics = [
  { id: 'motivation', title: 'Motivation', about: 'Pep talks, goals and check-ins' },
  { id: 'friendship', title: 'Friendship', about: 'Easy chats and new friends' },
  { id: 'travel', title: 'Travel', about: 'Travelers live from where they are' },
  { id: 'general', title: 'General talk', about: 'Chit chat, news, movies and sports' },
  { id: 'love', title: 'Love and relationships', about: 'Advice on dating, family and confidence' },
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
export type FollowedLive = { id: string; name: string; kind: 'star' | 'connect'; title?: string; topic?: ConnectTopic; mode?: ConnectMode; startedAt: number };
