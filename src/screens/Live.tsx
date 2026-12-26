// The Live tab, beside Chats: live places to talk with people. For now that's CineChat, so the tab opens straight on it;
// more categories can join `liveCategories` later, and a picker shows once there's more than one.
import { Image } from 'expo-image';
import { useContext, useEffect, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Rect } from 'react-native-svg';
import { app, useApp } from '../appModel.ts';
import { t } from '../core/language.ts';
import { languageOfRoom, talkLanguages, talkRoomOf, type TalkInbox } from '../core/movieTalk.ts';
import { isUnder, type ReviewItem } from '../core/reviews.ts';
import { serverURL } from '../storage.ts';
import { Icon } from '../ui/icons.tsx';
import { Avatar, T, TabBarSpace, styles } from '../ui/kit.tsx';
import { color } from '../ui/theme.ts';
import { BigButton, Gradient, MovieTalkRoom, lookOf, talkFetch, talkPost, type PrivateChat } from './MovieTalk.tsx';
import { Policy } from './Policy.tsx';

/** What Live holds. Each has its own page; with only one, Live is that page. */
const liveCategories = [{ id: 'cinechat', title: 'CineChat', Page: CineChat }] as const;

export function Live() {
  useApp();
  const [picked, setPicked] = useState<string>(liveCategories[0].id);
  const { Page } = liveCategories.find((category) => category.id === picked) ?? liveCategories[0];
  return <Page categories={liveCategories.length > 1 ? <CategoryPicker picked={picked} pick={setPicked} /> : null} />;
}

function CategoryPicker({ picked, pick }: { picked: string; pick: (id: string) => void }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0 }} contentContainerStyle={{ gap: 8 }}>
      {liveCategories.map((category) => (
        <Pressable key={category.id} role="radio" aria-checked={category.id === picked} onPress={() => pick(category.id)}
          style={[styles.center, { height: 32, paddingHorizontal: 14, borderRadius: 16, backgroundColor: category.id === picked ? '#F5F5F7' : '#1C1C1E' }]}>
          <T bold size={13} tone={category.id === picked ? '#000000' : color.soft}>{t(category.title)}</T>
        </Pressable>
      ))}
    </ScrollView>
  );
}

/**
 * Keeps the chat requests and private chats fresh while the app is open, so the Live tab can show a count of new
 * requests: every 20 seconds, or every 6 while Live is open.
 */
export function useLiveInbox() {
  useApp();
  const isOpen = app.tab === 'live';
  const canAsk = !!app.profile && !!serverURL && !!app.aiServer;
  useEffect(() => {
    if (!canAsk) return;
    let isDone = false;
    const look = async () => {
      try {
        const response = await talkFetch('inbox');
        if (response.ok && !isDone) app.setLiveInbox((await response.json()) as TalkInbox);
      } catch { /* tried again soon */ }
    };
    void look();
    const timer = setInterval(() => void look(), isOpen ? 6000 : 20_000);
    return () => { isDone = true; clearInterval(timer); };
  }, [isOpen, canAsk]);
}
export const refreshInbox = async () => {
  try {
    const response = await talkFetch('inbox');
    if (response.ok) app.setLiveInbox((await response.json()) as TalkInbox);
  } catch { /* tried again soon */ }
};

/** How many are in each room now, looked at every 15 seconds while Live is open. */
function useRoomCounts() {
  const [counts, setCounts] = useState<Record<string, { online: number; messages: number }>>({});
  useEffect(() => {
    if (!serverURL || !app.aiServer) return;
    let isDone = false;
    const look = async () => {
      try {
        const response = await talkFetch('rooms');
        if (response.ok && !isDone) setCounts(((await response.json()) as { rooms: typeof counts }).rooms);
      } catch { /* tried again soon */ }
    };
    void look();
    const timer = setInterval(() => void look(), 15_000);
    return () => { isDone = true; clearInterval(timer); };
  }, []);
  return counts;
}

/** The newest real posters of a language's films, from Reviews, for its room's picture. */
const postersOf = (language: string): ReviewItem[] => app.reviews.items
  .filter((item) => item.category === 'Movies' && !item.isSample && !!item.image && isUnder(item, language))
  .sort((a, b) => b.releaseDate.localeCompare(a.releaseDate)).slice(0, 3);

