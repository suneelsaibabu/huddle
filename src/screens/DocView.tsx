import { useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, TextInput, View } from 'react-native';
import { Modal } from '../ui/Modal.tsx';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { SwipeBack } from '../ui/SwipeBack.tsx';
import { timeLabel } from '../core/catalog.ts';
import { cellName, columnName, deleteRow, insertRow, preview, setCell, sizeLabel, widthOf, type SharedDoc, type DocChange } from '../core/docs.ts';
import { t } from '../core/language.ts';
import type { ChatSession } from '../core/session.ts';
import { saveDocFile } from '../docFiles.ts';
import { Icon } from '../ui/icons.tsx';
import { Button, PlainButton, PrivateBox, RoundButton, T, Title, styles } from '../ui/kit.tsx';
import { color } from '../ui/theme.ts';
import { AIWave } from '../ui/AIWave.tsx';

const cellWidth = 116;

/** A shared doc or sheet, open over the chat. Edits by hand go to everyone; AI's changes wait for Save. */
export function DocView({ session }: { session: ChatSession }) {
  const doc = session.openDoc;
  if (!doc) return null;
  return (
    // Its own safe area: the app gives pages no top gap, but this opens over everything, under the clock.
    // A swipe right from the left edge goes back to the chat, as on every page (edge only, so the sheet still scrolls sideways).
    <Modal animationType="slide" onRequestClose={() => session.showDoc(undefined)}>
      <SafeAreaProvider style={{ backgroundColor: color.black }}>
        <SwipeBack close={session.closeDoc} edgeOnly><DocScreen key={doc.id} session={session} doc={doc} /></SwipeBack>
      </SafeAreaProvider>
    </Modal>
  );
}

/** `before` is what the cell held when the person started, so a change someone else made meanwhile isn't written over. */
type Editing = { row: number; col: number; text: string; before: string; isNew?: boolean };

