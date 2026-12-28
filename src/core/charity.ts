// Charity lives: a host raises money for a registered charity while they're live. Fans donate through a charity
// donation partner (Every.org for US charities), paying on the partner's own page in Safari, never with Huddle's
// coins, and Huddle keeps nothing. Until the partner's key is in server/.env this is TEST MODE: the charities below
// are made up, donations are pretend, and no money moves. The server says which (see server/charities.mjs).
// Shared by the app and Huddle's server.

export const charityCauses = ['Children', 'Health', 'Animals', 'Education', 'Disaster relief', 'Environment'] as const;
export type CharityCause = (typeof charityCauses)[number];

/** A charity: a made-up one in test mode (with a cause), or a real one from the partner (with its EIN and page). */
export type Charity = { id: string; name: string; cause?: CharityCause; country: string; about: string; ein?: string; logo?: string; website?: string; slug?: string; partner?: string };

/** Made-up charities for test mode only. The real list comes from the donation partner. */
export const testCharities: Charity[] = [
  { id: 'test-a', name: 'Test Charity A (not real)', cause: 'Children', country: 'US', about: 'A pretend charity for trying charity lives.' },
  { id: 'test-b', name: 'Test Charity B (not real)', cause: 'Health', country: 'US', about: 'A pretend charity for trying charity lives.' },
  { id: 'test-c', name: 'Test Charity C (not real)', cause: 'Animals', country: 'IN', about: 'A pretend charity for trying charity lives.' },
  { id: 'test-d', name: 'Test Charity D (not real)', cause: 'Education', country: 'IN', about: 'A pretend charity for trying charity lives.' },
  { id: 'test-e', name: 'Test Charity E (not real)', cause: 'Disaster relief', country: 'GB', about: 'A pretend charity for trying charity lives.' },
  { id: 'test-f', name: 'Test Charity F (not real)', cause: 'Environment', country: 'US', about: 'A pretend charity for trying charity lives.' },
];
export const charityOf = (id: unknown) => testCharities.find((one) => one.id === id);

/** Goals a host can pick, in US dollars; none is fine. Fixed once the live starts. */
export const charityGoals = [100, 500, 1000, 5000] as const;
export const charityMostGoal = 1_000_000;
/** Amounts a fan can give, in US dollars, or their own. */
export const donationAmounts = [5, 10, 25, 50] as const;
export const donationMost = 10_000;
export const charityWhyLength = 120;

/** What a host sets for a charity live. */
export type CharityLive = { charity: string; goal?: number; why?: string };

/** Why a charity live can't start like this, if it can't. `found` is the picked charity, if it's a real one. */
export function charityProblem(live: Partial<CharityLive> | undefined, found: Charity | undefined) {
  if (!live || !found) return 'Pick a charity from the list.';
  if (live.goal !== undefined && (!Number.isInteger(live.goal) || live.goal < 10 || live.goal > charityMostGoal)) return 'Pick a goal between $10 and $1,000,000.';
  if (live.why !== undefined && (typeof live.why !== 'string' || live.why.length > charityWhyLength)) return 'Keep it to 120 characters.';
  return undefined;
}

/** Why a donation can't go, if it can't: whole dollars, $1 to $10,000. */
export function donationProblem(amount: unknown) {
  if (typeof amount !== 'number' || !Number.isInteger(amount) || amount < 1) return 'Pick an amount.';
  if (amount > donationMost) return 'The most is $10,000 at a time.';
  return undefined;
}

/** What AI is asked for the host's "why this matters to me" line. */
export function charityWhyAsk(charity: Charity, draft: string, language: string) {
  const kind = charity.cause ? `a ${charity.cause.toLowerCase()} charity` : 'a charity';
  const rules = `Write in ${language}, first person, at most 100 characters. Don't make up stories, numbers, people or promises. No links, phone numbers or other apps. Reply with only the line, no quotes.`;
  return draft.trim()
    ? `Make this short line from a live streamer, about why they're raising money for ${kind}, warmer and clearer, keeping its meaning. ${rules}\n\n<line>\n${draft.slice(0, 300)}\n</line>`
    : `Write a short, warm line a live streamer could say about why they're raising money for ${kind} tonight. ${rules}`;
}
