import type { LiveMovies } from './liveMovies.ts';
import type { ChatCommand } from './chatCommands.ts';
import { translate, type Language } from './language.ts';
import { requestIn } from './understand.ts';
import { eventAskIn, type EventAsk, type LiveEvent } from './events.ts';
import { placeAskIn, type Place, type PlaceAsk } from './places.ts';
import { isRideAsk, tripFrom, type Trip } from './rides.ts';
import type { ListingReply } from './listing.ts';
import type { Values } from './language.ts';

export type ChatLine = { isMe: boolean; /** An earlier answer from AI, not a friend's message. */ isAI?: boolean; text: string };
/** Wants showtimes; the phone's own rules say so before any are found. It never reaches the screen: it turns into real ones or words. */
export type MoviesWanted = { kind: 'movies' };
/** "Movies tonight", "showtimes near me". */
export const isMovieAsk = (text: string) => /\b(movies?|films?|cinemas?|showtimes?|show ?times|theat(?:er|re)s?|imax)\b/i.test(text);
/** "Order dinner", "pizza near me". */
const isFoodAsk = (text: string) => /\b(order|deliver(?:y|ed)?|uber ?eats|doordash|hungry|takeout|take-out)\b.*\b(food|dinner|lunch|breakfast|pizza|burgers?|sushi|thai|tacos?|biryani|meal)\b|\b(pizza|burgers?|sushi|tacos?|biryani)\b/i.test(text);
const foodAsk = (question: string): Answer => ({ kind: 'places', ask: placeAskIn(question) ?? { what: 'restaurants', near: '' } });

export type Answer = { kind: 'ride'; trip: Trip } | { kind: 'places'; ask: PlaceAsk; /** Filled in once found. */ places?: Place[]; /** The month's place searches are used up. */ isOver?: boolean } | { kind: 'events'; ask: EventAsk; /** Filled in once found. */ events?: LiveEvent[] } | { kind: 'command'; command: ChatCommand } | { kind: 'text'; text: string }
  /** Answered from businesses' own listed data on the phone, with no AI. */
  | { kind: 'listings'; reply: ListingReply }
  /** Real movies and showtimes near the person, found on the web. */
  | { kind: 'liveMovies'; found: LiveMovies }
  /** A change or cancel to one of the person's bookings, waiting for their tap, or why it can't be done. Worked out on the phone. */
  | { kind: 'booking'; proposalID?: string; text?: string; values?: Values; showsList?: boolean };

/** An assistant can only suggest and search. It has no way to send, share, book or pay. */
export interface Assistant {
  ask(question: string, history: ChatLine[], language: Language): Promise<Answer>;
  replies(history: ChatLine[]): Promise<string[]>;
}
/** What AI understood, before anything is looked up. `withFinders` turns it into an answer. */
export interface Understander {
  ask(question: string, history: ChatLine[], language: Language): Promise<Answer | MoviesWanted>;
  replies(history: ChatLine[]): Promise<string[]>;
}

/**
 * Whether a question asks about something, such as its reviews, story, price or news, rather than asking to do it.
 * The phone's word rules only do things: "how is the movie Kalki" is for AI, "movies tonight" is not.
 */
