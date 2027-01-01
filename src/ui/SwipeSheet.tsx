import { useEffect, type ReactNode } from 'react';
import { Keyboard, KeyboardAvoidingView, Platform, Pressable, View, useWindowDimensions, type StyleProp, type ViewStyle } from 'react-native';
import { Modal } from './Modal.tsx';
import { GestureDetector, GestureHandlerRootView, usePanGesture } from 'react-native-gesture-handler';
import Animated, { interpolate, useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { t } from '../core/language.ts';

/** Every sheet's matte black. */
export const sheetBlack = '#0A0A0B';

/**
 * A box that slides up from the bottom, as in the phone's own apps. Dragging its top part down, the grab bar and the header,
 * pulls it down with the finger, and letting go far or fast enough puts it away; a short drag springs it back. Tapping the dim
 * space above, or the phone's back, puts it away too. Every sheet of this kind uses it, so all of them close the same way.
 */
export function SwipeSheet({ close, header, children, style, avoidsKeyboard, dragsAnywhere }: {
  close: () => void;
  /** The sheet's top, under the grab bar: dragging here pulls the sheet down. */
  header?: ReactNode;
  children?: ReactNode;
  /** The sheet's own size, such as its height. */
  style?: StyleProp<ViewStyle>;
  /** Moves the sheet up over the keyboard, for a sheet with a text box. */
  avoidsKeyboard?: boolean;
  /** For a sheet with no up-and-down scrolling, such as photos: dragging down anywhere on it pulls it down, while sideways
   *  swipes still go to what's inside. */
  dragsAnywhere?: boolean;
}) {
  const { height: screen } = useWindowDimensions();
  const y = useSharedValue(screen);
  useEffect(() => { y.set(withTiming(0, { duration: 260 })); }, [y]);
  const shut = () => {
    'worklet';
    y.set(withTiming(screen, { duration: 200 }, (isDone) => { if (isDone) scheduleOnRN(close); }));
  };
  const drag = usePanGesture({
    onUpdate: (event) => { 'worklet'; y.set(Math.max(0, event.translationY)); },
    onDeactivate: (event) => {
      'worklet';
      if (event.translationY > 110 || event.velocityY > 900) shut();
      else y.set(withSpring(0, { damping: 22, stiffness: 260 }));
    },
  });
  // Anywhere on the sheet: it starts only on a clear move down, and gives way to a sideways swipe.
  const dragAll = usePanGesture({
    activeOffsetY: [-10000, 12], failOffsetX: [-14, 14], enabled: !!dragsAnywhere,
    onUpdate: (event) => { 'worklet'; y.set(Math.max(0, event.translationY)); },
    onDeactivate: (event) => {
      'worklet';
      if (event.translationY > 110 || event.velocityY > 900) shut();
      else y.set(withSpring(0, { damping: 22, stiffness: 260 }));
    },
  });
  const moves = useAnimatedStyle(() => ({ transform: [{ translateY: y.value }] }));
  const dims = useAnimatedStyle(() => ({ opacity: interpolate(y.value, [0, screen], [1, 0]) }));
  const body = (
    <>
      <Animated.View style={[{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: '#000000AA' }, dims]}>
        {/* With the keyboard up, a tap above the sheet only puts the keyboard away; the next tap closes. */}
        <Pressable aria-hidden onPress={() => { if (Keyboard.isVisible()) Keyboard.dismiss(); else shut(); }} style={{ flex: 1 }} />
      </Animated.View>
      <View style={{ flex: 1 }} pointerEvents="box-none" />
      <Animated.View style={[{ borderTopLeftRadius: 28, borderTopRightRadius: 28, backgroundColor: sheetBlack, borderWidth: 1, borderBottomWidth: 0, borderColor: '#FFFFFF1F', overflow: 'hidden' }, style, moves]}>
        <GestureDetector gesture={drag}>
          <View accessibilityHint={t('Swipe down to close')} onTouchEnd={() => { if (Platform.OS !== 'web') Keyboard.dismiss(); }}>
            <View style={{ alignItems: 'center', paddingTop: 8, paddingBottom: 6 }}>
              <View style={{ width: 38, height: 5, borderRadius: 3, backgroundColor: '#FFFFFF38' }} />
            </View>
            {header}
          </View>
        </GestureDetector>
        {/* A tap on the sheet's empty space puts the keyboard away. Buttons and text boxes inside still get their own taps. */}
        {/* On the web there's no phone keyboard, and putting it away would take the click away from the text box. */}
        {dragsAnywhere ? <GestureDetector gesture={dragAll}><View style={{ flexShrink: 1, flexGrow: 1 }}>{children}</View></GestureDetector>
          : Platform.OS === 'web' ? children : <Pressable accessible={false} onPress={() => Keyboard.dismiss()} style={{ flexShrink: 1, flexGrow: 1 }}>{children}</Pressable>}
      </Animated.View>
    </>
  );
  return (
    <Modal transparent visible animationType="none" onRequestClose={() => shut()} statusBarTranslucent>
      <GestureHandlerRootView style={{ flex: 1 }}>
        {avoidsKeyboard
          ? <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>{body}</KeyboardAvoidingView>
          : body}
      </GestureHandlerRootView>
    </Modal>
  );
}
