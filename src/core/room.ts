// A chat is an ordered list of events. Every phone replays the same list through `applyEvent`,
// so both friends always see the same Together Tab.
// AI suggestions are never events until the person taps Share.
import { tidyPoll, vote, type Poll } from './polls.ts';
import { markBought, pickTime, setTickets, tidyPlan, type LivePlan } from './livePlans.ts';
import { deliveryAt, dishLimit, driverNoteLength, findRestaurant, isPickedUp, sampleDriver, type DeliverTo } from './food.ts';
import { tidyEvent, type LiveEvent } from './events.ts';
import { tidyPlaceCard, type Place } from './places.ts';
import { findCountry, localCents, moneyIn, regionIn, type Region } from './countries.ts';
import { dayLabel, feePerTicketCents, findMovie, findShow, isSeat, isTaken, mostTickets, suggestedSeats, ticketCount } from './catalog.ts';
import { isTripReady, pickupLabel, priceLabel, ridesFor, tidyPlace, type Trip } from './rides.ts';
import { applyChanges, docLimits, tidyContent, type DocChange, type DocContent, type SharedDoc } from './docs.ts';
import { cancelTerms, changeExtra, changeTerms, extrasCents, menus, rulesFor, tidyExtras, type ExtraLine, type MyBooking } from './bookings.ts';
import { posterFor, sampleLogos } from './pictures.ts';

/** Exactly what a person said yes to. Any difference means asking again. */
export type Quote = { movieID: string; showID: string; day: string; seats: string[]; ticketCents: number; feeCents: number; /** Popcorn and drinks, picked before the yes. */ snacks?: ExtraLine[]; snackCents?: number };

/** The ride and estimate the payer said yes to. */
export type RideQuote = Trip & { productID: string; name: string; low: number; high: number; currency?: string };

/** A trip as it's kept on a card. Place names can say which country it's in. */
const tidyTrip = ({ pickup, dropoff, rider, region }: Trip): Trip => ({
  pickup: tidyPlace(pickup), dropoff: tidyPlace(dropoff), rider: tidyPlace(rider ?? '') || undefined,
  region: findCountry(region)?.id ?? regionIn(`${pickup} ${dropoff}`),
});
const tidyTo = (to?: DeliverTo): DeliverTo | undefined => {
  if (!to) return undefined;
  const [name, address] = [tidyPlace(to.name).slice(0, 40), tidyPlace(to.address)];
  const region = findCountry(to.region)?.id ?? regionIn(address);
  return name || address || region ? { name, address, region } : undefined;
};

/** The dishes and food total the payer said yes to. */
export type FoodOrder = { restaurantID: string; lines: { dishID: string; count: number; cents: number }[]; totalCents: number; /** Whose money it is in. Dollars if missing. */ region?: Region };

/** How far along a shared ride is. `progress` runs from 0 to 1. */
export type Progress = { progress: number; milesLeft: number; minutesLeft: number };
export type Tracking = Progress & { by: string; state: 'live' | 'arrived' | 'stopped'; updatedAt: number };

export type RoomEvent =
  | { type: 'joined'; name: string }
  | { type: 'message'; text: string; /** Answers this message. */ replyTo?: string; /** Sent on from another chat. */ forwarded?: boolean }
  /** Read receipt: the person has seen every message sent up to this time. */
  | { type: 'read'; upTo: number }
  /** A voice note to the friend. Test version: the recording travels in the event itself, as base64 m4a. */
  | { type: 'voiceNote'; audio: string; seconds: number; bars: number[] }
  /** A photo to the friend, as base64 jpeg in the event, for the test server. */
  | { type: 'photo'; image: string; width: number; height: number }
  /** The sender's location, once, or live for some minutes. */
  | { type: 'location'; latitude: number; longitude: number; label?: string; liveMinutes?: number }
  /** A live location moved, or its sender stopped sharing it. Only the sender's own message changes. */
  | { type: 'locationUpdate'; id: string; latitude: number; longitude: number }
  | { type: 'stopLocation'; id: string }
  | { type: 'openPoll'; poll: { id: string; question: string; options: string[]; closesAt: number } }
  | { type: 'vote'; pollID: string; option: number }
  | { type: 'openPlan'; plan: { id: string; kind?: string; title: string; day: string; theaters: unknown[] } }
  | { type: 'pickPlanTime'; planID: string; theater: number; time: string }
  | { type: 'setPlanTickets'; planID: string; count: number }
  | { type: 'markPlanBought'; planID: string; code?: string; totalCents?: number }
  /** The sender changes the words of their own message. Everyone sees it marked Edited. */
  | { type: 'editMessage'; messageID: string; text: string }
  | { type: 'sharedAnswer'; text: string; /** Asked with @AI in the chat: the answer is a card everyone in it sees, with the question. */ question?: string }
  | { type: 'openCard'; cardID: string; movieID: string; day: string }
  | { type: 'chooseMovie'; cardID: string; movieID: string }
  | { type: 'pickShow'; cardID: string; showID: string }
  | { type: 'toggleSeat'; cardID: string; seat: string }
  | { type: 'changeSnack'; cardID: string; snackID: string; by: 1 | -1 }
  | { type: 'setTickets'; cardID: string; count: number }
  /** Whoever paid changes seats or snacks after booking, or cancels, under the cinema's rules. */
  | { type: 'changeTickets'; cardID: string; seats?: string[]; snacks?: ExtraLine[] }
  | { type: 'cancelTickets'; cardID: string }
  | { type: 'offerToPay'; cardID: string }
  | { type: 'approveChoice'; cardID: string; quote: Quote }
  | { type: 'approvePayment'; cardID: string; quote: Quote }
  | ({ type: 'openRide' | 'setTrip'; cardID: string } & Trip)
  | { type: 'chooseRide'; cardID: string; productID: string }
  | { type: 'approveRide'; cardID: string; quote: RideQuote }
  | { type: 'sharePlace'; place: Place }
  | { type: 'shareEvent'; event: LiveEvent }
  /** Books the ride in Huddle. A test: no car comes. */
  | { type: 'bookRide'; cardID: string; quote: RideQuote }
  /** Gives a friend a booked ride or placed order to follow. */
  | { type: 'shareRide'; cardID: string; quote: RideQuote; bookedAt: number; code: string }
  | { type: 'shareFood'; cardID: string; order: FoodOrder; placedAt: number; to?: DeliverTo; note?: string }
  | ({ type: 'startTracking' | 'trackRide'; cardID: string } & Progress)
  | { type: 'endTracking'; cardID: string; arrived: boolean }
  | { type: 'openFood'; cardID: string; restaurantID?: string; to?: DeliverTo }
  | { type: 'setDeliverTo'; cardID: string; to: DeliverTo }
  | { type: 'chooseRestaurant'; cardID: string; restaurantID: string }
  | { type: 'changeDish'; cardID: string; dishID: string; by: 1 | -1 }
  | { type: 'approveOrder'; cardID: string; order: FoodOrder }
  /** Asks the friend to pay for an order this person already picked. */
  | { type: 'requestPayment'; cardID: string; order: FoodOrder; to?: DeliverTo }
  /** Asks the friend to book and pay for a ride. It can be one already open in the chat. */
  | { type: 'requestRide'; cardID: string; quote: RideQuote }
  /** Opens a placed or requested order again. It then needs a new yes. */
  | { type: 'changeOrder' | 'askAgain'; cardID: string }
  /** Drops what was being added and keeps the order that's already being made. */
  | { type: 'keepOrder'; cardID: string }
  | { type: 'tellDriver'; cardID: string; note: string }
  | { type: 'sendCardToChat'; cardID: string }
  /** Sends a doc or sheet into the chat, where everyone can open and edit it. */
  | { type: 'shareDoc'; docID: string; doc: DocContent; fileName?: string }
  /** Changes a shared doc, by hand or as AI suggested and the sender saved. */
  | { type: 'editDoc'; docID: string; changes: DocChange[]; summary?: string; byAI?: boolean };

