// Friends on Huddle: a username each, requests to Accept or Decline, and chats only between friends.
export type Friend = { username: string; name: string };
export type Friends = { username?: string; name: string; link: string; friends: Friend[]; incoming: Friend[]; outgoing: Friend[] };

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
export const friendInvite = (friends: Pick<Friends, 'username' | 'link'>) =>
  `Add me on Huddle: @${friends.username ?? ''}. Or use my invite code ${friends.link} in Chats → New chat → Add a friend.`;

/** Friends whose name or username has the words, A to Z. */
export const findFriend = (list: Friend[], query: string) => {
  const words = query.trim().toLowerCase().replace(/^@/, '');
  return words ? list.filter((one) => one.name.toLowerCase().includes(words) || one.username.includes(words)) : list;
};
