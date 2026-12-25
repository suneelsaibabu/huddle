// Polls in a chat: a question, two to six options, and a deadline. AI can suggest the options. When it closes, the winner
// shows, and a movie that wins opens its seats right there.
import { movies, searchMovies } from './catalog.ts';

export type Poll = { id: string; by: string; question: string; options: string[]; closesAt: number; /** Each person's pick, by person id. */ votes: Record<string, number> };
export const pollLimits = { options: 6, option: 60, question: 140, shortestMs: 5 * 60_000, longestMs: 7 * 86_400_000 };
/** Deadlines to pick from. */
export const pollLengths = [{ label: '1 hour', ms: 3_600_000 }, { label: 'Tonight', ms: 6 * 3_600_000 }, { label: '1 day', ms: 86_400_000 }, { label: '3 days', ms: 3 * 86_400_000 }] as const;

/** A poll as sent, tidied, or nothing if it isn't one. Options are trimmed, and repeats dropped. */
export function tidyPoll(poll: { id?: unknown; question?: unknown; options?: unknown; closesAt?: unknown }, by: string, sentAt: number): Poll | undefined {
  const question = typeof poll.question === 'string' ? poll.question.trim().replace(/\s+/g, ' ').slice(0, pollLimits.question) : '';
  const seen = new Set<string>();
  const options = (Array.isArray(poll.options) ? poll.options : []).flatMap((option) => {
    const text = typeof option === 'string' ? option.trim().replace(/\s+/g, ' ').slice(0, pollLimits.option) : '';
    if (!text || seen.has(text.toLowerCase())) return [];
    seen.add(text.toLowerCase());
    return [text];
  }).slice(0, pollLimits.options);
  const closesAt = Number(poll.closesAt);
  if (typeof poll.id !== 'string' || !poll.id || !question || options.length < 2) return undefined;
  if (!(closesAt >= sentAt + pollLimits.shortestMs && closesAt <= sentAt + pollLimits.longestMs)) return undefined;
  return { id: poll.id, by, question, options, closesAt, votes: {} };
}

/** A vote, or a changed vote, while the poll is open. */
export function vote(poll: Poll, person: string, option: number, at: number): Poll {
  if (at >= poll.closesAt || !Number.isInteger(option) || option < 0 || option >= poll.options.length) return poll;
  return { ...poll, votes: { ...poll.votes, [person]: option } };
}

export const counts = (poll: Poll) => poll.options.map((_, i) => Object.values(poll.votes).filter((pick) => pick === i).length);
/** Closed once its time is up, or once everyone in the chat voted. */
export const isClosed = (poll: Poll, at: number, people: number) => at >= poll.closesAt || (people > 1 && Object.keys(poll.votes).length >= people);
/** The option with the most votes; a tie goes to the one listed first. Nothing without votes. */
export function winner(poll: Poll): number | undefined {
  const tally = counts(poll);
  const most = Math.max(...tally);
  return most > 0 ? tally.indexOf(most) : undefined;
}

/** The movie an option names, so its seats can be booked. */
export const movieIn = (option: string) => movies.find((movie) => movie.title.toLowerCase() === option.trim().toLowerCase());

/** The ask for AI to suggest options. */
export const optionsAsk = (question: string) =>
  `Suggest 4 short options for a group poll: "${question}". Reply with only the options, one per line, each starting with "- ", at most 6 words each. No other words.`;
/** Options from AI's reply. */
export const optionsFrom = (reply: string) =>
  reply.split('\n').map((line) => line.replace(/^\s*(?:[-*•]|\d+[.)])\s*/, '').replace(/\*\*/g, '').trim()).filter((line) => line && line.length <= pollLimits.option).slice(0, 4);

/** Movie questions get the movies on now, so the winner can be booked. Others go to AI. */
export function localOptions(question: string, now = new Date()): string[] | undefined {
  if (!/\b(movie|film|cinema|watch)\b/i.test(question)) return undefined;
  return searchMovies('any movie', now).movies.slice(0, 4).map((movie) => movie.title);
}