export type Envelope = { id: string; sender: string; sentAt: number; event: RoomEvent };
export type Participant = { id: string; name: string };
/** A change after booking: what it cost or gave back. */
export type TicketChange = { at: number; seats?: string[]; snacks?: ExtraLine[]; feeCents: number; payCents: number; refundCents: number };
export type Booking = { quote: Quote; paidBy: string; reference: string; bookedAt?: number; /** What was paid when booked. */ paidCents?: number; changes?: TicketChange[]; cancelled?: { at: number; feeCents: number; refundCents: number } };

export type MessageBody =
  | { kind: 'text' | 'notice'; text: string }
  | { kind: 'sharedAnswer'; text: string; question?: string }
  | { kind: 'poll'; pollID: string }
  | { kind: 'livePlan'; planID: string }
  | { kind: 'voice'; audio: string; seconds: number; bars: number[] }
  | { kind: 'photo'; image: string; width: number; height: number }
  /** Where the sender is. A live one moves with them until `liveUntil`, or until they stop it. */
  | { kind: 'location'; latitude: number; longitude: number; label?: string; liveUntil?: number; updatedAt?: number; stoppedAt?: number }
  | { kind: 'card'; title: string; detail: string }
  | { kind: 'trip'; cardID: string }
  | { kind: 'payRequest'; cardID: string }
  | { kind: 'place'; place: Place }
  | { kind: 'event'; event: LiveEvent }
  | { kind: 'ticket'; booking: Booking }
  | { kind: 'doc'; docID: string }
  /** A doc was changed. Edits one after another by the same person show as one line. */
  | { kind: 'docUpdate'; docID: string; edits: number; summary?: string; byAI?: boolean };
export type ChatMessage = { id: string; sender: string; sentAt: number; body: MessageBody; /** When the sender last changed its words. */ editedAt?: number;
  /** The message this one answers, shown quoted above it, as in WhatsApp. */ replyTo?: string; /** Sent on from another chat. */ forwarded?: boolean };

export type MovieCard = {
  kind: 'movie';
  id: string; openedBy: string; day: string; movieID: string; payer: string;
  picks: Record<string, string>; seats: string[]; approvals: string[]; booking?: Booking;
  snacks?: ExtraLine[];
  /** How many tickets, such as when more friends are coming. Two when not set. */ tickets?: number;
};
export type RideCard = Trip & {
  kind: 'ride'; id: string; openedBy: string; payer: string; productID?: string; approval?: RideQuote; tracking?: Tracking;
  /** The friend was asked to pay for it. Only the person who asked can change it. */
  isRequest?: boolean;
  /** The person who asked is the one riding. */
  isForAsker?: boolean;
  /** When it was booked in Huddle, and what the rider tells the driver. Missing when it goes through the Uber app. */
  bookedAt?: number; code?: string;
  /** Shared to follow. The person who booked it has the original. */
  isCopy?: boolean;
};
export type FoodCard = {
  kind: 'food'; id: string; openedBy: string; payer: string; restaurantID?: string;
  /** How many of each dish, for each person. */
  dishes: Record<string, Record<string, number>>; approval?: FoodOrder;
  /** When the payer placed it. */
  placedAt?: number;
  /** One person's order that the friend was asked to pay for. Only that person can change its dishes. */
  isRequest?: boolean;
  /** The request is being changed, so the friend can't pay yet. */
  isChanging?: boolean;
  /** The order as it was when more was being added while the restaurant cooks. Its dishes stay, and its delivery goes on. */
  before?: Pick<FoodCard, 'dishes' | 'payer'> & { order: FoodOrder; placedAt: number };
  to?: DeliverTo;
  /** Shared to follow. The person who ordered has the original. */
  isCopy?: boolean;
  /** Instructions for the driver, such as "Leave it at the door". */
  driverNote?: string;
};
export type Card = MovieCard | RideCard | FoodCard;
export type Stage = 'picking' | 'approving' | 'payment' | 'booked';

/** How long after sending a message its words can still be changed. */
export const editableMs = 24 * 3_600_000;

export type Room = { participants: Participant[]; messages: ChatMessage[]; cards: Card[]; applied: string[]; /** Docs and sheets shared in the chat, each at its newest version. */ docs?: SharedDoc[]; polls?: Poll[]; /** Real movies friends plan to see together. */ plans?: LivePlan[]; /** For each person, the time of the newest message they have seen. */ readUpTo?: Record<string, number>; /** And when they saw it. */ readAt?: Record<string, number> };

export const emptyRoom: Room = { participants: [], messages: [], cards: [], applied: [], docs: [] };

/** A name cut to 10 letters, such as in Seen by, so a long one doesn't fill the line. */
export const shortName = (name: string, most = 10) => (name.length > most ? `${name.slice(0, most).trimEnd()}…` : name);

/** Whether someone other than the sender has seen this message. */
export const isSeen = (room: Room, message: { sender: string; sentAt: number }) =>
  Object.entries(room.readUpTo ?? {}).some(([person, upTo]) => person !== message.sender && upTo >= message.sentAt);

