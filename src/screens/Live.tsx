// The Live tab, beside Chats: live places to talk with people. It opens on its categories, CineChat, Star Live and Live Connect,
// and each opens as a page over it.
import { useScreenSize } from '../ui/screenSize.ts';
import { GoLiveButton, GoLiveSheet } from './LiveApply.tsx';
import { Image } from 'expo-image';
import * as Haptics from 'expo-haptics';
import { useContext, useEffect, useMemo, useState } from 'react';
import { FlatList, KeyboardAvoidingView, Linking, Platform, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { Modal } from '../ui/Modal.tsx';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { app, useApp } from '../appModel.ts';
import { t } from '../core/language.ts';
import { findCountries, flagOf, languageOfRoom, roomsFor, talkCountries, talkRoomOf, type TalkInbox } from '../core/movieTalk.ts';
import { countryOf } from '../core/aiLimit.ts';
import { isUnder, type ReviewItem } from '../core/reviews.ts';
import { load, save, serverURL } from '../storage.ts';
import { Icon, type IconName } from '../ui/icons.tsx';
import { Avatar, T, TabBarSpace, styles } from '../ui/kit.tsx';
import { color } from '../ui/theme.ts';
import { cinemaPhotos } from '../ui/cinemaPhotos.ts';
import { BigButton, Gradient, MovieTalkRoom, lookOf, talkFetch, talkPost, type PrivateChat } from './MovieTalk.tsx';
import { Policy } from './Policy.tsx';
import { homeCountry, useConnectOnline, useDatingCount } from './LiveConnect.tsx';
import { StarsList, useStarsLive } from './StarLive.tsx';
import { ReelsFeed } from './LiveReels.tsx';
import { Coin, useLiveWallet } from './LivePlans.tsx';
import { useFollowedLive } from './LiveFollow.tsx';
import { connectTopics, countOnline, type FollowedLive } from '../core/liveConnect.ts';
import { SwipeSheet } from '../ui/SwipeSheet.tsx';
import { CineChatBanner, type SpotlightPerson } from '../ui/CineChatBanner.tsx';

/** The Live tab opens on what it holds: CineChat, Star Live and Live Connect. Each opens as its own page, which swipes back here. */
export function Live() {
  useApp();
  const insets = useSafeAreaInsets();
  const barSpace = useContext(TabBarSpace);
  // CineChat is off for now (its code stays, to bring back later):
  // const counts = useRoomCounts();
  const { online } = useConnectOnline();
  const country = homeCountry();
  // const inRooms = Object.values(counts).reduce((sum, room) => sum + room.online, 0);
  const connect = countOnline(online, { scope: 'my', country });
  // const requests = app.liveInbox?.incoming.length ?? 0;
  const { live } = useStarsLive();
  const stars = live.filter((one) => one.isStar);
  const followed = useFollowedLive();
  const dating = useDatingCount();
  const [isChoosing, setChoosing] = useState(false);
  const showsTip = useGoLiveTip();
  const tab = app.liveTab;
  const open = (livePage: 'connect' | 'dating') => { void Haptics.selectionAsync(); app.set({ livePage }); };
  const pickTab = (liveTab: typeof tab) => { void Haptics.selectionAsync(); app.set({ liveTab }); };
  const tabs: { id: typeof tab; label: string; count?: number }[] = [
    { id: 'stars', label: t('Stars'), count: stars.length }, { id: 'reels', label: t('Reels'), count: live.length - stars.length }, { id: 'connect', label: t('Connect') },
  ];
  //   const cineChat = (
  //     <View style={{ height: 124, flexDirection: 'row' }}>
  //       <CategoryTile icon="film" tint="#FF453A" title="CineChat" about={t('Movie talk rooms by language')} note={requests > 0 ? t('{count} new chat requests', { count: String(requests) }) : undefined}
  //         count={inRooms} label={t('in rooms')} onPress={() => open('cinechat')} accessibilityLabel={t('Open CineChat')} />
  //     </View>
  //   );
  // Reels fills the whole screen, like Instagram or YouTube: the switch, Go live and your coins sit at the bottom.
  if (tab === 'reels') {
    return (
      <View style={{ flex: 1, backgroundColor: '#000' }}>
        <ReelsFeed live={live} bottom={barSpace + 58} />
        <View pointerEvents="box-none" style={[styles.row, { position: 'absolute', left: 12, right: 12, bottom: barSpace + 8, gap: 8 }]}>
          <FeedSwitch tabs={tabs} tab={tab} pick={pickTab} />
          <CoinsButton />
          <Pressable role="button" accessibilityLabel={t('Go live')} onPress={() => { void Haptics.selectionAsync(); showsTip.done(); setChoosing(true); }}
            style={({ pressed }) => [styles.center, { width: 40, height: 40, borderRadius: 20, backgroundColor: pressed ? '#C73A3F' : '#E5484D' }]}>
            <Icon name="video" size={18} color={color.white} />
          </Pressable>
        </View>
        {isChoosing && <GoLiveSheet close={() => setChoosing(false)} />}
      </View>
    );
  }
  return (
    <View style={{ flex: 1 }}>
      <View style={{ paddingHorizontal: 16, paddingTop: insets.top + 16, gap: 12 }}>
        <View style={[styles.row, { gap: 10, paddingHorizontal: 4 }]}>
          <T bold size={30}>{t('Live')}</T>
          <View style={{ flex: 1 }} />
          <GoLiveButton open={() => { showsTip.done(); setChoosing(true); }} />
          {/* Your one Huddle profile: what people see in CineChat, Live and Dating, your followers and who you follow. */}
          <Pressable role="button" accessibilityLabel={t('Your profile')} hitSlop={6} onPress={() => { void Haptics.selectionAsync(); app.set({ livePage: 'me' }); }}
            style={({ pressed }) => ({ padding: 2, borderRadius: 22, borderWidth: 1.5, borderColor: '#FFFFFF55', opacity: pressed ? 0.7 : 1 })}>
            <Avatar name={app.profile?.name ?? '?'} isMe size={36} />
          </Pressable>
        </View>
        {/* Once, the first time: what the red button does. */}
        {showsTip.isOn && (
          <View style={{ alignItems: 'flex-end', marginTop: -6 }}>
            <View style={{ alignSelf: 'flex-end', width: 12, height: 12, marginRight: 90, marginBottom: -6, transform: [{ rotate: '45deg' }], backgroundColor: '#F5F5F7' }} />
            <Pressable role="button" accessibilityLabel={t('Got it')} onPress={showsTip.done}
              style={[styles.row, { gap: 10, maxWidth: 290, paddingVertical: 10, paddingLeft: 14, paddingRight: 10, borderRadius: 16, backgroundColor: '#F5F5F7' }]}>
              <T size={14} tone="#000000" style={{ flex: 1, lineHeight: 19 }}>{t('Tap Go live to go live to everyone, take one-to-one calls, or ask for the blue tick.')}</T>
              <Icon name="close" size={16} color="#00000099" />
            </Pressable>
          </View>
        )}
        {followed.length > 0 && <FollowedLiveRow live={followed} open={(page) => (page === 'stars' ? pickTab('reels') : open('connect'))} />}
        {/* Stars, Reels and Connect, as one pill: the open one raised. */}
        <View role="tablist" style={[styles.row, { padding: 4, borderRadius: 24, backgroundColor: '#1C1C1E', borderWidth: StyleSheet.hairlineWidth, borderColor: '#FFFFFF24' }]}>
          {tabs.map((one) => {
            const isOn = tab === one.id;
            return (
              <Pressable key={one.id} role="tab" aria-selected={isOn} accessibilityLabel={one.label} onPress={() => pickTab(one.id)}
                style={[styles.row, styles.center, { flex: 1, gap: 6, height: 38, borderRadius: 19, backgroundColor: isOn ? '#3A3A3C' : 'transparent', borderWidth: isOn ? 1 : 0, borderColor: '#FFFFFF33' }]}>
                {one.id === 'stars' && <Icon name="star" size={14} color={isOn ? '#F5C451' : color.muted} filled={isOn} />}
                <T bold size={15} tone={isOn ? color.white : color.muted}>{one.label}</T>
                {!!one.count && <View style={{ minWidth: 18, paddingHorizontal: 5, borderRadius: 9, backgroundColor: '#E5484D' }}><T bold size={11} style={{ textAlign: 'center', lineHeight: 17 }}>{String(one.count)}</T></View>}
              </Pressable>
            );
          })}
        </View>
      </View>
      <View style={{ flex: 1, paddingTop: 10 }}>
        {tab === 'stars' ? <StarsList live={stars} />
          : (
            <ScrollView style={{ flex: 1 }} contentContainerStyle={{ flexGrow: 1, paddingHorizontal: 16, paddingBottom: barSpace + 24, gap: 12 }}>
              <View style={{ flex: 1, gap: 12, minHeight: 380 }}>
                <CategoryTile icon="video" tint="#4FD1C5" title={t('Live Connect')} about={t('Meet someone now on video')} count={connect.people + connect.groups} label={t('online')}
                  onPress={() => open('connect')} accessibilityLabel={t('Open Live Connect')} />
                <CategoryTile icon="person" tint="#FF9F6B" title={t('Find a friend')} about={t('See profiles and add')} count={dating} label={t('here now')}
                  onPress={() => open('dating')} accessibilityLabel={t('Open Find a friend')} />
              </View>
            </ScrollView>
          )}
      </View>
      {isChoosing && <GoLiveSheet close={() => setChoosing(false)} />}
    </View>
  );
}

/**
 * The Cinema spotlight on CineChat's banner: directors and heroes from Huddle's server (from TMDB), with the cinemas of
 * this person's rooms first, then the rest of the world taking turns. Empty when the server has no TMDB key.
 */
function useSpotlight(languages: string[]) {
  const [found, setFound] = useState<{ people: SpotlightPerson[]; credit: string }>({ people: [], credit: '' });
  useEffect(() => {
    let isDone = false;
    void (async () => {
      try {
        const response = await talkFetch('spotlight');
        if (response.ok && !isDone) setFound((await response.json()) as typeof found);
      } catch { /* No server: the banner plays its scenes only. */ }
    })();
    return () => { isDone = true; };
  }, []);
  const order = languages.join(',');
  const people = useMemo(() => {
    const mine = order.split(',');
    const byCinema = new Map<string, SpotlightPerson[]>();
    for (const person of found.people) byCinema.set(person.language, [...(byCinema.get(person.language) ?? []), person]);
    const first = mine.flatMap((language) => byCinema.get(language) ?? []);
    // The rest of the world takes turns, one cinema after another.
    const others = [...byCinema.entries()].filter(([language]) => !mine.includes(language)).map(([, list]) => list);
    const turns: SpotlightPerson[] = [];
    for (let i = 0; others.some((list) => list[i]); i++) for (const list of others) if (list[i]) turns.push(list[i]);
    return [...first, ...turns];
  }, [found.people, order]);
  return { people, credit: found.credit };
}

/** Stars, Reels and Connect as a small dark pill at the bottom of full-screen Reels. */
function FeedSwitch({ tabs, tab, pick }: { tabs: { id: AppModelTab; label: string }[]; tab: AppModelTab; pick: (tab: AppModelTab) => void }) {
  return (
    <View role="tablist" style={[styles.row, { flex: 1, padding: 3, height: 40, borderRadius: 20, backgroundColor: '#000000A6', borderWidth: StyleSheet.hairlineWidth, borderColor: '#FFFFFF40' }]}>
      {tabs.map((one) => {
        const isOn = tab === one.id;
        return (
          <Pressable key={one.id} role="tab" aria-selected={isOn} accessibilityLabel={one.label} onPress={() => pick(one.id)}
            style={[styles.center, { flex: 1, height: 34, borderRadius: 17, backgroundColor: isOn ? '#FFFFFF33' : 'transparent' }]}>
            <T bold size={13} tone={isOn ? color.white : '#FFFFFFB3'}>{one.label}</T>
          </Pressable>
        );
      })}
    </View>
  );
}
type AppModelTab = typeof app.liveTab;

/** Your coins, over Reels: tap to buy more. */
function CoinsButton() {
  const { wallet } = useLiveWallet();
  return (
    <Pressable role="button" accessibilityLabel={t('Your coins: {count}. Get more', { count: String(wallet?.coins ?? 0) })} onPress={() => { void Haptics.selectionAsync(); app.set({ livePage: 'plans' }); }}
      style={({ pressed }) => [styles.row, { gap: 6, height: 40, paddingHorizontal: 12, borderRadius: 20, backgroundColor: pressed ? '#000000CC' : '#000000A6', borderWidth: 1, borderColor: '#F5C45199' }]}>
      <Coin size={18} />
      <T bold size={14} tone="#F5C451">{(wallet?.coins ?? 0).toLocaleString()}</T>
      <Icon name="plus" size={13} color="#F5C451" />
    </Pressable>
  );
}

/** The tip under Go live shows once: until it's tapped or Go live is. */
const goLiveTipKey = 'huddle.goLiveTipSeen';
function useGoLiveTip() {
  const [isOn, setOn] = useState(false);
  useEffect(() => { void load<boolean>(goLiveTipKey).then((seen) => setOn(!seen)); }, []);
  return { isOn, done: () => { setOn(false); save(goLiveTipKey, true); } };
}

/**
 * People you follow who are live now, from Star Live or any Live Connect topic, in circles with a red ring and LIVE,
 * as on Status. Under each: their topic, or Star. Tapping one opens where they're live; Find more opens Live Connect.
 */
function FollowedLiveRow({ live, open }: { live: FollowedLive[]; open: (page: 'stars' | 'connect') => void }) {
  return (
    <View style={{ gap: 8 }}>
      <T bold size={12} tone={color.muted} style={{ letterSpacing: 0.6, paddingHorizontal: 4 }}>{t('Live now from people you follow').toUpperCase()}</T>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0 }} contentContainerStyle={{ gap: 14, paddingHorizontal: 4 }}>
        {live.map((star) => (
          <Pressable key={star.id} role="button" accessibilityLabel={t('{name} is live', { name: star.name })} onPress={() => open(star.mode === 'group' ? 'stars' : 'connect')} style={{ width: 72, alignItems: 'center', gap: 4 }}>
            <View style={{ padding: 2.5, borderRadius: 34, backgroundColor: '#E5484D' }}>
              <View style={{ padding: 2, borderRadius: 32, backgroundColor: color.black }}><Avatar name={star.name} size={56} /></View>
            </View>
            <View style={{ marginTop: -14, borderRadius: 6, paddingHorizontal: 6, backgroundColor: '#E5484D', borderWidth: 2, borderColor: color.black }}>
              <T bold size={9} style={{ lineHeight: 13 }}>{t('LIVE')}</T>
            </View>
            <T size={12} tone={color.soft} numberOfLines={1}>{star.name.split(' ')[0]}</T>
            <T size={10} tone={color.faint} numberOfLines={1} style={{ marginTop: -4 }}>
              {star.kind === 'star' ? t('Star') : star.topic ? t(connectTopics.find((topic) => topic.id === star.topic)?.title ?? 'Live') : t('Live')}{star.mode === 'group' ? ` · ${t('Group')}` : ''}
            </T>
          </Pressable>
        ))}
        <Pressable role="button" accessibilityLabel={t('Find people to follow')} onPress={() => open('connect')} style={{ width: 72, alignItems: 'center', gap: 6 }}>
          <View style={[styles.center, { width: 65, height: 65, borderRadius: 33, borderWidth: 1.5, borderStyle: 'dashed', borderColor: color.lineStrong }]}>
            <Icon name="plus" size={22} color={color.muted} />
          </View>
          <T size={12} tone={color.muted} numberOfLines={1}>{t('Find more')}</T>
        </Pressable>
      </ScrollView>
    </View>
  );
}

