// A dropdown row that opens a scroll wheel from the bottom, like the iPhone's own pickers: scroll to a choice, then
// Done. The sheet drags down to close, and tapping outside it closes it too.
import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { PanResponder, Pressable, ScrollView, View, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import { Modal } from './Modal.tsx';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { t } from '../core/language.ts';
import { Icon } from './icons.tsx';
import { Button, T, styles } from './kit.tsx';
import { color } from './theme.ts';

const rowHeight = 44;
const shownRows = 5;

export type WheelOption<Key> = { key: Key; label: string };

export function WheelDropdown<Key extends string | number>({ label, options, chosen, onChoose, style }: {
  label: string; options: WheelOption<Key>[]; chosen: Key; onChoose: (key: Key) => void; style?: object;
}) {
  const [isOpen, setOpen] = useState(false);
  const shown = options.find((option) => option.key === chosen)?.label ?? '';
  return (
    <>
      <Pressable role="button" accessibilityLabel={`${t(label)}: ${shown}`} accessibilityHint={t('Opens a list to scroll')} onPress={() => setOpen(true)}
        style={[{ minHeight: 56, paddingHorizontal: 14, paddingVertical: 8, borderRadius: 16, borderWidth: 1, borderColor: color.line, backgroundColor: color.field, justifyContent: 'center' }, style]}>
        <T size={12} tone={color.muted}>{t(label)}</T>
        <View style={[styles.row, { gap: 8 }]}>
          <T bold size={16} style={{ flex: 1 }} numberOfLines={1}>{shown}</T>
          <Icon name="down" size={16} color={color.soft} />
        </View>
      </Pressable>
      {isOpen && <Wheel label={label} options={options} chosen={chosen} close={() => setOpen(false)} choose={(key) => { onChoose(key); setOpen(false); }} />}
    </>
  );
}

function Wheel<Key extends string | number>({ label, options, chosen, close, choose }: { label: string; options: WheelOption<Key>[]; chosen: Key; close: () => void; choose: (key: Key) => void }) {
  const insets = useSafeAreaInsets();
  const start = Math.max(0, options.findIndex((option) => option.key === chosen));
  const [at, setAt] = useState(start);
  const list = useRef<ComponentRef<typeof ScrollView>>(null);
  const [drag, setDrag] = useState(0);
  const [isDraggedAway, setDraggedAway] = useState(false);
  useEffect(() => { if (isDraggedAway) close(); }, [isDraggedAway, close]);
  // Drag the top of the sheet down to close it.
  const [pan] = useState(() => PanResponder.create({
    onMoveShouldSetPanResponder: (_, move) => move.dy > 6,
    onPanResponderMove: (_, move) => setDrag(Math.max(0, move.dy)),
    onPanResponderRelease: (_, move) => { if (move.dy > 80 || move.vy > 0.8) setDraggedAway(true); else setDrag(0); },
    onPanResponderTerminate: () => setDrag(0),
  }));
  useEffect(() => { const timer = setTimeout(() => list.current?.scrollTo({ y: start * rowHeight, animated: false }), 0); return () => clearTimeout(timer); }, [start]);
  const settle = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const next = Math.min(options.length - 1, Math.max(0, Math.round(event.nativeEvent.contentOffset.y / rowHeight)));
    if (next !== at) { setAt(next); void Haptics.selectionAsync().catch(() => {}); }
  };
  const pad = rowHeight * Math.floor(shownRows / 2);
  return (
    <Modal transparent animationType="slide" onRequestClose={close}>
      <View style={{ flex: 1, justifyContent: 'flex-end' }}>
        <Pressable aria-hidden onPress={close} style={{ flex: 1, backgroundColor: '#000000AA' }} />
        <View style={{ backgroundColor: color.panel, borderTopLeftRadius: 22, borderTopRightRadius: 22, borderTopWidth: 1, borderColor: color.lineStrong, paddingBottom: insets.bottom + 14, transform: [{ translateY: drag }] }}>
          <View {...pan.panHandlers} style={{ paddingTop: 10, paddingBottom: 6, paddingHorizontal: 20, gap: 10 }}>
            <View style={{ alignSelf: 'center', width: 40, height: 5, borderRadius: 3, backgroundColor: color.lineStrong }} />
            <T bold size={17}>{t(label)}</T>
          </View>
          <View style={{ height: rowHeight * shownRows }}>
            {/* The band in the middle is the choice. */}
            <View pointerEvents="none" style={{ position: 'absolute', left: 16, right: 16, top: pad, height: rowHeight, borderRadius: 12, backgroundColor: color.field }} />
            <ScrollView ref={list} showsVerticalScrollIndicator={false} snapToInterval={rowHeight} decelerationRate="fast"
              onScroll={settle} scrollEventThrottle={32} onMomentumScrollEnd={settle} contentContainerStyle={{ paddingVertical: pad }}>
              {options.map((option, i) => (
                <Pressable key={String(option.key)} role="button" aria-selected={i === at} onPress={() => { setAt(i); list.current?.scrollTo({ y: i * rowHeight, animated: true }); }}
                  style={[styles.center, { height: rowHeight }]}>
                  <T bold={i === at} size={i === at ? 19 : 17} tone={i === at ? color.white : Math.abs(i - at) === 1 ? color.soft : color.faint}>{option.label}</T>
                </Pressable>
              ))}
            </ScrollView>
          </View>
          <View style={{ paddingHorizontal: 20, paddingTop: 8 }}>
            <Button label="Done" onPress={() => choose(options[at]!.key)} />
          </View>
        </View>
      </View>
    </Modal>
  );
}
