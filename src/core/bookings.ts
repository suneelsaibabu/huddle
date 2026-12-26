// Bookings a customer can manage after booking: seats picked on a seat map, food and extras, and changes or cancelling
// under each business's own rules, with any fee shown before the customer's yes.
// Payments and the businesses' booking systems are mocked here: no money moves and no business's real system is told.
// A real business connects its system in place of these samples, and its seat map, menu and rules come from it.
import { aislesAfter, isTaken as isCinemaSeatTaken, seatRows, seatsPerRow } from './catalog.ts';
import type { Values } from './language.ts';
import type { Picture } from './pictures.ts';
import { fold, matcher, tokensOf } from './understand.ts';

// Seat maps

export type LayoutID = 'plane' | 'cinema';
export type SeatLayout = {
  id: LayoutID;
  /** Front first. */
  rows: string[];
  columns: string[];
  /** An aisle comes after each of these columns, counted from 0. */
  aisleAfter: number[];
  windows: string[];
  /** Rows that cost more, such as extra legroom. */
  extra?: { rows: string[]; cents: number; name: string };
};

const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => String(from + i));
export const layouts: Record<LayoutID, SeatLayout> = {
  plane: { id: 'plane', rows: range(1, 20), columns: ['A', 'B', 'C', 'D', 'E', 'F'], aisleAfter: [2], windows: ['A', 'F'], extra: { rows: range(1, 4), cents: 2500, name: 'Extra legroom' } },
  // A cinema hall's seats, as a business's seat map shows them.
  cinema: { id: 'cinema', rows: seatRows, columns: range(1, seatsPerRow), aisleAfter: aislesAfter, windows: [] },
};

/** "12C" is row 12, seat C. "G7" is row G, seat 7. */
export const seatID = (row: string, column: string) => `${row}${column}`;
export function seatParts(layout: SeatLayout, seat: string): { row: string; column: string } | undefined {
  for (const row of [...layout.rows].sort((a, b) => b.length - a.length)) {
    const column = seat.slice(row.length);
    if (seat.startsWith(row) && layout.columns.includes(column)) return { row, column };
  }
  return undefined;
}
export const isSeatIn = (layout: SeatLayout, seat: string) => !!seatParts(layout, seat);
export const isAisle = (layout: SeatLayout, seat: string) => {
  const index = layout.columns.indexOf(seatParts(layout, seat)?.column ?? '');
  return index >= 0 && (layout.aisleAfter.includes(index) || layout.aisleAfter.includes(index - 1));
};
export const isWindow = (layout: SeatLayout, seat: string) => layout.windows.includes(seatParts(layout, seat)?.column ?? '');
export const seatExtraCents = (layout: SeatLayout | undefined, seats: string[]) =>
  !layout?.extra ? 0 : seats.filter((seat) => layout.extra!.rows.includes(seatParts(layout, seat)?.row ?? '')).length * layout.extra.cents;

/** Gives the same answer on every phone. `key` is the flight or show. */
export function isSeatTaken(layout: SeatLayout, key: string, seat: string): boolean {
  if (layout.id === 'cinema') return isCinemaSeatTaken(key, seat);
  return [...(key + seat)].reduce((sum, letter) => sum + letter.charCodeAt(0) * 7, 0) % 3 === 0;
}

export type SeatState = 'free' | 'taken' | 'yours' | 'picked';
/** `current` are the customer's own seats now, which count as free for them. */
export function seatState(layout: SeatLayout, key: string, seat: string, current: string[], picked: string[]): SeatState {
  if (picked.includes(seat)) return 'picked';
  if (current.includes(seat)) return 'yours';
  return isSeatTaken(layout, key, seat) ? 'taken' : 'free';
}

/** Taps a seat: picks it, or lets it go. Only `count` seats can be picked; the oldest pick goes first. */
export function toggleSeat(layout: SeatLayout, key: string, picked: string[], seat: string, count: number, current: string[] = []): string[] {
  if (!isSeatIn(layout, seat) || (isSeatTaken(layout, key, seat) && !current.includes(seat))) return picked;
  return picked.includes(seat) ? picked.filter((item) => item !== seat) : [...picked, seat].slice(-count);
}

// Food, drinks and extras

export type Extra = { id: string; name: string; cents: number; detail?: string; /** Words a customer might use for it. */ words?: string };
export type ExtraLine = { id: string; count: number };
export const maxPerExtra = 10;

