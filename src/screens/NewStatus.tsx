// Posting a photo or video: it fills the screen, with tools to edit it, a caption box and a send button, as in other
// chat apps. Photos: crop (Free, Square, 4:5, 9:16), turn and flip, a look with its strength, and brightness, contrast
// and warmth, all saved into the photo. Videos: trim, a look and sound on or off, kept with the post and used when it
// plays, since Expo Go can't change a video file. Every change can be undone; Cancel throws them all away.
import { Canvas, ColorMatrix, Image as SkiaImage, ImageFormat, Skia, useImage } from '@shopify/react-native-skia';
import * as Haptics from 'expo-haptics';
import { FlipType, manipulateAsync, SaveFormat } from 'expo-image-manipulator';
import { useEventListener } from 'expo';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useEffect, useRef, useState } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, TextInput, View, type StyleProp, type ViewStyle } from 'react-native';
import { Modal } from '../ui/Modal.tsx';
import { GestureDetector, GestureHandlerRootView, usePanGesture } from 'react-native-gesture-handler';
import { scheduleOnRN } from 'react-native-worklets';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { maxVideoSeconds } from '../core/ads.ts';
import { t } from '../core/language.ts';
import { centredCrop, cropShapes, dragCrop, lookOf, looks, noAdjust, photoMatrix, tidyTrim, type Adjust, type Crop, type CropHandle, type LookId } from '../core/photoLooks.ts';
import { mediaURI, deleteMedia, keepEditedPhoto, type Media, type VideoEdit } from '../postMedia.ts';
import { AIWave } from '../ui/AIWave.tsx';
import { Icon, type IconName } from '../ui/icons.tsx';
import { KeyboardScreen, PlainButton, RoundButton, T, styles } from '../ui/kit.tsx';
import { color } from '../ui/theme.ts';

type Props = { media: Media; cancel: () => void; share: (caption: string, media: Media) => void; /** What was already typed in the status box, so words and picture go as one post. */ caption?: string };

/** A modal covers the whole phone, notch included, so it measures the phone's own edges rather than the app's. */
export function NewStatus(props: Props) {
  const drop = () => { deleteMedia(props.media); props.cancel(); };
  return (
    <Modal visible animationType="slide" presentationStyle="fullScreen" statusBarTranslucent onRequestClose={drop}>
      {/* Drags inside a modal need their own gesture root. */}
      <GestureHandlerRootView style={{ flex: 1 }}><SafeAreaProvider><Composer {...props} /></SafeAreaProvider></GestureHandlerRootView>
    </Modal>
  );
}

/** A photo as it's being edited: the picture (cropped and turned so far), its size, its look and adjustments. */
type PhotoState = { uri: string; width: number; height: number; look: LookId; strength: number; adjust: Adjust };
type Tool = 'crop' | 'looks' | 'adjust' | 'trim' | 'sound';
const edge = 'rgba(255, 255, 255, 0.2)';

