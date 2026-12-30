import { t } from '../core/language.ts';
import { Pressable, View } from 'react-native';
import { Modal } from '../ui/Modal.tsx';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { app } from '../appModel.ts';
import { muteLengths, type MuteLength } from '../core/chatCommands.ts';
import type { ChatSession } from '../core/session.ts';
import { Button, PrivateBox, T, Title } from '../ui/kit.tsx';
import { color } from '../ui/theme.ts';

/** Mute and archive, opened by holding a chat or tapping its More button. */
export function ChatOptions({ session, close }: { session: ChatSession; close: () => void }) {
  const insets = useSafeAreaInsets();
  const isArchived = app.isArchived(session.id);
  const choose = (action: () => void) => () => { action(); close(); };
  return (
    <Modal transparent animationType="fade" onRequestClose={close}>
      <View style={{ flex: 1, width: '100%', maxWidth: 460, alignSelf: 'center', justifyContent: 'flex-end' }}>
        <Pressable accessibilityLabel="Close options" onPress={close} style={{ flex: 1, backgroundColor: '#000000AA' }} />
        <View style={{ padding: 20, paddingBottom: insets.bottom + 20, gap: 10, backgroundColor: color.surface, borderTopWidth: 1, borderColor: color.lineStrong }}>
          <Title size={20}>{session.friendName}</Title>
          {app.isMuted(session.id) ? <Button label="Unmute" finish="graphite" onPress={choose(() => app.mute(session.id))} /> : (
            <>
              <T size={13} tone={color.muted}>{t('Mute this chat')}</T>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                {(Object.keys(muteLengths) as MuteLength[]).map((length) => (
                  <Button key={length} small label={length[0].toUpperCase() + length.slice(1)} hint={`Mute ${length === 'always' ? length : `for ${length}`}`} finish="graphite" style={{ flex: 1, paddingHorizontal: 4 }}
                    onPress={choose(() => app.mute(session.id, length))} />
                ))}
              </View>
            </>
          )}
          <Button label={isArchived ? 'Move back to Chats' : 'Archive chat'} finish="graphite" onPress={choose(() => app.archive(session.id, !isArchived))} />
          <Button label="Cancel" onPress={close} />
        </View>
      </View>
    </Modal>
  );
}

/** What AI just did with a chat. Only this person sees it. */
export function AINote() {
  if (!app.note) return null;
  return <PrivateBox onClose={() => app.set({ note: undefined })}><T size={14}>{app.note}</T></PrivateBox>;
}
