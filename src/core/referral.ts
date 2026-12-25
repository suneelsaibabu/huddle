// Invite a friend: when they finish their first booking, both get Huddle credit. Credit goes toward bookings in Huddle.
// In the finished app the server checks codes and gives both people their credit; here it's kept on this phone.

/** Credit each person gets, in cents. */
export const referralCreditCents = 300;

export type Referral = {
  /** The code this person shares. */ code: string;
  /** A friend's code, entered before this person's first booking. */ invitedBy?: string;
  /** The first booking happened and the credit was given. */ isRewarded?: boolean;
  creditCents: number;
};

/** A short code from the person's id, the same every time: HU and six letters or numbers. */
export function inviteCodeOf(id: string): string {
  let hash = 2166136261;
  for (const char of id) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619) >>> 0;
  return `HU${hash.toString(36).toUpperCase().padStart(6, '0').slice(-6)}`;
}

export const startReferral = (id: string): Referral => ({ code: inviteCodeOf(id), creditCents: 0 });

/** The code as typed, tidied, or why it can't be used. */
export function useCode(referral: Referral, typed: string, hasBooked: boolean): Referral | { problem: string } {
  const code = typed.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (!/^HU[A-Z0-9]{6}$/.test(code)) return { problem: 'That isn’t an invite code. Codes look like HU4K7Q2M.' };
  if (code === referral.code) return { problem: 'That’s your own code. Share it with friends instead.' };
  if (referral.invitedBy) return { problem: 'You already used a friend’s code.' };
  if (hasBooked) return { problem: 'Invite codes work before your first booking.' };
  return { ...referral, invitedBy: code };
}

/** After the first booking, someone who was invited gets their credit, once. The friend who invited them gets theirs from the server. */
export function rewardFirstBooking(referral: Referral, bookings: number): Referral {
  if (!referral.invitedBy || referral.isRewarded || bookings < 1) return referral;
  return { ...referral, isRewarded: true, creditCents: referral.creditCents + referralCreditCents };
}

export const inviteMessage = (code: string, credit: string) =>
  `Join me on Huddle, where we can chat, plan and book together. Use my code ${code} and we both get ${credit} when you make your first booking.`;
