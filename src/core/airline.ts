// A made-up airline: prices, bookings, changes and refunds, answered only from its own data.
// Everything here is sample data. A real business would connect its booking system in place of this file.
import { BusinessChat, addDays, dateIn, is as common, type BaseQuote, type BusinessInfo, type ChatOptions, type CommonBody, type DeskCard } from './business.ts';
import type { Language } from './language.ts';
import { matcher, tokensOf } from './understand.ts';
import { makeID } from './room.ts';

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
export type Refund = { amount: number; route: string; sentAt: number; expectedAt: number };
export type Booking = { code: string; flight: Flight };
/** For a change, `amount` is the fare difference and may be below zero. */
export type FlightQuote = BaseQuote & { flight: Flight; changing?: Booking; amount: number };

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
    this.bookings = [{ code: 'BF7Q2K', flight: flightsOn(cities[1], addDays(start, 5))[1] }];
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
      case 'cancel': return this.offerContact('I can’t cancel that yet. A person can do it for you.', language);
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

  pick(flight: Flight, changing?: Booking) { this.offer({ id: makeID(), flight, changing, amount: flight.price - (changing?.flight.price ?? 0) }); }

  /** A change can be approved only while its booking is still as it was. */
  protected isStillOffered({ flight, changing }: FlightQuote) { return flight.departsAt > this.now().getTime() && (!changing || this.isCurrent(changing)); }

  protected complete({ flight, changing }: FlightQuote, language: Language) {
    const booking = { code: changing?.code ?? this.newCode('BF'), flight };
    this.bookings = changing ? this.bookings.map((item) => (item.code === changing.code ? booking : item)) : [...this.bookings, booking];
    this.say(changing ? 'Your flight is changed. This is a test, so no money moved.' : 'You’re booked. This is a test, so no money was charged.', language);
    this.add('ai', { kind: 'booking', booking });
  }
}
