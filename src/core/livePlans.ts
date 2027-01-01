// Live Connect's free trial, monthly plan and coins, priced in each country's own money. Shared by the app and
// Huddle's server, so the price shown is the price recorded. Test version: no money is charged anywhere.

/**
 * Calls are free for callers for now (Suneel, 2027-01-01): no trial, no skip limit, no call time limit. Hosts get 15
 * free days instead (hostTrial). Set this to false to bring back the callers' 7-day trial and Plus, as below.
 */
export const callsAreFree = true;
/** A host's free days, from the first time they go live. After them a host plan is needed, once one is on sale. */
export const hostTrial = { days: 15, remindOnDays: [12, 14] } as const;
/** How many of a host's free days are left, and whether they're over. Nothing before their first live. */
export function hostDays(startedAt: number | undefined, now: number) {
  if (!startedAt) return { days: hostTrial.days, isStarted: false, daysLeft: hostTrial.days, isOver: false };
  const endsAt = startedAt + hostTrial.days * 86_400_000;
  return { days: hostTrial.days, isStarted: true, startedAt, endsAt, daysLeft: Math.max(0, Math.ceil((endsAt - now) / 86_400_000)), isOver: now >= endsAt };
}
/** The free trial: 7 days from the first call, 10 skips a day, calls up to 5 minutes. */
export const liveTrial = { days: 7, skipsPerDay: 10, callMinutes: 5 } as const;
/** With Plus, monthly or yearly: no skip limit, no call time limit, and following providers. */
/** On the free trial, a call can run longer with coins: 10 more minutes for 30 coins, as many times as they like. */
export const callExtension = { minutes: 10, coins: 30 } as const;
/** On the free trial, after the day's free skips: 10 more skips for 20 coins. Bought skips keep until used. */
export const skipPack = { skips: 10, coins: 20 } as const;

/** The monthly plan, the yearly plan (about two months free) and the price of 100 coins, in each country's money.
 * Countries not listed pay US prices. */
export const livePrices = [
  { id: 'US', currency: 'USD', month: 4.99, year: 49.99, coins100: 0.99 },
  { id: 'IN', currency: 'INR', month: 99, year: 999, coins100: 49 },
  { id: 'GB', currency: 'GBP', month: 3.99, year: 39.99, coins100: 0.79 },
  { id: 'AE', currency: 'AED', month: 19, year: 189, coins100: 3.69 },
  { id: 'ES', currency: 'EUR', month: 3.99, year: 39.99, coins100: 0.89 },
  { id: 'IT', currency: 'EUR', month: 3.99, year: 39.99, coins100: 0.89 },
  { id: 'MX', currency: 'MXN', month: 49, year: 499, coins100: 15 },
  { id: 'BR', currency: 'BRL', month: 12.9, year: 129, coins100: 3.9 },
  { id: 'ID', currency: 'IDR', month: 29000, year: 290000, coins100: 9000 },
  { id: 'PH', currency: 'PHP', month: 99, year: 999, coins100: 29 },
  { id: 'MY', currency: 'MYR', month: 8.9, year: 89, coins100: 2.9 },
  { id: 'TH', currency: 'THB', month: 69, year: 699, coins100: 19 },
  { id: 'VN', currency: 'VND', month: 49000, year: 490000, coins100: 15000 },
  { id: 'PK', currency: 'PKR', month: 299, year: 2999, coins100: 99 },
  { id: 'BD', currency: 'BDT', month: 129, year: 1290, coins100: 49 },
  { id: 'NG', currency: 'NGN', month: 1500, year: 15000, coins100: 500 },
  { id: 'KE', currency: 'KES', month: 150, year: 1500, coins100: 49 },
  { id: 'ZA', currency: 'ZAR', month: 39, year: 399, coins100: 12 },
] as const;
export type LivePrice = (typeof livePrices)[number];
export const livePriceIn = (country?: string): LivePrice => livePrices.find((one) => one.id === country) ?? livePrices[0];

