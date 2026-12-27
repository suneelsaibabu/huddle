// CineChat rooms and private chats: a live chat for each movie language, where people talk about films under their own
// profile names, and one-to-one chats that open once someone accepts a chat request. The Live tab lists them.
import { FollowButton } from './LiveFollow.tsx';
import { PersonFacts, PersonPhoto, usePerson } from './People.tsx';
import { useEffect, useId, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { app, useApp } from '../appModel.ts';
import { t } from '../core/language.ts';
import {
  colorOfName, mentionAt, mentionChoices, mentionParts, mentions, mostTalkText, startsGroup, talkReactions, talkRoomOf, talkText,
  typingLine, visibleTalk, withMention, withTalk, type TalkBatch, type TalkMessage, type TalkPerson,
} from '../core/movieTalk.ts';
import { serverURL } from '../storage.ts';
import { Policy } from './Policy.tsx';
import { GifView, StickerArt, StickerPicker } from './StickerPicker.tsx';
import { Icon, type IconName } from '../ui/icons.tsx';
import { Avatar, GrowingInput, T, styles } from '../ui/kit.tsx';
import { SwipeSheet } from '../ui/SwipeSheet.tsx';
import { SwipeBack } from '../ui/SwipeBack.tsx';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { color } from '../ui/theme.ts';
import { AIWave } from '../ui/AIWave.tsx';

/** Each room's name in its own script, and two colors for its artwork. */
const look: Record<string, { name: string; from: string; to: string }> = {
  Telugu: { name: 'తెలుగు', from: '#FF9F0A', to: '#FF375F' },
  Hindi: { name: 'हिन्दी', from: '#FF6482', to: '#BF5AF2' },
  English: { name: 'English', from: '#0A84FF', to: '#5E5CE6' },
  Tamil: { name: 'தமிழ்', from: '#FF453A', to: '#FF9F0A' },
  Malayalam: { name: 'മലയാളം', from: '#30D158', to: '#0A84FF' },
  Kannada: { name: 'ಕನ್ನಡ', from: '#FFD60A', to: '#FF453A' },
  Korean: { name: '한국어', from: '#64D2FF', to: '#BF5AF2' },
  Spanish: { name: 'Español', from: '#FF375F', to: '#FFD60A' },
  Japanese: { name: '日本語', from: '#FF6482', to: '#FF453A' },
};
export const lookOf = (language: string) => look[language] ?? { name: language, from: '#5E5CE6', to: '#0A84FF' };

/**
 * A color fade filling whatever it sits in. It measures that space first and draws to its exact size: drawn by percentages,
 * the phone sometimes sized it before the space was laid out, leaving it short or missing.
 */
/** A color such as #000000F0 split into its color and how see-through it is: the phone's drawing ignores the last two digits. */
function stopOf(hex: string) {
  if (/^#[0-9a-f]{8}$/i.test(hex)) return { stopColor: hex.slice(0, 7), stopOpacity: parseInt(hex.slice(7), 16) / 255 };
  return { stopColor: hex, stopOpacity: 1 };
}

export function Gradient({ from, to, radius, vertical }: { from: string; to: string; radius: number; vertical?: boolean }) {
  const id = useId().replace(/[^a-zA-Z0-9]/g, '');
  const [size, setSize] = useState<{ width: number; height: number }>();
  return (
    <View aria-hidden pointerEvents="none" style={[StyleSheet.absoluteFill, { borderRadius: radius, overflow: 'hidden', backgroundColor: /^#[0-9a-f]{8}$/i.test(from) ? undefined : from }]}
      onLayout={({ nativeEvent }) => { const { width, height } = nativeEvent.layout; if (width !== size?.width || height !== size?.height) setSize({ width, height }); }}>
      {!!size && (
        <Svg width={size.width} height={size.height}>
          <Defs><LinearGradient id={id} x1="0" y1="0" x2={vertical ? '0' : '1'} y2="1"><Stop offset="0" {...stopOf(from)} /><Stop offset="1" {...stopOf(to)} /></LinearGradient></Defs>
          <Rect x={0} y={0} width={size.width} height={size.height} fill={`url(#${id})`} />
        </Svg>
      )}
    </View>
  );
}

export const talkURL = (path: string) => `${serverURL!.replace(/\/+$/, '')}/talk/${path}`;
/**
 * Sends to CineChat with this phone's pass from Huddle's server; a pass the server forgot is renewed once. The profile name
 * goes along so others in the room can see who's here; never the phone number or photo.
 */
export async function talkFetch(path: string, init: RequestInit = {}) {
  const server = app.aiServer;
  if (!server || !serverURL) throw new Error('CineChat needs Huddle’s server, which isn’t connected right now.');
  const go = async (isNew: boolean) => fetch(talkURL(path), { ...init, headers: {
    'content-type': 'application/json', authorization: `Bearer ${await server.talkPass(isNew)}`,
    ...(app.profile?.name && { 'x-talk-name': encodeURIComponent(app.profile.name) }),
  } });
  const first = await go(false);
  return first.status === 401 ? go(true) : first;
}
export const talkPost = (path: string, body: object) => talkFetch(path, { method: 'POST', body: JSON.stringify(body) });

/** Follows one room or private chat while it's open: what's been said, who's here and typing, and whether it's connected. */
function useChannel(path: string) {
  const [messages, setMessages] = useState<TalkMessage[]>([]);
  const [people, setPeople] = useState<TalkPerson[]>([]);
  const [typing, setTyping] = useState<TalkPerson[]>([]);
  const [online, setOnline] = useState(0);
  const [you, setYou] = useState<string>();
  const [keepHours, setKeepHours] = useState(3);
  const [endsAt, setEndsAt] = useState<number>();
  const [blockedUntil, setBlockedUntil] = useState<number>();
  // Without Huddle's server there's nothing to connect to. A private chat that was blocked or closed has ended.
  const [status, setStatus] = useState<'connecting' | 'live' | 'offline' | 'ended'>(serverURL && app.aiServer ? 'connecting' : 'offline');
  useEffect(() => {
    if (!serverURL || !app.aiServer) return;
    const stop = new AbortController();
    void (async () => {
      let epoch: string | undefined;
      let next = 0;
      let isLive = false;
      while (!stop.signal.aborted) {
        try {
          // Each wait gives up after 40 seconds, or at once when the room closes.
          const controller = new AbortController();
          const timer = setTimeout(() => controller.abort(), 40_000);
          stop.signal.addEventListener('abort', () => controller.abort(), { once: true });
          const response = await talkFetch(`${path}?after=${next}&wait=${isLive ? 1 : 0}`, { signal: controller.signal });
          clearTimeout(timer);
          if (response.status === 404) { setStatus('ended'); return; }
          if (!response.ok) throw new Error('talk');
          const batch = (await response.json()) as TalkBatch;
          if (stop.signal.aborted) return;
          // After the server restarts, the room starts over.
          if (epoch && epoch !== batch.epoch) { setMessages([]); next = 0; epoch = batch.epoch; continue; }
          epoch = batch.epoch;
          next = batch.next;
          setOnline(batch.online);
          setPeople(batch.people ?? []);
          setTyping(batch.typing ?? []);
          setYou(batch.you);
          setKeepHours(batch.keepHours);
          setEndsAt(batch.endsAt);
          setBlockedUntil(batch.blockedUntil);
          // Messages older than the room keeps are gone from the server, so they go here too.
          const oldest = Date.now() - batch.keepHours * 3_600_000;
          setMessages((shown) => withTalk(shown, batch.messages).filter((message) => message.sentAt >= oldest));
          isLive = true;
          setStatus('live');
        } catch {
          if (stop.signal.aborted) return;
          isLive = false;
          setStatus('offline');
          await new Promise((done) => setTimeout(done, 2500));
        }
      }
    })();
    return () => stop.abort();
  }, [path]);
  // "Typing…" fades out on its own if no news comes.
  useEffect(() => {
    if (!typing.length) return;
    const timer = setTimeout(() => setTyping([]), 7000);
    return () => clearTimeout(timer);
  }, [typing]);
  return { messages, people, typing, online, status, you, keepHours, endsAt, blockedUntil, setBlockedUntil };
}

export type PrivateChat = { kind: 'chat'; id: string; withId: string; name: string; language: string };
type ChannelOf = { kind: 'room'; language: string } | PrivateChat;

/** A room across the whole screen, or a private chat. */
export function MovieTalkRoom(props: { language: string; close: () => void } | { chat: PrivateChat; close: () => void }) {
  useApp();
  const channel: ChannelOf = 'chat' in props ? props.chat : { kind: 'room', language: props.language };
  const { close } = props;
  const isRoom = channel.kind === 'room';
  const path = isRoom ? talkRoomOf(channel.language) : `chats/${channel.id}`;
  const me = app.profile;
  const { messages, people, typing, online, status, you, keepHours, endsAt, blockedUntil, setBlockedUntil } = useChannel(path);
  const [isPickingSticker, setPickingSticker] = useState(false);
  const [now] = useState(Date.now);
  const isBlocked = !!blockedUntil && blockedUntil > now;
  // A private chat no one has written in for 28 days says it will soon be deleted.
  const endsSoon = !!endsAt && endsAt - now < 2 * 86_400_000;
  const userId = you ?? 'me';
  const [isReading, setReading] = useState<'privacy' | 'rules'>();
  const [draft, setDraft] = useState('');
  const [beforeFix, setBeforeFix] = useState<string>();
  const [isFixing, setFixing] = useState(false);
  const [pending, setPending] = useState<TalkMessage[]>([]);
  const [problem, setProblem] = useState<string>();
  const [chosen, setChosen] = useState<TalkMessage>();
  const [replyTo, setReplyTo] = useState<TalkMessage>();
  const [profileOf, setProfileOf] = useState<TalkPerson>();
  const [showsPeople, setShowsPeople] = useState(false);
  const [isScrolledUp, setScrolledUp] = useState(false);
  const [seenCount, setSeenCount] = useState(0);
  const list = useRef<FlatList<TalkMessage>>(null);
  const counter = useRef(0);
  const lastTyping = useRef(0);
  const { name: roomName, from, to } = lookOf(channel.language);
  const title = isRoom ? t('{language} CineChat', { language: roomName }) : channel.name;
  // Sent messages show at once, faded, until the room gives them back.
  const arrived = new Set(messages.map((message) => message.id));
  const shown = visibleTalk([...messages, ...pending.filter((message) => !arrived.has(message.id))], app.talkHidden, app.talkReported);
  const newestFirst = [...shown].reverse();
  const here = people.filter((person) => !app.talkHidden.includes(person.userId));
  // Everyone here, and anyone who wrote, can be mentioned.
  const writers = [...here, ...[...messages].reverse().map((message) => ({ userId: message.userId, name: message.name }))];
  const mentioning = isRoom ? mentionAt(draft) : undefined;
  const choices = mentioning === undefined ? [] : mentionChoices(writers.filter((person) => !app.talkHidden.includes(person.userId)), mentioning, userId);
  const typingNow = typingLine(typing.filter((person) => !app.talkHidden.includes(person.userId)));
  const unseen = isScrolledUp ? Math.max(0, shown.length - seenCount) : 0;
  const canFix = !!app.aiServer && draft.trim().length > 3;

  const type = (next: string) => {
    setDraft(next);
    setBeforeFix(undefined);
    // Others see "typing…", sent at most every 3 seconds.
    if (next.trim() && Date.now() - lastTyping.current > 3000) {
      lastTyping.current = Date.now();
      void talkPost(`${path}/typing`, {}).catch(() => {});
    }
  };
  const send = async (extra?: { sticker: string } | { gif: NonNullable<TalkMessage['gif']> }) => {
    const text = extra ? '' : talkText(draft);
    if ((!text && !extra) || !me) return;
    counter.current += 1;
    const answering = replyTo && { id: replyTo.id, name: replyTo.name, text: replyTo.text.slice(0, 90) };
    const message: TalkMessage = { n: Number.MAX_SAFE_INTEGER, id: `${userId}-${Date.now().toString(36)}-${counter.current}`, userId, name: me.name, text: text ?? '', sentAt: Date.now(), ...(answering && { replyTo: answering }), ...extra };
    if (!extra) { setDraft(''); setBeforeFix(undefined); }
    setReplyTo(undefined);
    setProblem(undefined);
    setPending((all) => [...all, message]);
    list.current?.scrollToOffset({ offset: 0, animated: true });
    try {
      // Only the words, the profile name and the message it answers go: the server works out who sent it from the phone's pass.
      const response = await talkPost(path, { id: message.id, name: me.name, text: message.text, ...(answering && { replyTo: answering.id }), ...extra });
      if (response.status === 403) {
        const { until } = (await response.json()) as { until?: number };
        if (until) setBlockedUntil(until);
        throw new Error('Not sent.');
      }
      if (!response.ok) throw new Error(response.status === 429 ? 'Slow down a little.' : response.status === 404 ? 'This chat has ended.' : 'Not sent. Try again.');
    } catch (error) {
      setPending((all) => all.filter((one) => one.id !== message.id));
      if (text) setDraft(text);
      setProblem(error instanceof Error && error.message !== 'Network request failed' ? error.message : 'Not sent. Try again.');
    }
  };
  const fix = async () => {
    const text = draft;
    setFixing(true);
    setProblem(undefined);
    try {
      const fixed = await app.polishText(text.trim());
      // Only if the person hasn't changed the words meanwhile.
      if (fixed && fixed !== text.trim()) {
        setDraft((now) => (now === text ? fixed : now));
        setBeforeFix(text);
      }
    } catch (error) {
      setProblem(error instanceof Error ? error.message : 'AI couldn’t fix it this time.');
    } finally {
      setFixing(false);
    }
  };
  const react = (message: TalkMessage, emoji: string) => {
    setChosen(undefined);
    void talkPost(`${path}/react`, { messageId: message.id, emoji }).catch(() => {});
  };
  const until = blockedUntil ? new Date(blockedUntil).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' }) : '';
  const report = (message: TalkMessage) => {
    app.reportTalk(message.id);
    void talkPost(`${path}/report`, { messageId: message.id }).catch(() => {});
    setChosen(undefined);
  };
  const tagOf = (person: TalkPerson) => `@${person.name.replace(/\s+/g, '_')} `;
  const mention = (person: TalkPerson) => setDraft((now) => (mentionAt(now) !== undefined ? withMention(now, person.name) : `${now}${now && !now.endsWith(' ') ? ' ' : ''}${tagOf(person)}`));
  const openProfile = (person: TalkPerson) => { if (person.userId !== userId) setProfileOf(person); };
  const subtitle = typingNow ? t(typingNow.text, typingNow.names)
    : status === 'ended' ? t('This chat has ended.')
      : status === 'live' ? (channel.kind === 'room' ? t('{count} here now', { count: Math.max(1, online) }) : people.some((person) => person.userId === channel.withId) ? t('Here now') : t('Private chat'))
        : status === 'offline' ? t('Not connected') : t('Connecting…');

  return (
    // See-through, so that swiping the room from left to right shows Live behind it as it slides away.
    <Modal visible transparent animationType="slide" onRequestClose={close} presentationStyle="overFullScreen" statusBarTranslucent>
      <GestureHandlerRootView style={{ flex: 1 }}>
      <SwipeBack close={close}>
      {/* Inside a pop-up screen the phone's own keyboard avoiding is the one that follows the keyboard, so the message box stays in sight. */}
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, backgroundColor: color.black }}>
        <SafeAreaView edges={['top']} style={{ paddingHorizontal: 10, paddingBottom: 6, gap: 10 }}>
          {/* The top bar, the same rounded shape as the chat's. Tapping it shows who's here. */}
          <View style={[styles.row, { gap: 4 }]}>
            <Pressable role="button" accessibilityLabel={t('Back')} onPress={close} hitSlop={8} style={[styles.center, { width: 36, height: 44 }]}>
              <Icon name="back" size={22} color={color.white} />
            </Pressable>
            <Pressable role="button" accessibilityLabel={isRoom ? t('See who’s here') : t('See {name}’s profile', { name: title })}
              onPress={() => (channel.kind === 'room' ? setShowsPeople(true) : setProfileOf({ userId: channel.withId, name: channel.name }))}
              style={({ pressed }) => [styles.row, { flex: 1, minWidth: 0, height: 54, gap: 10, paddingHorizontal: 8, borderRadius: 27, backgroundColor: pressed ? '#2C2C2E' : color.surface, borderWidth: 1, borderColor: color.edge }]}>
              {isRoom ? (
                <View style={[styles.center, { width: 40, height: 40, borderRadius: 13, overflow: 'hidden' }]}>
                  <Gradient from={from} to={to} radius={13} />
                  <Icon name="film" size={19} color={color.white} />
                </View>
              ) : <Avatar name={title} size={40} />}
              <View style={{ flex: 1, minWidth: 0 }}>
                <T bold size={16} numberOfLines={1}>{title}</T>
                <View style={[styles.row, { gap: 5 }]}>
                  <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: status === 'live' ? '#30D158' : status === 'connecting' ? color.faint : '#FF453A' }} />
                  <T size={12} tone={typingNow ? '#30D158' : color.muted} numberOfLines={1}>{subtitle}</T>
                </View>
              </View>
              {isRoom && (
                <View style={[styles.row, { gap: 4, paddingHorizontal: 10, height: 30, borderRadius: 15, backgroundColor: '#2C2C2E' }]}>
                  <Icon name="person" size={14} color={color.soft} />
                  <T bold size={12} tone={color.soft}>{Math.max(1, online)}</T>
                </View>
              )}
            </Pressable>
          </View>
          {/* Who's in the room now: their faces in a row, as in live apps. Tap one for their profile. */}
          {isRoom && here.length > 0 && (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0 }} contentContainerStyle={{ gap: 10, paddingHorizontal: 6 }}>
              {here.slice(0, 24).map((person) => (
                <Pressable key={person.userId} role="button" accessibilityLabel={person.userId === userId ? t('You') : t('See {name}’s profile', { name: person.name })}
                  onPress={() => openProfile(person)} style={{ alignItems: 'center', gap: 3, width: 56 }}>
                  <View>
                    <Avatar name={person.name} size={44} isMe={person.userId === userId} />
                    <View style={{ position: 'absolute', right: 1, bottom: 1, width: 12, height: 12, borderRadius: 6, backgroundColor: '#30D158', borderWidth: 2, borderColor: color.black }} />
                  </View>
                  <T size={11} tone={color.soft} numberOfLines={1}>{person.userId === userId ? t('You') : person.name.split(' ')[0]}</T>
                </Pressable>
              ))}
            </ScrollView>
          )}
        </SafeAreaView>

        <View style={{ flex: 1 }}>
          <FlatList ref={list} inverted data={newestFirst} keyExtractor={(message) => message.id} style={{ flex: 1 }} contentContainerStyle={{ paddingHorizontal: 12, paddingVertical: 10, gap: 3 }}
            keyboardDismissMode="interactive" keyboardShouldPersistTaps="handled" scrollEventThrottle={100}
            onScroll={({ nativeEvent }) => {
              const isUp = nativeEvent.contentOffset.y > 320;
              if (isUp !== isScrolledUp) { setScrolledUp(isUp); setSeenCount(shown.length); }
            }}
            ListHeaderComponent={endsSoon && endsAt ? (
              <View style={{ alignSelf: 'center', maxWidth: '90%', marginVertical: 8, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 12, backgroundColor: '#FF9F0A1F', borderWidth: 1, borderColor: '#FF9F0A55' }}>
                <T size={12} tone="#FFB340" style={{ textAlign: 'center' }}>{t('No one has written here for almost 30 days. This chat will be deleted on {date} unless someone writes.', { date: new Date(endsAt).toLocaleDateString([], { month: 'short', day: 'numeric' }) })}</T>
              </View>
            ) : undefined}
            ListFooterComponent={(
              <View style={{ alignItems: 'center', gap: 6, paddingVertical: 18, paddingHorizontal: 24 }}>
                <T bold size={13} tone={color.soft}>{channel.kind === 'room' ? t('Welcome to {language} CineChat', { language: roomName }) : t('You and {name} are chatting privately', { name: channel.name })}</T>
                <T size={12} tone={color.faint} style={{ textAlign: 'center' }}>
                  {isRoom ? t('Everyone here sees your profile name. Be kind, no spoilers without a warning. Hold a message to reply, react or report.') : t('Only the two of you see this chat. It’s deleted if no one writes for 30 days.')}
                </T>
                {isRoom && <T size={12} tone={color.faint} style={{ textAlign: 'center' }}>{t('Messages are deleted after {hours} hours.', { hours: keepHours })}</T>}
                <View style={[styles.row, { gap: 14 }]}>
                  <Pressable role="link" hitSlop={8} onPress={() => setReading('rules')}><T bold size={12} tone={color.soft}>{t('Community rules')}</T></Pressable>
                  <Pressable role="link" hitSlop={8} onPress={() => setReading('privacy')}><T bold size={12} tone={color.soft}>{t('Privacy policy')}</T></Pressable>
                </View>
              </View>
            )}
            ListEmptyComponent={status === 'connecting' ? <ActivityIndicator color={color.soft} style={{ marginTop: 40 }} /> : (
              <View style={{ alignItems: 'center', gap: 6, marginTop: 40 }}>
                <T size={30}>🎬</T>
                <T bold size={15}>{channel.kind === 'room' ? t('No one has said anything yet') : t('Say hi to {name}', { name: channel.name })}</T>
                {isRoom && <T size={13} tone={color.muted}>{t('Start the talk: what did you watch this week?')}</T>}
              </View>
            )}
            renderItem={({ item, index }) => (
              <Bubble message={item} isMine={item.userId === userId} first={startsGroup(shown, shown.length - 1 - index)} isPending={item.n === Number.MAX_SAFE_INTEGER}
                namesMe={item.userId !== userId && mentions(item.text, me?.name)} hold={() => { if (!item.isHidden) setChosen(item); }}
                openProfile={() => openProfile({ userId: item.userId, name: item.name })} react={(emoji) => react(item, emoji)} />
            )} />
          {/* Scrolled up to read: one tap back to the newest, with how many came in meanwhile. */}
          {isScrolledUp && (
            <Pressable role="button" accessibilityLabel={t('Jump to newest')} onPress={() => list.current?.scrollToOffset({ offset: 0, animated: true })}
              style={[styles.row, { position: 'absolute', right: 14, bottom: 12, gap: 6, height: 40, minWidth: 40, paddingHorizontal: unseen ? 14 : 0, justifyContent: 'center', borderRadius: 20, backgroundColor: '#2C2C2E', borderWidth: 1, borderColor: color.edge }]}>
              {unseen > 0 && <T bold size={13}>{t('{count} new', { count: unseen })}</T>}
              <Icon name="down" size={18} color={color.white} />
            </Pressable>
          )}
        </View>

        {/* Writing: the box with ✦ and send beside it, as in the chats. */}
        <SafeAreaView edges={['bottom']} style={{ paddingHorizontal: 12, paddingTop: 8, paddingBottom: 6, gap: 8, borderTopWidth: StyleSheet.hairlineWidth, borderColor: color.line }}>
          {!!problem && <T size={12} tone={color.dangerText} aria-live="polite">{t(problem)}</T>}
          {/* @ typed: the people who can be named. */}
          {choices.length > 0 && (
            <View style={{ borderRadius: 16, backgroundColor: '#1C1C1E', borderWidth: 1, borderColor: color.edge, overflow: 'hidden' }}>
              {choices.map((person) => (
                <Pressable key={person.userId} role="button" accessibilityLabel={t('Mention {name}', { name: person.name })} onPress={() => setDraft((now) => withMention(now, person.name))}
                  style={({ pressed }) => [styles.row, { gap: 10, minHeight: 46, paddingHorizontal: 12, backgroundColor: pressed ? '#2C2C2E' : undefined }]}>
                  <Avatar name={person.name} size={28} />
                  <T bold size={15} numberOfLines={1} style={{ flex: 1 }}>{person.name}</T>
                  {here.some((one) => one.userId === person.userId) && <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: '#30D158' }} />}
                </Pressable>
              ))}
            </View>
          )}
          {!!replyTo && (
            <View style={[styles.row, { gap: 10, paddingLeft: 12, paddingRight: 4, paddingVertical: 6, borderRadius: 14, backgroundColor: '#1C1C1E', borderLeftWidth: 3, borderLeftColor: colorOfName(replyTo.userId) }]}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <T bold size={12} tone={colorOfName(replyTo.userId)}>{replyTo.userId === userId ? t('Replying to yourself') : t('Replying to {name}', { name: replyTo.name })}</T>
                <T size={13} tone={color.muted} numberOfLines={1}>{replyTo.text || t('Sticker or GIF')}</T>
              </View>
              <Pressable role="button" accessibilityLabel={t('Cancel reply')} hitSlop={8} onPress={() => setReplyTo(undefined)} style={[styles.center, { width: 36, height: 36 }]}>
                <Icon name="close" size={16} color={color.soft} />
              </Pressable>
            </View>
          )}
          {!!beforeFix && (
            <Pressable role="button" onPress={() => { setDraft(beforeFix); setBeforeFix(undefined); }} hitSlop={6} style={[styles.row, { gap: 6, alignSelf: 'flex-start' }]}>
              <Icon name="sparkle" size={12} color={color.soft} /><T size={12} tone={color.soft}>{t('Fixed by AI · tap to undo')}</T>
            </Pressable>
          )}
          {!me ? <T size={13} tone={color.muted} style={{ textAlign: 'center', paddingVertical: 10 }}>{t('Sign in to talk with others.')}</T>
            : isBlocked ? (
              <View style={{ gap: 4, padding: 12, borderRadius: 16, backgroundColor: '#FF453A1F', borderWidth: 1, borderColor: '#FF453A55' }}>
                <T bold size={14} tone="#FF6961">{t('You can’t write in CineChat until {time}', { time: until })}</T>
                <T size={12} tone={color.soft}>{t('A message of yours was reported and broke the community rules. You can still read. A first time is 24 hours; again within 90 days, a week.')}</T>
                <Pressable role="link" hitSlop={8} onPress={() => setReading('rules')}><T bold size={12} tone={color.accent}>{t('Community rules')}</T></Pressable>
              </View>
            )
            : status === 'ended' ? <T size={13} tone={color.muted} style={{ textAlign: 'center', paddingVertical: 10 }}>{t('This chat has ended.')}</T> : (
              <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8 }}>
                <View style={{ flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'flex-end', borderRadius: 22, backgroundColor: color.surface, borderWidth: 1, borderColor: color.edge }}>
                  {/* Stickers and GIFs, at the box's left edge as in WhatsApp. */}
                  <Pressable role="button" accessibilityLabel={t('Stickers and GIFs')} hitSlop={4} onPress={() => setPickingSticker(true)}
                    style={({ pressed }) => [styles.center, { width: 38, height: 44, marginLeft: 4, opacity: pressed ? 0.6 : 1 }]}>
                    <Icon name="smile" size={21} color={color.soft} />
                  </Pressable>
                  <View style={{ flex: 1, minWidth: 0 }}>
                  <GrowingInput shortest={44} tallest={132} value={draft} onChangeText={type} maxLength={mostTalkText} keyboardAppearance="dark"
                    placeholder={isRoom ? t('Say something about a movie…') : t('Message')} placeholderTextColor={color.faint}
                    accessibilityLabel={isRoom ? t('Message to {language} CineChat', { language: roomName }) : t('Message')}
                    style={{ borderRadius: 22, paddingHorizontal: 4, paddingRight: 16, paddingVertical: 12, fontSize: 16, color: color.white }} />
                  </View>
                </View>
                {/* ✦ fixes the spelling and grammar in place; nothing is sent. */}
                {(canFix || isFixing) && (
                  <Pressable role="button" accessibilityLabel={t(isFixing ? 'AI is fixing your message' : 'Fix my message with AI')} hitSlop={6} disabled={isFixing} onPress={() => void fix()}
                    style={({ pressed }) => [styles.center, { width: 44, height: 44, borderRadius: 14, borderWidth: 1, borderColor: color.edge, backgroundColor: pressed || isFixing ? '#FFFFFF' : color.surface }]}>
                    {({ pressed }) => isFixing ? <AIWave size={4} tint="#000000" /> : <Icon name="sparkle" size={17} color={pressed ? '#000000' : color.white} />}
                  </Pressable>
                )}
                <Pressable role="button" accessibilityLabel={t('Send')} disabled={!talkText(draft) || status === 'offline'} onPress={() => void send()}
                  style={({ pressed }) => [styles.center, { width: 44, height: 44, borderRadius: 22, backgroundColor: talkText(draft) ? (pressed ? '#C7C7CC' : '#F5F5F7') : '#2C2C2E' }]}>
                  <Icon name="send" size={18} color={talkText(draft) ? '#000000' : color.faint} />
                </Pressable>
              </View>
            )}
        </SafeAreaView>

        {/* The first time in any room: the rules, and what others see, before writing. */}
        {isRoom && !app.talkAgreed && !!me && <JoinRules language={roomName} keepHours={keepHours} agree={() => app.agreeToTalk()} leave={close} read={setReading} />}
        {!!isReading && <Policy page={isReading} close={() => setReading(undefined)} />}
        {isPickingSticker && <StickerPicker close={() => setPickingSticker(false)} sendSticker={(sticker) => void send({ sticker })} sendGif={(gif) => void send({ gif })} />}
        {showsPeople && (
          <PeopleSheet title={title} people={here} you={userId} close={() => setShowsPeople(false)}
            open={(person) => { setShowsPeople(false); openProfile(person); }} />
        )}
        {!!profileOf && (
          <ProfileCard person={profileOf} isHere={people.some((person) => person.userId === profileOf.userId)} language={channel.language}
            isPrivate={!isRoom} close={() => setProfileOf(undefined)} mention={isRoom ? () => { mention(profileOf); setProfileOf(undefined); } : undefined}
            ended={isRoom ? undefined : close} />
        )}
        {/* Holding a message: react, reply, mention, or report it and hide the person. */}
        {!!chosen && (
          <Modal transparent visible animationType="fade" onRequestClose={() => setChosen(undefined)}>
            <Pressable aria-hidden onPress={() => setChosen(undefined)} style={{ flex: 1, justifyContent: 'flex-end', padding: 12, backgroundColor: '#000000AA' }}>
              <View style={{ gap: 2, padding: 8, borderRadius: 22, backgroundColor: '#1C1C1E', borderWidth: 1, borderColor: color.edge }}>
                <T size={13} tone={color.muted} numberOfLines={2} style={{ padding: 10 }}>{chosen.name}: {chosen.text}</T>
                <View style={[styles.row, { justifyContent: 'space-around', paddingVertical: 6 }]}>
                  {talkReactions.map((emoji) => (
                    <Pressable key={emoji} role="button" accessibilityLabel={t('React with {emoji}', { emoji })} onPress={() => react(chosen, emoji)}
                      style={({ pressed }) => [styles.center, { width: 46, height: 46, borderRadius: 23, backgroundColor: chosen.mine?.includes(emoji) ? '#3A3A3C' : pressed ? '#2C2C2E' : undefined }]}>
                      <T size={26}>{emoji}</T>
                    </Pressable>
                  ))}
                </View>
                <SheetRow icon="reply" label="Reply" onPress={() => { setReplyTo(chosen); setChosen(undefined); }} />
                {chosen.userId !== userId && isRoom && <SheetRow icon="smile" label={t('Mention {name}', { name: chosen.name })} onPress={() => { mention(chosen); setChosen(undefined); }} />}
                {chosen.userId !== userId && <SheetRow icon="person" label={t('See {name}’s profile', { name: chosen.name })} onPress={() => { openProfile(chosen); setChosen(undefined); }} />}
                {chosen.userId !== userId && <SheetRow icon="flag" label="Report this message" danger onPress={() => report(chosen)} />}
                {chosen.userId !== userId && isRoom && <SheetRow icon="eyeOff" label={t('Hide {name}', { name: chosen.name })} onPress={() => { app.hideTalker(chosen.userId); setChosen(undefined); }} />}
                <SheetRow icon="close" label="Cancel" onPress={() => setChosen(undefined)} />
              </View>
            </Pressable>
          </Modal>
        )}
      </KeyboardAvoidingView>
      </SwipeBack>
      </GestureHandlerRootView>
    </Modal>
  );
}