export const menus: Record<string, Extra[]> = {
  airline: [
    { id: 'meal', name: 'Hot meal', detail: 'Chicken or veggie pasta', cents: 1200, words: 'meal* food dinner lunch breakfast eat* pasta' },
    { id: 'snack', name: 'Snack box', detail: 'Nuts, cheese and crackers', cents: 600, words: 'snack*' },
    { id: 'bag', name: 'Checked bag', detail: 'Up to 50 lb', cents: 3500, words: 'bag bags luggage suitcase*' },
  ],
  cinema: [
    { id: 'popcorn', name: 'Large popcorn', cents: 750, words: 'popcorn*' },
    { id: 'drink', name: 'Soft drink', cents: 450, words: 'drink* soda* coke pop' },
    { id: 'nachos', name: 'Nachos', cents: 800, words: 'nacho*' },
  ],
  restaurant: [
    { id: 'noodles', name: 'Tamarind noodles', cents: 1400, words: 'noodle*' },
    { id: 'squash', name: 'Roast squash', cents: 1600, words: 'squash' },
    { id: 'stew', name: 'Lamb stew', cents: 2100, words: 'stew lamb' },
  ],
  cafe: [
    { id: 'pancakes', name: 'Pancakes', cents: 1100, words: 'pancake*' },
    { id: 'toast', name: 'Avocado toast', cents: 1200, words: 'toast avocado*' },
    { id: 'coffee', name: 'Coffee', cents: 400, words: 'coffee*' },
  ],
  hotel: [
    { id: 'parking', name: 'Parking', detail: 'For the night', cents: 1500, words: 'parking park car' },
    { id: 'late', name: 'Late check-out', detail: 'Until 2 PM', cents: 3000, words: 'late checkout check-out' },
    { id: 'pickup', name: 'Airport pickup', cents: 4000, words: 'pickup airport shuttle' },
  ],
};
menus.inn = menus.hotel;

const lineCents = (menu: Extra[], lines: ExtraLine[]) => lines.reduce((sum, { id, count }) => sum + (menu.find((extra) => extra.id === id)?.cents ?? 0) * count, 0);
/** Only what's on the menu, at most ten of each, in menu order. */
export const tidyExtras = (menu: Extra[], lines: ExtraLine[]): ExtraLine[] =>
  menu.flatMap(({ id }) => { const count = Math.min(maxPerExtra, lines.filter((line) => line.id === id).reduce((sum, line) => sum + Math.max(0, Math.floor(line.count)), 0)); return count ? [{ id, count }] : []; });
export const changeExtra = (menu: Extra[], lines: ExtraLine[], id: string, by: number): ExtraLine[] =>
  tidyExtras(menu, lines.some((line) => line.id === id) ? lines.map((line) => (line.id === id ? { ...line, count: line.count + by } : line)) : [...lines, { id, count: by }]);
export const extrasCents = lineCents;

// A business's rules for changing and cancelling. Each business sets its own in Huddle for Business.

export type BookingRules = {
  /** Full refund when cancelled at least this many hours before it starts. */ freeCancelHours: number;
  /** After that, this part of what was paid is kept as a fee... */ lateFeePercent: number;
  /** ...until this many hours before, when nothing is refunded. */ noRefundHours: number;
  /** Changing seats costs this much once it's closer than `freeChangeHours`. */ changeFeeCents: number; freeChangeHours: number;
  /** Seats and extras can't be changed in the last hours. */ lastChangeHours: number;
};

export const usualRules: BookingRules = { freeCancelHours: 24, lateFeePercent: 50, noRefundHours: 2, changeFeeCents: 0, freeChangeHours: 24, lastChangeHours: 1 };
/** Sample rules for the made-up businesses. */
export const sampleRules: Record<string, BookingRules> = {
  airline: { freeCancelHours: 24, lateFeePercent: 50, noRefundHours: 3, changeFeeCents: 1000, freeChangeHours: 24, lastChangeHours: 1 },
  cinema: { freeCancelHours: 2, lateFeePercent: 25, noRefundHours: 0.5, changeFeeCents: 100, freeChangeHours: 2, lastChangeHours: 0.25 },
  restaurant: { freeCancelHours: 4, lateFeePercent: 50, noRefundHours: 1, changeFeeCents: 0, freeChangeHours: 4, lastChangeHours: 1 },
  cafe: { freeCancelHours: 2, lateFeePercent: 50, noRefundHours: 0.5, changeFeeCents: 0, freeChangeHours: 2, lastChangeHours: 0.5 },
  hotel: { freeCancelHours: 48, lateFeePercent: 50, noRefundHours: 24, changeFeeCents: 0, freeChangeHours: 48, lastChangeHours: 2 },
  inn: { freeCancelHours: 72, lateFeePercent: 100, noRefundHours: 72, changeFeeCents: 0, freeChangeHours: 72, lastChangeHours: 2 },
};
export const rulesFor = (businessID: string) => sampleRules[businessID] ?? usualRules;

/** "24 hours", "30 minutes". */
export const hoursText = (value: number) => (value < 1 ? `${Math.round(value * 60)} minutes` : value === 1 ? '1 hour' : `${value} hours`);
export type Line = { text: string; values?: Values };
export const dollars = (cents: number) => `$${(Math.abs(cents) / 100).toFixed(cents % 100 ? 2 : 0)}`;

