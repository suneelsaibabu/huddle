// Call history: real calls between friends only, from Huddle's server. Missed calls, favorites and the day groups.
export type CallState = 'ringing' | 'live' | 'answered' | 'missed' | 'declined';
export type CallRecord = { id: string; isVideo: boolean; at: number; isOutgoing: boolean; with: { username?: string; name: string; photo?: string }; state: CallState; seconds?: number;
  /** A group call: the group, who started it, and who is on it now. */ isGroup?: boolean; group?: string; from?: { username?: string; name: string; photo?: string }; people?: { username?: string; name: string; photo?: string }[]; /** Once answered: where to join for sound and video, and the pass in. */ media?: { url: string; token: string } };
export type CallFilter = 'All' | 'Missed' | 'Video' | 'Voice';
export const callFilters: CallFilter[] = ['All', 'Missed', 'Video', 'Voice'];

/** Missed means a call to you that nobody answered. A call you made that wasn't answered is "No answer". */
export const isMissed = (call: CallRecord) => !call.isOutgoing && call.state === 'missed';

export function callWords(call: CallRecord): string {
  if (call.state === 'ringing') return call.isOutgoing ? 'Calling' : 'Ringing';
  if (call.state === 'live') return 'On the call';
  if (call.isOutgoing) return call.state === 'answered' ? 'Outgoing' : call.state === 'declined' ? 'Declined' : 'No answer';
  return call.state === 'answered' ? 'Incoming' : call.state === 'declined' ? 'You declined' : 'Missed';
}

/** "45 sec", "3 min", "1 hr 5 min". */
export function lengthText(seconds: number) {
  if (seconds < 60) return `${Math.max(1, seconds)} sec`;
  const minutes = Math.round(seconds / 60);
  return minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} hr${minutes % 60 ? ` ${minutes % 60} min` : ''}`;
}

export const filterCalls = (calls: CallRecord[], filter: CallFilter, query = '') => {
  const words = query.trim().toLowerCase().replace(/^@/, '');
  return calls.filter((call) => (filter === 'All' || (filter === 'Missed' ? isMissed(call) : filter === 'Video' ? call.isVideo : !call.isVideo))
    && (!words || call.with.name.toLowerCase().includes(words) || (call.with.username ?? '').includes(words)));
};

/** Starred people first, then the ones you call most, at most 8. */
export function favoritesOf(calls: CallRecord[], starred: string[], friends: { username: string; name: string }[]) {
  const counts = new Map<string, number>();
  for (const call of calls) if (call.with.username && !call.isGroup) counts.set(call.with.username, (counts.get(call.with.username) ?? 0) + 1);
  const known = new Map(friends.map((one) => [one.username, one]));
  const often = [...counts.entries()].filter(([username, count]) => count >= 2 && !starred.includes(username) && known.has(username)).sort((a, b) => b[1] - a[1]).map(([username]) => username);
  return [...starred.filter((username) => known.has(username)), ...often].slice(0, 8).map((username) => known.get(username)!);
}

/** Missed calls since you last opened Calls. */
export const missedSince = (calls: CallRecord[], seenAt: number) => calls.filter((call) => isMissed(call) && call.at > seenAt).length;

/** Calls grouped Today, Yesterday, then by day, newest first. `dayName` names a day for the language. */
export function byDay(calls: CallRecord[], now: number, dayName: (at: number) => string) {
  const start = new Date(now); start.setHours(0, 0, 0, 0);
  const today = start.getTime();
  const groups: { title: string; calls: CallRecord[] }[] = [];
  for (const call of calls) {
    const title = call.at >= today ? 'Today' : call.at >= today - 86_400_000 ? 'Yesterday' : dayName(call.at);
    const last = groups.at(-1);
    if (last?.title === title) last.calls.push(call); else groups.push({ title, calls: [call] });
  }
  return groups;
}
