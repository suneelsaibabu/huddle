// Finds any kind of place, such as a dentist or a pharmacy. Real places come from Google through Huddle's server.
// Without a server the places are samples, next to a link that opens the real ones in Google Maps.

/** What to look for, and where. An empty `near` is around this phone. */
export type PlaceAsk = { what: string; near: string };
export type Review = { author: string; rating?: number; when: string; text: string };
export type Place = {
  id: string; name: string; address: string; phone?: string; rating?: number; ratings?: number; isOpen?: boolean; isSample?: boolean;
  /** Such as "Dentist". */ kind?: string; /** Google's short description. */ about?: string; website?: string; /** One line a day, such as "Monday: 9 AM – 5 PM". */ hours?: string[];
  reviews?: Review[]; /** An address for the place's photo. */ photo?: string;
};

const kinds = /\b(dentists?|doctors?|clinics?|hospitals?|urgent care|pharmac(?:y|ies)|chemists?|vets?|veterinarians?|opticians?|eye doctors?|therapists?|pediatricians?|plumbers?|electricians?|mechanics?|locksmiths?|lawyers?|attorneys?|accountants?|salons?|barbers?|spas?|gyms?|schools?|day ?cares?|librar(?:y|ies)|banks?|atms?|post offices?|gas stations?|petrol (?:pumps?|stations?)|car wash(?:es)?|laundr(?:y|omats?)|supermarkets?|grocer(?:y|ies)(?: stores?)?|restaurants?|caf[eé]s?|coffee shops?|baker(?:y|ies)|parks?|temples?|church(?:es)?|mosques?|police stations?|tailors?|florists?)\b/i;
const nearHere = /\bnear ?by\b|\b(?:near|around|close to) (?:me|us|here|my (?:place|home|house|location))\b|\b(?:nearest|closest)\b|దగ్గర|\bdaggara\b|पास|नज़दीक|\bcerca\b|\bvicino\b/i;
const finds = /\b(find|search|look(?:ing)?|show|need|where|get|any|recommend|suggest|want|book)\b/i;
const nearPlace = /\s+(?:near|in|around|at|close to)\s+(.+)$/i;
const fillers = /^(?:please|can|could|you|i|i'm|am|we|need|want|to|find|search|look|looking|for|show|me|us|a|an|the|some|any|good|best|get|help|where|is|are|there|recommend|suggest|book|nearest|closest|with|of|my)\b[\s,]*/i;

const tidy = (text: string, length: number) => text.replace(/\s+/g, ' ').trim().slice(0, length);

/** Reads "find a dentist near me and send it to Alex". Nothing if the text isn't about finding a place. */
export function placeAskIn(text: string): PlaceAsk | undefined {
  const request = text.trim().replace(/[?.!]+$/, '').replace(/\s*(?:,|\band\b|\bthen\b)\s*(?:then\s+)?(?:send|share|tell|forward|text)\b.*$/i, '');
  const kind = request.match(kinds)?.[0];
  const isNearHere = nearHere.test(request);
  if (!(kind && (isNearHere || finds.test(request))) && !(isNearHere && finds.test(request))) return undefined;
  const rest = request.replace(new RegExp(nearHere, 'gi'), ' ').replace(/\s+/g, ' ').trim();
  const near = rest.match(nearPlace)?.[1] ?? '';
  let what = near ? rest.replace(nearPlace, '') : rest;
  for (let before = ''; before !== what;) { before = what; what = what.replace(fillers, ''); }
  what = tidy(what, 60) || kind || '';
  return what ? { what, near: tidy(near, 80) } : undefined;
}

export const samplePlaces = ({ what, near }: PlaceAsk): Place[] => ['Sunrise', 'Lakeside', 'Main Street'].map((name, i) => ({
  id: `sample-${i}`, name: `${name} · ${what}`, address: near, rating: 4.8 - i / 5, ratings: 120 - i * 30, isSample: true,
  hours: ['Monday–Friday: 9 AM – 6 PM', 'Saturday: 10 AM – 2 PM', 'Sunday: Closed'],
}));

/** Google Maps' own link. It works on any phone, with no key. */
export const mapsLink = (query: string, placeID?: string) =>
  `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}${placeID ? `&query_place_id=${encodeURIComponent(placeID)}` : ''}`;
export const placeLink = (place: Place) => mapsLink(`${place.name}, ${place.address}`, place.id);
export const searchLink = ({ what, near }: PlaceAsk) => mapsLink(near ? `${what} near ${near}` : `${what} near me`);

/** Keeps only what a card shows, because a place can come from another person's phone. */
export function tidyPlaceCard(place: Place): Place | undefined {
  const text = (value: unknown, length: number) => (typeof value === 'string' ? tidy(value, length) : '');
  const number = (value: unknown, most: number) => (typeof value === 'number' && value >= 0 && value <= most ? value : undefined);
  const [id, name, address] = [text(place?.id, 300), text(place?.name, 120), text(place?.address, 200)];
  if (!id || !name) return undefined;
  const phone = text(place.phone, 30);
  const link = (value: unknown) => { const url = text(value, 500); return /^https:\/\//.test(url) && URL.canParse(url) ? url : undefined; };
  const website = link(place.website);
  const photo = link(place.photo);
  const kind = text(place.kind, 60);
  const hours = Array.isArray(place.hours) ? place.hours.map((line) => text(line, 80)).filter(Boolean).slice(0, 7) : [];
  return {
    id, name, address, ...(/^\+?[\d\s().-]{3,}$/.test(phone) && { phone }), rating: number(place.rating, 5), ratings: number(place.ratings, 1e8),
    ...(typeof place.isOpen === 'boolean' && { isOpen: place.isOpen }), ...(place.isSample && { isSample: true }),
    ...(kind && { kind }), ...(website && { website }), ...(photo && { photo }), ...(hours.length && { hours }),
  };
}
