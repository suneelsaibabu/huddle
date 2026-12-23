// Every business a customer can find, and the paid account a business needs to be here.
import { AirlineChat, airline, isFlightAsk } from './airline.ts';
import { LiveAirlineChat } from './airlineLive.ts';
import { countryPrices, type CountryPrices, type Period } from './aiLimit.ts';
import type { BusinessInfo, BusinessKind, ChatOptions, Desk } from './business.ts';
import { ShopChat, shops } from './shops.ts';
import { LiveShopChat } from './shopsLive.ts';
import type { Listing, SyncMode } from './listing.ts';
import { fold, matcher, tokensOf } from './understand.ts';

export const businesses: BusinessInfo[] = [airline, ...shops];
export type AnyBusinessChat = AirlineChat | ShopChat;
/** With `deskFor`, each business answers from its own system through Huddle's server. */
export const businessChats = (options: ChatOptions, deskFor?: (id: string) => Desk): AnyBusinessChat[] => (deskFor
  ? [new LiveAirlineChat({ ...options, desk: deskFor(airline.id) }), ...shops.map((shop) => new LiveShopChat(shop, { ...options, desk: deskFor(shop.id) }))]
  : [new AirlineChat(options), ...shops.map((shop) => new ShopChat(shop, options))]);

export const cardsPerPage = 4;
export const cardsRefreshMs = 5 * 60_000;
/** Pages of business cards. Every five minutes the next four come first, so each business gets its turn. */
export function businessPages<Item>(items: Item[], now: number): Item[][] {
  const start = items.length ? (Math.floor(now / cardsRefreshMs) * cardsPerPage) % items.length : 0;
  const order = [...items.slice(start), ...items.slice(0, start)];
  return Array.from({ length: Math.ceil(order.length / cardsPerPage) }, (_, i) => order.slice(i * cardsPerPage, (i + 1) * cardsPerPage));
}

const riding = matcher('uber taxi* cab ride eats ఉబర్* టాక్సీ* उबर* टैक्सी*');
const asksFor: [string, ReturnType<typeof matcher>][] = [
  ['drive', matcher('drivethru* drivethrough* drive-thr* thru')],
  ['hotel', matcher('hotel* హోటల్* होटल*')],
  ['restaurant', matcher('table mesa tavolo టేబుల్* टेबल*')],
];

/** The business that a question asked anywhere in the app is for, if any: by its name, or by what it offers. */
export function businessFor(text: string): string | undefined {
  const tokens = tokensOf(text);
  if (tokens.some(riding)) return undefined;
  const asked = ` ${fold(text)} `;
  const named = businesses.find(({ name }) => asked.includes(` ${fold(name.split(' ')[0])} `));
  if (named) return named.id;
  if (asked.includes(' drive through ')) return 'drive';
  return isFlightAsk(text) ? 'airline' : asksFor.find(([, test]) => tokens.some(test))?.[0];
}

// Huddle for Business. Businesses never pay for AI answers: each customer's own Huddle AI asks, on the customer's plan.
// A business pays to keep its data listed and current, for its locations, and for the people who answer chats and calls.
// Every plan is found the same way in nearby and AI search. Sample plans and amounts: set real ones before charging anyone.

export const businessPlans = [
  { id: 'free', name: 'Free', factor: 0, locations: 1, sync: 'upload', seats: 1, callMinutes: 100 },
  { id: 'local', name: 'Local', factor: 6, locations: 5, sync: 'daily', seats: 3, callMinutes: 1000 },
  { id: 'chain', name: 'Chain', factor: 20, locations: 50, sync: 'hourly', seats: 10, callMinutes: 5000 },
  { id: 'brand', name: 'Brand', factor: 100, locations: 250, sync: 'live', seats: 50, callMinutes: 25000, extraLocationFactor: 0.2 },
] as const satisfies readonly { id: string; name: string; factor: number; locations: number; sync: SyncMode; seats: number; callMinutes: number; extraLocationFactor?: number }[];
export type BusinessPlan = (typeof businessPlans)[number];
export type BusinessAccount = { name: string; kind: BusinessKind; plan: BusinessPlan['id']; period: Period; data?: BusinessData; listing?: Listing };

/** Plans saved before they were built on data map to the one that's now closest. */
const renamed: Record<string, BusinessPlan['id']> = { starter: 'local', growth: 'chain', pro: 'brand' };
export const planOf = (id: string): BusinessPlan => businessPlans.find((plan) => plan.id === (renamed[id] ?? id)) ?? businessPlans[0];
/** Only the Brand plan can list more locations than it includes, each for a small amount more. */
export const extraLocationFactor = (plan: BusinessPlan) => ('extraLocationFactor' in plan ? plan.extraLocationFactor : undefined);
/** Whether a plan can list this many locations. */
export const fitsPlan = (plan: BusinessPlan, locations: number) => locations <= plan.locations || extraLocationFactor(plan) !== undefined;
/** The cheapest plan that lists this many locations. */
export const planFor = (locations: number): BusinessPlan => businessPlans.find((plan) => locations <= plan.locations) ?? businessPlans[businessPlans.length - 1];

/** What a plan costs a month or year in a country, with every location past what it includes. */
export function planPrice(plan: BusinessPlan, period: Period, locations = 0, country: CountryPrices = countryPrices[0], locale = 'en-US'): string {
  const extra = extraLocationFactor(plan);
  const more = extra === undefined ? 0 : Math.max(0, locations - plan.locations) * Math.round(country.month * extra);
  const amount = (Math.round(country.month * plan.factor) + more) * (period === 'year' ? 10 : 1);
  return new Intl.NumberFormat(locale, { style: 'currency', currency: country.currency, maximumFractionDigits: 0 }).format(amount);
}

// What a business connects, and what its AI may do with it. Private records always need the customer check, and paying always needs the customer's yes.

export const dataSources = ['Booking system', 'Online store', 'Customer records', 'Spreadsheet'] as const;
export const dataRights = {
  reads: ['Prices and availability', 'Bookings and orders', 'Refund status', 'Addresses and contact details'],
  does: ['Make new bookings and orders', 'Change bookings', 'Cancel bookings', 'Issue refunds'],
} as const;
export type DataRight = (typeof dataRights)[keyof typeof dataRights][number];
export type BusinessData = { source: (typeof dataSources)[number]; allowed: DataRight[] };
/** Cancelling, refunds and contact details stay with people unless the business says otherwise. */
export const usualRights: DataRight[] = ['Prices and availability', 'Bookings and orders', 'Refund status', 'Make new bookings and orders', 'Change bookings'];

/** Follows each country's Huddle Plus price, so it's lower where incomes are lower. A year costs ten months. */
export function businessPrice({ factor }: { factor: number }, period: Period, { currency, month }: CountryPrices = countryPrices[0], locale = 'en-US'): string {
  const amount = Math.round(month * factor) * (period === 'year' ? 10 : 1);
  return new Intl.NumberFormat(locale, { style: 'currency', currency, maximumFractionDigits: 0 }).format(amount);
}
