import type { ReactNode } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { t } from '../core/language.ts';
import { RoundButton, Title, styles, dismissMode } from '../ui/kit.tsx';
import { color } from '../ui/theme.ts';

/** A box that rises over the page. */
export function Sheet({ title, close, children }: { title: string; close: () => void; children: ReactNode }) {
  const insets = useSafeAreaInsets();
  return (
    <Modal transparent animationType="fade" onRequestClose={close}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, width: '100%', maxWidth: 460, alignSelf: 'center', justifyContent: 'flex-end' }}>
        <Pressable aria-hidden onPress={close} style={{ flex: 1, minHeight: 40, backgroundColor: '#000000AA' }} />
        <View style={{ flexShrink: 1, backgroundColor: color.panel, borderTopWidth: 1, borderColor: color.lineStrong }}>
          <ScrollView keyboardDismissMode={dismissMode} keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 20, paddingBottom: insets.bottom + 20, gap: 14 }}>
            <View style={[styles.row, { justifyContent: 'space-between' }]}>
              <View style={{ flex: 1 }}><Title size={20}>{t(title)}</Title></View>
              <RoundButton icon="close" label="Close" onPress={close} />
            </View>
            {children}
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}