function CineChat({ categories }: { categories: React.ReactNode }) {
  const insets = useSafeAreaInsets();
  const barSpace = useContext(TabBarSpace);
  const { width } = useWindowDimensions();
  const counts = useRoomCounts();
  const [room, setRoom] = useState<string>();
  const [chat, setChat] = useState<PrivateChat>();
  const [reading, setReading] = useState<'privacy' | 'rules'>();
  const inbox = app.liveInbox;
  // The person's own movie languages first, then the rest.
  const own = app.tasteLanguages.filter((language) => (talkLanguages as readonly string[]).includes(language));
  const rooms = [...own, ...talkLanguages.filter((language) => !own.includes(language))];
  const tile = (width - 40 - 12) / 2;
  const isConnected = !!serverURL && !!app.aiServer;
  const answer = async (id: string, how: 'accept' | 'decline' | 'block', request: TalkInbox['incoming'][number]) => {
    app.setLiveInbox(inbox && { ...inbox, incoming: inbox.incoming.filter((one) => one.id !== id) });
    try {
      const response = await talkPost(`requests/${id}`, { answer: how });
      const result = (await response.json()) as { chat?: string };
      if (how === 'block') app.hideTalker(request.fromId);
      if (result.chat) setChat({ kind: 'chat', id: result.chat, withId: request.fromId, name: request.name, language: languageOfRoom(request.room) });
    } finally { void refreshInbox(); }
  };
  return (
    <View style={{ flex: 1 }}>
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 20, paddingTop: insets.top + 16, paddingBottom: barSpace + 24, gap: 22 }}>
        <View style={{ gap: 4 }}>
          <View style={[styles.row, { gap: 10 }]}>
            <T bold size={30} style={{ flex: 1 }}>{t('Live')}</T>
            <View style={[styles.row, { gap: 6, paddingHorizontal: 10, height: 26, borderRadius: 13, backgroundColor: '#FF453A26' }]}>
              <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: '#FF453A' }} />
              <T bold size={12} tone="#FF6961">{t('LIVE')}</T>
            </View>
          </View>
          {categories}
        </View>

        {/* CineChat's banner. */}
        <View style={{ minHeight: 120, borderRadius: 24, padding: 18, gap: 6, overflow: 'hidden', justifyContent: 'flex-end' }}>
          <Gradient from="#1C1C3A" to="#3A0F2A" radius={24} />
          <FilmArt />
          <View style={[styles.row, { gap: 8 }]}>
            <View style={[styles.center, { width: 34, height: 34, borderRadius: 11, backgroundColor: '#FFFFFF1F' }]}><Icon name="film" size={18} color={color.white} /></View>
            <T bold size={24}>CineChat</T>
          </View>
          <T size={14} tone="#FFFFFFCC">{t('Talk movies live with fans in your language. Tap someone to see their profile or ask to chat privately.')}</T>
        </View>

        {!isConnected && <T size={13} tone={color.muted}>{t('CineChat needs Huddle’s server, which isn’t connected right now.')}</T>}

        {/* Chat requests: a private chat opens only if the person accepts. */}
        {!!inbox?.incoming.length && (
          <View style={{ gap: 10 }}>
            <SectionTitle title="Chat requests" count={inbox.incoming.length} />
            {inbox.incoming.map((request) => (
              <View key={request.id} style={{ gap: 12, padding: 14, borderRadius: 20, backgroundColor: '#1C1C1E', borderWidth: 1, borderColor: color.edge }}>
                <View style={[styles.row, { gap: 12 }]}>
                  <Avatar name={request.name} size={46} />
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <T bold size={16} numberOfLines={1}>{request.name}</T>
                    <T size={13} tone={color.muted} numberOfLines={1}>{t('Wants to chat · from {room}', { room: t('{language} CineChat', { language: lookOf(languageOfRoom(request.room)).name }) })}</T>
                  </View>
                </View>
                <View style={[styles.row, { gap: 8 }]}>
                  <SmallButton label="Accept" strong onPress={() => void answer(request.id, 'accept', request)} />
                  <SmallButton label="Decline" onPress={() => void answer(request.id, 'decline', request)} />
                  <SmallButton label="Block" danger onPress={() => void answer(request.id, 'block', request)} />
                </View>
              </View>
            ))}
          </View>
        )}

        {/* The private chats the person is having. */}
        {(!!inbox?.chats.length || !!inbox?.outgoing.some((one) => one.status === 'waiting')) && (
          <View style={{ gap: 6 }}>
            <SectionTitle title="Your chats" />
            <View style={{ borderRadius: 20, backgroundColor: '#1C1C1E', borderWidth: 1, borderColor: color.edge, overflow: 'hidden' }}>
              {inbox.chats.map((one, i) => (
                <Pressable key={one.id} role="button" onPress={() => setChat({ kind: 'chat', id: one.id, withId: one.withId, name: one.name, language: languageOfRoom(one.room) })}
                  style={({ pressed }) => [styles.row, { gap: 12, minHeight: 68, paddingHorizontal: 14, backgroundColor: pressed ? '#2C2C2E' : undefined },
                    i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderColor: color.line }]}>
                  <Avatar name={one.name} size={46} />
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <View style={[styles.row, { gap: 8 }]}>
                      <T bold size={16} numberOfLines={1} style={{ flex: 1 }}>{one.name}</T>
                      <T size={12} tone={color.faint}>{new Date(one.at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</T>
                    </View>
                    <T size={14} tone={color.muted} numberOfLines={1}>{one.last ? `${one.last.isMine ? `${t('You')}: ` : ''}${one.last.kind === 'sticker' ? t('Sticker') : one.last.kind === 'gif' ? t('GIF') : one.last.text}` : t('Say hi to {name}', { name: one.name })}</T>
                  </View>
                </Pressable>
              ))}
              {inbox.outgoing.filter((one) => one.status === 'waiting').map((one, i) => (
                <View key={one.id} style={[styles.row, { gap: 12, minHeight: 60, paddingHorizontal: 14, opacity: 0.75 },
                  (i > 0 || inbox.chats.length > 0) && { borderTopWidth: StyleSheet.hairlineWidth, borderColor: color.line }]}>
                  <Avatar name={one.name} size={40} />
                  <T size={14} tone={color.muted} numberOfLines={1} style={{ flex: 1 }}>{t('Waiting for {name} to accept', { name: one.name })}</T>
                </View>
              ))}
            </View>
          </View>
        )}

        {/* The rooms: a real poster of the language's newest film when Reviews has one, and its own artwork otherwise. */}
        <View style={{ gap: 10 }}>
          <SectionTitle title="Rooms" />
          <View style={[styles.row, { flexWrap: 'wrap', gap: 12 }]}>
            {rooms.map((language) => <RoomTile key={language} language={language} size={tile} online={counts[talkRoomOf(language)]?.online ?? 0} open={() => setRoom(language)} />)}
          </View>
        </View>

        <View style={[styles.row, { gap: 16, justifyContent: 'center' }]}>
          <Pressable role="link" hitSlop={8} onPress={() => setReading('rules')}><T bold size={13} tone={color.soft}>{t('Community rules')}</T></Pressable>
          <Pressable role="link" hitSlop={8} onPress={() => setReading('privacy')}><T bold size={13} tone={color.soft}>{t('Privacy policy')}</T></Pressable>
        </View>
      </ScrollView>
      {!!room && <MovieTalkRoom language={room} close={() => setRoom(undefined)} />}
      {!!chat && <MovieTalkRoom chat={chat} close={() => { setChat(undefined); void refreshInbox(); }} />}
      {!!reading && <Policy page={reading} close={() => setReading(undefined)} />}
    </View>
  );
}

