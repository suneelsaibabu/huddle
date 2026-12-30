import { useScreenSize } from './screenSize.ts';
import type { ReactNode } from 'react';
import { Keyboard } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { color } from './theme.ts';

/** How close to the left edge a swipe must start on a page that keeps sideways drags for itself, as on iPhone. */
const edge = 24;

/**
 * A page that goes back when swiped from left to right, as in WhatsApp: it follows the finger, and slides away once dragged
 * a third of the way or flicked; a short drag springs it back. Every full page opened over another uses it, so they all go
 * back the same way. The swipe starts anywhere on the page, unless `edgeOnly` is set for a page with sideways drags of its
 * own, such as a seat map; then only from the left edge. A drag up or down, or to the left, is left to the page.
 */
export function SwipeBack({ close, children, edgeOnly = false }: {
  /** Always the same function, such as goBack. */
  close: () => unknown;
  children: ReactNode;
  edgeOnly?: boolean;
}) {
  const { width } = useScreenSize();
  const shift = useSharedValue(0);
  // If going back only closed something over this page, such as a booking code, the page comes back into place.
  const finish = () => { close(); shift.value = 0; };
  const swipe = usePanGesture({
    // A page with its own sideways drags only listens along the left edge; the others, across the whole page.
    hitSlop: edgeOnly ? { left: 0, width: edge } : undefined,
    activeOffsetX: edgeOnly ? 10 : 18,
    failOffsetX: -12,
    failOffsetY: [-14, 14],
    onActivate: () => { 'worklet'; scheduleOnRN(hideKeyboard); },
    onUpdate: (event) => { 'worklet'; shift.value = Math.max(0, event.translationX); },
    onDeactivate: (event) => {
      'worklet';
      const goes = !event.canceled && (event.translationX > width * 0.3 || event.velocityX > 500);
      shift.value = withTiming(goes ? width : 0, { duration: goes ? 140 : 160 }, (done) => { if (done && goes) scheduleOnRN(finish); });
    },
  });
  const moved = useAnimatedStyle(() => ({ transform: [{ translateX: shift.value }] }));
  return (
    <GestureDetector gesture={swipe}>
      <Animated.View style={[{ flex: 1, backgroundColor: color.black }, moved]}>{children}</Animated.View>
    </GestureDetector>
  );
}

/** Put away the keyboard; a plain function, so the UI thread can ask for it. */
function hideKeyboard() { Keyboard.dismiss(); }
