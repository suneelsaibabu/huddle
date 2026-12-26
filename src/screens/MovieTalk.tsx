// Movie talk: a live chat room for each movie language, where people talk about films under their own profile names.
// The card in Reviews opens the rooms; a room fills the screen like a chat, and updates as people write.
import { useEffect, useId, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Modal, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { app, useApp } from '../appModel.ts';
import { t } from '../core/language.ts';
import { colorOfName, mostTalkText, startsGroup, talkLanguages, talkRoomOf, talkText, visibleTalk, withTalk, type TalkBatch, type TalkMessage } from '../core/movieTalk.ts';
import { serverURL } from '../storage.ts';
import { Policy } from './Policy.tsx';
import { Icon, type IconName } from '../ui/icons.tsx';
import { Avatar, KeyboardScreen, T, styles } from '../ui/kit.tsx';
import { color } from '../ui/theme.ts';

/** Each room's name in its own script, and two colors for its tile. */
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
const lookOf = (language: string) => look[language] ?? { name: language, from: '#5E5CE6', to: '#0A84FF' };

function Gradient({ from, to, radius }: { from: string; to: string; radius: number }) {
  const id = useId().replace(/[^a-zA-Z0-9]/g, '');
  return (
    <Svg aria-hidden width="100%" height="100%" style={StyleSheet.absoluteFill}>
      <Defs><LinearGradient id={id} x1="0" y1="0" x2="1" y2="1"><Stop offset="0" stopColor={from} /><Stop offset="1" stopColor={to} /></LinearGradient></Defs>
      <Rect width="100%" height="100%" rx={radius} fill={`url(#${id})`} />
    </Svg>
  );
}

const talkURL = (room: string, report = false) => `${serverURL!.replace(/\/+$/, '')}/talk/${room}${report ? '/report' : ''}`;
/** Sends to a room with this phone's pass from Huddle's server; a pass the server forgot is renewed once. */
async function talkFetch(path: string, init: RequestInit = {}) {
  const server = app.aiServer;
  if (!server || !serverURL) throw new Error('Movie talk needs Huddle’s server, which isn’t connected right now.');
  const go = async (isNew: boolean) => fetch(path, { ...init, headers: { 'content-type': 'application/json', authorization: `Bearer ${await server.talkPass(isNew)}` } });
  const first = await go(false);
  return first.status === 401 ? go(true) : first;
}

/** Follows one room while it's open: what's been said, how many are here, and whether it's connected. */
function useTalkRoom(room: string) {
  const [messages, setMessages] = useState<TalkMessage[]>([]);
  const [online, setOnline] = useState(0);
  // Which writer is this phone, as the server knows it, and how long messages last.
  const [you, setYou] = useState<string>();
  const [keepHours, setKeepHours] = useState(3);
  // Without Huddle's server there's nothing to connect to.
  const [status, setStatus] = useState<'connecting' | 'live' | 'offline'>(serverURL && app.aiServer ? 'connecting' : 'offline');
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
          const response = await talkFetch(`${talkURL(room)}?after=${next}&wait=${isLive ? 1 : 0}`, { signal: controller.signal });
          clearTimeout(timer);
          if (!response.ok) throw new Error('talk');
          const batch = (await response.json()) as TalkBatch;
          if (stop.signal.aborted) return;
          // After the server restarts, the room starts over.
          if (epoch && epoch !== batch.epoch) { setMessages([]); next = 0; epoch = batch.epoch; continue; }
          epoch = batch.epoch;
          next = batch.next;
          setOnline(batch.online);
          setYou(batch.you);
          setKeepHours(batch.keepHours);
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
  }, [room]);
  return { messages, online, status, you, keepHours };
}