/** One category as a box: its icon and who's there now on top, its name and what it is at the bottom. */
function CategoryTile({ icon, tint, title, about, note, count, label, isNew, onPress, accessibilityLabel }: {
  icon: IconName; /** The icon's colour, on a soft circle of the same colour. */ tint: string; title: string; about: string; note?: string; count: number; label: string; isNew?: boolean; onPress: () => void; accessibilityLabel: string;
}) {
  return (
    <Pressable role="button" accessibilityLabel={accessibilityLabel} onPress={onPress}
      style={({ pressed }) => ({ flex: 1, justifyContent: 'space-between', padding: 16, borderRadius: 26, overflow: 'hidden', backgroundColor: pressed ? `${tint}33` : `${tint}1F`, borderWidth: 1, borderColor: `${tint}59`, transform: [{ scale: pressed ? 0.98 : 1 }] })}>
      {/* A soft glow of the category's colour from the top corner. */}
      <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: 0, height: '70%' }}>
        <Gradient vertical from={`${tint}40`} to="#00000000" radius={0} />
      </View>
      <View style={[styles.row, { alignItems: 'flex-start', justifyContent: 'space-between' }]}>
        <View style={[styles.center, { width: 46, height: 46, borderRadius: 23, backgroundColor: isNew ? '#F5F5F7' : `${tint}24`, borderWidth: isNew ? 0 : 1, borderColor: `${tint}55` }]}>
          <Icon name={icon} size={22} color={isNew ? '#000000' : tint} />
        </View>
        {isNew && <View style={{ borderRadius: 9, paddingHorizontal: 7, paddingVertical: 1, backgroundColor: color.bright }}><T bold size={11} tone="#000000" style={{ lineHeight: 15 }}>{t('New')}</T></View>}
      </View>
      <View style={{ gap: 4 }}>
        <T bold size={18} numberOfLines={1} style={{ lineHeight: 23 }}>{title}</T>
        <T size={12} tone={color.muted} numberOfLines={2} style={{ lineHeight: 16 }}>{about}</T>
        {!!note && <T bold size={12} tone="#FF6961" numberOfLines={1} style={{ lineHeight: 16 }}>{note}</T>}
        <View style={[styles.row, { gap: 5, marginTop: 6 }]}>
          <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: count > 0 ? '#3DD68C' : color.lineStrong }} />
          <T bold size={13}>{count.toLocaleString()}</T>
          <T size={12} tone={color.faint} numberOfLines={1} style={{ flexShrink: 1 }}>{label}</T>
        </View>
      </View>
    </Pressable>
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

