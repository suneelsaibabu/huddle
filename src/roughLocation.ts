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