function Composer({ media, cancel, share, caption: typed = '' }: Props) {
  const insets = useSafeAreaInsets();
  const [caption, setCaption] = useState(typed);
  const [tool, setTool] = useState<Tool>();
  const [isSaving, setSaving] = useState(false);
  const [problem, setProblem] = useState<string>();
  const uri = mediaURI(media);
  const isVideo = media.kind === 'video';
  // Every step, so each can be undone. A photo's steps are pictures in the cache until it's shared.
  const [photos, setPhotos] = useState<PhotoState[]>([]);
  const photo = photos[photos.length - 1];
  const [videos, setVideos] = useState<VideoEdit[]>([{}]);
  const video = videos[videos.length - 1]!;
  useEffect(() => {
    if (isVideo) return;
    Image.getSize(uri, (width, height) => setPhotos([{ uri, width, height, look: 'none', strength: 1, adjust: noAdjust }]), () => setProblem(t('Couldn’t open that. Try another photo or video.')));
  }, [uri, isVideo]);
  const change = (next: Partial<PhotoState>) => { if (photo && Object.keys(next).length) setPhotos((before) => [...before, { ...photo, ...next }]); };
  /** Sliders change the last step while dragging, so one drag is one undo. */
  const changeNow = (next: Partial<PhotoState>, isFirst: boolean) => { if (photo) setPhotos((before) => [...(isFirst ? before : before.slice(0, -1)), { ...photo, ...next }]); };
  const canUndo = isVideo ? videos.length > 1 : photos.length > 1;
  const undo = () => { void Haptics.selectionAsync(); if (isVideo) setVideos((before) => before.slice(0, -1)); else setPhotos((before) => before.slice(0, -1)); };
  // Cancelling throws the copied file away, so nothing is left behind.
  const drop = () => { deleteMedia(media); cancel(); };

  const send = async () => {
    if (isSaving) return;
    setSaving(true); setProblem(undefined);
    try {
      if (isVideo) share(caption.trim(), { ...media, edit: tidyVideoEdit(video) });
      else if (!photo || photos.length === 1) share(caption.trim(), media);
      else share(caption.trim(), await keepEditedPhoto(media, await renderPhoto(photo)));
    } catch {
      setProblem(t('Couldn’t save the edited photo. Try again.'));
    } finally {
      setSaving(false);
    }
  };

  const tools: { id: Tool; icon: IconName; name: string }[] = isVideo
    ? [{ id: 'trim', icon: 'video', name: 'Trim' }, { id: 'looks', icon: 'sparkle', name: 'Filters' }, { id: 'sound', icon: 'speaker', name: 'Sound' }]
    : [{ id: 'crop', icon: 'crop', name: 'Crop' }, { id: 'looks', icon: 'sparkle', name: 'Filters' }, { id: 'adjust', icon: 'sliders', name: 'Adjust' }];
  return (
    <KeyboardScreen style={{ backgroundColor: color.black }}>
      <View style={{ paddingTop: insets.top + 8, paddingHorizontal: 10, paddingBottom: 8, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <PlainButton icon="close" label="Cancel" tone={color.white} onPress={drop}
          style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: 'rgba(255, 255, 255, 0.08)', borderWidth: 1, borderColor: edge }} />
        <T bold size={16} style={{ flex: 1, textAlign: 'center' }}>{t(isVideo ? 'Video' : 'Photo')}</T>
        <Pressable role="button" accessibilityLabel={t('Undo')} disabled={!canUndo} onPress={undo}
          style={[styles.row, { gap: 5, height: 36, paddingHorizontal: 12, borderRadius: 18, borderWidth: 1, borderColor: edge, opacity: canUndo ? 1 : 0.35 }]}>
          <Icon name="undo" size={15} color={color.white} /><T bold size={13}>{t('Undo')}</T>
        </Pressable>
      </View>

      <View style={{ flex: 1 }}>
        {isVideo ? <VideoPreview uri={uri} edit={video} />
          : photo && tool === 'crop' ? <CropTool photo={photo} done={(cropped) => { change(cropped); setTool(undefined); }} />
          : photo ? <PhotoPreview photo={photo} /> : <View style={[StyleSheet.absoluteFill, styles.center]}><AIWave size={7} /></View>}
      </View>

      {tool === 'looks' && (
        <LookPicker picked={isVideo ? video.look ?? 'none' : photo?.look ?? 'none'} photo={isVideo ? undefined : photo}
          pick={(look) => (isVideo ? setVideos((before) => [...before, { ...video, look }]) : change({ look, strength: 1 }))} />
      )}
      {tool === 'looks' && !isVideo && photo && photo.look !== 'none' && (
        <Slider label={t('Strength')} value={photo.strength} low={0} high={1} change={(strength, isFirst) => changeNow({ strength }, isFirst)} />
      )}
      {tool === 'adjust' && photo && (
        <View style={{ gap: 2, paddingBottom: 4 }}>
          {(['brightness', 'contrast', 'warmth'] as const).map((name) => (
            <Slider key={name} label={t(name === 'brightness' ? 'Brightness' : name === 'contrast' ? 'Contrast' : 'Warmth')} value={photo.adjust[name]} low={-1} high={1}
              change={(value, isFirst) => changeNow({ adjust: { ...photo.adjust, [name]: value } }, isFirst)} />
          ))}
        </View>
      )}
      {tool === 'trim' && <TrimTool uri={uri} edit={video} change={(next, isFirst) => setVideos((before) => [...(isFirst ? before : before.slice(0, -1)), { ...video, ...next }])} />}
      {tool === 'sound' && (
        <Pressable role="switch" aria-checked={!video.muted} onPress={() => { void Haptics.selectionAsync(); setVideos((before) => [...before, { ...video, muted: !video.muted }]); }}
          style={[styles.row, { gap: 12, marginHorizontal: 16, marginBottom: 6, padding: 14, borderRadius: 16, backgroundColor: color.card }]}>
          <Icon name={video.muted ? 'speakerOff' : 'speaker'} size={20} color={color.white} />
          <T bold size={15} style={{ flex: 1 }}>{video.muted ? t('Sound off') : t('Sound on')}</T>
          <T size={13} tone={color.muted}>{t('Tap to change')}</T>
        </Pressable>
      )}

      {/* The tools: tap one to open it, again to close it. Crop has its own Done and Cancel. */}
      {tool !== 'crop' && (
        <View style={[styles.row, { justifyContent: 'center', gap: 8, paddingHorizontal: 12, paddingVertical: 8 }]}>
          {tools.map((one) => {
            const isOn = tool === one.id;
            return (
              <Pressable key={one.id} role="button" aria-selected={isOn} accessibilityLabel={t(one.name)} disabled={!isVideo && !photo}
                onPress={() => { void Haptics.selectionAsync(); setTool(isOn ? undefined : one.id); }}
                style={[styles.row, { gap: 6, height: 38, paddingHorizontal: 14, borderRadius: 19, borderWidth: 1, borderColor: isOn ? '#F5F5F7' : edge, backgroundColor: isOn ? '#F5F5F7' : 'transparent' }]}>
                <Icon name={one.icon} size={15} color={isOn ? '#000000' : color.white} />
                <T bold size={13} tone={isOn ? '#000000' : color.white}>{t(one.name)}</T>
              </Pressable>
            );
          })}
        </View>
      )}
      {!!problem && <T size={13} tone="#FF6961" style={{ paddingHorizontal: 16 }}>{problem}</T>}
      {tool !== 'crop' && (
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 10, paddingHorizontal: 12, paddingTop: 6, paddingBottom: insets.bottom + 10, backgroundColor: 'rgba(0, 0, 0, 0.85)' }}>
          <TextInput accessibilityLabel={t('Add a caption')} placeholder={t('Add a caption')} placeholderTextColor={color.faint} value={caption} onChangeText={setCaption}
            maxLength={140} multiline keyboardAppearance="dark"
            style={{ flex: 1, minHeight: 46, maxHeight: 110, borderRadius: 23, borderWidth: 1, borderColor: color.fieldLine, backgroundColor: color.field, paddingHorizontal: 16, paddingTop: 12, paddingBottom: 12, fontSize: 16, color: color.white }} />
          {isSaving ? <View style={[styles.center, { width: 46, height: 46 }]}><AIWave size={5} /></View>
            : <RoundButton icon="send" label="Share to Status" finish="silver" size={46} onPress={() => void send()} />}
        </View>
      )}
    </KeyboardScreen>
  );
}

