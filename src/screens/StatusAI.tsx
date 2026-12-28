import { useState } from 'react';
import { Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { app } from '../appModel.ts';
import { statusChanges, statusIdeas } from '../core/aiChat.ts';
import { t } from '../core/language.ts';
import { Icon, type IconName } from '../ui/icons.tsx';
import { T, styles } from '../ui/kit.tsx';
import { SwipeSheet } from '../ui/SwipeSheet.tsx';
import { fontStyle, statusFonts } from '../ui/statusFonts.ts';
import { color } from '../ui/theme.ts';
import { AIWave } from '../ui/AIWave.tsx';

/** The longest a status can be, the same as the status box. */
const maxStatus = 140;

/** What shows under the status row after AI writes: what went wrong, or Undo. */
export type StatusAINote = { problem?: string; undo?: () => void };

/**
 * ✦ beside the status box: AI writes the status, or changes what was typed. It shows in a big box in the sheet first, to read,
 * edit, change or write again; only Use this puts it in the status box, and Next opens the preview to style and post it. AI never posts by itself.
 */
export function StatusAI({ text, setText, font, setFont, setNote, openStudio }: {
  text: string; setText: (text: string) => void; font?: string; setFont: (font: string | undefined) => void; setNote: (note: StatusAINote | undefined) => void; /** Opens the full-screen preview to pick a background and font, and post from there. */ openStudio: () => void;
}) {
  const [isOpen, setOpen] = useState(false);
  const use = (written: string, chosen?: string) => {
    const before = { text, font };
    setText(written);
    setFont(chosen);
    setNote({ undo: () => { setText(before.text); setFont(before.font); setNote(undefined); } });
    setOpen(false);
  };
  // Next puts the words in the status and opens the preview, to pick a background and post from there.
  const post = (written: string, chosen?: string) => { setText(written); setFont(chosen); setNote(undefined); setOpen(false); openStudio(); };
  return (
    <>
      <Pressable role="button" accessibilityLabel={t('Write my status with AI')} onPress={() => setOpen(true)}
        style={({ pressed }) => [styles.center, { width: 44, height: 44, borderRadius: 22, borderWidth: 1, borderColor: color.edge, backgroundColor: pressed ? '#F5F5F7' : color.surface }]}>
        {({ pressed }) => <Icon name="sparkle" size={18} color={pressed ? '#000000' : color.white} />}
      </Pressable>
      {isOpen && <StatusAISheet typed={text} startFont={font} close={() => setOpen(false)} use={use} post={post} />}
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
/** The sheet's matte black, with a slightly raised black for boxes and buttons, and hairlines between. */
const raised = '#151517';
const line = '#FFFFFF17';

const changeIcons: Record<(typeof statusChanges)[number], IconName> = { 'Make it better': 'sparkle', Funnier: 'smile', Shorter: 'minus', 'Add emoji': 'heart' };

const changeAsks: Record<(typeof statusChanges)[number], string> = {
  'Make it better': 'make it read better and livelier', Funnier: 'make it funnier', Shorter: 'make it shorter', 'Add emoji': 'add a few fitting emoji',
};

/**
 * What AI can do: change what was typed, or write from an idea or the person's own words. What it writes shows here in a box
 * big enough to read it all, to edit by hand, change with a tap, or write again, before using or posting it.
 */
function StatusAISheet({ typed, startFont, close, use, post }: {
  typed: string; startFont?: string; close: () => void; use: (text: string, font?: string) => void; post: (text: string, font?: string) => void;
}) {
  const [font, setFont] = useState(startFont ?? 'clean');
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
  // A small pill with an icon; in a row that scrolls sideways when they don't all fit.
  const chip = (label: string, icon: IconName, onPress: () => void) => (
    <Pressable key={label} role="button" disabled={isWriting} onPress={onPress}
      style={({ pressed }) => [styles.row, { gap: 6, height: 38, paddingHorizontal: 14, borderRadius: 19, borderWidth: 1, borderColor: line, backgroundColor: pressed ? '#262628' : raised, opacity: isWriting ? 0.45 : 1 }]}>
      <Icon name={icon} size={14} color={color.soft} />
      <T bold size={14} style={{ lineHeight: 18 }}>{t(label)}</T>
    </Pressable>
  );
  const hasDraft = draft !== undefined;
  // Changes start from the draft once there is one, else from what was typed in the status box.
  const base = hasDraft ? draft : typed;
  const ask = () => { if (!idea.trim() || isWriting) return; void write(idea.trim(), hasDraft ? draft : ''); setIdea(''); };
  const count = [...(draft ?? '')].length;
  return (
    <SwipeSheet close={close} avoidsKeyboard style={{ maxHeight: '92%' }} header={
      <View style={[styles.row, { gap: 10, paddingHorizontal: 18, paddingTop: 4, paddingBottom: 14 }]}>
        <View style={[styles.center, { width: 32, height: 32, borderRadius: 10, backgroundColor: raised, borderWidth: 1, borderColor: line }]}>
          <Icon name="sparkle" size={16} color={color.white} />
        </View>
        <T bold size={19} style={{ flex: 1, lineHeight: 24 }}>{t('Write with AI')}</T>
        {hasDraft && (
          <Pressable role="button" hitSlop={8} onPress={() => { setDraft(undefined); setProblem(undefined); }}
            style={({ pressed }) => [styles.center, { height: 30, paddingHorizontal: 12, borderRadius: 15, borderWidth: 1, borderColor: line, backgroundColor: pressed ? '#262628' : undefined }]}>
            <T bold size={13} tone={color.soft} style={{ lineHeight: 16 }}>{t('Start over')}</T>
          </Pressable>
        )}
      </View>
    }>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: 18, paddingBottom: 16, gap: 18 }}>
        {(hasDraft || isWriting) && (
          // The status as AI wrote it: all of it shows, and tapping it edits it.
          <View style={{ borderRadius: 20, borderWidth: 1, borderColor: line, backgroundColor: raised, overflow: 'hidden' }}>
            {isWriting && !hasDraft ? (
              <View style={[styles.center, { minHeight: 150, gap: 10 }]}>
                <AIWave size={8} />
                <T size={13} tone={color.muted}>{t('AI is writing…')}</T>
              </View>
            ) : (
              <TextInput value={draft} onChangeText={setDraft} multiline maxLength={maxStatus} keyboardAppearance="dark" editable={!isWriting}
                accessibilityLabel={t('Your status, written with AI')} textAlignVertical="top" scrollEnabled={false}
                style={{ minHeight: 120, paddingHorizontal: 16, paddingTop: 16, paddingBottom: 8, fontSize: font === 'clean' ? 18 : 20, lineHeight: 28, color: color.white, opacity: isWriting ? 0.45 : 1, ...fontStyle(font) }} />
            )}
            <View style={[styles.row, { justifyContent: 'space-between', paddingHorizontal: 16, paddingVertical: 10, borderTopWidth: 1, borderColor: line }]}>
              <View style={[styles.row, { gap: 6 }]}>
                {isWriting ? <AIWave size={4} tint={color.muted} /> : <Icon name="compose" size={13} color={color.faint} />}
                <T size={12} tone={color.faint}>{isWriting ? t('AI is writing…') : t('Tap the words to edit them')}</T>
              </View>
              <T size={12} tone={count > maxStatus - 15 ? '#FF9F0A' : color.faint}>{`${count} / ${maxStatus}`}</T>
            </View>
          </View>
        )}

        {/* The font, as in WhatsApp: each shows its name in its own font, and the box above changes as one is tapped. */}
        {hasDraft && (
          <View style={{ gap: 10 }}>
            <T bold size={12} tone={color.muted} style={{ letterSpacing: 0.6 }}>{t('Font').toUpperCase()}</T>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" style={{ marginHorizontal: -18 }} contentContainerStyle={{ paddingHorizontal: 18, gap: 8 }}>
              {statusFonts.map((one) => {
                const isOn = one.id === font;
                return (
                  <Pressable key={one.id} role="button" aria-selected={isOn} accessibilityLabel={t('{font} font', { font: t(one.name) })} onPress={() => setFont(one.id)}
                    style={({ pressed }) => [styles.center, { minWidth: 76, height: 58, paddingHorizontal: 12, gap: 2, borderRadius: 16, borderWidth: 1,
                      borderColor: isOn ? '#F5F5F7' : line, backgroundColor: isOn ? '#F5F5F7' : pressed ? '#262628' : raised }]}>
                    <Text style={[{ fontSize: 20, lineHeight: 26, color: isOn ? '#000000' : color.white }, fontStyle(one.id)]}>Aa</Text>
                    <T size={11} tone={isOn ? '#000000' : color.muted} style={{ lineHeight: 14 }}>{t(one.name)}</T>
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>
        )}

        {!!problem && <T size={13} tone={color.dangerText}>{problem}</T>}

        {(hasDraft || !!typed.trim()) && (
          <View style={{ gap: 10 }}>
            <T bold size={12} tone={color.muted} style={{ letterSpacing: 0.6 }}>{(hasDraft ? t('Change it') : t('Change what you typed')).toUpperCase()}</T>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" style={{ marginHorizontal: -18 }} contentContainerStyle={{ paddingHorizontal: 18, gap: 8 }}>
              {statusChanges.map((label) => chip(label, changeIcons[label], () => void write(changeAsks[label], base)))}
              {hasDraft && !!last && chip('Write again', 'compose', () => void write(last.how, last.from))}
            </ScrollView>
          </View>
        )}

        {!hasDraft && (
          <View style={{ gap: 10 }}>
            <T bold size={12} tone={color.muted} style={{ letterSpacing: 0.6 }}>{t('Or write one about').toUpperCase()}</T>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {statusIdeas.map((label) => chip(label, 'sparkle', () => void write(label, '')))}
            </View>
          </View>
        )}

        <View style={[styles.row, { gap: 8, paddingLeft: 16, paddingRight: 6, height: 50, borderRadius: 25, borderWidth: 1, borderColor: line, backgroundColor: raised }]}>
          <TextInput value={idea} onChangeText={setIdea} maxLength={200} placeholder={hasDraft ? t('Tell AI what to change') : t('Tell AI what it’s about')} placeholderTextColor={color.faint}
            keyboardAppearance="dark" returnKeyType="go" editable={!isWriting} onSubmitEditing={ask}
            accessibilityLabel={hasDraft ? t('Tell AI what to change') : t('Tell AI what it’s about')} style={{ flex: 1, fontSize: 16, color: color.white }} />
          <Pressable role="button" accessibilityLabel={t('Write it')} disabled={!idea.trim() || isWriting} onPress={ask}
            style={[styles.center, { width: 38, height: 38, borderRadius: 19, backgroundColor: idea.trim() ? '#F5F5F7' : '#262628' }]}>
            <Icon name="send" size={15} color={idea.trim() ? '#000000' : color.faint} />
          </Pressable>
        </View>
      </ScrollView>

      {/* Held at the bottom: use it in the status box, or post it now. Nothing is posted until one is tapped. */}
      {hasDraft && (
        <View style={[styles.row, { gap: 10, paddingHorizontal: 18, paddingTop: 12, paddingBottom: 34, borderTopWidth: 1, borderColor: line }]}>
          <Pressable role="button" disabled={isWriting || !draft?.trim()} onPress={() => use(draft!.trim(), font)}
            style={({ pressed }) => [styles.center, { flex: 1, height: 50, borderRadius: 25, borderWidth: 1, borderColor: '#FFFFFF33', backgroundColor: pressed ? '#262628' : undefined }]}>
            <T bold size={16} style={{ lineHeight: 20 }}>{t('Use this')}</T>
          </Pressable>
          <Pressable role="button" disabled={isWriting || !draft?.trim()} onPress={() => post(draft!.trim(), font)}
            style={({ pressed }) => [styles.row, { flex: 1, justifyContent: 'center', gap: 8, height: 50, borderRadius: 25, backgroundColor: pressed ? '#C7C7CC' : '#F5F5F7', opacity: isWriting ? 0.5 : 1 }]}>
            <T bold size={16} tone="#000000" style={{ lineHeight: 20 }}>{t('Next')}</T>
            <Icon name="next" size={15} color="#000000" />
          </Pressable>
        </View>
      )}
      {!hasDraft && <View style={{ height: 24 }} />}
    </SwipeSheet>
  );
}
