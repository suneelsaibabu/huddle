// Under an AI answer: change it in one tap, such as As a list or Shorter, or say how, without asking the question again.
import { useState } from 'react';
import { Pressable, ScrollView, TextInput, View } from 'react-native';
import { quickChanges } from '../core/aiChat.ts';
import { t } from '../core/language.ts';
import { Icon, type IconName } from './icons.tsx';
import { T, styles } from './kit.tsx';
import { color } from './theme.ts';

/** Each quick change's icon. */
const quickIcons: Record<(typeof quickChanges)[number], IconName> = {
  'As a list': 'more', 'As a table': 'sheet', Shorter: 'minus', 'More detail': 'plus', 'As code': 'doc', 'As a form to fill in': 'compose',
};

const pill = (label: string, icon: IconName, onPress: () => void) => (
  <Pressable key={label} role="button" onPress={onPress}
    style={({ pressed }) => [styles.row, { gap: 6, height: 36, paddingHorizontal: 13, borderRadius: 18, borderWidth: 1, borderColor: '#FFFFFF17', backgroundColor: pressed ? '#262628' : '#151517' }]}>
    <Icon name={icon} size={13} color={color.soft} />
    <T bold size={13} style={{ lineHeight: 17 }}>{t(label)}</T>
  </Pressable>
);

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
      <T bold size={12} tone={color.muted} style={{ letterSpacing: 0.6 }}>{t('Change it').toUpperCase()}</T>
      {/* Icon pills, the same as Write with AI on Status. */}
      <ScrollView horizontal style={{ flexGrow: 0 }} showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 8, alignItems: 'center' }}>
        {editQuestion && pill('Edit question', 'compose', editQuestion)}
        {pill('Change it…', 'sparkle', () => (typeChange ? typeChange() : setTyping(!isTyping)))}
        {quickChanges.map((quick) => pill(quick, quickIcons[quick], () => change(quick)))}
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