const tidyVideoEdit = (edit: VideoEdit): VideoEdit | undefined => {
  const kept: VideoEdit = { ...(edit.start !== undefined && { start: edit.start }), ...(edit.end !== undefined && { end: edit.end }), ...(edit.look && edit.look !== 'none' && { look: edit.look }), ...(edit.muted && { muted: true }) };
  return Object.keys(kept).length ? kept : undefined;
};

/** The photo with its look and adjustments, drawn by Skia so it looks just as it will be saved. */
function PhotoPreview({ photo }: { photo: PhotoState }) {
  const image = useImage(photo.uri);
  const [area, setArea] = useState({ width: 0, height: 0 });
  return (
    <View style={StyleSheet.absoluteFill} onLayout={(event) => setArea(event.nativeEvent.layout)}>
      {image && area.width > 0 && (
        <Canvas style={StyleSheet.absoluteFill}>
          <SkiaImage image={image} x={0} y={0} width={area.width} height={area.height} fit="contain">
            <ColorMatrix matrix={photoMatrix(photo.look, photo.strength, photo.adjust)} />
          </SkiaImage>
        </Canvas>
      )}
    </View>
  );
}

/** The photo with every edit saved into its pixels, as JPEG bytes. Big photos are made smaller first, up to 2160 pixels. */
async function renderPhoto(photo: PhotoState): Promise<Uint8Array> {
  const most = 2160;
  const shrink = Math.min(1, most / Math.max(photo.width, photo.height));
  const source = shrink < 1 ? await manipulateAsync(photo.uri, [{ resize: { width: Math.round(photo.width * shrink) } }], { compress: 0.95, format: SaveFormat.JPEG }) : photo;
  const image = Skia.Image.MakeImageFromEncoded(await Skia.Data.fromURI(source.uri));
  if (!image) throw new Error('no image');
  const surface = Skia.Surface.MakeOffscreen(image.width(), image.height());
  if (!surface) throw new Error('no surface');
  const paint = Skia.Paint();
  paint.setColorFilter(Skia.ColorFilter.MakeMatrix(photoMatrix(photo.look, photo.strength, photo.adjust)));
  surface.getCanvas().drawImage(image, 0, 0, paint);
  surface.flush();
  return surface.makeImageSnapshot().encodeToBytes(ImageFormat.JPEG, 90);
}

