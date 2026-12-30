// The Prediction game, played in a group. Anyone writes a question with 2–6 answers, such as "Who comes late to the
// party?". Everyone guesses before it closes; nobody sees anyone's guess until the answer is out. The writer, or a group
// admin, then taps the right answer, and each right guess is a point on the group's weekly board. Admins can remove any
// question or turn the games off. It uses no AI, so it costs nothing.

export const predictionLimits = { question: 140, option: 50, options: 6, openPerMember: 5, shortestMs: 10 * 60_000, longestMs: 14 * 86_400_000 };

/** When guessing closes, to pick from. */
export const predictionLengths = [
  { label: '1 hour', ms: 3_600_000 }, { label: 'Tonight', ms: 6 * 3_600_000 }, { label: '1 day', ms: 86_400_000 },
  { label: '3 days', ms: 3 * 86_400_000 }, { label: '1 week', ms: 7 * 86_400_000 },
] as const;

/** Ready ideas to start from; the person can change every word. */
export const predictionIdeas: { topic: string; question: string; options: string[] }[] = [
  { topic: 'Party', question: 'Who will come late to the party?', options: [] },
  { topic: 'Party', question: 'What colour will the birthday person wear?', options: ['Black', 'White', 'Blue', 'Red'] },
  { topic: 'Party', question: 'How many people will turn up?', options: ['Under 10', '10 to 20', 'More than 20'] },
  { topic: 'Cricket', question: 'Who will win the match?', options: [] },
  { topic: 'Cricket', question: 'Who will be player of the match?', options: [] },
  { topic: 'Cricket', question: 'Will anyone score a century?', options: ['Yes', 'No'] },
  { topic: 'Exams', question: 'Who will get the top marks?', options: [] },
  { topic: 'Exams', question: 'Will the results come out this week?', options: ['Yes', 'No'] },
  { topic: 'Movies', question: 'Will the new movie be a hit?', options: ['Blockbuster', 'Hit', 'Average', 'Flop'] },
];
export const ideaTopics = [...new Set(predictionIdeas.map((idea) => idea.topic))];

/** A question as someone sees it. Guesses of others show only once the answer is out. */
export type Prediction = {
  id: string; question: string; options: string[]; closesAt: number; at: number;
  by: string; isMine: boolean; canAnswer: boolean; canRemove: boolean;
  guessed: number; members: number; myGuess?: number;
  /** Once answered: the right answer, and who picked each one, by name. */
  answer?: number; picks?: string[][];
};
export type BoardRow = { code: string; name: string; points: number; isMe: boolean };
export type PredictionBoard = { questions: Prediction[]; board: BoardRow[]; lastCrown?: { name: string; points: number; isMe: boolean }; gamesOff?: boolean; isAdmin: boolean };

/** A question and its answers as typed, tidied, or why not. */
export function tidyPrediction(body: { question?: unknown; options?: unknown; closesAt?: unknown }, now: number): { question: string; options: string[]; closesAt: number } | { problem: string } {
  const clean = (value: unknown, most: number) => (typeof value === 'string' ? value.replace(/[\u0000-\u001f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, most) : '');
  const question = clean(body.question, predictionLimits.question);
  const seen = new Set<string>();
  const options = (Array.isArray(body.options) ? body.options : []).flatMap((one) => {
    const text = clean(one, predictionLimits.option);
    if (!text || seen.has(text.toLowerCase())) return [];
    seen.add(text.toLowerCase());
    return [text];
  }).slice(0, predictionLimits.options);
  const closesAt = Number(body.closesAt);
  if (!question || options.length < 2) return { problem: 'request' };
  if (!(closesAt >= now + predictionLimits.shortestMs && closesAt <= now + predictionLimits.longestMs)) return { problem: 'request' };
  return { question, options, closesAt };
}

/** The week a time is in, from Monday 00:00 UTC, as its date: everyone in a group shares the same board. */
export function weekOf(at: number): string {
  const day = new Date(at);
  const back = (day.getUTCDay() + 6) % 7;
  return new Date(Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate() - back)).toISOString().slice(0, 10);
}
export const lastWeekOf = (at: number) => weekOf(at - 7 * 86_400_000);

/** The board, most points first; a tie goes by name. */
export const sortBoard = (rows: BoardRow[]) => [...rows].sort((a, b) => b.points - a.points || a.name.localeCompare(b.name));

