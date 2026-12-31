// Huddle's photo editor, the same everywhere a photo is sent or posted: crop (Free, Square, 4:5, 9:16, 16:9), turn, flip
// and straighten; 16 filters with a strength; and 11 adjustments, one slider at a time. Hold the photo to see it as it
// was. Every change can be undone. All of it runs on the phone with Skia: no key, no cost, the photo never leaves it.
import { Blur, Canvas, ColorMatrix, FilterMode, Group, Image as SkiaImage, ImageFormat, ImageShader, MipmapMode, Paint, Rect, Shader, Skia, TileMode, useImage } from '@shopify/react-native-skia';
import * as Haptics from 'expo-haptics';
import { File, Paths } from 'expo-file-system';
import { FlipType, manipulateAsync, SaveFormat } from 'expo-image-manipulator';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Image as ExpoImage } from 'expo-image';
import { Image, type ImageSourcePropType, PanResponder, Platform, Pressable, ScrollView, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { GestureDetector, GestureHandlerRootView, usePanGesture } from 'react-native-gesture-handler';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';
import { t } from '../core/language.ts';
import { adjustSliders, blurOf, centredCrop, cropShapes, detailShader, detailUniforms, dragCrop, isAdjusted, pinchCrop, looks, needsDetail, noAdjust, photoMatrix, straightenCrop, type Adjust, type AdjustName, type Crop, type CropHandle, type LookId } from '../core/photoLooks.ts';
import { makeID } from '../core/room.ts';
import { AIWave } from '../ui/AIWave.tsx';
import { Icon, type IconName } from '../ui/icons.tsx';
import { Modal } from '../ui/Modal.tsx';
import { PlainButton, T, styles } from '../ui/kit.tsx';
import { color } from '../ui/theme.ts';

/** A photo as it's being edited: the picture (cropped and turned so far), its size, its look and adjustments. */
export type PhotoState = { uri: string; width: number; height: number; look: LookId; strength: number; adjust: Adjust };
export type PhotoTool = 'crop' | 'looks' | 'adjust';
export const edge = 'rgba(255, 255, 255, 0.2)';
// Made the first time it's needed: on the web, Skia isn't ready while the app loads.
let madeDetail: ReturnType<typeof Skia.RuntimeEffect.Make> | undefined;
const detailEffect = () => (madeDetail ??= Skia.RuntimeEffect.Make(detailShader));

/** Where a picture of this size sits, whole, in an area: left, top, width and height. */
const fitIn = (area: { width: number; height: number }, width: number, height: number) => {
  const scale = Math.min(area.width / width, area.height / height);
  return { x: (area.width - width * scale) / 2, y: (area.height - height * scale) / 2, width: width * scale, height: height * scale };
};
export const isEdited = (photos: PhotoState[]) => photos.length > 1 && (photos[0]!.uri !== photos[photos.length - 1]!.uri || photos[photos.length - 1]!.look !== 'none' || isAdjusted(photos[photos.length - 1]!.adjust));

/** The photo with its look and adjustments, drawn by Skia so it looks just as it will be saved. Held, it shows the original. */
export function PhotoPreview({ photo, original }: { photo: PhotoState; original?: boolean }) {
  const image = useImage(photo.uri);
  const [area, setArea] = useState({ width: 0, height: 0 });
  const box = area.width ? fitIn(area, photo.width, photo.height) : undefined;
  const adjust = original ? noAdjust : photo.adjust;
  const blur = box ? blurOf(adjust, box.width, box.height) : 0;
  const detail = needsDetail(adjust) ? detailEffect() : null;
  return (
    <View style={StyleSheet.absoluteFill} onLayout={(event) => setArea(event.nativeEvent.layout)}>
      {image && box && (
        <Canvas style={StyleSheet.absoluteFill}>
          <Group layer={<Paint><ColorMatrix matrix={photoMatrix(original ? 'none' : photo.look, photo.strength, adjust)} />{blur > 0 && <Blur blur={blur} mode="clamp" />}</Paint>}>
            {detail ? (
              <Rect x={box.x} y={box.y} width={box.width} height={box.height}>
                <Shader source={detail} uniforms={detailUniforms(adjust, box)}><ImageShader image={image} fit="fill" rect={box} /></Shader>
              </Rect>
            ) : <SkiaImage image={image} {...box} fit="fill" />}
          </Group>
        </Canvas>
      )}
    </View>
  );
}

/** The photo with every edit saved into its pixels, as JPEG bytes. Big photos are made smaller first, up to 2160 pixels. */
export async function renderPhoto(photo: PhotoState): Promise<Uint8Array> {
  const most = 2160;
  const shrink = Math.min(1, most / Math.max(photo.width, photo.height));
  const source = shrink < 1 ? await manipulateAsync(photo.uri, [{ resize: { width: Math.round(photo.width * shrink) } }], { compress: 0.95, format: SaveFormat.JPEG }) : photo;
  const image = Skia.Image.MakeImageFromEncoded(await Skia.Data.fromURI(source.uri));
  if (!image) throw new Error('no image');
  const [width, height] = [image.width(), image.height()];
  const surface = Skia.Surface.MakeOffscreen(width, height);
  if (!surface) throw new Error('no surface');
  const paint = Skia.Paint();
  paint.setColorFilter(Skia.ColorFilter.MakeMatrix(photoMatrix(photo.look, photo.strength, photo.adjust)));
  const blur = blurOf(photo.adjust, width, height);
  if (blur > 0) paint.setImageFilter(Skia.ImageFilter.MakeBlur(blur, blur, TileMode.Clamp, null));
  const box = { x: 0, y: 0, width, height };
  const detail = needsDetail(photo.adjust) ? detailEffect() : null;
  if (detail) {
    // A pixel's neighbours for sharpening, about as far apart as on the phone's screen.
    const u = detailUniforms(photo.adjust, box, Math.max(1, width / 1080));
    paint.setShader(detail.makeShaderWithChildren([...u.box, u.highlights, u.shadows, u.vignette, u.sharpen, u.pixel], [image.makeShaderOptions(TileMode.Clamp, TileMode.Clamp, FilterMode.Linear, MipmapMode.None)]));
    surface.getCanvas().drawRect(Skia.XYWHRect(0, 0, width, height), paint);
  } else {
    surface.getCanvas().drawImage(image, 0, 0, paint);
  }
  surface.flush();
  return surface.makeImageSnapshot().encodeToBytes(ImageFormat.JPEG, 90);
}

/** Something to drag: where the finger went down (x across it), then how far it has moved. */
export function Drag({ start, move, end, style, label, children }: { start: (x: number) => void; move: (dx: number, dy: number, x: number) => void; end?: () => void; style?: StyleProp<ViewStyle>; label?: string; children?: React.ReactNode }) {
  const pan = usePanGesture({
    minDistance: 0,
    onBegin: (event) => { 'worklet'; scheduleOnRN(start, event.x); },
    onUpdate: (event) => { 'worklet'; scheduleOnRN(move, event.translationX, event.translationY, event.x); },
    onFinalize: () => { 'worklet'; if (end) scheduleOnRN(end); },
  });
  return <GestureDetector gesture={pan}><View accessibilityLabel={label} style={style}>{children}</View></GestureDetector>;
}

/** Crop to a shape with the corners, or drag the box; turn, flip and straighten. Done keeps it, Cancel goes back. */
export function CropTool({ photo, done }: { photo: PhotoState; done: (next: Partial<PhotoState>) => void }) {
  const insets = useSafeAreaInsets();
  const [shape, setShape] = useState('free');
  // `base` is the photo turned and flipped; `turned` is that, straightened. Straightening always starts again from
  // `base`, so moving the slider back and forth doesn't blur the photo.
  const [base, setBase] = useState({ uri: photo.uri, width: photo.width, height: photo.height });
  const [turned, setTurned] = useState(base);
  const [angle, setAngle] = useState(0);
  const [crop, setCrop] = useState<Crop>(() => centredCrop(photo.width, photo.height));
  const [area, setArea] = useState({ width: 0, height: 0 });
  const [isWorking, setWorking] = useState(false);
  const ratio = cropShapes.find((one) => one.id === shape)?.ratio;
  const scale = area.width ? Math.min(area.width / turned.width, area.height / turned.height) : 0;
  const shown = { width: turned.width * scale, height: turned.height * scale };
  const left = (area.width - shown.width) / 2;
  const top = (area.height - shown.height) / 2;
  const startCrop = useRef<Crop>(crop);
  const dragFrom = () => { startCrop.current = crop; };
  const dragTo = (handle: CropHandle, dx: number, dy: number) => { if (scale) setCrop(dragCrop(startCrop.current, handle, dx / scale, dy / scale, turned, ratio)); };
  // Two fingers zoom the crop, as in Instagram: apart zooms in, together zooms out.
  const pinching = useRef({ spread: 0, from: crop });
  const latestCrop = useRef({ crop, turned });
  useEffect(() => { latestCrop.current = { crop, turned }; });
  // The pinch reads the latest crop from the ref only while fingers move, never during a render.
  // eslint-disable-next-line react-hooks/refs
  const [pinch] = useState(() => PanResponder.create({
    onStartShouldSetPanResponderCapture: (e) => e.nativeEvent.touches.length >= 2,
    onMoveShouldSetPanResponderCapture: (e) => e.nativeEvent.touches.length >= 2,
    onPanResponderTerminationRequest: () => false,
    onPanResponderGrant: () => { pinching.current = { spread: 0, from: latestCrop.current.crop }; },
    onPanResponderMove: (e) => {
      const touches = e.nativeEvent.touches;
      if (touches.length < 2) return;
      const spread = Math.hypot(touches[0]!.pageX - touches[1]!.pageX, touches[0]!.pageY - touches[1]!.pageY);
      if (!pinching.current.spread) { pinching.current = { spread, from: latestCrop.current.crop }; return; }
      setCrop(pinchCrop(pinching.current.from, spread / pinching.current.spread, latestCrop.current.turned));
    },
  }));
  const pickShape = (id: string) => { void Haptics.selectionAsync(); setShape(id); setCrop(centredCrop(turned.width, turned.height, cropShapes.find((one) => one.id === id)?.ratio)); };
  const turn = async (action: { rotate: number } | { flip: FlipType }) => {
    if (isWorking) return;
    setWorking(true);
    try {
      const made = await manipulateAsync(base.uri, [action], { compress: 0.95, format: SaveFormat.JPEG });
      setBase(made); setTurned(made); setAngle(0);
      setCrop(centredCrop(made.width, made.height, ratio));
    } catch { /* stays as it was */ }
    setWorking(false);
  };
  // Straighten: a little after the slider stops, the photo is turned by that many degrees and cut to hide the corners.
  const straightening = useRef(0);
  useEffect(() => {
    const ask = ++straightening.current;
    const timer = setTimeout(async () => {
      try {
        if (!angle) { setTurned(base); setCrop(centredCrop(base.width, base.height, ratio)); return; }
        const cut = straightenCrop(base.width, base.height, angle);
        const turnedMore = await manipulateAsync(base.uri, [{ rotate: angle }], { compress: 0.95, format: SaveFormat.JPEG });
        const made = await manipulateAsync(turnedMore.uri, [{ crop: { originX: Math.round((turnedMore.width - cut.width) / 2), originY: Math.round((turnedMore.height - cut.height) / 2), width: Math.round(cut.width), height: Math.round(cut.height) } }], { compress: 0.95, format: SaveFormat.JPEG });
        if (ask !== straightening.current) return;
        setTurned(made);
        setCrop(centredCrop(made.width, made.height, ratio));
      } catch { /* stays as it was */ }
    }, 250);
    return () => clearTimeout(timer);
  }, [angle, base]); // eslint-disable-line react-hooks/exhaustive-deps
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
      <View style={{ flex: 1, margin: 16 }} onLayout={(event) => setArea(event.nativeEvent.layout)} {...pinch.panHandlers}>
        {scale > 0 && (
          <>
            <Image source={{ uri: turned.uri }} accessibilityLabel={t('Photo')} style={{ position: 'absolute', left, top, ...shown }} />
            <View pointerEvents="none" style={{ position: 'absolute', left, top, width: shown.width, height: box.top - top, backgroundColor: dim }} />
            <View pointerEvents="none" style={{ position: 'absolute', left, top: box.top + box.height, width: shown.width, height: top + shown.height - (box.top + box.height), backgroundColor: dim }} />
            <View pointerEvents="none" style={{ position: 'absolute', left, top: box.top, width: box.left - left, height: box.height, backgroundColor: dim }} />
            <View pointerEvents="none" style={{ position: 'absolute', left: box.left + box.width, top: box.top, width: left + shown.width - (box.left + box.width), height: box.height, backgroundColor: dim }} />
            <Drag start={dragFrom} move={(dx, dy) => dragTo('move', dx, dy)} label={t('Move the crop')} style={{ position: 'absolute', ...box, borderWidth: 1, borderColor: '#FFFFFFCC' }}>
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
        <Slider label={t('Straighten')} value={angle} low={-15} high={15} shown={(value) => `${Math.round(value)}°`} change={(value) => setAngle(Math.round(value * 2) / 2)} />
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, paddingHorizontal: 4, flexGrow: 1, justifyContent: 'center' }}>
          {cropShapes.map((one) => {
            const isOn = shape === one.id;
            return (
              <Pressable key={one.id} role="radio" aria-checked={isOn} onPress={() => pickShape(one.id)}
                style={{ height: 32, paddingHorizontal: 12, borderRadius: 16, justifyContent: 'center', borderWidth: 1, borderColor: isOn ? '#F5F5F7' : edge, backgroundColor: isOn ? '#F5F5F7' : 'transparent' }}>
                <T bold size={13} tone={isOn ? '#000000' : color.white}>{t(one.name)}</T>
              </Pressable>
            );
          })}
        </ScrollView>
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
export function LookPicker({ picked, pick, photo, frame }: { picked: LookId; pick: (look: LookId) => void; photo?: PhotoState; /** For a video: a picture of it, shown under each look's color. */ frame?: ImageSourcePropType | object }) {
  const image = useImage(photo?.uri ?? null);
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0 }} contentContainerStyle={{ gap: 10, paddingHorizontal: 14, paddingVertical: 6 }}>
      {looks.map((look) => {
        const isOn = picked === look.id;
        return (
          <Pressable key={look.id} role="radio" aria-checked={isOn} accessibilityLabel={t(look.name)} onPress={() => { void Haptics.selectionAsync(); pick(look.id); }} style={{ alignItems: 'center', gap: 5, width: 68 }}>
            <View style={{ width: 64, height: 64, borderRadius: 14, overflow: 'hidden', borderWidth: 2, borderColor: isOn ? '#F5F5F7' : 'transparent', backgroundColor: '#2C2C2E' }}>
              {frame ? (
                <View style={{ flex: 1 }}>
                  <ExpoImage source={frame as never} contentFit="cover" style={{ flex: 1 }} />
                  {look.over && <View style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, backgroundColor: look.over.color, mixBlendMode: look.over.blend }} />}
                </View>
              ) : image ? (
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
            <T bold={isOn} size={11} tone={isOn ? color.white : color.soft} numberOfLines={1}>{t(look.name)}</T>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

/** A slider: drag along it. `change` says whether this is the start of a drag, so one drag is one undo. */
export function Slider({ label, value, low, high, change, shown }: { label: string; value: number; low: number; high: number; change: (value: number, isFirst: boolean) => void; shown?: (value: number) => string }) {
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
      <T size={12} tone={color.muted} style={{ width: 38, textAlign: 'right', fontVariant: ['tabular-nums'] }}>{shown ? shown(value) : Math.round(value * 100)}</T>
    </View>
  );
}

/** The adjustments as a row of names; the one picked gets its slider, with Reset. A dot marks the ones changed. */
export function AdjustTool({ adjust, change }: { adjust: Adjust; change: (adjust: Adjust, isFirst: boolean) => void }) {
  const [picked, setPicked] = useState<AdjustName>('brightness');
  const slider = adjustSliders.find((one) => one.name === picked)!;
  const value = adjust[picked] ?? 0;
  return (
    <View style={{ gap: 2, paddingBottom: 4 }}>
      <View style={styles.row}>
        <View style={{ flex: 1 }}><Slider label={t(slider.label)} value={value} low={slider.low} high={1} change={(next, isFirst) => change({ ...adjust, [picked]: next }, isFirst)} /></View>
        <Pressable role="button" accessibilityLabel={t('Reset {name}', { name: t(slider.label) })} disabled={!value} onPress={() => { void Haptics.selectionAsync(); change({ ...adjust, [picked]: 0 }, true); }}
          style={{ paddingHorizontal: 14, height: 40, justifyContent: 'center', opacity: value ? 1 : 0.35 }}>
          <T bold size={12}>{t('Reset')}</T>
        </Pressable>
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0 }} contentContainerStyle={{ gap: 6, paddingHorizontal: 14, paddingVertical: 4 }}>
        {adjustSliders.map((one) => {
          const isOn = one.name === picked;
          const isChanged = !!adjust[one.name];
          return (
            <Pressable key={one.name} role="radio" aria-checked={isOn} onPress={() => { void Haptics.selectionAsync(); setPicked(one.name); }}
              style={[styles.row, { gap: 5, height: 32, paddingHorizontal: 12, borderRadius: 16, borderWidth: 1, borderColor: isOn ? '#F5F5F7' : edge, backgroundColor: isOn ? '#F5F5F7' : 'transparent' }]}>
              {isChanged && <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: isOn ? '#000000' : '#F5C451' }} />}
              <T bold size={13} tone={isOn ? '#000000' : color.white}>{t(one.label)}</T>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}

/** The tools as pills: tap one to open it, again to close it. */
export function ToolPills({ tools, tool, pick, disabled }: { tools: { id: string; icon: IconName; name: string }[]; tool?: string; pick: (id?: string) => void; disabled?: boolean }) {
  return (
    <View style={[styles.row, { justifyContent: 'center', gap: 8, paddingHorizontal: 12, paddingVertical: 8 }]}>
      {tools.map((one) => {
        const isOn = tool === one.id;
        return (
          <Pressable key={one.id} role="button" aria-selected={isOn} accessibilityLabel={t(one.name)} disabled={disabled}
            onPress={() => { void Haptics.selectionAsync(); pick(isOn ? undefined : one.id); }}
            style={[styles.row, { gap: 6, height: 38, paddingHorizontal: 14, borderRadius: 19, borderWidth: 1, borderColor: isOn ? '#F5F5F7' : edge, backgroundColor: isOn ? '#F5F5F7' : 'transparent' }]}>
            <Icon name={one.icon} size={15} color={isOn ? '#000000' : color.white} />
            <T bold size={13} tone={isOn ? '#000000' : color.white}>{t(one.name)}</T>
          </Pressable>
        );
      })}
    </View>
  );
}
export const photoTools: { id: PhotoTool; icon: IconName; name: string }[] = [{ id: 'crop', icon: 'crop', name: 'Crop' }, { id: 'looks', icon: 'sparkle', name: 'Filters' }, { id: 'adjust', icon: 'sliders', name: 'Adjust' }];

/** The editing steps of one photo, so each can be undone, and the tool panels under the photo. */
export function usePhotoSteps(uri: string, onProblem: (problem: string) => void) {
  const [photos, setPhotos] = useState<PhotoState[]>([]);
  const photo = photos[photos.length - 1];
  useEffect(() => {
    // A video has no photo steps: nothing to open, and no problem to show.
    if (!uri) return;
    Image.getSize(uri, (width, height) => setPhotos([{ uri, width, height, look: 'none', strength: 1, adjust: noAdjust }]), () => onProblem(t('Couldn’t open that. Try another photo or video.')));
  }, [uri]); // eslint-disable-line react-hooks/exhaustive-deps
  const change = (next: Partial<PhotoState>) => { if (photo && Object.keys(next).length) setPhotos((before) => [...before, { ...photo, ...next }]); };
  /** Sliders change the last step while dragging, so one drag is one undo. */
  const changeNow = (next: Partial<PhotoState>, isFirst: boolean) => { if (photo) setPhotos((before) => [...(isFirst ? before : before.slice(0, -1)), { ...photo, ...next }]); };
  const undo = () => { void Haptics.selectionAsync(); setPhotos((before) => before.slice(0, -1)); };
  return { photos, photo, change, changeNow, undo, canUndo: photos.length > 1 };
}

/** The panels for the open tool, under the photo: filters with their strength, or the adjustments. */
export function PhotoPanels({ tool, photo, change, changeNow }: { tool?: string; photo?: PhotoState; change: (next: Partial<PhotoState>) => void; changeNow: (next: Partial<PhotoState>, isFirst: boolean) => void }) {
  if (!photo) return null;
  return (
    <>
      {tool === 'looks' && <LookPicker picked={photo.look} photo={photo} pick={(look) => change({ look, strength: 1 })} />}
      {tool === 'looks' && photo.look !== 'none' && <Slider label={t('Strength')} value={photo.strength} low={0} high={1} change={(strength, isFirst) => changeNow({ strength }, isFirst)} />}
      {tool === 'adjust' && <AdjustTool adjust={photo.adjust} change={(adjust, isFirst) => changeNow({ adjust }, isFirst)} />}
    </>
  );
}

/** The photo, held to show it as it was. */
export function HoldToCompare({ photo }: { photo: PhotoState }) {
  const [isHeld, setHeld] = useState(false);
  return (
    <Pressable accessibilityLabel={t('Hold to see the original')} onPressIn={() => setHeld(true)} onPressOut={() => setHeld(false)} style={StyleSheet.absoluteFill}>
      <PhotoPreview photo={photo} original={isHeld} />
      {isHeld && <View pointerEvents="none" style={{ position: 'absolute', top: 12, alignSelf: 'center', paddingHorizontal: 12, height: 26, borderRadius: 13, justifyContent: 'center', backgroundColor: '#000000B3' }}><T bold size={12}>{t('Original')}</T></View>}
    </Pressable>
  );
}

// Any screen can ask for a photo to be edited and wait for the answer. The editor itself is drawn once, in App.
type Ask = { uri: string; answer: (uri: string | undefined) => void };
let asking: Ask | undefined;
const watchers = new Set<() => void>();
const tell = () => { for (const one of watchers) one(); };
/** Opens the photo editor on this picture. Gives the edited photo's address, the same one if nothing changed, or nothing if cancelled. */
export function editPhoto(uri: string): Promise<string | undefined> {
  // The web has no Skia files to save to: photos go as they are there.
  if (Platform.OS === 'web') return Promise.resolve(uri);
  return new Promise((answer) => { asking?.answer(undefined); asking = { uri, answer }; tell(); });
}
const finish = (uri: string | undefined) => { const one = asking; asking = undefined; tell(); one?.answer(uri); };

/** Put once near the top of the app: shows the editor when a screen asks for one. */
export function PhotoEditorHost() {
  const ask = useSyncExternalStore((change) => { watchers.add(change); return () => { watchers.delete(change); }; }, () => asking);
  if (!ask) return null;
  return (
    <Modal visible animationType="slide" presentationStyle="fullScreen" statusBarTranslucent onRequestClose={() => finish(undefined)}>
      <GestureHandlerRootView style={{ flex: 1 }}><SafeAreaProvider><PhotoEditor key={ask.uri} uri={ask.uri} /></SafeAreaProvider></GestureHandlerRootView>
    </Modal>
  );
}

function PhotoEditor({ uri }: { uri: string }) {
  const insets = useSafeAreaInsets();
  const [tool, setTool] = useState<string>();
  const [problem, setProblem] = useState<string>();
  const [isSaving, setSaving] = useState(false);
  const { photos, photo, change, changeNow, undo, canUndo } = usePhotoSteps(uri, setProblem);
  const done = async () => {
    if (isSaving || !photo) return;
    if (!isEdited(photos)) return finish(uri);
    setSaving(true); setProblem(undefined);
    try {
      const file = new File(Paths.cache, `edited-${makeID()}.jpg`);
      await file.write(await renderPhoto(photo));
      finish(file.uri);
    } catch {
      setProblem(t('Couldn’t save the edited photo. Try again.'));
      setSaving(false);
    }
  };
  return (
    <View style={{ flex: 1, backgroundColor: color.black }}>
      <View style={{ paddingTop: insets.top + 8, paddingHorizontal: 10, paddingBottom: 8, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <PlainButton icon="close" label="Cancel" tone={color.white} onPress={() => finish(undefined)}
          style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: 'rgba(255, 255, 255, 0.08)', borderWidth: 1, borderColor: edge }} />
        <T bold size={16} style={{ flex: 1, textAlign: 'center' }}>{t('Edit photo')}</T>
        <Pressable role="button" accessibilityLabel={t('Undo')} disabled={!canUndo} onPress={undo}
          style={[styles.row, { gap: 5, height: 36, paddingHorizontal: 12, borderRadius: 18, borderWidth: 1, borderColor: edge, opacity: canUndo ? 1 : 0.35 }]}>
          <Icon name="undo" size={15} color={color.white} /><T bold size={13}>{t('Undo')}</T>
        </Pressable>
      </View>
      <View style={{ flex: 1 }}>
        {photo && tool === 'crop' ? <CropTool photo={photo} done={(cropped) => { change(cropped); setTool(undefined); }} />
          : photo ? <HoldToCompare photo={photo} /> : <View style={[StyleSheet.absoluteFill, styles.center]}><AIWave size={7} /></View>}
      </View>
      <PhotoPanels tool={tool} photo={photo} change={change} changeNow={changeNow} />
      {tool !== 'crop' && <ToolPills tools={photoTools} tool={tool} pick={setTool} disabled={!photo} />}
      {!!problem && <T size={13} tone="#FF6961" style={{ paddingHorizontal: 16 }}>{problem}</T>}
      {tool !== 'crop' && (
        <View style={{ flexDirection: 'row', gap: 10, paddingHorizontal: 16, paddingTop: 6, paddingBottom: insets.bottom + 10 }}>
          <T size={12} tone={color.muted} style={{ flex: 1, alignSelf: 'center' }}>{t('Hold the photo to see the original.')}</T>
          <Pressable role="button" onPress={() => void done()} disabled={!photo}
            style={({ pressed }) => [styles.center, { height: 46, minWidth: 96, paddingHorizontal: 24, borderRadius: 23, backgroundColor: pressed ? '#C7C7CC' : '#F5F5F7' }]}>
            {isSaving ? <AIWave size={5} /> : <T bold size={15} tone="#000000">{t('Done')}</T>}
          </Pressable>
        </View>
      )}
    </View>
  );
}