/** Something to drag: where the finger went down (x across it), then how far it has moved. */
function Drag({ start, move, style, label, children }: { start: (x: number) => void; move: (dx: number, dy: number, x: number) => void; style?: StyleProp<ViewStyle>; label?: string; children?: React.ReactNode }) {
  const pan = usePanGesture({
    minDistance: 0,
    onBegin: (event) => { 'worklet'; scheduleOnRN(start, event.x); },
    onUpdate: (event) => { 'worklet'; scheduleOnRN(move, event.translationX, event.translationY, event.x); },
  });
  return <GestureDetector gesture={pan}><View accessibilityLabel={label} style={style}>{children}</View></GestureDetector>;
}

/** Crop to a shape with the corners, or drag the box; turn and flip. Done keeps it, Cancel goes back. */
function CropTool({ photo, done }: { photo: PhotoState; done: (next: Partial<PhotoState>) => void }) {
  const insets = useSafeAreaInsets();
  const [shape, setShape] = useState('free');
  const [turned, setTurned] = useState({ uri: photo.uri, width: photo.width, height: photo.height });
  const [crop, setCrop] = useState<Crop>(() => centredCrop(photo.width, photo.height));
  const [area, setArea] = useState({ width: 0, height: 0 });
  const [isWorking, setWorking] = useState(false);
  const ratio = cropShapes.find((one) => one.id === shape)?.ratio;
  const scale = area.width ? Math.min(area.width / turned.width, area.height / turned.height) : 0;
  const shown = { width: turned.width * scale, height: turned.height * scale };
  const left = (area.width - shown.width) / 2;
  const top = (area.height - shown.height) / 2;
  // Where the crop was when the drag began; each drag moves it from there.
  const startCrop = useRef<Crop>(crop);
  const dragFrom = () => { startCrop.current = crop; };
  const dragTo = (handle: CropHandle, dx: number, dy: number) => { if (scale) setCrop(dragCrop(startCrop.current, handle, dx / scale, dy / scale, turned, ratio)); };
  const pickShape = (id: string) => { void Haptics.selectionAsync(); setShape(id); setCrop(centredCrop(turned.width, turned.height, cropShapes.find((one) => one.id === id)?.ratio)); };
  const turn = async (action: { rotate: number } | { flip: FlipType }) => {
    if (isWorking) return;
    setWorking(true);
    try {
      const made = await manipulateAsync(turned.uri, [action], { compress: 0.95, format: SaveFormat.JPEG });
      setTurned(made);
      setCrop(centredCrop(made.width, made.height, ratio));
    } catch { /* stays as it was */ }
    setWorking(false);
  };
  const keep = async () => {
    if (isWorking) return;
    setWorking(true);
    try {
      const isWhole = crop.x < 1 && crop.y < 1 && Math.abs(crop.width - turned.width) < 1 && Math.abs(crop.height - turned.height) < 1;
      const made = isWhole ? turned : await manipulateAsync(turned.uri, [{ crop: { originX: Math.round(crop.x), originY: Math.round(crop.y), width: Math.round(crop.width), height: Math.round(crop.height) } }], { compress: 0.95, format: SaveFormat.JPEG });
      done(made.uri === photo.uri ? {} : { uri: made.uri, width: made.width, height: made.height });
    } catch { done({}); }
    setWorking(false);
  };
  const box = { left: left + crop.x * scale, top: top + crop.y * scale, width: crop.width * scale, height: crop.height * scale };
  const dim = '#000000A6';
  const corner = (handle: CropHandle, place: object) => (
    <Drag start={dragFrom} move={(dx, dy) => dragTo(handle, dx, dy)} label={t('Crop corner')} style={[{ position: 'absolute', width: 36, height: 36, borderColor: '#FFFFFF' }, place]} />
  );
  const roundButton = (label: string, icon: IconName, onPress: () => void) => (
    <Pressable role="button" accessibilityLabel={label} onPress={onPress} style={[styles.center, { width: 46, height: 46, borderRadius: 23, borderWidth: 1, borderColor: edge }]}>
      <Icon name={icon} size={19} color={color.white} />
    </Pressable>
  );
  return (
    <View style={StyleSheet.absoluteFill}>
      <View style={{ flex: 1, margin: 16 }} onLayout={(event) => setArea(event.nativeEvent.layout)}>
        {scale > 0 && (
          <>
            <Image source={{ uri: turned.uri }} accessibilityLabel={t('Photo')} style={{ position: 'absolute', left, top, ...shown }} />
            {/* Dim outside the crop. */}
            <View pointerEvents="none" style={{ position: 'absolute', left, top, width: shown.width, height: box.top - top, backgroundColor: dim }} />
            <View pointerEvents="none" style={{ position: 'absolute', left, top: box.top + box.height, width: shown.width, height: top + shown.height - (box.top + box.height), backgroundColor: dim }} />
            <View pointerEvents="none" style={{ position: 'absolute', left, top: box.top, width: box.left - left, height: box.height, backgroundColor: dim }} />
            <View pointerEvents="none" style={{ position: 'absolute', left: box.left + box.width, top: box.top, width: left + shown.width - (box.left + box.width), height: box.height, backgroundColor: dim }} />
            <Drag start={dragFrom} move={(dx, dy) => dragTo('move', dx, dy)} label={t('Move the crop')} style={{ position: 'absolute', ...box, borderWidth: 1, borderColor: '#FFFFFFCC' }}>
              {/* Thirds, to line things up. */}
              {[1, 2].map((i) => <View key={`v${i}`} pointerEvents="none" style={{ position: 'absolute', top: 0, bottom: 0, left: `${(i * 100) / 3}%`, width: StyleSheet.hairlineWidth, backgroundColor: '#FFFFFF66' }} />)}
              {[1, 2].map((i) => <View key={`h${i}`} pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: `${(i * 100) / 3}%`, height: StyleSheet.hairlineWidth, backgroundColor: '#FFFFFF66' }} />)}
              {corner('topLeft', { left: -3, top: -3, borderLeftWidth: 4, borderTopWidth: 4 })}
              {corner('topRight', { right: -3, top: -3, borderRightWidth: 4, borderTopWidth: 4 })}
              {corner('bottomLeft', { left: -3, bottom: -3, borderLeftWidth: 4, borderBottomWidth: 4 })}
              {corner('bottomRight', { right: -3, bottom: -3, borderRightWidth: 4, borderBottomWidth: 4 })}
            </Drag>
          </>
        )}
      </View>
      <View style={{ gap: 10, paddingHorizontal: 12, paddingTop: 10, paddingBottom: insets.bottom + 10, backgroundColor: 'rgba(0, 0, 0, 0.85)' }}>
        <View style={[styles.row, { gap: 6, justifyContent: 'center' }]}>
          {cropShapes.map((one) => {
            const isOn = shape === one.id;
            return (
              <Pressable key={one.id} role="radio" aria-checked={isOn} onPress={() => pickShape(one.id)}
                style={{ height: 32, paddingHorizontal: 12, borderRadius: 16, justifyContent: 'center', borderWidth: 1, borderColor: isOn ? '#F5F5F7' : edge, backgroundColor: isOn ? '#F5F5F7' : 'transparent' }}>
                <T bold size={13} tone={isOn ? '#000000' : color.white}>{t(one.name)}</T>
              </Pressable>
            );
          })}
        </View>
        <View style={[styles.row, { gap: 10 }]}>
          {roundButton(t('Turn'), 'rotate', () => void turn({ rotate: 90 }))}
          {roundButton(t('Flip'), 'flip', () => void turn({ flip: FlipType.Horizontal }))}
          <View style={{ flex: 1 }} />
          <Pressable role="button" onPress={() => done({})} style={[styles.center, { height: 46, paddingHorizontal: 18, borderRadius: 23, borderWidth: 1, borderColor: edge }]}>
            <T bold size={15}>{t('Cancel')}</T>
          </Pressable>
          <Pressable role="button" onPress={() => void keep()} style={({ pressed }) => [styles.center, { height: 46, minWidth: 84, paddingHorizontal: 22, borderRadius: 23, backgroundColor: pressed ? '#C7C7CC' : '#F5F5F7' }]}>
            {isWorking ? <AIWave size={5} /> : <T bold size={15} tone="#000000">{t('Done')}</T>}
          </Pressable>
        </View>
      </View>
    </View>
  );
}