/** In Reviews, at the top of Movies: a tile for each language's room. The language picked in Reviews comes first. */
export function MovieTalkCard({ language }: { language?: string }) {
  const [open, setOpen] = useState<string>();
  const languages = language && (talkLanguages as readonly string[]).includes(language) ? [language, ...talkLanguages.filter((one) => one !== language)] : [...talkLanguages];
  return (
    <View style={{ gap: 10 }}>
      <View style={[styles.row, { gap: 8 }]}>
        <View style={[styles.center, { width: 28, height: 28, borderRadius: 9, backgroundColor: '#2C2C2E' }]}><Icon name="chats" size={15} color={color.white} /></View>
        <View style={{ flex: 1 }}>
          <T bold size={17}>{t('Movie talk')}</T>
          <T size={12} tone={color.muted}>{t('Live rooms where fans talk about the latest films')}</T>
        </View>
        <View style={[styles.row, { gap: 5, paddingHorizontal: 8, height: 22, borderRadius: 11, backgroundColor: '#FF453A26' }]}>
          <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: '#FF453A' }} />
          <T bold size={11} tone="#FF6961">{t('LIVE')}</T>
        </View>
      </View>
      <FlatList horizontal data={languages} keyExtractor={(one) => one} showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10 }}
        renderItem={({ item, index }) => {
          const { name, from, to } = lookOf(item);
          const isBig = index === 0;
          return (
            <Pressable role="button" accessibilityLabel={t('Join {language} movie talk', { language: t(item) })} onPress={() => setOpen(item)}
              style={({ pressed }) => ({ width: isBig ? 168 : 128, height: 112, borderRadius: 20, padding: 12, justifyContent: 'space-between', overflow: 'hidden', transform: [{ scale: pressed ? 0.97 : 1 }] })}>
              <Gradient from={from} to={to} radius={20} />
              <View aria-hidden style={[StyleSheet.absoluteFill, { backgroundColor: '#00000026' }]} />
              <View style={[styles.row, { justifyContent: 'space-between' }]}>
                <Icon name="film" size={18} color={color.white} />
                <View style={[styles.row, { gap: 4, paddingHorizontal: 8, height: 22, borderRadius: 11, backgroundColor: '#00000040' }]}>
                  <T bold size={11} tone={color.white}>{t('Join')}</T>
                  <Icon name="next" size={11} color={color.white} />
                </View>
              </View>
              <View>
                <T bold size={isBig ? 20 : 17} tone={color.white} numberOfLines={1}>{name}</T>
                <T size={12} tone="#FFFFFFD9" numberOfLines={1}>{t('{language} movies', { language: t(item) })}</T>
              </View>
            </Pressable>
          );
        }} />
      {!!open && <MovieTalkRoom language={open} close={() => setOpen(undefined)} />}
    </View>
  );
}

