import { t } from '../core/language.ts';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { app } from '../appModel.ts';
import { answersLeft } from '../core/aiLimit.ts';
import { isWebPreview } from '../storage.ts';
import { Icon } from '../ui/icons.tsx';
import { Avatar, Button, Field, Page, PlainButton, T, styles } from '../ui/kit.tsx';
import { color } from '../ui/theme.ts';

export function You() {
  const [server, setServer] = useState('');
  const [code, setCode] = useState('');
  const [problem, setProblem] = useState<string>();
  const [isLeaving, setLeaving] = useState(false);

  return (
    <Page title="You">
      <View style={[styles.row, { gap: 12 }]}>
        <Avatar name={app.profile?.name ?? ''} isMe size={56} />
        <View>
          <T bold size={17}>{app.profile?.name}</T>
          <T size={13} tone={color.muted}>{app.profile?.phone}</T>
        </View>
      </View>
      <Pressable role="button" onPress={() => app.set({ isConnectingAI: true })} style={[styles.box, styles.row, { padding: 14 }]}>
        <Icon name="sparkle" size={18} />
        <T bold size={16} style={{ flex: 1 }}>{t('Connect your AI')}</T>
        <T tone={color.muted}>{app.ai.provider === 'claude' ? 'Claude' : 'Huddle AI'}</T>
        <Icon name="next" size={16} color={color.faint} />
      </Pressable>

      {!app.usesOwnAI && (
        <Pressable role="button" onPress={() => app.set({ showsPlans: true })} style={[styles.box, styles.row, { padding: 14 }]}>
          <Icon name="status" size={18} />
          <T bold size={16} style={{ flex: 1 }}>{t('Huddle AI today')}</T>
          <T tone={color.muted}>{t('{count} left', { count: answersLeft(app.aiUse) })}</T>
          <Icon name="next" size={16} color={color.faint} />
        </Pressable>
      )}

      <Pressable role="button" onPress={() => app.set({ showsSettings: true })} style={[styles.box, styles.row, { padding: 14 }]}>
        <Icon name="lock" size={18} />
        <T bold size={16} style={{ flex: 1 }}>{t('Privacy and settings')}</T>
        <Icon name="next" size={16} color={color.faint} />
      </Pressable>

      {/* The only way in for people without a business account. Everywhere else they see just the ads. */}
      <Pressable role="button" onPress={() => app.set({ showsBusinessAccount: true })} style={[styles.box, styles.row, { padding: 14 }]}>
        <Icon name="store" size={18} />
        <T bold size={16} style={{ flex: 1 }}>{app.businessAccount ? 'Huddle for Business' : t('Have a business?')}</T>
        {app.businessAccount && <T tone={color.muted} numberOfLines={1} style={{ maxWidth: 110 }}>{app.businessAccount.name}</T>}
        <Icon name="next" size={16} color={color.faint} />
      </Pressable>

      <T bold size={13} tone={color.muted}>{t('Chat with a real friend')}</T>
      {isWebPreview ? (
        <T size={14} tone={color.muted}>{t('This works in the phone app, not in this web preview. Try the chat with Alex instead.')}</T>
      ) : app.liveRoom ? (
        <>
          <T>Room “{app.liveRoom.code}” on {app.liveRoom.server}</T>
          <Button label="Leave room" finish="graphite" onPress={() => app.leaveRoom()} />
        </>
      ) : (
        <>
          <T size={13} tone={color.muted}>Start the chat server on your computer, then enter its address and the same room code on both phones. For testing only: anyone with the code can join.</T>
          <Field label="Server address" placeholder="http://192.168.1.20:8787" value={server} onChangeText={setServer} keyboardType="url" autoCapitalize="none" autoCorrect={false} />
          <Field label="Room code" value={code} onChangeText={setCode} autoCapitalize="none" autoCorrect={false} />
          {problem && <T size={13} tone={color.dangerText}>{problem}</T>}
          <Button label="Join room" onPress={() => setProblem(app.joinRoom(server, code))} />
        </>
      )}

      {isLeaving ? (
        <View style={[styles.box, { gap: 10 }]}>
          <T size={14}>Sign out? This removes your profile{app.claudeKey ? ' and saved Claude key' : ''} from this {isWebPreview ? 'browser' : 'phone'}.</T>
          <View style={styles.row}>
            <Button small label="Sign out" onPress={() => void app.signOut()} style={{ flex: 1 }} />
            <Button small label="Cancel" finish="graphite" onPress={() => setLeaving(false)} style={{ flex: 1 }} />
          </View>
        </View>
      ) : <PlainButton label="Sign out" text="Sign out" tone={color.dangerText} onPress={() => setLeaving(true)} />}
    </Page>
  );
}