/** The looks side by side, each a small preview of this photo (or a swatch for a video). */
function LookPicker({ picked, pick, photo }: { picked: LookId; pick: (look: LookId) => void; photo?: PhotoState }) {
  const image = useImage(photo?.uri ?? null);
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0 }} contentContainerStyle={{ gap: 10, paddingHorizontal: 14, paddingVertical: 6 }}>
      {looks.map((look) => {
        const isOn = picked === look.id;
        return (
          <Pressable key={look.id} role="radio" aria-checked={isOn} accessibilityLabel={t(look.name)} onPress={() => { void Haptics.selectionAsync(); pick(look.id); }} style={{ alignItems: 'center', gap: 5 }}>
            <View style={{ width: 64, height: 64, borderRadius: 14, overflow: 'hidden', borderWidth: 2, borderColor: isOn ? '#F5F5F7' : 'transparent', backgroundColor: '#2C2C2E' }}>
              {image ? (
                <Canvas style={{ width: 60, height: 60 }}>
                  <SkiaImage image={image} x={0} y={0} width={60} height={60} fit="cover"><ColorMatrix matrix={photoMatrix(look.id, 1, noAdjust)} /></SkiaImage>
                </Canvas>
              ) : (
                <View style={{ flex: 1, backgroundColor: '#5A7D9A' }}>
                  <View style={{ position: 'absolute', left: 8, top: 10, width: 26, height: 26, borderRadius: 13, backgroundColor: '#F5C451' }} />
                  <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 22, backgroundColor: '#3E8E5A' }} />
                  {look.over && <View style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, backgroundColor: look.over.color, mixBlendMode: look.over.blend }} />}
                </View>
              )}
            </View>
            <T bold={isOn} size={11} tone={isOn ? color.white : color.soft}>{t(look.name)}</T>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