/** One language's room, across the whole screen. */
export function MovieTalkRoom({ language, close }: { language: string; close: () => void }) {
  useApp();
  const me = app.profile;
  const { messages, online, status, you, keepHours } = useTalkRoom(talkRoomOf(language));
  const userId = you ?? 'me';
  const [isReading, setReading] = useState<'privacy' | 'rules'>();
  const [draft, setDraft] = useState('');
  const [pending, setPending] = useState<TalkMessage[]>([]);
  const [problem, setProblem] = useState<string>();
  const [chosen, setChosen] = useState<TalkMessage>();
  const counter = useRef(0);
  const { name, from, to } = lookOf(language);
  // Sent messages show at once, faded, until the room gives them back.
  const arrived = new Set(messages.map((message) => message.id));
  const shown = visibleTalk([...messages, ...pending.filter((message) => !arrived.has(message.id))], app.talkHidden, app.talkReported);
  const newestFirst = [...shown].reverse();

  const send = async () => {
    const text = talkText(draft);
    if (!text || !me) return;
    counter.current += 1;
    const message: TalkMessage = { n: Number.MAX_SAFE_INTEGER, id: `${userId}-${Date.now().toString(36)}-${counter.current}`, userId, name: me.name, text, sentAt: Date.now() };
    setDraft('');
    setProblem(undefined);
    setPending((all) => [...all, message]);
    try {
      // Only the words and the profile name go: the server works out who sent it from the phone's pass.
      const response = await talkFetch(talkURL(talkRoomOf(language)), { method: 'POST', body: JSON.stringify({ id: message.id, name: me.name, text }) });
      if (!response.ok) throw new Error(response.status === 429 ? 'Slow down a little.' : 'Not sent. Try again.');
    } catch (error) {
      setPending((all) => all.filter((one) => one.id !== message.id));
      setDraft(text);
      setProblem(error instanceof Error && error.message !== 'Network request failed' ? error.message : 'Not sent. Try again.');
    }
  };
  const report = (message: TalkMessage) => {
    app.reportTalk(message.id);
    void talkFetch(talkURL(talkRoomOf(language), true), { method: 'POST', body: JSON.stringify({ messageId: message.id }) }).catch(() => {});
    setChosen(undefined);
  };

  return (
    <Modal visible animationType="slide" onRequestClose={close} presentationStyle="fullScreen">
      <KeyboardScreen style={{ backgroundColor: color.black }}>
        <SafeAreaView edges={['top']} style={{ paddingHorizontal: 10, paddingBottom: 8 }}>
          {/* The top bar, the same rounded shape as the chat's. */}
          <View style={[styles.row, { gap: 4 }]}>
            <Pressable role="button" accessibilityLabel={t('Back')} onPress={close} hitSlop={8} style={[styles.center, { width: 36, height: 44 }]}>
              <Icon name="back" size={22} color={color.white} />
            </Pressable>
            <View style={[styles.row, { flex: 1, minWidth: 0, height: 54, gap: 10, paddingHorizontal: 8, borderRadius: 27, backgroundColor: color.surface, borderWidth: 1, borderColor: color.edge }]}>
              <View style={[styles.center, { width: 40, height: 40, borderRadius: 13, overflow: 'hidden' }]}>
                <Gradient from={from} to={to} radius={13} />
                <Icon name="film" size={19} color={color.white} />
              </View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <T bold size={16} numberOfLines={1}>{t('{language} movie talk', { language: name })}</T>
                <View style={[styles.row, { gap: 5 }]}>
                  <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: status === 'live' ? '#30D158' : status === 'offline' ? '#FF453A' : color.faint }} />
                  <T size={12} tone={color.muted} numberOfLines={1}>
                    {status === 'live' ? t('{count} here now', { count: Math.max(1, online) }) : status === 'offline' ? t('Not connected') : t('Connecting…')}
                  </T>
                </View>
              </View>
            </View>
          </View>
        </SafeAreaView>

        <FlatList inverted data={newestFirst} keyExtractor={(message) => message.id} style={{ flex: 1 }} contentContainerStyle={{ paddingHorizontal: 12, paddingVertical: 10, gap: 3 }}
          keyboardDismissMode="interactive" keyboardShouldPersistTaps="handled"
          ListFooterComponent={(
            <View style={{ alignItems: 'center', gap: 6, paddingVertical: 18, paddingHorizontal: 24 }}>
              <T bold size={13} tone={color.soft}>{t('Welcome to {language} movie talk', { language: name })}</T>
              <T size={12} tone={color.faint} style={{ textAlign: 'center' }}>{t('Everyone here sees your profile name. Be kind, no spoilers without a warning. Hold a message to report it or hide someone.')}</T>
              <T size={12} tone={color.faint} style={{ textAlign: 'center' }}>{t('Messages are deleted after {hours} hours.', { hours: keepHours })}</T>
              <View style={[styles.row, { gap: 14 }]}>
                <Pressable role="link" hitSlop={8} onPress={() => setReading('rules')}><T bold size={12} tone={color.soft}>{t('Community rules')}</T></Pressable>
                <Pressable role="link" hitSlop={8} onPress={() => setReading('privacy')}><T bold size={12} tone={color.soft}>{t('Privacy policy')}</T></Pressable>
              </View>
            </View>
          )}
          ListEmptyComponent={status === 'connecting' ? <ActivityIndicator color={color.soft} style={{ marginTop: 40 }} /> : (
            <View style={{ alignItems: 'center', gap: 6, marginTop: 40 }}>
              <T size={30}>🎬</T>
              <T bold size={15}>{t('No one has said anything yet')}</T>
              <T size={13} tone={color.muted}>{t('Start the talk: what did you watch this week?')}</T>
            </View>
          )}
          renderItem={({ item, index }) => {
            const all = shown;
            const at = all.length - 1 - index;
            const isMine = item.userId === userId;
            const first = startsGroup(all, at);
            const isPending = item.n === Number.MAX_SAFE_INTEGER;
            return (
              <View style={{ flexDirection: 'row', justifyContent: isMine ? 'flex-end' : 'flex-start', gap: 8, marginTop: first ? 10 : 0, opacity: isPending ? 0.6 : 1 }}>
                {!isMine && <View style={{ width: 30 }}>{first && <Avatar name={item.name} size={30} />}</View>}
                <Pressable onLongPress={() => !isMine && !item.isHidden && setChosen(item)} delayLongPress={350} accessibilityHint={isMine ? undefined : t('Hold to report or hide')}
                  style={{ maxWidth: '78%', paddingHorizontal: 12, paddingVertical: 8, gap: 2, borderRadius: 18,
                    borderTopLeftRadius: !isMine && first ? 6 : 18, borderTopRightRadius: isMine && first ? 6 : 18,
                    backgroundColor: isMine ? '#2C2C2E' : color.mine, borderWidth: 1, borderColor: isMine ? '#3A3A3C' : color.theirsLine + '66' }}>
                  {!isMine && first && <T bold size={12} tone={colorOfName(item.userId)} numberOfLines={1}>{item.name}</T>}
                  {item.isHidden
                    ? <T size={14} tone={color.faint} style={{ fontStyle: 'italic' }}>{t('Hidden after reports')}</T>
                    : <T size={15} selectable style={{ lineHeight: 20 }}>{item.text}</T>}
                  <T size={10} tone={color.faint} style={{ alignSelf: 'flex-end' }}>{isPending ? t('Sending…') : new Date(item.sentAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</T>
                </Pressable>
              </View>
            );
          }} />

        {/* Writing: a rounded box with the send button beside it, as in the chats. */}
        <SafeAreaView edges={['bottom']} style={{ paddingHorizontal: 12, paddingTop: 8, paddingBottom: 6, gap: 6, borderTopWidth: StyleSheet.hairlineWidth, borderColor: color.line }}>
          {!!problem && <T size={12} tone={color.dangerText} aria-live="polite">{t(problem)}</T>}
          {!me ? <T size={13} tone={color.muted} style={{ textAlign: 'center', paddingVertical: 10 }}>{t('Sign in to talk with others.')}</T> : (
            <View style={[styles.row, { gap: 8, alignItems: 'flex-end' }]}>
              <Avatar name={me.name} isMe size={34} />
              <TextInput value={draft} onChangeText={setDraft} multiline maxLength={mostTalkText} placeholder={t('Say something about a movie…')} placeholderTextColor={color.faint}
                accessibilityLabel={t('Message to {language} movie talk', { language: name })} keyboardAppearance="dark"
                style={{ flex: 1, maxHeight: 120, minHeight: 44, borderRadius: 22, paddingHorizontal: 16, paddingTop: 12, paddingBottom: 12, fontSize: 16, color: color.white, backgroundColor: color.surface, borderWidth: 1, borderColor: color.edge }} />
              <Pressable role="button" accessibilityLabel={t('Send')} disabled={!talkText(draft) || status === 'offline'} onPress={() => void send()}
                style={({ pressed }) => [styles.center, { width: 44, height: 44, borderRadius: 22, backgroundColor: talkText(draft) ? (pressed ? '#C7C7CC' : '#F5F5F7') : '#2C2C2E' }]}>
                <Icon name="send" size={18} color={talkText(draft) ? '#000000' : color.faint} />
              </Pressable>
            </View>
          )}
        </SafeAreaView>

        {/* The first time in any room: the rules, and what others see, before writing. */}
        {!app.talkAgreed && !!me && <JoinRules language={name} keepHours={keepHours} agree={() => app.agreeToTalk()} leave={close} read={setReading} />}
        {!!isReading && <Policy page={isReading} close={() => setReading(undefined)} />}
        {/* Holding someone's message: report it, or hide everything they write. */}
        {!!chosen && (
          <Modal transparent visible animationType="fade" onRequestClose={() => setChosen(undefined)}>
            <Pressable aria-hidden onPress={() => setChosen(undefined)} style={{ flex: 1, justifyContent: 'flex-end', padding: 12, backgroundColor: '#000000AA' }}>
              <View style={{ gap: 2, padding: 8, borderRadius: 22, backgroundColor: '#1C1C1E', borderWidth: 1, borderColor: color.edge }}>
                <T size={13} tone={color.muted} numberOfLines={2} style={{ padding: 10 }}>{chosen.name}: {chosen.text}</T>
                <SheetRow icon="flag" label="Report this message" danger onPress={() => report(chosen)} />
                <SheetRow icon="eyeOff" label={t('Hide {name}', { name: chosen.name })} onPress={() => { app.hideTalker(chosen.userId); setChosen(undefined); }} />
                <SheetRow icon="close" label="Cancel" onPress={() => setChosen(undefined)} />
              </View>
            </Pressable>
          </Modal>
        )}
      </KeyboardScreen>
    </Modal>
  );
}

