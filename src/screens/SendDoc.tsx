import { useState } from 'react';
import { View } from 'react-native';
import { blankDoc } from '../core/docs.ts';
import { t } from '../core/language.ts';
import type { ChatSession } from '../core/session.ts';
import { pickDocFile } from '../docFiles.ts';
import { Button, Field, T } from '../ui/kit.tsx';
import { color } from '../ui/theme.ts';
import { Sheet } from './Sheet.tsx';

/** Sends a Word or Excel file, or a new doc or sheet, into the chat. */
export function SendDoc({ session, close }: { session: ChatSession; close: () => void }) {
  const [name, setName] = useState('');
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
    if (await session.shareDoc(blankDoc(kind, name.trim()))) close();
    else setProblem(session.sendProblem ?? 'Couldn’t send it. Try again.');
  };

  return (
    <Sheet title="Send a doc or sheet" close={close}>
      <T size={14} tone={color.muted}>{t('{who} can open it, edit any line or cell, and ask AI to change it. Everyone sees the newest version.', { who })}</T>
      <Button label="Pick a Word, Excel or CSV file" icon="attach" disabled={isBusy} onPress={() => void pick()} />
      {problem && <T size={14} tone={color.dangerText} aria-live="polite">{t(problem)}</T>}
      <T bold size={13} tone={color.soft}>{t('Or start a new one')}</T>
      <Field label="Name" placeholder="Name, such as Trip budget" value={name} onChangeText={setName} maxLength={80} />
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Button finish="graphite" label="New doc" icon="doc" style={{ flex: 1 }} onPress={() => void create('doc')} />
        <Button finish="graphite" label="New sheet" icon="sheet" style={{ flex: 1 }} onPress={() => void create('sheet')} />
      </View>
      <T size={12} tone={color.faint}>{t('Only the words and numbers come across. Pictures, formatting, formulas and extra sheets stay in the original file.')}</T>
    </Sheet>
  );
}
