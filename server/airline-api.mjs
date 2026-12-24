// A pretend airline's own computer system, reached only over HTTP with a key, as a real one would be.
// Everything in it is made up. It holds many customers' bookings, so the demo shows that Huddle fetches only the few it needs.
import { addDays, clockIn, digits, isDay, luckOf, newCode, rulesAbout, serve } from './pretend.mjs';

const cities = [['Dallas', 89, '1h 5m'], ['Denver', 148, '2h 20m'], ['Chicago', 172, '2h 45m'], ['New York', 214, '3h 40m'], ['Los Angeles', 196, '3h 15m']];
const times = [['07:05', 0], ['12:40', 24], ['18:15', 12]];
const rules = [
  ['Carry-on bags', 'One small bag and one carry-on up to 22 x 14 x 9 inches are free on every flight.'],
  ['Checked bags', 'The first checked bag is $35 and the second is $45, each up to 50 pounds. A bag from 51 to 70 pounds costs $75 more. Heavier bags are not accepted.'],
  ['Pets', 'Small cats and dogs may fly in the cabin for $95 each way, in a carrier that fits under the seat. Each flight takes up to 4 pets, so add yours at least 48 hours before. Service dogs fly free.'],
  ['Refunds and cancellations', 'Any ticket cancelled within 24 hours of booking gets a full refund. After that, the value stays as a travel credit for 12 months. If Bluefern Air cancels a flight or delays it by 3 hours or more, the customer may choose a full refund.'],
  ['Changing a flight', 'Changes are free up to 1 hour before departure. The customer pays any difference in fare, or gets it back as a credit.'],
  ['Children and babies', 'A baby under 2 flies free on an adult’s lap. Children under 12 must travel with someone aged 16 or older. Strollers and car seats are checked free.'],
  ['Wheelchairs and assistance', 'Wheelchairs and mobility aids are carried free. Ask for assistance at least 48 hours before the flight, or at the airport.'],
  ['Check-in and boarding', 'Online check-in opens 24 hours before departure. Bags must be checked 45 minutes before, and the gate closes 15 minutes before departure.'],
];

/** `others` is how many made-up customers it has besides whoever tries the demo. */
export function makeAirlineAPI({ key, now = Date.now, others = 50_000 }) {
  const clock = () => clockIn(now());
  const late = new Map();

  const flightOn = (city, slot, day) => {
    const [[name, base, duration], [time, extra]] = [cities[city], times[slot]];
    const code = `BF ${100 + city * 20 + slot * 2}`;
    const id = `${code.replace(' ', '')}-${day}`;
    const luck = luckOf(id);
    const isBusy = [0, 5].includes(new Date(`${day}T00:00:00Z`).getUTCDay());
    const isKnown = day <= addDays(clock().slice(0, 10), 1);
    const minutes = late.get(id) ?? (luck % 5 === 0 ? 10 + (luck % 50) : 0);
    return { id, number: code, from: 'Austin', to: name, departs: `${day}T${time}`, duration, price: base + extra + (isBusy ? 20 : 0), ...(isKnown && { minutesLate: minutes, gate: `B${1 + (luck % 20)}` }) };
  };
  const flightWith = (id) => {
    const [, code, day] = /^BF(\d{3})-(.{10})$/.exec(id ?? '') ?? [];
    const [city, slot] = [Math.floor((code - 100) / 20), ((code - 100) % 20) / 2];
    return isDay(day) && cities[city] && times[slot] ? flightOn(city, slot, day) : undefined;
  };

  const bookings = new Map();
  const byPhone = new Map();
  const refunds = new Map();
  const done = new Map();
  const keep = (booking) => { bookings.set(booking.code, booking); byPhone.set(booking.phone, [...new Set([...(byPhone.get(booking.phone) ?? []), booking.code])]); return booking; };
  const today = clock().slice(0, 10);
  for (let i = 0; i < others; i++) {
    const flight = flightOn(i % 5, i % 3, addDays(today, i % 60));
    // Six characters after BF, so a guess never opens one of these.
    keep({ code: `BF${(0x100000 + i).toString(16).toUpperCase()}`, phone: `1555${String(i).padStart(7, '0')}`, name: `Customer ${i}`, flight: flight.id, paid: flight.price });
  }

  /** Whoever tries the demo gets trips of their own: one leaving soon and late, one later, and a refund on its way. */
  const welcome = (phone) => {
    const at = clock();
    const isEvening = at.slice(11) >= '16:30';
    const soon = flightOn(0, isEvening ? 0 : 2, isEvening ? addDays(at.slice(0, 10), 1) : at.slice(0, 10));
    late.set(soon.id, 25);
    const later = flightOn(1, 1, addDays(at.slice(0, 10), 5));
    for (const flight of [soon, later]) keep({ code: newCode('BF', bookings), phone, name: 'You', flight: flight.id, paid: flight.price });
    refunds.set(phone, [{ amount: 172, route: 'Austin → Chicago', sent: addDays(at.slice(0, 10), -2), expected: addDays(at.slice(0, 10), 3) }]);
  };
  const shown = ({ code, flight, paid }) => ({ code, paid, flight: flightWith(flight) });
  const upcoming = (flight) => flight.departs > clock();

  const work = {
    'GET /cities': () => cities.map(([name]) => name),
    'GET /flights': ({ to, date }) => {
      const city = cities.findIndex(([name]) => name === to);
      if (city < 0 || !isDay(date)) return undefined;
      return times.map((_, slot) => flightOn(city, slot, date)).filter(upcoming);
    },
    /** Counted here, over every flight of the last 90 days, so only the totals leave. */
    'GET /record': ({ to }) => {
      const city = cities.findIndex(([name]) => name === to);
      if (city < 0) return undefined;
      const start = clock().slice(0, 10);
      return times.map(([time], slot) => {
        const delays = Array.from({ length: 90 }, (_, i) => flightOn(city, slot, addDays(start, -1 - i)).minutesLate);
        const lates = delays.filter((minutes) => minutes >= 15);
        return { number: flightOn(city, slot, start).number, departs: time, flights: 90, percentOnTime: Math.round(100 * (1 - lates.length / 90)), averageMinutesLate: lates.length ? Math.round(lates.reduce((sum, minutes) => sum + minutes, 0) / lates.length) : 0 };
      });
    },
    'GET /bookings': ({ phone }) => {
      const owner = digits(phone);
      if (owner.length < 7) return undefined;
      if (!byPhone.has(owner)) welcome(owner);
      return byPhone.get(owner).map((code) => shown(bookings.get(code))).filter(({ flight }) => upcoming(flight));
    },
    'GET /refunds': ({ phone }) => { if (!byPhone.has(digits(phone))) welcome(digits(phone)); return refunds.get(digits(phone)) ?? []; },
    /** A simple word search. A real airline's long documents need a proper search index. */
    'GET /rules': ({ about }) => rulesAbout(rules, about),
    /** Books, or moves the booking in `code`. `amount` is what the customer said yes to, so a price that moved is refused. */
    'POST /bookings': ({ phone, flight: id, code, amount }) => {
      const flight = flightWith(id);
      const old = code ? bookings.get(code) : undefined;
      if (!flight || !upcoming(flight) || digits(phone).length < 7 || (code && old?.phone !== digits(phone))) return undefined;
      if (amount !== flight.price - (old?.paid ?? 0)) return { status: 409 };
      return shown(keep({ ...old, code: old?.code ?? newCode('BF', bookings), phone: digits(phone), name: old?.name ?? 'You', flight: flight.id, paid: flight.price }));
    },
  };

  return serve(key, work);
}