/** The rules in plain sentences, for customers before they confirm and for the business that sets them. */
export function rulesText(rules: BookingRules): Line[] {
  const lines: Line[] = [];
  if (rules.freeCancelHours <= rules.noRefundHours) lines.push({ text: 'Free to cancel until {time} before. After that, there’s no refund.', values: { time: hoursText(rules.freeCancelHours) } });
  else {
    lines.push({ text: 'Free to cancel until {time} before.', values: { time: hoursText(rules.freeCancelHours) } });
    lines.push(rules.noRefundHours > 0
      ? { text: 'After that, a {percent}% fee, and no refund in the last {time}.', values: { percent: rules.lateFeePercent, time: hoursText(rules.noRefundHours) } }
      : { text: 'After that, a {percent}% fee.', values: { percent: rules.lateFeePercent } });
  }
  lines.push(rules.changeFeeCents
    ? { text: 'Seats can change for free until {time} before, then for {fee}.', values: { time: hoursText(rules.freeChangeHours), fee: dollars(rules.changeFeeCents) } }
    : { text: 'Seats and extras can change for free.' });
  lines.push({ text: 'Changes close {time} before it starts.', values: { time: hoursText(rules.lastChangeHours) } });
  return lines;
}

// The customer's own bookings

export type BookingKind = 'flight' | 'movie' | 'table' | 'room';
export type HistoryLine = Line & { at: number; chargeCents?: number; refundCents?: number };
export type MyBooking = {
  code: string; businessID: string; businessName: string; kind: BookingKind;
  title: string; titleValues?: Values; detail: string; startsAt: number; bookedAt: number;
  /** How many seats it holds. */ people: number;
  seats: string[]; layout?: LayoutID; /** The flight or show, so taken seats are the same on every phone. */ seatKey?: string;
  extras: ExtraLine[]; menu: Extra[];
  /** The price without seat extras and food. */ baseCents: number;
  rules: BookingRules;
  /** What's been paid so far, after any refunds. */ paidCents: number;
  status: 'upcoming' | 'cancelled';
  /** Booked on the place's own site, so it's changed or cancelled there, not in Huddle. */ siteLink?: string;
  /** Asked of a small hotel that runs its rooms in Huddle: nothing is paid until its owner confirms. */ isRequest?: boolean;
  history: HistoryLine[];
  /** A movie booked with a friend. It lives in that chat, so both phones see any change. */
  group?: { sessionID: string; cardID: string; paidByMe: boolean; payerName: string };
  /** The movie's poster or the business's logo. */ picture?: Picture;
};

/** A booking's title with its values filled in, such as "Austin to Denver". */
export const titleOf = (booking: Pick<MyBooking, 'title' | 'titleValues'>) => booking.title.replace(/\{(\w+)\}/g, (all, key: string) => String(booking.titleValues?.[key] ?? all));
export const layoutOf = (booking: Pick<MyBooking, 'layout'>) => (booking.layout ? layouts[booking.layout] : undefined);
export const priceOf = (booking: Pick<MyBooking, 'baseCents' | 'seats' | 'layout' | 'extras' | 'menu'>) =>
  booking.baseCents + seatExtraCents(layoutOf(booking), booking.seats) + extrasCents(booking.menu, booking.extras);
const hour = 3_600_000;
export const hoursLeft = (booking: Pick<MyBooking, 'startsAt'>, now: number) => (booking.startsAt - now) / hour;
export const isUpcoming = (booking: MyBooking, now: number) => booking.status === 'upcoming' && booking.startsAt > now;

/** What a change or cancel would cost or give back, worked out from the business's rules at that moment. */
export type Terms = { problem?: string; problemValues?: Values; feeCents: number; diffCents: number; payCents: number; refundCents: number };
const noTerms = (problem: string, problemValues?: Values): Terms => ({ problem, problemValues, feeCents: 0, diffCents: 0, payCents: 0, refundCents: 0 });

export function cancelTerms(booking: MyBooking, now: number): Terms {
  if (booking.status === 'cancelled') return noTerms('This booking is already cancelled.');
  const left = hoursLeft(booking, now);
  if (left <= 0) return noTerms('It has already started, so it can’t be cancelled.');
  const { rules, paidCents: paid } = booking;
  const feeCents = left >= rules.freeCancelHours ? 0 : left >= rules.noRefundHours ? Math.round((paid * rules.lateFeePercent) / 100) : paid;
  return { feeCents, diffCents: 0, payCents: 0, refundCents: paid - feeCents };
}

export type Change = { seats?: string[]; extras?: ExtraLine[] };
const sameSeats = (a: string[], b: string[]) => [...a].sort().join() === [...b].sort().join();

/** Why these seats can't be had, if they can't. */
export function seatProblem(booking: MyBooking, seats: string[]): Line | undefined {
  const layout = layoutOf(booking);
  if (!layout) return { text: 'This booking has no seats to pick.' };
  if (seats.length !== booking.people) return { text: booking.people === 1 ? 'Pick 1 seat.' : 'Pick {count} seats.', values: { count: booking.people } };
  if (new Set(seats).size !== seats.length || !seats.every((seat) => isSeatIn(layout, seat))) return { text: 'Those aren’t seats on this map.' };
  const taken = seats.filter((seat) => !booking.seats.includes(seat) && isSeatTaken(layout, booking.seatKey ?? '', seat));
  return taken.length ? { text: 'Seat {seats} is taken.', values: { seats: taken.join(', ') } } : undefined;
}

