import { t } from '../core/language.ts';
import { createContext, useContext, useEffect, useId, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { Dimensions, Image, Keyboard, LayoutAnimation, PanResponder, type KeyboardEvent, Platform, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View, type StyleProp, type TextInputProps, type TextProps, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Defs, G, LinearGradient, Path, Pattern, RadialGradient, Rect, Stop } from 'react-native-svg';
import { Icon, iconPaths, type IconName } from './icons.tsx';
import { myPhoto } from './myPhoto.ts';
import { color, titleFont } from './theme.ts';

/** `bubble` is the darker sheen on the person's own messages. */
type Finish = 'silver' | 'graphite' | 'bubble';
/** Silver takes dark ink. */
const isLight = (finish: Finish) => finish === 'silver';
const lineOf = (finish: Finish) => (finish === 'silver' ? color.silverLine : color.graphiteLine);

/** The metal behind buttons: graphite is a round sheen lit from the top, silver a polished gradient. Both carry a soft shine along the top edge. The parent clips it. */
export function Metal({ finish }: { finish: Finish }) {
  const id = useId().replace(/[^a-zA-Z0-9]/g, '');
  const [top, bottom] = finish === 'silver' ? [color.silverTop, color.silverBottom] : finish === 'bubble' ? ['#3A3D44', '#2B2D32'] : [color.graphiteLit, color.graphiteBottom];
  const shine = finish === 'silver' ? 0.55 : finish === 'graphite' ? 0.14 : 0;
  // On phones a percentage-sized Svg keeps its first size, so the gradient covered only part of a button
  // whose text grew after the font loaded. Measuring keeps it the size of the button.
  const [size, setSize] = useState({ width: 0, height: 0 });
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none" aria-hidden
      onLayout={({ nativeEvent: { layout } }) => setSize({ width: layout.width, height: layout.height })}>
      {size.width > 0 && (
        <Svg width={size.width} height={size.height}>
          <Defs>
            {finish === 'graphite' ? (
              <RadialGradient id={id} cx="50%" cy="20%" rx="80%" ry="90%" fx="50%" fy="20%">
                <Stop offset="0" stopColor={top} />
                <Stop offset="1" stopColor={bottom} />
              </RadialGradient>
            ) : (
            <LinearGradient id={id} x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor={top} />
              <Stop offset="1" stopColor={bottom} />
            </LinearGradient>
            )}
            <LinearGradient id={`${id}s`} x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor="#FFFFFF" stopOpacity={shine} />
              <Stop offset="0.35" stopColor="#FFFFFF" stopOpacity={0} />
            </LinearGradient>
          </Defs>
          <Rect width={size.width} height={size.height} fill={`url(#${id})`} />
          {shine > 0 && <Rect width={size.width} height={size.height} fill={`url(#${id}s)`} />}
        </Svg>
      )}
    </View>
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

export function KeyboardScreen({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const frame = useRef<ComponentRef<typeof View>>(null);
  // Where the screen is on the phone, measured ahead of time, so the screen moves together with the keyboard.
  const place = useRef({ y: 0, height: 0 });
  const [space, setSpace] = useState(0);
  // The keyboard covers the home bar, so the room kept for it below the message box isn't needed while it's open.
  const homeBar = useSafeAreaInsets().bottom;
  // A clear swipe down anywhere on the screen puts the keyboard away. It only watches, so taps and scrolling still work.
  const swipe = useRef(PanResponder.create({
    onMoveShouldSetPanResponderCapture: (_event, { dy, dx }) => {
      if (dy > 14 && Math.abs(dy) > Math.abs(dx) * 1.5 && Keyboard.isVisible()) Keyboard.dismiss();
      return false;
    },
  })).current;
  const measure = () => frame.current?.measureInWindow((_x, y, _width, height) => { place.current = { y, height }; });

  useEffect(() => {
    if (Platform.OS === 'web') return;
    const animate = (event: KeyboardEvent) => {
      if (event.duration) LayoutAnimation.configureNext({ duration: event.duration, update: { duration: event.duration, type: LayoutAnimation.Types.keyboard } });
    };
    const moved = (event: KeyboardEvent) => {
      const { y, height } = place.current;
      const covered = y + height - event.endCoordinates.screenY;
      // Only a screen that reaches the bottom of the phone keeps room for the home bar.
      const reachesBottom = y + height >= Dimensions.get('window').height - 1;
      animate(event);
      setSpace(covered > 0 ? Math.max(0, covered - (reachesBottom ? homeBar : 0)) : 0);
    };
    const hidden = (event: KeyboardEvent) => { animate(event); setSpace(0); };
    const subscriptions = Platform.OS === 'ios'
      ? [Keyboard.addListener('keyboardWillChangeFrame', moved), Keyboard.addListener('keyboardWillHide', hidden)]
      : [Keyboard.addListener('keyboardDidShow', moved), Keyboard.addListener('keyboardDidHide', hidden)];
    return () => subscriptions.forEach((subscription) => subscription.remove());
  }, [homeBar]);
  // Padding doesn't change the screen's own frame, so measuring on layout stays correct while the keyboard is open.
  return <View ref={frame} onLayout={measure} {...swipe.panHandlers} style={[{ flex: 1, paddingBottom: space }, style]}>{children}</View>;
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
  return <Text role="heading" style={{ fontFamily: titleFont, fontSize: size, lineHeight: Math.round(size * 1.25), color: tone }}>{children}</Text>;
}

export function Button({ label, onPress, finish = 'silver', icon, disabled, small, style, hint }: {
  label: string; onPress: () => void; finish?: Finish; icon?: IconName; disabled?: boolean; small?: boolean;
  style?: StyleProp<ViewStyle>; hint?: string;
}) {
  const ink = isLight(finish) ? color.ink : color.white;
  return (
    <Pressable role="button" accessibilityLabel={t(hint ?? label)} aria-disabled={disabled} disabled={disabled} onPress={onPress}
      style={({ pressed }) => [styles.button, small && styles.small, {
        borderColor: lineOf(finish), opacity: disabled ? 0.4 : 1,
        transform: [{ scale: pressed ? 0.96 : 1 }],
      }, style]}>
      <Metal finish={finish} />
      {icon && <Icon name={icon} size={16} color={ink} />}
      <T bold size={small ? 13 : 15} tone={ink} style={{ textAlign: 'center', flexShrink: 1 }}>{t(label)}</T>
    </Pressable>
  );
}

/** A round metal button. A graphite one turns silver while it's pressed. */
export function RoundButton({ icon, label, hint, onPress, onLongPress, onPressOut, finish = 'graphite', size = 44, disabled, danger, selected }: {
  icon: IconName; label: string; hint?: string; onPress: () => void; onLongPress?: () => void; onPressOut?: () => void; finish?: Finish; size?: number; disabled?: boolean; danger?: boolean; selected?: boolean;
}) {
  const litWhen = (pressed: boolean) => !danger && (finish === 'silver' || !!selected || (pressed && !disabled));
  return (
    <Pressable role="button" accessibilityLabel={t(label)} accessibilityHint={hint} aria-disabled={disabled} aria-selected={selected} disabled={disabled}
      onPress={onPress} onLongPress={onLongPress} onPressOut={onPressOut}
      style={({ pressed }) => [styles.round, {
        width: size, height: size, borderRadius: size / 2, opacity: disabled ? 0.45 : 1, transform: [{ scale: pressed ? 0.94 : 1 }],
        borderColor: danger ? color.danger : litWhen(pressed) ? color.silverLine : color.graphiteLine,
        backgroundColor: danger ? color.danger : undefined,
      }]}>
      {({ pressed }) => (
        <>
          {!danger && <Metal finish={litWhen(pressed) ? 'silver' : finish} />}
          <Icon name={icon} size={size * 0.44} color={litWhen(pressed) ? color.ink : color.white} />
        </>
      )}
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
          <View style={[styles.round, { width: 54, height: 54, borderRadius: 27, borderColor: pressed ? color.silverLine : color.graphiteLine }]}>
            <Metal finish={pressed ? 'silver' : 'graphite'} />
            <Icon name={icon} size={22} color={pressed ? color.ink : color.white} />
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
      {text && <T bold size={13} tone={tone}>{t(text)}</T>}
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
  return (
    <View style={styles.privateBox}>
      <View style={[styles.row, { minHeight: 24 }]}>
        <Icon name="lock" size={14} color={color.bright} />
        <T bold size={12} tone={color.bright} style={{ flex: 1 }}>{t(label)}</T>
        <Icon name="sparkle" size={13} color={color.bright} />
        <T bold size={12} tone={color.bright}>AI</T>
        {onClose && <PlainButton icon="close" label="Dismiss" onPress={onClose} tone={color.muted} style={{ margin: -10, marginLeft: -4 }} />}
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
  return (
    <View style={[StyleSheet.absoluteFill, { backgroundColor: color.wallpaper, pointerEvents: 'none' }]} aria-hidden>
      {doodles && (
        <Svg width="100%" height="100%">
          <Defs>
            <Pattern id={id} width={290} height={300} patternUnits="userSpaceOnUse">
              {doodleRows.flatMap((row, y) => row.map((name, x) => (
                <G key={`${x}-${y}`} transform={`translate(${14 + 58 * x + 29 * (y % 2)} ${25 + 50 * y}) rotate(${tilts[(y * 5 + x) % tilts.length]}) scale(0.78) translate(-12 -12)`}>
                  <Path d={iconPaths[name]} fill="none" stroke="#18191D" strokeWidth={1.4} strokeLinecap="round" strokeLinejoin="round" />
                </G>
              )))}
            </Pattern>
          </Defs>
          <Rect width="100%" height="100%" fill={`url(#${id})`} />
        </Svg>
      )}
    </View>
  );
}

/** A tab's scrolling page with a large title. */
/** How much of the bottom the see-through tab bar covers, so a list can scroll clear of it. */
export const TabBarSpace = createContext(0);

export function Page({ title, children }: { title: string; children: ReactNode }) {
  const insets = useSafeAreaInsets();
  const barSpace = useContext(TabBarSpace);
  return (
    <View style={{ flex: 1 }}>
      <ScrollView keyboardDismissMode={dismissMode} style={{ flex: 1 }} keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 20, paddingTop: insets.top + 16, paddingBottom: barSpace + 20, gap: 16 }}>
        <Title>{t(title)}</Title>
        {children}
      </ScrollView>
    </View>
  );
}

/** The web draws the switched-on thumb with its own setting. */
const webThumb = Platform.OS === 'web' ? { activeThumbColor: color.ink } : {};

export function Choice({ label, name = label, value, onChange }: { label: string; name?: string; value: boolean; onChange: (value: boolean) => void }) {
  return (
    <View style={[styles.row, { minHeight: 48, borderBottomWidth: 1, borderColor: color.line }]}>
      <T size={14} style={{ flex: 1 }}>{label}</T>
      <Switch {...webThumb} accessibilityLabel={name} value={value} onValueChange={onChange} trackColor={{ true: color.soft, false: '#3A3C42' }} thumbColor={value ? color.ink : color.soft} />
    </View>
  );
}

export const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  center: { alignItems: 'center', justifyContent: 'center' },
  button: {
    minHeight: 48, paddingHorizontal: 14, borderRadius: 14, borderWidth: 1, overflow: 'hidden',
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6,
  },
  small: { minHeight: 40, borderRadius: 12 },
  round: { alignItems: 'center', justifyContent: 'center', borderWidth: 1, overflow: 'hidden' },
  plain: { minWidth: 44, minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  field: {
    minHeight: 54, borderRadius: 14, borderWidth: 1, borderColor: color.fieldLine, backgroundColor: color.field,
    paddingHorizontal: 16, fontSize: 17, color: color.white,
  },
  box: { padding: 12, borderRadius: 16, borderWidth: 1, borderColor: color.edge, backgroundColor: color.card },
  privateBox: { padding: 14, gap: 10, borderRadius: 18, borderWidth: 1, borderColor: '#3A3C42', backgroundColor: '#16171A' },
  /** The thin gray line between rows in a list, such as chats and calls. */
  divider: { borderBottomWidth: StyleSheet.hairlineWidth, borderColor: '#2A2C31' },
  chip: { minHeight: 36, paddingHorizontal: 13, borderRadius: 12, borderWidth: 1, borderColor: color.graphiteLine, backgroundColor: color.graphiteMid, justifyContent: 'center', overflow: 'hidden' },
});
