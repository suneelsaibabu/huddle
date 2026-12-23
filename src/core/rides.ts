// Uber rides. Prices and pickup times are samples: real ones come from Uber's API, which needs Uber's approval.
import { findCountry, localCents, regionIn, type Region } from './countries.ts';

/** An empty pickup means wherever the payer's phone is. */
export type Trip = {
  pickup: string; dropoff: string;
  /** Who rides, when it isn't the person booking, such as "Dad". Then the pickup must be filled in. */
  rider?: string;
  /** Where the trip is, when its rides and currency differ from the usual ones. */
  region?: Region;
};
export type Ride = { id: string; name: string; people: number; minutesAway: number; low: number; high: number; /** Dollars if missing. */ currency?: string };

/** From Uber's developer dashboard. Uber expects it before a public release. */
const uberClientID = '';

export const placeLength = 100;

const products = [
  { id: 'uberx', name: 'UberX', people: 4, minutesAway: 4, base: 5, perMile: 1.6 },
  { id: 'comfort', name: 'Comfort', people: 4, minutesAway: 6, base: 7, perMile: 2.1 },
  { id: 'uberxl', name: 'UberXL', people: 6, minutesAway: 8, base: 9, perMile: 2.6 },
];

/** Uber's kinds of ride in India differ from the usual ones. */
const indianProducts = [
  { id: 'uber-go', name: 'Uber Go', people: 4, minutesAway: 4, base: 60, perMile: 22 },
  { id: 'uber-auto', name: 'Uber Auto', people: 3, minutesAway: 3, base: 40, perMile: 17 },
  { id: 'premier', name: 'Premier', people: 4, minutesAway: 6, base: 90, perMile: 30 },
];

/** The trip can be priced and booked: someone else's phone isn't where the payer's is, so their pickup is needed. */
export const isTripReady = ({ pickup, dropoff, rider }: Trip) => !!dropoff && (!rider || !!pickup);

/** Sample estimates. The same trip gives the same answer on every phone. */
export function ridesFor(trip: Trip): Ride[] {
  const sum = [...`${trip.pickup}>${trip.dropoff}`.toLowerCase()].reduce((total, letter) => total + letter.charCodeAt(0), 0);
  const miles = 2 + (sum % 9);
  const country = findCountry(trip.region);
  const isIndia = trip.region === 'IN';
  const local = (dollars: number) => (isIndia ? dollars : Math.round(localCents(dollars * 100, trip.region) / 100));
  return (isIndia ? indianProducts : products).map(({ base, perMile, minutesAway, ...ride }) => {
    const low = Math.round(base + perMile * miles);
    return { ...ride, minutesAway: minutesAway + (sum % 3), low: local(low), high: local(low + (isIndia ? 40 : 3)), ...(country && { currency: country.sign }) };
  });
}

export const rideSteps = ['finding', 'coming', 'riding', 'done'] as const;
/** A sample ride, sped up to under two minutes. Real tracking needs Uber's updates. */
export function rideAt(bookedAt: number, now: number): { step: (typeof rideSteps)[number]; /** Of the drive now under way, from 0 to 1. */ progress: number; minutesLeft: number } {
  const [coming, riding, done] = [5, 50, 105];
  const seconds = Math.max(0, now - bookedAt) / 1000;
  if (seconds < coming) return { step: 'finding', progress: 0, minutesLeft: 0 };
  if (seconds >= done) return { step: 'done', progress: 1, minutesLeft: 0 };
  const isRiding = seconds >= riding;
  const progress = isRiding ? (seconds - riding) / (done - riding) : (seconds - coming) / (riding - coming);
  return { step: isRiding ? 'riding' : 'coming', progress, minutesLeft: Math.max(1, Math.ceil((isRiding ? 18 : 5) * (1 - progress))) };
}

export const isRideAsk = (text: string) =>
  /\b(uber|taxi|cab)\b/i.test(text) || /\b(get|book|find|need|call|order)\b.*\ba ride\b/i.test(text);

const relatives = 'dad|daddy|father|mom|mum|mother|parents|brother|sister|wife|husband|son|daughter|grandma|grandmother|grandpa|grandfather|uncle|aunt|cousin|friend';
/** "for my dad", and "who is in India" after it. */
const riderPhrase = new RegExp(`\\s*\\bfor\\s+(?:my\\s+)?(${relatives})\\b(?:\\s*,?\\s*(?:who\\s+is|who[’']?s|who\\s+lives)?\\s+in\\s+[a-z]+)?`, 'i');

/** Who and which country a request is for, such as "for my mom in India". */
export const personIn = (text: string): { name?: string; region?: Region } => {
  const name = text.match(riderPhrase)?.[1];
  const region = regionIn(text);
  return { ...(name && { name: name[0].toUpperCase() + name.slice(1).toLowerCase() }), ...(region && { region }) };
};

/** Reads "get an Uber from the office to the airport". Anything missing can be typed on the card. */
export function tripFrom(request: string): Trip {
  const { name: rider, region } = personIn(request);
  const text = (rider ? request.replace(riderPhrase, '') : request).replace(/\s+(just\s+)?for\s+(just\s+)?(me|myself)\b/i, '');
  const place = (word: string, other: string) => {
    const found = text.match(new RegExp(`\\b${word}\\s+(.+?)(?=\\s+${other}\\b|\\s+(?:please|now)\\b|[?.!,]*$)`, 'i'))?.[1] ?? '';
    return tidyPlace(found.replace(/^(go|get) to\s+/i, ''));
  };
  const pickup = place('from', 'to');
  return { pickup: /^(here|my (place|location)|current location)$/i.test(pickup) ? '' : pickup, dropoff: place('to', 'from'), ...(rider && { rider }), ...(region && { region }) };
}

export const tidyPlace = (text: string) => text.trim().slice(0, placeLength);
export const pickupLabel = (trip: Trip) => trip.pickup || (trip.rider ? 'Pickup needed' : "Payer's current location");
export const priceLabel = (ride: { low: number; high: number; currency?: string }) => `${ride.currency ?? '$'}${ride.low.toLocaleString('en-US')}–${ride.high.toLocaleString('en-US')}`;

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