/** A slider: drag along it. `change` says whether this is the start of a drag, so one drag is one undo. */
function Slider({ label, value, low, high, change }: { label: string; value: number; low: number; high: number; change: (value: number, isFirst: boolean) => void }) {
  const [width, setWidth] = useState(0);
  const at = (x: number) => (width ? Math.round((low + Math.max(0, Math.min(1, x / width)) * (high - low)) * 100) / 100 : 0);
  const part = (value - low) / (high - low);
  const middle = low < 0 ? -low / (high - low) : 0;
  return (
    <View style={[styles.row, { gap: 12, paddingHorizontal: 18, height: 40 }]}>
      <T size={13} tone={color.soft} style={{ width: 84 }}>{label}</T>
      <View accessibilityRole="adjustable" accessibilityLabel={label} accessibilityValue={{ min: low * 100, max: high * 100, now: Math.round(value * 100) }}
        onLayout={(event) => setWidth(event.nativeEvent.layout.width)} style={{ flex: 1, height: 40, justifyContent: 'center' }}>
        <Drag start={(x) => change(at(x), true)} move={(_dx, _dy, x) => change(at(x), false)} style={StyleSheet.absoluteFill} />
        <View pointerEvents="none" style={{ height: 3, borderRadius: 2, backgroundColor: '#FFFFFF33' }}>
          <View style={{ position: 'absolute', left: `${Math.min(part, middle) * 100}%`, width: `${Math.abs(part - middle) * 100}%`, height: 3, borderRadius: 2, backgroundColor: '#F5F5F7' }} />
        </View>
        <View pointerEvents="none" style={{ position: 'absolute', left: Math.max(0, part * width - 11), width: 22, height: 22, borderRadius: 11, backgroundColor: '#F5F5F7' }} />
      </View>
      <T size={12} tone={color.muted} style={{ width: 34, textAlign: 'right', fontVariant: ['tabular-nums'] }}>{Math.round(value * 100)}</T>
    </View>
  );
}

