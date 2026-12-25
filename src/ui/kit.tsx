import { t } from '../core/language.ts';
import { useId, type ReactNode } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View, type StyleProp, type TextInputProps, type TextProps, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Defs, G, LinearGradient, Path, Pattern, RadialGradient, Rect, Stop } from 'react-native-svg';
import { Icon, iconPaths, type IconName } from './icons.tsx';
import { color, titleFont } from './theme.ts';

/** `bubble` is the darker sheen on the person's own messages. */
type Finish = 'silver' | 'graphite' | 'bubble';

/** The metal behind buttons: graphite is a round sheen lit from the top, silver a polished gradient. Both carry a soft shine along the top edge. The parent clips it. */
export function Metal({ finish }: { finish: Finish }) {
  const id = useId().replace(/[^a-zA-Z0-9]/g, '');
  const [top, bottom] = finish === 'silver' ? [color.silverTop, color.silverBottom] : finish === 'bubble' ? ['#3A3D44', '#2B2D32'] : [color.graphiteLit, color.graphiteBottom];
  const shine = finish === 'silver' ? 0.55 : finish === 'graphite' ? 0.14 : 0;
  return (
    <Svg style={StyleSheet.absoluteFill} width="100%" height="100%" aria-hidden>
      <Defs>
        {finish === 'graphite'
          ? (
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
      <Rect width="100%" height="100%" fill={`url(#${id})`} />
      {shine > 0 && <Rect width="100%" height="100%" fill={`url(#${id}s)`} />}
    </Svg>
  );
}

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
  const ink = finish === 'silver' ? color.ink : color.white;
  return (
    <Pressable role="button" accessibilityLabel={t(hint ?? label)} aria-disabled={disabled} disabled={disabled} onPress={onPress}
      style={({ pressed }) => [styles.button, small && styles.small, {
        borderColor: finish === 'silver' ? color.silverLine : color.graphiteLine, opacity: disabled ? 0.4 : 1,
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
  const litWhen = (pressed: boolean) => !danger && (finish === 'silver' || (pressed && !disabled));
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

export function Avatar({ name, isMe, size = 52, ring }: { name: string; isMe?: boolean; size?: number; ring?: boolean }) {
  const face = (
    <View aria-hidden style={[styles.center, { width: size, height: size, borderRadius: size / 2, backgroundColor: isMe ? color.me : color.friend }]}>
      <Text style={{ fontSize: size * 0.4, fontWeight: '700', color: isMe ? color.white : color.ink }}>{name.slice(0, 1).toUpperCase()}</Text>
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

/** The dashed box used for anything only this person can see. */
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
export function Page({ title, children }: { title: string; children: ReactNode }) {
  const insets = useSafeAreaInsets();
  return (
    <ScrollView style={{ flex: 1 }} keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 20, paddingTop: insets.top + 16, gap: 16 }}>
      <Title>{t(title)}</Title>
      {children}
    </ScrollView>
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
  box: { padding: 12, borderRadius: 16, backgroundColor: color.surface },
  privateBox: { padding: 12, gap: 10, borderRadius: 18, borderWidth: 1.5, borderStyle: 'dashed', borderColor: color.dashed, backgroundColor: color.panel },
  chip: { minHeight: 36, paddingHorizontal: 13, borderRadius: 12, borderWidth: 1, borderColor: color.graphiteLine, backgroundColor: color.graphiteMid, justifyContent: 'center', overflow: 'hidden' },
});
