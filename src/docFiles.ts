// Picking a Word, Excel, CSV or text file to send, and saving a shared doc back out as a file.
import * as DocumentPicker from 'expo-document-picker';
import { File, Paths } from 'expo-file-system';
import { Platform } from 'react-native';
import type { DocContent } from './core/docs.ts';
import { contentFromFile, fileFor, fileTypes } from './core/officeFiles.ts';

const isWeb = Platform.OS === 'web';
const mostBytes = 10_000_000;

/** Lets the person pick a file. Nothing if they change their mind. */
export async function pickDocFile(): Promise<{ doc: DocContent; fileName: string } | { problem: string } | undefined> {
  try {
    // Phones don't always know a file's type, so any file can be picked and its name decides.
    const result = await DocumentPicker.getDocumentAsync({ type: isWeb ? [...fileTypes, '.docx', '.xlsx', '.csv', '.txt', '.md'] : '*/*', copyToCacheDirectory: true, multiple: false });
    if (result.canceled || !result.assets?.length) return undefined;
    const [asset] = result.assets;
    if ((asset.size ?? 0) > mostBytes) return { problem: 'That file is too big. Pick one under 10 MB.' };
    const bytes = isWeb
      ? new Uint8Array(await (asset.file ? asset.file.arrayBuffer() : (await fetch(asset.uri)).arrayBuffer()))
      : await new File(asset.uri).bytes();
    if (bytes.length > mostBytes) return { problem: 'That file is too big. Pick one under 10 MB.' };
    return { doc: contentFromFile(asset.name, bytes), fileName: asset.name };
  } catch (error) {
    return { problem: error instanceof Error && error.message ? error.message : 'Couldn’t open that file. Try another one.' };
  }
}

/** Saves the doc as a Word or Excel file: the web downloads it, a phone opens it in another app. Returns a problem, if any. */
export async function saveDocFile(content: DocContent): Promise<string | undefined> {
  const { name, bytes, mimeType } = fileFor(content);
  try {
    if (isWeb) {
      const link = document.createElement('a');
      link.href = URL.createObjectURL(new Blob([bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer], { type: mimeType }));
      link.download = name;
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
      return undefined;
    }
    const file = new File(Paths.cache, name);
    file.create({ overwrite: true });
    file.write(bytes);
    // Opens Quick Look on iPhone, or an app that reads the file on Android.
    const open = (file as unknown as { preview?: (options: { title: string }) => Promise<void> }).preview;
    if (!open) return 'This phone can’t open the file from Huddle yet.';
    await open.call(file, { title: content.title });
    return undefined;
  } catch {
    return 'Couldn’t open the file. Try again.';
  }
}