function SectionTitle({ title, count }: { title: string; count?: number }) {
  return (
    <View style={[styles.row, { gap: 8 }]}>
      <T bold size={18}>{t(title)}</T>
      {!!count && <View style={[styles.center, { minWidth: 22, height: 22, borderRadius: 11, paddingHorizontal: 6, backgroundColor: color.accent }]}><T bold size={12}>{count}</T></View>}
    </View>
  );
}

function SmallButton({ label, onPress, strong, danger }: { label: string; onPress: () => void; strong?: boolean; danger?: boolean }) {
  return (
    <Pressable role="button" onPress={onPress}
      style={({ pressed }) => [styles.center, { flex: strong ? 1.4 : 1, height: 40, borderRadius: 20, backgroundColor: strong ? (pressed ? '#C7C7CC' : '#F5F5F7') : pressed ? '#3A3A3C' : '#2C2C2E' }]}>
      <T bold size={14} tone={strong ? '#000000' : danger ? color.dangerText : color.white}>{t(label)}</T>
    </Pressable>
  );
}

/** A room's tile: a poster or artwork, the language in its own script, who's here, and Join. */
function RoomTile({ language, size, online, open }: { language: string; size: number; online: number; open: () => void }) {
  const { name, from, to } = lookOf(language);
  const [poster] = postersOf(language);
  const [failed, setFailed] = useState(false);
  const hasPoster = !!poster?.image && !failed;
  return (
    <Pressable role="button" accessibilityLabel={t('Join {language} CineChat', { language: t(language) })} onPress={open}
      style={({ pressed }) => ({ width: size, height: size * 1.25, borderRadius: 22, overflow: 'hidden', transform: [{ scale: pressed ? 0.97 : 1 }], backgroundColor: '#1C1C1E' })}>
      {hasPoster ? (
        <Image source={{ uri: poster.image }} style={StyleSheet.absoluteFill} contentFit="cover" transition={200} onError={() => setFailed(true)} accessibilityIgnoresInvertColors />
      ) : (
        <>
          <Gradient from={from} to={to} radius={22} />
          <FilmArt />
          <T aria-hidden bold size={size * 0.42} tone="#FFFFFF2E" numberOfLines={1} style={{ position: 'absolute', right: -6, top: size * 0.18 }}>{name.slice(0, 2)}</T>
        </>
      )}
      {/* Dark at the bottom, so the words read on any picture. */}
      <Gradient from="#00000000" to="#000000E6" radius={0} vertical />
      <View style={{ flex: 1, padding: 12, justifyContent: 'space-between' }}>
        <View style={[styles.row, { alignSelf: 'flex-start', gap: 5, paddingHorizontal: 8, height: 24, borderRadius: 12, backgroundColor: '#00000080' }]}>
          <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: online ? '#30D158' : '#8E8E93' }} />
          <T bold size={11} tone={color.white}>{online ? t('{count} here', { count: online }) : t('Be the first')}</T>
        </View>
        <View style={{ gap: 8 }}>
          <View>
            <T bold size={22} tone={color.white} numberOfLines={1}>{name}</T>
            <T size={12} tone="#FFFFFFCC" numberOfLines={1}>{hasPoster ? t('Now talking: {movie}', { movie: poster.title }) : t('{language} CineChat', { language: t(language) })}</T>
          </View>
          <View style={[styles.row, { justifyContent: 'center', gap: 6, height: 34, borderRadius: 17, backgroundColor: '#F5F5F7' }]}>
            <T bold size={14} tone="#000000">{t('Join')}</T>
            <Icon name="next" size={13} color="#000000" />
          </View>
        </View>
      </View>
    </Pressable>
  );
}

