import { launchCameraAsync, launchImageLibraryAsync, requestCameraPermissionsAsync } from 'expo-image-picker';
import { Image } from 'react-native';

const sizeOf = (uri: string) => new Promise<{ width: number; height: number }>((done, fail) => Image.getSize(uri, (width, height) => done({ width, height }), fail));

/**
 * Lets a business pick its logo, or a location's own picture, from the phone. Returns nothing if they change their mind.
 * Test version: the picture stays on this phone. A real one is uploaded to Huddle's server so customers see it.
 */
export async function pickPicture(): Promise<{ uri: string } | { problem: string } | undefined> {
  try {
    const { assets } = await launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: [1, 1], quality: 0.8 });
    if (!assets?.length) return undefined;
    const [{ uri, type }] = assets;
    return type && type !== 'image' ? { problem: 'Couldn’t open that picture. Try another one.' } : { uri };
  } catch {
    return { problem: 'Couldn’t open that picture. Try another one.' };
  }
}

/** An ad's photo: square, 600 px and about 100 KB, saved again as a new JPEG so where it was taken is left out. */
export async function pickAdPhoto(): Promise<{ image: string } | { problem: string } | undefined> {
  try {
    const { assets } = await launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: [1, 1], quality: 1, exif: false });
    if (!assets?.length) return undefined;
    const [{ uri, width, type }] = assets;
    if (type && type !== 'image') return { problem: 'Couldn’t open that picture. Try another one.' };
    const { manipulateAsync, SaveFormat } = await import('expo-image-manipulator');
    for (const [size, compress] of [[600, 0.7], [600, 0.5], [480, 0.45]] as const) {
      const made = await manipulateAsync(uri, width > size ? [{ resize: { width: size } }] : [], { compress, format: SaveFormat.JPEG, base64: true });
      if (made.base64 && made.base64.length <= adPhotoLength) return { image: made.base64 };
    }
    return { problem: 'That picture is too large. Try another one.' };
  } catch {
    return { problem: 'Couldn’t open that picture. Try another one.' };
  }
}
/** A photo of a seating floor plan, big enough for AI to read its seats: up to 1600 px and about 350 KB. */
export async function pickPlanPhoto(): Promise<{ image: string } | { problem: string } | undefined> {
  try {
    const { assets } = await launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1, exif: false });
    if (!assets?.length) return undefined;
    const [{ uri, width, height }] = assets;
    const { manipulateAsync, SaveFormat } = await import('expo-image-manipulator');
    const longest = Math.max(width, height);
    for (const [size, compress] of [[1600, 0.7], [1600, 0.5], [1300, 0.5]] as const) {
      const resize = longest > size ? [{ resize: width >= height ? { width: size } : { height: size } }] : [];
      const made = await manipulateAsync(uri, resize, { compress, format: SaveFormat.JPEG, base64: true });
      if (made.base64 && made.base64.length <= 470_000) return { image: made.base64 };
    }
    return { problem: 'That picture is too large. Try a screenshot of the plan.' };
  } catch {
    return { problem: 'Couldn’t open that picture. Try another one.' };
  }
}

/** A floor plan as a document: a PDF up to about 4 MB, or a picture file, picked from Files. */
export async function pickPlanFile(): Promise<{ image: string } | { problem: string } | undefined> {
  try {
    const DocumentPicker = await import('expo-document-picker');
    const result = await DocumentPicker.getDocumentAsync({ type: ['application/pdf', 'image/*'], copyToCacheDirectory: true, multiple: false });
    if (result.canceled || !result.assets?.length) return undefined;
    const [asset] = result.assets;
    const isPDF = asset.mimeType === 'application/pdf' || /\.pdf$/i.test(asset.name);
    if (!isPDF) {
      const { manipulateAsync, SaveFormat } = await import('expo-image-manipulator');
      for (const [size, compress] of [[1600, 0.7], [1300, 0.5]] as const) {
        const made = await manipulateAsync(asset.uri, [{ resize: { width: size } }], { compress, format: SaveFormat.JPEG, base64: true });
        if (made.base64 && made.base64.length <= 470_000) return { image: made.base64 };
      }
      return { problem: 'That picture is too large. Try a screenshot of the plan.' };
    }
    if ((asset.size ?? 0) > 4_400_000) return { problem: 'That PDF is too big. Pick one under 4 MB, or a screenshot of the plan.' };
    const { File } = await import('expo-file-system');
    return { image: await new File(asset.uri).base64() };
  } catch {
    return { problem: 'Couldn’t open that file. Try another one.' };
  }
}

