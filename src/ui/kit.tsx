import { useScreenSize } from './screenSize.ts';
import { t } from '../core/language.ts';
import { recall, remember } from './remember.ts';
import { createContext, useContext, useEffect, useId, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { Dimensions, Image, Keyboard, PanResponder, Platform, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View, type StyleProp, type TextInputProps, type TextProps, type ViewStyle } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import { scheduleOnRN } from 'react-native-worklets';
import Animated, { useAnimatedKeyboard, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Defs, G, LinearGradient, Path, Pattern, Rect, Stop } from 'react-native-svg';
import { Icon, iconPaths, type IconName } from './icons.tsx';
import { myPhoto } from './myPhoto.ts';
import { color } from './theme.ts';

/** `bubble` fills the person's own messages, `theirs` a friend's: both matte black, so the two look alike but for their line. */
type Finish = 'silver' | 'graphite' | 'bubble' | 'theirs' | 'white';

/**
 * What used to be metal is now flat, as in today's apps: graphite is a raised dark gray, silver is white (for chosen chips),
 * and the person's own message bubbles are the system blue. The parent clips it to its shape.
 */
export function Metal({ finish }: { finish: Finish }) {
  // Your messages: a deep blue to violet glow, lighter at the top, as in today's chat apps.
  if (finish === 'bubble') return <BubbleGlow />;
  const fill = finish === 'silver' ? color.white : finish === 'theirs' ? color.theirs : color.raised;
  return <View style={[StyleSheet.absoluteFill, { backgroundColor: fill }]} pointerEvents="none" aria-hidden />;
}

function BubbleGlow() {
  const id = useId().replace(/[^a-zA-Z0-9]/g, '');
  return (
    <Svg style={StyleSheet.absoluteFill} pointerEvents="none" aria-hidden>
      <Defs>
        {/* Obsidian: black glass, a soft shine across the top. */}
        <LinearGradient id={id} x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor="#2A2A31" />
          <Stop offset="1" stopColor="#18181C" />
        </LinearGradient>
        <LinearGradient id={`${id}s`} x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor="#FFFFFF" stopOpacity="0.16" />
          <Stop offset="0.5" stopColor="#FFFFFF" stopOpacity="0.03" />
          <Stop offset="1" stopColor="#FFFFFF" stopOpacity="0" />
        </LinearGradient>
      </Defs>
      <Rect width="100%" height="100%" fill={`url(#${id})`} />
      <Rect width="100%" height="100%" fill={`url(#${id}s)`} />
    </Svg>
  );
}

/** Dragging a list down slides the keyboard away, as in other chat apps. */
export const dismissMode = Platform.OS === 'ios' ? 'interactive' : 'on-drag';

/**
 * Keeps what's at the bottom of a screen above the keyboard.
 * It measures where the screen is on the phone each time the keyboard moves, so the bar on top,
 * or anything else that shifts the screen, can't leave the message box under the keyboard.
 */
/** Whether the keyboard is open, so tall boxes can shrink and leave room for what's being typed. */
export function useKeyboardShown() {
  const [isShown, setShown] = useState(() => Keyboard.isVisible());
  useEffect(() => {
    const show = Keyboard.addListener('keyboardWillShow', () => setShown(true));
    const shown = Keyboard.addListener('keyboardDidShow', () => setShown(true));
    const hide = Keyboard.addListener('keyboardDidHide', () => setShown(false));
    return () => { show.remove(); shown.remove(); hide.remove(); };
  }, []);
  return isShown;
}

/**
 * Text for a box that changes on every key. It redraws only the box; `push` hands each key to the model, which tells the
 * rest of the app later. A change from outside, such as a suggestion or Send clearing the box, still shows at once.
 */
export function useQuickText(outside: string, push: (text: string) => void): [string, (text: string) => void] {
  const [text, setText] = useState(outside);
  // `outside` can lag behind the keys for a moment, so only a new value that wasn't typed here replaces the words.
  const [seen, setSeen] = useState(outside);
  const [typed, setTyped] = useState(outside);
  if (outside !== seen) {
    setSeen(outside);
    if (outside !== typed) { setText(outside); setTyped(outside); }
  }
  return [text, (next) => { setText(next); setTyped(next); push(next); }];
}

/**
 * A text box that grows a line at a time as the words get longer, up to `tallest`, then scrolls inside, as in WhatsApp.
 * A hidden copy of the words, laid out the same way, is measured, and the box takes its height; the phone's own growing
 * isn't relied on, since it can leave the box one line tall.
 */
export function GrowingInput({ value, shortest, tallest, style, ref, ...props }: Omit<TextInputProps, 'style'> & {
  value: string; shortest: number; tallest: number; style: { paddingHorizontal: number; paddingVertical: number; paddingRight?: number; fontSize: number; color: string; borderRadius?: number };
  ref?: React.Ref<ComponentRef<typeof TextInput>>;
}) {
  const [measured, setMeasured] = useState(shortest);
  const height = Math.min(tallest, Math.max(shortest, Math.ceil(measured)));
  const { color: ink, ...layout } = style;
  // A new last line counts at once, before anything is typed on it.
  const copy = value.endsWith('\n') || !value ? `${value} ` : value;
  return (
    <View style={{ height }}>
      {/* pointerEvents none: on the web this hidden copy sits on top of the box and would catch the taps. */}
      <Text aria-hidden pointerEvents="none" onLayout={(event) => setMeasured(event.nativeEvent.layout.height)}
        // The same line height as the box itself (the phone's own), so each new line adds exactly one line and the words stay centered.
        style={[layout, { position: 'absolute', left: 0, right: 0, top: 0, opacity: 0, fontSize: style.fontSize }]}>{copy}</Text>
      <TextInput ref={ref} {...props} value={value} multiline scrollEnabled={measured > tallest}
        style={[layout, { height, color: ink, textAlignVertical: 'top' }]} />
    </View>
  );
}

/** While something is being edited, such as a message in place, a swipe doesn't put the keyboard away. */
export const keyboardHold = { count: 0 };

export function KeyboardScreen({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const frame = useRef<ComponentRef<typeof View>>(null);
  // How far the screen's bottom sits above the phone's bottom, such as over the tab bar, measured ahead of time.
  const below = useSharedValue(0);
  // The keyboard covers the home bar, so the room kept for it below the message box isn't needed while it's open.
  const homeBar = useSafeAreaInsets().bottom;
  // The keyboard's height on every frame, read on the UI thread, so the message box moves with it as in other 2026 apps.
  const keyboard = useAnimatedKeyboard();
  // A clear swipe down anywhere on the screen puts the keyboard away. It only watches, so taps and scrolling still work.
  // A tap anywhere that isn't a button or a text box puts it away too, as in WhatsApp. Buttons and boxes take their own taps first.
  const swipe = useRef(PanResponder.create({
    onStartShouldSetPanResponder: () => { if (Keyboard.isVisible()) Keyboard.dismiss(); return false; },
    onMoveShouldSetPanResponderCapture: (_event, { dy, dx }) => {
      if (!keyboardHold.count && dy > 14 && Math.abs(dy) > Math.abs(dx) * 1.5 && Keyboard.isVisible()) Keyboard.dismiss();
      return false;
    },
  })).current;
  const measure = () => frame.current?.measureInWindow((_x, y, _width, height) => { below.value = Math.max(0, Dimensions.get('window').height - (y + height)); });
  const room = useAnimatedStyle(() => {
    const covered = keyboard.height.value - below.value;
    // Only a screen that reaches the bottom of the phone keeps room for the home bar.
    return { paddingBottom: covered > 0 ? Math.max(0, covered - (below.value < 1 ? homeBar : 0)) : 0 };
  });
  // Padding doesn't change the screen's own frame, so measuring on layout stays correct while the keyboard is open.
  return <Animated.View ref={frame} onLayout={measure} {...swipe.panHandlers} style={[{ flex: 1 }, room, style]}>{children}</Animated.View>;
}

/**
 * Swiping left or right slides to the next or previous page, such as the next chat filter, the page following the finger.
 * It runs on the UI thread and listens across its whole width, edges included; a drag up or down is left to the list.
 */
export function SwipePages({ onSwipe, enabled = true, children, style }: { onSwipe: (by: 1 | -1) => void; enabled?: boolean; children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const { width } = useScreenSize();
  const shift = useSharedValue(0);
  const latest = useRef(onSwipe);
  useEffect(() => { latest.current = onSwipe; });
  // The new page comes in from the side the finger moved away from.
  const turn = (by: 1 | -1) => {
    latest.current(by);
    shift.value = by * width * 0.35;
    shift.value = withTiming(0, { duration: 170 });
  };
  const swipe = usePanGesture({
    enabled,
    activeOffsetX: [-12, 12],
    failOffsetY: [-12, 12],
    onUpdate: (event) => { 'worklet'; shift.value = event.translationX * 0.9; },
    onDeactivate: (event) => {
      'worklet';
      const goes = !event.canceled && (Math.abs(event.translationX) > width * 0.22 || Math.abs(event.velocityX) > 450);
      const by = event.translationX < 0 ? 1 : -1;
      if (!goes) { shift.value = withTiming(0, { duration: 160 }); return; }
      shift.value = withTiming(-by * width * 0.35, { duration: 90 }, (done) => { if (done) scheduleOnRN(turn, by); });
    },
  });
  const moved = useAnimatedStyle(() => ({ transform: [{ translateX: shift.value }], opacity: 1 - Math.min(0.5, Math.abs(shift.value) / width) }));
  return (
    <GestureDetector gesture={swipe}>
      <Animated.View style={[style, moved]}>{children}</Animated.View>
    </GestureDetector>
  );
}

/**
 * Swiping left or right moves to the next or previous page, such as the next chat filter. It only takes clear sideways swipes,
 * so scrolling up and down and tapping still work.
 */
export function SwipeSides({ onSwipe, children, style }: { onSwipe: (by: 1 | -1) => void; children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const latest = useRef(onSwipe);
  latest.current = onSwipe;
  const swipe = useRef(PanResponder.create({
    onMoveShouldSetPanResponder: (_event, { dx, dy }) => Math.abs(dx) > 24 && Math.abs(dx) > Math.abs(dy) * 2,
    onPanResponderRelease: (_event, { dx, vx }) => { if (Math.abs(dx) > 60 || Math.abs(vx) > 0.5) latest.current(dx < 0 ? 1 : -1); },
    onPanResponderTerminationRequest: () => true,
  })).current;
  return <View {...swipe.panHandlers} style={style}>{children}</View>;
}

/** A small tile beside an ad or a story when it has no picture, so the card isn't only words. */
export function Thumb({ icon, size = 64 }: { icon: IconName; size?: number }) {
  return (
    <View aria-hidden style={[styles.center, { width: size, height: size, borderRadius: Math.round(size * 0.22), backgroundColor: color.surface, borderWidth: 1, borderColor: color.graphiteLine }]}>
      <Icon name={icon} size={size * 0.44} color={color.bright} />
    </View>
  );
}

/** The edge for anything only this person sees, and for talking to AI. `style` sets the size and background. */
export function NeonFrame({ radius, on = true, style, children }: { radius: number; on?: boolean; style?: StyleProp<ViewStyle>; children?: ReactNode }) {
  return <View style={[{ borderRadius: radius }, on && privateEdge, style]}>{children}</View>;
}

/** A clean, solid edge for AI and anything only this person sees, as other chat apps do: no dots or dashes. */
const privateEdge: ViewStyle = { borderWidth: 1, borderColor: '#4A4D55' };

export function T({ size = 15, tone = color.white, bold, style, ...props }: TextProps & { size?: number; tone?: string; bold?: boolean }) {
  return <Text {...props} style={[{ fontSize: size, lineHeight: Math.round(size * 1.38), color: tone, fontWeight: bold ? '600' : '400' }, style]} />;
}

export function Title({ children, size = 30, tone = color.white }: { children: ReactNode; size?: number; tone?: string }) {
  // Bold system type for headings, as in today's apps. Page titles are large.
  return <Text role="heading" style={{ fontSize: size >= 28 ? 34 : size, lineHeight: Math.round((size >= 28 ? 34 : size) * 1.22), fontWeight: '700', letterSpacing: size >= 28 ? 0.3 : 0, color: tone }}>{children}</Text>;
}

export function Button({ label, onPress, finish = 'silver', icon, disabled, small, style, hint }: {
  label: string; onPress: () => void; finish?: Finish; icon?: IconName; disabled?: boolean; small?: boolean;
  style?: StyleProp<ViewStyle>; hint?: string;
}) {
  // The main action is filled blue; others are dark gray. Both take white words.
  // White is a plain black-and-white button, for quiet places such as AI's private answers.
  const isWhite = finish === 'white';
  const ink = isWhite ? '#000000' : color.white;
  const isMain = finish === 'silver';
  return (
    <Pressable role="button" accessibilityLabel={t(hint ?? label)} aria-disabled={disabled} disabled={disabled} onPress={onPress}
      style={({ pressed }) => [styles.button, small && styles.small, {
        backgroundColor: isWhite ? (pressed ? '#D1D1D6' : '#FFFFFF') : isMain ? (pressed ? color.accentPressed : color.accent) : pressed ? color.raisedPressed : color.raised,
        opacity: disabled ? 0.4 : 1, transform: [{ scale: pressed ? 0.97 : 1 }],
      }, style]}>
      {icon && <Icon name={icon} size={16} color={ink} />}
      <T bold size={small ? 13 : 15} tone={ink} style={{ textAlign: 'center', flexShrink: 1 }}>{t(label)}</T>
    </Pressable>
  );
}

/** A round metal button. A graphite one turns silver while it's pressed. */
export function RoundButton({ icon, label, hint, onPress, onLongPress, onPressOut, finish = 'graphite', size = 44, disabled, danger, selected, plain }: {
  icon: IconName; label: string; hint?: string; onPress: () => void; onLongPress?: () => void; onPressOut?: () => void; finish?: Finish; size?: number; disabled?: boolean; danger?: boolean; selected?: boolean;
  /** Black and white: lit is white with a black icon, as when chatting with AI. */ plain?: boolean;
}) {
  // Dark gray with a white icon, the same as ✦ on Status, the mic and speak-to-type too. It turns white with a black icon while
  // it's on, such as while recording or listening; Send is white too. No blue.
  const isWhite = !danger && (!!selected || (finish === 'silver' && icon === 'send'));
  return (
    <Pressable role="button" accessibilityLabel={t(label)} accessibilityHint={hint} aria-disabled={disabled} aria-selected={selected} disabled={disabled}
      onPress={onPress} onLongPress={onLongPress} onPressOut={onPressOut}
      style={({ pressed }) => [styles.round, {
        width: size, height: size, borderRadius: size / 2, opacity: disabled ? 0.45 : 1, transform: [{ scale: pressed ? 0.94 : 1 }],
        borderWidth: 1, borderColor: danger ? color.danger : isWhite ? '#F5F5F7' : color.edge,
        backgroundColor: danger ? color.danger : isWhite ? (pressed ? '#D1D1D6' : '#F5F5F7') : pressed ? '#2C2C2E' : color.surface,
      }]}>
      <Icon name={icon} size={size * 0.44} color={isWhite ? '#000000' : color.white} />
    </Pressable>
  );
}

/** A round shortcut with its name under it, for a row of quick actions. It turns silver while it's pressed. */
export function Shortcut({ icon, label, hint, onPress }: { icon: IconName; label: string; hint?: string; onPress: () => void }) {
  return (
    <Pressable role="button" accessibilityLabel={t(label)} accessibilityHint={hint} onPress={onPress}
      style={({ pressed }) => ({ flex: 1, minWidth: 0, alignItems: 'center', gap: 6, paddingVertical: 2, transform: [{ scale: pressed ? 0.94 : 1 }] })}>
      {({ pressed }) => (
        <>
          <View style={[styles.round, { width: 54, height: 54, borderRadius: 27, backgroundColor: pressed ? color.accent : color.raised }]}>
            <Icon name={icon} size={22} color={pressed ? color.white : color.accent} />
          </View>
          <T bold size={11} tone={color.bright} numberOfLines={2} style={{ textAlign: 'center', lineHeight: 14 }}>{t(label)}</T>
        </>
      )}
    </Pressable>
  );
}

/** A button with no background, for icons in bars and quiet text actions. */
export function PlainButton({ icon, label, text, onPress, tone = color.white, style }: {
  icon?: IconName; label: string; text?: string; onPress: () => void; tone?: string; style?: StyleProp<ViewStyle>;
}) {
  return (
    <Pressable role="button" accessibilityLabel={t(label)} onPress={onPress} style={({ pressed }) => [styles.plain, { opacity: pressed ? 0.6 : 1 }, style]}>
      {icon && <Icon name={icon} color={tone} size={text ? 16 : 22} />}
      {!!text && <T bold size={13} tone={tone}>{t(text)}</T>}
    </Pressable>
  );
}

/** Soft two-tone looks for people without a picture, picked by name, so everyone looks the same on every phone. */
const faces: [string, string][] = [
  ['#E8C9A0', '#B98A5E'], ['#D9B8C4', '#A07A8C'], ['#BFD3C1', '#7FA08A'], ['#E3D5A8', '#B3A06A'], ['#C9C3E0', '#8F87B3'],
  ['#E6B8A6', '#B47D6A'], ['#C2D6D2', '#83A39D'], ['#D8D0C4', '#A39886'], ['#E4E6EA', '#A7ABB2'],
];
const faceOf = (name: string) => faces[[...name].reduce((sum, letter) => sum + letter.charCodeAt(0), 0) % faces.length]!;

/**
 * A person's picture. Their own photo when they've added one, or a soft two-tone circle with their first letter.
 * `photo` shows a friend's picture; your own comes from your profile.
 */
export function Avatar({ name, isMe, size = 52, ring, photo }: { name: string; isMe?: boolean; size?: number; ring?: boolean; photo?: string }) {
  const id = useId().replace(/[^a-zA-Z0-9]/g, '');
  const uri = photo ?? (isMe ? myPhoto() : undefined);
  const [top, bottom] = faceOf(name || '?');
  const face = uri ? (
    <Image aria-hidden source={{ uri }} style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: color.surface }} />
  ) : (
    <View aria-hidden style={[styles.center, { width: size, height: size, borderRadius: size / 2, overflow: 'hidden' }]}>
      <Svg width={size} height={size} style={StyleSheet.absoluteFill}>
        <Defs><LinearGradient id={id} x1="0" y1="0" x2="1" y2="1"><Stop offset="0" stopColor={top} /><Stop offset="1" stopColor={bottom} /></LinearGradient></Defs>
        <Rect width={size} height={size} fill={`url(#${id})`} />
      </Svg>
      <Text style={{ fontSize: size * 0.42, fontWeight: '700', color: '#1B1C1F' }}>{name.slice(0, 1).toUpperCase()}</Text>
    </View>
  );
  return ring ? <View style={{ borderWidth: 2.5, borderColor: color.bright, borderRadius: size, padding: 3 }}>{face}</View> : face;
}

export function Field(props: TextInputProps & { label: string }) {
  const { label, style, ...rest } = props;
  return (
    <TextInput {...rest} accessibilityLabel={t(label)} placeholder={t(rest.placeholder ?? label)} placeholderTextColor={color.faint}
      keyboardAppearance="dark" style={[styles.field, style]} />
  );
}

/** The neon box used for anything only this person can see. */
export function PrivateBox({ label = 'Only you see this', onClose, children }: { label?: string; onClose?: () => void; children: ReactNode }) {
  // Matte black, the same as Write with AI and Edit message: a ✦ badge, who sees it, and a close button.
  return (
    <View style={styles.privateBox}>
      <View style={[styles.row, { gap: 10 }]}>
        <View style={[styles.center, { width: 32, height: 32, borderRadius: 10, borderWidth: 1, borderColor: '#FFFFFF17', backgroundColor: '#151517' }]}>
          <Icon name="sparkle" size={15} color={color.white} />
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <T bold size={16} style={{ lineHeight: 20 }}>Huddle AI</T>
          <View style={[styles.row, { gap: 4 }]}>
            <Icon name="lock" size={11} color={color.faint} />
            <T size={12} tone={color.faint} numberOfLines={1} style={{ flex: 1, lineHeight: 16 }}>{t(label)}</T>
          </View>
        </View>
        {onClose && (
          <Pressable role="button" accessibilityLabel={t('Dismiss')} hitSlop={8} onPress={onClose}
            style={({ pressed }) => [styles.center, { width: 32, height: 32, borderRadius: 16, borderWidth: 1, borderColor: '#FFFFFF17', backgroundColor: pressed ? '#262628' : undefined }]}>
            <Icon name="close" size={14} color={color.soft} />
          </Pressable>
        )}
      </View>
      {children}
    </View>
  );
}

// What people do in Huddle, five to a row. The rows shift sideways so the symbols don't line up.

/** Small, faint symbols of what Huddle does, behind the chats. Text that isn't in a box needs a solid background over it. */
/** Small drawings, as in other chat apps' backgrounds, placed in a loose grid and gently turned. */
const doodleRows: IconName[][] = [
  ['chats', 'car', 'sparkle', 'food', 'phone'],
  ['film', 'heart', 'globe', 'music', 'together'],
  ['smile', 'video', 'pin', 'ticket', 'image'],
  ['sparkle', 'food', 'phone', 'chats', 'car'],
  ['globe', 'music', 'together', 'film', 'heart'],
  ['ticket', 'image', 'smile', 'video', 'pin'],
];
const tilts = [-14, 10, 0, 16, -8, 6, -18];

/**
 * The background behind chats. Plain by default; inside a conversation it can show faint drawings, as other chat apps do.
 * They're drawn barely lighter than the background, so they never compete with the messages.
 */
export function Wallpaper({ doodles }: { doodles?: boolean }) {
  const id = useId().replace(/[^a-zA-Z0-9]/g, '');
  // Dark gray, with small line drawings close together all over it, as in WhatsApp's dark chats: drawn only a little
  // lighter than the background, so the messages always stand out.
  return (
    <View style={[StyleSheet.absoluteFill, { backgroundColor: '#0B0B0C', pointerEvents: 'none' }]} aria-hidden>
      {doodles && (
        <Svg width="100%" height="100%">
          <Defs>
            <Pattern id={id} width={doodleTile} height={doodleTile} patternUnits="userSpaceOnUse">
              {doodleSpots.map((spot, i) => (
                <G key={i} transform={`translate(${spot.x} ${spot.y}) rotate(${spot.tilt}) scale(${spot.scale}) translate(-12 -12)`}>
                  <Path d={iconPaths[spot.name]} fill="none" stroke="#FFFFFF" strokeOpacity={0.075} strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" />
                </G>
              ))}
            </Pattern>
          </Defs>
          <Rect width="100%" height="100%" fill={`url(#${id})`} />
        </Svg>
      )}
    </View>
  );
}
/** The drawings: Huddle's own icons, many kinds, close together, each turned and sized a little differently. */
const doodleTile = 336;
const doodleNames: IconName[] = ['heart', 'smile', 'star', 'gift', 'music', 'camera', 'food', 'car', 'film', 'ticket', 'globe', 'pin', 'sparkle', 'phone', 'video', 'mic', 'bell', 'chats', 'wave', 'beauty', 'shoe', 'tag', 'cash', 'image', 'clock', 'flag', 'store', 'together', 'send', 'receipt', 'live', 'poll'];
const doodleSpots = (() => {
  const spots: { name: IconName; x: number; y: number; tilt: number; scale: number }[] = [];
  const step = 28;
  for (let row = 0; row < doodleTile / step; row += 1) {
    for (let col = 0; col < doodleTile / step; col += 1) {
      const n = row * 12 + col;
      spots.push({ name: doodleNames[(n * 7 + row * 5) % doodleNames.length]!, x: col * step + (row % 2 ? step / 2 : 0) + 4, y: row * step + 14, tilt: tilts[n % tilts.length]!, scale: 0.5 + ((n * 5) % 4) * 0.06 });
    }
  }
  return spots;
})();

/** A tab's scrolling page with a large title. */
/** How much of the bottom the see-through tab bar covers, so a list can scroll clear of it. */
export const TabBarSpace = createContext(0);

/** Something on a page, such as sliding along dots, can hold the page from scrolling up and down while the finger is down. */
export const ScrollHold = createContext<(isHeld: boolean) => void>(() => {});

/** Tapping a tab's button scrolls its page to the top, as in Instagram. */
const toTop = new Map<string, () => void>();
export function scrollPageToTop(title: string) { remember(`page:${title}`, 0); toTop.get(title)?.(); }
/** Lets `scrollPageToTop(name)` scroll this list to the top. */
export function useScrollToTop(name: string, scroller: { current: { scrollTo: (to: { y: number; animated: boolean }) => void } | null }) {
  useEffect(() => {
    const go = () => scroller.current?.scrollTo({ y: 0, animated: true });
    toTop.set(name, go);
    return () => { if (toTop.get(name) === go) toTop.delete(name); };
  }, [name, scroller]);
}

export function Page({ title, children }: { title: string; children: ReactNode }) {
  const insets = useSafeAreaInsets();
  const barSpace = useContext(TabBarSpace);
  const [isHeld, setHeld] = useState(false);
  const scroller = useRef<ComponentRef<typeof ScrollView>>(null);
  useScrollToTop(title, scroller);
  return (
    <ScrollHold.Provider value={setHeld}>
    <View style={{ flex: 1 }}>
      {/* Back on this page, it opens where it was scrolled to. */}
      <ScrollView ref={scroller} scrollEnabled={!isHeld} keyboardDismissMode={dismissMode} style={{ flex: 1 }} keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 20, paddingTop: insets.top + 16, paddingBottom: barSpace + 20, gap: 16 }}
        contentOffset={{ x: 0, y: recall(`page:${title}`) }} scrollEventThrottle={64} onScroll={(event) => remember(`page:${title}`, event.nativeEvent.contentOffset.y)}>
        <Title>{t(title)}</Title>
        {children}
      </ScrollView>
    </View>
    </ScrollHold.Provider>
  );
}

