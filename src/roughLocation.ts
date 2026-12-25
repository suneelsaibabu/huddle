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