function DocScreen({ session, doc }: { session: ChatSession; doc: SharedDoc }) {
  const insets = useSafeAreaInsets();
  const [editing, setEditing] = useState<Editing>();
  const [ask, setAsk] = useState('');
  const [problem, setProblem] = useState<string>();
  const { docAsk } = session;
  const isSheet = doc.kind === 'sheet';
  const proposal = docAsk?.docID === doc.id ? docAsk.edit : undefined;
  const shown = preview(doc, proposal?.changes ?? []);
  const width = widthOf(shown.rows.map((row) => row.cells));
  const fit = session.docAskFit;
  const lineWord = isSheet ? 'row' : 'line';

  // Someone else may change the same cell while this one is being typed.
  const current = editing && !editing.isNew ? doc.rows[editing.row]?.[isSheet ? editing.col : 0] ?? '' : undefined;
  const isOverwritten = !!editing && !editing.isNew && current !== editing.before;

  const startEdit = (row: number, col: number) => {
    if (proposal) return;
    const text = doc.rows[row]?.[isSheet ? col : 0] ?? '';
    setEditing({ row, col, text, before: text });
  };
  const saveEdit = async () => {
    if (!editing) return;
    const change: DocChange = editing.isNew ? insertRow(doc, editing.row, isSheet ? editing.text.split(/\s*,\s*/) : [editing.text])
      : { ...setCell(doc, editing.row, editing.col, editing.text), before: editing.before };
    if (change.op === 'set' && change.text === change.before) return setEditing(undefined);
    if (await session.editDoc(doc.id, [change])) setEditing(undefined);
  };
  const removeRow = async (row: number) => { if (await session.editDoc(doc.id, [deleteRow(doc, row)])) setEditing(undefined); };
  const addColumn = () => setEditing({ row: 0, col: width, text: '', before: '' });
  const askAI = () => {
    const text = ask.trim();
    if (!text) return;
    setEditing(undefined);
    void session.askDoc(doc.id, text);
  };
  const download = async () => setProblem(await saveDocFile(doc));

  const editingLabel = editing && (editing.isNew ? t(isSheet ? 'New row' : 'New line') : isSheet ? cellName(editing.row, editing.col) : t('Line {number}', { number: editing.row + 1 }));

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, width: '100%', maxWidth: 720, alignSelf: 'center', backgroundColor: color.black }}>
      <View style={[styles.row, { gap: 10, paddingTop: insets.top + 8, paddingHorizontal: 12, paddingBottom: 8, borderBottomWidth: 1, borderColor: '#1F2024' }]}>
        <RoundButton icon="back" label="Back to chat" onPress={() => session.showDoc(undefined)} />
        <Icon name={isSheet ? 'sheet' : 'doc'} size={20} color={color.bright} />
        <View style={{ flex: 1 }}>
          <Title size={18}>{doc.title}</Title>
          <T size={12} tone={color.muted} numberOfLines={1}>
            {sizeLabel(doc)} · {t('Edited by {who}', { who: session.nameOf(doc.updatedBy) })} {timeLabel(doc.updatedAt)}
          </T>
        </View>
        <PlainButton icon="download" label={Platform.OS === 'web' ? (isSheet ? 'Download as Excel' : 'Download as Word') : (isSheet ? 'Open in Excel' : 'Open in Word')} onPress={() => void download()} />
      </View>
      {!!problem && <T size={13} tone={color.dangerText} style={{ paddingHorizontal: 16, paddingTop: 6 }} aria-live="polite">{t(problem)}</T>}

      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 12, gap: 4 }} keyboardShouldPersistTaps="handled">
        {isSheet ? (
          <ScrollView horizontal keyboardShouldPersistTaps="handled">
            <View>
              <View style={{ flexDirection: 'row' }}>
                <View style={{ width: 36 }} />
                {Array.from({ length: width }, (_, col) => (
                  <T key={col} size={11} tone={color.faint} style={{ width: cellWidth, textAlign: 'center', paddingVertical: 4 }}>{columnName(col)}</T>
                ))}
              </View>
              {shown.rows.map((row, r) => (
                <View key={r} style={{ flexDirection: 'row' }}>
                  <T size={11} tone={color.faint} style={{ width: 36, textAlign: 'center', paddingTop: 10 }}>{r + 1}</T>
                  {Array.from({ length: width }, (_, col) => {
                    const isPicked = editing && !editing.isNew && editing.row === r && editing.col === col;
                    const isChanged = row.mark === 'added' || (row.mark === 'changed' && (row.before?.[col] ?? '') !== (row.cells[col] ?? ''));
                    return (
                      <Pressable key={col} role="button" accessibilityLabel={`${cellName(r, col)} ${row.cells[col] ?? ''}`} onPress={() => startEdit(r, col)}
                        style={{
                          width: cellWidth, minHeight: 38, paddingHorizontal: 8, paddingVertical: 8, borderWidth: 1, marginLeft: -1, marginTop: -1,
                          borderColor: isPicked ? color.bright : color.line, backgroundColor: isChanged ? '#2A3B2F' : r === 0 ? color.surface : color.field,
                        }}>
                        <T size={14} bold={r === 0} numberOfLines={3}>{row.cells[col] ?? ''}</T>
                      </Pressable>
                    );
                  })}
                </View>
              ))}
            </View>
          </ScrollView>
        ) : shown.rows.map((row, r) => {
          const isPicked = editing && !editing.isNew && editing.row === r;
          return (
            <Pressable key={r} role="button" accessibilityLabel={`${t('Line {number}', { number: r + 1 })}: ${row.cells[0] ?? ''}`} onPress={() => startEdit(r, 0)}
              style={{ flexDirection: 'row', gap: 10, paddingVertical: 6, paddingHorizontal: 8, borderRadius: 8, borderWidth: 1,
                borderColor: isPicked ? color.bright : 'transparent', backgroundColor: row.mark !== 'same' ? '#2A3B2F' : undefined }}>
              <T size={11} tone={color.faint} style={{ width: 22, textAlign: 'right', paddingTop: 3 }}>{r + 1}</T>
              <View style={{ flex: 1 }}>
                {row.mark === 'changed' && <T size={14} tone={color.faint} style={{ textDecorationLine: 'line-through' }}>{row.before?.[0]}</T>}
                <T size={16} tone={row.cells[0] ? color.white : color.faint}>{row.cells[0] || ' '}</T>
              </View>
              {row.mark !== 'same' && <T size={11} bold tone={color.bright}>{t(row.mark === 'added' ? 'New' : 'Changed')}</T>}
            </Pressable>
          );
        })}
        {shown.removed.map((cells, index) => (
          <T key={`removed-${index}`} size={14} tone={color.faint} style={{ textDecorationLine: 'line-through', paddingHorizontal: 8, paddingVertical: 4 }}>
            {t('Removed')}: {cells.filter(Boolean).join(' · ')}
          </T>
        ))}
        {!proposal && !editing && (
          <View style={[styles.row, { flexWrap: 'wrap', paddingTop: 8 }]}>
            <Button small finish="graphite" icon="plus" label={isSheet ? 'Add row' : 'Add line'} onPress={() => setEditing({ row: doc.rows.length, col: 0, text: '', before: '', isNew: true })} />
            {isSheet && width < 26 && <Button small finish="graphite" icon="plus" label="Add column" onPress={addColumn} />}
          </View>
        )}
      </ScrollView>

      <View style={{ paddingHorizontal: 12, paddingTop: 10, paddingBottom: insets.bottom + 12, gap: 8, borderTopWidth: 1, borderColor: '#1F2024', backgroundColor: color.black }}>
        {editing ? (
          <View style={{ gap: 8 }}>
            <View style={styles.row}>
              <T bold size={13} tone={color.soft} style={{ flex: 1 }}>{editingLabel}</T>
              <T size={12} tone={color.muted}>{t('Everyone in the chat sees your change')}</T>
            </View>
            {isOverwritten && <T size={13} tone={color.dangerText} aria-live="polite">{t('{who} just changed this. Check it before you save.', { who: session.nameOf(doc.updatedBy) })}</T>}
            <TextInput autoFocus multiline={!isSheet} value={editing.text} onChangeText={(text) => setEditing({ ...editing, text })}
              accessibilityLabel={editingLabel} placeholder={t(editing.isNew && isSheet ? 'Friday, lunch, 40' : 'Type here')} placeholderTextColor={color.faint}
              keyboardAppearance="dark" onSubmitEditing={isSheet ? () => void saveEdit() : undefined}
              style={[styles.field, { minHeight: 48, maxHeight: 140, paddingVertical: 10, fontSize: 16 }]} />
            <View style={[styles.row, { flexWrap: 'wrap' }]}>
              <Button small label="Save" icon="check" onPress={() => void saveEdit()} />
              <Button small finish="graphite" label="Cancel" onPress={() => setEditing(undefined)} />
              {!editing.isNew && (!isSheet || editing.col === 0) && doc.rows.length > 1 && (
                <Button small finish="graphite" label={isSheet ? 'Delete row' : 'Delete line'} onPress={() => void removeRow(editing.row)} />
              )}
              {!editing.isNew && (
                <Button small finish="graphite" label={isSheet ? 'Add row below' : 'Add line below'} onPress={() => setEditing({ row: editing.row + 1, col: 0, text: '', before: '', isNew: true })} />
              )}
            </View>
          </View>
        ) : (
          <PrivateBox label="Ask AI to change this. Only you see it until you save." onClose={docAsk ? () => session.clearDocAsk() : undefined}>
            {docAsk?.isThinking && <View style={[styles.row, { gap: 10 }]}><AIWave size={6} tint={color.soft} /><T size={14} tone={color.soft}>{t('Looking…')}</T></View>}
            {!!docAsk?.problem && <T size={14} tone={color.soft}>{t(docAsk.problem)}</T>}
            {proposal && (
              <View style={{ gap: 8 }} aria-live="polite">
                <T bold size={14}>{proposal.summary}</T>
                {fit.fits < fit.of && <T size={13} tone={color.dangerText}>{fit.fits
                  ? t('Someone changed the {kind} since. {fits} of {total} changes still fit.', { kind: t(doc.kind === 'doc' ? 'doc' : 'sheet'), fits: fit.fits, total: fit.of })
                  : t('Someone changed the {kind} since, so these changes no longer fit. Ask again.', { kind: t(doc.kind === 'doc' ? 'doc' : 'sheet') })}</T>}
                <View style={styles.row}>
                  <Button small label="Save changes" icon="check" disabled={!fit.fits} hint="Save AI’s changes for everyone in the chat" onPress={() => { void session.saveDocAsk(); setAsk(''); }} />
                  <Button small finish="graphite" label="Discard" onPress={() => session.clearDocAsk()} />
                </View>
              </View>
            )}
            {!proposal && (
              <View style={[styles.row, { alignItems: 'flex-end' }]}>
                <TextInput value={ask} onChangeText={setAsk} placeholder={t(isSheet ? 'Try “add a row: Friday, lunch, 40”' : 'Try “add a line for Friday’s budget”')}
                  placeholderTextColor={color.faint} accessibilityLabel={t('Ask AI to change this')} keyboardAppearance="dark" multiline
                  style={{ flex: 1, minHeight: 44, maxHeight: 100, borderRadius: 22, borderWidth: 1, borderColor: '#4A4D55', backgroundColor: color.field, paddingHorizontal: 14, paddingVertical: 10, fontSize: 15, color: color.white }} />
                <RoundButton icon="sparkle" label="Ask AI" finish="silver" disabled={!ask.trim() || !!docAsk?.isThinking} onPress={askAI} />
              </View>
            )}
            {!proposal && !docAsk && <T size={12} tone={color.muted}>{t('Or tap any {kind} to change it yourself.', { kind: t(isSheet ? 'cell' : lineWord) })}</T>}
          </PrivateBox>
        )}
      </View>
    </KeyboardAvoidingView>
  );
}
