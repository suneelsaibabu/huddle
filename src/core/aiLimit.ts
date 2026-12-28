// How much Huddle AI a person gets, in answers and web searches. Chats, calls and Live never use it up. Businesses have their own plans, in directory.ts.

/**
 * Without a plan: answers a day, more in the first week, place searches a month, and web searches a day. A web search
 * (a product's prices, places, events, an answer that looks things up) costs Huddle about 30 times a plain answer, so
 * it's counted on its own; plain answers stay plentiful.
 */
export const freePlan = { answers: 100, firstWeek: 100, places: 5, searches: 10 };
/** Plus, by what people pay in their country. `answers` and `places` are for a month. `strong` is how many a day come from a stronger model. */
export const plusPlans = {
  full: { answers: 1000, strong: 2, places: 10, searches: 150 },
  middle: { answers: 700, strong: 1, places: 10, searches: 100 },
  low: { answers: 500, strong: 0, places: 10, searches: 50 },
} as const;
/** Answers in a top-up, to use until the month ends. */
export const topUpAnswers = 50;
/** Search packs: web searches to use until the month ends, for when the plan's run out. */
export const searchPacks = { search20: 20, search50: 50 } as const;
export type SearchPack = keyof typeof searchPacks;

/**
 * Sample prices, lower where incomes are lower. In the finished app, set these as each country's price in the App Store and
 * Google Play. They use the country of the person's store account, so nobody can pick a cheaper one.
 */
export const countryPrices = [
  { id: 'US', name: 'United States', phone: '+1', currency: 'USD', month: 4.99, plusMonth: 5.99, topUp: 0.99, pack20: 1.49, pack50: 3.49, level: 'full' },
  { id: 'IN', name: 'India', phone: '+91', currency: 'INR', month: 99, topUp: 19, pack20: 129, pack50: 299, level: 'low' },
  { id: 'GB', name: 'United Kingdom', phone: '+44', currency: 'GBP', month: 3.99, topUp: 0.79, pack20: 1.29, pack50: 2.99, level: 'full' },
  { id: 'ES', name: 'España', phone: '+34', currency: 'EUR', month: 3.99, topUp: 0.79, pack20: 1.49, pack50: 3.49, level: 'full' },
  { id: 'IT', name: 'Italia', phone: '+39', currency: 'EUR', month: 3.99, topUp: 0.79, pack20: 1.49, pack50: 3.49, level: 'full' },
  { id: 'MX', name: 'México', phone: '+52', currency: 'MXN', month: 49, topUp: 10, pack20: 29, pack50: 69, level: 'middle' },
  { id: 'BR', name: 'Brasil', phone: '+55', currency: 'BRL', month: 12.9, topUp: 2.9, pack20: 8.9, pack50: 19.9, level: 'middle' },
  { id: 'ID', name: 'Indonesia', phone: '+62', currency: 'IDR', month: 29000, topUp: 6000, pack20: 24000, pack50: 56000, level: 'low' },
  { id: 'PH', name: 'Pilipinas', phone: '+63', currency: 'PHP', month: 99, topUp: 20, pack20: 85, pack50: 199, level: 'low' },
  { id: 'PK', name: 'Pakistan', phone: '+92', currency: 'PKR', month: 299, topUp: 60, pack20: 419, pack50: 999, level: 'low' },
  { id: 'BD', name: 'Bangladesh', phone: '+880', currency: 'BDT', month: 129, topUp: 25, pack20: 179, pack50: 419, level: 'low' },
  { id: 'NG', name: 'Nigeria', phone: '+234', currency: 'NGN', month: 1500, topUp: 250, pack20: 2400, pack50: 5600, level: 'low' },
  { id: 'KE', name: 'Kenya', phone: '+254', currency: 'KES', month: 150, topUp: 30, pack20: 199, pack50: 449, level: 'low' },
  { id: 'ZA', name: 'South Africa', phone: '+27', currency: 'ZAR', month: 39, topUp: 8, pack20: 27, pack50: 65, level: 'middle' },
] as const;
export type CountryPrices = (typeof countryPrices)[number];
/** Huddle Plus a month. Business plans and ads are priced on the country's `month`, so they don't move with it. */
export const plusMonthOf = (country: CountryPrices): number => ('plusMonth' in country ? country.plusMonth : country.month);

