import { useEffect, useRef, useState, type ReactNode } from 'react';
import { PanResponder, View, type LayoutChangeEvent } from 'react-native';

/** Where a text status's words sit: their middle, as a share of the status's frame (0 to 1 across and down). */
export type WordsAt = { x: number; y: number };
export const middle: WordsAt = { x: 0.5, y: 0.5 };

/**
 * A text status's words inside its frame, as in Instagram: dragged with one finger to anywhere, and a tap opens them to
 * type. Without `move` they just sit where they were put, as friends see them.
 */
export function MovableWords({ at = middle, move, tap, children }: { at?: WordsAt; move?: (at: WordsAt) => void; tap?: () => void; children: ReactNode }) {
  const [frame, setFrame] = useState({ width: 0, height: 0 });
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [drag, setDrag] = useState({ x: 0, y: 0 });
  const now = useRef({ at, frame, move, tap });
  useEffect(() => { now.current = { at, frame, move, tap }; });
  // The handlers read the latest values from the ref when a finger moves, not while drawing.
  // eslint-disable-next-line react-hooks/refs
  const [pan] = useState(() => PanResponder.create({
    onStartShouldSetPanResponder: () => !!now.current.move || !!now.current.tap,
    onPanResponderMove: (_, { dx, dy }) => { if (now.current.move) setDrag({ x: dx, y: dy }); },
    onPanResponderRelease: (_, { dx, dy }) => {
      setDrag({ x: 0, y: 0 });
      const { at: was, frame: box, move: moved, tap: tapped } = now.current;
      if (Math.abs(dx) < 6 && Math.abs(dy) < 6) { tapped?.(); return; }
      if (moved && box.width && box.height) moved({ x: clamp(was.x + dx / box.width, 0.1, 0.9), y: clamp(was.y + dy / box.height, 0.06, 0.94) });
    },
    onPanResponderTerminate: () => setDrag({ x: 0, y: 0 }),
  }));
  const left = at.x * frame.width - size.width / 2 + drag.x;
  const top = at.y * frame.height - size.height / 2 + drag.y;
  return (
    <View pointerEvents="box-none" style={{ flex: 1 }} onLayout={(event: LayoutChangeEvent) => setFrame(event.nativeEvent.layout)}>
      <View {...pan.panHandlers} onLayout={(event: LayoutChangeEvent) => setSize(event.nativeEvent.layout)}
        style={{ position: 'absolute', left, top, maxWidth: Math.max(frame.width - 40, 0), opacity: frame.width && size.width ? 1 : 0 }}>
        {children}
      </View>
    </View>
  );
}

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));
