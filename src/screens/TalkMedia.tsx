// Photos, 30-second clips and voice notes in a CineChat private chat. Each is checked by AI on Huddle's server before
// the other person sees it; the bytes are fetched only when shown, and kept on this phone while the app is open.
import { useEffect, useState } from 'react';
import { Image, Pressable, View } from 'react-native';
import { Modal } from '../ui/Modal.tsx';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useVideoPlayer, VideoView } from 'expo-video';
import { t } from '../core/language.ts';
import type { TalkMedia } from '../core/movieTalk.ts';
import { clockOf } from '../core/room.ts';
import { AIWave } from '../ui/AIWave.tsx';
import { Icon } from '../ui/icons.tsx';
import { RoundButton, T, styles } from '../ui/kit.tsx';
import { color } from '../ui/theme.ts';
import { FullPhoto, VoiceNoteBubble } from './MediaBubbles.tsx';
import { askPermission } from '../permission.ts';

/** The longest clip, in seconds, and the most a clip may weigh once squeezed by the phone (in base64). */
export const mostClipSeconds = 30;
const mostClipLength = 8_600_000;

/** What's been fetched, by media id: the base64 bytes. Sent ones are kept here too, so they never download again. */
const fetched = new Map<string, Promise<string | undefined>>();
export const keepMedia = (id: string, data: string) => { fetched.set(id, Promise.resolve(data)); };

function useMediaData(chatPath: string, media: TalkMedia, get: (path: string) => Promise<Response>, isWanted = true) {
  const [data, setData] = useState<string>();
  const [isGone, setGone] = useState(!!media.isGone);
  useEffect(() => {
    if (!isWanted || media.isGone || media.id === 'pending') return;
    let isLive = true;
    if (!fetched.has(media.id)) {
      fetched.set(media.id, get(`${chatPath}/media/${media.id}`)
        .then(async (response) => (response.ok ? ((await response.json()) as { data?: string }).data : undefined))
        .catch(() => { fetched.delete(media.id); return undefined; }));
    }
    void fetched.get(media.id)!.then((found) => { if (!isLive) return; if (found) setData(found); else setGone(true); });
    return () => { isLive = false; };
  }, [chatPath, media.id, media.isGone, isWanted, get]);
  return { data, isGone };
}

/** A clip, written to the phone's cache once so the player can open it. */
function clipFile(id: string, data: string) {
  const { File, Paths } = require('expo-file-system') as typeof import('expo-file-system');
  const file = new File(Paths.cache, `cinechat-${id}.mp4`);
  if (!file.exists) { file.create(); file.write(data, { encoding: 'base64' }); }
  return file.uri;
}

/** A photo, clip or voice note inside a CineChat bubble. */
export function TalkMediaView({ chatPath, media, isMine, isPending, get }: { chatPath: string; media: TalkMedia; isMine: boolean; isPending: boolean; get: (path: string) => Promise<Response> }) {
  const [isOpen, setOpen] = useState(false);
  const { data, isGone } = useMediaData(chatPath, media, get, media.kind !== 'video' || isOpen);
  const width = 220;
  const height = media.width && media.height ? Math.min(300, Math.round((width * media.height) / media.width)) : media.kind === 'video' ? 300 : 220;

  if (isPending) {
    return (
      <View style={[styles.row, { gap: 10, paddingVertical: 6 }]} aria-live="polite">
        <AIWave size={5} tint={color.soft} />
        <T size={13} tone={color.soft}>{t('Checking before it’s sent…')}</T>
      </View>
    );
  }
  if (isGone) return <T size={13} tone={color.faint} style={{ fontStyle: 'italic' }}>{t(media.kind === 'voice' ? 'Voice note no longer available' : media.kind === 'video' ? 'Video no longer available' : 'Photo no longer available')}</T>;

  if (media.kind === 'voice') {
    return data
      ? <VoiceNoteBubble id={`cinechat-${media.id}`} audio={data} seconds={media.seconds ?? 0} bars={media.bars ?? []} isMine={isMine} />
      : <View style={[styles.row, { gap: 10, minWidth: 210, height: 36 }]}><AIWave size={5} tint={color.soft} /><T size={12} tone={color.soft}>{clockOf(media.seconds ?? 0)}</T></View>;
  }
  if (media.kind === 'photo') {
    return (
      <>
        <Pressable role="button" accessibilityLabel={t('Photo')} accessibilityHint={t('Opens it full screen')} disabled={!data} onPress={() => setOpen(true)}
          style={[styles.center, { width, height, borderRadius: 12, backgroundColor: '#111214', overflow: 'hidden' }]}>
          {data ? <Image source={{ uri: `data:image/jpeg;base64,${data}` }} style={{ width, height }} resizeMode="cover" /> : <AIWave size={6} tint={color.faint} />}
        </Pressable>
        {isOpen && !!data && (
          <Modal visible animationType="fade" presentationStyle="fullScreen" onRequestClose={() => setOpen(false)} statusBarTranslucent>
            <SafeAreaProvider><FullPhoto uri={`data:image/jpeg;base64,${data}`} close={() => setOpen(false)} /></SafeAreaProvider>
          </Modal>
        )}
      </>
    );
  }
  // A clip: a dark card with play and its length; it downloads only when tapped.
  return (
    <>
      <Pressable role="button" accessibilityLabel={t('Play video, {time}', { time: clockOf(media.seconds ?? 0) })} onPress={() => setOpen(true)}
        style={({ pressed }) => [styles.center, { width, height, borderRadius: 12, backgroundColor: pressed ? '#1C1C1E' : '#111214', borderWidth: 1, borderColor: color.edge }]}>
        <View style={[styles.center, { width: 54, height: 54, borderRadius: 27, backgroundColor: '#FFFFFF22' }]}><Icon name="play" size={24} color={color.white} /></View>
        <View style={[styles.row, { position: 'absolute', left: 10, bottom: 8, gap: 5 }]}>
          <Icon name="video" size={13} color={color.soft} />
          <T bold size={12} tone={color.soft}>{clockOf(media.seconds ?? 0)}</T>
        </View>
      </Pressable>
      {isOpen && (
        <Modal visible animationType="fade" presentationStyle="fullScreen" onRequestClose={() => setOpen(false)} statusBarTranslucent>
          <SafeAreaProvider>
            {data ? <FullClip uri={clipFile(media.id, data)} close={() => setOpen(false)} />
              : <Loading close={() => setOpen(false)} />}
          </SafeAreaProvider>
        </Modal>
      )}
    </>
  );
}

