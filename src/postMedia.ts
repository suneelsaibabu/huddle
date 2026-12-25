// Photos and videos in a person's own Status posts. They're copied into the app, so they still show after a restart.
import { File, Paths } from 'expo-file-system';
import { launchImageLibraryAsync } from 'expo-image-picker';
import { Platform } from 'react-native';
import { maxVideoSeconds } from './core/ads.ts';
import { makeID } from './core/room.ts';

/** `file` is a name in the app's folder on a phone, or the picked address on the web. */
export type Media = { kind: 'image' | 'video'; file: string };

const isWeb = Platform.OS === 'web';
const fileFor = (name: string) => new File(Paths.document, name);

/** The app's folder can move after an update, so only the name is saved. */
export const mediaURI = (media: Media) => (isWeb || media.file.includes(':') ? media.file : fileFor(media.file).uri);

/** Lets the person pick one photo, or a video of up to 30 seconds. Returns nothing if they change their mind. */
export async function pickMedia(): Promise<Media | { problem: string } | undefined> {
  const problem = { problem: 'Couldn’t open that. Try another photo or video.' };
  try {
    const { assets } = await launchImageLibraryAsync({ mediaTypes: ['images', 'videos'], quality: 0.8 });
    if (!assets?.length) return undefined;
    const [{ uri, type, duration }] = assets;
    const kind = type === 'video' ? 'video' : 'image';
    if (kind === 'video') {
      // Phones give milliseconds, browsers give seconds.
      const seconds = (duration ?? 0) / (isWeb ? 1 : 1000);
      if (seconds > maxVideoSeconds + 0.5) return { problem: 'Pick a video of 30 seconds or less.' };
    }
    if (isWeb) return { kind, file: uri };
    const name = `post-${makeID()}${uri.match(/\.\w+$/)?.[0] ?? (kind === 'video' ? '.mp4' : '.jpg')}`;
    await new File(uri).copy(fileFor(name));
    return { kind, file: name };
  } catch {
    return problem;
  }
}

export function deleteMedia(media: Media) {
  if (isWeb) return URL.revokeObjectURL(media.file);
  try {
    const file = fileFor(media.file);
    if (file.exists) file.delete();
  } catch {
    // A file that's already gone needs nothing more.
  }
}

/**
 * The person's own profile picture: picked, cropped square, and kept in the app's folder so it shows after a restart.
 * Returns the saved file's name, or nothing if they change their mind.
 */
export async function pickProfilePhoto(): Promise<{ file: string } | { problem: string } | undefined> {
  try {
    const { assets } = await launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: [1, 1], quality: 0.8 });
    if (!assets?.length) return undefined;
    const [{ uri }] = assets;
    if (isWeb) return { file: uri };
    const name = `profile-${makeID()}.jpg`;
    await new File(uri).copy(fileFor(name));
    return { file: name };
  } catch {
    return { problem: 'Couldn’t open that picture. Try another one.' };
  }
}

/** Where a saved profile picture is now. */
export const photoURI = (file: string) => (isWeb || file.includes(':') ? file : fileFor(file).uri);
export function deletePhoto(file: string) {
  if (isWeb || file.includes(':')) return;
  try { fileFor(file).delete(); } catch { /* already gone */ }
}
