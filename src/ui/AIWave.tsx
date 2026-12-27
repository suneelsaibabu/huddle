// While AI is writing: three dots rising and falling one after another, like a wave, in place of a spinner.
import { useEffect } from 'react';
import { View } from 'react-native';
import Animated, { Easing, cancelAnimation, useAnimatedStyle, useSharedValue, withDelay, withRepeat, withSequence, withTiming } from 'react-native-reanimated';
import { color } from './theme.ts';

export function AIWave({ size = 6, tint = color.white }: { size?: number; tint?: string }) {
  return (
    <View accessibilityLabel="AI is writing" style={{ flexDirection: 'row', alignItems: 'center', gap: size * 0.6, height: size * 3 }}>
      {[0, 1, 2].map((dot) => <Dot key={dot} delay={dot * 140} size={size} tint={tint} />)}
    </View>
  );
}

function Dot({ delay, size, tint }: { delay: number; size: number; tint: string }) {
  const lift = useSharedValue(0);
  useEffect(() => {
    lift.value = withDelay(delay, withRepeat(withSequence(
      withTiming(1, { duration: 320, easing: Easing.out(Easing.quad) }),
      withTiming(0, { duration: 320, easing: Easing.in(Easing.quad) }),
      withTiming(0, { duration: 260 }),
    ), -1, false));
    return () => cancelAnimation(lift);
  }, [delay, lift]);
  const look = useAnimatedStyle(() => ({ opacity: 0.45 + lift.value * 0.55, transform: [{ translateY: -lift.value * size * 0.9 }] }));
  return <Animated.View style={[{ width: size, height: size, borderRadius: size / 2, backgroundColor: tint }, look]} />;
}
