// A made-up airline: prices, bookings, changes and refunds, answered only from its own data.
// Everything here is sample data. A real business would connect its booking system in place of this file.
import { BusinessChat, addDays, dateIn, is as common, type BaseQuote, type BusinessInfo, type ChatOptions, type CommonBody, type DeskCard } from './business.ts';
import type { Language } from './language.ts';
import { matcher, tokensOf } from './understand.ts';
import { makeID } from './room.ts';
import { changeExtra, layouts, menus, priceOf, rulesFor, seatExtraCents, suggestSeats, toggleSeat, type ExtraLine, type MyBooking } from './bookings.ts';
import { sampleLogos } from './pictures.ts';

const cities = [
  { id: 'dallas', name: 'Dallas', base: 89, duration: '1h 5m', is: matcher('dallas* డల్లాస్* డాలస్* डलास* डैलस*') },
  { id: 'denver', name: 'Denver', base: 148, duration: '2h 20m', is: matcher('denver* డెన్వర్* डेनवर*') },
  { id: 'chicago', name: 'Chicago', base: 172, duration: '2h 45m', is: matcher('chicago* షికాగో* చికాగో* शिकागो*') },
  { id: 'newyork', name: 'New York', base: 214, duration: '3h 40m', is: matcher('york* newyork* nyc యార్క్* న్యూయార్క్* यॉर्क* न्यूयॉर्क*') },
  { id: 'losangeles', name: 'Los Angeles', base: 196, duration: '3h 15m', is: matcher('angeles* ఏంజిల్స్* ఏంజెలెస్* एंजिल्स* एंजेलिस*') },
];
type City = (typeof cities)[number];
export const home = 'Austin';
export const cityNames = cities.map((city) => city.name);

export const airline: BusinessInfo = {
  id: 'airline', name: 'Bluefern Air', kind: 'Airline', about: 'Flies from {from} to {cities}', aboutValues: { from: home, cities: cityNames.join(', ') }, person: 'Nina', hours: [6, 22],
  canHelp: ['Flight prices and booking', 'Your bookings', 'Flight changes', 'Refund status'],
  quickAsks: ['Where’s my refund?', 'Change my flight', 'Flights to Dallas Friday', 'My bookings', 'Talk to a person'],
};

/** `id`, `minutesLate` and `gate` come from an airline's own system. */
export type Flight = { id?: string; minutesLate?: number; gate?: string; number: string; to: string; duration: string; departsAt: number; price: number };
/**
 * Where someone without Huddle Plus books the same flight, at the same price. In the finished app this is the airline's or a
 * travel partner's page with Huddle's referral code, so Huddle earns a referral; here it searches for the flight.
 */
export const flightPartnerLink = (flight: Flight, from = home) =>
  `https://www.google.com/travel/flights?q=${encodeURIComponent(`${flight.number} ${from} to ${flight.to} ${new Date(flight.departsAt).toISOString().slice(0, 10)}`)}`;
export type Refund = { amount: number; route: string; sentAt: number; expectedAt: number };
/** `seats` and `extras`, such as a meal or a bag, were picked when booking. */
export type Booking = { code: string; flight: Flight; seats?: string[]; extras?: ExtraLine[] };
/** For a change, `amount` is the fare difference and may be below zero. Seats and extras are picked before the yes. */
export type FlightQuote = BaseQuote & { flight: Flight; changing?: Booking; amount: number; seats: string[]; extras: ExtraLine[] };

/** The same on every phone, so taken seats match. */
export const seatKeyOf = (flight: Flight) => `${flight.number}@${flight.departsAt}`;

/** A booking as the customer's My bookings keeps it. Prices there are in cents. */
export function flightBooking({ code, flight, seats = [], extras = [] }: Booking, at: number): MyBooking {
  const booking: MyBooking = {
    code, businessID: airline.id, businessName: airline.name, kind: 'flight', title: '{from} to {to}', titleValues: { from: home, to: flight.to }, detail: `${flight.number} · ${flight.duration}`,
    startsAt: flight.departsAt, bookedAt: at, people: 1, seats, layout: 'plane', seatKey: seatKeyOf(flight), extras, menu: menus.airline, baseCents: flight.price * 100,
    rules: rulesFor(airline.id), paidCents: 0, status: 'upcoming', history: [{ text: 'Booked', at }], picture: sampleLogos.airline,
  };
  return { ...booking, paidCents: priceOf(booking) };
}
/** What the customer pays now: the fare, or its difference, plus seat extras and food. */
export const quoteCents = ({ amount, seats, extras, changing }: FlightQuote) =>
  amount * 100 + seatExtraCents(layouts.plane, seats) - seatExtraCents(layouts.plane, changing?.seats ?? []) + priceOf({ baseCents: 0, seats: [], extras, menu: menus.airline }) - (changing ? priceOf({ baseCents: 0, seats: [], extras: changing.extras ?? [], menu: menus.airline }) : 0);