/** A video looping between its trim, with its look over it and its sound on or off. */
function VideoPreview({ uri, edit }: { uri: string; edit: VideoEdit }) {
  const player = useVideoPlayer(uri, (made) => { made.loop = true; made.timeUpdateEventInterval = 0.2; made.play(); });
  useTrim(player, edit);
  return <PlayingVideo player={player} look={edit.look} />;
}

/** Keeps a playing video between its trim, with its sound on or off. The player is the video's, so it's changed directly. */
export function useTrim(player: ReturnType<typeof useVideoPlayer>, edit: VideoEdit) {
  const seek = (to: number) => player.seekBy(to - player.currentTime);
  useEffect(() => { player.muted = !!edit.muted; }, [player, edit.muted]); // eslint-disable-line react-hooks/immutability
  useEffect(() => { if (edit.start !== undefined) player.seekBy(edit.start - player.currentTime); }, [player, edit.start]);
  useEventListener(player, 'timeUpdate', ({ currentTime }) => {
    if ((edit.end !== undefined && currentTime >= edit.end) || (edit.start !== undefined && currentTime < edit.start - 0.3)) seek(edit.start ?? 0);
  });
}

/** A video with its look laid over it. Used in the editor and in Status. */
export function PlayingVideo({ player, look }: { player: ReturnType<typeof useVideoPlayer>; look?: LookId }) {
  const over = lookOf(look).over;
  return (
    <View style={StyleSheet.absoluteFill}>
      <VideoView player={player} contentFit="contain" nativeControls={false} style={StyleSheet.absoluteFill} />
      {over && <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: over.color, mixBlendMode: over.blend }]} />}
    </View>
  );
}

/** Pick the start and end of the clip, 30 seconds at most, on a bar the length of the video. */
function TrimTool({ uri, edit, change }: { uri: string; edit: VideoEdit; change: (next: VideoEdit, isFirst: boolean) => void }) {
  const [duration, setDuration] = useState(0);
  const probe = useVideoPlayer(uri);
  useEventListener(probe, 'statusChange', ({ status }) => { if (status === 'readyToPlay') setDuration(probe.duration); });
  const [width, setWidth] = useState(0);
  const start = edit.start ?? 0;
  const end = edit.end ?? Math.min(duration, maxVideoSeconds);
  const from = useRef(0);
  const isFirst = useRef(true);
  const dragFrom = (side: 'start' | 'end') => { from.current = side === 'start' ? start : end; isFirst.current = true; };
  const dragTo = (side: 'start' | 'end', dx: number) => {
    if (!width || !duration) return;
    const seconds = from.current + (dx / width) * duration;
    change(tidyTrim(side === 'start' ? seconds : start, side === 'end' ? seconds : end, duration, maxVideoSeconds), isFirst.current);
    isFirst.current = false;
  };
  if (!duration) return <View style={[styles.center, { height: 70 }]}><AIWave size={5} /></View>;
  const x = (seconds: number) => (seconds / duration) * width;
  return (
    <View style={{ paddingHorizontal: 24, paddingVertical: 8, gap: 6 }}>
      <View onLayout={(event) => setWidth(event.nativeEvent.layout.width)} style={{ height: 44, borderRadius: 10, backgroundColor: '#2C2C2E', justifyContent: 'center' }}>
        {width > 0 && (
          <>
            <View pointerEvents="none" style={{ position: 'absolute', left: x(start), width: x(end) - x(start), top: 0, bottom: 0, borderRadius: 10, borderWidth: 3, borderColor: '#F5C451', backgroundColor: '#F5C45126' }} />
            {[start, end].map((seconds, i) => (
              <Drag key={i} start={() => dragFrom(i ? 'end' : 'start')} move={(dx) => dragTo(i ? 'end' : 'start', dx)} label={i ? t('End of the clip') : t('Start of the clip')}
                style={{ position: 'absolute', left: x(seconds) - (i ? 18 : 0), width: 18, top: 0, bottom: 0, borderRadius: 6, backgroundColor: '#F5C451', alignItems: 'center', justifyContent: 'center' }}>
                <View style={{ width: 3, height: 16, borderRadius: 2, backgroundColor: '#00000088' }} />
              </Drag>
            ))}
          </>
        )}
      </View>
      <T size={12} tone={color.muted} style={{ textAlign: 'center' }}>{t('{start}s to {end}s · {length} seconds', { start: start.toFixed(1), end: end.toFixed(1), length: (end - start).toFixed(1) })}</T>
    </View>
  );
}