/** A phone number starts with its country code and a space. Countries not listed use US prices. */
export const pricesFor = (phone = '') => countryOf(phone) ?? countryPrices[0];
export const countryOf = (phone = '') => countryPrices.find((item) => item.phone === phone.split(' ')[0]);
/** The country the person picked, or else the one their phone number is from. Only its prices are ever shown to them. */
export const pricesIn = (country?: string, phone?: string) => countryPrices.find((item) => item.id === country) ?? pricesFor(phone);

/** A year costs about 8⅓ months: $49.90 where a month is $5.99. */
export const yearFactor = 49.9 / 5.99;
/** The yearly price, rounded the way the country's prices are. */
export const yearPrice = (month: number) => (Number.isInteger(month) ? Math.round(month * yearFactor) : Math.round(month * yearFactor * 10) / 10);
/** How much a year saves against twelve months, in whole percent. */
export const yearSavesPercent = (month: number) => Math.round((1 - yearPrice(month) / (month * 12)) * 100);

export function priceLabels(country: CountryPrices, locale: string) {
  const { currency, topUp, pack20, pack50 } = country;
  const month = plusMonthOf(country);
  const show = (amount: number) => new Intl.NumberFormat(locale, {
    style: 'currency', currency, minimumFractionDigits: Number.isInteger(month) ? 0 : 2, maximumFractionDigits: 2,
  }).format(amount);
  return { month: show(month), year: show(yearPrice(month)), topUp: show(topUp), search20: show(pack20), search50: show(pack50) };
}

/**
 * What Huddle Plus gives beyond AI. Booking prices stay the same as anywhere else; nobody pays extra to book.
 * - Plus, monthly or yearly: flights book in Huddle with no fee. Without Plus, flights open the airline's or partner's site at the same price.
 * - Yearly only: no movie convenience fee, and small discounts on hotels and movies, paid from the hotel's commission.
 *   Flights get no discount: their margins are too small.
 */
export const plusPerks = { yearlyHotelPercent: 5, yearlyMoviePercent: 5 } as const;
export const booksFlightsInApp = (use: Pick<AIUse, 'plus'>) => !!use.plus;
export const skipsMovieFee = (use: Pick<AIUse, 'plus'>) => use.plus === 'year';
/** What yearly Plus takes off movie tickets for the person paying: the booking fee, and a small share of the tickets. */
export const movieSavingsCents = (use: Pick<AIUse, 'plus'>, quote: { ticketCents: number; seats: unknown[]; feeCents: number }) =>
  (skipsMovieFee(use) ? quote.feeCents : 0) + Math.round((quote.ticketCents * quote.seats.length * discountPercent(use, 'movie')) / 100);
export const discountPercent = (use: Pick<AIUse, 'plus'>, kind: 'hotel' | 'movie' | 'flight' | 'other') =>
  use.plus !== 'year' ? 0 : kind === 'hotel' ? plusPerks.yearlyHotelPercent : kind === 'movie' ? plusPerks.yearlyMoviePercent : 0;

export type Period = 'month' | 'year';

/** `used` and `strong` are for `day`. `month` counts Plus answers and place searches, and `extra` is what's left of a top-up. */
export type AIUse = {
  day: string; used: number; strong?: number; month?: string; answers?: number; places?: number; extra: number;
  /** Testing without limits on Huddle's server: nothing runs out, so none is shown. */ isUnlimited?: boolean;
  /** Web searches: today's on the free plan, this month's on Plus, and what's left of search packs. */ searchesToday?: number; searches?: number; searchExtra?: number;
  /** When the person first used AI. */ since?: number;
  plus?: Period; /** Where Plus was bought. */ country?: string;
  /** When Huddle's server starts the day's and the month's counts again. */ resetsAt?: number; monthResetsAt?: number;
};
type Count = 'used' | 'strong' | 'answers' | 'places' | 'extra' | 'searchesToday' | 'searches' | 'searchExtra';
/** Counts that start again each day; the rest start again each month. */
export const dailyCounts: Count[] = ['used', 'strong', 'searchesToday'];

