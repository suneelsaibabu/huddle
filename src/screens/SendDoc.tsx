import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { blankDoc } from '../core/docs.ts';
import { t } from '../core/language.ts';
import type { ChatSession } from '../core/session.ts';
import { app } from '../appModel.ts';
import { contentFromFile } from '../core/officeFiles.ts';
import { pickGroupFile } from '../groupFiles.ts';
import { Icon } from '../ui/icons.tsx';
import { Button, T, styles } from '../ui/kit.tsx';
import { color } from '../ui/theme.ts';
import { Sheet } from './Sheet.tsx';

/** How long this sheet takes to close, before the new doc opens over the chat. */
const sheetGone = 450;
const bytesOf = (base64: string) => Uint8Array.from(atob(base64), (letter) => letter.charCodeAt(0));

/** Uploads one document, or starts a new doc or sheet, in the chat. */
export function SendDoc({ session, close }: { session: ChatSession; close: () => void }) {
  const [problem, setProblem] = useState<string>();
  const [isBusy, setBusy] = useState(false);
  const who = session.friend ? session.friendName : t('Your friend');

  const pick = async () => {
    setProblem(undefined);
    setBusy(true);
    const picked = await pickGroupFile();
    if (!picked) { setBusy(false); return; }
    if ('problem' in picked) { setBusy(false); setProblem(picked.problem); return; }
    // Word, Excel, CSV and text open in the chat to edit together; any other document is sent as it is.
    const isEditable = /\.(docx|xlsx|csv|txt|md)$/i.test(picked.name);
    let isSent = false;
    try {
      if (isEditable) isSent = await session.shareDoc(contentFromFile(picked.name, bytesOf(picked.data)), picked.name, sheetGone);
      else if (app.aiServer) isSent = await session.sendFile(await app.aiServer.putFile(picked.name, picked.data));
      else { setBusy(false); setProblem('Documents need Huddle’s server.'); return; }
    } catch { isSent = false; }
    setBusy(false);
    if (isSent) close();
    else setProblem(session.sendProblem ?? 'Couldn’t send it. Try again.');
  };
  const create = async (kind: 'doc' | 'sheet') => {
    if (await session.shareDoc(blankDoc(kind, ''), undefined, sheetGone)) close();
    else setProblem(session.sendProblem ?? 'Couldn’t send it. Try again.');
  };

  return (
    <Sheet title="Share a document" close={close}>
      <T size={14} tone={color.muted}>{t('{who} can open it, edit any line or cell, and ask AI to change it. Everyone sees the newest version.', { who })}</T>
      <Pressable role="button" accessibilityLabel={t('Upload a document')} disabled={isBusy} onPress={() => void pick()}
        style={({ pressed }) => [styles.row, { gap: 14, padding: 14, borderRadius: 16, borderWidth: 1, borderColor: color.edge, backgroundColor: color.card, opacity: isBusy ? 0.5 : pressed ? 0.7 : 1 }]}>
        <View style={[styles.center, { width: 42, height: 42, borderRadius: 12, borderWidth: 1, borderColor: color.graphiteLine, backgroundColor: color.surface }]}>
          <Icon name="doc" size={20} color={color.white} />
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <T bold size={16}>{t('Upload a document')}</T>
          <T size={13} tone={color.muted}>{t('From your phone')}</T>
        </View>
        <Icon name="next" size={16} color={color.faint} />
      </Pressable>
      {!!problem && <T size={14} tone={color.dangerText} aria-live="polite">{t(problem)}</T>}
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Button finish="graphite" label="New doc" style={{ flex: 1 }} onPress={() => void create('doc')} />
        <Button label="New sheet" style={{ flex: 1 }} onPress={() => void create('sheet')} />
      </View>
      <T size={12} tone={color.faint}>{t('Docs and sheets open here so you can both edit them. Any other document is sent as it is.')}</T>
    </Sheet>
  );
}