/** The web draws the switched-on thumb with its own setting. */
const webThumb = Platform.OS === 'web' ? { activeThumbColor: '#FFFFFF' } : {};
/** Green when on, grey when off, with the word beside it, so it's clear at a glance. */
export const switchOn = '#30D158';

export function Choice({ label, name = label, value, onChange, isLast, about }: { label: string; name?: string; value: boolean; onChange: (value: boolean) => void; isLast?: boolean;
  /** A short line under the label saying what it does. */ about?: string }) {
  return (
    <View style={[styles.row, { minHeight: 52, gap: 12, paddingVertical: about ? 10 : 0, borderBottomWidth: isLast ? 0 : StyleSheet.hairlineWidth, borderColor: color.line }]}>
      <View style={{ flex: 1, gap: 3 }}>
        <T size={14}>{label}</T>
        {!!about && <T size={12} tone={color.muted} style={{ lineHeight: 16 }}>{about}</T>}
      </View>
      <T bold size={12} tone={value ? switchOn : color.faint} style={{ minWidth: 24, textAlign: 'right' }}>{t(value ? 'On' : 'Off')}</T>
      <Switch {...webThumb} accessibilityLabel={name} value={value} onValueChange={onChange} trackColor={{ true: switchOn, false: '#3A3C42' }} thumbColor="#FFFFFF" ios_backgroundColor="#3A3C42" />
    </View>
  );
}

export const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  center: { alignItems: 'center', justifyContent: 'center' },
  button: {
    minHeight: 48, paddingHorizontal: 18, borderRadius: 24, overflow: 'hidden',
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6,
  },
  small: { minHeight: 38, borderRadius: 19, paddingHorizontal: 14 },
  round: { alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  plain: { minWidth: 44, minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  field: {
    minHeight: 50, borderRadius: 12, borderWidth: 0, backgroundColor: color.card2,
    paddingHorizontal: 16, fontSize: 17, color: color.white,
  },
  box: { padding: 14, borderRadius: 18, backgroundColor: color.card2 },
  // Matte gray, with no blue: AI's private answers read like a quiet note.
  privateBox: { padding: 14, gap: 12, borderRadius: 24, borderWidth: 1, borderColor: '#FFFFFF1F', backgroundColor: '#0A0A0B' },
  /** The thin gray line between rows in a list, such as chats and calls. */
  divider: { borderBottomWidth: StyleSheet.hairlineWidth, borderColor: color.hairline },
  chip: { minHeight: 36, paddingHorizontal: 14, borderRadius: 18, backgroundColor: color.card2, justifyContent: 'center', overflow: 'hidden' },
});
