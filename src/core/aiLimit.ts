// How much Huddle AI a person gets. Rides, food, movies and events never use it up. Businesses have their own plans, in directory.ts.

/** Without a plan: answers a day, more in the first week, and place searches a month. */
export const freePlan = { answers: 100, firstWeek: 100, places: 5 };
/** Plus, by what people pay in their country. `answers` and `places` are for a month. `strong` is how many a day come from a stronger model. */
export const plusPlans = {
  full: { answers: 1000, strong: 2, places: 10 },
  middle: { answers: 700, strong: 1, places: 10 },
  low: { answers: 500, strong: 0, places: 10 },
} as const;
/** Answers in a top-up, to use until the month ends. */
export const topUpAnswers = 50;

/**
 * Sample prices, lower where incomes are lower. In the finished app, set these as each country's price in the App Store and
 * Google Play. They use the country of the person's store account, so nobody can pick a cheaper one.
 */
export const countryPrices = [
  { id: 'US', name: 'United States', phone: '+1', currency: 'USD', month: 4.99, plusMonth: 5.99, topUp: 0.99, level: 'full' },
  { id: 'IN', name: 'India', phone: '+91', currency: 'INR', month: 99, topUp: 19, level: 'low' },
  { id: 'GB', name: 'United Kingdom', phone: '+44', currency: 'GBP', month: 3.99, topUp: 0.79, level: 'full' },
  { id: 'ES', name: 'España', phone: '+34', currency: 'EUR', month: 3.99, topUp: 0.79, level: 'full' },
  { id: 'IT', name: 'Italia', phone: '+39', currency: 'EUR', month: 3.99, topUp: 0.79, level: 'full' },
  { id: 'MX', name: 'México', phone: '+52', currency: 'MXN', month: 49, topUp: 10, level: 'middle' },
  { id: 'BR', name: 'Brasil', phone: '+55', currency: 'BRL', month: 12.9, topUp: 2.9, level: 'middle' },
  { id: 'ID', name: 'Indonesia', phone: '+62', currency: 'IDR', month: 29000, topUp: 6000, level: 'low' },
  { id: 'PH', name: 'Pilipinas', phone: '+63', currency: 'PHP', month: 99, topUp: 20, level: 'low' },
  { id: 'PK', name: 'Pakistan', phone: '+92', currency: 'PKR', month: 299, topUp: 60, level: 'low' },
  { id: 'BD', name: 'Bangladesh', phone: '+880', currency: 'BDT', month: 129, topUp: 25, level: 'low' },
  { id: 'NG', name: 'Nigeria', phone: '+234', currency: 'NGN', month: 1500, topUp: 250, level: 'low' },
  { id: 'KE', name: 'Kenya', phone: '+254', currency: 'KES', month: 150, topUp: 30, level: 'low' },
  { id: 'ZA', name: 'South Africa', phone: '+27', currency: 'ZAR', month: 39, topUp: 8, level: 'middle' },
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
  const { currency, topUp } = country;
  const month = plusMonthOf(country);
  const show = (amount: number) => new Intl.NumberFormat(locale, {
    style: 'currency', currency, minimumFractionDigits: Number.isInteger(month) ? 0 : 2, maximumFractionDigits: 2,
  }).format(amount);
  return { month: show(month), year: show(yearPrice(month)), topUp: show(topUp) };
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
  /** When the person first used AI. */ since?: number;
  plus?: Period; /** Where Plus was bought. */ country?: string;
  /** When Huddle's server starts the day's and the month's counts again. */ resetsAt?: number; monthResetsAt?: number;
};
type Count = 'used' | 'strong' | 'answers' | 'places' | 'extra';

const dayOf = (now: Date) => `${now.getFullYear()}-${now.getMonth() + 1}-${now.getDate()}`;
const monthOf = (now: Date) => `${now.getFullYear()}-${now.getMonth() + 1}`;

/** The use for today and this month. Each starts again when the server says, or else at midnight on this phone. */
export function usageToday(saved: AIUse | undefined, now: Date): AIUse {
  const [day, month] = [dayOf(now), monthOf(now)];
  if (!saved) return { day, used: 0, strong: 0, month, answers: 0, places: 0, extra: 0, since: now.getTime() };
  const isToday = saved.resetsAt ? now.getTime() < saved.resetsAt : saved.day === day;
  const isMonth = saved.monthResetsAt ? now.getTime() < saved.monthResetsAt : saved.month === month;
  return {
    ...saved, since: saved.since ?? now.getTime(),
    ...(!isToday && { day, used: 0, strong: 0, resetsAt: undefined }),
    ...(!isMonth && { month, answers: 0, places: 0, extra: 0, monthResetsAt: undefined }),
  };
}

export const plusIn = (country?: string) => plusPlans[(countryPrices.find((item) => item.id === country) ?? countryPrices[0]).level];
const allowance = (use: AIUse, now: number) => (use.plus ? plusIn(use.country).answers : now - (use.since ?? now) < 7 * 86_400_000 ? freePlan.firstWeek : freePlan.answers);
const planLeft = (use: AIUse, now: number) => Math.max(0, allowance(use, now) - (use.plus ? use.answers ?? 0 : use.used));

export const totalFor = (use: AIUse, now = Date.now()) => allowance(use, now) + use.extra;
export const answersLeft = (use: AIUse, now = Date.now()) => planLeft(use, now) + use.extra;
export const placesLeft = (use: AIUse) => Math.max(0, (use.plus ? plusIn(use.country).places : freePlan.places) - (use.places ?? 0));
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
  for (const item of counts) next[item] = Math.max(0, (use[item] ?? 0) + (item === 'extra' ? -by : by));
  return next;
}
