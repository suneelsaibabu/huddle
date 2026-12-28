// A business's own pages, such as its menu, shop, showtimes or flights. Customers open them for prices that are always
// current, and Huddle's AI reads them to answer questions, so the business never types its data into Huddle.
import type { BusinessKind } from './business.ts';

export const linkKinds = ['menu', 'shop', 'showtimes', 'flights', 'rooms', 'tickets', 'booking'] as const;
export type LinkKind = (typeof linkKinds)[number];
export type PageLinks = Partial<Record<LinkKind | 'website', string>>;

/** The page that matters most for each kind of business. */
export const mainLinkOf: Record<BusinessKind, LinkKind> = {
  Restaurant: 'menu', Store: 'shop', Cinema: 'showtimes', Airline: 'flights', Hotel: 'rooms', 'Bus company': 'tickets',
  Clinic: 'booking', Salon: 'booking', 'Event venue': 'tickets', Other: 'booking',
};
/** What the box asks for, and what the button on the business's page says. */
export const linkWords: Record<LinkKind, { field: string; button: string; about: string }> = {
  menu: { field: 'Menu link', button: 'See menu', about: 'menu' },
  shop: { field: 'Shop link (your products)', button: 'Shop products', about: 'products' },
  showtimes: { field: 'Showtimes link', button: 'See showtimes', about: 'showtimes' },
  flights: { field: 'Flights link', button: 'Book flights', about: 'flights' },
  rooms: { field: 'Rooms link', button: 'Book a room', about: 'rooms' },
  tickets: { field: 'Tickets link', button: 'Buy tickets', about: 'tickets' },
  booking: { field: 'Booking link', button: 'Book', about: 'services' },
};

/** A link people type, made a proper https address, or nothing when it isn't one. */
export function tidyLink(typed: string): string | undefined {
  const link = typed.trim();
  if (!link) return undefined;
  const full = /^https?:\/\//i.test(link) ? link.replace(/^http:/i, 'https:') : `https://${link}`;
  return /^https:\/\/[a-z0-9-]+(\.[a-z0-9-]+)+(:\d+)?(\/\S*)?$/i.test(full) && full.length <= 300 ? full : undefined;
}

/** Which plan fits, from a few plain questions. A franchise store joins its brand instead of picking a plan. */
export const planGuide = [
  { id: 'local', question: 'I have one shop, or a few (up to 5)' },
  { id: 'chain', question: 'My company owns all its stores itself' },
  { id: 'brand', question: 'I’m the head office of a brand, and owners run the stores' },
  { id: 'join', question: 'I own one store of a brand (a franchise)' },
] as const;
export type GuideAnswer = (typeof planGuide)[number]['id'];
