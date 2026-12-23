// Finds concerts, games and shows. Real ones come from Ticketmaster through Huddle's server, and tickets are bought on its site.
// Without a server the events are samples, next to a link to Ticketmaster's own search.
import { movies } from './catalog.ts';

/** `from` and `to` are days such as 2026-12-25. An empty `near` is around this phone. */
export type EventAsk = { what: string; near: string; from?: string; to?: string };
/** `day` and `time` are the venue's own. `url` is the page that sells the tickets. */
export type LiveEvent = { id: string; name: string; day: string; time?: string; venue: string; city: string; price?: string; isMoved?: boolean; url?: string; isSample?: boolean };

const sports = 'basketball|football|baseball|hockey|soccer|cricket|tennis|rugby|nba|nfl|mlb|nhl|mls|wnba|sports?';
const kinds = new RegExp(`\\b(concerts?|gigs?|live music|(?:music |food )?festivals?|comedy shows?|stand-?up(?: comedy)?|musicals?|broadway(?: shows?)?|operas?|ballets?|(?:${sports}) (?:games?|match(?:es)?|events?)|(?:live )?events?)\\b`, 'i');
const movieOnly = /\b(movies?|films?|cinemas?|showtimes?|theat(?:er|re)s?|sinima)\b/i;
const travel = /\b(flights?|planes?|airlines?|trains?|bus(?:es)?|parking|speeding|lottery|airport|cancel|refund|booked|bought)\b/i;
const asks = /\b(find|search|look(?:ing)?|show|need|where|get|any|recommend|suggest|want|book|buy|what|what's|which|tickets?|near|nearby|tonight|today|tomorrow|this|next|in)\b/i;
const nearHere = /\bnear ?by\b|\b(?:near|around|close to) (?:me|us|here)\b|\b(?:nearest|closest)\b/gi;
const nearPlace = /\s+(?:near|in|around|at)\s+(.+)$/i;
const fillers = /^(?:please|can|could|you|i'm|i'll|i'd|i|am|we|like|need|want|to|find|search|look|looking|for|show|me|us|a|an|the|some|any|good|best|get|help|where|what|what's|which|is|are|there|recommend|suggest|book|buy|tickets?|seats?|with|of|my|on|go|see|happening|playing|\d+|two|three|four)\b[\s,]*/i;
const enders = /[\s,]*\b(?:tickets?|seats?|please|for|on|happening|playing|going on|are there|is there|are|is)$/i;
const weekdays = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const whenWords = new RegExp(`\\b(?:(?:on|for)\\s+)?(tonight|today|tomorrow(?: night)?|(?:this |the |next )?weekend|this week|next week|this month|next month|(?:this |next )?(?:${weekdays.join('|')})(?: night)?)\\b`, 'i');

const tidy = (text: string, length: number) => text.replace(/\s+/g, ' ').trim().slice(0, length);
export const dayOf = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

export const isRealDay = (day: string) => {
  const [year, month, date] = (/^\d{4}-\d\d-\d\d$/.test(day) ? day : '').split('-').map(Number);
  return !!year && dayOf(new Date(year, month - 1, date)) === day;
};

/** The days that words such as "this weekend" mean. */
function daysIn(words: string, now: Date): { from: string; to: string } {
  const day = (days: number) => dayOf(new Date(now.getFullYear(), now.getMonth(), now.getDate() + days));
  const [today, isNext] = [now.getDay(), /^next/.test(words)];
  if (/weekend/.test(words)) {
    // On a Sunday, "this weekend" is what's left of it.
    if (today === 0) return isNext ? { from: day(5), to: day(7) } : { from: day(0), to: day(0) };
    const friday = 5 - today + (isNext ? 7 : 0);
    return { from: day(Math.max(0, friday)), to: day(friday + 2) };
  }
  if (/week/.test(words)) { const sunday = (7 - today) % 7; return isNext ? { from: day(sunday + 1), to: day(sunday + 7) } : { from: day(0), to: day(sunday) }; }
  if (/month/.test(words)) {
    const last = (months: number) => dayOf(new Date(now.getFullYear(), now.getMonth() + months, 0));
    return isNext ? { from: dayOf(new Date(now.getFullYear(), now.getMonth() + 1, 1)), to: last(2) } : { from: day(0), to: last(1) };
  }
  const weekday = weekdays.findIndex((name) => words.includes(name));
  const days = weekday >= 0 ? (weekday - today + 7) % 7 : /tomorrow/.test(words) ? 1 : 0;
  return { from: day(days), to: day(days) };
}

/** Reads "find concerts in Dallas this weekend and send to Alex". "Coldplay tickets" is an event too. Nothing if the text isn't about one. */
export function eventAskIn(text: string, now = new Date()): EventAsk | undefined {
  const request = text.trim().replace(/[?.!]+$/, '').replace(/\s*(?:,|\band\b|\bthen\b)\s*(?:then\s+)?(?:send|share|tell|forward|text)\b.*$/i, '');
  const lower = request.toLowerCase();
  if (movieOnly.test(request) || travel.test(request) || movies.some((movie) => lower.includes(movie.title.toLowerCase()))) return undefined;
  const kind = request.match(kinds)?.[0];
  const isTickets = /\btickets?\b/i.test(request);
  if (!(kind && (asks.test(request) || request.toLowerCase() === kind.toLowerCase())) && !isTickets) return undefined;
  const when = request.match(whenWords)?.[1].toLowerCase();
  const rest = request.replace(whenWords, ' ').replace(nearHere, ' ').replace(/\s+/g, ' ').trim();
  const near = (rest.match(nearPlace)?.[1] ?? '').replace(enders, '');
  let what = rest.match(nearPlace) ? rest.replace(nearPlace, '') : rest;
  for (let before = ''; before !== what;) { before = what; what = what.replace(fillers, '').replace(enders, ''); }
  // Plain "find tickets" could be anything, so it stays with movies.
  what = tidy(what, 60) || kind || '';
  return what.length > 1 ? { what, near: tidy(near, 80), ...(when && daysIn(when, now)) } : undefined;
}

/** When to search between. It never starts in the past. */
export function timesOf({ from, to }: EventAsk, now = Date.now()): { after: number; before?: number } {
  const midnight = (day: string, days = 0) => { const [year, month, date] = day.split('-').map(Number); return new Date(year, month - 1, date + days).getTime(); };
  const before = to && isRealDay(to) ? midnight(to, 1) : undefined;
  return { after: Math.max(now, from && isRealDay(from) ? midnight(from) : now), ...(before && before > now && { before }) };
}

export function sampleEvents({ what, near, from }: EventAsk, now = new Date()): LiveEvent[] {
  const start = from && isRealDay(from) ? from : dayOf(now);
  return ['Riverside Hall', 'Lakeside Arena', 'The Old Station'].map((venue, i) => ({ id: `sample-${i}`, name: `Sample ${what} ${i + 1}`, day: start, time: `${19 + i}:00`, venue, city: near, isSample: true }));
}

export const eventsLink = ({ what, near }: EventAsk) => `https://www.ticketmaster.com/search?q=${encodeURIComponent([what, near].filter(Boolean).join(' '))}`;

/** "19:30" as "7:30 PM". */
export const clockLabel = (time: string) => { const [hour, minute] = time.split(':'); return `${Number(hour) % 12 || 12}:${minute} ${Number(hour) < 12 ? 'AM' : 'PM'}`; };

/** Ticketmaster and the sites it owns, with its tracking links. */
const sellers = /^(?:[a-z0-9-]+\.)*(?:ticketmaster\.(?:com|ca|ie|de|es|fr|it|nl|be|at|ch|dk|no|se|fi|pl|cz|gr|ae|pt|co\.uk|co\.nz|co\.za|com\.mx|com\.au|com\.br|com\.tr|evyb\.net)|livenation\.com|ticketweb\.(?:com|ca|uk)|universe\.com|frontgatetickets\.com)$/;
export const isTicketLink = (url: unknown): url is string => {
  try { const { protocol, hostname, username } = new URL(url as string); return protocol === 'https:' && !username && sellers.test(hostname); } catch { return false; }
};

/** Keeps only what a card shows. An event can come from another person's phone, so "Buy tickets" only ever opens a known ticket site. */
export function tidyEvent(event: LiveEvent): LiveEvent | undefined {
  const text = (value: unknown, length: number) => (typeof value === 'string' ? tidy(value, length) : '');
  const [id, name, day, time, price] = [text(event?.id, 100), text(event?.name, 160), text(event?.day, 10), text(event?.time, 5), text(event?.price, 30)];
  if (!id || !name || !isRealDay(day)) return undefined;
  return {
    id, name, day, ...(/^([01]\d|2[0-3]):[0-5]\d$/.test(time) && { time }), venue: text(event.venue, 100), city: text(event.city, 100),
    ...(price && { price }), ...(event.isMoved === true && { isMoved: true }), ...(event.isSample ? { isSample: true } : isTicketLink(event.url) && event.url.length <= 1000 && { url: event.url }),
  };
}
