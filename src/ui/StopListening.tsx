// While the mic listens, its button turns into a red stop button, so it's plain how to stop. The same in Ask AI and chats.
import { Pressable, View } from 'react-native';
import { t } from '../core/language.ts';
import { styles } from './kit.tsx';

export const stopRed = '#FF3B30';

export function StopListening({ size = 48, stop, onLongPress }: { size?: number; stop: () => void; onLongPress?: () => void }) {
  return (
    <Pressable role="button" accessibilityLabel={t('Stop listening')} hitSlop={8} onPress={stop} onLongPress={onLongPress} delayLongPress={450}
      style={({ pressed }) => [styles.center, { width: size, height: size, borderRadius: size / 2, backgroundColor: pressed ? '#C9302A' : stopRed }]}>
      <View aria-hidden style={{ width: size * 0.34, height: size * 0.34, borderRadius: 4, backgroundColor: '#FFFFFF' }} />
    </Pressable>
  );
}
