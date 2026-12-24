import { launchImageLibraryAsync } from 'expo-image-picker';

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