export function changeTerms(booking: MyBooking, change: Change, now: number): Terms & { after: MyBooking } {
  const after: MyBooking = { ...booking, seats: change.seats ?? booking.seats, extras: tidyExtras(booking.menu, change.extras ?? booking.extras) };
  const fail = (problem: string, values?: Values) => ({ ...noTerms(problem, values), after: booking });
  if (booking.status === 'cancelled') return fail('This booking is already cancelled.');
  const left = hoursLeft(booking, now);
  if (left <= booking.rules.lastChangeHours) {
    return left <= 0 ? fail('It has already started, so it can’t be changed.') : fail('Changes closed {time} before it starts.', { time: hoursText(booking.rules.lastChangeHours) });
  }
  if (change.seats) {
    const problem = seatProblem(booking, change.seats);
    if (problem) return fail(problem.text, problem.values);
  }
  const seatsChanged = !sameSeats(after.seats, booking.seats);
  const extrasChanged = JSON.stringify(after.extras) !== JSON.stringify(tidyExtras(booking.menu, booking.extras));
  if (!seatsChanged && !extrasChanged) return fail('That’s what you have now.');
  const diffCents = priceOf(after) - priceOf(booking);
  const feeCents = seatsChanged && left < booking.rules.freeChangeHours ? booking.rules.changeFeeCents : 0;
  // Taking food off late isn't refunded, as the business has made it ready.
  const refundCents = diffCents < 0 && left >= booking.rules.noRefundHours ? -diffCents : 0;
  return { feeCents, diffCents, payCents: feeCents + Math.max(0, diffCents), refundCents, after };
}

/** What a change does, in plain lines: "Seats 12A → 14C", "Add 2 × Large popcorn". */
export function changeLines(booking: MyBooking, change: Change): Line[] {
  const lines: Line[] = [];
  if (change.seats && !sameSeats(change.seats, booking.seats)) lines.push({ text: 'Seats {from} → {to}', values: { from: [...booking.seats].sort().join(', ') || '—', to: [...change.seats].sort().join(', ') } });
  if (change.extras) {
    const before = tidyExtras(booking.menu, booking.extras);
    const after = tidyExtras(booking.menu, change.extras);
    for (const extra of booking.menu) {
      const [was, now] = [before, after].map((lines) => lines.find((line) => line.id === extra.id)?.count ?? 0);
      if (now > was) lines.push({ text: 'Add {count} × {name}', values: { count: now - was, name: extra.name } });
      if (now < was) lines.push({ text: 'Take off {count} × {name}', values: { count: was - now, name: extra.name } });
    }
  }
  return lines;
}

/** What the customer will pay or get back, in one line. */
export function moneyLine(terms: Terms, business: string): Line {
  const fee = terms.feeCents ? { fee: dollars(terms.feeCents) } : undefined;
  if (terms.payCents && terms.refundCents) return { text: 'You pay {pay} and get {refund} back.', values: { pay: dollars(terms.payCents), refund: dollars(terms.refundCents) } };
  if (terms.payCents) return fee && terms.payCents === terms.feeCents ? { text: 'There’s a {fee} fee.', values: fee } : { text: 'You pay {pay} more{withFee}.', values: { pay: dollars(terms.payCents), withFee: fee ? ` (${dollars(terms.feeCents)} of it is the change fee)` : '' } };
  if (terms.refundCents) return terms.feeCents ? { text: 'You get {refund} back. {business} keeps a {fee} fee.', values: { refund: dollars(terms.refundCents), fee: dollars(terms.feeCents), business } } : { text: 'You get {refund} back.', values: { refund: dollars(terms.refundCents) } };
  if (terms.feeCents) return { text: 'No refund: {business} keeps the {fee} you paid.', values: { fee: dollars(terms.feeCents), business } };
  return { text: 'No charge.' };
}

export function withChange(booking: MyBooking, change: Change, terms: Terms, at: number): MyBooking {
  const after: MyBooking = { ...booking, seats: change.seats ?? booking.seats, extras: tidyExtras(booking.menu, change.extras ?? booking.extras) };
  const lines = changeLines(booking, change);
  return {
    ...after,
    paidCents: booking.paidCents + terms.payCents - terms.refundCents,
    history: [...booking.history, ...lines.map((line, i) => ({ ...line, at, ...(i === lines.length - 1 && { chargeCents: terms.payCents, refundCents: terms.refundCents }) }))],
  };
}

export const withCancel = (booking: MyBooking, terms: Terms, at: number): MyBooking => ({
  ...booking, status: 'cancelled', paidCents: booking.paidCents - terms.refundCents,
  history: [...booking.history, { text: 'Cancelled', at, refundCents: terms.refundCents, chargeCents: 0 }],
});

// What the business sees: every booking, change and cancel lands in its inbox in Huddle for Business.

