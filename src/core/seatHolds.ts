// Who has which seat on one show or trip, right now. Picked seats are held for a few minutes while the customer pays,
// so two people can't book the same seat. The same rules run on Huddle's server and, with no server, on the phone.

export const holdMinutes = 8;
export const holdMs = holdMinutes * 60_000;
export const maxSeatsAtOnce = 10;

export type SeatBook = { taken: Map<string, string>; holds: Map<string, { by: string; until: number }> };
/** What one person sees: seats gone to others, and their own held seats with when the hold ends. */
export type SeatView = { taken: string[]; mine: string[]; until?: number; booked: string[] };

export const newBook = (): SeatBook => ({ taken: new Map(), holds: new Map() });

const dropExpired = (book: SeatBook, now: number) => {
  for (const [seat, hold] of book.holds) if (hold.until <= now) book.holds.delete(seat);
};

export function viewFor(book: SeatBook, by: string, now: number): SeatView {
  dropExpired(book, now);
  const taken = new Set([...book.taken.keys()].filter((seat) => book.taken.get(seat) !== by));
  const mine: string[] = [];
  let until: number | undefined;
  for (const [seat, hold] of book.holds) {
    if (hold.by === by) { mine.push(seat); until = Math.min(until ?? Infinity, hold.until); } else taken.add(seat);
  }
  const booked = [...book.taken.keys()].filter((seat) => book.taken.get(seat) === by);
  return { taken: [...taken].sort(), mine: mine.sort(), until, booked: booked.sort() };
}

/** Holds exactly these seats for this person, letting go of any others they held. Nothing changes if any seat is someone else's. */
export function hold(book: SeatBook, seats: string[], by: string, now: number): { ok: true; view: SeatView } | { ok: false; gone: string[]; view: SeatView } {
  dropExpired(book, now);
  const wanted = [...new Set(seats)].slice(0, maxSeatsAtOnce);
  const gone = wanted.filter((seat) => book.taken.has(seat) || (book.holds.has(seat) && book.holds.get(seat)!.by !== by));
  if (gone.length) return { ok: false, gone, view: viewFor(book, by, now) };
  release(book, by);
  const until = now + holdMs;
  for (const seat of wanted) book.holds.set(seat, { by, until });
  return { ok: true, view: viewFor(book, by, now) };
}

export function release(book: SeatBook, by: string): void {
  for (const [seat, item] of book.holds) if (item.by === by) book.holds.delete(seat);
}

/** Books the seats this person holds. Only held seats can be booked, so a hold that ran out must be made again. */
export function confirm(book: SeatBook, by: string, now: number): { ok: true; seats: string[] } | { ok: false } {
  dropExpired(book, now);
  const seats = [...book.holds].filter(([, item]) => item.by === by).map(([seat]) => seat);
  if (!seats.length) return { ok: false };
  for (const seat of seats) { book.holds.delete(seat); book.taken.set(seat, by); }
  return { ok: true, seats: seats.sort() };
}

/** A show's or trip's key, such as "grand/screen-1/2026-12-24T19:00". Letters, numbers and a few marks only. */
export const isSeatKey = (key: string) => /^[A-Za-z0-9:_.\-/]{3,120}$/.test(key);
export const isSeatName = (seat: unknown): seat is string => typeof seat === 'string' && /^[A-Z0-9]{1,8}$/.test(seat);
export const isPerson = (by: unknown): by is string => typeof by === 'string' && /^[A-Za-z0-9_-]{6,64}$/.test(by);
