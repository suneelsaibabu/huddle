// What a real chat between people has on top of words: ticks, online and last seen, the long-press menu (react, reply,
// forward, copy, edit with AI, delete), forwarding to another chat, private AI about the chat, and full-screen photos.
import { useState } from 'react';
import { Animated, Image, Modal, PanResponder, Pressable, ScrollView, TextInput, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { app } from '../appModel.ts';
import type { Group, GroupMessage, MessageStatus } from '../core/groups.ts';
import { catchUpAsk, chatSummaryAsk } from '../core/aiChat.ts';
import { t } from '../core/language.ts';
import { Icon, type IconName } from '../ui/icons.tsx';
import { AIWave } from '../ui/AIWave.tsx';
import { RoundButton, T, styles } from '../ui/kit.tsx';
import { MessageText } from '../ui/RichText.tsx';
import { color } from '../ui/theme.ts';
import { Sheet } from './Sheet.tsx';
import { GroupPicture } from './Groups.tsx';

/** A light blue that reads on the bubble, as read ticks do in other chat apps. */
export const readBlue = '#53BDFF';

/** One tick sent, two delivered, two blue read. */
export function Ticks({ status, size = 13 }: { status?: MessageStatus; size?: number }) {
  if (!status) return null;
  const tint = status === 'read' ? readBlue : color.soft;
  const label = t(status === 'read' ? 'Read' : status === 'delivered' ? 'Delivered' : 'Sent');
  return (
    <View accessibilityLabel={label} style={{ width: status === 'sent' ? size : size * 1.45, height: size }}>
      <View style={{ position: 'absolute', left: 0 }}><Icon name="check" size={size} color={tint} /></View>
      {status !== 'sent' && <View style={{ position: 'absolute', left: size * 0.45 }}><Icon name="check" size={size} color={tint} /></View>}
    </View>
  );
}

/** "online", or "last seen today at 9:41 PM", for a chat between two people. */
export function presenceOf(group: Pick<Group, 'isOnline' | 'lastSeen'>): string | undefined {
  if (group.isOnline) return t('online');
  if (!group.lastSeen) return undefined;
  const at = new Date(group.lastSeen);
  const time = at.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  const days = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(group.lastSeen).setHours(0, 0, 0, 0)) / 86_400_000);
  if (days === 0) return t('last seen today at {time}', { time });
  if (days === 1) return t('last seen yesterday at {time}', { time });
  return t('last seen {day}', { day: at.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) });
}

/** What a message says in one line, for menus and replies. */
export const lineOf = (message: GroupMessage) => (message.isUnsent ? t('This message was deleted') : message.text || (message.gif ? 'GIF' : message.file ? `📄 ${message.file.name}` : `📷 ${t('Photo')}`));
/** A message of one to three emoji alone shows big, as in other chat apps. */
export const isOnlyEmoji = (text?: string) => !!text && text.length <= 24 && /^(\p{Extended_Pictographic}|\p{Emoji_Component}|‍|️|\s)+$/u.test(text) && [...text.replace(/\s/g, '')].filter((one) => /\p{Extended_Pictographic}/u.test(one)).length <= 3;

const quickReactions = ['❤️', '😂', '👍', '😮', '😢', '🙏'];

