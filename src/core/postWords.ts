// Words put on a photo or video status, as in Instagram: each piece has its own font, color, box and size, and sits where
// it was dragged. Places are parts of the picture's frame (0 to 1), so they land in the same spot on every phone.

/** Plain words, words on a dark box, or words on a white box. */
export type WordsLook = 'plain' | 'dark' | 'light';
export type PostWords = { id: string; text: string; font?: string; color: string; look: WordsLook; size: number; at: { x: number; y: number } };

export const wordColors = ['#FFFFFF', '#000000', '#FF453A', '#FF9F0A', '#FFD60A', '#32D74B', '#64D2FF', '#0A84FF', '#BF5AF2', '#FF375F'] as const;
export const wordsLooks: WordsLook[] = ['plain', 'dark', 'light'];
export const wordSizes = { low: 16, high: 64, start: 30 };
/** How many pieces of words one status can have, and how long each can be. */
export const wordsMost = 10;
export const wordsLongest = 200;
export const wordsStartAt = { x: 0.5, y: 0.4 };
/** Dropping words this low, on the trash, deletes them. */
export const trashFrom = 0.9;

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));
/** Keeps a place inside the frame. Words may go lower than the card, so they can reach the trash. */
export const wordsPlace = ({ x, y }: { x: number; y: number }) => ({ x: clamp(x, 0.03, 0.97), y: clamp(y, 0.03, 0.97) });

/** The text color that reads on a look's box: on a white box, white words turn black. */
export const wordsInk = (words: Pick<PostWords, 'color' | 'look'>) => (words.look === 'light' && words.color === '#FFFFFF' ? '#000000' : words.color);

/** A piece of words as saved or received, or nothing if it isn't one. Colors, looks and sizes stay within the choices. */
export function tidyWords(value: unknown): PostWords | undefined {
  if (!value || typeof value !== 'object') return undefined;
  const one = value as Record<string, unknown>;
  const text = typeof one.text === 'string' ? one.text.trim().slice(0, wordsLongest) : '';
  const at = one.at as { x?: unknown; y?: unknown } | undefined;
  if (!text || typeof one.id !== 'string' || !at || typeof at.x !== 'number' || typeof at.y !== 'number' || !Number.isFinite(at.x) || !Number.isFinite(at.y)) return undefined;
  const color = wordColors.find((each) => each === one.color) ?? '#FFFFFF';
  const look = wordsLooks.find((each) => each === one.look) ?? 'plain';
  const size = typeof one.size === 'number' && Number.isFinite(one.size) ? clamp(Math.round(one.size), wordSizes.low, wordSizes.high) : wordSizes.start;
  return { id: one.id.slice(0, 40), text, ...(typeof one.font === 'string' && one.font !== 'clean' && { font: one.font.slice(0, 20) }), color, look, size, at: wordsPlace({ x: at.x, y: at.y }) };
}

/** All the words on a status, tidied, at most `wordsMost`. */
export const tidyAllWords = (value: unknown): PostWords[] => (Array.isArray(value) ? value.flatMap((one) => { const words = tidyWords(one); return words ? [words] : []; }).slice(0, wordsMost) : []);