/** One message: the name over the first of a group, the message it answers, @names in color, and its reactions. */
function Bubble({ message, isMine, first, isPending, namesMe, hold, openProfile, react }: {
  message: TalkMessage; isMine: boolean; first: boolean; isPending: boolean; namesMe: boolean; hold: () => void; openProfile: () => void; react: (emoji: string) => void;
}) {
  const reactions = Object.entries(message.reactions ?? {});
  return (
    <View style={{ flexDirection: 'row', justifyContent: isMine ? 'flex-end' : 'flex-start', gap: 8, marginTop: first ? 10 : 0, opacity: isPending ? 0.6 : 1 }}>
      {!isMine && (
        <View style={{ width: 30 }}>
          {first && <Pressable role="button" accessibilityLabel={t('See {name}’s profile', { name: message.name })} onPress={openProfile}><Avatar name={message.name} size={30} /></Pressable>}
        </View>
      )}
      <View style={{ maxWidth: '78%', alignItems: isMine ? 'flex-end' : 'flex-start' }}>
        <Pressable onLongPress={hold} delayLongPress={300} accessibilityHint={t('Hold to reply, react or report')}
          style={{ paddingHorizontal: 12, paddingVertical: 8, gap: 3, borderRadius: 18,
            borderTopLeftRadius: !isMine && first ? 6 : 18, borderTopRightRadius: isMine && first ? 6 : 18,
            backgroundColor: isMine ? '#2C2C2E' : color.mine, borderWidth: 1, borderColor: namesMe ? color.accent : isMine ? '#3A3A3C' : color.theirsLine + '66' }}>
          {!isMine && first && <T bold size={12} tone={colorOfName(message.userId)} numberOfLines={1}>{message.name}</T>}
          {!!message.replyTo && (
            <View style={{ paddingHorizontal: 8, paddingVertical: 5, borderRadius: 10, backgroundColor: '#FFFFFF10', borderLeftWidth: 3, borderLeftColor: color.accent }}>
              <T bold size={11} tone={color.soft} numberOfLines={1}>{message.replyTo.name}</T>
              <T size={12} tone={color.muted} numberOfLines={2}>{message.replyTo.text || t('Sticker or GIF')}</T>
            </View>
          )}
          {!message.isHidden && !!message.sticker && <StickerArt id={message.sticker} size={112} />}
          {!message.isHidden && !!message.gif && <GifView gif={message.gif} most={210} />}
          {message.isHidden
            ? <T size={14} tone={color.faint} style={{ fontStyle: 'italic' }}>{t('Hidden after reports')}</T>
            : !!message.text && <T size={15} selectable style={{ lineHeight: 20 }}>{mentionParts(message.text).map((part, i) => part.isMention
              ? <T key={i} bold size={15} tone={color.accent}>{part.text}</T>
              : part.text)}</T>}
          <T size={10} tone={color.faint} style={{ alignSelf: 'flex-end' }}>{isPending ? t('Sending…') : new Date(message.sentAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</T>
        </Pressable>
        {reactions.length > 0 && (
          <View style={[styles.row, { gap: 4, marginTop: -6, paddingHorizontal: 6, flexWrap: 'wrap' }]}>
            {reactions.map(([emoji, count]) => {
              const isMineToo = !!message.mine?.includes(emoji);
              return (
                <Pressable key={emoji} role="button" accessibilityLabel={t('{emoji} {count}, tap to change yours', { emoji, count })} onPress={() => react(emoji)}
                  style={[styles.row, { gap: 3, height: 24, paddingHorizontal: 7, borderRadius: 12, backgroundColor: isMineToo ? '#0A84FF33' : '#1C1C1E', borderWidth: 1, borderColor: isMineToo ? color.accent : color.edge }]}>
                  <T size={12}>{emoji}</T>
                  {count > 1 && <T bold size={11} tone={color.soft}>{count}</T>}
                </Pressable>
              );
            })}
          </View>
        )}
      </View>
    </View>
  );
}

/** Everyone in the room right now. */
function PeopleSheet({ title, people, you, close, open }: { title: string; people: TalkPerson[]; you: string; close: () => void; open: (person: TalkPerson) => void }) {
  return (
    <SwipeSheet close={close} style={{ maxHeight: '70%', paddingBottom: 30 }} header={
      <View style={{ paddingHorizontal: 18, paddingVertical: 12 }}>
        <T bold size={18}>{t('Here now · {count}', { count: people.length })}</T>
        <T size={12} tone={color.muted}>{title}</T>
      </View>
    }>
        <ScrollView contentContainerStyle={{ paddingHorizontal: 8 }}>
          {people.map((person) => (
            <Pressable key={person.userId} role="button" onPress={() => open(person)} disabled={person.userId === you}
              style={({ pressed }) => [styles.row, { gap: 12, minHeight: 58, paddingHorizontal: 10, borderRadius: 14, backgroundColor: pressed ? '#2C2C2E' : undefined }]}>
              <View>
                <Avatar name={person.name} size={40} isMe={person.userId === you} />
                <View style={{ position: 'absolute', right: 0, bottom: 0, width: 12, height: 12, borderRadius: 6, backgroundColor: '#30D158', borderWidth: 2, borderColor: '#1C1C1E' }} />
              </View>
              <T bold size={16} numberOfLines={1} style={{ flex: 1 }}>{person.userId === you ? t('{name} (you)', { name: person.name }) : person.name}</T>
              {person.userId !== you && <Icon name="next" size={16} color={color.faint} />}
            </Pressable>
          ))}
        </ScrollView>
    </SwipeSheet>
  );
}

/**
 * A small profile: only the name and face others already see. From here: mention them, ask to chat privately, hide or block.
 * A private chat opens only once they accept.
 */
function ProfileCard({ person, isHere, language, isPrivate, close, mention, ended }: {
  person: TalkPerson; isHere: boolean; language: string; isPrivate: boolean; close: () => void; mention?: () => void; ended?: () => void;
}) {
  useApp();
  const inbox = app.liveInbox;
  const chat = inbox?.chats.find((one) => one.withId === person.userId);
  const asked = inbox?.outgoing.find((one) => one.toId === person.userId);
  const [state, setState] = useState<string>('idle');
  const [openChat, setOpenChat] = useState<PrivateChat>();
  const { person: seen } = usePerson(person.userId);
  const first = person.name.split(' ')[0] ?? person.name;
  const ask = async () => {
    setState('sending');
    try {
      const response = await talkPost('requests', { to: person.userId, toName: person.name, room: talkRoomOf(language) });
      const answer = (await response.json()) as { chat?: string; error?: string };
      if (!response.ok) throw new Error(answer.error ?? 'Couldn’t send. Try again.');
      if (answer.chat) { setOpenChat({ kind: 'chat', id: answer.chat, withId: person.userId, name: person.name, language }); setState('idle'); return; }
      setState('sent');
    } catch (error) {
      setState(error instanceof Error && error.message !== 'Network request failed' ? error.message : 'Couldn’t send. Try again.');
    }
  };
  const block = () => {
    app.hideTalker(person.userId);
    void talkPost('block', { who: person.userId }).catch(() => {});
    if (ended) { close(); ended(); } else setState('blocked');
  };
  const isWaiting = state === 'sent' || asked?.status === 'waiting';
  const problem = !['idle', 'sending', 'sent', 'blocked'].includes(state) ? state : undefined;
  return (
    <Modal transparent visible animationType="fade" onRequestClose={close}>
      <Pressable aria-hidden onPress={close} style={{ flex: 1, justifyContent: 'flex-end', padding: 12, backgroundColor: '#000000B3' }}>
        <Pressable style={{ alignItems: 'center', gap: 12, padding: 20, borderRadius: 26, backgroundColor: '#1C1C1E', borderWidth: 1, borderColor: color.edge }}>
          <View>
            <PersonPhoto photo={seen?.photo} name={person.name} size={84} />
            {isHere && <View style={{ position: 'absolute', right: 4, bottom: 4, width: 18, height: 18, borderRadius: 9, backgroundColor: '#30D158', borderWidth: 3, borderColor: '#1C1C1E' }} />}
          </View>
          <View style={{ alignItems: 'center', gap: 2 }}>
            <T bold size={22} numberOfLines={1}>{person.name}</T>
            <T size={13} tone={isHere ? '#30D158' : color.muted}>{isHere ? t('In {language} CineChat now', { language: lookOf(language).name }) : t('Was here recently')}</T>
            {!!seen && <T size={12} tone={color.muted}>{`${seen.followers.toLocaleString()} ${t(seen.followers === 1 ? 'follower' : 'followers')}${seen.followsMe ? ` · ${t('Follows you')}` : ''}`}</T>}
          </View>
          {!!seen && !seen.isPrivate && (!!seen.bio || seen.interests.length > 0) && <View style={{ alignSelf: 'stretch' }}><PersonFacts person={seen} /></View>}
          {!!seen && state !== 'blocked' && (
            <View style={[styles.row, { gap: 8 }]}>
              {seen.canFollow && <FollowButton id={person.userId} name={person.name} />}
              <Pressable role="button" hitSlop={8} onPress={() => { close(); app.set({ tab: 'live', livePage: 'star', liveStar: { id: person.userId, name: person.name } }); }}>
                <T bold size={13} tone={color.soft}>{t('See full profile')}</T>
              </Pressable>
            </View>
          )}
          {state === 'blocked' ? <T size={14} tone={color.soft} style={{ textAlign: 'center' }}>{t('Blocked. You won’t see them or get chat requests from them.')}</T> : (
            <View style={{ alignSelf: 'stretch', gap: 8 }}>
              {!isPrivate && (chat
                ? <BigButton icon="chats" label="Open private chat" onPress={() => setOpenChat({ kind: 'chat', id: chat.id, withId: person.userId, name: person.name, language })} />
                : isWaiting
                  ? <Note text={t('Request sent · waiting for {name}', { name: first })} />
                  : asked?.status === 'declined'
                    ? <Note text={t('{name} didn’t accept', { name: first })} />
                    : <BigButton icon="chats" label={state === 'sending' ? 'Sending…' : 'Ask to chat privately'} onPress={() => void ask()} disabled={state === 'sending'} />)}
              {!!mention && <BigButton icon="smile" label={t('Mention {name}', { name: first })} quiet onPress={mention} />}
              <View style={[styles.row, { gap: 8 }]}>
                {!isPrivate && <View style={{ flex: 1 }}><BigButton icon="eyeOff" label="Hide" quiet onPress={() => { app.hideTalker(person.userId); close(); }} /></View>}
                <View style={{ flex: 1 }}><BigButton icon="close" label="Block" quiet danger onPress={block} /></View>
              </View>
              {!!problem && <T size={12} tone={color.dangerText} style={{ textAlign: 'center' }}>{t(problem)}</T>}
            </View>
          )}
          <T size={11} tone={color.faint} style={{ textAlign: 'center' }}>{t('Huddle never shares phone numbers. A private chat starts only if they accept.')}</T>
        </Pressable>
      </Pressable>
      {!!openChat && <MovieTalkRoom chat={openChat} close={() => { setOpenChat(undefined); close(); }} />}
    </Modal>
  );
}

const Note = ({ text }: { text: string }) => (
  <View style={[styles.center, { height: 48, borderRadius: 24, backgroundColor: '#2C2C2E', paddingHorizontal: 12 }]}><T bold size={14} tone={color.soft} numberOfLines={1}>{text}</T></View>
);

export function BigButton({ icon, label, onPress, quiet, danger, disabled }: { icon: IconName; label: string; onPress: () => void; quiet?: boolean; danger?: boolean; disabled?: boolean }) {
  const ink = quiet ? (danger ? color.dangerText : color.white) : '#000000';
  return (
    <Pressable role="button" onPress={onPress} disabled={disabled}
      style={({ pressed }) => [styles.row, { justifyContent: 'center', gap: 8, height: 48, borderRadius: 24, opacity: disabled ? 0.6 : 1,
        backgroundColor: quiet ? (pressed ? '#3A3A3C' : '#2C2C2E') : pressed ? '#C7C7CC' : '#F5F5F7' }]}>
      <Icon name={icon} size={17} color={ink} />
      <T bold size={15} tone={ink}>{t(label)}</T>
    </Pressable>
  );
}

function SheetRow({ icon, label, onPress, danger }: { icon: IconName; label: string; onPress: () => void; danger?: boolean }) {
  return (
    <Pressable role="button" onPress={onPress} style={({ pressed }) => [styles.row, { gap: 12, minHeight: 50, paddingHorizontal: 12, borderRadius: 14, backgroundColor: pressed ? '#2C2C2E' : undefined }]}>
      <Icon name={icon} size={19} color={danger ? color.dangerText : color.white} />
      <T bold size={15} tone={danger ? color.dangerText : color.white}>{t(label)}</T>
    </Pressable>
  );
}

/** Before someone first writes in CineChat: what's shown to others, how long it lasts, and the rules. */
function JoinRules({ language, keepHours, agree, leave, read }: { language: string; keepHours: number; agree: () => void; leave: () => void; read: (page: 'privacy' | 'rules') => void }) {
  const points: [IconName, string][] = [
    ['person', 'Everyone in the room sees your profile name and what you write. Never your phone number.'],
    ['archive', 'Messages are deleted after {hours} hours. Reported ones are kept out of sight for up to 7 days so they can be checked.'],
    ['chats', 'Anyone can ask you to chat privately. It only opens if you accept, and you can decline or block.'],
    ['heart', 'Be kind. No hate, threats, spam or sharing anyone’s personal details. Warn before spoilers.'],
    ['flag', 'Hold any message to report it or hide that person.'],
  ];
  return (
    <Modal transparent visible animationType="fade" onRequestClose={leave}>
      <View style={{ flex: 1, justifyContent: 'flex-end', padding: 12, backgroundColor: '#000000B3' }}>
        <View style={{ gap: 14, padding: 20, borderRadius: 26, backgroundColor: '#1C1C1E', borderWidth: 1, borderColor: color.edge }}>
          <T bold size={20}>{t('Before you join {language} CineChat', { language })}</T>
          {points.map(([icon, text]) => (
            <View key={text} style={[styles.row, { gap: 12, alignItems: 'flex-start' }]}>
              <View style={[styles.center, { width: 32, height: 32, borderRadius: 10, backgroundColor: '#2C2C2E' }]}><Icon name={icon} size={16} color={color.white} /></View>
              <T size={14} tone={color.soft} style={{ flex: 1, lineHeight: 20 }}>{t(text, { hours: keepHours })}</T>
            </View>
          ))}
          <View style={[styles.row, { gap: 16 }]}>
            <Pressable role="link" hitSlop={8} onPress={() => read('rules')}><T bold size={13} tone={color.accent}>{t('Community rules')}</T></Pressable>
            <Pressable role="link" hitSlop={8} onPress={() => read('privacy')}><T bold size={13} tone={color.accent}>{t('Privacy policy')}</T></Pressable>
          </View>
          <Pressable role="button" onPress={agree} style={({ pressed }) => [styles.center, { height: 50, borderRadius: 25, backgroundColor: pressed ? '#C7C7CC' : '#F5F5F7' }]}>
            <T bold size={16} tone="#000000">{t('I agree, join')}</T>
          </Pressable>
          <Pressable role="button" onPress={leave} style={[styles.center, { height: 40 }]}><T bold size={14} tone={color.muted}>{t('Not now')}</T></Pressable>
        </View>
      </View>
    </Modal>
  );
}