/** Coin packs: bigger packs give bonus coins. `times` is how many 100-coin prices the pack costs. */
export const coinPacks = [
  { id: 'coins-100', coins: 100, bonus: 0, times: 1 },
  { id: 'coins-500', coins: 500, bonus: 50, times: 5 },
  { id: 'coins-1000', coins: 1000, bonus: 200, times: 10 },
  { id: 'coins-5000', coins: 5000, bonus: 1500, times: 50 },
  { id: 'coins-10000', coins: 10000, bonus: 3500, times: 100 },
  { id: 'coins-20000', coins: 20000, bonus: 8000, times: 200 },
] as const;
export type CoinPackID = (typeof coinPacks)[number]['id'];
export type PlanItem = 'plan' | 'plan-year';
export type LiveItem = PlanItem | CoinPackID;
export const isPlanItem = (item: unknown): item is PlanItem => item === 'plan' || item === 'plan-year';
/** How long each plan lasts before it renews. */
export const planDays: Record<PlanItem, number> = { plan: 30, 'plan-year': 365 };
/** How much the yearly plan saves against 12 months, in whole percent. */
export const yearSavingIn = (country?: string) => { const price = livePriceIn(country); return Math.round((1 - price.year / (price.month * 12)) * 100); };

/** What one thing costs in a country, rounded the way that country's prices are. */
export function priceOf(item: LiveItem, country?: string) {
  const price = livePriceIn(country);
  if (item === 'plan') return { amount: price.month, currency: price.currency };
  if (item === 'plan-year') return { amount: price.year, currency: price.currency };
  const pack = coinPacks.find((one) => one.id === item)!;
  const raw = price.coins100 * pack.times;
  const amount = Number.isInteger(price.coins100) ? Math.round(raw) : Math.round(raw * 100) / 100;
  return { amount, currency: price.currency };
}

/** Money as the person's phone writes it: ₹99, $4.99, £3.99. */
export function moneyText(amount: number, currency: string, locale = 'en') {
  try {
    return new Intl.NumberFormat(locale, { style: 'currency', currency, minimumFractionDigits: Number.isInteger(amount) ? 0 : 2, maximumFractionDigits: 2 }).format(amount);
  } catch { return `${currency} ${amount}`; }
}

/** Spending limits to pick from, in the country's money: about $10, $25 and $50 a month. */
export function spendingLimitsIn(country?: string) {
  const price = livePriceIn(country);
  const unit = price.month / 4.99;
  const round = (amount: number) => (amount >= 100 ? Math.round(amount / 50) * 50 : amount >= 10 ? Math.round(amount / 5) * 5 : Math.round(amount));
  return [10, 25, 50].map((dollars) => round(dollars * unit));
}

/** A person's Live Connect account: trial, plan, coins, what they bought, and their spending limit. */
/**
 * Gifts fans send on a live or a call, in coins. Hosting is free: instead of a host plan, Huddle keeps part of what
 * fans pay. Apple or Google take `storeFee` of every payment first; the host gets `hostCut` of what's left, and
 * Huddle keeps the rest to pay for video, payouts and the app. Earnings are counted, not paid out, until payouts
 * are set up.
 */
export const liveGifts = [
  { id: 'rose', emoji: '🌹', name: 'Rose', coins: 10 },
  { id: 'heart', emoji: '❤️', name: 'Heart', coins: 20 },
  { id: 'popcorn', emoji: '🍿', name: 'Popcorn', coins: 50 },
  { id: 'star', emoji: '⭐', name: 'Star', coins: 100 },
  { id: 'trophy', emoji: '🏆', name: 'Trophy', coins: 500 },
  { id: 'crown', emoji: '👑', name: 'Crown', coins: 1000 },
] as const;
export type LiveGiftID = (typeof liveGifts)[number]['id'];
export const giftOf = (id: unknown) => liveGifts.find((one) => one.id === id);
/** Apple's and Google's fee on every payment in the app (their small-business rate, for apps under $1M a year). */
export const storeFee = 0.15;
/** What the host gets of the money left after the store's fee. */
export const hostCut = 0.6;
/** The host's share of each gift's coins: 60% of the 85% left after the store, so 51%. */
export const hostShare = Math.round((1 - storeFee) * hostCut * 100) / 100;
/** The smallest amount a host can withdraw, in each country's money (about $10). */
export const withdrawMinimum = (country?: string) => Math.round(livePriceIn(country).coins100 * 10);
/** Where a fan's payment goes: the app store, the host and Huddle. Rounded so the three add up to the payment. */
export function paymentSplit(amount: number) {
  const round = (value: number) => Math.round(value * 100) / 100;
  const store = round(amount * storeFee);
  const host = round((amount - store) * hostCut);
  return { store, host, huddle: round(amount - store - host) };
}
/** What a host's earned coins are worth in their country's money, at the price fans pay for coins. */
export const coinsWorth = (coins: number, country?: string) => Math.round(((coins * livePriceIn(country).coins100) / 100) * 100) / 100;
/** What the host earns from a gift, in whole coins. */
export const hostEarns = (coins: number) => Math.floor(coins * hostShare);

