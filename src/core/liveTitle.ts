// The title of a live, shown to people who find it ("Sunday cricket chat 🏏"), and AI's help writing one. AI uses
// only the topic and what the host typed: no made-up guests, prizes or times.
import { fitStatus } from './aiChat.ts';
import { offApp } from './dating.ts';

export const liveTitleLength = 80;

/** Why a title can't be used, or nothing when it's fine. An empty title is fine: the live shows the host's name. */
export function liveTitleProblem(title: string) {
  if (title.length > liveTitleLength) return `Keep it to ${liveTitleLength} characters.`;
  if (offApp.test(title)) return 'Leave out phone numbers, links and other apps.';
  return undefined;
}

/** What AI is asked, in the person's language. */
export function liveTitleAsk(topic: string | undefined, draft: string, language: string) {
  const rules = `Write in ${language}, at most 60 characters, with one fitting emoji at the end. Don't make up guests, prizes, times or places. `
    + 'No phone numbers, links, usernames, other apps, money or anything sexual. Reply with only the title, no quotes.';
  return draft.trim()
    ? `Make this live stream title catchier and clear, keeping its meaning${topic ? ` (topic: ${topic})` : ''}. Keep its language unless it's mixed. ${rules}\n\n<title>\n${draft.slice(0, 200)}\n</title>`
    : `Write a short, friendly title for a live video stream${topic ? ` about ${topic}` : ''} where anyone can watch and comment. ${rules}`;
}

/** AI's answer as a title: unwrapped, cut to fit, and only if it passes the same checks as a typed one. */
export function liveTitleFrom(answer: string) {
  const text = fitStatus(answer.trim().replace(/^<title>\s*|\s*<\/title>$/g, '').replace(/^["“]|["”]$/g, '').trim(), liveTitleLength);
  return text && !liveTitleProblem(text) ? text : undefined;
}