export type InboxEntry = {
  id: string; at: number; businessID: string; businessName?: string; code: string; kind: 'booked' | 'changed' | 'cancelled';
  customer: string; title: string; titleValues?: Values; startsAt: number; lines: Line[];
  feeCents: number; chargeCents: number; refundCents: number;
  /** Made up to show what the inbox looks like. */ isSample?: boolean;
};

export function inboxEntry(booking: MyBooking, kind: InboxEntry['kind'], customer: string, at: number, lines: Line[] = [], terms?: Terms): InboxEntry {
  return {
    id: `${booking.code}-${kind}-${at}`, at, businessID: booking.businessID, businessName: booking.businessName, code: booking.code, kind, customer, title: booking.title, titleValues: booking.titleValues,
    startsAt: booking.startsAt, lines, feeCents: terms?.feeCents ?? 0, chargeCents: kind === 'booked' ? booking.paidCents : terms?.payCents ?? 0, refundCents: terms?.refundCents ?? 0,
  };
}

/** What a business's inbox looks like, worked out from its own rules, until real customers book. */
export function sampleInbox(businessID: string, rules: BookingRules, now: number): InboxEntry[] {
  const make = (code: string, customer: string, startsIn: number, paid: number): MyBooking => ({
    code, businessID, businessName: '', kind: 'table', title: 'Booking for {count}', titleValues: { count: 2 }, detail: '', startsAt: now + startsIn * hour, bookedAt: now - 48 * hour,
    people: 2, seats: [], extras: [], menu: [], baseCents: paid, rules, paidCents: paid, status: 'upcoming', history: [],
  });
  const early = make('S1K4', 'Jordan', rules.freeCancelHours + 20, 4800);
  const late = make('S7Q2', 'Sam', (rules.freeCancelHours + Math.max(rules.noRefundHours, 0.5)) / 2, 6400);
  const changed = make('S3M9', 'Riley', rules.freeChangeHours + 30, 3200);
  return [
    { ...inboxEntry(late, 'cancelled', 'Sam', now - 600_000, [], cancelTerms(late, now - 600_000)), isSample: true },
    { ...inboxEntry(changed, 'changed', 'Riley', now - 3_600_000, [{ text: 'Add {count} × {name}', values: { count: 2, name: 'Drinks' } }], { feeCents: 0, diffCents: 1000, payCents: 1000, refundCents: 0 }), isSample: true },
    { ...inboxEntry(early, 'cancelled', 'Jordan', now - 7_200_000, [], cancelTerms(early, now - 7_200_000)), isSample: true },
  ];
}

// Seats a customer asks for, such as "an aisle seat" or "somewhere at the front"

export type SeatWish = 'aisle' | 'window' | 'front' | 'back' | 'together' | 'extra';

/** The best free seats for what was asked: next to each other, as near as can be to the seats they have now. */
export function suggestSeats(booking: MyBooking, wish: SeatWish): string[] | undefined {
  const layout = layoutOf(booking);
  if (!layout) return undefined;
  const key = booking.seatKey ?? '';
  const count = booking.people;
  const isFree = (seat: string) => booking.seats.includes(seat) || !isSeatTaken(layout, key, seat);
  // Seats next to each other, without crossing an aisle.
  const sections: number[][] = [];
  let section: number[] = [];
  layout.columns.forEach((_, i) => { section.push(i); if (layout.aisleAfter.includes(i)) { sections.push(section); section = []; } });
  sections.push(section);
  const rowNow = booking.seats.length ? layout.rows.indexOf(seatParts(layout, booking.seats[0])?.row ?? '') : Math.floor(layout.rows.length / 2);
  const blocks: { seats: string[]; row: number }[] = [];
  layout.rows.forEach((row, r) => {
    for (const columns of sections) {
      for (let start = 0; start + count <= columns.length; start++) {
        const seats = columns.slice(start, start + count).map((i) => seatID(row, layout.columns[i]));
        if (seats.every(isFree)) blocks.push({ seats, row: r });
      }
    }
  });
  const fits = (seats: string[]) => {
    switch (wish) {
      case 'aisle': return seats.some((seat) => isAisle(layout, seat));
      case 'window': return seats.some((seat) => isWindow(layout, seat));
      case 'extra': return seatExtraCents(layout, seats) > 0;
      default: return true;
    }
  };
  const third = Math.max(1, Math.ceil(layout.rows.length / 3));
  const rowFits = (row: number) => (wish === 'front' ? row < third : wish === 'back' ? row >= layout.rows.length - third : true);
  const found = blocks.filter((block) => fits(block.seats) && rowFits(block.row) && !sameSeats(block.seats, booking.seats))
    .sort((a, b) => (wish === 'front' ? a.row - b.row : wish === 'back' ? b.row - a.row : Math.abs(a.row - rowNow) - Math.abs(b.row - rowNow)) || seatExtraCents(layout, a.seats) - seatExtraCents(layout, b.seats));
  return found[0]?.seats;
}

// What a customer asks their own Huddle AI about a booking, worked out on the phone

export type BookingAsk =
  | { kind: 'list' }
  | { kind: 'cancel'; code?: string }
  | { kind: 'seats'; code?: string; wish: SeatWish }
  | { kind: 'extra'; code?: string; extraID?: string; count: number; remove: boolean };

