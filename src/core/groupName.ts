// Tidies group names so they all look alike: "delhi to chicho" becomes "Delhi → Chicago".
import { spellingFix } from './assistant.ts';
import { fold } from './understand.ts';

/** Cities AI can spell. Anything after a slash is another way people write it. */
const cities = `Delhi/new delhi/del/दिल्ली/ఢిల్లీ/డిల్లీ, Mumbai/bom/मुंबई/ముంబై, Bombay, Hyderabad/hyd/हैदराबाद/హైదరాబాద్, Bengaluru/blr/बेंगलुरु/బెంగళూరు, Bangalore, Chennai/maa/चेन्नई/చెన్నై, Kolkata/ccu/कोलकाता/కోల్‌కతా,
Pune/पुणे/పూణే, Ahmedabad, Jaipur, Lucknow, Goa/गोवा/గోవా, Kochi, Cochin, Visakhapatnam/విశాఖపట్నం, Vizag/వైజాగ్, Vijayawada/విజయవాడ, Tirupati/తిరుపతి, Guntur, Warangal, Nagpur, Indore, Bhopal, Patna, Surat, Chandigarh, Amritsar, Varanasi, Agra, Coimbatore, Madurai, Mysore, Mangalore, Trivandrum, Srinagar, Guwahati, Bhubaneswar,
Chicago/ord/शिकागो/చికాగో/షికాగో, New York/nyc/jfk/newyork/न्यूयॉर्क/న్యూయార్క్, Los Angeles/la/lax, San Francisco/sf/sfo, San Jose, San Diego, San Antonio, Seattle, Boston, Dallas/dfw/डलास/డల్లాస్, Austin, Houston, Atlanta, Miami, Orlando, Tampa, Denver, Phoenix, Las Vegas/vegas, Portland, Detroit, Philadelphia/philly, Washington/washington dc/dc, Charlotte, Raleigh, Nashville, Minneapolis, Cleveland, Columbus, Cincinnati, Pittsburgh, Baltimore, Sacramento, Salt Lake City, Kansas City, New Orleans, Newark, New Jersey/nj,
Toronto, Vancouver, Montreal, Calgary, Ottawa, Mexico City, Cancun, Guadalajara, Monterrey, Bogota, Lima, Buenos Aires, Sao Paulo, Rio de Janeiro,
London/लंदन/లండన్, Manchester, Birmingham, Edinburgh, Dublin, Paris/पेरिस/పారిస్, Madrid, Barcelona, Seville/sevilla, Valencia, Lisbon/lisboa, Porto, Rome/roma, Milan/milano, Venice/venezia, Florence/firenze, Naples/napoli, Turin/torino, Berlin, Munich, Frankfurt, Hamburg, Amsterdam, Brussels, Zurich, Geneva, Vienna, Prague, Budapest, Warsaw, Athens, Istanbul, Copenhagen, Stockholm, Oslo, Helsinki,
Dubai/dxb/दुबई/దుబాయ్, Abu Dhabi, Doha, Riyadh, Jeddah, Muscat, Kuwait, Bahrain, Cairo, Nairobi, Lagos, Johannesburg, Cape Town, Karachi, Lahore, Islamabad, Dhaka, Kathmandu, Colombo,
Singapore/सिंगापुर/సింగపూర్, Kuala Lumpur, Bangkok, Phuket, Jakarta, Bali, Manila, Hanoi, Hong Kong, Shanghai, Beijing, Taipei, Seoul, Tokyo, Osaka, Sydney, Melbourne, Brisbane, Perth, Auckland`
  .split(/,\s*/).map((line) => { const [name, ...others] = line.trim().split('/'); return { name, ways: [name, ...others].map(fold) }; });

/** How many letters to add, drop, change or swap to turn one word into the other. */
function distance(a: string, b: string): number {
  const rows = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array<number>(b.length).fill(0)]);
  for (let j = 0; j <= b.length; j++) rows[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      rows[i][j] = Math.min(rows[i - 1][j] + 1, rows[i][j - 1] + 1, rows[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) rows[i][j] = Math.min(rows[i][j], rows[i - 2][j - 2] + 1);
    }
  }
  return rows[a.length][b.length];
}

