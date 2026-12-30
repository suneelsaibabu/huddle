// Opening a document sent in a chat, inside Huddle, as WhatsApp does: the phone's own viewer shows PDFs, Word, Excel,
// PowerPoint, text and pictures, with pages to scroll and zoom. Share saves it to Files or sends it to another app.
// A document opened once stays in the phone's cache, so it opens at once next time.
import { useEffect, useState } from 'react';
import { Platform, Pressable, Share, View } from 'react-native';
import { Modal } from '../ui/Modal.tsx';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { t } from '../core/language.ts';
import { AIWave } from '../ui/AIWave.tsx';
import { Icon } from '../ui/icons.tsx';
import { T, styles } from '../ui/kit.tsx';
import { color } from '../ui/theme.ts';

type Shown = { name: string; uri: string };
let show: ((file: Shown) => void) | undefined;

const fileSystem = () => require('expo-file-system') as typeof import('expo-file-system');
const safe = (text: string) => text.replace(/[\\/:*?"<>|\s]+/g, '_').slice(0, 100);
const fileOf = (key: string, name: string) => { const { File, Paths } = fileSystem(); return new File(Paths.cache, `doc-${safe(key)}-${safe(name)}`); };

/**
 * Opens a document in Huddle's viewer. `key` names it in the cache (its file id); `load` fetches its base64 only when
 * it isn't on the phone yet. Answers a problem to show, if any.
 */
export async function openFile(key: string, name: string, load: () => Promise<string>): Promise<string | undefined> {
  if (Platform.OS === 'web') return 'Documents open in the Huddle app on a phone.';
  try {
    const file = fileOf(key, name);
    if (!file.exists) {
      const data = await load();
      file.create({ overwrite: true });
      file.write(data, { encoding: 'base64' });
    }
    if (!show) return 'Couldn’t open the file. Try again.';
    show({ name, uri: file.uri });
    return undefined;
  } catch {
    return 'This document isn’t available anymore. Documents are kept for 60 days.';
  }
}

/** The viewer, kept ready at the app's top so any chat can open a document in it. */
export function FileViewerHost() {
  const [shown, setShown] = useState<Shown>();
  useEffect(() => {
    show = setShown;
    return () => { if (show === setShown) show = undefined; };
  }, []);
  if (!shown) return null;
  // A page sheet: drag down to close, as every sheet in Huddle.
  return (
    <Modal visible animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setShown(undefined)}>
      <SafeAreaProvider><Viewer file={shown} close={() => setShown(undefined)} /></SafeAreaProvider>
    </Modal>
  );
}

function Viewer({ file, close }: { file: Shown; close: () => void }) {
  const insets = useSafeAreaInsets();
  const [isLoading, setLoading] = useState(true);
  const [isBroken, setBroken] = useState(false);
  const { WebView } = require('react-native-webview') as typeof import('react-native-webview');
  const { Paths } = fileSystem();
  return (
    <View style={{ flex: 1, backgroundColor: color.black }}>
      <View style={[styles.row, { gap: 10, paddingHorizontal: 12, paddingTop: Math.max(insets.top, 10), paddingBottom: 10, borderBottomWidth: 1, borderColor: '#1F2024' }]}>
        <Pressable role="button" accessibilityLabel={t('Done')} hitSlop={10} onPress={close} style={{ paddingHorizontal: 6, paddingVertical: 6 }}>
          <T bold size={16} tone={color.accent}>{t('Done')}</T>
        </Pressable>
        <View style={[styles.row, { flex: 1, minWidth: 0, gap: 8, justifyContent: 'center' }]}>
          <FileBadge name={file.name} small />
          <T bold size={15} numberOfLines={1} style={{ flexShrink: 1 }}>{file.name}</T>
        </View>
        <Pressable role="button" accessibilityLabel={t('Share or save')} hitSlop={10} onPress={() => void Share.share({ url: file.uri }).catch(() => {})} style={{ padding: 6 }}>
          <Icon name="share" size={20} color={color.white} />
        </Pressable>
      </View>
      {isBroken ? (
        <View style={[styles.center, { flex: 1, gap: 12, padding: 30 }]}>
          <T size={15} tone={color.soft} style={{ textAlign: 'center' }}>{t('This phone can’t show this kind of file. Tap Share to open it in another app.')}</T>
        </View>
      ) : (
        <WebView source={{ uri: file.uri }} originWhitelist={['*']} allowFileAccess allowingReadAccessToURL={Paths.cache.uri}
          style={{ flex: 1, backgroundColor: '#FFFFFF' }} onLoadEnd={() => setLoading(false)} onError={() => { setLoading(false); setBroken(true); }} />
      )}
      {isLoading && !isBroken && (
        <View style={[styles.center, { position: 'absolute', left: 0, right: 0, top: 120, gap: 10 }]} pointerEvents="none">
          <AIWave size={6} tint={color.soft} />
          <T size={13} tone={color.soft}>{t('Opening…')}</T>
        </View>
      )}
    </View>
  );
}

/** A small colored square with the file's type, like PDF in red or DOC in blue. */
export function FileBadge({ name, small }: { name: string; small?: boolean }) {
  const type = (name.match(/\.([a-z0-9]{1,5})$/i)?.[1] ?? '').toLowerCase();
  const [label, tint] = type === 'pdf' ? ['PDF', '#E5484D'] : /^docx?$|^pages$|^rtf$/.test(type) ? ['DOC', '#3E7BFA'] : /^xlsx?$|^csv$|^numbers$/.test(type) ? ['XLS', '#30A46C']
    : /^pptx?$|^key$/.test(type) ? ['PPT', '#F76B15'] : /^(jpe?g|png|heic|gif)$/.test(type) ? ['IMG', '#8E4EC6'] : [type.toUpperCase().slice(0, 4) || 'FILE', '#6B6E76'];
  return (
    <View style={[styles.center, small ? { width: 30, height: 20, borderRadius: 5 } : { width: 40, height: 46, borderRadius: 8 }, { backgroundColor: tint }]}>
      <T bold size={small ? 9 : 11} tone="#FFFFFF">{label}</T>
    </View>
  );
}