/** Long-press on a message: a row of reactions, then what can be done with it. */
export function MessageMenu({ message, canAdminDelete, close, react, reply, forward, edit, unsend, hide, report, adminDelete }: {
  message: GroupMessage; canAdminDelete: boolean; close: () => void;
  react: (emoji: string) => void; reply: () => void; forward: () => void; edit: () => void; unsend: () => void; hide: () => void; report: () => void; adminDelete: () => void;
}) {
  const [isCopied, setCopied] = useState(false);
  const mine = message.reactions?.find((one) => one.isMine)?.emoji;
  const [openedAt] = useState(() => Date.now());
  const canEdit = message.isMine && !!message.text && !message.isUnsent && openedAt - message.at < 86_400_000;
  const rows: [IconName, string, () => void, boolean?][] = message.isUnsent ? [['trash', 'Delete for me', hide]] : [
    ['reply', 'Reply', reply],
    ['forward', 'Forward', forward],
    ...(message.text ? [['copy', isCopied ? 'Copied' : 'Copy', () => { void Clipboard.setStringAsync(message.text!); setCopied(true); setTimeout(close, 500); }] as [IconName, string, () => void]] : []),
    ...(canEdit ? [['sparkle', 'Edit, or change with AI', edit] as [IconName, string, () => void]] : []),
    ...(message.isMine ? [['trash', 'Delete for everyone', unsend, true] as [IconName, string, () => void, boolean]] : []),
    ['eyeOff', 'Delete for me', hide],
    ...(!message.isMine ? [['flag', 'Report', report, true] as [IconName, string, () => void, boolean]] : []),
    ...(canAdminDelete && !message.isMine ? [['trash', 'Delete for everyone (admin)', adminDelete, true] as [IconName, string, () => void, boolean]] : []),
  ];
  return (
    <Sheet title={message.isMine ? 'Your message' : message.name} close={close}>
      <T size={14} tone={color.soft} numberOfLines={3}>{lineOf(message)}</T>
      {!message.isUnsent && (
        <View style={[styles.row, { justifyContent: 'space-between', padding: 6, borderRadius: 28, backgroundColor: '#151517', borderWidth: 1, borderColor: '#FFFFFF17' }]}>
          {quickReactions.map((emoji) => (
            <Pressable key={emoji} role="button" accessibilityLabel={t('React with {emoji}', { emoji })} onPress={() => { void Haptics.selectionAsync(); react(mine === emoji ? '' : emoji); }}
              style={({ pressed }) => [styles.center, { width: 44, height: 44, borderRadius: 22, backgroundColor: mine === emoji ? '#3A3C42' : pressed ? '#262628' : undefined, transform: [{ scale: pressed ? 1.2 : 1 }] }]}>
              <T size={26} style={{ lineHeight: 32 }}>{emoji}</T>
            </Pressable>
          ))}
        </View>
      )}
      <View style={{ borderRadius: 20, borderWidth: 1, borderColor: '#FFFFFF17', backgroundColor: '#0A0A0B', overflow: 'hidden' }}>
        {rows.map(([icon, label, onPress, danger], i) => (
          <Pressable key={label} role="button" accessibilityLabel={t(label)} onPress={onPress}
            style={({ pressed }) => [styles.row, { gap: 14, minHeight: 52, paddingHorizontal: 16, borderTopWidth: i ? 1 : 0, borderColor: '#FFFFFF12', backgroundColor: pressed ? '#1C1C1E' : undefined }]}>
            <Icon name={icon} size={18} color={danger ? color.dangerText : color.white} />
            <T bold size={16} tone={danger ? color.dangerText : color.white} style={{ flex: 1 }}>{t(label)}</T>
          </Pressable>
        ))}
      </View>
    </Sheet>
  );
}