const words = {
  cancel: matcher('cancel* annull* రద్దు* క్యాన్సిల్* కాన్సిల్* रद्द* कैंसल* कैंसिल*'),
  seat: matcher('seat seats sit sitting aisle window front back legroom asiento* posto posti సీట్* सीट*'),
  move: matcher('move switch change swap upgrade cambia* sposta* మార్చ* बदल*'),
  aisle: matcher('aisle pasillo corridoio'),
  window: matcher('window ventana finestrino'),
  front: matcher('front closer nearer forward'),
  back: matcher('back rear further'),
  together: matcher('together next beside'),
  extra: matcher('legroom roomier'),
  add: matcher('add get want order include plus'),
  remove: matcher('remove drop without skip delete'),
  mine: matcher('my mine our ours bookings booking booked reservation* tickets ticket trip'),
  list: matcher('bookings reservations tickets booked upcoming'),
  show: matcher('show list what which see my'),
  flight: matcher('flight* fly plane'),
  movie: matcher('movie* film* cinema* show showing'),
  tickets: matcher('ticket tickets'),
  table: matcher('table dinner lunch breakfast restaurant reservation'),
  room: matcher('room hotel stay inn night'),
};
const numberWords: Record<string, number> = { one: 1, a: 1, an: 1, another: 1, two: 2, three: 3, four: 4, five: 5, six: 6 };
const weekdays = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];

const extraWords = (extra: Extra) => matcher(`${extra.words ?? ''} ${fold(extra.name).split(/\s+/).filter((word) => word.length > 3).join(' ')}`);

/** The booking a request is about: by code, day, kind or business, else the soonest. */
function bookingFor(text: string, bookings: MyBooking[], now: Date, fits: (booking: MyBooking) => boolean = () => true): MyBooking | undefined {
  const tokens = tokensOf(text);
  const has = (test: ReturnType<typeof matcher>) => tokens.some(test);
  let found = bookings.filter((booking) => isUpcoming(booking, now.getTime()) && fits(booking)).sort((a, b) => a.startsAt - b.startsAt);
  const byCode = found.filter((booking) => tokens.some(({ plain }) => plain === fold(booking.code)));
  if (byCode.length) return byCode[0];
  const weekday = weekdays.findIndex((day) => tokens.some(({ plain }) => plain === day || plain === `${day}s`));
  const day = weekday >= 0 ? weekday : tokens.some(({ plain }) => plain === 'today' || plain === 'tonight') ? now.getDay() : tokens.some(({ plain }) => plain === 'tomorrow') ? (now.getDay() + 1) % 7 : -1;
  if (day >= 0) found = found.filter((booking) => new Date(booking.startsAt).getDay() === day);
  const kinds: BookingKind[] = [...(['flight', 'movie', 'table', 'room'] as const).filter((kind) => has(words[kind])), ...(has(words.tickets) ? ['flight', 'movie'] as const : [])];
  if (kinds.length) found = found.filter((booking) => kinds.includes(booking.kind));
  const named = found.filter((booking) => tokens.some(({ plain }) => plain.length > 3 && fold(booking.businessName).split(/\s+/).includes(plain)));
  if (named.length) found = named;
  return found[0];
}

export function bookingAskIn(text: string, bookings: MyBooking[], now: Date): BookingAsk | undefined {
  const tokens = tokensOf(text);
  const has = (test: ReturnType<typeof matcher>) => tokens.some(test);
  const upcoming = bookings.filter((booking) => isUpcoming(booking, now.getTime()));
  const mentionsBooking = has(words.mine) || upcoming.some((booking) => tokens.some(({ plain }) => plain === fold(booking.code)));
  if (has(words.cancel)) {
    if (!mentionsBooking && !has(words.flight) && !has(words.movie) && !has(words.room) && !has(words.table) && !has(words.tickets)) return undefined;
    return { kind: 'cancel', code: bookingFor(text, bookings, now)?.code };
  }
  const seatAsk = has(words.seat) && (has(words.move) || has(words.aisle) || has(words.window) || has(words.front) || has(words.back) || has(words.together) || has(words.extra) || /\bmove me\b/i.test(text));
  if (seatAsk && upcoming.some((booking) => booking.layout)) {
    const wish: SeatWish = has(words.aisle) ? 'aisle' : has(words.window) ? 'window' : has(words.extra) ? 'extra' : has(words.front) ? 'front' : has(words.back) ? 'back' : 'together';
    return { kind: 'seats', wish, code: bookingFor(text, bookings, now, (booking) => !!booking.layout)?.code };
  }
  const isRemove = has(words.remove);
  if ((has(words.add) || isRemove) && upcoming.length) {
    const withExtra = upcoming.flatMap((booking) => booking.menu.filter((extra) => tokens.some(extraWords(extra))).map((extra) => ({ booking, extra })));
    if (withExtra.length) {
      const booking = bookingFor(text, bookings, now, (item) => withExtra.some((pair) => pair.booking === item));
      const extra = withExtra.find((pair) => pair.booking === booking)?.extra;
      const said = tokens.map(({ plain }) => Number(plain) || numberWords[plain] || 0).find((value) => value > 0);
      return { kind: 'extra', code: booking?.code, extraID: extra?.id, count: Math.min(maxPerExtra, said ?? 1), remove: isRemove };
    }
  }
  if (has(words.list) && has(words.show) && !has(words.add)) return { kind: 'list' };
  return undefined;
}

