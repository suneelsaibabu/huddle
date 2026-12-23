// Uber rides. Prices and pickup times are samples: real ones come from Uber's API, which needs Uber's approval.

/** An empty pickup means wherever the payer's phone is. */
export type Trip = { pickup: string; dropoff: string };
export type Ride = { id: string; name: string; people: number; minutesAway: number; lowDollars: number; highDollars: number };

/** From Uber's developer dashboard. Uber expects it before a public release. */
const uberClientID = '';

export const placeLength = 100;

const products = [
  { id: 'uberx', name: 'UberX', people: 4, minutesAway: 4, base: 5, perMile: 1.6 },
  { id: 'comfort', name: 'Comfort', people: 4, minutesAway: 6, base: 7, perMile: 2.1 },
  { id: 'uberxl', name: 'UberXL', people: 6, minutesAway: 8, base: 9, perMile: 2.6 },
];

/** Sample estimates. The same trip gives the same answer on every phone. */
export function ridesFor(trip: Trip): Ride[] {
  const sum = [...`${trip.pickup}>${trip.dropoff}`.toLowerCase()].reduce((total, letter) => total + letter.charCodeAt(0), 0);
  const miles = 2 + (sum % 9);
  return products.map(({ base, perMile, minutesAway, ...ride }) => {
    const lowDollars = Math.round(base + perMile * miles);
    return { ...ride, minutesAway: minutesAway + (sum % 3), lowDollars, highDollars: lowDollars + 3 };
  });
}

export const isRideAsk = (text: string) =>
  /\b(uber|taxi|cab)\b/i.test(text) || /\b(get|book|find|need|call|order)\b.*\ba ride\b/i.test(text);

/** Reads "get an Uber from the office to the airport". Anything missing can be typed on the card. */
export function tripFrom(text: string): Trip {
  const place = (word: string, other: string) => {
    const found = text.match(new RegExp(`\\b${word}\\s+(.+?)(?=\\s+${other}\\b|\\s+(?:please|now)\\b|[?.!,]*$)`, 'i'))?.[1] ?? '';
    return tidyPlace(found.replace(/^(go|get) to\s+/i, ''));
  };
  const pickup = place('from', 'to');
  return { pickup: /^(here|my (place|location)|current location)$/i.test(pickup) ? '' : pickup, dropoff: place('to', 'from') };
}

export const tidyPlace = (text: string) => text.trim().slice(0, placeLength);
export const pickupLabel = (trip: Trip) => trip.pickup || "Payer's current location";
export const priceLabel = (ride: { lowDollars: number; highDollars: number }) => `$${ride.lowDollars}–${ride.highDollars}`;

/**
 * Uber's documented link: it opens the Uber app, or Uber's site without the app.
 * It can only fill in a trip. The person still confirms and pays inside Uber.
 */
export function uberLink(trip: Trip): string {
  const values: [string, string][] = [['action', 'setPickup']];
  if (uberClientID) values.push(['client_id', uberClientID]);
  if (trip.pickup) values.push(['pickup[nickname]', trip.pickup], ['pickup[formatted_address]', trip.pickup]);
  else values.push(['pickup', 'my_location']);
  values.push(['dropoff[nickname]', trip.dropoff], ['dropoff[formatted_address]', trip.dropoff]);
  return `https://m.uber.com/ul/?${values.map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(value)}`).join('&')}`;
}
