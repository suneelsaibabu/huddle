import { useState } from 'react';
import { Pressable, ScrollView, TextInput, View, type TextInputProps } from 'react-native';
import { app } from '../appModel.ts';
import { changeAsks, writeChanges, writeIdeas, writeLengths, type WriteKind } from '../core/writeAsk.ts';
import { t } from '../core/language.ts';
import { Icon, type IconName } from './icons.tsx';
import { Field, T, styles } from './kit.tsx';
import { SwipeSheet } from './SwipeSheet.tsx';
import { color } from './theme.ts';
import { AIWave } from './AIWave.tsx';

const raised = '#151517';
const line = '#FFFFFF17';
const changeIcons: Record<(typeof writeChanges)[number], IconName> = { 'Make it better': 'sparkle', Shorter: 'minus', Friendlier: 'smile', 'Add emoji': 'heart', 'Fix spelling': 'check' };

/** A text box with ✦ inside it: AI writes or changes the words, and nothing goes in the box until Use this. */
export function AIField({ write, value, onChangeText, style, boxStyle, ...props }: TextInputProps & { label: string; value: string; onChangeText: (text: string) => void; write: AIWriteOptions; boxStyle?: object }) {
  return (
    <View style={boxStyle}>
      <Field {...props} value={value} onChangeText={onChangeText} style={[style, { paddingRight: 54 }]} />
      <View style={{ position: 'absolute', right: 8, top: 8 }}>
        <AIWriteButton {...write} value={value} use={onChangeText} />
      </View>
    </View>
  );
}

export type AIWriteOptions = { kind: WriteKind; business?: { name?: string; kind?: string } };

/** The ✦ button, for boxes that are laid out by hand, such as an ad's title and details written together. */
export function AIWriteButton({ kind, business, value, use }: AIWriteOptions & { value: string; use: (text: string) => void }) {
  const [isOpen, setOpen] = useState(false);
  const [undo, setUndo] = useState<string>();
  return (
    <>
      <Pressable role="button" accessibilityLabel={t('Write with AI')} hitSlop={6} onPress={() => setOpen(true)}
        style={({ pressed }) => [styles.center, { width: 38, height: 38, borderRadius: 19, borderWidth: 1, borderColor: color.edge, backgroundColor: pressed ? '#F5F5F7' : color.surface }]}>
        {({ pressed }) => <Icon name="sparkle" size={16} color={pressed ? '#000000' : color.white} />}
      </Pressable>
      {undo !== undefined && (
        <Pressable role="button" accessibilityLabel={t('Undo')} hitSlop={8} onPress={() => { use(undo); setUndo(undefined); }} style={{ marginTop: 4, alignItems: 'center' }}>
          <T bold size={11} tone={color.bright}>{t('Undo')}</T>
        </Pressable>
      )}
      {isOpen && <AIWriteSheet kind={kind} business={business} typed={value} close={() => setOpen(false)}
        use={(text) => { setUndo(value); use(text); setOpen(false); }} />}
    </>
  );
}

