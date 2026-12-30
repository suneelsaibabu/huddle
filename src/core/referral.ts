// Invite friends. A friend joins with your code; when they make their first purchase in Huddle (Live coins, Plus or a
// promotion), you both get $3 Huddle credit, spent in Huddle. Not cash. Huddle's server checks every code and keeps
// the credit; see docs/NUMBERS-AND-REFERRALS.md.

/** As the server sends it. Money is in US cents. */
export type Referral = {
  code: string; credit: number; earned: number; friends: number; rewardedFriends: number; hasPaid: boolean; reward: number;
  /** This person joined with a friend's code. */ usedCode?: boolean; isRewarded?: boolean;
};

/** Credit each person gets, in cents. The server's number wins when it differs. */
export const referralCreditCents = 300;

/** Why a code couldn't be used, by the server's code. */
export const referralProblems: Record<string, string> = {
  'no-code': 'That isn’t an invite code. Codes look like HU4K7Q2M.',
  'own-code': 'That’s your own code. Share it with friends instead.',
  used: 'You already used a friend’s code.',
  paid: 'Invite codes work before your first purchase.',
  'each-other': 'You invited this friend, so you can’t use their code.',
};
export const referralProblem = (code: string | undefined) => referralProblems[code ?? ''] ?? 'Couldn’t use that code. Try again.';

export const tidyCode = (typed: string) => typed.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');

/** The invite card link: chat apps show it as a Huddle card; it opens Huddle, or shows the code and the store buttons. */
export const inviteLink = (code: string) => `https://api.huddlechat.org/i/${code}`;
export const inviteMessage = (code: string, credit: string) =>
  `Join me on Huddle, where we can chat, plan and ask AI. My invite code is ${code}: when you make your first purchase in Huddle, we both get ${credit} of Huddle credit.\n${inviteLink(code)}`;
/** The code in an invite link: huddle://invite/HU4K7Q2M or https://api.huddlechat.org/i/HU4K7Q2M. */
export const inviteCodeIn = (url: string | null | undefined) => {
  const code = /(?:huddle:\/\/invite\/|huddlechat\.org\/i\/)([A-Za-z0-9]{8})(?:[/?#]|$)/.exec(url ?? '')?.[1]?.toUpperCase();
  return code && /^HU[A-Z0-9]{6}$/.test(code) ? code : undefined;
};
