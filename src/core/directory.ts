// Every business a customer can find, and the paid account a business needs to be here.
import { AirlineChat, airline, isFlightAsk } from './airline.ts';
import { LiveAirlineChat } from './airlineLive.ts';
import { countryPrices, type CountryPrices, type Period } from './aiLimit.ts';
import type { BusinessInfo, BusinessKind, ChatOptions, Desk } from './business.ts';
import { ShopChat, shops } from './shops.ts';
import { LiveShopChat } from './shopsLive.ts';
import type { BrandLocation, Listing, SyncMode } from './listing.ts';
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
/** Planning, estimates and ideas are for AI, even when they mention hotels or flights: "a 3-day New York plan with hotel costs". */
const planning = matcher('plan* itinerar* trip* estimat* budget* cost* ideas idea suggest* compar* average days weekend vacation holiday guide ప్లాన్* प्लान* यात्रा*');
/** Words that ask AI to write or lay something out, such as a table, list, chart or report. */
const writing = matcher('create creat make write draft format* formate* tabular column* row* chart* graph* sheet* spreadsheet* excel csv report* data sales revenue* profit* expense* invoice* salar* inventory stock* marks grades template* markdown summar* convert* అమరిక* ఫార్మాట్* फॉर्मेट* बनाओ बनाइए');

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
  // A business named by its name always opens its chat.
  const named = businesses.find(({ name }) => asked.includes(` ${fold(name.split(' ')[0])} `));
  if (named) return named.id;
  if (tokens.some(planning)) return undefined;
  // "Create a table of sales" asks AI to write something, not to reserve a table.
  if (tokens.some(writing)) return undefined;
  if (asked.includes(' drive through ')) return 'drive';
  return isFlightAsk(text) ? 'airline' : asksFor.find(([, test]) => tokens.some(test))?.[0];
}

// Huddle for Business. Businesses never pay for AI answers: each customer's own Huddle AI asks, on the customer's plan.
// A business pays to keep its data listed and current, for its locations, and for the people who answer chats and calls.
// A brand, such as a chain run by franchise owners, pays for the brand page, and each location's own owner pays for that location.
// Every plan is found the same way in nearby and AI search. Sample plans and amounts: set real ones before charging anyone.

export const businessPlans = [
  { id: 'free', name: 'Free', factor: 0, locations: 1, sync: 'upload', seats: 1, callMinutes: 100 },
  { id: 'local', name: 'Local', factor: 6, locations: 5, sync: 'daily', seats: 3, callMinutes: 1000 },
  { id: 'chain', name: 'Chain', factor: 20, locations: 50, sync: 'hourly', seats: 10, callMinutes: 5000 },
  // The brand page, shared menu and deals, with no locations of its own: each location's owner adds it on the Location plan.
  { id: 'brand', name: 'Brand', factor: 100, locations: 0, sync: 'live', seats: 50, callMinutes: 25000 },
] as const satisfies readonly { id: string; name: string; factor: number; locations: number; sync: SyncMode; seats: number; callMinutes: number }[];
export type BusinessPlan = (typeof businessPlans)[number];

/** What one location's owner pays to be on a brand's page: its own hours, local menu changes, bookings, chat and calls. */
export const locationPlan = { id: 'location', name: 'Location', factor: 1, seats: 2, callMinutes: 500 } as const;

/** A brand's location run by its own owner, such as a franchise, and that owner's changes to it. */
export type OwnedLocation = { brandID: string; brandName: string; location: BrandLocation };
export type BusinessAccount = {
  name: string; kind: BusinessKind; plan: BusinessPlan['id'] | typeof locationPlan.id; period: Period; data?: BusinessData; listing?: Listing;
  /** Set when this account owns one location of a brand. */ owns?: OwnedLocation;
  /** Call minutes bought on top of the plan this month. */ extraMinutes?: number;
};

/**
 * More call minutes, at what calls cost Huddle and no more, so a busy business never pays extra for being popular.
 * Chats with customers are always free and unlimited; only phone and video minutes are counted.
 */
export const minutePack = { minutes: 1000, factor: 2 } as const;
export const minutePackPrice = (country: CountryPrices = countryPrices[0], locale = 'en-US') => money(Math.round(country.month * minutePack.factor), country.currency, locale);

/** Plans saved before they were built on data map to the one that's now closest. */
const renamed: Record<string, BusinessPlan['id']> = { starter: 'local', growth: 'chain', pro: 'brand' };
export const planOf = (id: string): BusinessPlan => businessPlans.find((plan) => plan.id === (renamed[id] ?? id)) ?? businessPlans[0];
const isBrand = (plan: BusinessPlan) => plan.id === 'brand';
/** Whether a plan can list this many locations. A brand always can, because each location's owner pays for it. */
export const fitsPlan = (plan: BusinessPlan, locations: number) => isBrand(plan) || locations <= plan.locations;
/** The cheapest plan for this many locations. Past what Chain lists, it's a brand with owner-paid locations. */
export const planFor = (locations: number): BusinessPlan => businessPlans.find((plan) => !isBrand(plan) && locations <= plan.locations) ?? planOf('brand');

const money = (amount: number, currency: string, locale: string) => new Intl.NumberFormat(locale, { style: 'currency', currency, maximumFractionDigits: 0 }).format(amount);
/** What a plan costs its business a month or year in a country. A brand's locations aren't in it: their owners pay. */
export function planPrice(plan: BusinessPlan | typeof locationPlan, period: Period, country: CountryPrices = countryPrices[0], locale = 'en-US'): string {
  return money(Math.round(country.month * plan.factor) * (period === 'year' ? 10 : 1), country.currency, locale);
}
/** What everyone together pays for a brand with this many locations a month: the brand page, and each owner's location. */
export function brandTotal(locations: number, country: CountryPrices = countryPrices[0], locale = 'en-US'): string {
  return money(Math.round(country.month * planOf('brand').factor) + locations * Math.round(country.month * locationPlan.factor), country.currency, locale);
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