/** A free seat away from the extra-legroom rows, for a flight booked without one. */
const firstSeat = (flight: Flight) => suggestSeats(flightBooking({ code: '', flight }, 0), 'together') ?? [];

export type AirlineBody = { kind: 'booking'; booking: Booking } | { kind: 'refund'; refund: Refund } | { kind: 'flights'; flights: Flight[]; changing?: Booking };

const day = 86_400_000;
const times = [{ hour: 7, minute: 5, extra: 0 }, { hour: 12, minute: 40, extra: 24 }, { hour: 18, minute: 15, extra: 12 }];

function flightsOn(city: City, date: Date): Flight[] {
  const isBusy = [0, 5].includes(date.getDay());
  return times.map(({ hour, minute, extra }, i) => ({
    number: `BF ${100 + cities.indexOf(city) * 20 + i * 2}`, to: city.name, duration: city.duration, price: city.base + extra + (isBusy ? 20 : 0),
    departsAt: new Date(date.getFullYear(), date.getMonth(), date.getDate(), hour, minute).getTime(),
  }));
}

/** Flights still to leave on the day, or on the next day that has some. */
function nextFlights(city: City, date: Date, now: Date, except?: Flight): Flight[] {
  for (let i = 0; ; i++) {
    const found = flightsOn(city, addDays(date, i))
      .filter((flight) => flight.departsAt > now.getTime() && flight.departsAt !== except?.departsAt);
    if (found.length) return found;
  }
}

// Understanding the customer, in the app's built-in languages

const is = {
  ...common,
  refund: matcher('refund* reembols* rimbors* రీఫండ్* రిఫండ్* रिफंड* रीफंड*'),
  change: matcher('change* reschedul* move switch cambi* modific* spost* marchu* maarchu* మార్చ* badal* badl* बदल*'),
  flight: matcher('flight* fly flying plane ticket* vuelo* volar volo voli volare billete* bigliett* ఫ్లైట్* విమాన* టికెట్* फ्लाइट* उड़ान* टिकट* विमान*'),
};

export type AirlineAsk =
  | { kind: 'refund' | 'cancel' | 'person' | 'call' | 'booking' | 'where' | 'help' }
  | { kind: 'change' | 'flights'; city?: City; date?: Date };

export function airlineAskIn(text: string, now: Date): AirlineAsk {
  const tokens = tokensOf(text);
  const has = (test: typeof is.refund) => tokens.some(test);
  const city = cities.find((item) => tokens.some(item.is));
  const date = dateIn(text, now);
  if (has(is.refund)) return { kind: 'refund' };
  if (has(is.person)) return { kind: 'person' };
  if (has(is.cancel)) return { kind: 'cancel' };
  if (has(is.change)) return { kind: 'change', city, date };
  if (city) return { kind: 'flights', city, date };
  if (has(is.mine) && (has(is.flight) || has(is.booking))) return { kind: 'booking' };
  if (has(is.flight) || has(is.price)) return { kind: 'where' };
  if (has(is.booking)) return { kind: 'booking' };
  return { kind: has(is.call) ? 'call' : 'help' };
}

/** Whether a question asked anywhere in the app is one for an airline. */
export function isFlightAsk(text: string): boolean {
  const flying = matcher('flight* vuelo* volo voli ఫ్లైట్* విమాన* फ्लाइट* उड़ान* विमान* bluefern airline*');
  const riding = matcher('uber taxi* cab ride ఉబర్* టాక్సీ* उबर* टैक्सी*');
  const tokens = tokensOf(text);
  return tokens.some(flying) && !tokens.some(riding);
}

export class AirlineChat extends BusinessChat<AirlineBody, FlightQuote> {
  bookings: Booking[];
  readonly refund: Refund;

  constructor(options: ChatOptions) {
    super(airline, options);
    const start = this.now();
    const flight = flightsOn(cities[1], addDays(start, 5))[1];
    this.bookings = [{ code: 'BF7Q2K', flight, seats: firstSeat(flight) }];
    this.refund = { amount: 172, route: `${home} → Chicago`, sentAt: start.getTime() - 2 * day, expectedAt: start.getTime() + 3 * day };
    this.say('Hi! I’m {business}’s AI. I can check prices, book or change flights, and look up your bookings and refunds.', options.language, { business: airline.name });
  }