export const findDoc = (room: Room, id: string) => room.docs?.find((doc) => doc.id === id);

let counter = 0;
export const makeID = () =>
  `${Date.now().toString(36)}${(counter++).toString(36)}${Math.random().toString(36).slice(2, 10)}`.toUpperCase();

export const envelope = (sender: string, event: RoomEvent, sentAt = Date.now()): Envelope =>
  ({ id: makeID(), sender, sentAt, event });

export const activeCard = (room: Room): Card | undefined => room.cards[room.cards.length - 1];

/** The show both friends picked, if they agree. */
/** How many tickets the card is for. */
export const ticketsOf = (card: Pick<MovieCard, 'tickets'>) => card.tickets ?? ticketCount;

export function agreedShowID(card: MovieCard): string | undefined {
  const picks = Object.values(card.picks);
  return picks.length === 2 && picks[0] === picks[1] ? picks[0] : undefined;
}

export function quoteFor(card: MovieCard): Quote | undefined {
  const showID = agreedShowID(card);
  const found = showID && findShow(card.movieID, showID);
  if (!found || card.seats.length !== ticketsOf(card)) return undefined;
  const snacks = tidyExtras(menus.cinema, card.snacks ?? []);
  return {
    movieID: card.movieID, showID, day: card.day, seats: [...card.seats].sort(),
    ticketCents: found.theater.ticketCents, feeCents: feePerTicketCents * card.seats.length,
    ...(snacks.length && { snacks, snackCents: extrasCents(menus.cinema, snacks) }),
  };
}

export const totalCents = (quote: Quote) => quote.ticketCents * quote.seats.length + quote.feeCents + (quote.snackCents ?? 0);

export const sameQuote = (a?: Quote, b?: Quote) =>
  !!a && !!b && a.movieID === b.movieID && a.showID === b.showID && a.day === b.day
  && a.ticketCents === b.ticketCents && a.feeCents === b.feeCents && a.seats.join() === b.seats.join()
  && JSON.stringify(a.snacks ?? []) === JSON.stringify(b.snacks ?? []) && (a.snackCents ?? 0) === (b.snackCents ?? 0);

/** When a show starts: "2026-12-26" at "7:15 PM". */
export function showStartsAt(day: string, time: string): number {
  const [year, month, date] = day.split('-').map(Number);
  const [, hours = '0', minutes = '0', half = 'AM'] = time.match(/(\d+):(\d+)\s*(AM|PM)/i) ?? [];
  return new Date(year, month - 1, date, (Number(hours) % 12) + (half.toUpperCase() === 'PM' ? 12 : 0), Number(minutes)).getTime();
}

/** Tickets booked with a friend, as My bookings shows them. They stay in the chat, so both phones see a change. */
export function ticketBooking(card: MovieCard, booking: Booking, who: { me: string; payerName: string; sessionID: string }): MyBooking {
  const { quote } = booking;
  const found = findShow(quote.movieID, quote.showID);
  const theater = found?.theater;
  const changes = booking.changes ?? [];
  const first = changes[0];
  // Taken seats come from the show, and the seats paid for at the start set the base price.
  const baseCents = quote.ticketCents * quote.seats.length + quote.feeCents;
  return {
    code: booking.reference, businessID: theater?.id ?? 'cinema', businessName: theater?.name ?? 'Cinema', kind: 'movie',
    title: findMovie(quote.movieID)?.title ?? 'Movie', detail: `${dayLabel(quote.day)} ${found?.show.time ?? ''}`.trim(),
    startsAt: showStartsAt(quote.day, found?.show.time ?? '12:00 PM'), bookedAt: booking.bookedAt ?? first?.at ?? 0,
    people: quote.seats.length, seats: quote.seats, layout: 'cinema', seatKey: quote.showID, extras: quote.snacks ?? [], menu: menus.cinema, baseCents,
    rules: rulesFor('cinema'), paidCents: (booking.paidCents ?? totalCents(quote)) + changes.reduce((sum, change) => sum + change.payCents - change.refundCents, 0) - (booking.cancelled?.refundCents ?? 0),
    status: booking.cancelled ? 'cancelled' : 'upcoming',
    history: [
      { text: 'Booked', at: booking.bookedAt ?? 0 },
      ...changes.map((change) => ({ text: change.seats ? 'Seats changed to {seats}' : 'Snacks changed', values: { seats: (change.seats ?? []).join(', ') }, at: change.at, chargeCents: change.payCents, refundCents: change.refundCents })),
      ...(booking.cancelled ? [{ text: 'Cancelled', at: booking.cancelled.at, refundCents: booking.cancelled.refundCents }] : []),
    ],
    group: { sessionID: who.sessionID, cardID: card.id, paidByMe: booking.paidBy === who.me, payerName: who.payerName },
    picture: posterFor(quote.movieID),
  };
}
/** The theater's own logo, beside the poster. */
export const theaterLogo = (theaterID: string) => sampleLogos[theaterID];

export function stageOf(card: MovieCard): Stage {
  if (card.booking) return 'booked';
  if (!quoteFor(card)) return 'picking';
  return card.approvals.some((id) => id !== card.payer) ? 'payment' : 'approving';
}

export function rideQuoteFor(card: RideCard): RideQuote | undefined {
  const ride = isTripReady(card) ? ridesFor(card).find((item) => item.id === card.productID) : undefined;
  return ride && {
    pickup: card.pickup, dropoff: card.dropoff, productID: ride.id, name: ride.name, low: ride.low, high: ride.high,
    ...(ride.currency && { currency: ride.currency }), ...(card.rider && { rider: card.rider }), ...(card.region && { region: card.region }),
  };
}

/** Whether this person can change the trip and the kind of ride now. */
export const canEditRide = (card: RideCard, person: string) => !card.approval && (!card.isRequest || card.openedBy === person);

/** Whoever pays from their own Uber must name the rider, so a requested ride has one unless the rider pays. */
const withRider = (card: RideCard, askerName: string): RideCard => {
  if (!card.isRequest) return card;
  const isForAsker = !card.rider || card.rider === askerName;
  return { ...card, isForAsker, rider: isForAsker ? (card.payer === card.openedBy ? undefined : askerName) : card.rider };
};

const sameRide = (a: RideQuote, b: RideQuote) =>
  a.pickup === b.pickup && a.dropoff === b.dropoff && a.productID === b.productID && a.low === b.low && a.high === b.high
  && a.currency === b.currency && a.rider === b.rider && a.region === b.region;

