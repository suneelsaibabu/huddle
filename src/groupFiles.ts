// Documents in group chats: picking one to share, such as flight details, and opening one someone shared.
import * as DocumentPicker from 'expo-document-picker';
import { File, Paths } from 'expo-file-system';
import { Share } from 'react-native';

/** About 3 MB, which the server takes. */
const mostBytes = 3_000_000;
/** Any document can be shared, but not apps or scripts that could run on someone's phone or computer. */
const notAllowed = /\.(exe|msi|bat|cmd|com|scr|ps1|sh|apk|ipa|app|dmg|pkg|jar|vbs|js)$/i;

/** Lets the person pick any document. Nothing if they change their mind. */
export async function pickGroupFile(): Promise<{ name: string; data: string } | { problem: string } | undefined> {
  try {
    const result = await DocumentPicker.getDocumentAsync({ type: '*/*', copyToCacheDirectory: true, multiple: false });
    if (result.canceled || !result.assets?.length) return undefined;
    const [asset] = result.assets;
    if (notAllowed.test(asset.name)) return { problem: 'Apps and scripts can’t be shared. Share a document instead.' };
    // A picture sent as a document opens in the photo editor first, so it can be drawn on or highlighted.
    if (/\.(jpe?g|png|heic|heif|webp)$/i.test(asset.name) || asset.mimeType?.startsWith('image/')) {
      const { editPhoto } = await import('./screens/PhotoEditor.tsx');
      const edited = await editPhoto(asset.uri);
      if (!edited) return undefined;
      if (edited !== asset.uri) {
        const data = await new File(edited).base64();
        if (data.length * 0.75 > mostBytes) return { problem: 'That file is too big. Pick one under 3 MB.' };
        return { name: asset.name.replace(/\.[^.]+$/, '') + '.jpg', data };
      }
    }
    if ((asset.size ?? 0) > mostBytes) return { problem: 'That file is too big. Pick one under 3 MB.' };
    const data = await new File(asset.uri).base64();
    if (data.length * 0.75 > mostBytes) return { problem: 'That file is too big. Pick one under 3 MB.' };
    return { name: asset.name, data };
  } catch (error) {
    return { problem: error instanceof Error && error.message ? error.message : 'Couldn’t open that file. Try another one.' };
  }
}

/** Saves a shared document on the phone and opens it, where it can be viewed, saved or sent on. */
export async function openGroupFile(name: string, data: string): Promise<string | undefined> {
  try {
    const file = new File(Paths.cache, name.replace(/[\\/:*?"<>|]/g, '_'));
    file.create({ overwrite: true });
    file.write(data, { encoding: 'base64' });
    await Share.share({ url: file.uri });
    return undefined;
  } catch {
    return 'Couldn’t open the file. Try again.';
  }
}

export const sizeText = (bytes: number) => (bytes < 1_000_000 ? `${Math.max(1, Math.round(bytes / 1000))} KB` : `${(bytes / 1_000_000).toFixed(1)} MB`);