export const asksAbout = (question: string) =>
  /\b(reviews?|rating|ratings|rated|critics?|verdict|how (is|was|are|were|good|bad)|worth|story|plot|cast|actors?|actress|director|hero|heroine|box office|collections?|budget|songs?|music|trailer|ott|netflix|prime|streaming|recipes?|calories|nutrition|ingredients|menu|prices?|cost|costs|fare|stock|shares?|news|score|scores|result|results|won|win|who|why|what is|what's the|when (is|does|did|will)|history|explain|compare|vs|versus|difference|opinion|good or bad|should i)\b/i.test(question);

/** Showtimes are always real, so the phone alone can't give any. */
const noShowtimes: Answer = { kind: 'text', text: 'Showtimes come from the web through Huddle’s server, which isn’t connected right now. Try again in a moment.' };

/** What the phone understands by its own simple rules. It answers with text only when it doesn't. */
export function localAnswer(question: string, language: Language): Answer {
  const request = language === 'en' ? undefined : requestIn(question, language);
  if (request) return request.kind === 'movies' ? noShowtimes : request.kind === 'events' ? { kind: 'events', ask: { what: 'concerts', near: '' } } : request.kind === 'food' ? foodAsk(question) : request;
  if (isFoodAsk(question)) return foodAsk(question);
  if (isRideAsk(question)) return { kind: 'ride', trip: tripFrom(question) };
  const event = eventAskIn(question);
  if (event) return { kind: 'events', ask: event };
  if (isMovieAsk(question)) return noShowtimes;
  const ask = placeAskIn(question);
  if (ask) return { kind: 'places', ask };
  return { kind: 'text', text: translate(language, 'I can help with showtimes, concerts and events, places nearby, an Uber link, and finding or muting chats. Try “find a dentist near me”, “movies tonight” or “get an Uber to the airport”.') };
}

/** Works on the phone, so the app is useful without any account. */
export const huddleAssistant: Assistant = {
  async ask(question, _history, language) { return localAnswer(question, language); },
  async replies(history) {
    const last = history[history.length - 1];
    if (!last || last.isMe) return [];
    if (last.text.includes('See you there')) return ['See you there!', 'Dinner after?'];
    // Suggested replies never make up a showtime or a place.
    if (isMovieAsk(last.text)) return ["I'm in! Which show?", "I'll check the showtimes"];
    if (last.text.endsWith('?')) return ['Yes, works for me', 'Let me check'];
    return ['Sounds good', 'Tell me more'];
  },
};

export type Finders = {
  /** Nothing if the month's searches are used up. */ places(ask: PlaceAsk, language: Language): Promise<Place[] | undefined>; events(ask: EventAsk): Promise<LiveEvent[]>;
  /** An answer from what businesses listed, if the question is about them. */ listings?(question: string, language: Language): Promise<ListingReply | undefined>;
  /** Real movies and showtimes near the person. Nothing when there's no server to ask. */ movies?(question: string): Promise<LiveMovies | undefined>;
  /** Huddle's server is there, so AI decides what's wanted before businesses' own data answers. */ isLive?: boolean;
  /** Starts what a search nearby needs, such as finding the city, while AI is still reading the question. */ warm?(): void;
  /** Says what's being done while the person waits, such as "Finding showtimes near you…"; nothing when done. */ step?(label?: string): void;
};

/** Looks places and events up once an assistant has understood that the person wants some. */
export const withFinders = (assistant: Understander, find: Finders): Assistant => ({
  async ask(question, history, language) {
    // With Huddle's server, AI says what's wanted first; businesses' own data then answers a search for places.
    // On the phone alone, the businesses' data answers first, so "who has a deal on burgers near me" needs no AI.
    if (!find.isLive) {
      const reply = await find.listings?.(question, language);
      if (reply) return { kind: 'listings', reply };
    }
    find.warm?.();
    const first = await assistant.ask(question, history, language);
    try {
      return await shaped(first);
    } finally {
      find.step?.();
    }
  async function shaped(first: Answer | MoviesWanted): Promise<Answer> {
    if (find.isLive && first.kind === 'places') {
      const reply = await find.listings?.(question, language);
      if (reply) return { kind: 'listings', reply };
    }
    const answer = first;
    if (answer.kind === 'places' && !answer.places) {
      find.step?.(`Finding ${answer.ask.what} near ${answer.ask.near || 'you'}…`);
      const places = await find.places(answer.ask, language);
      return { ...answer, places: places ?? [], ...(!places && { isOver: true }) };
    }
    if (answer.kind === 'events' && !answer.events) {
      find.step?.(`Finding ${answer.ask.what} near ${answer.ask.near || 'you'}…`);
      return { ...answer, events: await find.events(answer.ask) };
    }
    // Real showtimes, when Huddle's server can find them. There are no sample ones.
    if (answer.kind === 'movies') {
      find.step?.('Finding showtimes near you…');
      const found = await find.movies?.(question);
      if (!found) return noShowtimes;
      return found.movies.length ? { kind: 'liveMovies', found } : { kind: 'text', text: `I couldn’t find showtimes near ${found.where || 'you'} for ${found.day}. Try naming the city or the movie.` };
    }
    return answer;
  }
  },
  replies: (history) => assistant.replies(history),
});

const slips: Record<string, string> = {
  shwo: 'show', teh: 'the', hte: 'the', adn: 'and', nad: 'and', tiem: 'time', tikets: 'tickets', tickts: 'tickets',
  moive: 'movie', movei: 'movie', mvoie: 'movie', wiht: 'with', waht: 'what', taht: 'that', thsi: 'this', yuo: 'you',
  jsut: 'just', liek: 'like', konw: 'know', dinne: 'dinner', tomorow: 'tomorrow', tommorow: 'tomorrow',
  tommorrow: 'tomorrow', tonite: 'tonight', saterday: 'saturday', satuday: 'saturday', theather: 'theater', recieve: 'receive',
  freind: 'friend', freinds: 'friends', grup: 'group', studnets: 'students', nieghbors: 'neighbors', definately: 'definitely', probaly: 'probably', wierd: 'weird', becuase: 'because', seet: 'seat', seets: 'seats',
};

export type SpellingFix = { wrong: string; right: string; corrected: string };

/** Checks a short list of common slips on the phone, so names and other languages are left alone. */
export function spellingFix(text: string): SpellingFix | undefined {
  // Words must be followed by something, so a word still being typed isn't flagged.
  for (const match of text.matchAll(/[A-Za-z]+(?=[^A-Za-z])/g)) {
    const right = Object.hasOwn(slips, match[0]) ? slips[match[0]] : undefined;
    if (right) {
      const start = match.index;
      return { wrong: match[0], right, corrected: text.slice(0, start) + right + text.slice(start + match[0].length) };
    }
  }
  return undefined;
}