export function orderFor(card: FoodCard): FoodOrder | undefined {
  const restaurant = findRestaurant(card.restaurantID);
  const region = card.to?.region;
  const lines = (restaurant?.menu ?? []).flatMap(({ id, cents }) => {
    const count = Object.values(card.dishes).reduce((sum, dishes) => sum + (dishes[id] ?? 0), 0);
    return count ? [{ dishID: id, count, cents: localCents(cents, region) }] : [];
  });
  if (!restaurant || !lines.length) return undefined;
  return { restaurantID: restaurant.id, lines, totalCents: lines.reduce((sum, line) => sum + line.count * line.cents, 0), ...(region && { region }) };
}

/** Whether this person can add and remove dishes now. */
export const canEditFood = (card: FoodCard, person: string) =>
  !card.approval && (!card.isRequest || (card.openedBy === person && (!!card.isChanging || card.payer === person)));

/** Whether this person can open the order again: until the driver picks it up, and never someone else's request. */
export const canReopen = (card: FoodCard, person: string, now: number) =>
  !card.isCopy && (!card.isRequest || card.openedBy === person) && (card.approval ? !isPickedUp(card.placedAt ?? 0, now) : !canEditFood(card, person));

/** How many of a dish the restaurant is already making, which can't be taken off. */
export const beingMade = (card: FoodCard, person: string, dishID: string) => card.before?.dishes[person]?.[dishID] ?? 0;

/** The driver left while more was being added, so it's too late for it. */
export const isTooLate = (card: FoodCard, now: number) => !!card.before && isPickedUp(card.before.placedAt, now);

const sameOrder = (a: FoodOrder, b: FoodOrder) => {
  const key = ({ restaurantID, lines, totalCents, region }: FoodOrder) => [restaurantID, totalCents, region, ...lines.map((line) => `${line.dishID}*${line.count}@${line.cents}`)].join();
  return key(a) === key(b);
};

/** The choices on a finished card can't change any more. */
export const isFinal = (card: Card) => (card.kind === 'movie' ? !!card.booking : !!card.approval);

export const cardTitle = (card: Card) =>
  (card.kind === 'movie' ? findMovie(card.movieID)?.title ?? 'Movie' : card.kind === 'ride' ? 'Uber ride' : 'Uber Eats');

export function cardSummary(card: Card): string {
  if (card.kind === 'ride') {
    const { approval } = card;
    if (approval) return `${card.rider ? `For ${card.rider}, to` : 'To'} ${card.dropoff} · ${approval.name}, about ${priceLabel(approval)}`;
    return card.dropoff ? `${pickupLabel(card)} to ${card.dropoff}` : 'Choosing where to go';
  }
  if (card.kind === 'food') {
    const order = card.approval ?? orderFor(card);
    const name = findRestaurant(card.restaurantID)?.name;
    if (!name) return 'Choosing where to eat';
    const count = order?.lines.reduce((sum, line) => sum + line.count, 0);
    return order ? `${name} · ${count} ${count === 1 ? 'dish' : 'dishes'}, ${moneyIn(order.totalCents, order.region)}${card.to?.name ? ` · For ${card.to.name}` : ''}` : `${name} · choosing dishes`;
  }
  const showID = agreedShowID(card);
  const found = showID && findShow(card.movieID, showID);
  return found ? `${found.theater.name}, ${dayLabel(card.day)} ${found.show.time}` : `${dayLabel(card.day)} · still choosing a show`;
}

/** Someone else's food needs an address before it's ordered. */
export const needsAddress = (card: FoodCard) => !!card.to?.name && !card.to.address;

/** Four digits, the same on every phone that has the booking. */
const codeFrom = (id: string) => String(1000 + [...id].reduce((sum, letter) => (sum * 31 + letter.charCodeAt(0)) % 9000, 7));

const readProgress = ({ progress, milesLeft, minutesLeft }: Progress): Progress | undefined =>
  [progress, milesLeft, minutesLeft].every(Number.isFinite)
    ? { progress: Math.min(1, Math.max(0, progress)), milesLeft: Math.max(0, milesLeft), minutesLeft: Math.max(0, minutesLeft) } : undefined;

// Voice notes and photos ride inside a chat event, so they stay small enough for one message to the server.
export const voiceNoteLimits = { seconds: 60, base64: 300_000, bars: 40 };
export const photoLimit = 380_000;
const isBase64 = (text: unknown): text is string => typeof text === 'string' && text.length > 0 && /^[A-Za-z0-9+/]+={0,2}$/.test(text.slice(-200));

export function tidyVoiceNote(note: { audio?: unknown; seconds?: unknown; bars?: unknown }): { audio: string; seconds: number; bars: number[] } | undefined {
  const seconds = Number(note.seconds);
  if (!isBase64(note.audio) || note.audio.length > voiceNoteLimits.base64 || !(seconds > 0) || seconds > voiceNoteLimits.seconds + 1) return undefined;
  const bars = (Array.isArray(note.bars) ? note.bars : []).slice(0, voiceNoteLimits.bars).map((bar) => Math.min(1, Math.max(0, Number(bar) || 0)));
  return { audio: note.audio, seconds: Math.round(seconds), bars };
}

export function tidyPhoto(photo: { image?: unknown; width?: unknown; height?: unknown }): { image: string; width: number; height: number } | undefined {
  const [width, height] = [Number(photo.width), Number(photo.height)];
  if (!isBase64(photo.image) || photo.image.length > photoLimit || !(width > 0 && height > 0)) return undefined;
  return { image: photo.image, width: Math.round(width), height: Math.round(height) };
}