function Loading({ close }: { close: () => void }) {
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.center, { flex: 1, gap: 12, backgroundColor: color.black }]}>
      <AIWave size={7} tint={color.soft} />
      <T size={14} tone={color.soft}>{t('Loading video…')}</T>
      <View style={{ position: 'absolute', top: insets.top + 8, right: 12 }}><RoundButton icon="close" label="Close" onPress={close} /></View>
    </View>
  );
}

function FullClip({ uri, close }: { uri: string; close: () => void }) {
  const insets = useSafeAreaInsets();
  const player = useVideoPlayer(uri, (made) => { made.play(); });
  return (
    <View style={{ flex: 1, backgroundColor: color.black }}>
      <VideoView player={player} style={{ flex: 1 }} contentFit="contain" nativeControls />
      <View style={{ position: 'absolute', top: insets.top + 8, right: 12 }}><RoundButton icon="close" label="Close" onPress={close} /></View>
    </View>
  );
}

export type PickedClip = { data: string; format: 'mp4' | 'mov'; seconds: number; width: number; height: number };

/** A clip of 30 seconds or less, from the gallery or the camera, squeezed by the phone to send quickly. */
export async function pickClip(from: 'library' | 'camera'): Promise<PickedClip | { problem: string } | undefined> {
  try {
    const picker = await import('expo-image-picker');
    const options = {
      mediaTypes: ['videos'] as import('expo-image-picker').MediaType[], videoMaxDuration: mostClipSeconds, allowsEditing: true,
      videoQuality: picker.UIImagePickerControllerQualityType.Medium, videoExportPreset: picker.VideoExportPreset.MediumQuality,
    };
    if (from === 'camera') {
      const granted = await askPermission(() => picker.requestCameraPermissionsAsync());
      if (!granted) return { problem: 'Huddle needs the camera to record. You can allow it in your phone settings.' };
    }
    const { assets } = from === 'camera' ? await picker.launchCameraAsync(options) : await picker.launchImageLibraryAsync(options);
    if (!assets?.length) return undefined;
    const [{ uri, duration, width, height }] = assets;
    const seconds = (duration ?? 0) / 1000;
    if (!seconds) return { problem: 'Couldn’t open that video. Try another one.' };
    if (seconds > mostClipSeconds + 0.5) return { problem: 'Pick a video of 30 seconds or less.' };
    const { File } = require('expo-file-system') as typeof import('expo-file-system');
    const data = await new File(uri).base64();
    if (data.length > mostClipLength) return { problem: 'That video is too big to send. Try a shorter one.' };
    return { data, format: /\.mov$/i.test(uri) ? 'mov' : 'mp4', seconds: Math.max(1, Math.round(seconds)), width, height };
  } catch {
    return { problem: 'Couldn’t open that video. Try another one.' };
  }
}

/** A photo from the camera, made smaller like gallery photos. */
export async function takePhoto(): Promise<{ image: string; width: number; height: number } | { problem: string } | undefined> {
  try {
    const picker = await import('expo-image-picker');
    const granted = await askPermission(() => picker.requestCameraPermissionsAsync());
    if (!granted) return { problem: 'Huddle needs the camera to take a photo. You can allow it in your phone settings.' };
    const { assets } = await picker.launchCameraAsync({ mediaTypes: ['images'], quality: 1, exif: false });
    if (!assets?.length) return undefined;
    const [{ uri, width, height }] = assets;
    const { manipulateAsync, SaveFormat } = await import('expo-image-manipulator');
    const scale = Math.min(1, 1080 / Math.max(width, height));
    for (const [shrink, compress] of [[scale, 0.6], [scale * 0.7, 0.45], [scale * 0.5, 0.35]]) {
      const made = await manipulateAsync(uri, shrink < 1 ? [{ resize: { width: Math.round(width * shrink) } }] : [], { compress, format: SaveFormat.JPEG, base64: true });
      if (made.base64 && made.base64.length <= 380_000) return { image: made.base64, width: made.width, height: made.height };
    }
    return { problem: 'That picture is too large to send. Try another one.' };
  } catch {
    return { problem: 'Couldn’t open the camera. Try again.' };
  }
}

/** What went wrong sending a photo, clip or voice note, from the server's answer. */
export function mediaProblem(status: number, error?: string) {
  if (status === 422) return 'That can’t be sent: it breaks the community rules.';
  if (error === 'too-new') return 'You can send photos, videos and voice notes after your first day on Huddle.';
  if (status === 413) return 'That’s too big to send. Try a shorter video.';
  if (status === 429) return 'You’ve sent a lot today. Try again tomorrow.';
  if (status === 503) return 'Couldn’t check that right now, so it wasn’t sent. Try again in a little while.';
  if (status === 404) return 'This chat has ended.';
  return 'Not sent. Try again.';
}
