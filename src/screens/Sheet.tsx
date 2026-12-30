import { useEffect, useState, type ReactNode } from 'react';
import { KeyboardAvoidingView, PanResponder, Platform, Pressable, ScrollView, View } from 'react-native';
import { Modal } from '../ui/Modal.tsx';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { t } from '../core/language.ts';
import { RoundButton, Title, styles, dismissMode } from '../ui/kit.tsx';
import { color } from '../ui/theme.ts';

/** A box that rises over the page. Dragging its top bar down closes it, as does tapping outside it. */
export function Sheet({ title, close, children }: { title: string; close: () => void; children: ReactNode }) {
  const insets = useSafeAreaInsets();
  const [drag, setDrag] = useState(0);
  const [isDraggedAway, setDraggedAway] = useState(false);
  useEffect(() => { if (isDraggedAway) close(); }, [isDraggedAway, close]);
  const [pan] = useState(() => PanResponder.create({
    onMoveShouldSetPanResponder: (_, move) => move.dy > 6 && Math.abs(move.dy) > Math.abs(move.dx),
    onPanResponderMove: (_, move) => setDrag(Math.max(0, move.dy)),
    onPanResponderRelease: (_, move) => { if (move.dy > 80 || move.vy > 0.8) setDraggedAway(true); else setDrag(0); },
    onPanResponderTerminate: () => setDrag(0),
  }));
  return (
    <Modal transparent animationType="fade" onRequestClose={close}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, width: '100%', maxWidth: 460, alignSelf: 'center', justifyContent: 'flex-end' }}>
        <Pressable aria-hidden onPress={close} style={{ flex: 1, minHeight: 40, backgroundColor: '#000000AA' }} />
        <View style={{ flexShrink: 1, backgroundColor: color.panel, borderTopWidth: 1, borderColor: color.lineStrong, transform: [{ translateY: drag }] }}>
          <View {...pan.panHandlers} style={{ paddingHorizontal: 20, paddingTop: 8, paddingBottom: 6, gap: 10 }}>
            <View aria-hidden style={{ alignSelf: 'center', width: 40, height: 5, borderRadius: 3, backgroundColor: color.lineStrong }} />
            <View style={[styles.row, { justifyContent: 'space-between' }]}>
              <View style={{ flex: 1 }}><Title size={20}>{t(title)}</Title></View>
              <RoundButton icon="close" label="Close" onPress={close} />
            </View>
          </View>
          <ScrollView keyboardDismissMode={dismissMode} keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 20, paddingTop: 8, paddingBottom: insets.bottom + 20, gap: 14 }}>
            {children}
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}
