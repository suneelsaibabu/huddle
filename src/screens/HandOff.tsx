import { Linking, Platform, Pressable } from 'react-native';
import { Metal, T, styles } from '../ui/kit.tsx';
import { color } from '../ui/theme.ts';

/** A link to the site or app where the person books or buys. Huddle itself never orders or pays there. */
export function AppLink({ label, url, isQuiet }: { label: string; url: string; isQuiet?: boolean }) {
  const web = { href: url, hrefAttrs: { target: '_blank', rel: 'noopener' } };
  return (
    <Pressable role="link" accessibilityLabel={label} {...(Platform.OS === 'web' ? web : { onPress: () => void Linking.openURL(url).catch(() => {}) })}
      style={[styles.button, isQuiet && { minHeight: 40, flex: 1 }, { borderColor: isQuiet ? color.lineStrong : color.silverLine }]}>
      <Metal finish={isQuiet ? 'graphite' : 'silver'} />
      <T bold size={isQuiet ? 14 : undefined} tone={isQuiet ? color.white : color.ink}>{label}</T>
    </Pressable>
  );
}