/** A business's logo made small to publish with its page: 256 px and at most about 60 KB of base64. */
export async function logoForUpload(uri: string): Promise<string | undefined> {
  try {
    const { manipulateAsync, SaveFormat } = await import('expo-image-manipulator');
    for (const compress of [0.7, 0.45]) {
      const made = await manipulateAsync(uri, [{ resize: { width: 256 } }], { compress, format: SaveFormat.JPEG, base64: true });
      if (made.base64 && made.base64.length <= 80_000) return made.base64;
    }
  } catch { /* published without it */ }
  return undefined;
}
/** The most an ad's photo can be, as base64 text (about 150 KB). */
export const adPhotoLength = 200_000;

/** A photo for a friend, made small enough to send in one chat message: at most 1080 px wide, as other chat apps do. */
export async function pickChatPhoto(): Promise<{ image: string; width: number; height: number } | { problem: string } | undefined> {
  try {
    const { assets } = await launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1, exif: false });
    if (!assets?.length) return undefined;
    // Huddle's photo editor opens first: filters, adjustments and crop. Cancel sends nothing.
    const { editPhoto } = await import('./screens/PhotoEditor.tsx');
    const edited = await editPhoto(assets[0]!.uri);
    if (!edited) return undefined;
    const { uri, width, height } = edited === assets[0]!.uri ? assets[0]! : { uri: edited, ...(await sizeOf(edited)) };
    const { manipulateAsync, SaveFormat } = await import('expo-image-manipulator');
    const scale = Math.min(1, 1080 / Math.max(width, height));
    for (const [shrink, compress] of [[scale, 0.6], [scale * 0.7, 0.45], [scale * 0.5, 0.35]]) {
      const made = await manipulateAsync(uri, shrink < 1 ? [{ resize: { width: Math.round(width * shrink) } }] : [], { compress, format: SaveFormat.JPEG, base64: true });
      if (made.base64 && made.base64.length <= 380_000) return { image: made.base64, width: made.width, height: made.height };
    }
    return { problem: 'That picture is too large to send. Try another one.' };
  } catch {
    return { problem: 'Couldn’t open that picture. Try another one.' };
  }
}

/**
 * A dating photo: cropped to portrait (4:5), at most 1080 px wide and about 150 KB, so it loads fast on mobile data.
 * Saving it again as a new JPEG leaves out where it was taken (GPS) and the other camera details.
 */
export async function pickDatingPhoto(): Promise<{ image: string } | { problem: string } | undefined> {
  try {
    const { assets } = await launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: [4, 5], quality: 1, exif: false });
    if (!assets?.length) return undefined;
    const [{ uri, width, type }] = assets;
    if (type && type !== 'image') return { problem: 'Couldn’t open that picture. Try another one.' };
    const { manipulateAsync, SaveFormat } = await import('expo-image-manipulator');
    const scale = Math.min(1, 1080 / width);
    for (const [shrink, compress] of [[scale, 0.7], [scale, 0.55], [scale * 0.8, 0.5], [scale * 0.6, 0.45]]) {
      const made = await manipulateAsync(uri, shrink < 1 ? [{ resize: { width: Math.round(width * shrink) } }] : [], { compress, format: SaveFormat.JPEG, base64: true });
      if (made.base64 && made.base64.length <= 280_000) return { image: made.base64 };
    }
    return { problem: 'That picture is too large. Try another one.' };
  } catch {
    return { problem: 'Couldn’t open that picture. Try another one.' };
  }
}

/** A photo of a bill, from the camera or the phone's photos, big enough for AI to read: up to 1600 px, about 1 MB. */
export async function pickBillPhoto(from: 'camera' | 'photos'): Promise<{ image: string } | { problem: string } | undefined> {
  try {
    if (from === 'camera' && !(await requestCameraPermissionsAsync()).granted) return { problem: 'Huddle needs the camera to take a photo of the bill. You can turn it on in Settings.' };
    const { assets } = from === 'camera' ? await launchCameraAsync({ mediaTypes: ['images'], quality: 0.9, exif: false }) : await launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1, exif: false });
    if (!assets?.length) return undefined;
    const [{ uri, width, height }] = assets;
    const { manipulateAsync, SaveFormat } = await import('expo-image-manipulator');
    const longest = Math.max(width, height);
    for (const [size, compress] of [[1600, 0.7], [1600, 0.5], [1200, 0.5]] as const) {
      const resize = longest > size ? [{ resize: width >= height ? { width: size } : { height: size } }] : [];
      const made = await manipulateAsync(uri, resize, { compress, format: SaveFormat.JPEG, base64: true });
      if (made.base64 && made.base64.length <= 1_400_000) return { image: made.base64 };
    }
    return { problem: 'That picture is too large. Try another one.' };
  } catch {
    return { problem: 'Couldn’t open that picture. Try another one.' };
  }
}
