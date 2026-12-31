// The group games besides Prediction, all on the same weekly points board (see predictions.ts):
// - Most likely: "Who will get married first?" The group's members are the answers. Votes are secret; only the
//   totals show, once voting closes or everyone has voted. No points: it's for fun.
// - Two truths and a lie: someone writes three things about themselves, one a lie. The others guess the lie; when it
//   closes, the lie is shown and each right guess is a point.
// - Whose song?: everyone secretly adds a favourite song. When adding closes, the songs show without names and the
//   group guesses whose each one is. When guessing closes, the owners are shown and each right guess is a point.
// Guesses and votes stay on Huddle's server until the reveal. None of these use AI, so they cost nothing.

export const partyLimits = { question: 140, line: 120, song: 80, link: 300, openPerMember: 3, shortestMs: 10 * 60_000, longestMs: 7 * 86_400_000, fewestSongs: 3, mostChoices: 30 };
export type PartyKind = 'likely' | 'truths' | 'song';

/** Ready questions for Most likely; anyone can write their own. */
export const likelyIdeas = [
  'Who will get married first?', 'Who will be late to the next party?', 'Who would survive longest on an island?',
  'Who will become famous?', 'Who will forget a birthday this year?', 'Who would win a cooking contest?',
  'Who replies last in this group?', 'Who will move abroad first?',
];
/** How long a round stays open, to pick from. */
export const partyLengths = [
  { label: '1 hour', ms: 3_600_000 }, { label: 'Tonight', ms: 6 * 3_600_000 }, { label: '1 day', ms: 86_400_000 }, { label: '3 days', ms: 3 * 86_400_000 },
] as const;

/** A member as an answer: a code that stays the same in this group, never their account. */
export type Choice = { code: string; name: string; isMe: boolean };
type Base = { id: string; by: string; isMine: boolean; at: number; closesAt: number; isDone: boolean; canRemove: boolean; members: number };
export type LikelyRound = Base & { kind: 'likely'; question: string; choices: Choice[]; voted: number; myVote?: string; results?: { code: string; name: string; votes: number }[] };
export type TruthsRound = Base & { kind: 'truths'; lines: string[]; guessed: number; myGuess?: number; lie?: number; rightNames?: string[] };
export type SongRound = Base & {
  kind: 'song'; addUntil: number; phase: 'adding' | 'guessing' | 'done'; added: number; mySong?: { title: string; link?: string };
  /** While guessing and after: the songs without names, and who can be guessed. */
  songs?: { id: string; title: string; link?: string; isMine: boolean; myGuess?: string; owner?: Choice; rightCount?: number }[];
  choices?: Choice[]; tooFew?: boolean;
};
export type PartyRound = LikelyRound | TruthsRound | SongRound;

const clean = (value: unknown, most: number) => (typeof value === 'string' ? value.replace(/[\u0000-\u001f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, most) : '');
const isTime = (value: unknown, now: number, from = now) => typeof value === 'number' && value >= from + partyLimits.shortestMs && value <= now + partyLimits.longestMs;

/** A new round as typed, tidied, or why not. */
export function tidyRound(body: Record<string, unknown>, now: number):
  | { kind: 'likely'; question: string; closesAt: number }
  | { kind: 'truths'; lines: string[]; lie: number; closesAt: number }
  | { kind: 'song'; addUntil: number; closesAt: number }
  | { problem: 'request' } {
  const closesAt = body.closesAt;
  if (body.kind === 'likely') {
    const question = clean(body.question, partyLimits.question);
    return question && isTime(closesAt, now) ? { kind: 'likely', question, closesAt: closesAt as number } : { problem: 'request' };
  }
  if (body.kind === 'truths') {
    const lines = (Array.isArray(body.lines) ? body.lines : []).map((one) => clean(one, partyLimits.line));
    const lie = body.lie;
    const isDifferent = new Set(lines.map((one) => one.toLowerCase())).size === 3;
    return lines.length === 3 && lines.every(Boolean) && isDifferent && Number.isInteger(lie) && (lie as number) >= 0 && (lie as number) < 3 && isTime(closesAt, now)
      ? { kind: 'truths', lines, lie: lie as number, closesAt: closesAt as number } : { problem: 'request' };
  }
  if (body.kind === 'song') {
    const addUntil = body.addUntil;
    return isTime(addUntil, now) && isTime(closesAt, now, addUntil as number) ? { kind: 'song', addUntil: addUntil as number, closesAt: closesAt as number } : { problem: 'request' };
  }
  return { problem: 'request' };
}

/** A song as added: its name, and a link only if it is a plain https one. */
export function tidySong(body: { title?: unknown; link?: unknown }): { title: string; link?: string } | undefined {
  const title = clean(body.title, partyLimits.song);
  if (!title) return undefined;
  const link = typeof body.link === 'string' ? body.link.trim() : '';
  if (!link) return { title };
  if (link.length > partyLimits.link || !/^https:\/\/[a-z0-9.-]+\.[a-z]{2,}(\/[^\s<>"]*)?$/i.test(link)) return undefined;
  return { title, link };
}

/** Totals for Most likely, most votes first; a tie goes by name. Who voted for whom is never shown. */
export function tally(votes: Record<string, string>, choices: { code: string; name: string }[]) {
  return choices.map((one) => ({ ...one, votes: Object.values(votes).filter((code) => code === one.code).length }))
    .filter((one) => one.votes > 0).sort((a, b) => b.votes - a.votes || a.name.localeCompare(b.name));
}

/** The order songs show in: mixed, but the same for everyone in the round, so nobody can tell whose came first. */
export function songOrder<T extends { id: string }>(songs: T[], seed: string): T[] {
  const score = (id: string) => { let hash = 2166136261; for (const char of `${seed}|${id}`) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619); return hash >>> 0; };
  return [...songs].sort((a, b) => score(a.id) - score(b.id));
}
