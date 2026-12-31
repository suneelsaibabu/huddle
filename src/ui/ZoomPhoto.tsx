import { useWindowDimensions } from 'react-native';
import { GestureDetector, useExclusiveGestures, usePanGesture, usePinchGesture, useSimultaneousGestures, useTapGesture } from 'react-native-gesture-handler';
import Animated, { interpolate, useAnimatedStyle, useSharedValue, withSpring, withTiming, type SharedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { t } from '../core/language.ts';

const most = 5;
const spring = { damping: 22, stiffness: 240 };

/**
 * A full-screen picture, as in the phone's Photos: pinch out to zoom in and back in to zoom out, as often as you like; drag
 * to look around while zoomed; double-tap to zoom in or back. When it isn't zoomed, a tap or a swipe up or down closes it.
 */
export function ZoomPhoto({ uri, headers, close, fade }: { uri: string; headers?: Record<string, string>; close: () => void; /** 1 to 0 as it's swiped away, for the black behind. */ fade: SharedValue<number> }) {
  const { width, height } = useWindowDimensions();
  const scale = useSharedValue(1);
  const startScale = useSharedValue(1);
  const x = useSharedValue(0);
  const y = useSharedValue(0);
  const startX = useSharedValue(0);
  const startY = useSharedValue(0);
  const drop = useSharedValue(0);

  // Keeps a zoomed picture from sliding off the screen.
  const clampX = (value: number, at: number) => { 'worklet'; const room = (width * (at - 1)) / 2; return Math.min(room, Math.max(-room, value)); };
  const clampY = (value: number, at: number) => { 'worklet'; const room = (height * (at - 1)) / 2; return Math.min(room, Math.max(-room, value)); };
  const reset = () => { 'worklet'; scale.set(withSpring(1, spring)); x.set(withSpring(0, spring)); y.set(withSpring(0, spring)); startScale.set(1); };
  const shut = (down: boolean) => {
    'worklet';
    drop.set(withTiming(down ? height : -height, { duration: 180 }, (isDone) => { if (isDone) scheduleOnRN(close); }));
  };

  const pinch = usePinchGesture({
    onActivate: () => { 'worklet'; startScale.set(scale.value); startX.set(x.value); startY.set(y.value); },
    onUpdate: (event) => {
      'worklet';
      scale.set(Math.min(most, Math.max(0.8, startScale.value * event.scale)));
    },
    onDeactivate: () => {
      'worklet';
      if (scale.value <= 1.02) reset();
      else { startScale.set(scale.value); x.set(withSpring(clampX(x.value, scale.value), spring)); y.set(withSpring(clampY(y.value, scale.value), spring)); }
    },
  });
  const pan = usePanGesture({
    onActivate: () => { 'worklet'; startX.set(x.value); startY.set(y.value); },
    onUpdate: (event) => {
      'worklet';
      if (scale.value > 1.02) { x.set(clampX(startX.value + event.translationX, scale.value)); y.set(clampY(startY.value + event.translationY, scale.value)); }
      else if (event.numberOfPointers === 1) { drop.set(event.translationY); fade.set(interpolate(Math.abs(event.translationY), [0, 400], [1, 0.2])); }
    },
    onDeactivate: (event) => {
      'worklet';
      if (scale.value > 1.02) return;
      if (Math.abs(event.translationY) > 110 || Math.abs(event.velocityY) > 900) shut(event.translationY > 0);
      else { drop.set(withSpring(0, spring)); fade.set(withTiming(1)); }
    },
  });
  const doubleTap = useTapGesture({
    numberOfTaps: 2,
    onActivate: () => { 'worklet'; if (scale.value > 1.02) reset(); else { scale.set(withSpring(2.5, spring)); startScale.set(2.5); } },
  });
  const tap = useTapGesture({ onActivate: () => { 'worklet'; if (scale.value <= 1.02) scheduleOnRN(close); } });
  const gesture = useSimultaneousGestures(pinch, pan, useExclusiveGestures(doubleTap, tap));

  const moves = useAnimatedStyle(() => ({ transform: [{ translateY: drop.value + y.value }, { translateX: x.value }, { scale: scale.value }] }));
  return (
    <GestureDetector gesture={gesture}>
      <Animated.View style={{ flex: 1 }} accessibilityHint={t('Pinch to zoom. Tap or swipe to close.')}>
        <Animated.Image source={{ uri, ...(headers && { headers }) }} style={[{ flex: 1 }, moves]} resizeMode="contain" accessibilityLabel={t('Photo')} />
      </Animated.View>
    </GestureDetector>
  );
}