/** Pick a chat to forward a message to: the latest chats first. */
export function ForwardSheet({ fromID, close, pick }: { fromID: string; close: () => void; pick: (group: Group) => Promise<void> }) {
  const [query, setQuery] = useState('');
  const [sending, setSending] = useState<string>();
  const [sent, setSent] = useState<string[]>([]);
  const chats = app.myGroups.filter((group) => group.id !== fromID && (!query.trim() || app.namedGroup(group).name.toLowerCase().includes(query.trim().toLowerCase())));
  return (
    <Sheet title="Forward to…" close={close}>
      <View style={[styles.row, { gap: 8, height: 42, paddingHorizontal: 12, borderRadius: 21, backgroundColor: '#1C1C1E' }]}>
        <Icon name="search" size={16} color={color.muted} />
        <TextInput value={query} onChangeText={setQuery} placeholder={t('Search chats')} placeholderTextColor={color.faint} accessibilityLabel={t('Search chats')} keyboardAppearance="dark"
          style={{ flex: 1, fontSize: 16, color: color.white, paddingVertical: 0 }} />
      </View>
      {!chats.length && <T size={14} tone={color.muted}>{t('No other chats yet.')}</T>}
      {chats.slice(0, 40).map((group) => {
        const named = app.namedGroup(group);
        const isSent = sent.includes(group.id);
        return (
          <Pressable key={group.id} role="button" disabled={isSent || !!sending} onPress={() => { setSending(group.id); void pick(group).then(() => setSent([...sent, group.id])).finally(() => setSending(undefined)); }}
            style={({ pressed }) => [styles.row, { gap: 12, minHeight: 56, opacity: pressed ? 0.7 : 1 }]}>
            <GroupPicture group={named} size={42} />
            <T bold size={16} numberOfLines={1} style={{ flex: 1 }}>{named.name}</T>
            {sending === group.id ? <AIWave size={4} /> : isSent ? <T bold size={13} tone={color.soft}>{t('Sent')}</T> : <Icon name="send" size={16} color={color.soft} />}
          </Pressable>
        );
      })}
    </Sheet>
  );
}

/** Huddle AI inside the chat: catch up, sum up, write a reply, or ask anything about it. Only this person sees it. */
export function ChatAI({ messages, close, putInBox }: { messages: GroupMessage[]; close: () => void; putInBox: (text: string) => void }) {
  const [question, setQuestion] = useState('');
  const [asked, setAsked] = useState<string>();
  const [answer, setAnswer] = useState<string>();
  const [isWaiting, setWaiting] = useState(false);
  const lines = messages.filter((one) => !one.isUnsent && (one.text || one.gif || one.file || one.picture)).map((one) => ({ isMe: one.isMine, name: one.name, text: lineOf(one) }));
  const unread = Math.min(30, Math.max(5, lines.length));
  const ask = async (words: string, shown: string) => {
    if (isWaiting) return;
    setAsked(shown); setAnswer(undefined); setWaiting(true); setQuestion('');
    try { setAnswer(await app.askAboutChat(words, lines)); } catch (error) { setAnswer(error instanceof Error ? t(error.message) : t('AI couldn’t answer this time. Try again.')); } finally { setWaiting(false); }
  };
  const replyAsk = 'Write my next reply in this chat: short, friendly, in the chat’s language and tone, ready to send. Reply with only the message.';
  return (
    <Sheet title="Huddle AI" close={close}>
      <T size={13} tone={color.muted}>{t('Only you see what you ask and what AI answers.')}</T>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0 }} contentContainerStyle={{ gap: 8 }}>
        {([['Catch me up', 'chats', catchUpAsk(unread)], ['Sum up the chat', 'doc', chatSummaryAsk()], ['Write a reply', 'compose', replyAsk]] as [string, IconName, string][]).map(([label, icon, words]) => (
          <Pressable key={label} role="button" onPress={() => void ask(words, label)} disabled={!lines.length}
            style={({ pressed }) => [styles.row, { gap: 6, height: 38, paddingHorizontal: 14, borderRadius: 19, borderWidth: 1, borderColor: '#FFFFFF17', backgroundColor: pressed ? '#262628' : '#151517', opacity: lines.length ? 1 : 0.5 }]}>
            <Icon name={icon} size={14} color={color.soft} />
            <T bold size={14}>{t(label)}</T>
          </Pressable>
        ))}
      </ScrollView>
      {!!asked && (
        <View style={{ gap: 10 }}>
          <View style={{ alignSelf: 'flex-end', maxWidth: '85%', paddingHorizontal: 14, paddingVertical: 9, borderRadius: 18, backgroundColor: '#232428' }}><T>{t(asked)}</T></View>
          {isWaiting ? <View style={[styles.row, { gap: 10 }]}><AIWave size={6} tint={color.soft} /><T tone={color.soft}>{t('Looking…')}</T></View> : !!answer && (
            <View style={{ gap: 10 }}>
              <MessageText text={answer} size={16} fold={1200} />
              <View style={[styles.row, { gap: 8 }]}>
                <Pressable role="button" onPress={() => { putInBox(answer); close(); }} style={({ pressed }) => [styles.row, { gap: 6, height: 36, paddingHorizontal: 14, borderRadius: 18, backgroundColor: pressed ? '#D1D1D6' : color.white }]}>
                  <Icon name="compose" size={14} color={color.ink} /><T bold size={14} tone={color.ink}>{t('Use in message')}</T>
                </Pressable>
                <Pressable role="button" accessibilityLabel={t('Copy')} onPress={() => void Clipboard.setStringAsync(answer)} style={({ pressed }) => [styles.center, { width: 36, height: 36, borderRadius: 18, backgroundColor: pressed ? '#262628' : '#151517' }]}>
                  <Icon name="copy" size={15} color={color.soft} />
                </Pressable>
              </View>
            </View>
          )}
        </View>
      )}
      <View style={[styles.row, { gap: 8 }]}>
        <TextInput value={question} onChangeText={setQuestion} placeholder={t('Ask about this chat')} placeholderTextColor={color.faint} accessibilityLabel={t('Ask about this chat')} keyboardAppearance="dark"
          returnKeyType="send" onSubmitEditing={() => question.trim() && void ask(question.trim(), question.trim())} maxLength={500}
          style={{ flex: 1, minHeight: 44, borderRadius: 22, borderWidth: 1, borderColor: color.fieldLine, backgroundColor: color.panel, paddingHorizontal: 16, fontSize: 16, color: color.white }} />
        <RoundButton icon="send" label="Ask" finish="silver" disabled={!question.trim() || isWaiting} onPress={() => void ask(question.trim(), question.trim())} />
      </View>
    </Sheet>
  );
}

