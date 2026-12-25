import * as Location from 'expo-location';

/** Where the phone is, to about a kilometer, which is enough to find places nearby. Nothing if the person doesn't allow it. */
export async function roughLocation(): Promise<{ latitude: number; longitude: number } | undefined> {
  try {
    if (!(await Location.requestForegroundPermissionsAsync()).granted) return undefined;
    const { coords } = await Location.getLastKnownPositionAsync({ maxAge: 10 * 60_000 }) ?? await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
    const round = (degrees: number) => Math.round(degrees * 100) / 100;
    return { latitude: round(coords.latitude), longitude: round(coords.longitude) };
  } catch {
    return undefined;
  }
}

export type RoughPlace = { city: string; region?: string; country?: string; postalCode?: string };
/** The city the phone is in, for searches like "movies near me". Nothing finer than the city and postal code leaves the phone. */
// The city found is kept for 10 minutes, and a lookup already running is shared, so a search never waits for it twice.
let placeKept: { at: number; found: Promise<RoughPlace | undefined> } | undefined;
export function roughPlace(): Promise<RoughPlace | undefined> {
  if (placeKept && Date.now() - placeKept.at < 10 * 60_000) return placeKept.found;
  const found = findRoughPlace();
  placeKept = { at: Date.now(), found };
  void found.then((place) => { if (!place) placeKept = undefined; });
  return found;
}
async function findRoughPlace(): Promise<RoughPlace | undefined> {
  const at = await roughLocation();
  if (!at) return undefined;
  try {
    const [found] = await Location.reverseGeocodeAsync(at);
    if (!found?.city) return undefined;
    return { city: found.city, region: found.region ?? undefined, country: found.isoCountryCode ?? undefined, postalCode: found.postalCode ?? undefined };
  } catch {
    return undefined;
  }
}

export type Spot = { latitude: number; longitude: number; label?: string };
/** Where the phone is, to a few meters, with its street, for sending to a friend. Only when the person chooses to share it. */
export async function exactLocation(): Promise<Spot | undefined> {
  try {
    if (!(await Location.requestForegroundPermissionsAsync()).granted) return undefined;
    const { coords } = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
    return { latitude: coords.latitude, longitude: coords.longitude, label: await streetOf(coords) };
  } catch {
    return undefined;
  }
}
async function streetOf(at: { latitude: number; longitude: number }) {
  try {
    const [found] = await Location.reverseGeocodeAsync(at);
    if (!found) return undefined;
    return [found.name && found.name !== found.street ? found.name : [found.streetNumber, found.street].filter(Boolean).join(' '), found.city].filter(Boolean).join(', ') || undefined;
  } catch {
    return undefined;
  }
}
/**
 * Follows the phone while a live location is shared: each move of 20 meters or more, at most every 15 seconds.
 * It works while Huddle is open; the friend sees the last place it was sent from when it isn't.
 */
export async function watchLocation(moved: (spot: Spot) => void): Promise<() => void> {
  const watch = await Location.watchPositionAsync({ accuracy: Location.Accuracy.High, distanceInterval: 20, timeInterval: 15_000 },
    ({ coords }) => moved({ latitude: coords.latitude, longitude: coords.longitude }));
  return () => watch.remove();
}