/** What AI shows for a request: the exact change or cancel, with what it costs, waiting for the customer's tap. */
export type Proposal = {
  id: string; code: string; action: 'cancel' | 'change'; change?: Change; lines: Line[]; terms: Terms; madeAt: number;
  result?: 'confirmed' | 'declined' | 'stale';
};

/** Turns a request into a proposal, or says why it can't be done. Nothing changes until the customer confirms. */
export function proposalFor(ask: BookingAsk, bookings: MyBooking[], now: number, id: string): Proposal | Line {
  if (ask.kind === 'list') return { text: 'Here are your bookings.' };
  const booking = bookings.find((item) => item.code === ask.code);
  if (!booking) return { text: 'I couldn’t find an upcoming booking that matches. Open My bookings to see them all.' };
  if (ask.kind === 'cancel') {
    const terms = cancelTerms(booking, now);
    if (terms.problem) return { text: terms.problem, values: terms.problemValues };
    return { id, code: booking.code, action: 'cancel', lines: [{ text: 'Cancel {title}', values: { title: titleOf(booking) } }], terms, madeAt: now };
  }
  let change: Change;
  if (ask.kind === 'seats') {
    const seats = suggestSeats(booking, ask.wish);
    if (!seats) return { text: ask.wish === 'aisle' ? 'There are no aisle seats free next to each other for your group.' : 'There are no seats like that free right now.' };
    change = { seats };
  } else {
    if (!ask.extraID) return { text: 'That isn’t something {business} offers with this booking.', values: { business: booking.businessName } };
    const have = booking.extras.find((line) => line.id === ask.extraID)?.count ?? 0;
    if (ask.remove && !have) return { text: 'There’s none of that on this booking.' };
    change = { extras: changeExtra(booking.menu, booking.extras, ask.extraID, ask.remove ? -Math.min(have, ask.count) : ask.count) };
  }
  const terms = changeTerms(booking, change, now);
  if (terms.problem) return { text: terms.problem, values: terms.problemValues };
  const { after: _after, ...plain } = terms;
  return { id, code: booking.code, action: 'change', change, lines: changeLines(booking, change), terms: plain, madeAt: now };
}

export const isProposal = (value: Proposal | Line): value is Proposal => 'action' in value;
const sameTerms = (a: Terms, b: Terms) => a.feeCents === b.feeCents && a.payCents === b.payCents && a.refundCents === b.refundCents && !a.problem && !b.problem;

/** Whether a proposal can still be confirmed as shown. A different fee, or a booking that changed since, means asking again. */
export function stillHolds(proposal: Proposal, booking: MyBooking | undefined, now: number): boolean {
  if (proposal.result || !booking) return false;
  const terms = proposal.action === 'cancel' ? cancelTerms(booking, now) : changeTerms(booking, proposal.change!, now);
  const lines = proposal.action === 'cancel' ? proposal.lines : changeLines(booking, proposal.change!);
  return sameTerms(terms, proposal.terms) && JSON.stringify(lines) === JSON.stringify(proposal.lines);
}

/** The customer's bookings on this phone, the proposals waiting for their tap, and what each business was told. */
export class Bookings {
  list: MyBooking[] = [];
  inbox: InboxEntry[] = [];
  proposals: Proposal[] = [];
  private readonly changed: () => void;
  private readonly now: () => number;
  /** Bookings kept somewhere else, such as movies booked with a friend in a chat. */
  private readonly elsewhere: () => MyBooking[];
  /** Does a confirmed change or cancel to a booking kept elsewhere. Returns whether it went through. */
  private readonly applyElsewhere: (booking: MyBooking, proposal: Proposal) => boolean;
  private counter = 0;

  constructor(options: { changed: () => void; now?: () => number; elsewhere?: () => MyBooking[]; applyElsewhere?: (booking: MyBooking, proposal: Proposal) => boolean; customer?: () => string }) {
    this.changed = options.changed;
    this.now = options.now ?? Date.now;
    this.elsewhere = options.elsewhere ?? (() => []);
    this.applyElsewhere = options.applyElsewhere ?? (() => false);
    this.customer = options.customer ?? (() => 'You');
  }
  private readonly customer: () => string;

  restore(list: MyBooking[] = [], inbox: InboxEntry[] = []) { this.list = list; this.inbox = inbox; this.proposals = []; this.changed(); }

  /** Every booking, soonest first, with cancelled and past ones last. */
  get all(): MyBooking[] {
    const now = this.now();
    return [...this.list, ...this.elsewhere()].sort((a, b) => Number(!isUpcoming(a, now)) - Number(!isUpcoming(b, now)) || (isUpcoming(a, now) ? a.startsAt - b.startsAt : b.startsAt - a.startsAt));
  }
  find(code: string) { return this.all.find((booking) => booking.code === code); }

