import { useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, TextInput, View } from 'react-native';
import { app } from '../appModel.ts';
import { statusChanges, statusIdeas } from '../core/aiChat.ts';
import { t } from '../core/language.ts';
import { Icon } from '../ui/icons.tsx';
import { T, styles } from '../ui/kit.tsx';
import { SwipeSheet } from '../ui/SwipeSheet.tsx';
import { color } from '../ui/theme.ts';

/** The longest a status can be, the same as the status box. */
const maxStatus = 140;

/** What shows under the status row after AI writes: what went wrong, or Undo. */
export type StatusAINote = { problem?: string; undo?: () => void };

/**
 * ✦ beside the status box: AI writes the status, or changes what was typed. It shows in a big box in the sheet first, to read,
 * edit, change or write again; only Use this puts it in the status box, and Post now posts it. AI never posts by itself.
 */
export function StatusAI({ text, setText, setNote }: { text: string; setText: (text: string) => void; setNote: (note: StatusAINote | undefined) => void }) {
  const [isOpen, setOpen] = useState(false);
  const use = (written: string) => {
    const before = text;
    setText(written);
    setNote({ undo: () => { setText(before); setNote(undefined); } });
    setOpen(false);
  };
  const post = (written: string) => { app.post(written); setText(''); setNote(undefined); setOpen(false); };
  return (
    <>
      <Pressable role="button" accessibilityLabel={t('Write my status with AI')} onPress={() => setOpen(true)}
        style={({ pressed }) => [styles.center, { width: 44, height: 44, borderRadius: 22, borderWidth: 1, borderColor: color.edge, backgroundColor: pressed ? '#F5F5F7' : color.surface }]}>
        {({ pressed }) => <Icon name="sparkle" size={18} color={pressed ? '#000000' : color.white} />}
      </Pressable>
      {isOpen && <StatusAISheet typed={text} close={() => setOpen(false)} use={use} post={post} />}
    </>
  );
}

/** The note under the status row. */
export function StatusAILine({ note, clear }: { note?: StatusAINote; clear: () => void }) {
  if (!note) return null;
  return (
    <View style={[styles.row, { gap: 10 }]}>
      <Icon name="sparkle" size={13} color={color.muted} />
      <T size={13} tone={note.problem ? color.dangerText : color.muted} style={{ flex: 1 }}>{note.problem ?? t('Written with AI. Edit it or post it.')}</T>
      {note.undo ? (
        <Pressable role="button" hitSlop={8} onPress={note.undo}><T bold size={13} tone={color.bright}>{t('Undo')}</T></Pressable>
      ) : (
        <Pressable role="button" accessibilityLabel={t('Close')} hitSlop={8} onPress={clear}><Icon name="close" size={14} color={color.muted} /></Pressable>
      )}
    </View>
  );
}

/** How each one-tap change is asked of AI. */
const changeAsks: Record<(typeof statusChanges)[number], string> = {
  'Make it better': 'make it read better and livelier', Funnier: 'make it funnier', Shorter: 'make it shorter', 'Add emoji': 'add a few fitting emoji',
};

/**
 * What AI can do: change what was typed, or write from an idea or the person's own words. What it writes shows here in a box
 * big enough to read it all, to edit by hand, change with a tap, or write again, before using or posting it.
 */
