import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { app } from '../appModel.ts';
import { t } from '../core/language.ts';
import type { ChatSession } from '../core/session.ts';
import { shareText } from '../shareText.ts';
import { Icon, type IconName } from '../ui/icons.tsx';
import { Avatar, Button, T, styles } from '../ui/kit.tsx';
import { color } from '../ui/theme.ts';
import { Sheet } from './Sheet.tsx';

/** A button that lists everyone the person can send something to: friends here, or anyone through another app. */
export function SendTo({ label, icon, isQuiet, isRound, pick, message }: {
  label: string; icon: IconName; isQuiet?: boolean; /** A small round icon button, such as under an AI answer. */ isRound?: boolean; pick: (session: ChatSession) => void; /** What someone outside Huddle gets. */ message: () => string;
}) {
  const [isOpen, setOpen] = useState(false);
  const [note, setNote] = useState<string>();
  const close = () => { setOpen(false); setNote(undefined); };
  const [isSending, setSending] = useState(false);
  const sendToChat = async (id: string) => {
    setSending(true);
    try { await app.aiServer!.sendToGroup({ id, text: message().slice(0, 4000) }); close(); app.set({ tab: 'chats' }); app.openGroupPage({ name: 'chat', id }); void app.loadGroups(); }
    catch { setNote('Couldn’t send that. Try again.'); } finally { setSending(false); }
  };
  const sendOutside = async () => {
    const result = await shareText(message());
    if (result === 'copied') setNote('Copied. Paste it into any app to send it.');
    else if (result === 'failed') setNote('Couldn’t share that. Try again.');
    else if (result === 'sent') close();
  };
  return (
    <>
      {isRound ? (
        <Pressable role="button" accessibilityLabel={t(label)} hitSlop={8} onPress={() => setOpen(true)}
          style={({ pressed }) => [styles.center, { width: 36, height: 36, borderRadius: 18, borderWidth: 1, borderColor: color.edge, backgroundColor: pressed ? '#2C2C2E' : 'transparent' }]}>
          <Icon name={icon} size={16} color={color.white} />
        </Pressable>
      ) : <Button small finish={isQuiet ? 'graphite' : 'silver'} label={label} icon={icon} onPress={() => setOpen(true)} />}
      {!!isOpen && (
        <Sheet title={label} close={close}>
          <View>
            {/* Huddle chats and groups first: the message goes there and the chat opens. */}
            {app.myGroups.map((group) => (
              <Pressable key={group.id} role="button" disabled={isSending} onPress={() => void sendToChat(group.id)} style={({ pressed }) => [styles.row, { gap: 12, minHeight: 60, opacity: pressed || isSending ? 0.7 : 1 }]}>
                <Avatar name={group.isSelf ? t('You') : group.name} size={40} isMe={group.isSelf} photo={group.picture} />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <T bold size={16} numberOfLines={1}>{group.isSelf ? t('Message yourself') : group.name}</T>
                  {!group.isDirect && !group.isSelf && <T size={12} tone={color.muted}>{t('Group')}</T>}
                </View>
                <Icon name="next" size={16} color={color.faint} />
              </Pressable>
            ))}
            {app.sessions.filter((session) => session.friend).map((session) => (
              <Pressable key={session.id} role="button" onPress={() => { close(); pick(session); }} style={({ pressed }) => [styles.row, { gap: 12, minHeight: 60, opacity: pressed ? 0.7 : 1 }]}>
                <Avatar name={session.friendName} size={40} />
                <T bold size={16} style={{ flex: 1 }}>{session.friendName}</T>
                <Icon name="next" size={16} color={color.faint} />
              </Pressable>
            ))}
            <Pressable role="button" onPress={() => void sendOutside()} style={({ pressed }) => [styles.row, { gap: 12, minHeight: 64, borderTopWidth: 1, borderColor: color.line, opacity: pressed ? 0.7 : 1 }]}>
              <View style={[styles.center, { width: 40 }]}><Icon name="share" color={color.soft} /></View>
              <View style={{ flex: 1 }}>
                <T bold size={16}>{t('Someone not on Huddle')}</T>
                <T size={13} tone={color.muted} aria-live="polite">{t(note ?? 'Send it as a message in WhatsApp or any other app')}</T>
              </View>
            </Pressable>
          </View>
        </Sheet>
      )}
    </>
  );
}
