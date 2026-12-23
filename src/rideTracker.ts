// Shares how far the rider has left, only after they tap Share and only until they arrive or stop.
// Friends get the distance and time left. The phone's coordinates are never sent.
import * as Location from 'expo-location';
import type { RideCard } from './core/room.ts';
import type { ChatSession } from './core/session.ts';

const updateEvery = 15_000;
const arrivedWithinMiles = 0.15;
const longestRide = 3 * 3_600_000;
/** A rough city speed, for the time left. */
const milesPerHour = 25;

const running = new Map<string, () => void>();

/** Returns what went wrong, or nothing once sharing has started. */
export async function startTracking(session: ChatSession, card: RideCard): Promise<string | undefined> {
  if (running.has(card.id)) return undefined;
  try {
    return session.isDemo ? await playSample(session, card) : await followPhone(session, card);
  } catch {
    end(session, card.id, false);
    return "Couldn't get your location. Check that it's turned on, then try again.";
  }
}

export function end(session: ChatSession, cardID: string, arrived: boolean) {
  running.get(cardID)?.();
  running.delete(cardID);
  void session.perform({ type: 'endTracking', cardID, arrived });
}

/** Used when leaving a room or signing out. */
export function stopTrackingIn(session: ChatSession) {
  for (const card of session.room.cards) if (running.has(card.id)) end(session, card.id, false);
}

async function playSample(session: ChatSession, card: RideCard): Promise<undefined> {
  const [miles, steps] = [4.2, 10];
  let step = 0;
  const report = () => ({ progress: step / steps, milesLeft: miles * (1 - step / steps), minutesLeft: Math.round(12 * (1 - step / steps)) });
  await session.perform({ type: 'startTracking', cardID: card.id, ...report() });
  const timer = setInterval(() => {
    step++;
    if (step >= steps) end(session, card.id, true);
    else void session.perform({ type: 'trackRide', cardID: card.id, ...report() });
  }, 1200);
  running.set(card.id, () => clearInterval(timer));
}

async function followPhone(session: ChatSession, card: RideCard): Promise<string | undefined> {
  const permission = await Location.requestForegroundPermissionsAsync();
  if (!permission.granted) return 'Huddle needs your location to share this ride. You can allow it in your phone settings.';
  const [destination] = await Location.geocodeAsync(card.dropoff);
  if (!destination) return "Couldn't find that drop-off on the map. A full street address works best.";

  const start = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
  const total = Math.max(milesBetween(start.coords, destination), arrivedWithinMiles);
  const report = (milesLeft: number) => ({ progress: 1 - milesLeft / total, milesLeft, minutesLeft: Math.ceil((milesLeft / milesPerHour) * 60) });
  if (!(await session.perform({ type: 'startTracking', cardID: card.id, ...report(total) }))) return "Couldn't start sharing. Check your connection.";

  let isOver = false;
  let lastSent = Date.now();
  let watch: Location.LocationSubscription | undefined;
  const timer = setTimeout(() => end(session, card.id, false), longestRide);
  running.set(card.id, () => { isOver = true; clearTimeout(timer); watch?.remove(); });
  watch = await Location.watchPositionAsync({ accuracy: Location.Accuracy.Balanced, timeInterval: updateEvery, distanceInterval: 50 }, ({ coords }) => {
    if (isOver) return;
    const milesLeft = milesBetween(coords, destination);
    if (milesLeft <= arrivedWithinMiles) return end(session, card.id, true);
    if (Date.now() - lastSent < updateEvery) return;
    lastSent = Date.now();
    void session.perform({ type: 'trackRide', cardID: card.id, ...report(milesLeft) });
  });
  if (isOver) watch.remove();
  return undefined;
}

type Point = { latitude: number; longitude: number };

/** Straight-line miles. Roads are longer, so times are rough. */
function milesBetween(a: Point, b: Point): number {
  const radians = (degrees: number) => (degrees * Math.PI) / 180;
  const h = Math.sin(radians(b.latitude - a.latitude) / 2) ** 2
    + Math.cos(radians(a.latitude)) * Math.cos(radians(b.latitude)) * Math.sin(radians(b.longitude - a.longitude) / 2) ** 2;
  return 2 * 3958.8 * Math.asin(Math.min(1, Math.sqrt(h)));
}