function StatusAISheet({ typed, close, use, post }: { typed: string; close: () => void; use: (text: string) => void; post: (text: string) => void }) {
  const [idea, setIdea] = useState('');
  const [draft, setDraft] = useState<string>();
  // The last thing asked, and what it started from, so Write again asks the same once more.
  const [last, setLast] = useState<{ how: string; from: string }>();
  const [isWriting, setWriting] = useState(false);
  const [problem, setProblem] = useState<string>();
  const write = async (how: string, from: string) => {
    setWriting(true);
    setProblem(undefined);
    setLast({ how, from });
    try {
      const written = await app.writeStatus(how, from);
      if (written) setDraft(written);
      else setProblem(t('AI couldn’t write that just now. Try again.'));
    } catch {
      setProblem(t('AI couldn’t write that just now. Try again.'));
    } finally { setWriting(false); }
  };
  const chip = (label: string, onPress: () => void) => (
    <Pressable key={label} role="button" disabled={isWriting} onPress={onPress}
      style={({ pressed }) => [styles.center, { minHeight: 40, paddingHorizontal: 16, borderRadius: 20, borderWidth: 1, borderColor: color.edge, backgroundColor: pressed ? '#3A3A3C' : '#2C2C2E', opacity: isWriting ? 0.5 : 1 }]}>
      <T bold size={14}>{t(label)}</T>
    </Pressable>
  );
  const hasDraft = draft !== undefined;
  // Changes start from the draft once there is one, else from what was typed in the status box.
  const base = hasDraft ? draft : typed;
  return (
    <SwipeSheet close={close} avoidsKeyboard style={{ maxHeight: '92%', paddingBottom: 34 }} header={
      <View style={[styles.row, { gap: 8, paddingHorizontal: 18, paddingTop: 6, paddingBottom: 12 }]}>
        <Icon name="sparkle" size={18} color={color.white} />
        <T bold size={18} style={{ flex: 1 }}>{t('Write with AI')}</T>
        {hasDraft && (
          <Pressable role="button" hitSlop={8} onPress={() => { setDraft(undefined); setProblem(undefined); }}>
            <T bold size={14} tone={color.soft}>{t('Start over')}</T>
          </Pressable>
        )}
      </View>
    }>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: 18, gap: 14 }}>
        {hasDraft || isWriting ? (
          <View style={{ gap: 6 }}>
            <View style={{ minHeight: 150, borderRadius: 18, borderWidth: 1, borderColor: color.edge, backgroundColor: '#2C2C2E', padding: 14 }}>
              {isWriting && !hasDraft ? (
                <View style={[styles.center, { flex: 1, minHeight: 120, gap: 10 }]}>
                  <ActivityIndicator color={color.white} />
                  <T size={13} tone={color.muted}>{t('AI is writing…')}</T>
                </View>
              ) : (
                <TextInput value={draft} onChangeText={setDraft} multiline maxLength={maxStatus} keyboardAppearance="dark" editable={!isWriting}
                  accessibilityLabel={t('Your status, written with AI')} textAlignVertical="top"
                  style={{ minHeight: 120, fontSize: 17, lineHeight: 24, color: color.white, opacity: isWriting ? 0.5 : 1 }} />
              )}
            </View>
            <View style={[styles.row, { justifyContent: 'space-between' }]}>
              <T size={12} tone={color.faint}>{isWriting ? t('AI is writing…') : t('Tap the words to edit them')}</T>
              <T size={12} tone={color.faint}>{`${[...(draft ?? '')].length} / ${maxStatus}`}</T>
            </View>
          </View>
        ) : null}

        {!!problem && <T size={13} tone={color.dangerText}>{problem}</T>}

        {hasDraft && (
          <View style={[styles.row, { gap: 10 }]}>
            <Pressable role="button" disabled={isWriting || !draft?.trim()} onPress={() => use(draft!.trim())}
              style={({ pressed }) => [styles.center, { flex: 1, height: 48, borderRadius: 24, borderWidth: 1, borderColor: color.edge, backgroundColor: pressed ? '#3A3A3C' : '#2C2C2E' }]}>
              <T bold size={15}>{t('Use this')}</T>
            </Pressable>
            <Pressable role="button" disabled={isWriting || !draft?.trim()} onPress={() => post(draft!.trim())}
              style={({ pressed }) => [styles.center, { flex: 1, height: 48, borderRadius: 24, backgroundColor: pressed ? '#C7C7CC' : '#F5F5F7' }]}>
              <T bold size={15} tone="#000000">{t('Post now')}</T>
            </Pressable>
          </View>
        )}

        {(hasDraft || !!typed.trim()) && (
          <View style={{ gap: 8 }}>
            <T size={13} tone={color.muted}>{hasDraft ? t('Change it') : t('Change what you typed')}</T>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {statusChanges.map((label) => chip(label, () => void write(changeAsks[label], base)))}
              {hasDraft && !!last && chip('Write again', () => void write(last.how, last.from))}
            </View>
          </View>
        )}

        {!hasDraft && (
          <View style={{ gap: 8 }}>
            <T size={13} tone={color.muted}>{t('Or write one about')}</T>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {statusIdeas.map((label) => chip(label, () => void write(label, '')))}
            </View>
          </View>
        )}

        <View style={[styles.row, { gap: 8, paddingLeft: 14, paddingRight: 6, height: 48, borderRadius: 24, backgroundColor: '#2C2C2E' }]}>
          <TextInput value={idea} onChangeText={setIdea} maxLength={200} placeholder={hasDraft ? t('Tell AI what to change') : t('Tell AI what it’s about')} placeholderTextColor={color.faint}
            keyboardAppearance="dark" returnKeyType="go" editable={!isWriting}
            onSubmitEditing={() => { if (idea.trim()) { void write(idea.trim(), hasDraft ? draft : ''); setIdea(''); } }}
            accessibilityLabel={hasDraft ? t('Tell AI what to change') : t('Tell AI what it’s about')} style={{ flex: 1, fontSize: 16, color: color.white }} />
          <Pressable role="button" accessibilityLabel={t('Write it')} disabled={!idea.trim() || isWriting} onPress={() => { void write(idea.trim(), hasDraft ? draft : ''); setIdea(''); }}
            style={[styles.center, { width: 36, height: 36, borderRadius: 18, backgroundColor: idea.trim() ? '#F5F5F7' : '#3A3A3C' }]}>
            <Icon name="send" size={15} color={idea.trim() ? '#000000' : color.faint} />
          </Pressable>
        </View>
        <T size={12} tone={color.faint}>{t('Nothing is posted until you tap Post now or Post.')}</T>
      </ScrollView>
    </SwipeSheet>
  );
}