/**
 * Each room's picture: a famous place where its language is spoken, from Wikimedia Commons, 960 pixels wide so it's sharp
 * on any phone. Each is credited, as its licence asks, under Photo credits on the Live page.
 */
const places: Record<string, { place: string; image: string; file: string; by: string; licence: string }> = {
  Telugu: { place: 'Charminar, Hyderabad', image: 'https://upload.wikimedia.org/wikipedia/commons/thumb/7/71/Charminar_Hyderabad_1.jpg/960px-Charminar_Hyderabad_1.jpg', file: 'Charminar_Hyderabad_1.jpg', by: 'DidierTais', licence: 'CC BY-SA 3.0' },
  Hindi: { place: 'Taj Mahal, Agra', image: 'https://upload.wikimedia.org/wikipedia/commons/thumb/1/1d/Taj_Mahal_%28Edited%29.jpeg/960px-Taj_Mahal_%28Edited%29.jpeg', file: 'Taj_Mahal_(Edited).jpeg', by: 'Yann; edited by Jim Carter', licence: 'CC BY-SA 4.0' },
  English: { place: 'Hollywood Sign, Los Angeles', image: 'https://upload.wikimedia.org/wikipedia/commons/thumb/2/2f/Hollywood_sign_%288485145044%29.jpg/960px-Hollywood_sign_%288485145044%29.jpg', file: 'Hollywood_sign_(8485145044).jpg', by: 'Gnaphron', licence: 'CC BY-SA 2.0' },
  Tamil: { place: 'Brihadisvara Temple, Thanjavur', image: 'https://upload.wikimedia.org/wikipedia/commons/thumb/d/dd/Brihadisvara_Temple_during_Maha_Shivaratri-WUS03611_%28edit%29.jpg/960px-Brihadisvara_Temple_during_Maha_Shivaratri-WUS03611_%28edit%29.jpg', file: 'Brihadisvara_Temple_during_Maha_Shivaratri-WUS03611_(edit).jpg', by: 'Rainer Halama; edit by UnpetitproleX', licence: 'CC BY-SA 4.0' },
  Malayalam: { place: 'Backwaters, Kerala', image: 'https://upload.wikimedia.org/wikipedia/commons/thumb/e/ee/House_Boat_DSW.jpg/960px-House_Boat_DSW.jpg', file: 'House_Boat_DSW.jpg', by: 'Augustus Binu', licence: 'CC BY-SA 3.0' },
  Kannada: { place: 'Virupaksha Temple, Hampi', image: 'https://upload.wikimedia.org/wikipedia/commons/thumb/d/dd/Wide_angle_of_Galigopuram_of_Virupaksha_Temple%2C_Hampi_%2804%29_%28cropped%29.jpg/960px-Wide_angle_of_Galigopuram_of_Virupaksha_Temple%2C_Hampi_%2804%29_%28cropped%29.jpg', file: 'Wide_angle_of_Galigopuram_of_Virupaksha_Temple,_Hampi_(04)_(cropped).jpg', by: 'iMahesh', licence: 'CC BY-SA 4.0' },
  Korean: { place: 'Gwanghwamun, Seoul', image: 'https://upload.wikimedia.org/wikipedia/commons/thumb/6/63/%EA%B4%91%ED%99%94%EB%AC%B8_%EC%9B%94%EB%8C%80.jpg/960px-%EA%B4%91%ED%99%94%EB%AC%B8_%EC%9B%94%EB%8C%80.jpg', file: '광화문_월대.jpg', by: 'Seoul Tourism Archive', licence: 'KOGL Type 1' },
  Spanish: { place: 'Sagrada Família, Barcelona', image: 'https://upload.wikimedia.org/wikipedia/commons/thumb/2/23/Fachada_de_la_Sagrada_Familia_-_2026_-_a.jpg/960px-Fachada_de_la_Sagrada_Familia_-_2026_-_a.jpg', file: 'Fachada_de_la_Sagrada_Familia_-_2026_-_a.jpg', by: 'ProtoplasmaKid', licence: 'CC BY 4.0' },
  Japanese: { place: 'Mount Fuji', image: 'https://upload.wikimedia.org/wikipedia/commons/thumb/f/f8/View_of_Mount_Fuji_from_%C5%8Cwakudani_20211202.jpg/960px-View_of_Mount_Fuji_from_%C5%8Cwakudani_20211202.jpg', file: 'View_of_Mount_Fuji_from_Ōwakudani_20211202.jpg', by: 'Suicasmo', licence: 'CC BY-SA 4.0' },
};