/** Film-strip holes along the top and a soft spotlight: CineChat's own artwork, drawn, with no picture to load. */
function FilmArt() {
  return (
    <Svg aria-hidden width="100%" height="100%" style={StyleSheet.absoluteFill}>
      <Circle cx="85%" cy="20%" r="70" fill="#FFFFFF" opacity={0.12} />
      <Circle cx="85%" cy="20%" r="38" fill="#FFFFFF" opacity={0.1} />
      <Rect x="0" y="0" width="100%" height="16" fill="#00000055" />
      {Array.from({ length: 14 }, (_, i) => <Rect key={i} x={`${i * 7.4 + 1.5}%`} y="4" width="12" height="8" rx="2" fill="#FFFFFF" opacity={0.35} />)}
    </Svg>
  );
}

/** Settings › Delete my CineChat data: removes this person's room messages, private chats and requests from the server. */
export function ForgetCineChat({ close }: { close: () => void }) {
  const [state, setState] = useState<'ask' | 'deleting' | 'done' | 'failed'>('ask');
  const forget = async () => {
    setState('deleting');
    try {
      const response = await talkPost('forget', {});
      if (!response.ok) throw new Error('forget');
      app.forgetTalk();
      setState('done');
    } catch {
      setState('failed');
    }
  };
  return (
    <Modal transparent visible animationType="fade" onRequestClose={close}>
      <Pressable aria-hidden onPress={close} style={{ flex: 1, justifyContent: 'flex-end', padding: 12, backgroundColor: '#000000B3' }}>
        <Pressable style={{ gap: 12, padding: 20, borderRadius: 26, backgroundColor: '#1C1C1E', borderWidth: 1, borderColor: color.edge }}>
          <T bold size={20}>{t(state === 'done' ? 'Your CineChat data is deleted' : 'Delete my CineChat data?')}</T>
          <T size={14} tone={color.soft} style={{ lineHeight: 20 }}>
            {t(state === 'done' ? 'Your room messages, private chats and chat requests are gone from Huddle’s server.'
              : 'This removes your room messages, private chats and chat requests from Huddle’s server now. A message already reported stays held for its week, and a block stays for its time.')}
          </T>
          {state === 'failed' && <T size={13} tone={color.dangerText}>{t('Couldn’t reach Huddle’s server. Try again.')}</T>}
          {state === 'done' ? <BigButton icon="check" label="Done" onPress={close} /> : (
            <>
              <BigButton icon="trash" label={state === 'deleting' ? 'Deleting…' : 'Delete'} disabled={state === 'deleting'} onPress={() => void forget()} />
              <BigButton icon="close" label="Cancel" quiet onPress={close} />
            </>
          )}
        </Pressable>
      </Pressable>
    </Modal>
  );
}