/** "0:18". */
export const clockOf = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.round(seconds % 60)).padStart(2, '0')}`;

/** How long a live location can be shared for, in minutes: 15 minutes, an hour or 8 hours, as in other chat apps. */
export const liveLengths = [15, 60, 480];
/** A real place on Earth, to about a meter. */
function spotOf(event: { latitude?: unknown; longitude?: unknown }) {
  const [latitude, longitude] = [Number(event.latitude), Number(event.longitude)];
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude) || Math.abs(latitude) > 90 || Math.abs(longitude) > 180) return undefined;
  const round = (degrees: number) => Math.round(degrees * 100_000) / 100_000;
  return { latitude: round(latitude), longitude: round(longitude) };
}
/** Whether a live location is still moving. */
export const isLiveNow = (body: MessageBody, now: number) => body.kind === 'location' && !!body.liveUntil && !body.stoppedAt && now < body.liveUntil;

export function applyEvent(room: Room, { id, sender, sentAt, event }: Envelope): Room {
  if (room.applied.includes(id)) return room;
  const next: Room = { ...room, applied: [...room.applied, id] };

  if (event.type === 'joined') {
    if (room.participants.some((person) => person.id === sender)) {
      next.participants = room.participants.map((person) => (person.id === sender ? { ...person, name: event.name } : person));
    } else if (room.participants.length < 2) {
      next.participants = [...room.participants, { id: sender, name: event.name }];
    }
    return next;
  }
  if (!room.participants.some((person) => person.id === sender)) return next;
  if (event.type === 'read') {
    // Seen only moves forward, and never past the time the receipt was sent.
    const upTo = Math.min(Number(event.upTo), sentAt);
    if (Number.isFinite(upTo) && upTo > (room.readUpTo?.[sender] ?? 0)) { next.readUpTo = { ...room.readUpTo, [sender]: upTo }; next.readAt = { ...room.readAt, [sender]: sentAt }; }
    return next;
  }

  const post = (body: MessageBody) => { next.messages = [...next.messages, { id, sender, sentAt, body }]; };
  const change = (cardID: string, update: (card: MovieCard) => Partial<MovieCard> | undefined) => {
    next.cards = next.cards.map((card) => (card.id === cardID && card.kind === 'movie' && !isFinal(card) ? { ...card, ...update(card) } : card));
  };
  const changeRide = (cardID: string, update: (card: RideCard) => Partial<RideCard> | undefined) => {
    next.cards = next.cards.map((card) => (card.id === cardID && card.kind === 'ride' && !isFinal(card) ? { ...card, ...update(card) } : card));
  };

  const changeFood = (cardID: string, update: (card: FoodCard) => Partial<FoodCard> | undefined) => {
    next.cards = next.cards.map((card) => (card.id === cardID && card.kind === 'food' && !isFinal(card) ? { ...card, ...update(card) } : card));
  };

  /** Tracking starts only on an approved ride, and only the person sharing can update or end it. */
  const track = (cardID: string, update: (tracking?: Tracking) => Tracking | undefined): boolean => {
    let isChanged = false;
    next.cards = next.cards.map((card) => {
      const tracking = card.id === cardID && card.kind === 'ride' && card.approval ? update(card.tracking) : undefined;
      if (!tracking) return card;
      isChanged = true;
      return { ...card, tracking } as RideCard;
    });
    return isChanged;
  };
  const nameOf = (personID: string) => tidyPlace(room.participants.find((person) => person.id === personID)?.name ?? '');
  const senderName = room.participants.find((person) => person.id === sender)?.name;

  switch (event.type) {
    case 'sharePlace': {
      const place = tidyPlaceCard(event.place);
      if (place) post({ kind: 'place', place });
      break;
    }
    case 'shareEvent': {
      const shared = tidyEvent(event.event);
      if (shared) post({ kind: 'event', event: shared });
      break;
    }
    case 'message': {
      post({ kind: 'text', text: event.text });
      // A reply only to a message in this chat; a forward is marked so.
      const replyTo = typeof event.replyTo === 'string' && room.messages.some((message) => message.id === event.replyTo) ? event.replyTo : undefined;
      if (replyTo || event.forwarded === true) next.messages = next.messages.map((message) => (message.id === id ? { ...message, ...(replyTo && { replyTo }), ...(event.forwarded === true && { forwarded: true }) } : message));
      break;
    }
    case 'openPoll': {
      const poll = tidyPoll(event.poll ?? {}, sender, sentAt);
      if (!poll || room.polls?.some((item) => item.id === poll.id)) break;
      next.polls = [...(room.polls ?? []), poll];
      post({ kind: 'poll', pollID: poll.id });
      break;
    }
    case 'openPlan': {
      const plan = tidyPlan(event.plan ?? {}, sender);
      if (!plan || room.plans?.some((item) => item.id === plan.id)) break;
      next.plans = [...(room.plans ?? []), plan];
      post({ kind: 'livePlan', planID: plan.id });
      break;
    }
    case 'pickPlanTime':
    case 'setPlanTickets':
    case 'markPlanBought': {
      const people = room.participants.map((person) => person.id);
      const before = room.plans?.find((plan) => plan.id === event.planID);
      if (!before) break;
      const after = event.type === 'pickPlanTime' ? pickTime(before, sender, { theater: event.theater, time: event.time })
        : event.type === 'setPlanTickets' ? setTickets(before, event.count) : markBought(before, sender, people, sentAt, event.code, event.totalCents);
      next.plans = (room.plans ?? []).map((plan) => (plan.id === before.id ? after : plan));
      if (event.type === 'markPlanBought' && after.bought && !before.bought) post({ kind: 'notice', text: `${senderName ?? 'Someone'} bought the tickets` });
      break;
    }
    case 'editMessage': {
      // Only the person who sent it, only words, and only within a day.
      const text = typeof event.text === 'string' ? event.text.trim() : '';
      if (!text) break;
      next.messages = next.messages.map((message) => (message.id === event.messageID && message.sender === sender && sentAt - message.sentAt < editableMs
        && (message.body.kind === 'text' || message.body.kind === 'sharedAnswer') && message.body.text !== text
        ? { ...message, body: { ...message.body, text }, editedAt: sentAt } : message));
      break;
    }
    case 'vote':
      next.polls = (room.polls ?? []).map((poll) => (poll.id === event.pollID ? vote(poll, sender, event.option, sentAt) : poll));
      break;
    case 'voiceNote': {
      const note = tidyVoiceNote(event);
      if (note) post({ kind: 'voice', ...note });
      break;
    }
    case 'location': {
      const at = spotOf(event);
      if (!at) break;
      const minutes = liveLengths.includes(Number(event.liveMinutes)) ? Number(event.liveMinutes) : undefined;
      const label = typeof event.label === 'string' && event.label.trim() ? event.label.trim().slice(0, 120) : undefined;
      post({ kind: 'location', ...at, ...(label && { label }), ...(minutes && { liveUntil: sentAt + minutes * 60_000, updatedAt: sentAt }) });
      break;
    }
    case 'locationUpdate':
    case 'stopLocation': {
      next.messages = next.messages.map((message) => {
        const body = message.body;
        // Only the person who shared it, and only while it's still live.
        if (message.id !== event.id || message.sender !== sender || body.kind !== 'location' || !body.liveUntil || body.stoppedAt || sentAt > body.liveUntil) return message;
        if (event.type === 'stopLocation') return { ...message, body: { ...body, stoppedAt: sentAt } };
        const at = spotOf(event);
        return at ? { ...message, body: { ...body, ...at, updatedAt: sentAt } } : message;
      });
      break;
    }
    case 'photo': {
      const photo = tidyPhoto(event);
      if (photo) post({ kind: 'photo', ...photo });
      break;
    }
    case 'sharedAnswer':
      post({ kind: 'sharedAnswer', text: event.text, ...(typeof event.question === 'string' && event.question.trim() && { question: event.question.trim().slice(0, 300) }) });
      break;
    case 'openCard':
      if (!findMovie(event.movieID) || room.cards.some((card) => card.id === event.cardID)) break;
      next.cards = [...room.cards, {
        kind: 'movie', id: event.cardID, openedBy: sender, day: event.day, movieID: event.movieID, payer: sender,
        picks: {}, seats: suggestedSeats, approvals: [],
      }];
      post({ kind: 'notice', text: 'Movie options opened in the Together Tab' });
      break;
    case 'chooseMovie':
      if (!findMovie(event.movieID)) break;
      change(event.cardID, (card) => card.movieID === event.movieID ? undefined
        : { movieID: event.movieID, picks: {}, seats: suggestedSeats, approvals: [] });
      break;
    case 'pickShow':
      change(event.cardID, (card) => !findShow(card.movieID, event.showID) || card.picks[sender] === event.showID ? undefined
        : { picks: { ...card.picks, [sender]: event.showID }, seats: suggestedSeats, approvals: [] });
      break;
    case 'toggleSeat':
      change(event.cardID, (card) => {
        const showID = agreedShowID(card);
        if (!showID || !isSeat(event.seat) || isTaken(showID, event.seat)) return undefined;
        const seats = card.seats.includes(event.seat)
          ? card.seats.filter((seat) => seat !== event.seat)
          : [...card.seats, event.seat].slice(-ticketsOf(card));
        return { seats, approvals: [] };
      });
      break;
    case 'setTickets':
      // Fewer tickets keeps the first seats picked. Either way both friends agree again.
      change(event.cardID, (card) => {
        const count = Math.round(event.count);
        if (card.booking || !(count >= 1 && count <= mostTickets) || count === ticketsOf(card)) return undefined;
        return { tickets: count, seats: card.seats.slice(0, count), approvals: [] };
      });
      break;
    case 'changeSnack':
      change(event.cardID, (card) => (agreedShowID(card) ? { snacks: changeExtra(menus.cinema, card.snacks ?? [], event.snackID, event.by), approvals: [] } : undefined));
      break;
    case 'changeTickets':
    case 'cancelTickets': {
      // Only the person who paid can, because the fee or refund is on their card. Both phones work out the same terms from when it was sent.
      next.cards = next.cards.map((card) => {
        if (card.id !== event.cardID || card.kind !== 'movie' || !card.booking || card.booking.paidBy !== sender || card.booking.cancelled) return card;
        const before = ticketBooking(card, card.booking, { me: sender, payerName: '', sessionID: '' });
        if (event.type === 'cancelTickets') {
          const terms = cancelTerms(before, sentAt);
          if (terms.problem) return card;
          post({ kind: 'notice', text: terms.refundCents ? 'The movie tickets were cancelled' : 'The movie tickets were cancelled, with no refund' });
          return { ...card, booking: { ...card.booking, cancelled: { at: sentAt, feeCents: terms.feeCents, refundCents: terms.refundCents } } };
        }
        const seats = Array.isArray(event.seats) ? event.seats.filter((seat) => typeof seat === 'string').map(String) : undefined;
        const snacks = Array.isArray(event.snacks) ? tidyExtras(menus.cinema, event.snacks) : undefined;
        const terms = changeTerms(before, { seats, extras: snacks }, sentAt);
        if (terms.problem) return card;
        const after = terms.after;
        const quote: Quote = { ...card.booking.quote, seats: [...after.seats].sort(), ...(after.extras.length ? { snacks: after.extras, snackCents: extrasCents(menus.cinema, after.extras) } : { snacks: undefined, snackCents: undefined }) };
        post({ kind: 'notice', text: seats ? `Seats changed to ${quote.seats.join(', ')}` : 'Snacks changed on the movie tickets' });
        const record: TicketChange = { at: sentAt, ...(seats && { seats: quote.seats }), ...(snacks && { snacks: after.extras }), feeCents: terms.feeCents, payCents: terms.payCents, refundCents: terms.refundCents };
        return { ...card, seats: quote.seats, booking: { ...card.booking, quote, changes: [...(card.booking.changes ?? []), record] } };
      });
      break;
    }
    case 'offerToPay':
      change(event.cardID, (card) => card.payer === sender ? undefined : { payer: sender, approvals: [] });
      changeRide(event.cardID, (card) => withRider({ ...card, payer: sender }, nameOf(card.openedBy)));
      changeFood(event.cardID, () => ({ payer: sender }));
      break;
    case 'approveChoice':
      change(event.cardID, (card) => !sameQuote(quoteFor(card), event.quote) || card.approvals.includes(sender) ? undefined
        : { approvals: [...card.approvals, sender] });
      break;
    case 'approvePayment':
      // The only way a booking can happen: the friend has approved this choice,
      // and the payer says yes to this exact total.
      change(event.cardID, (card) => {
        const quote = quoteFor(card);
        if (card.payer !== sender || stageOf(card) !== 'payment' || !quote || !sameQuote(quote, event.quote)) return undefined;
        const booking = { quote, paidBy: sender, reference: `HD-${id.slice(-6)}`, bookedAt: sentAt, paidCents: totalCents(quote) };
        post({ kind: 'ticket', booking });
        return { approvals: [...card.approvals.filter((person) => person !== sender), sender], booking };
      });
      break;
    case 'openRide':
      if (room.cards.some((card) => card.id === event.cardID)) break;
      next.cards = [...room.cards, {
        kind: 'ride', id: event.cardID, openedBy: sender, payer: sender, ...tidyTrip(event),
      }];
      post({ kind: 'notice', text: 'Uber ride opened in the Together Tab' });
      break;
    case 'setTrip':
      changeRide(event.cardID, (card) => (canEditRide(card, sender) ? withRider({ ...card, ...tidyTrip(event), productID: undefined }, nameOf(card.openedBy)) : undefined));
      break;
    case 'chooseRide':
      changeRide(event.cardID, (card) => (canEditRide(card, sender) && ridesFor(card).some((ride) => ride.id === event.productID) ? { productID: event.productID } : undefined));
      break;
    case 'approveRide':
      // Only the payer, and only for the ride and estimate now on the card. This books nothing: it lets the payer's phone open Uber.
      changeRide(event.cardID, (card) => {
        const quote = rideQuoteFor(card);
        if (card.payer !== sender || !quote || !sameRide(quote, event.quote)) return undefined;
        const approved = { ...card, approval: quote };
        post({ kind: 'card', title: 'Uber ride approved', detail: cardSummary(approved) });
        return approved;
      });
      break;
    case 'bookRide':
      // The same yes as approving, but Huddle keeps the booking. A real one needs Uber's approved API here.
      changeRide(event.cardID, (card) => {
        const quote = rideQuoteFor(card);
        if (card.payer !== sender || !quote || !sameRide(quote, event.quote)) return undefined;
        const booked = { ...card, approval: quote, bookedAt: sentAt, code: codeFrom(id) };
        post({ kind: 'card', title: 'Ride booked', detail: cardSummary(booked) });
        return booked;
      });
      break;
    case 'shareRide': {
      const open = room.cards.find((card) => card.id === event.cardID);
      const quote = { ...event.quote, ...tidyTrip(event.quote) };
      const card: RideCard = { kind: 'ride', id: event.cardID, openedBy: sender, payer: sender, ...tidyTrip(quote), productID: quote.productID, bookedAt: event.bookedAt, code: event.code, isCopy: true };
      const real = rideQuoteFor(card);
      if (!real || !sameRide(real, quote) || !/^\d{4}$/.test(event.code) || !Number.isFinite(event.bookedAt)) break;
      if (open && (open.kind !== 'ride' || open.code !== event.code)) break;
      const shared = { ...card, approval: real };
      if (!open) next.cards = [...room.cards, shared];
      post({ kind: 'card', title: 'Ride details', detail: `${cardSummary(shared)} · ${sampleDriver.car}, ${sampleDriver.plate} · Code ${event.code}` });
      break;
    }
    case 'shareFood': {
      const open = room.cards.find((card) => card.id === event.cardID);
      if (open && (open.kind !== 'food' || open.openedBy !== sender)) break;
      const { order } = event;
      if (!Number.isFinite(event.placedAt) || !order.lines.every(({ count }) => Number.isInteger(count) && count > 0)) break;
      const card: FoodCard = {
        kind: 'food', id: event.cardID, openedBy: sender, payer: sender, restaurantID: order.restaurantID, to: tidyTo(event.to), isCopy: true, placedAt: event.placedAt,
        driverNote: event.note?.slice(0, driverNoteLength), dishes: { [sender]: Object.fromEntries(order.lines.map((line) => [line.dishID, line.count])) },
      };
      const real = orderFor(card);
      if (!real || !sameOrder(real, order)) break;
      const shared = { ...card, approval: real };
      // Sharing it again brings a copy up to date. The original stays as it is.
      if (!open || open.isCopy) next.cards = [...room.cards.filter((item) => item !== open), shared];
      post({ kind: 'card', title: 'Delivery details', detail: cardSummary(shared) });
      break;
    }
    case 'openFood':
      if (room.cards.some((card) => card.id === event.cardID)) break;
      next.cards = [...room.cards, {
        kind: 'food', id: event.cardID, openedBy: sender, payer: sender, restaurantID: findRestaurant(event.restaurantID)?.id, dishes: {}, to: tidyTo(event.to),
      }];
      post({ kind: 'notice', text: 'Uber Eats order opened in the Together Tab' });
      break;
    case 'setDeliverTo':
      // Another country changes the prices, so an earlier total is no longer valid.
      changeFood(event.cardID, (card) => (canEditFood(card, sender) && !card.before ? { to: tidyTo(event.to) } : undefined));
      break;
    case 'chooseRestaurant':
      changeFood(event.cardID, (card) => (!canEditFood(card, sender) || card.before || !findRestaurant(event.restaurantID) || card.restaurantID === event.restaurantID ? undefined
        : { restaurantID: event.restaurantID, dishes: {} }));
      break;
    case 'changeDish':
      // Each person changes only their own dishes.
      changeFood(event.cardID, (card) => {
        if (!canEditFood(card, sender) || isTooLate(card, sentAt) || !findRestaurant(card.restaurantID)?.menu.some((dish) => dish.id === event.dishID)) return undefined;
        const mine = card.dishes[sender] ?? {};
        const count = Math.min(dishLimit, Math.max(beingMade(card, sender, event.dishID), (mine[event.dishID] ?? 0) + (event.by === 1 ? 1 : -1)));
        return { dishes: { ...card.dishes, [sender]: { ...mine, [event.dishID]: count } } };
      });
      break;
    case 'approveOrder':
      // Only the payer, and only for exactly what's on the card now. This is a test order: a real one needs a payment and Uber's approved API here.
      changeFood(event.cardID, (card) => {
        const order = orderFor(card);
        if (card.payer !== sender || needsAddress(card) || isTooLate(card, sentAt) || (card.isChanging && card.openedBy !== sender) || !order || !sameOrder(order, event.order)) return undefined;
        const approved = { ...card, approval: order, placedAt: card.before?.placedAt ?? sentAt, isChanging: false, before: undefined };
        post({ kind: 'card', title: card.before ? 'Order updated' : 'Order placed', detail: cardSummary(approved) });
        return approved;
      });
      break;
    case 'requestPayment': {
      const friend = room.participants.find((person) => person.id !== sender);
      const { order } = event;
      if (!friend || room.cards.some((card) => card.id === event.cardID)) break;
      if (!order.lines.every(({ count }) => Number.isInteger(count) && count > 0 && count <= dishLimit)) break;
      const card: FoodCard = {
        kind: 'food', id: event.cardID, openedBy: sender, payer: friend.id, restaurantID: order.restaurantID, isRequest: true, to: tidyTo(event.to),
        dishes: { [sender]: Object.fromEntries(order.lines.map((line) => [line.dishID, line.count])) },
      };
      // The prices come from the menu, never from the request.
      const real = orderFor(card);
      if (!real || !sameOrder(real, order) || needsAddress(card)) break;
      next.cards = [...room.cards, card];
      post({ kind: 'payRequest', cardID: card.id });
      break;
    }
    case 'requestRide': {
      const friend = room.participants.find((person) => person.id !== sender);
      const open = room.cards.find((card) => card.id === event.cardID);
      if (!friend || (open && (open.kind !== 'ride' || open.openedBy !== sender || open.isRequest || isFinal(open)))) break;
      const card = withRider({
        kind: 'ride', id: event.cardID, openedBy: sender, payer: friend.id, isRequest: true, ...tidyTrip(event.quote), productID: event.quote.productID,
      }, nameOf(sender));
      // The estimate is worked out here, never taken from the request. Without a pickup there is none: the payer's phone is somewhere else.
      const real = rideQuoteFor(card);
      if (!real || !sameRide(real, { ...event.quote, rider: card.rider })) break;
      next.cards = [...room.cards.filter((item) => item !== open), card];
      post({ kind: 'payRequest', cardID: card.id });
      break;
    }
    case 'changeOrder': {
      const card = room.cards.find((item) => item.id === event.cardID);
      if (card?.kind !== 'food' || !canReopen(card, sender, sentAt)) break;
      // The old yes was for the old order, so it's gone.
      const { approval, placedAt = 0, dishes, payer } = card;
      const before = approval && deliveryAt(placedAt, sentAt).step !== 'placed' ? { order: approval, placedAt, dishes, payer } : card.before;
      const open: FoodCard = { ...card, before, approval: undefined, placedAt: undefined, isChanging: !!card.isRequest };
      next.cards = room.cards.map((item) => (item.id === card.id ? open : item));
      post({ kind: 'notice', text: 'The food order is being changed' });
      break;
    }
    case 'askAgain':
      changeFood(event.cardID, (card) => {
        if (!card.isChanging || card.openedBy !== sender || isTooLate(card, sentAt) || !orderFor(card)) return undefined;
        post({ kind: 'payRequest', cardID: card.id });
        return { isChanging: false };
      });
      break;
    case 'keepOrder':
      changeFood(event.cardID, (card) => {
        if (!card.before || (card.isRequest && card.openedBy !== sender && !isTooLate(card, sentAt))) return undefined;
        const { order, ...before } = card.before;
        return { ...before, approval: order, isChanging: false, before: undefined };
      });
      break;
    case 'tellDriver':
      next.cards = next.cards.map((card) => (card.id === event.cardID && card.kind === 'food' && card.approval
        && !card.isCopy && (!card.isRequest || card.openedBy === sender) && deliveryAt(card.placedAt ?? 0, sentAt).step !== 'delivered'
        ? { ...card, driverNote: event.note.trim().slice(0, driverNoteLength) } : card));
      break;
    case 'startTracking': {
      const progress = readProgress(event);
      if (progress && track(event.cardID, (now) => (now && now.state !== 'stopped' ? undefined : { ...progress, by: sender, state: 'live', updatedAt: sentAt }))) {
        post({ kind: 'trip', cardID: event.cardID });
      }
      break;
    }
    case 'trackRide': {
      const progress = readProgress(event);
      if (progress) track(event.cardID, (now) => (now?.by === sender && now.state === 'live' ? { ...now, ...progress, updatedAt: sentAt } : undefined));
      break;
    }
    case 'endTracking':
      if (track(event.cardID, (now) => (now?.by === sender && now.state === 'live'
        ? { ...now, ...(event.arrived && { progress: 1, milesLeft: 0, minutesLeft: 0 }), state: event.arrived ? 'arrived' : 'stopped', updatedAt: sentAt } : undefined))) {
        post({ kind: 'notice', text: event.arrived ? `${senderName} arrived` : `${senderName} stopped sharing the ride` });
      }
      break;
    case 'shareDoc': {
      const doc = tidyContent(event.doc ?? {});
      if (!doc || typeof event.docID !== 'string' || !event.docID || findDoc(room, event.docID)) break;
      const fileName = typeof event.fileName === 'string' ? event.fileName.slice(0, docLimits.title + 10) : undefined;
      next.docs = [...(room.docs ?? []), { ...doc, id: event.docID, sharedBy: sender, version: 1, updatedBy: sender, updatedAt: sentAt, ...(fileName && { fileName }) }];
      post({ kind: 'doc', docID: event.docID });
      break;
    }
    case 'editDoc': {
      const doc = findDoc(room, event.docID);
      if (!doc || !Array.isArray(event.changes) || event.changes.length > docLimits.changes) break;
      // Changes made over someone else's newer ones are skipped, so nobody's edit is lost.
      const rows = applyChanges(doc, event.changes);
      if (!rows) break;
      next.docs = (room.docs ?? []).map((item) => (item.id === doc.id ? { ...item, rows, version: item.version + 1, updatedBy: sender, updatedAt: sentAt } : item));
      const summary = typeof event.summary === 'string' ? event.summary.slice(0, 160) : undefined;
      const byAI = event.byAI === true;
      const last = room.messages[room.messages.length - 1];
      // Typing one cell after another shows as one line, not one each.
      if (!byAI && last?.sender === sender && last.body.kind === 'docUpdate' && last.body.docID === doc.id && !last.body.byAI) {
        next.messages = [...room.messages.slice(0, -1), { ...last, sentAt, body: { ...last.body, edits: last.body.edits + 1 } }];
      } else post({ kind: 'docUpdate', docID: doc.id, edits: 1, ...(summary && { summary }), ...(byAI && { byAI }) });
      break;
    }
    case 'sendCardToChat': {
      const card = room.cards.find((item) => item.id === event.cardID);
      if (!card) break;
      post(card.kind === 'movie' && card.booking ? { kind: 'ticket', booking: card.booking } : { kind: 'card', title: cardTitle(card), detail: cardSummary(card) });
      break;
    }
  }
  return next;
}

/** Messages whose words have every word searched for, newest first. Voice notes count by their words once known. */
export function searchMessages(room: Room, query: string, voiceTexts: Record<string, { text?: string } | undefined> = {}): ChatMessage[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  return room.messages.filter((message) => {
    const text = message.body.kind === 'text' || message.body.kind === 'sharedAnswer' ? message.body.text : message.body.kind === 'voice' ? voiceTexts[message.id]?.text ?? '' : '';
    const lower = text.toLowerCase();
    return !!lower && words.every((word) => lower.includes(word));
  }).reverse();
}

/** Links shared in the chat's messages, newest first, each once. */
export function linksIn(room: Room): { url: string; messageID: string; sentAt: number }[] {
  const seen = new Set<string>();
  return room.messages.flatMap((message) => {
    const text = message.body.kind === 'text' || message.body.kind === 'sharedAnswer' ? message.body.text : '';
    return (text.match(/https?:\/\/[^\s<>)"']+/g) ?? []).map((url) => ({ url: url.replace(/[.,!?]+$/, ''), messageID: message.id, sentAt: message.sentAt }));
  }).reverse().filter((link) => !seen.has(link.url) && (seen.add(link.url), true));
}
