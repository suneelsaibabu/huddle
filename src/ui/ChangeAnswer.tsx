// Under an AI answer: change it in one tap, such as As a list or Shorter, or say how, without asking the question again.
import { useState } from 'react';
import { Pressable, ScrollView, TextInput, View } from 'react-native';
import { quickChanges } from '../core/aiChat.ts';
import { t } from '../core/language.ts';
import { Icon } from './icons.tsx';
import { T, styles } from './kit.tsx';
import { color } from './theme.ts';

export function ChangeAnswer({ change, changing, editQuestion, typeChange }: {
  change: (instruction: string) => void; /** What's being changed now, while AI rewrites it. */ changing?: string;
  /** Opens the question to edit and ask again, in place of the old one. */ editQuestion?: () => void;
  /** Types the change in the screen's own message box, so there's one box above the keyboard. */ typeChange?: () => void;
}) {
  const [isTyping, setTyping] = useState(false);
  const [text, setText] = useState('');
  if (changing) return <T size={13} tone={color.soft} aria-live="polite">{t('Changing it: {change}…', { change: t(changing) })}</T>;
  const send = () => { if (!text.trim()) return; change(text.trim()); setText(''); setTyping(false); };
  return (
    <View style={{ gap: 8 }}>
      <ScrollView horizontal style={{ flexGrow: 0 }} showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 6, alignItems: 'center' }}>
        {editQuestion && (
          <Pressable role="button" onPress={editQuestion} style={[styles.chip, { minHeight: 32, gap: 6, flexDirection: 'row', alignItems: 'center' }]}>
            <Icon name="compose" size={13} color={color.soft} /><T bold size={12} tone={color.soft}>{t('Edit question')}</T>
          </Pressable>
        )}
        <Pressable role="button" onPress={() => (typeChange ? typeChange() : setTyping(!isTyping))} style={[styles.chip, { minHeight: 32, gap: 6, flexDirection: 'row', alignItems: 'center' }]}>
          <Icon name="sparkle" size={13} color={color.soft} /><T bold size={12} tone={color.soft}>{t('Change it…')}</T>
        </Pressable>
        {quickChanges.map((quick) => (
          <Pressable key={quick} role="button" onPress={() => change(quick)} style={[styles.chip, { minHeight: 32 }]}>
            <T bold size={12} tone={color.soft}>{t(quick)}</T>
          </Pressable>
        ))}
      </ScrollView>
      {isTyping && (
        <View style={styles.row}>
          <TextInput autoFocus accessibilityLabel={t('How should AI change it?')} placeholder={t('Such as add my education, or in Python')} placeholderTextColor={color.faint}
            value={text} onChangeText={setText} onSubmitEditing={send} returnKeyType="send" maxLength={300} keyboardAppearance="dark"
            style={[styles.field, { flex: 1, minHeight: 42 }]} />
          <Pressable role="button" accessibilityLabel={t('Change it')} disabled={!text.trim()} onPress={send}
            style={[styles.center, { width: 42, height: 42, borderRadius: 21, backgroundColor: text.trim() ? color.white : color.surface }]}>
            <Icon name="send" size={16} color={text.trim() ? color.ink : color.faint} />
          </Pressable>
        </View>
      )}
    </View>
  );
}
