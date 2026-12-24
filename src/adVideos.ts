// The videos of ads. A business's own video is copied into the app, so it still plays after a restart.
import { File, Paths } from 'expo-file-system';
import { launchImageLibraryAsync } from 'expo-image-picker';
import { Platform } from 'react-native';
import { maxVideoSeconds, type Ad } from './core/ads.ts';

/** Phones give a number for a bundled file, the web gives its address. */
const samples: Record<string, number | string> = {
  airline: require('../assets/ads/airline.mp4'),
  restaurant: require('../assets/ads/restaurant.mp4'),
  store: require('../assets/ads/store.mp4'),
};
/** A still from each sample business's ad, shown beside its card. Businesses without their own use one of their kind. */
const stills = { travel: require('../assets/ads/airline.png'), food: require('../assets/ads/restaurant.png'), store: require('../assets/ads/store.png') };
const stillOf: Record<string, number> = {
  airline: stills.travel, hotel: stills.travel, inn: stills.travel,
  restaurant: stills.food, cafe: stills.food,
  store: stills.store, electronics: stills.store, books: stills.store,
};
export const pictureOf = (businessID: string): number | undefined => stillOf[businessID];

const isWeb = Platform.OS === 'web';
const fileFor = (name: string) => new File(Paths.document, name);

export const videoSource = (ad: Pick<Ad, 'video' | 'isMine'>) =>
  (!ad.video ? null : !ad.isMine ? samples[ad.video] : isWeb || ad.video.includes(':') ? ad.video : fileFor(ad.video).uri);

/** Returns the name to keep. The app's folder can move after an update, so the full address isn't saved. */
export async function keepVideo(uri: string, id: string): Promise<string> {
  if (isWeb) return uri;
  const name = `ad-${id}${uri.match(/\.\w+$/)?.[0] ?? '.mp4'}`;
  await new File(uri).copy(fileFor(name));
  return name;
}

/** A web page can't keep the video after it closes. */
export const wasKept = (video: string) => !isWeb && fileFor(video).exists;

export function deleteVideo(video: string) {
  if (isWeb) return URL.revokeObjectURL(video);
  const file = fileFor(video);
  if (file.exists) file.delete();
}

/** Lets the person pick one short video. Returns nothing if they change their mind. */
export async function pickVideo(): Promise<{ uri: string } | { problem: string } | undefined> {
  try {
    const { assets } = await launchImageLibraryAsync({ mediaTypes: ['videos'] });
    if (!assets?.length) return undefined;
    const [{ uri, type, duration }] = assets;
    // Phones give milliseconds, browsers give seconds.
    const seconds = (duration ?? 0) / (isWeb ? 1 : 1000);
    if ((type && type !== 'video') || !seconds) return { problem: 'Couldn’t open that video. Try another one.' };
    return seconds > maxVideoSeconds + 0.5 ? { problem: 'Pick a video of 30 seconds or less.' } : { uri };
  } catch {
    return { problem: 'Couldn’t open that video. Try another one.' };
  }
}