/** The city a word or two means, allowing small typing mistakes. Nothing if two cities are equally close. */
function cityOf(text: string): string | undefined {
  const typed = fold(text);
  const exact = cities.find((city) => city.ways.includes(typed));
  if (exact) return exact.name;
  let best: string | undefined;
  let bestDistance = Infinity;
  for (const { name, ways: [way] } of cities) {
    const allowed = way.length >= 7 ? 2 : way.length >= 5 ? 1 : 0;
    if (way[0] !== typed[0] || Math.abs(way.length - typed.length) > allowed) continue;
    const found = distance(typed, way);
    if (found > allowed || found > bestDistance) continue;
    best = found === bestDistance ? undefined : name;
    bestDistance = found;
  }
  return best;
}

const small = new Set(['a', 'an', 'and', 'at', 'for', 'in', 'of', 'on', 'or', 'the', 'to', 'with', 'de', 'del', 'la', 'el', 'y', 'di', 'e', 'il']);
/** Capitals on the main words. Words that already have capitals, such as "NYC" or "iPhone", stay. */
const titled = (text: string) => text.split(' ').map((word, i) =>
  (word !== word.toLowerCase() || (i > 0 && small.has(word)) ? word : word.charAt(0).toUpperCase() + word.slice(1))).join(' ');

const cityWords = new RegExp(`(?<!\\p{L})(?:${cities.map((city) => city.name).join('|')})(?!\\p{L})`, 'giu');
/** A capital on the first word and on cities, the way other topic groups are written. */
const sentence = (text: string) => (text.charAt(0).toUpperCase() + text.slice(1))
  .replace(cityWords, (found) => cities.find((city) => fold(city.name) === fold(found))?.name ?? found);

const filler = /^(?:the|our|my|a|trip|trips|travel|travels|travelling|traveling|group|flight|flights|journey|viaje|grupo|viaggio|gruppo|booking|bookings|tickets?|community|people|travell?ers)$/i;
const withoutFiller = (words: string[]) => words.filter((word) => !filler.test(word));
/** "Welcome to Chicago" is a name, not a trip. */
const notPlaces = /^(?:welcome|road|way|back|going|go|moving|move|guide|ready|love|hello|hi|bye|goodbye|new|how|need|want|time|next|help|happy|from|friends|team|family|school|college|work|office|home)$/i;
const between = /\s*(?:→|⟶|➔|➡️?|-+>|=+>|>)\s*|\s+(?:to|se|nunchi|nundi|से|నుంచి|నుండి|a|2)\s+|\s+[-–—]\s+/iu;
/** "a" and "2" have other meanings, so they need a known city on both sides. */
const unsureBetween = /\s(?:a|2)\s/i;
const arrow = /→|⟶|➔|➡|->|=>|>/;

type Place = { name: string; isKnown: boolean; extra: string[] };

/** Finds the city in one part of a route. Other words are kept for after the route. */
function placeIn(part: string, isFirst: boolean, fixesSpelling: boolean): Place | undefined {
  const words = withoutFiller(part.split(' ').filter(Boolean));
  for (let count = Math.min(3, words.length); count > 0; count--) {
    // The city is beside the arrow: last in the first part, first in the others.
    const near = isFirst ? words.slice(-count) : words.slice(0, count);
    const name = cityOf(near.join(' '));
    if (name) return { name: fixesSpelling || /[^\x00-\x7f]/.test(near.join('')) ? name : titled(near.join(' ')), isKnown: true, extra: isFirst ? words.slice(0, -count) : words.slice(count) };
  }
  if (!words.length || words.length > 2 || words.some((word) => notPlaces.test(word))) return undefined;
  return { name: titled(words.join(' ')), isKnown: false, extra: [] };
}

