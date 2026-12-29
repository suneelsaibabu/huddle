/**
 * Counts, with no name, which parts of Huddle are used, for its owner's totals. The app sets who receives the counts;
 * nothing is counted until then, or while "Help improve Huddle" is off. Never message text, contacts or places.
 */
export type Feature =
  | 'chats' | 'messages' | 'groups' | 'calls' | 'askAI' | 'aiInChat' | 'status' | 'statusPost' | 'reviews' | 'dealOpen' | 'live' | 'liveStart' | 'liveWatch' | 'liveGift'
  | 'charityGift' | 'starLive' | 'liveConnect' | 'businesses' | 'businessChat' | 'booking' | 'seatBooking' | 'businessPage' | 'promotion' | 'followerPost' | 'cineChat' | 'dating' | 'docs' | 'polls' | 'location';

let counter: ((feature: Feature) => void) | undefined;
export const setUsageCounter = (count: typeof counter) => { counter = count; };
export const countUse = (feature: Feature) => counter?.(feature);

/** The day as the server counts it, in UTC. */
export const usageDay = (at = Date.now()) => new Date(at).toISOString().slice(0, 10);

/** Counts waiting to be sent, as { feature: times }. */
export function addUse(waiting: Partial<Record<Feature, number>>, feature: Feature) {
  waiting[feature] = Math.min(500, (waiting[feature] ?? 0) + 1);
  return waiting;
}
