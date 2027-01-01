// Writing help for the text a business or customer types: an ad, a post for followers, a page's About, a request.
// AI writes from what was typed and the business's name and type only, and makes up nothing.

export type WriteKind = 'ad' | 'news' | 'about' | 'history' | 'offer' | 'request' | 'host';

/** One-tap changes, the same everywhere. */
export const writeChanges = ['Make it better', 'Shorter', 'Friendlier', 'Add emoji', 'Fix spelling'] as const;
export type WriteChange = (typeof writeChanges)[number];
export const changeAsks: Record<WriteChange, string> = {
  'Make it better': 'make it clearer and more inviting', Shorter: 'make it shorter', Friendlier: 'make it warmer and friendlier',
  'Add emoji': 'add one or two fitting emoji', 'Fix spelling': 'only fix the spelling, grammar and punctuation, and change nothing else',
};

/** Ideas when the box is empty. */
export const writeIdeas: Record<WriteKind, readonly string[]> = {
  ad: ['A new item', 'A weekend offer', 'Why people love us', 'We’re open late'],
  news: ['A new item', 'An offer this week', 'New opening hours', 'Thank you to customers'],
  about: ['What we offer', 'What makes us different'],
  history: ['How we started', 'Family business'],
  offer: ['Weekdays only', 'First visit only'],
  request: ['Wrong item arrived', 'Item arrived damaged', 'Late delivery', 'Charged twice'],
  host: ['What I love to talk about', 'Languages I speak', 'When I’m usually online'],
};

const what: Record<WriteKind, string> = {
  ad: 'a short ad for a business, shown as a card on people\'s Status. Give a title of at most 40 characters on the first line, then details of at most 120 characters on the second line',
  news: 'a short post a business sends to its followers, at most 200 characters',
  about: 'the "About" text on a business\'s page, one or two sentences, at most 160 characters',
  history: 'the short story of a business for its page, at most 600 characters. If nothing was given about its past, keep it general and add no dates, names or events',
  offer: 'when a business\'s discount applies, at most 60 characters, such as "Weekdays before 6 pm"',
  request: 'a clear, polite message from a customer to a business about an order, return or complaint, at most 400 characters. Keep every fact the customer gave, such as order numbers',
  host: 'the "About you" text on the profile of someone who goes live or takes one-to-one video calls on Huddle, in the first person, one to three friendly sentences, at most 300 characters. No flirting, nothing about looks, and no phone numbers, links or other apps',
};
/** The most characters each can be, the same as its box. */
export const writeLengths: Record<WriteKind, number> = { ad: 161, news: 200, about: 160, history: 600, offer: 60, request: 400, host: 300 };

export function writeAsk(kind: WriteKind, how: string, typed: string, business: { name?: string; kind?: string }, language: string) {
  const about = business.name ? ` The business is ${business.name.slice(0, 60)}${business.kind ? `, a ${business.kind.toLowerCase()}` : ''}.` : '';
  return `Write ${what[kind]}, in ${language}.${about} ` +
    'Use only facts that were given. Never make up prices, discounts, dates, awards, or claims such as "best in town", "guaranteed" or health benefits. No hashtags. ' +
    (typed.trim()
      ? `Start from these words and ${how.slice(0, 200)}, keeping their meaning.\n\n<text>\n${typed.slice(0, 800)}\n</text>\n`
      : `It's about: ${how.slice(0, 200)}. `) +
    'Reply with only the text, no quotes.';
}

/** What AI wrote, cleaned and cut to fit. An ad keeps its two lines: the title, then the details. */
export function writtenFrom(kind: WriteKind, answer: string): string | undefined {
  const text = answer.trim().replace(/^<text>\s*|\s*<\/text>$/g, '').replace(/^["“]|["”]$/g, '').trim();
  if (!text) return undefined;
  if (kind === 'ad') {
    const [title = '', ...rest] = text.split('\n').map((line) => line.replace(/^(title|details)\s*:\s*/i, '').trim()).filter(Boolean);
    return [cut(title, 40), cut(rest.join(' '), 120)].filter(Boolean).join('\n');
  }
  return cut(text, writeLengths[kind]);
}
/** The ad's title and details from the two lines. */
export const adParts = (text: string) => {
  const [title = '', ...rest] = text.split('\n');
  return { title: cut(title.trim(), 40), text: cut(rest.join(' ').trim(), 120) };
};

function cut(text: string, most: number) {
  const letters = [...text];
  if (letters.length <= most) return text;
  const short = letters.slice(0, most - 1).join('');
  return `${short.slice(0, Math.max(short.lastIndexOf(' '), most / 2)).trim()}…`;
}
