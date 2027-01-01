// What a real chat between people has on top of words: ticks, online and last seen, the long-press menu (react, reply,
// forward, copy, edit with AI, delete), forwarding to another chat, private AI about the chat, and full-screen photos.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Modal, Pressable, ScrollView, TextInput, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import { initialWindowMetrics, useSafeAreaInsets } from 'react-native-safe-area-context';
import { app } from '../appModel.ts';
import type { Group, GroupMessage, MessageStatus } from '../core/groups.ts';
import { localeOf, t } from '../core/language.ts';
import { Calendar } from '../ui/Calendar.tsx';
import { Icon, type IconName } from '../ui/icons.tsx';
import { AIWave } from '../ui/AIWave.tsx';
import { RoundButton, T, styles } from '../ui/kit.tsx';
import { MessageText } from '../ui/RichText.tsx';
import { color } from '../ui/theme.ts';
import { Sheet } from './Sheet.tsx';
import { ZoomPhoto } from '../ui/ZoomPhoto.tsx';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import Reanimated, { useAnimatedStyle, useSharedValue } from 'react-native-reanimated';
import { GroupPicture } from './Groups.tsx';

/** A light blue that reads on the bubble, as read ticks do in other chat apps. */
export const readBlue = '#53BDFF';

/** One tick sent, two delivered, two blue read. */
/** `onGlow` is for ticks inside your own blue-violet bubble, where read shows as a bright cyan. */
export function Ticks({ status, size = 13, onGlow }: { status?: MessageStatus; size?: number; onGlow?: boolean }) {
  if (!status) return null;
  const tint = status === 'read' ? (onGlow ? '#8FF3FF' : readBlue) : onGlow ? '#FFFFFFB3' : color.soft;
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
export const isOnlyEmoji = (text?: string) => !!text && text.length <= 24 && /^(\p{Extended_Pictographic}|\p{Emoji_Component}|‍|️|\s)+$/u.test(text) && [...text.replace(/\s/g, '')].filter((one) => /\p{Extended_Pictographic}/u.test(one)).length <= 3
  // Digits, # and * count as emoji parts, so "18" or a phone number would show huge with no bubble: those need a real emoji
  // (or a keycap such as 1️⃣, or a flag), and no bare digit.
  && /\p{Extended_Pictographic}|\p{Regional_Indicator}|\u20E3/u.test(text) && !/[0-9#*]/.test(text.replace(/[0-9#*]\uFE0F?\u20E3/g, ''));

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

/**
 * Huddle AI inside a chat, for this person alone. Huddle's server reads only the messages they can see (from when they
 * joined, nothing deleted). A summary covers one day: today, or the day they pick or name ("what did we say on Monday?").
 */
export function ChatAI({ chatID, isGroup, close, putInBox, sendPicture }: { chatID: string; isGroup: boolean; close: () => void; putInBox: (text: string) => void;
  /** A table in an answer, drawn on with the pencil, is sent into the chat as a photo. */ sendPicture?: (picture: string) => void }) {
  const [question, setQuestion] = useState('');
  const [asked, setAsked] = useState<string>();
  const [answer, setAnswer] = useState<{ text: string; day?: string; count: number; kind: 'summary' | 'ask' | 'reply' | 'write' }>();
  const [isWaiting, setWaiting] = useState(false);
  const [problem, setProblem] = useState<string>();
  const [isPicking, setPicking] = useState(false);
  const [openedAt] = useState(() => Date.now());
  // Earlier questions and answers in this box, so a follow-up like "add emojis" or "shorter" changes the last answer.
  const [earlier, setEarlier] = useState<{ asked: string; answer: string }[]>([]);
  const ask = async (kind: 'summary' | 'ask' | 'reply' | 'write', shown: string, extra: { question?: string; day?: string } = {}) => {
    if (isWaiting) return;
    if (asked && answer?.text) setEarlier((list) => [...list, { asked, answer: answer.text }].slice(-6));
    setAsked(shown); setAnswer(undefined); setProblem(undefined); setWaiting(true); setQuestion(''); setPicking(false);
    try {
      const history = asked && answer?.text ? [...earlier, { asked, answer: answer.text }].slice(-6) : earlier;
      const found = await app.aiServer!.askChat({ id: chatID, kind, ...extra, history, offset: -new Date().getTimezoneOffset(), language: app.language });
      setAnswer({ ...found, kind });
    } catch (error) {
      const code = (error as { code?: string }).code;
      setProblem(code === 'limit' ? 'Today’s free AI answers are used up. They come back tomorrow.' : 'AI couldn’t answer this time. Try again.');
    } finally { setWaiting(false); }
  };
  const dayName = (day: string) => new Date(`${day}T12:00:00`).toLocaleDateString(localeOf(app.language), { weekday: 'short', month: 'short', day: 'numeric' });
  const todayKey = new Date(openedAt - new Date().getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
  const yesterdayKey = new Date(openedAt - 86_400_000 - new Date().getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
  const chips: [string, IconName, () => void][] = [
    ['Today’s summary', 'doc', () => void ask('summary', 'Today’s summary', { day: todayKey })],
    ['Yesterday', 'undo', () => void ask('summary', 'Yesterday’s summary', { day: yesterdayKey })],
    ['Pick a date', 'ticket', () => setPicking(!isPicking)],
    ['Write a reply', 'compose', () => void ask('reply', 'Write a reply')],
    ['Write a message', 'sparkle', () => setQuestion(t('Write a message: '))],
  ];
  // Like Ask AI: "Christmas wishes for Ravi", "Diwali message for the family", "what did he say yesterday?", or anything
  // else. AI works out whether to write a message to send, answer from the chat, or just answer.
  const send = () => { const words = question.trim(); if (words) void ask(/^(please\s+)?(write|draft|compose|make|create)\b|wish(es)?\b/i.test(words) ? 'write' : 'ask', words, { question: words }); };
  return (
    <Sheet title="Huddle AI" close={close}>
      <T size={13} tone={color.muted}>{t(isGroup ? 'Only you see what you ask. AI reads only the messages you can see in this group.' : 'Only you see what you ask and what AI answers.')}</T>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0 }} contentContainerStyle={{ gap: 8 }}>
        {chips.map(([label, icon, onPress]) => (
          <Pressable key={label} role="button" onPress={onPress} disabled={isWaiting}
            style={({ pressed }) => [styles.row, { gap: 6, height: 38, paddingHorizontal: 14, borderRadius: 19, borderWidth: 1, borderColor: label === 'Pick a date' && isPicking ? color.white : '#FFFFFF17', backgroundColor: pressed ? '#262628' : '#151517' }]}>
            <Icon name={icon} size={14} color={color.soft} />
            <T bold size={14}>{t(label)}</T>
          </Pressable>
        ))}
      </ScrollView>
      {isPicking && <Calendar isPast months={12} today={openedAt} locale={localeOf(app.language)} onChoose={(day) => void ask('summary', t('Summary of {day}', { day: dayName(day) }), { day })} />}
      {!!asked && (
        <View style={{ gap: 10 }}>
          {earlier.map((one, index) => (
            <View key={index} style={{ gap: 8, opacity: 0.6 }}>
              <View style={{ alignSelf: 'flex-end', maxWidth: '85%', paddingHorizontal: 14, paddingVertical: 9, borderRadius: 18, backgroundColor: '#232428' }}><T>{t(one.asked)}</T></View>
              <MessageText text={one.answer} size={15} fold={400} drawn={sendPicture} />
            </View>
          ))}
          <View style={{ alignSelf: 'flex-end', maxWidth: '85%', paddingHorizontal: 14, paddingVertical: 9, borderRadius: 18, backgroundColor: '#232428' }}><T>{t(asked)}</T></View>
          {isWaiting ? <View style={[styles.row, { gap: 10 }]}><AIWave size={6} tint={color.soft} /><T tone={color.soft}>{t('Reading the chat…')}</T></View>
            : problem ? <T tone={color.dangerText}>{t(problem)}</T>
            : !!answer && (!answer.text && answer.count === 0 ? (
              <T tone={color.soft}>{answer.day ? t('No messages on {day} that you can see.', { day: dayName(answer.day) }) : t('No messages yet.')}</T>
            ) : (
              <View style={{ gap: 10 }}>
                {!!answer.day && answer.kind !== 'reply' && <T size={12} tone={color.muted}>{t('{day} · {count} messages', { day: dayName(answer.day), count: answer.count })}</T>}
                <MessageText text={answer.text} size={16} fold={1600} drawn={sendPicture} />
                <View style={[styles.row, { gap: 8 }]}>
                  <Pressable role="button" onPress={() => { putInBox(answer.text); close(); }} style={({ pressed }) => [styles.row, { gap: 6, height: 36, paddingHorizontal: 14, borderRadius: 18, backgroundColor: pressed ? '#D1D1D6' : color.white }]}>
                    <Icon name="compose" size={14} color={color.ink} /><T bold size={14} tone={color.ink}>{t(answer.kind === 'reply' ? 'Use as my reply' : 'Put in message box')}</T>
                  </Pressable>
                  <Pressable role="button" accessibilityLabel={t('Copy')} onPress={() => void Clipboard.setStringAsync(answer.text)} style={({ pressed }) => [styles.center, { width: 36, height: 36, borderRadius: 18, backgroundColor: pressed ? '#262628' : '#151517' }]}>
                    <Icon name="copy" size={15} color={color.soft} />
                  </Pressable>
                </View>
              </View>
            ))}
        </View>
      )}
      <View style={[styles.row, { gap: 8 }]}>
        <TextInput value={question} onChangeText={setQuestion} placeholder={t(answer?.text ? 'Change it: add emojis, shorter, in Telugu…' : 'Ask AI, or ask for a message')} placeholderTextColor={color.faint} accessibilityLabel={t('Ask AI, or ask for a message')} keyboardAppearance="dark"
          returnKeyType="send" onSubmitEditing={send} maxLength={500}
          style={{ flex: 1, minHeight: 44, borderRadius: 22, borderWidth: 1, borderColor: color.fieldLine, backgroundColor: color.panel, paddingHorizontal: 16, fontSize: 16, color: color.white }} />
        <RoundButton icon="send" label="Ask" finish="silver" disabled={!question.trim() || isWaiting} onPress={send} />
      </View>
      {!asked && <T size={12} tone={color.faint}>{t(isGroup ? 'Try: What did Ravi say on Monday? · Did anyone ask me something today? · Where are we meeting?' : 'Try: What did they send on Dec 28? · What was the last thing they said? · Did I promise anything?')}</T>}
    </Sheet>
  );
}

/** A photo across the whole screen: swipe it up or down, or tap ✕, to close. */
export function PhotoViewer({ uri, close, children, headers, sharper }: { uri: string; close: () => void; children?: ReactNode; /** For a picture on Huddle's server that needs your pass. */ headers?: Record<string, string>;
  /** Gets a sharper copy: the small one shows at once, the sharp one takes its place when it comes. */ sharper?: () => Promise<string | undefined> }) {
  const [sharp, setSharp] = useState<string>();
  // Asked once, when the photo opens, not again each time the page behind it changes.
  const ask = useRef(sharper);
  useEffect(() => { let on = true; void ask.current?.().then((found) => { if (on && found) setSharp(found); }); return () => { on = false; }; }, []);
  // A Modal is its own window, where the safe area can read as zero: the phone's own numbers keep ✕ below the clock.
  const seen = useSafeAreaInsets();
  const insets = { top: Math.max(seen.top, initialWindowMetrics?.insets.top ?? 0, 44), bottom: Math.max(seen.bottom, initialWindowMetrics?.insets.bottom ?? 0) };
  const fade = useSharedValue(1);
  const dims = useAnimatedStyle(() => ({ opacity: fade.value }));
  return (
    <Modal transparent animationType="fade" onRequestClose={close} statusBarTranslucent>
      <GestureHandlerRootView style={{ flex: 1, backgroundColor: 'transparent' }}>
        <Reanimated.View style={[{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: '#000' }, dims]} />
        <ZoomPhoto uri={sharp ?? uri} headers={headers} close={close} fade={fade} />
        <View style={{ position: 'absolute', top: insets.top + 8, right: 12 }}><RoundButton icon="close" label="Close" onPress={close} /></View>

        <View style={{ position: 'absolute', bottom: insets.bottom + 14, left: 0, right: 0, alignItems: 'center', gap: 14 }}>
          {children}
          <T size={12} tone={color.faint}>{t('Pinch to zoom · tap or swipe to close')}</T>
        </View>
      </GestureHandlerRootView>
    </Modal>
  );
}