/** A photo across the whole screen: swipe it up or down, or tap ✕, to close. */
export function PhotoViewer({ uri, close }: { uri: string; close: () => void }) {
  const insets = useSafeAreaInsets();
  const [moved] = useState(() => new Animated.Value(0));
  const [pan] = useState(() => PanResponder.create({
    onMoveShouldSetPanResponder: (_, move) => Math.abs(move.dy) > 8 && Math.abs(move.dy) > Math.abs(move.dx),
    onPanResponderMove: (_, move) => moved.setValue(move.dy),
    onPanResponderRelease: (_, move) => {
      if (Math.abs(move.dy) > 110 || Math.abs(move.vy) > 0.9) Animated.timing(moved, { toValue: Math.sign(move.dy || 1) * 900, duration: 180, useNativeDriver: true }).start(close);
      else Animated.spring(moved, { toValue: 0, useNativeDriver: true }).start();
    },
  }));
  const fade = moved.interpolate({ inputRange: [-400, 0, 400], outputRange: [0.2, 1, 0.2] });
  return (
    <Modal transparent animationType="fade" onRequestClose={close}>
      <Animated.View style={{ flex: 1, backgroundColor: '#000', opacity: fade }}>
        <Animated.View {...pan.panHandlers} style={{ flex: 1, transform: [{ translateY: moved }] }}>
          <Image source={{ uri }} style={{ flex: 1 }} resizeMode="contain" accessibilityLabel={t('Photo')} />
        </Animated.View>
        <View style={{ position: 'absolute', top: insets.top + 8, right: 12 }}><RoundButton icon="close" label="Close" onPress={close} /></View>
        <T size={12} tone={color.faint} style={{ position: 'absolute', bottom: insets.bottom + 14, alignSelf: 'center' }}>{t('Swipe up or down to close')}</T>
      </Animated.View>
    </Modal>
  );
}
