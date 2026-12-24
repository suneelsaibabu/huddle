// What an airline's AI can look up, and how to fetch it. Connecting another airline means writing one more file like this one.
import { BusinessProblem, clockOf, connect, dayAfter, isDay, tool, weekdayOf } from './connect.mjs';

const minute = 60_000;

export function airlineBusiness(options) {
  const call = connect(options);
  const bookingsOf = (phone) => call('/bookings', { query: { phone } });
  const owned = async (phone, code) => (await bookingsOf(phone)).find((booking) => booking.code === code);

  /** Flights for a day, or the next ones to leave. For a change, the flight they already have is left out. */
  const find = async (to, date, today, booking) => {
    const flights = [];
    const first = isDay(date) && date >= today ? date : booking ? booking.flight.departs.slice(0, 10) : today;
    for (let i = 0; i < 7 && !flights.length; i++) flights.push(...(await call('/flights', { query: { to, date: dayAfter(first, i) } })).filter((flight) => flight.id !== booking?.flight.id));
    return { kind: 'flights', flights, ...(booking && { changing: booking }) };
  };

  /** What Claude reads about a flight: only what the customer could see on a card. */
  const briefly = ({ id, departs, minutesLate, price, ...flight }) => ({
    ...flight, price: `$${price}`, day: departs.slice(0, 10), weekday: weekdayOf(departs.slice(0, 10)), departs: clockOf(departs.slice(11)),
    status: minutesLate === undefined ? 'not known until the day before' : minutesLate ? `${minutesLate} minutes late, now expected to leave at ${clockOf(new Date(Date.parse(`${departs}:00Z`) + minutesLate * minute).toISOString().slice(11, 16))}` : 'on time',
  });

  return {
    about: 'Bluefern Air, an airline that flies from Austin',
    how: 'For a new or changed flight, call find_flights and tell the customer to pick one.',
    async tools() {
      const to = { type: 'string', enum: await call('/cities') };
      return [
        tool('find_flights', 'Flights from Austin on a day, with live prices, delays and gates.', { to, date: { type: 'string', description: 'YYYY-MM-DD, or empty for the next flights' }, booking: { type: 'string', description: 'The code of the customer’s booking to change, or empty for a new trip' } }),
        tool('my_bookings', 'This customer’s own upcoming bookings, with delays and gates. Use it for “is my flight on time”, and before changing a flight.'),
        tool('my_refunds', 'This customer’s own refunds.'),
        tool('route_record', 'How often flights to a city left on time over the last 90 days, for each departure time.', { to }),
        tool('airline_rules', 'The airline’s rules on bags, pets, refunds, changes, children, assistance and check-in.', { about: { type: 'string', description: 'A few English words' } }),
      ];
    },
    isPrivate: (name, input) => name === 'my_bookings' || name === 'my_refunds' || (name === 'find_flights' && !!input.booking),
    async lookUp(name, input, { phone, today, cards }) {
      switch (name) {
        case 'find_flights': {
          const booking = input.booking ? await owned(phone, input.booking) : undefined;
          if (input.booking && !booking) return 'This customer has no such booking.';
          const card = await find(booking?.flight.to ?? input.to, input.date, today, booking);
          cards.set('flights', card);
          return card.flights.map((flight) => ({ ...briefly(flight), ...(booking && { differenceToPay: `$${flight.price - booking.paid}` }) }));
        }
        case 'my_bookings': {
          const bookings = await bookingsOf(phone);
          cards.set('bookings', { kind: 'bookings', bookings });
          return bookings.map(({ code, paid, flight }) => ({ code, paid: `$${paid}`, ...briefly(flight) }));
        }
        case 'my_refunds': {
          const refunds = await call('/refunds', { query: { phone } });
          cards.set('refunds', { kind: 'refunds', refunds });
          return refunds.map((refund) => ({ ...refund, amount: `$${refund.amount}`, status: 'sent to their card' }));
        }
        // Counted by the airline's own system. Claude only explains the totals.
        case 'route_record': return (await call('/record', { query: { to: input.to } })).map((item) => ({ ...item, departs: clockOf(item.departs), percentOnTime: `${item.percentOnTime}%` }));
        case 'airline_rules': return call('/rules', { query: { about: String(input.about).slice(0, 200) } });
        default: return 'No such tool.';
      }
    },
    owns: async (phone, code) => !!(await owned(phone, code)),
    book: (phone, { flight, booking, amount }, once) => call('/bookings', { body: { phone, flight, code: booking || undefined, amount }, once }),
    /** Other flights for one of their bookings. */
    async more(phone, { code, date, today }) {
      const booking = await owned(phone, code);
      if (!booking) throw new BusinessProblem('changed');
      return { cards: [await find(booking.flight.to, date, today, booking)] };
    },
  };
}
