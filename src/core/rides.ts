// Uber rides. Huddle can't book or price them, which needs Uber's approval, so it gives Uber's own link.
import { regionIn, type Region } from './countries.ts';

/** An empty pickup means wherever the payer's phone is. */
export type Trip = {
  pickup: string; dropoff: string;
  /** Who rides, when it isn't the person booking, such as "Dad". Then the pickup must be filled in. */
  rider?: string;
  /** Where the trip is, when its rides and currency differ from the usual ones. */
  region?: Region;
};

/** From Uber's developer dashboard. Uber expects it before a public release. */
const uberClientID = '';

export const placeLength = 100;

/** Uber can set the trip: someone else's phone isn't where this one is, so their pickup is needed. */
export const isTripReady = ({ pickup, dropoff, rider }: Trip) => !!dropoff && (!rider || !!pickup);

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