const dayOf = (now: Date) => `${now.getFullYear()}-${now.getMonth() + 1}-${now.getDate()}`;
const monthOf = (now: Date) => `${now.getFullYear()}-${now.getMonth() + 1}`;

/** The use for today and this month. Each starts again when the server says, or else at midnight on this phone. */
export function usageToday(saved: AIUse | undefined, now: Date): AIUse {
  const [day, month] = [dayOf(now), monthOf(now)];
  if (!saved) return { day, used: 0, strong: 0, month, answers: 0, places: 0, extra: 0, searchesToday: 0, searches: 0, searchExtra: 0, since: now.getTime() };
  const isToday = saved.resetsAt ? now.getTime() < saved.resetsAt : saved.day === day;
  const isMonth = saved.monthResetsAt ? now.getTime() < saved.monthResetsAt : saved.month === month;
  return {
    ...saved, since: saved.since ?? now.getTime(),
    ...(!isToday && { day, used: 0, strong: 0, searchesToday: 0, resetsAt: undefined }),
    ...(!isMonth && { month, answers: 0, places: 0, extra: 0, searches: 0, searchExtra: 0, monthResetsAt: undefined }),
  };
}

export const plusIn = (country?: string) => plusPlans[(countryPrices.find((item) => item.id === country) ?? countryPrices[0]).level];
const allowance = (use: AIUse, now: number) => (use.plus ? plusIn(use.country).answers : now - (use.since ?? now) < 7 * 86_400_000 ? freePlan.firstWeek : freePlan.answers);
const planLeft = (use: AIUse, now: number) => Math.max(0, allowance(use, now) - (use.plus ? use.answers ?? 0 : use.used));

export const totalFor = (use: AIUse, now = Date.now()) => allowance(use, now) + use.extra;
export const answersLeft = (use: AIUse, now = Date.now()) => planLeft(use, now) + use.extra;
export const placesLeft = (use: AIUse) => Math.max(0, (use.plus ? plusIn(use.country).places : freePlan.places) - (use.places ?? 0));
/** Web searches the plan gives: a day on the free plan, a month on Plus. */
export const searchAllowance = (use: AIUse) => (use.plus ? plusIn(use.country).searches : freePlan.searches);
const searchPlanLeft = (use: AIUse) => Math.max(0, searchAllowance(use) - (use.plus ? use.searches ?? 0 : use.searchesToday ?? 0));
export const searchesLeft = (use: AIUse) => searchPlanLeft(use) + (use.searchExtra ?? 0);
export const searchesTotal = (use: AIUse) => searchAllowance(use) + (use.searchExtra ?? 0);
/** What the next web search counts toward. A pack is used only once the plan's searches run out. */
export const searchCountsFor = (use: AIUse): Count[] => (searchPlanLeft(use) ? [use.plus ? 'searches' : 'searchesToday'] : ['searchExtra']);
/** When to warn that searches or answers are running low. */
export const lowAt = 10;
/** Plus counts by the month, and the free plan by the day. */
export const leftText = (use: AIUse) => (use.plus ? '{count} left this month' : '{count} left today');

/** What the next answer counts toward. A top-up is used only once the plan runs out. */
export function countsFor(use: AIUse, now = Date.now()): Count[] {
  if (!planLeft(use, now)) return ['extra'];
  return !use.plus ? ['used'] : (use.strong ?? 0) < plusIn(use.country).strong ? ['answers', 'strong'] : ['answers'];
}

/** Counts something, or gives it back. */
export function count(use: AIUse, counts: Count[], by: 1 | -1 = 1): AIUse {
  const next = { ...use };
  for (const item of counts) next[item] = Math.max(0, (use[item] ?? 0) + (item === 'extra' || item === 'searchExtra' ? -by : by));
  return next;
}
