// Turns what someone asked for into a Ticketmaster search, and its answer into Huddle's event cards.
import { tidyEvent } from '../src/core/events.ts';

const states = Object.fromEntries('Alabama:AL,Alaska:AK,Arizona:AZ,Arkansas:AR,California:CA,Colorado:CO,Connecticut:CT,Delaware:DE,Florida:FL,Georgia:GA,Hawaii:HI,Idaho:ID,Illinois:IL,Indiana:IN,Iowa:IA,Kansas:KS,Kentucky:KY,Louisiana:LA,Maine:ME,Maryland:MD,Massachusetts:MA,Michigan:MI,Minnesota:MN,Mississippi:MS,Missouri:MO,Montana:MT,Nebraska:NE,Nevada:NV,New Hampshire:NH,New Jersey:NJ,New Mexico:NM,New York:NY,North Carolina:NC,North Dakota:ND,Ohio:OH,Oklahoma:OK,Oregon:OR,Pennsylvania:PA,Rhode Island:RI,South Carolina:SC,South Dakota:SD,Tennessee:TN,Texas:TX,Utah:UT,Vermont:VT,Virginia:VA,Washington:WA,West Virginia:WV,Wisconsin:WI,Wyoming:WY'
  .split(',').map((pair) => pair.toLowerCase().split(':')).map(([name, code]) => [name, code.toUpperCase()]));

/** "Irving, Texas" or "Austin TX" as a city and state. New York on its own is the city. */
export function cityIn(near) {
  const [first, second] = near.split(',').map((part) => part.trim());
  const code = (name = '') => states[name.toLowerCase()] ?? (Object.values(states).includes(name.toUpperCase()) ? name.toUpperCase() : undefined);
  if (second !== undefined) return { city: first, ...(code(second) && { stateCode: code(second) }) };
  const words = first.split(' ');
  for (const length of [2, 1]) {
    const state = words.length > length && code(words.slice(-length).join(' '));
    if (state) return { city: words.slice(0, -length).join(' '), stateCode: state };
  }
  return !/^(new york|washington)$/i.test(first) && states[first.toLowerCase()] ? { stateCode: states[first.toLowerCase()] } : { city: first };
}

const groups = [[/\b(concerts?|gigs?|live music)\b/i, 'music'], [/\b(comedy(?: shows?)?|stand-?up)\b/gi, 'comedy'], [/\b(musicals?|broadway(?: shows?)?)\b/gi, 'theatre'], [/\boperas?\b/i, 'opera'], [/\bballets?\b/i, 'dance'],
  [/\b(basketball|football|baseball|hockey|soccer|cricket|tennis|rugby)(?: (?:games?|match(?:es)?|events?))?\b/i, (sport) => sport], [/\bsports?(?: (?:games?|match(?:es)?|events?))?\b/i, 'sports']];
const genres = /^(rock|pop|jazz|country|classical|blues|metal|reggae|folk|latin|r&b|hip-?hop)$/i;

/** A kind of event becomes a category. Anything else, such as an artist, is searched by name. */
export function searchFor(what) {
  let [rest, category] = [what, undefined];
  for (const [words, name] of groups) {
    const found = rest.match(words);
    if (!found) continue;
    category = typeof name === 'string' ? name : name(rest.match(new RegExp(words.source, 'i'))[1].toLowerCase());
    rest = rest.replace(words, ' ');
    break;
  }
  rest = rest.replace(/\b(?:live )?events?\b/i, ' ').replace(/\b(games?|match(?:es)?|tickets?|shows?)\b/gi, ' ').replace(/\s+/g, ' ').trim();
  if (genres.test(rest)) return { classificationName: rest.toLowerCase().replace(/^hip-?hop$/, 'hip-hop/rap') };
  return { ...(category && { classificationName: category }), ...(rest && { keyword: rest }) };
}

/** A short code for an area about 5 km wide, which is how Ticketmaster takes a position. */
export function geohash(latitude, longitude, length = 5) {
  const ranges = [[-180, 180], [-90, 90]];
  let hash = '';
  for (let bits = 0, value = 0; hash.length < length; bits++) {
    const [range, at] = bits % 2 ? [ranges[1], latitude] : [ranges[0], longitude];
    const middle = (range[0] + range[1]) / 2;
    const isAbove = at >= middle;
    range[isAbove ? 0 : 1] = middle;
    value = value * 2 + Number(isAbove);
    if (bits % 5 === 4) { hash += '0123456789bcdefghjkmnpqrstuvwxyz'[value]; value = 0; }
  }
  return hash;
}

/** The events worth showing. Cancelled ones, and those with no day yet, are left out. */
export function eventsFrom(found) {
  return (found._embedded?.events ?? []).flatMap((event) => {
    const { start, status } = event.dates ?? {};
    if (/^cancel/i.test(status?.code ?? '')) return [];
    const venue = event._embedded?.venues?.[0];
    const price = event.priceRanges?.find(({ min }) => min > 0);
    const card = tidyEvent({
      id: event.id, name: event.name, day: start?.localDate, ...(!start?.timeTBA && !start?.noSpecificTime && { time: start?.localTime?.slice(0, 5) }),
      venue: venue?.name, city: [venue?.city?.name, venue?.state?.stateCode ?? venue?.country?.name].filter(Boolean).join(', '),
      ...(price && { price: `${price.min} ${price.currency}` }), isMoved: /^(postponed|rescheduled)$/i.test(status?.code ?? ''), url: event.url,
    });
    return card ? [card] : [];
  });
}