/** The newest films of a language, from Reviews, to say what's being talked about. */
const postersOf = (language: string): ReviewItem[] => app.reviews.items
  .filter((item) => item.category === 'Movies' && !item.isSample && isUnder(item, language))
  .sort((a, b) => b.releaseDate.localeCompare(a.releaseDate)).slice(0, 3);

export function CineChat() {
  const insets = useSafeAreaInsets();
  const barSpace = useContext(TabBarSpace);
  const { width } = useScreenSize();
  const counts = useRoomCounts();
  const [room, setRoom] = useState<string>();
  const [chat, setChat] = useState<PrivateChat>();
  const [reading, setReading] = useState<'privacy' | 'rules'>();
  const [showsCredits, setShowsCredits] = useState(false);
  const inbox = app.liveInbox;
  // Dating matches show on the Dating page, not here.
  const movieChats = inbox?.chats.filter((one) => one.room !== 'dating') ?? [];
  // The room photos load ahead, so the tiles show them at once.
  useEffect(() => { void Image.prefetch(Object.values(places).map((one) => one.image), 'memory-disk').catch(() => {}); }, []);
  // Their own country's languages and English show; another country's rooms show when it's picked above the rooms.
  // The country picked above the rooms, else the person's own. Picking another shows that country's rooms.
  const [country, setCountry] = useState(countryOfPerson);
  const [isPickingCountry, setPickingCountry] = useState(false);
  // Only the picked country's own rooms, and English.
  const { first: rooms } = roomsFor(country);
  const countryName = talkCountries.find((one) => one.id === country)?.name;
  const spotlight = useSpotlight(rooms.map(languageOfRoom));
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
        <View style={[styles.row, { gap: 6, marginLeft: -10, marginTop: -10 }]}>
          <Pressable role="button" accessibilityLabel={t('Back')} hitSlop={8} onPress={() => app.set({ livePage: undefined })} style={[styles.center, { width: 44, height: 44 }]}>
            <Icon name="back" size={22} />
          </Pressable>
          <T bold size={22} style={{ flex: 1 }}>{t('Live')}</T>
        </View>

        {/* CineChat's banner, drawn and animated in the app, edge to edge; the words sit below it. */}
        <View style={{ marginHorizontal: -20, marginTop: -8 }}>
          <CineChatBanner people={spotlight.people} languages={rooms.map(languageOfRoom)} />
          <View style={{ paddingHorizontal: 20, paddingTop: 6, gap: 6 }}>
            <View style={[styles.row, { gap: 10 }]}>
              <View style={[styles.center, { width: 38, height: 38, borderRadius: 12, overflow: 'hidden' }]}>
                <Gradient from="#FF375F" to="#BF5AF2" radius={12} />
                <Icon name="film" size={20} color={color.white} />
              </View>
              <T bold size={24} style={{ flex: 1, lineHeight: 30 }}>CineChat</T>
              <View style={[styles.row, { gap: 5, paddingHorizontal: 9, height: 24, borderRadius: 12, backgroundColor: '#00000059' }]}>
                <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: '#30D158' }} />
                <T bold size={11} tone={color.white} style={{ lineHeight: 14 }}>{rooms.length === 1 ? t('1 room') : t('{count} rooms', { count: rooms.length })}</T>
              </View>
            </View>
            <T size={14} tone="#FFFFFFD9" style={{ lineHeight: 20 }}>{t('Talk movies live with fans in your language. Tap someone to see their profile or ask to chat privately.')}</T>
          </View>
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
        {(!!movieChats.length || !!inbox?.outgoing.some((one) => one.status === 'waiting')) && (
          <View style={{ gap: 6 }}>
            <SectionTitle title="Your chats" />
            <View style={{ borderRadius: 20, backgroundColor: '#1C1C1E', borderWidth: 1, borderColor: color.edge, overflow: 'hidden' }}>
              {movieChats.map((one, i) => (
                <Pressable key={one.id} role="button" onPress={() => setChat({ kind: 'chat', id: one.id, withId: one.withId, name: one.name, language: languageOfRoom(one.room) })}
                  style={({ pressed }) => [styles.row, { gap: 12, minHeight: 68, paddingHorizontal: 14, backgroundColor: pressed ? '#2C2C2E' : undefined },
                    i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderColor: color.line }]}>
                  <Avatar name={one.name} size={46} />
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <View style={[styles.row, { gap: 8 }]}>
                      <T bold size={16} numberOfLines={1} style={{ flex: 1 }}>{one.name}</T>
                      <T size={12} tone={color.faint}>{new Date(one.at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</T>
                    </View>
                    <T size={14} tone={color.muted} numberOfLines={1}>{one.last ? `${one.last.isMine ? `${t('You')}: ` : ''}${one.last.kind === 'sticker' ? t('Sticker') : one.last.kind === 'gif' ? t('GIF') : one.last.kind === 'photo' ? `📷 ${t('Photo')}` : one.last.kind === 'video' ? `🎬 ${t('Video')}` : one.last.kind === 'voice' ? `🎤 ${t('Voice message')}` : one.last.text}` : t('Say hi to {name}', { name: one.name })}</T>
                  </View>
                </Pressable>
              ))}
              {inbox?.outgoing.filter((one) => one.status === 'waiting').map((one, i) => (
                <View key={one.id} style={[styles.row, { gap: 12, minHeight: 60, paddingHorizontal: 14, opacity: 0.75 },
                  (i > 0 || movieChats.length > 0) && { borderTopWidth: StyleSheet.hairlineWidth, borderColor: color.line }]}>
                  <Avatar name={one.name} size={40} />
                  <T size={14} tone={color.muted} numberOfLines={1} style={{ flex: 1 }}>{t('Waiting for {name} to accept', { name: one.name })}</T>
                </View>
              ))}
            </View>
          </View>
        )}

        {/* The rooms: a real poster of the language's newest film when Reviews has one, and its own artwork otherwise. */}
        <View style={{ gap: 10 }}>
          <View style={[styles.row, { gap: 10 }]}>
            <View style={{ flex: 1 }}><SectionTitle title="Rooms" /></View>
            {/* Which country's rooms show. Tap to pick another, typing to find it. */}
            <Pressable role="button" accessibilityLabel={t('Rooms for {country}. Tap to pick a country', { country: countryName ?? t('Everywhere') })} onPress={() => setPickingCountry(true)}
              style={({ pressed }) => [styles.row, { gap: 6, paddingLeft: 12, paddingRight: 10, height: 36, borderRadius: 18, borderWidth: 1, borderColor: color.edge, backgroundColor: pressed ? '#2C2C2E' : color.surface }]}>
              <T size={16} style={{ lineHeight: 20 }}>{country ? flagOf(country) : '🌍'}</T>
              <T bold size={14} numberOfLines={1} style={{ maxWidth: 150, lineHeight: 18 }}>{countryName ?? t('Everywhere')}</T>
              <Icon name="down" size={14} color={color.soft} />
            </Pressable>
          </View>
          <View style={[styles.row, { flexWrap: 'wrap', gap: 12 }]}>
            {rooms.map((language) => <RoomTile key={language} language={language} size={tile} online={counts[talkRoomOf(language)]?.online ?? 0} open={() => setRoom(language)} />)}
          </View>
        </View>

        <View style={[styles.row, { gap: 16, justifyContent: 'center' }]}>
          <Pressable role="link" hitSlop={8} onPress={() => setReading('rules')}><T bold size={13} tone={color.soft}>{t('Community rules')}</T></Pressable>
          <Pressable role="link" hitSlop={8} onPress={() => setReading('privacy')}><T bold size={13} tone={color.soft}>{t('Privacy policy')}</T></Pressable>
          <Pressable role="link" hitSlop={8} onPress={() => setShowsCredits(true)}><T bold size={13} tone={color.soft}>{t('Photo credits')}</T></Pressable>
        </View>
      </ScrollView>
      {showsCredits && <PhotoCredits credit={spotlight.credit} close={() => setShowsCredits(false)} />}
      {isPickingCountry && <CountryPicker shown={country} close={() => setPickingCountry(false)} pick={(id) => { setCountry(id); setPickingCountry(false); }} />}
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

/** Where the person is from: the country they picked, else their phone number's, else the phone's own region setting. */
function countryOfPerson() {
  const picked = app.profile?.country ?? countryOf(app.profile?.phone)?.id;
  if (picked) return picked;
  try { return new Intl.Locale(Intl.DateTimeFormat().resolvedOptions().locale).region; } catch { return undefined; }
}

/** A room's tile: a photo of a place where the language is spoken, the language in its own script, who's here, and Join. */
function RoomTile({ language, size, online, open }: { language: string; size: number; online: number; open: () => void }) {
  const { name, from, to } = lookOf(language);
  const place = places[language];
  const [film] = postersOf(language);
  const [failed, setFailed] = useState(false);
  return (
    <Pressable role="button" accessibilityLabel={t('Join {language} CineChat', { language: t(language) })} onPress={open}
      style={({ pressed }) => ({ width: size, height: size * 1.32, borderRadius: 22, overflow: 'hidden', transform: [{ scale: pressed ? 0.97 : 1 }], backgroundColor: '#1C1C1E' })}>
      {/* Until the photo loads, or if it can't, the language's own colors. */}
      <Gradient from={from} to={to} radius={22} />
      {!!place && !failed && (
        <Image source={{ uri: place.image }} style={StyleSheet.absoluteFill} contentFit="cover" cachePolicy="memory-disk" transition={250} priority="high"
          onError={() => setFailed(true)} accessibilityIgnoresInvertColors accessibilityLabel={place.place} />
      )}
      {/* Dark at the top and bottom, so the words read on any photo. */}
      <View aria-hidden style={StyleSheet.absoluteFill}><Gradient from="#00000000" to="#000000F0" radius={0} vertical /></View>
      <View style={{ flex: 1, padding: 12, justifyContent: 'space-between' }}>
        <View style={[styles.row, { alignSelf: 'flex-start', gap: 5, paddingHorizontal: 9, height: 24, borderRadius: 12, backgroundColor: '#000000A6' }]}>
          <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: online ? '#30D158' : '#AEAEB2' }} />
          <T bold size={11} tone={color.white} style={{ lineHeight: 14 }}>{online ? t('{count} here', { count: online }) : t('Be the first')}</T>
        </View>
        <View style={{ gap: 8 }}>
          <View style={{ gap: 1 }}>
            {!!place && (
              <View style={[styles.row, { gap: 3 }]}>
                <Icon name="pin" size={10} color="#FFFFFFB3" />
                <T size={10} tone="#FFFFFFB3" numberOfLines={1} style={{ flex: 1, lineHeight: 14 }}>{place.place}</T>
              </View>
            )}
            {/* Room enough above and below for scripts such as Telugu, so no letter is cut. */}
            <T bold size={21} tone={color.white} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} style={{ lineHeight: 32 }}>{name}</T>
            <T size={12} tone="#FFFFFFD9" numberOfLines={1} style={{ lineHeight: 16 }}>{film ? t('Now talking: {movie}', { movie: film.title }) : t('{language} CineChat', { language: t(language) })}</T>
          </View>
          <View style={[styles.row, { justifyContent: 'center', gap: 6, height: 34, borderRadius: 17, backgroundColor: '#F5F5F7' }]}>
            <T bold size={14} tone="#000000" style={{ lineHeight: 18 }}>{t('Join')}</T>
            <Icon name="next" size={13} color="#000000" />
          </View>
        </View>
      </View>
    </Pressable>
  );
}

