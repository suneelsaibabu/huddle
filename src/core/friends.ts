// Friends on Huddle: a username each, requests to Accept or Decline, and chats only between friends.
/** `username` is a hidden handle the server gives everyone; nobody sees it. `huddleName` is the name they chose. */
export type Friend = { username: string; name: string; huddleName?: string };
export type Friends = { username?: string; name: string; link: string; friends: Friend[]; incoming: Friend[]; outgoing: Friend[]; /** The number is checked by a texted code. */ hasPhone?: boolean; isFindable?: boolean };

export const usernameRule = /^[a-z0-9_.]{3,20}$/;
/** "@Sam.K " → "sam.k". */
export const tidyUsername = (text: string) => text.trim().toLowerCase().replace(/^@/, '').replace(/\s+/g, '');

/** What's wrong with a username, or nothing. */
export function usernameProblem(text: string): string | undefined {
  const name = tidyUsername(text);
  if (name.length < 3) return 'Use at least 3 letters or numbers.';
  if (name.length > 20) return 'Use 20 letters or numbers at most.';
  if (!usernameRule.test(name)) return 'Use only letters, numbers, dots and underscores.';
  if (/^(huddle|admin|support|help|staff|official|team|moderator|security)/.test(name)) return 'That name is kept for Huddle. Pick another.';
  return undefined;
}

export const friendProblems: Record<string, string> = {
  gone: 'No one on Huddle has that username.',
  'name-taken': 'Someone already has that username. Try another.',
  'no-username': 'Pick your username first.',
  full: 'That’s the most friends one person can have.',
  'too-many': 'That’s the most friend requests for today. Try again tomorrow.',
};

/** The words sent with an invite link. */
export const friendInvite = (friends: Pick<Friends, 'username' | 'link'>, card?: string) =>
  `Add me on Huddle: my invite code is ${friends.link} (Chats → New chat → Add a friend). Or just save my number.${card ? `\n${card}` : ''}`;

/** Friends whose name or username has the words, A to Z. */
export const findFriend = (list: Friend[], query: string) => {
  const words = query.trim().toLowerCase().replace(/^@/, '');
  return words ? list.filter((one) => one.name.toLowerCase().includes(words) || one.username.includes(words)) : list;
};

/** The text sent to a contact who isn't on Huddle yet. */
export const smsInvite = (friends: Pick<Friends, 'username' | 'link'>, card?: string) =>
  `Join me on Huddle, a chat app with AI help when you ask. I'm on it with this number (invite code ${friends.link}).${card ? `\n${card}` : ''}`;

/** A contact's number in +country form, using your own country code when it has none, or nothing. */
export function fullNumber(raw: string, myCode: string): string | undefined {
  const plus = raw.trim().startsWith('+');
  let digits = raw.replace(/\D/g, '');
  const code = myCode.replace(/\D/g, '');
  if (!digits) return undefined;
  if (plus) return digits.length >= 8 && digits.length <= 15 ? `+${digits}` : undefined;
  if (digits.startsWith('00')) return `+${digits.slice(2)}`;
  // US and Canada: 1 then 10 digits.
  if (code === '1' && digits.length === 11 && digits.startsWith('1')) return `+${digits}`;
  if (digits.startsWith(code) && digits.length >= code.length + 9 && digits.length <= code.length + 11) return `+${digits}`;
  if (digits.startsWith('0')) digits = digits.slice(1); // a trunk 0, as in India and the UK
  return digits.length >= 7 && digits.length <= 12 ? `+${code}${digits}` : undefined;
}