  protected answer(text: string, language: Language) {
    const ask = airlineAskIn(text, this.now());
    switch (ask.kind) {
      case 'refund':
        return this.askPrivate(language, () => {
          this.say('Your refund was approved and sent to your card.', language);
          this.add('ai', { kind: 'refund', refund: this.refund });
        });
      case 'person': return this.talkToPerson(language);
      case 'call': return this.offerContact('You can call customer care or chat with a person.', language);
      case 'cancel': return this.offerManage(language);
      case 'booking':
        return this.askPrivate(language, () => {
          this.say('Here are your bookings.', language);
          this.bookings.forEach((booking) => this.add('ai', { kind: 'booking', booking }));
        });
      case 'change': {
        const booking = (ask.city && this.bookings.find((item) => item.flight.to === ask.city!.name)) ?? this.bookings[this.bookings.length - 1];
        return this.askPrivate(language, () => this.offerChange(booking, language, ask.date));
      }
      case 'flights':
        this.say('Here are flights from {from} to {to}.', language, { from: home, to: ask.city!.name });
        return this.add('ai', { kind: 'flights', flights: nextFlights(ask.city!, ask.date ?? addDays(this.now(), 1), this.now()) });
      case 'where': return this.say('Where to? This sample airline flies from {from} to {cities}.', language, { from: home, cities: cityNames.join(', ') });
      default: return this.say('I can help with flight prices, bookings, changes and refunds. Or ask to talk to a person.', language);
    }
  }

  /** Only with a server. See airlineLive.ts. */
  protected showCard(_card: DeskCard) {}

  protected choices(body: AirlineBody | CommonBody) { return body.kind === 'flights' ? body.flights.map((flight) => () => this.pick(flight, body.changing)) : []; }

  offerChange(booking: Booking, language: Language, date?: Date) {
    const city = cities.find((item) => item.name === booking.flight.to)!;
    const flights = nextFlights(city, date ?? new Date(booking.flight.departsAt), this.now(), booking.flight);
    this.say('Pick a new flight to {to}. Each shows the difference from what you paid.', language, { to: city.name });
    this.add('ai', { kind: 'flights', flights, changing: booking });
  }

  /** Whether a booking shown earlier is still as it was. */
  isCurrent({ code, flight }: Booking) { return this.bookings.some((item) => item.code === code && item.flight.number === flight.number && item.flight.departsAt === flight.departsAt); }

  protected recordCodes() { return this.bookings.map((booking) => booking.code); }

  pick(flight: Flight, changing?: Booking) {
    const kept = (changing?.seats ?? []).filter((seat) => toggleSeat(layouts.plane, seatKeyOf(flight), [], seat, 1).length);
    this.offer({ id: makeID(), flight, changing, amount: flight.price - (changing?.flight.price ?? 0), seats: kept.length ? kept : firstSeat(flight), extras: changing?.extras ?? [] });
  }
  /** A seat tapped on the seat map, before the yes. */
  pickSeat(quoteID: string, seat: string) {
    const quote = this.quotes.find((item) => item.id === quoteID);
    if (quote) this.updateQuote(quoteID, { seats: toggleSeat(layouts.plane, seatKeyOf(quote.flight), quote.seats, seat, 1) });
  }
  /** One more or one fewer meal, snack box or bag, before the yes. */
  changeExtra(quoteID: string, extraID: string, by: number) {
    const quote = this.quotes.find((item) => item.id === quoteID);
    if (quote) this.updateQuote(quoteID, { extras: changeExtra(menus.airline, quote.extras, extraID, by) });
  }
  /** Booking needs a seat. */
  canApprove(quote: FlightQuote) { return this.canChange(quote) && quote.seats.length === 1; }

  /** A change can be approved only while its booking is still as it was. */
  protected isStillOffered({ flight, changing }: FlightQuote) { return flight.departsAt > this.now().getTime() && (!changing || this.isCurrent(changing)); }

  protected complete({ flight, changing, seats, extras }: FlightQuote, language: Language) {
    const booking = { code: changing?.code ?? this.newCode('BF'), flight, seats, extras };
    this.booked(flightBooking(booking, this.now().getTime()));
    this.bookings = changing ? this.bookings.map((item) => (item.code === changing.code ? booking : item)) : [...this.bookings, booking];
    this.say(changing ? 'Your flight is changed. This is a test, so no money moved.' : 'You’re booked. This is a test, so no money was charged.', language);
    this.add('ai', { kind: 'booking', booking });
  }
}