/** A list of countries to pick from, with a box on top to type and find one. */
function CountryPicker({ shown, pick, close }: { shown?: string; pick: (id: string) => void; close: () => void }) {
  const [typed, setTyped] = useState('');
  const found = findCountries(typed);
  return (
    <SwipeSheet close={close} avoidsKeyboard style={{ height: '75%' }} header={
      <>
        <T bold size={18} style={{ paddingHorizontal: 18, paddingTop: 6, paddingBottom: 10 }}>{t('Pick a country')}</T>
      <View style={[styles.row, { marginHorizontal: 18, marginBottom: 8, gap: 8, paddingHorizontal: 12, height: 44, borderRadius: 14, backgroundColor: '#2C2C2E' }]}>
        <Icon name="search" size={17} color={color.faint} />
        <TextInput value={typed} onChangeText={setTyped} placeholder={t('Type a country')} placeholderTextColor={color.faint} autoCorrect={false} keyboardAppearance="dark"
          accessibilityLabel={t('Type a country')} returnKeyType="done" onSubmitEditing={() => { if (found[0]) pick(found[0].id); }}
          style={{ flex: 1, fontSize: 16, color: color.white, paddingVertical: 10 }} />
      </View>
      </>
    }>
          <FlatList data={found} keyExtractor={(one) => one.id} keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: 10, paddingBottom: 30 }}
            ListEmptyComponent={<T size={14} tone={color.muted} style={{ padding: 18, textAlign: 'center' }}>{t('No country by that name')}</T>}
            renderItem={({ item }) => {
              const { first } = roomsFor(item.id);
              return (
                <Pressable role="button" onPress={() => pick(item.id)} accessibilityLabel={item.name}
                  style={({ pressed }) => [styles.row, { gap: 12, paddingHorizontal: 10, paddingVertical: 10, borderRadius: 14, backgroundColor: pressed || item.id === shown ? '#2C2C2E' : undefined }]}>
                  <T size={24} style={{ lineHeight: 30 }}>{flagOf(item.id)}</T>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <T bold size={15}>{item.name}</T>
                    <T size={12} tone={color.muted} numberOfLines={1}>{first.map((language) => lookOf(language).name).join(' · ')}</T>
                  </View>
                  {item.id === shown && <Icon name="check" size={18} color={color.bright} />}
                </Pressable>
              );
            }} />
    </SwipeSheet>
  );
}

