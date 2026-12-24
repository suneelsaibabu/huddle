import { t } from '../core/language.ts';
import { createContext, useContext, useEffect, useId, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { Dimensions, Keyboard, LayoutAnimation, PanResponder, type KeyboardEvent, Platform, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View, type StyleProp, type TextInputProps, type TextProps, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Defs, G, LinearGradient, Path, Pattern, Rect, Stop } from 'react-native-svg';
import { Icon, iconPaths, type IconName } from './icons.tsx';
import { color, titleFont } from './theme.ts';

/** `bubble` is the darker sheen on the person's own messages. */
type Finish = 'silver' | 'graphite' | 'sky' | 'glass' | 'bubble';
/** Light finishes take dark ink. */
const isLight = (finish: Finish) => finish === 'silver' || finish === 'sky';
const lineOf = (finish: Finish) => (finish === 'silver' ? color.silverLine : finish === 'sky' ? color.skyLine : finish === 'glass' ? color.glassLine : color.graphiteLine);

/** The metal gradient behind buttons. The parent clips it. */
export function Metal({ finish }: { finish: Finish }) {
  const id = useId().replace(/[^a-zA-Z0-9]/g, '');
  const [top, bottom] = finish === 'silver' ? [color.silverTop, color.silverBottom] : finish === 'sky' ? [color.skyTop, color.skyBottom] : finish === 'glass' ? [color.glassTop, color.glassBottom] : finish === 'bubble' ? ['#3A3D44', '#2B2D32'] : [color.graphiteTop, color.graphiteBottom];
  // On phones a percentage-sized Svg keeps its first size, so the gradient covered only part of a button
  // whose text grew after the font loaded. Measuring keeps it the size of the button.
  const [size, setSize] = useState({ width: 0, height: 0 });
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none" aria-hidden
      onLayout={({ nativeEvent: { layout } }) => setSize({ width: layout.width, height: layout.height })}>
      {size.width > 0 && (
        <Svg width={size.width} height={size.height}>
          <Defs>
            <LinearGradient id={id} x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor={top} />
              <Stop offset="1" stopColor={bottom} />
            </LinearGradient>
          </Defs>
          <Rect width={size.width} height={size.height} fill={`url(#${id})`} />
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

/** A small sky-blue picture beside an ad or a story, so the card isn't only words. */
export function Thumb({ icon, size = 64 }: { icon: IconName; size?: number }) {
  return (
    <View aria-hidden style={{ borderRadius: size * 0.24, shadowColor: color.sky, shadowOpacity: 0.45, shadowRadius: 10, shadowOffset: { width: 0, height: 0 }, backgroundColor: color.skyBottom }}>
      <View style={[styles.center, { width: size, height: size, borderRadius: size * 0.24, overflow: 'hidden' }]}>
        <Metal finish="sky" />
        <Icon name={icon} size={size * 0.44} color={color.ink} />
      </View>
    </View>
  );
}

/**
 * The neon light for anything only this person sees, and for talking to AI: a soft blue glow around a quiet edge.
 * `style` sets the size and background; the glow needs a background to follow the shape.
 */
export function NeonFrame({ radius, on = true, style, children }: { radius: number; on?: boolean; style?: StyleProp<ViewStyle>; children?: ReactNode }) {
  return <View style={[{ borderRadius: radius }, on && neonEdge, style]}>{children}</View>;
}

const neonEdge: ViewStyle = {
  // No blue line: the box keeps the app's quiet edge, and only the light around it is blue.
  borderWidth: 1, borderColor: color.fieldLine,
  // Faint and close to the edge, so it lights the box without reaching the words around it.
  shadowColor: color.neonLight, shadowOpacity: 0.32, shadowRadius: 5, shadowOffset: { width: 0, height: 0 },
};

export function T({ size = 15, tone = color.white, bold, style, ...props }: TextProps & { size?: number; tone?: string; bold?: boolean }) {
  return <Text {...props} style={[{ fontSize: size, lineHeight: Math.round(size * 1.38), color: tone, fontWeight: bold ? '600' : '400' }, style]} />;
}

export function Title({ children, size = 30, tone = color.white, glows }: { children: ReactNode; size?: number; tone?: string; glows?: boolean }) {
  return (
    <Text role="heading" style={[{ fontFamily: titleFont, fontSize: size, lineHeight: Math.round(size * 1.25), color: tone }, glows && glow]}>{children}</Text>
  );
}

/** A soft light around the Huddle name, so the matte gray reads as lit. */
const glow = { textShadowColor: 'rgba(255, 255, 255, 0.45)', textShadowRadius: 12, textShadowOffset: { width: 0, height: 0 } };

export function Button({ label, onPress, finish: asked = 'glass', icon, disabled, small, style, hint }: {
  label: string; onPress: () => void; finish?: Finish; icon?: IconName; disabled?: boolean; small?: boolean;
  style?: StyleProp<ViewStyle>; hint?: string;
}) {
  // Main buttons are dark with white words; the quieter graphite ones stay as they are. Color is kept for round buttons.
  const finish: Finish = asked === 'graphite' ? 'graphite' : 'glass';
  const ink = isLight(finish) ? color.ink : color.white;
  return (
    <Pressable role="button" accessibilityLabel={t(hint ?? label)} aria-disabled={disabled} disabled={disabled} onPress={onPress}
      style={({ pressed }) => [styles.button, small && styles.small, {
        borderColor: lineOf(finish), opacity: disabled ? 0.4 : pressed ? 0.75 : 1,
      }, style]}>
      <Metal finish={finish} />
      {icon && <Icon name={icon} size={16} color={ink} />}
      <T bold size={small ? 13 : 15} tone={ink} style={{ textAlign: 'center', flexShrink: 1 }}>{t(label)}</T>
    </Pressable>
  );
}

export function RoundButton({ icon, label, hint, onPress, onLongPress, onPressOut, finish: asked = 'graphite', size = 44, disabled, danger, selected }: {
  icon: IconName; label: string; hint?: string; onPress: () => void; onLongPress?: () => void; onPressOut?: () => void; finish?: Finish; size?: number; disabled?: boolean; danger?: boolean; selected?: boolean;
}) {
  // The bright round buttons, such as send and talk to AI, wear Huddle's sky blue.
  const finish: Finish = asked === 'silver' ? 'sky' : asked;
  return (
    <Pressable role="button" accessibilityLabel={t(label)} accessibilityHint={hint} aria-disabled={disabled} aria-selected={selected} disabled={disabled}
      onPress={onPress} onLongPress={onLongPress} onPressOut={onPressOut}
      style={({ pressed }) => [styles.round, {
        width: size, height: size, borderRadius: size / 2, opacity: disabled ? 0.45 : pressed ? 0.75 : 1,
        borderColor: danger ? color.danger : lineOf(finish),
        backgroundColor: danger ? color.danger : undefined,
      }]}>
      {!danger && <Metal finish={finish} />}
      <Icon name={icon} size={size * 0.44} color={isLight(finish) && !danger ? color.ink : color.white} />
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

export function Avatar({ name, isMe, size = 52, ring }: { name: string; isMe?: boolean; size?: number; ring?: boolean }) {
  const face = (
    <View aria-hidden style={[styles.center, { width: size, height: size, borderRadius: size / 2, backgroundColor: isMe ? color.me : color.friend }]}>
      <Text style={{ fontSize: size * 0.4, fontWeight: '700', color: isMe ? color.white : color.ink }}>{name.slice(0, 1).toUpperCase()}</Text>
    </View>
  );
  return ring ? <View style={{ borderWidth: 2.5, borderColor: color.sky, borderRadius: size, padding: 3 }}>{face}</View> : face;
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
    <NeonFrame radius={18} style={styles.privateBox}>
      <View style={[styles.row, { minHeight: 24 }]}>
        <Icon name="lock" size={14} color={color.bright} />
        <T bold size={12} tone={color.bright} style={{ flex: 1 }}>{t(label)}</T>
        <Icon name="sparkle" size={13} color={color.bright} />
        <T bold size={12} tone={color.bright}>AI</T>
        {onClose && <PlainButton icon="close" label="Dismiss" onPress={onClose} tone={color.muted} style={{ margin: -10, marginLeft: -4 }} />}
      </View>
      {children}
    </NeonFrame>
  );
}

// What people do in Huddle, five to a row. The rows shift sideways so the symbols don't line up.
const wallpaperRows: IconName[][] = [
  ['chats', 'car', 'sparkle', 'food', 'phone'],
  ['film', 'heart', 'globe', 'mic', 'together'],
  ['smile', 'video', 'pin', 'ticket', 'music'],
  ['sparkle', 'food', 'phone', 'chats', 'car'],
  ['globe', 'mic', 'together', 'film', 'heart'],
  ['ticket', 'music', 'smile', 'video', 'pin'],
];
const tilts = [-14, 10, 0, 16, -8, 6, -18];

/** Small, faint symbols of what Huddle does, behind the chats. Text that isn't in a box needs a solid background over it. */
export function Wallpaper() {
  const id = useId().replace(/[^a-zA-Z0-9]/g, '');
  return (
    <View style={[StyleSheet.absoluteFill, { backgroundColor: color.wallpaper, pointerEvents: 'none' }]} aria-hidden>
      <Svg width="100%" height="100%">
        <Defs>
          <Pattern id={id} width={320} height={324} patternUnits="userSpaceOnUse">
            {wallpaperRows.flatMap((row, y) => row.map((name, x) => (
              <G key={`${x}-${y}`} transform={`translate(${16 + 64 * x + 32 * (y % 2)} ${27 + 54 * y}) rotate(${tilts[(y * 5 + x) % tilts.length]}) scale(0.88) translate(-12 -12)`}>
                <Path d={iconPaths[name]} fill="none" stroke="#1A1B1F" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" />
              </G>
            )))}
          </Pattern>
        </Defs>
        <Rect width="100%" height="100%" fill={`url(#${id})`} />
      </Svg>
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
      <Wallpaper />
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
  box: { padding: 12, borderRadius: 16, borderWidth: 1, borderColor: color.edge, backgroundColor: color.surface },
  privateBox: { padding: 12, gap: 10, borderRadius: 18, backgroundColor: color.panel },
  chip: { minHeight: 36, paddingHorizontal: 13, borderRadius: 18, borderWidth: 1, borderColor: color.fieldLine, backgroundColor: color.surface, justifyContent: 'center', overflow: 'hidden' },
});
