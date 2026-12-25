// Hotels: big ones through travel suppliers behind one interface, and small ones that run their rooms in Huddle.
// Huddle never keeps a supplier's rooms: it asks for them when someone searches, and asks again right before booking.

export type HotelOffer = { providerID: string; offerID: string; hotel: string; city: string; checkIn: string; nights: number; guests: number; cents: number };
/** What a supplier says just before booking: whether the room is still there, and its price now. */
export type Recheck = { isAvailable: boolean; cents: number };

/** Every hotel supplier works the same way to the app. */
export interface HotelProvider {
  id: string; name: string;
  /** Where it's used first. */ regions: 'worldwide' | 'IN';
  /** Needs Huddle's contract and key on the server before it's live. */ isLive: boolean;
  search(city: string, checkIn: string, nights: number, guests: number): Promise<HotelOffer[]>;
  recheck(offer: HotelOffer): Promise<Recheck>;
}

/** Not live until Huddle signs up and adds each key on the server. The server calls them, never the phone. */
const notYet = (id: string, name: string, regions: HotelProvider['regions']): HotelProvider => ({
  id, name, regions, isLive: false,
  search: async () => [],
  recheck: async () => ({ isAvailable: false, cents: 0 }),
});
export const hotelProviders: HotelProvider[] = [
  notYet('expedia-rapid', 'Expedia Rapid', 'worldwide'),
  notYet('hotelbeds', 'Hotelbeds', 'worldwide'),
  notYet('tbo', 'TBO', 'IN'),
];
/** India uses TBO first; elsewhere Expedia Rapid, then Hotelbeds. Only live ones are used. */
export const providersFor = (country: string, all = hotelProviders) =>
  [...all.filter((item) => item.regions === country), ...all.filter((item) => item.regions === 'worldwide')].filter((item) => item.isLive);

/** Checks the room again right before booking. A gone room or a new price stops the booking with a reason. */
export async function checkBeforeBooking(provider: HotelProvider, offer: HotelOffer): Promise<{ ok: true; cents: number } | { ok: false; problem: string; cents?: number }> {
  try {
    const now = await provider.recheck(offer);
    if (!now.isAvailable) return { ok: false, problem: 'That room was just taken. Pick another.' };
    if (now.cents !== offer.cents) return { ok: false, problem: 'The price changed to {price}. Check it before you book.', cents: now.cents };
    return { ok: true, cents: now.cents };
  } catch {
    return { ok: false, problem: 'Couldn’t reach the hotel. Try again.' };
  }
}

// Small hotels without a booking system: they say how many rooms are free each day, and confirm each request.

/** How many rooms the hotel has most days, and any day that's different, by YYYY-MM-DD. */
export type RoomCounts = { usual: number; byDay: Record<string, number> };
export const mostRooms = 200;
export const dayKey = (time: Date | number) => { const day = new Date(time); return `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}`; };
export const roomsOn = (rooms: RoomCounts, day: string) => rooms.byDay[day] ?? rooms.usual;
/** Rooms still free that day, after bookings and requests already in. */
export const roomsLeft = (rooms: RoomCounts, day: string, taken: number) => Math.max(0, roomsOn(rooms, day) - taken);
/** Sets one day, or the usual count. Days set back to the usual count are dropped. */
export function setRooms(rooms: RoomCounts, count: number, day?: string): RoomCounts {
  const value = Math.min(mostRooms, Math.max(0, Math.round(count)));
  if (!day) return { ...rooms, usual: value };
  const byDay = { ...rooms.byDay };
  if (value === rooms.usual) delete byDay[day]; else byDay[day] = value;
  return { ...rooms, byDay };
}
/** Rooms a booking needs: two guests to a room. */
export const roomsFor = (guests: number) => Math.max(1, Math.ceil(guests / 2));