function routeIn(text: string, fixesSpelling: boolean): string | undefined {
  const parts = text.replace(/^(?:from|de|da)\s+/i, '').split(between).map((part) => part.trim());
  if (parts.length < 2 || parts.some((part) => !part)) return undefined;
  const places = parts.map((part, i) => placeIn(part, i === 0, fixesSpelling));
  if (places.some((place) => !place)) return undefined;
  const found = places as Place[];
  if (!arrow.test(text) && !(unsureBetween.test(text) ? found.every((place) => place.isKnown) : found.some((place) => place.isKnown))) return undefined;
  const extra = titled(found.flatMap((place) => place.extra).join(' '));
  return found.map((place) => place.name).join(' → ') + (extra && ` · ${extra}`);
}

/** The city someone means, however they spell it. */
export const cityNamed = (text: string) => cityOf(text.trim());

export const maxGroupName = 60;

/** The name AI gives a group. Trips always look like "Delhi → Chicago", and other names start with a capital. Spelling is fixed too, unless the person kept theirs. */
export function tidyGroupName(text: string, fixesSpelling = true): string {
  let name = text.replace(/[\s·]+/g, ' ').trim();
  if (name.includes(' ') && name === name.toUpperCase() && /\p{L}{5}/u.test(name)) name = name.toLowerCase();
  const route = routeIn(name, fixesSpelling);
  if (route) return route.slice(0, maxGroupName);
  // The checker skips a word still being typed, and a space marks the last one as finished.
  for (let i = 0; fixesSpelling && i < 5; i++) {
    const fix = spellingFix(`${name} `);
    if (!fix) break;
    name = fix.corrected.trim();
  }
  return sentence(name.replace(/([!?.])\1+/g, '$1')).slice(0, maxGroupName);
}

/** Whether two names mean the same group, however they're typed. */
export const isSameGroupName = (a: string, b: string) => fold(tidyGroupName(a)) === fold(tidyGroupName(b));

const requests = [
  /^(?:please )?(?:create|make|start|open|add)(?: me)?(?: an?| the)?(?: new)? group(?: chat)?(?: (?:called|named|for|with the name))?\b[\s:,]*(.*)$/i,
  /^new group(?: (?:called|named|for))?\b[\s:,]*(.*)$/i,
  /^(?:crear?|haz|hacer)(?: un)?(?: nuevo)? grupo(?: (?:llamado|para))?\b[\s:,]*(.*)$/i,
  /^(?:creare?|fai)(?: un)?(?: nuovo)? gruppo(?: (?:chiamato|per))?\b[\s:,]*(.*)$/i,
  /^(.*?)\s*(?:नाम (?:का|से) )?(?:एक )?(?:नया )?(?:ग्रुप|समूह) बना/,
  /^(.*?)\s*(?:naam ka )?(?:ek )?(?:naya )?group bana/i,
  /^(.*?)\s*(?:పేరుతో )?(?:ఒక )?(?:కొత్త )?(?:గ్రూప్|గ్రూపు) (?:క్రియేట్|తయారు|చే|పెట్ట|ప్రారంభ)/,
  /^(.*?)\s*(?:peru ?tho )?(?:oka )?(?:kotha )?group (?:create|che|pett)/i,
];

/** The trip in a request such as "find the delhi to chicago group", as groups name it. */
export function groupSearchIn(text: string): string | undefined {
  const name = tidyGroupName(text.replace(/^\s*@ai\b/i, '').replace(/\b(?:please|find|show|open|join|search|for|me|the|groups?|community)\b/gi, ' '));
  return name.includes(' → ') ? name : undefined;
}

/** The name in a request such as "create a group delhi to chicago", empty if it gives none. Undefined if it isn't one. */
export function groupRequestIn(text: string): string | undefined {
  const asked = text.replace(/^\s*@ai\b[\s,:]*/i, '').replace(/\s+/g, ' ').trim();
  for (const request of requests) {
    const found = asked.match(request);
    if (found) return found[1].replace(/^["“]|["”.]+$/g, '').trim();
  }
  return undefined;
}