export type LiveWallet = {
  /** `skipsLeft` counts today's free skips and bought ones; `boughtSkips` is only the bought ones. */
  trial: { startedAt?: number; endsAt?: number; isOver: boolean; skipsLeft: number; boughtSkips: number };
  plan?: { until: number; country: string; item?: PlanItem };
  coins: number;
  /** Coins earned from gifts, as a host, all time. */
  earned: number;
  /** Most recent first. */
  history: { id: string; item: LiveItem; amount: number; currency: string; coins?: number; at: number }[];
  /** A monthly spending limit, in the country's money; none if unset. */
  limit?: number;
  spentThisMonth: number;
  currency: string;
  canCall: boolean;
  /** How long a call runs before it ends; none with Plus. */
  callMinutes?: number;
  canSkip: boolean;
  canFollow: boolean;
};

const DAY = 86_400_000;
const startOfDay = (time: number) => { const day = new Date(time); day.setHours(0, 0, 0, 0); return day.getTime(); };
const startOfMonth = (time: number) => { const day = new Date(time); day.setDate(1); day.setHours(0, 0, 0, 0); return day.getTime(); };

/** The rules, on what's stored for one person: when the trial started, the plan, skips today and purchases. */
export type WalletRecord = { trialStartedAt?: number; plan?: { until: number; country: string; item?: PlanItem }; coins: number; earned?: number; skips: number[]; boughtSkips?: number; history: LiveWallet['history']; limit?: number; currency?: string };

export function walletOf(record: WalletRecord, now: number, country?: string, isFree = callsAreFree): LiveWallet {
  const trialEnds = record.trialStartedAt ? record.trialStartedAt + liveTrial.days * DAY : undefined;
  const hasPlan = !!record.plan && record.plan.until > now;
  const isOver = !!trialEnds && now >= trialEnds;
  const skipsToday = record.skips.filter((at) => at >= startOfDay(now)).length;
  const bought = record.boughtSkips ?? 0;
  const currency = record.currency ?? livePriceIn(country).currency;
  const spentThisMonth = Math.round(record.history.filter((one) => one.at >= startOfMonth(now) && one.currency === currency).reduce((sum, one) => sum + one.amount, 0) * 100) / 100;
  return {
    trial: { startedAt: record.trialStartedAt, endsAt: trialEnds, isOver, skipsLeft: Math.max(0, liveTrial.skipsPerDay - skipsToday) + bought, boughtSkips: bought },
    plan: hasPlan ? record.plan : undefined, coins: record.coins, earned: record.earned ?? 0, history: record.history.slice(0, 100), limit: record.limit, spentThisMonth, currency,
    canCall: isFree || hasPlan || !isOver, callMinutes: isFree || hasPlan ? undefined : liveTrial.callMinutes,
    canSkip: isFree || hasPlan || (!isOver && (skipsToday < liveTrial.skipsPerDay || bought > 0)), canFollow: isFree || hasPlan || !isOver,
  };
}

/** Why a purchase can't go ahead, if it can't: over the spending limit, or a plan already on. */
export function purchaseProblem(record: WalletRecord, item: LiveItem, now: number, country?: string): string | undefined {
  const wallet = walletOf(record, now, country);
  const { amount, currency } = priceOf(item, country);
  if (isPlanItem(item) && wallet.plan) return 'You already have the Live Connect plan.';
  if (wallet.limit !== undefined && currency === wallet.currency && wallet.spentThisMonth + amount > wallet.limit) return 'This would go over your monthly spending limit.';
  return undefined;
}
