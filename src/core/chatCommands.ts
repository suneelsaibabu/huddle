// Understands requests such as "mute this chat", "where's my chat with Maya?" and "unarchive Maya".
// This runs on the phone for every AI choice, and these requests are never sent to the friend.

export const muteLengths = { '8 hours': 8 * 3_600_000, 'a week': 7 * 86_400_000, always: Infinity };
export type MuteLength = keyof typeof muteLengths;

/** What was asked, whatever the language. */
export type ChatCommand =
  | { action: 'mute'; name: string; length: MuteLength }
  | { action: 'unmute' | 'archive' | 'unarchive' | 'find'; name: string }
  | { action: 'help' }
  /** Opens the chat with the choice of how to share; nothing is sent until the person picks. */
  | { action: 'share_location'; name: string };

/** What's left after the everyday words is the friend's name. Empty means the chat that's open. */
const nameIn = (text: string) => text
  .replace(/\b(my|the|this|that|a|chats?|conversations?|messages?|it|with|from|for|to|me|now|please|again)\b/g, ' ')
  .replace(/['’]s\b/g, '').replace(/\s+/g, ' ').trim();

export function chatCommandIn(text: string): ChatCommand | undefined {
  const ask = text.toLowerCase().replace(/^\s*@ai\b[\s,:]*/, '').replace(/[\s?.!]+$/, '').replace(/^((please|hey|hi|can you|could you|i want to)\s+)+/, '');
  let found: RegExpMatchArray | null;

  if (/^(how|what)\b.*\b(un)?(mute|archived?)\b/.test(ask)) return { action: 'help' };
  if ((found = ask.match(/^(?:send|share|give)\b(?:\s+(?:my|our))?(?:\s+(?:live|current|exact))?\s+locations?\b(.*)$/))) return { action: 'share_location', name: nameIn(found[1]) };
  if ((found = ask.match(/^(?:put|move|bring|take)\s+(.*?)\s*(?:back\b.*|out of (?:the )?archived?)$/)) && /archive|chat/.test(ask)) {
    return { action: 'unarchive', name: nameIn(found[1]) };
  }
  if ((found = ask.match(/^(?:put|move)\s+(.+?)\s+(?:in|into|to)\s+(?:the\s+|my\s+)?archived?$/))) return { action: 'archive', name: nameIn(found[1]) };
  if ((found = ask.match(/^(unmute|mute|unarchive|archive)\b(.*)$/))) {
    const action = found[1] as 'unmute' | 'mute' | 'unarchive' | 'archive';
    const rest = found[2].replace(/\b(for )?((8|eight) hours|(a|1|one) week|always|forever|good)\b/, ' ');
    if (action !== 'mute') return { action, name: nameIn(rest) };
    const length = /\bweek\b/.test(found[2]) ? 'a week' : /\b(always|forever|for good)\b/.test(found[2]) ? 'always' : '8 hours';
    return { action, name: nameIn(rest), length };
  }
  if ((found = ask.match(/^(?:where|find|show|open)\b.*\bchats? (?:with|from) (.+)$/))) return { action: 'find', name: nameIn(found[1]) };
  if (/^(where|show|open|find|see|go to|take me)\b.*\barchived?\b/.test(ask) || /^archived( chats)?$/.test(ask) || /^where\b.*\bmy chats?\b/.test(ask)) {
    return { action: 'find', name: '' };
  }
  return undefined;
}