/** Write from an idea or one's own words, or change what's there; it shows here to read and edit before Use this. */
function AIWriteSheet({ kind, business, typed, close, use }: AIWriteOptions & { typed: string; close: () => void; use: (text: string) => void }) {
  const [idea, setIdea] = useState('');
  const [draft, setDraft] = useState<string>();
  const [last, setLast] = useState<{ how: string; from: string }>();
  const [isWriting, setWriting] = useState(false);
  const [problem, setProblem] = useState<string>();
  const most = writeLengths[kind];
  const write = async (how: string, from: string) => {
    setWriting(true);
    setProblem(undefined);
    setLast({ how, from });
    try {
      const written = await app.writeText(kind, how, from, business ?? {});
      if (written) setDraft(written);
      else setProblem(t('AI couldn’t write that just now. Try again.'));
    } catch (error) {
      setProblem(error instanceof Error && error.message ? error.message : t('AI couldn’t write that just now. Try again.'));
    } finally { setWriting(false); }
  };
  const chip = (label: string, icon: IconName, onPress: () => void) => (
    <Pressable key={label} role="button" disabled={isWriting} onPress={onPress}
      style={({ pressed }) => [styles.row, { gap: 6, height: 38, paddingHorizontal: 14, borderRadius: 19, borderWidth: 1, borderColor: line, backgroundColor: pressed ? '#262628' : raised, opacity: isWriting ? 0.45 : 1 }]}>
      <Icon name={icon} size={14} color={color.soft} />
      <T bold size={14} style={{ lineHeight: 18 }}>{t(label)}</T>
    </Pressable>
  );
  const hasDraft = draft !== undefined;
  const base = hasDraft ? draft : typed;
  const ask = () => { if (!idea.trim() || isWriting) return; void write(idea.trim(), base); setIdea(''); };
  return (
    <SwipeSheet close={close} avoidsKeyboard style={{ maxHeight: '92%' }} header={
      <View style={[styles.row, { gap: 10, paddingHorizontal: 18, paddingTop: 4, paddingBottom: 14 }]}>
        <View style={[styles.center, { width: 32, height: 32, borderRadius: 10, backgroundColor: raised, borderWidth: 1, borderColor: line }]}>
          <Icon name="sparkle" size={16} color={color.white} />
        </View>
        <T bold size={19} style={{ flex: 1, lineHeight: 24 }}>{t('Write with AI')}</T>
      </View>
    }>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: 18, paddingBottom: 16, gap: 18 }}>
        {(hasDraft || isWriting) && (
          <View style={{ borderRadius: 20, borderWidth: 1, borderColor: line, backgroundColor: raised, overflow: 'hidden' }}>
            {isWriting && !hasDraft ? (
              <View style={[styles.center, { minHeight: 130, gap: 10 }]}>
                <AIWave size={8} />
                <T size={13} tone={color.muted}>{t('AI is writing…')}</T>
              </View>
            ) : (
              <TextInput value={draft} onChangeText={setDraft} multiline maxLength={most} keyboardAppearance="dark" editable={!isWriting}
                accessibilityLabel={t('Written with AI')} textAlignVertical="top" scrollEnabled={false}
                style={{ minHeight: 110, paddingHorizontal: 16, paddingTop: 16, paddingBottom: 8, fontSize: 17, lineHeight: 25, color: color.white, opacity: isWriting ? 0.45 : 1 }} />
            )}
            <View style={[styles.row, { gap: 6, paddingHorizontal: 16, paddingVertical: 10, borderTopWidth: 1, borderColor: line }]}>
              {isWriting ? <AIWave size={4} tint={color.muted} /> : <Icon name="compose" size={13} color={color.faint} />}
              <T size={12} tone={color.faint}>{isWriting ? t('AI is writing…') : kind === 'ad' ? t('First line is the title. Tap to edit.') : t('Tap the words to edit them')}</T>
            </View>
          </View>
        )}
        {!!problem && <T size={13} tone={color.dangerText}>{problem}</T>}
        {(hasDraft || !!typed.trim()) && (
          <View style={{ gap: 10 }}>
            <T bold size={12} tone={color.muted} style={{ letterSpacing: 0.6 }}>{(hasDraft ? t('Change it') : t('Change what you typed')).toUpperCase()}</T>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" style={{ marginHorizontal: -18 }} contentContainerStyle={{ paddingHorizontal: 18, gap: 8 }}>
              {writeChanges.map((label) => chip(label, changeIcons[label], () => void write(changeAsks[label], base)))}
              {hasDraft && !!last && chip('Write again', 'compose', () => void write(last.how, last.from))}
            </ScrollView>
          </View>
        )}
        {!hasDraft && (
          <View style={{ gap: 10 }}>
            <T bold size={12} tone={color.muted} style={{ letterSpacing: 0.6 }}>{t('Or write one about').toUpperCase()}</T>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {writeIdeas[kind].map((label) => chip(label, 'sparkle', () => void write(t(label), typed)))}
            </View>
          </View>
        )}
        <View style={[styles.row, { gap: 8, paddingLeft: 16, paddingRight: 6, height: 50, borderRadius: 25, borderWidth: 1, borderColor: line, backgroundColor: raised }]}>
          <TextInput value={idea} onChangeText={setIdea} maxLength={200} placeholder={hasDraft || typed.trim() ? t('Tell AI what to change') : t('Tell AI what it’s about')} placeholderTextColor={color.faint}
            keyboardAppearance="dark" returnKeyType="go" editable={!isWriting} onSubmitEditing={ask}
            accessibilityLabel={hasDraft || typed.trim() ? t('Tell AI what to change') : t('Tell AI what it’s about')} style={{ flex: 1, fontSize: 16, color: color.white }} />
          <Pressable role="button" accessibilityLabel={t('Write it')} disabled={!idea.trim() || isWriting} onPress={ask}
            style={[styles.center, { width: 38, height: 38, borderRadius: 19, backgroundColor: idea.trim() ? '#F5F5F7' : '#262628' }]}>
            <Icon name="send" size={15} color={idea.trim() ? '#000000' : color.faint} />
          </Pressable>
        </View>
      </ScrollView>
      {hasDraft && (
        <View style={[styles.row, { paddingHorizontal: 18, paddingTop: 12, paddingBottom: 34, borderTopWidth: 1, borderColor: line }]}>
          <Pressable role="button" disabled={isWriting || !draft?.trim()} onPress={() => use(draft!.trim())}
            style={({ pressed }) => [styles.center, { flex: 1, height: 50, borderRadius: 25, backgroundColor: pressed ? '#C7C7CC' : '#F5F5F7', opacity: isWriting ? 0.5 : 1 }]}>
            <T bold size={16} tone="#000000" style={{ lineHeight: 20 }}>{t('Use this')}</T>
          </Pressable>
        </View>
      )}
      {!hasDraft && <View style={{ height: 24 }} />}
    </SwipeSheet>
  );
}