  /** A booking already on a business's records, such as a sample one. The business isn't told again. */
  keep(booking: MyBooking) {
    if (this.list.some((item) => item.code === booking.code)) return;
    this.list = [...this.list, booking];
    this.changed();
  }
  /** A new booking, made after the customer's yes in a business's chat. */
  add(booking: MyBooking) {
    this.list = [...this.list.filter((item) => item.code !== booking.code), booking];
    this.inbox = [...this.inbox, inboxEntry(booking, 'booked', this.customer(), booking.bookedAt, [...booking.seats.length ? [{ text: 'Seats {seats}', values: { seats: booking.seats.join(', ') } }] : [], ...changeLines({ ...booking, extras: [] }, { extras: booking.extras })])];
    this.changed();
  }

  /** The owner said yes to a room request: it's booked, and paid now. */
  confirmRequest(code: string, cents: number, at = this.now()) {
    this.list = this.list.map((item) => (item.code === code && item.isRequest
      ? { ...item, isRequest: undefined, paidCents: cents, history: [...item.history, { text: 'Confirmed by the hotel', at, ...(cents && { chargeCents: cents }) }] } : item));
    this.changed();
  }
  /** The owner said no, or the customer took it back. Nothing was paid, so nothing is refunded. */
  declineRequest(code: string, text = 'The hotel couldn’t take it', at = this.now()) {
    this.list = this.list.map((item) => (item.code === code && item.isRequest
      ? { ...item, isRequest: undefined, status: 'cancelled' as const, history: [...item.history, { text, at }] } : item));
    this.changed();
  }

  /** Shows what a change or cancel will do. Nothing happens until `confirm`. */
  propose(code: string, action: 'cancel' | Change): Proposal | Line {
    const booking = this.find(code);
    if (!booking) return { text: 'That booking isn’t on this phone.' };
    const ask: BookingAsk = action === 'cancel' ? { kind: 'cancel', code } : { kind: 'extra', code, count: 0, remove: false };
    const id = `p${++this.counter}-${this.now()}`;
    const made = action === 'cancel' ? proposalFor(ask, this.all, this.now(), id) : this.changeProposal(booking, action, id);
    if (isProposal(made)) { this.proposals = [...this.proposals.filter((item) => item.result || item.code !== code), made]; this.changed(); }
    return made;
  }
  /** From a request to Huddle AI. */
  proposeFromAsk(ask: BookingAsk): Proposal | Line {
    const made = proposalFor(ask, this.all, this.now(), `p${++this.counter}-${this.now()}`);
    if (isProposal(made)) { this.proposals = [...this.proposals.filter((item) => item.result || item.code !== made.code), made]; this.changed(); }
    return made;
  }
  private changeProposal(booking: MyBooking, change: Change, id: string): Proposal | Line {
    const terms = changeTerms(booking, change, this.now());
    if (terms.problem) return { text: terms.problem, values: terms.problemValues };
    const { after: _after, ...plain } = terms;
    return { id, code: booking.code, action: 'change', change, lines: changeLines(booking, change), terms: plain, madeAt: this.now() };
  }

  proposal(id: string) { return this.proposals.find((item) => item.id === id); }
  canConfirm(id: string) { const proposal = this.proposal(id); return !!proposal && stillHolds(proposal, this.find(proposal.code), this.now()); }

  /** The customer's tap. Returns what went wrong, if anything. */
  confirm(id: string): Line | undefined {
    const proposal = this.proposal(id);
    if (!proposal || proposal.result) return { text: 'This was already answered.' };
    const booking = this.find(proposal.code);
    const now = this.now();
    if (!stillHolds(proposal, booking, now)) {
      this.finish(id, 'stale');
      return { text: 'The fee or the booking changed since this was shown, so nothing was changed. Ask again to see the latest.' };
    }
    const terms = proposal.terms;
    if (booking!.group) {
      if (!this.applyElsewhere(booking!, proposal)) return { text: 'Only the person who paid can change or cancel these tickets.' };
    } else {
      const updated = proposal.action === 'cancel' ? withCancel(booking!, terms, now) : withChange(booking!, proposal.change!, terms, now);
      this.list = this.list.map((item) => (item.code === booking!.code ? updated : item));
    }
    this.inbox = [...this.inbox, inboxEntry(booking!, proposal.action === 'cancel' ? 'cancelled' : 'changed', this.customer(), now, proposal.action === 'cancel' ? [] : proposal.lines, terms)];
    this.finish(id, 'confirmed');
    return undefined;
  }

  decline(id: string) { this.finish(id, 'declined'); }
  private finish(id: string, result: Proposal['result']) { this.proposals = this.proposals.map((item) => (item.id === id && !item.result ? { ...item, result } : item)); this.changed(); }

  /** What one business has been told. */
  inboxFor(businessID: string) { return this.inbox.filter((entry) => entry.businessID === businessID); }
}
