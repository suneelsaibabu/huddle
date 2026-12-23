// The airline's chat when Huddle's server is on: the server asks the airline's own system, and AI answers from what it returns.
// Cards show the airline's records, not AI's words.
import { AirlineChat, flightBooking, type AirlineBody, type Booking, type Flight, type FlightQuote } from './airline.ts';
import type { DeskCard } from './business.ts';
import { dayOf } from './events.ts';
import type { Language } from './language.ts';

/** Times are the airport's own, such as 2026-12-23T18:15. */
type DeskFlight = Omit<Flight, 'departsAt'> & { departs: string };
type DeskBooking = { code: string; paid: number; flight: DeskFlight };
type AirlineCard = { kind: 'flights'; flights: DeskFlight[]; changing?: DeskBooking } | { kind: 'bookings'; bookings: DeskBooking[] }
  | { kind: 'refunds'; refunds: { amount: number; route: string; sent: string; expected: string }[] };

/** A business's local time, shown on the phone as it is there. */
export const timeOf = (local: string) => { const [year, month, date, hour = 0, minute = 0] = local.split(/[-T:]/).map(Number); return new Date(year, month - 1, date, hour, minute).getTime(); };
const flightFrom = ({ departs, ...flight }: DeskFlight): Flight => ({ ...flight, departsAt: timeOf(departs) });
const bookingFrom = ({ code, paid, flight }: DeskBooking): Booking => ({ code, flight: { ...flightFrom(flight), price: paid } });

export class LiveAirlineChat extends AirlineChat {
  bookings: Booking[] = [];

  protected answer(text: string, language: Language) { this.askDesk(text, language); }

  offerChange(booking: Booking, language: Language, date?: Date) {
    void this.request('more', { code: booking.code, date: date && dayOf(date) }, language, ({ cards = [] }) => {
      this.say('Pick a new flight to {to}. Each shows the difference from what you paid.', language, { to: booking.flight.to });
      cards.forEach((card) => this.showCard(card));
    });
  }

  protected complete({ id, flight, changing, amount, seats, extras }: FlightQuote, language: Language) {
    // Seats and extras go along, but the sample server doesn't keep them yet; My bookings on the phone does.
    void this.request('book', { flight: flight.id, booking: changing?.code, amount, quote: id, seats, extras }, language, ({ booking }) => {
      const made = { ...bookingFrom(booking as DeskBooking), seats, extras };
      this.booked(flightBooking(made, Date.now()));
      this.remember([made]);
      this.say(changing ? 'Your flight is changed. This is a test, so no money moved.' : 'You’re booked. This is a test, so no money was charged.', language);
      this.add('ai', { kind: 'booking', booking: made });
    });
  }

  protected showCard(shown: DeskCard) {
    const card = shown as AirlineCard;
    const bodies: AirlineBody[] = [];
    if (card.kind === 'flights') {
      const changing = card.changing && bookingFrom(card.changing);
      if (changing) this.remember([changing]);
      if (card.flights.length) bodies.push({ kind: 'flights', flights: card.flights.map(flightFrom), changing });
    }
    if (card.kind === 'bookings') {
      const bookings = card.bookings.map(bookingFrom);
      this.remember(bookings);
      bodies.push(...bookings.map((booking) => ({ kind: 'booking' as const, booking })));
    }
    if (card.kind === 'refunds') bodies.push(...card.refunds.map(({ amount, route, sent, expected }) => ({ kind: 'refund' as const, refund: { amount, route, sentAt: timeOf(sent), expectedAt: timeOf(expected) } })));
    bodies.forEach((body) => this.add('ai', body));
  }

  private remember(bookings: Booking[]) { this.bookings = [...this.bookings.filter((old) => !bookings.some((item) => item.code === old.code)), ...bookings]; }
}