/** The photographers of the room photos, and their licences, as the licences ask. Tap one for its page on Wikimedia Commons. */
function PhotoCredits({ close, credit }: { close: () => void; credit: string }) {
  return (
    <SwipeSheet close={close} style={{ maxHeight: '70%', paddingBottom: 30 }} header={<T bold size={18} style={{ paddingHorizontal: 18, paddingVertical: 12 }}>{t('Photo credits')}</T>}>
        <ScrollView contentContainerStyle={{ paddingHorizontal: 18, gap: 12 }}>
          {Object.entries(places).map(([language, one]) => (
            <Pressable key={language} role="link" onPress={() => void Linking.openURL(`https://commons.wikimedia.org/wiki/File:${encodeURIComponent(one.file)}`)}>
              <T bold size={14}>{one.place}</T>
              <T size={13} tone={color.muted}>{`${one.by} · ${one.licence} · Wikimedia Commons`}</T>
            </Pressable>
          ))}
          {cinemaPhotos.map((one, i) => (
            <Pressable key={one.page} role="link" onPress={() => void Linking.openURL(one.page)}>
              <T bold size={14}>{t('Film photo {number}', { number: String(i + 1) })}</T>
              <T size={13} tone={color.muted}>{`${one.by} · Unsplash License · Unsplash`}</T>
            </Pressable>
          ))}
          {!!credit && (
            <Pressable role="link" onPress={() => void Linking.openURL('https://www.themoviedb.org')}>
              <T bold size={14}>{t('Cinema spotlight')}</T>
              <T size={13} tone={color.muted}>{t(credit)}</T>
            </Pressable>
          )}
        </ScrollView>
    </SwipeSheet>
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
