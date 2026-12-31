// Under an AI answer: change it in one tap, such as As a list or Shorter, or say how, without asking the question again.
import { useRef, useState, type ComponentRef } from 'react';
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
  const scroller = useRef<ComponentRef<typeof ScrollView>>(null);
  const [room, setRoom] = useState({ at: 0, seen: 0, full: 0 });
  const [text, setText] = useState('');
  if (changing) return <T size={13} tone={color.soft} aria-live="polite">{t('Changing it: {change}…', { change: t(changing) })}</T>;
  const send = () => { if (!text.trim()) return; change(text.trim()); setText(''); setTyping(false); };
  return (
    <View style={{ gap: 8 }}>
      {/* Icon pills, the same as Write with AI on Status. */}
      {/* Arrows at the edges show there are more ways to change it, such as As a table, past the screen. */}
      <View>
        <ScrollView ref={scroller} horizontal style={{ flexGrow: 0 }} showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 8, alignItems: 'center', paddingRight: 36 }}
          scrollEventThrottle={32} onLayout={(event) => setRoom((was) => ({ ...was, seen: event.nativeEvent.layout.width }))} onContentSizeChange={(width) => setRoom((was) => ({ ...was, full: width }))}
          onScroll={(event) => setRoom((was) => ({ ...was, at: event.nativeEvent.contentOffset.x }))}>
          {editQuestion && pill('Edit question', 'compose', editQuestion)}
          {pill('Change it…', 'sparkle', () => (typeChange ? typeChange() : setTyping(!isTyping)))}
          {quickChanges.map((quick) => pill(quick, quickIcons[quick], () => change(quick)))}
        </ScrollView>
        {room.at > 4 && <EdgeArrow side="left" onPress={() => scroller.current?.scrollTo({ x: Math.max(0, room.at - room.seen * 0.7) })} />}
        {room.full - room.seen - room.at > 4 && <EdgeArrow side="right" onPress={() => scroller.current?.scrollTo({ x: room.at + room.seen * 0.7 })} />}
      </View>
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

/** A round arrow at the edge of the options row, over a fade, to scroll it and to show there are more. */
function EdgeArrow({ side, onPress }: { side: 'left' | 'right'; onPress: () => void }) {
  return (
    <Pressable role="button" accessibilityLabel={t(side === 'right' ? 'More options' : 'Back')} onPress={onPress} hitSlop={6}
      style={[styles.center, { position: 'absolute', top: 2, [side]: 0, width: 32, height: 32, borderRadius: 16, backgroundColor: '#1E1F22', borderWidth: 1, borderColor: '#FFFFFF24', shadowColor: '#000', shadowOpacity: 0.6, shadowRadius: 8 }]}>
      <Icon name={side === 'right' ? 'next' : 'back'} size={14} color={color.white} />
    </Pressable>
  );
}