function SheetRow({ icon, label, onPress, danger }: { icon: 'flag' | 'eyeOff' | 'close'; label: string; onPress: () => void; danger?: boolean }) {
  return (
    <Pressable role="button" onPress={onPress} style={({ pressed }) => [styles.row, { gap: 12, minHeight: 50, paddingHorizontal: 12, borderRadius: 14, backgroundColor: pressed ? '#2C2C2E' : undefined }]}>
      <Icon name={icon} size={19} color={danger ? color.dangerText : color.white} />
      <T bold size={15} tone={danger ? color.dangerText : color.white}>{t(label)}</T>
    </Pressable>
  );
}

/** Before someone first writes in movie talk: what's shown to others, how long it lasts, and the rules. */
function JoinRules({ language, keepHours, agree, leave, read }: { language: string; keepHours: number; agree: () => void; leave: () => void; read: (page: 'privacy' | 'rules') => void }) {
  const points: [IconName, string][] = [
    ['person', 'Everyone in the room sees your profile name and what you write. Never your phone number.'],
    ['archive', 'Messages are deleted after {hours} hours. Reported ones are kept out of sight for up to 7 days so they can be checked.'],
    ['heart', 'Be kind. No hate, threats, spam or sharing anyone’s personal details. Warn before spoilers.'],
    ['flag', 'Hold any message to report it or hide that person.'],
  ];
  return (
    <Modal transparent visible animationType="fade" onRequestClose={leave}>
      <View style={{ flex: 1, justifyContent: 'flex-end', padding: 12, backgroundColor: '#000000B3' }}>
        <View style={{ gap: 14, padding: 20, borderRadius: 26, backgroundColor: '#1C1C1E', borderWidth: 1, borderColor: color.edge }}>
          <T bold size={20}>{t('Before you join {language} movie talk', { language })}</T>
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
