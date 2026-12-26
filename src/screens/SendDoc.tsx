import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { blankDoc } from '../core/docs.ts';
import { t } from '../core/language.ts';
import type { ChatSession } from '../core/session.ts';
import { pickDocFile } from '../docFiles.ts';
import { Button, T, styles } from '../ui/kit.tsx';
import { color } from '../ui/theme.ts';
import { Sheet } from './Sheet.tsx';

/** Sends a Word or Excel file, or a new doc or sheet, into the chat. */
export function SendDoc({ session, close }: { session: ChatSession; close: () => void }) {
  const [problem, setProblem] = useState<string>();
  const [isBusy, setBusy] = useState(false);
  const who = session.friend ? session.friendName : t('Your friend');

  const pick = async () => {
    setProblem(undefined);
    setBusy(true);
    const picked = await pickDocFile();
    setBusy(false);
    if (!picked) return;
    if ('problem' in picked) return setProblem(picked.problem);
    if (await session.shareDoc(picked.doc, picked.fileName)) close();
    else setProblem(session.sendProblem ?? 'Couldn’t send it. Try again.');
  };
  const create = async (kind: 'doc' | 'sheet') => {
    if (await session.shareDoc(blankDoc(kind, ''))) close();
    else setProblem(session.sendProblem ?? 'Couldn’t send it. Try again.');
  };

  return (
    <Sheet title="Send a doc or sheet" close={close}>
      <T size={14} tone={color.muted}>{t('{who} can open it, edit any line or cell, and ask AI to change it. Everyone sees the newest version.', { who })}</T>
      <T bold size={12} tone={color.faint} style={{ letterSpacing: 1 }}>{t('SHARE IN CHAT')}</T>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {fileTiles.map((tile) => (
          <Pressable key={tile.tag} role="button" accessibilityLabel={`${t(tile.name)}, ${t(tile.detail)}`} disabled={isBusy} onPress={() => void pick()}
            style={({ pressed }) => [styles.row, { width: '48.5%', gap: 10, padding: 10, borderRadius: 14, borderWidth: 1, borderColor: color.edge, backgroundColor: color.card, opacity: isBusy ? 0.5 : pressed ? 0.75 : 1 }]}>
            <View style={[styles.center, { width: 38, height: 38, borderRadius: 10, borderWidth: 1, borderColor: color.graphiteLine, backgroundColor: color.surface }]}>
              <T bold size={11} tone={color.bright}>{tile.tag}</T>
            </View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <T bold size={15}>{t(tile.name)}</T>
              <T size={12} tone={color.muted} numberOfLines={1}>{t(tile.detail)}</T>
            </View>
          </Pressable>
        ))}
      </View>
      {!!problem && <T size={14} tone={color.dangerText} aria-live="polite">{t(problem)}</T>}
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Button finish="graphite" label="New doc" style={{ flex: 1 }} onPress={() => void create('doc')} />
        <Button label="New sheet" style={{ flex: 1 }} onPress={() => void create('sheet')} />
      </View>
      <T size={12} tone={color.faint}>{t('Only the words and numbers come across. Pictures, formatting, formulas and extra sheets stay in the original file.')}</T>
    </Sheet>
  );
}

/** As in the design: each kind of file, all picked from the phone. */
const fileTiles = [
  { tag: 'DOC', name: 'Word', detail: 'From your phone' },
  { tag: 'XLS', name: 'Excel', detail: 'From your phone' },
  { tag: 'CSV', name: 'CSV', detail: 'Opens as a sheet' },
  { tag: 'TXT', name: 'Text', detail: 'Opens as a doc' },
];
