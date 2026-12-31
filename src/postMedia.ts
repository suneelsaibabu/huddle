// Photos and videos in a person's own Status posts. They're copied into the app, so they still show after a restart.
import { File, Paths } from 'expo-file-system';
import { launchCameraAsync, launchImageLibraryAsync, requestCameraPermissionsAsync } from 'expo-image-picker';
import { Platform } from 'react-native';
import { statusVideoSeconds } from './core/ads.ts';
import { makeID } from './core/room.ts';
import { askPermission } from './permission.ts';

/** How a video plays in Status: from `start` to `end` seconds, with a look over it, and maybe without its sound. */
export type VideoEdit = { start?: number; end?: number; look?: import('./core/photoLooks.ts').LookId; muted?: boolean };
/** `file` is a name in the app's folder on a phone, or the picked address on the web. */
export type Media = { kind: 'image' | 'video'; file: string; /** A video's trim, look and sound. A photo's edits are in its pixels. */ edit?: VideoEdit };

const isWeb = Platform.OS === 'web';
const fileFor = (name: string) => new File(Paths.document, name);

/** The app's folder can move after an update, so only the name is saved. */
export const mediaURI = (media: Media) => (isWeb || media.file.includes(':') ? media.file : fileFor(media.file).uri);

/**
 * Lets the person pick one photo or video, or take one with the camera. Returns nothing if they change their mind. A long
 * video is fine, as in Instagram: the editor keeps a minute of it, which can be moved with Trim.
 */
/** Longer videos are too big to keep on the phone for a status. */
const longestPickedSeconds = 10 * 60;

export async function pickMedia(fromCamera = false): Promise<Media | { problem: string } | undefined> {
  const problem = { problem: 'Couldn’t open that. Try another photo or video.' };
  try {
    if (fromCamera && !isWeb && !(await askPermission(requestCameraPermissionsAsync))) return { problem: 'Huddle can’t use the camera. Turn it on in Settings → Huddle → Camera.' };
    const options = { mediaTypes: ['images', 'videos'] as ('images' | 'videos')[], quality: 0.8 };
    // The camera stops at a minute; a video from the gallery can be any length and is trimmed after.
    const { assets } = await (fromCamera ? launchCameraAsync({ ...options, videoMaxDuration: statusVideoSeconds }) : launchImageLibraryAsync(options));
    if (!assets?.length) return undefined;
    const [{ uri, type, duration }] = assets;
    const kind = type === 'video' ? 'video' : 'image';
    if (kind === 'video') {
      // Phones give milliseconds, browsers give seconds.
      const seconds = (duration ?? 0) / (isWeb ? 1 : 1000);
      if (seconds > longestPickedSeconds) return { problem: 'Pick a video of 10 minutes or less.' };
    }
    if (isWeb) return { kind, file: uri };
    const name = `post-${makeID()}${uri.match(/\.\w+$/)?.[0] ?? (kind === 'video' ? '.mp4' : '.jpg')}`;
    await new File(uri).copy(fileFor(name));
    return { kind, file: name };
  } catch {
    return problem;
  }
}

/** Keeps an edited photo's bytes in the app's folder, in place of the picked one. */
export async function keepEditedPhoto(media: Media, bytes: Uint8Array): Promise<Media> {
  if (isWeb) return media;
  const name = `post-${makeID()}.jpg`;
  await fileFor(name).write(bytes);
  deleteMedia(media);
  return { kind: 'image', file: name };
}
/** Keeps a photo made by cropping or turning, from the phone's cache, in the app's folder in place of the one before. */
export async function keepPhotoFile(media: Media, uri: string): Promise<Media> {
  if (isWeb) return { kind: 'image', file: uri };
  const name = `post-${makeID()}.jpg`;
  await new File(uri).copy(fileFor(name));
  deleteMedia(media);
  return { kind: 'image', file: name };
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

/** Whether the profile picture's file is still on this phone (a new install or phone starts without it). */
export const hasPhotoFile = (file: string) => { try { return isWeb || file.includes(':') || fileFor(file).exists; } catch { return false; } };
/** Saves a picture from Huddle's server as the profile picture's file, and answers its name. */
export async function savePhotoFrom(url: string, headers: Record<string, string>) {
  const response = await fetch(url, { headers });
  if (!response.ok) return undefined;
  const name = `profile-${makeID()}.jpg`;
  fileFor(name).write(new Uint8Array(await response.arrayBuffer()));
  return name;
}

/** Where a saved profile picture is now. */
export const photoURI = (file: string) => (isWeb || file.includes(':') ? file : fileFor(file).uri);
export function deletePhoto(file: string) {
  if (isWeb || file.includes(':')) return;
  try { fileFor(file).delete(); } catch { /* already gone */ }
}
