// The live screens: connecting with someone in a Live Connect topic, a provider online waiting for calls, a star or
// provider on a group live, and a fan watching one. Who's there comes from Huddle's server; video goes through LiveKit
// in Huddle's own build, and Expo Go shows the person's picture instead.
import * as Haptics from 'expo-haptics';
import { createContext, useContext, useEffect, useRef, useState } from 'react';
import { Keyboard, KeyboardAvoidingView, Platform, Pressable, View } from 'react-native';
import Animated, { Easing, cancelAnimation, useAnimatedStyle, useSharedValue, withDelay, withRepeat, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { app, useApp } from '../appModel.ts';
import { connectTopics, liveFollowID, type ConnectScope, type ConnectTopic, type TalkWith } from '../core/liveConnect.ts';
import { callExtension, skipPack, type LiveWallet } from '../core/livePlans.ts';
import { t } from '../core/language.ts';
import { flagOf } from '../core/movieTalk.ts';
import { Icon, type IconName } from '../ui/icons.tsx';
import { Avatar, T, styles } from '../ui/kit.tsx';
import { LiveVideo, canPlayVideo, type VideoPass } from '../ui/LiveVideo.tsx';
import { SwipeSheet } from '../ui/SwipeSheet.tsx';
import { color } from '../ui/theme.ts';
import { VerifiedBadge } from '../ui/VerifiedBadge.tsx';
import { FollowButton } from './LiveFollow.tsx';
import { LiveProfileSheet, type LivePerson } from './LiveProfile.tsx';
import { LiveLayer } from './LiveChat.tsx';
import { PersonSheet } from './People.tsx';
import { GiftButton, GiftPop, GiftSheet, type GiftPopItem } from './LiveGifts.tsx';
import { Gradient, talkFetch } from './MovieTalk.tsx';
import { homeCountry, topicIcons } from './LiveConnect.tsx';
import { Coin, liveCountry, useLiveWallet } from './LivePlans.tsx';
import { LiveMenu, languageChoices, myLiveLanguages, noteLive } from './LiveReels.tsx';
import { HostPrivateChip, HostPrivateSheet, PrivateBanner, PrivateLock, clockOf, lockOf, payForLive, type PrivateClock, type PrivateView } from './LivePrivate.tsx';
import { EdgeDrag, FilterLayer, HostStage, SongChip, useLiveSong, useStage } from './LiveStage.tsx';
import { PickerSheet } from '../ui/Dropdown.tsx';
import { liveLanguageName } from '../core/liveReels.ts';

/** What the live screen is doing. */
export type LiveCallStart =
  | { kind: 'connect'; topic: ConnectTopic; gender: TalkWith; scope: ConnectScope; country?: string }
  | { kind: 'host'; mode: 'call' | 'group'; topic?: ConnectTopic; title?: string; language?: string; charity?: import('../core/charity.ts').CharityLive }
  | { kind: 'watch'; id: string; name: string; isStar?: boolean; topic?: string };

type Person = { id: string; name: string; bio?: string; topics?: string[]; languages?: string[]; country?: string; kind?: 'star' | 'connect'; knownFor?: string; isOfficial?: boolean };
type Call = { id: string; topic?: ConnectTopic; startedAt: number; endsAt?: number; isProvider: boolean; other: Person; video?: VideoPass; gifts?: GiftPopItem[] };

const topicTitle = (id?: string) => t(connectTopics.find((one) => one.id === id)?.title ?? 'Live');
/** Why a live is reported. */
export const liveReasons = ['Nudity or sexual', 'Hate, bullying or threats', 'Violence or danger', 'Asked for contact details or money', 'Misleading fundraiser', 'Looks under 18', 'Something else'] as const;
const reasons = ['Asked for contact details or money', 'Sexual or flirting', 'Hate, bullying or threats', 'Looks under 18', 'Something else'] as const;

/** Seconds since a time, as 3:07. */
export const clock = (since: number, now: number) => { const seconds = Math.max(0, Math.floor((now - since) / 1000)); return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`; };

export function useNow(isOn: boolean) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!isOn) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [isOn]);
  return now;
}

export function LiveCall() {
  useApp();
  const start = app.liveCall;
  if (!start) return null;
  return start.kind === 'connect' ? <Connecting start={start} /> : start.kind === 'host' ? <Hosting start={start} /> : <Watching start={start} />;
}

const leave = () => app.set({ livePage: start0(), liveCall: undefined });
/** Where the live screen goes back to. */
const start0 = () => (app.liveCall?.kind === 'watch' ? undefined : app.liveCall?.kind === 'host' && app.liveCall.mode === 'group' ? undefined : 'connect');

/** Someone connecting in a topic: looking, then on a call; skip goes to the next person. */
function Connecting({ start }: { start: Extract<LiveCallStart, { kind: 'connect' }> }) {
  const [call, setCall] = useState<Call | null>();
  const [problem, setProblem] = useState<string>();
  const [endedBy, setEndedBy] = useState<string>();
  /** Why the free trial stops them here: it ended, no skips left today, or the call's 5 minutes are up. */
  const [needsPlan, setNeedsPlan] = useState<'trial' | 'skips' | 'time'>();
  const [round, setRound] = useState(0);
  const skipped = useRef<string[]>([]);
  const current = useRef<Call | null>(null);
  const now = useNow(!!call);
  const { wallet, keep } = useLiveWallet();
  const [isExtending, setExtending] = useState(false);
  const [needsCoins, setNeedsCoins] = useState(false);
  /** 10 more skips for coins, when today's free ones are gone. With too few coins, the plans page. */
  const buySkips = async () => {
    try {
      const response = await talkFetch('live/skips', { method: 'POST', body: JSON.stringify({ country: liveCountry() }) });
      const answer = (await response.json()) as { wallet?: LiveWallet };
      if (answer.wallet) keep(answer.wallet);
      if (response.ok) { setNeedsPlan(undefined); void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success); }
      else app.set({ livePage: 'plans', liveCall: undefined });
    } catch { /* the button stays */ }
  };
  /** 10 more minutes on this call, for coins. */
  const extend = async () => {
    const open = current.current;
    if (!open || isExtending) return;
    setExtending(true);
    try {
      const response = await talkFetch('connect/extend', { method: 'POST', body: JSON.stringify({ call: open.id, country: liveCountry() }) });
      const answer = (await response.json()) as { call?: Call; wallet?: LiveWallet };
      if (answer.wallet) keep(answer.wallet);
      if (response.status === 402) { setNeedsCoins(true); void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning); }
      else if (response.ok && answer.call) { current.current = answer.call; setCall(answer.call); setNeedsCoins(false); void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success); }
    } catch { /* the button stays */ }
    setExtending(false);
  };
  /** Looks for the next person. */
  const next = () => { setCall(null); setEndedBy(undefined); setProblem(undefined); setNeedsPlan(undefined); setRound((one) => one + 1); };

  // Looks for someone each round; waits 4 seconds between tries while no one's free.
  useEffect(() => {
    let isDone = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const find = async () => {
      try {
        const response = await talkFetch('connect/find', { method: 'POST', body: JSON.stringify({ ...start, country: start.country ?? liveCountry(), skipped: skipped.current }) });
        const answer = (await response.json()) as { call: Call | null; error?: string };
        if (isDone) return;
        if (answer.error === 'needs-plan') { setNeedsPlan('trial'); return; }
        if (!response.ok) { setProblem(answer.error === 'blocked' ? t('You can’t connect right now because of a report.') : answer.error ?? t('Something went wrong. Try again.')); return; }
        if (answer.call) { current.current = answer.call; setCall(answer.call); void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success); }
        else timer = setTimeout(() => void find(), 4000);
      } catch { if (!isDone) timer = setTimeout(() => void find(), 4000); }
    };
    void find();
    return () => { isDone = true; clearTimeout(timer); };
  }, [round, start]);

  // While on a call, notices when the other person leaves.
  useEffect(() => {
    if (!call) return;
    let isDone = false;
    const timer = setInterval(async () => {
      try {
        const answer = (await (await talkFetch('connect/call')).json()) as { call: Call | null; ended?: { id: string; how: string } | null };
        if (!isDone && answer.call?.id !== call.id) {
          current.current = null; setCall(null);
          if (answer.ended?.id === call.id && answer.ended.how === 'time' && !call.isProvider) setNeedsPlan('time'); else setEndedBy(call.other.name);
        }
      } catch { /* looked at again soon */ }
    }, 3000);
    return () => { isDone = true; clearInterval(timer); };
  }, [call]);

  // Leaving the screen ends the call.
  useEffect(() => () => {
    const open = current.current;
    if (open) void talkFetch('connect/leave', { method: 'POST', body: JSON.stringify({ call: open.id, how: 'end' }) }).catch(() => {});
  }, []);

  const end = async (how: 'skip' | 'end' | 'block' | 'report', why?: string) => {
    const open = current.current;
    if (open) {
      const response = await talkFetch('connect/leave', { method: 'POST', body: JSON.stringify({ call: open.id, how, why, country: liveCountry() }) }).catch(() => undefined);
      // Out of free skips: the call stays on, and the plans are offered.
      if (response?.status === 402) { setNeedsPlan('skips'); return; }
      skipped.current = [...skipped.current, open.other.id].slice(-50);
    }
    current.current = null;
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    if (how === 'skip') next();
    else if (how === 'end') leave();
    else { setCall(null); setEndedBy(undefined); setProblem(how === 'report' ? t('Reported and blocked. Huddle will look at it.') : t('Blocked. You won’t meet them again.')); }
  };

  if (needsPlan && !(needsPlan === 'skips' && call)) {
    return (
      <Stage tone="#14233F">
        <Message icon="sparkle" title={needsPlan === 'trial' ? t('Your free trial has ended') : t('Your call time is up')}
          note={needsPlan === 'trial' ? t('Live Connect Plus gives unlimited skips and calls with no time limit.')
            : t('Next time, tap +{minutes} min near the end to keep talking for {coins} coins. With Plus, calls have no time limit.', { minutes: String(callExtension.minutes), coins: String(callExtension.coins) })}
          action={t('See plans')} onAction={() => app.set({ livePage: 'plans', liveCall: undefined })} />
      </Stage>
    );
  }
  if (problem || endedBy) {
    return (
      <Stage tone="#1A1B22">
        <Message icon={problem ? 'flag' : 'hangUp'} title={problem ?? t('{name} left the call', { name: endedBy ?? '' })}
          action={t('Next person')} onAction={next} />
      </Stage>
    );
  }
  if (!call) {
    return (
      <Stage tone="#14151C">
        <Searching icon={topicIcons[start.topic]} title={t('Finding someone in {topic}', { topic: topicTitle(start.topic) })}
          note={start.scope === 'world' ? t('Worldwide') : start.country ? `${flagOf(start.country)} ${t('My country')}` : t('My country')} />
        <BottomBar><Round icon="close" label={t('Cancel')} onPress={leave} /></BottomBar>
      </Stage>
    );
  }
  return <OnCall call={call} now={now} coins={wallet?.coins} onExtend={() => void extend()} needsCoins={needsCoins} onBuySkips={() => void buySkips()} canSkip outOfSkips={needsPlan === 'skips'} onPlans={() => app.set({ livePage: 'plans', liveCall: undefined })} onSkip={() => void end('skip')} onEnd={() => void end('end')} onReport={(why) => void end('report', why)} onBlock={() => void end('block')} />;
}

/** A provider online for calls, or a star or provider on a group live. */
function Hosting({ start }: { start: Extract<LiveCallStart, { kind: 'host' }> }) {
  const [online, setOnline] = useState<{ id?: string; mode: 'call' | 'group'; topic?: ConnectTopic; startedAt: number; title?: string }>();
  const [call, setCall] = useState<Call | null>(null);
  const [video, setVideo] = useState<VideoPass | null>(null);
  const [problem, setProblem] = useState<string>();
  const [endedBy, setEndedBy] = useState<string>();
  const [pops, setPops] = useState<GiftPopItem[]>([]);
  const current = useRef<Call | null>(null);
  const now = useNow(true);
  // A private live: when it goes private, the price, and who paid.
  const [lock, setLock] = useState<PrivateClock | null>(null);
  const [showsPrivate, setShowsPrivate] = useState(false);
  // The live's language, changed from the top during the live; the server hears it at once.
  const [language, setLanguage] = useState(start.language);
  const [isPickingLanguage, setPickingLanguage] = useState(false);
  const languageNow = useRef(start.language);
  const checkInNow = useRef<() => void>(() => {});
  const changeLanguage = (next: string) => { languageNow.current = next; setLanguage(next); setPickingLanguage(false); checkInNow.current(); };

  useEffect(() => {
    let isDone = false;
    const checkIn = async () => {
      try {
        const response = await talkFetch('live/online', { method: 'POST', body: JSON.stringify({ mode: start.mode, topic: start.topic, title: start.title, charity: start.charity, country: homeCountry(), language: languageNow.current }) });
        const answer = (await response.json()) as { online?: typeof online & { private?: PrivateView | null }; video?: VideoPass | null; error?: string };
        if (isDone) return;
        if (!response.ok) { setProblem(answer.error ?? t('Something went wrong. Try again.')); return; }
        setOnline(answer.online); setVideo(answer.video ?? null); setLock(clockOf(answer.online?.private));
      } catch { /* tried again soon */ }
    };
    const look = async () => {
      if (start.mode !== 'call') return;
      try {
        const answer = (await (await talkFetch('connect/call')).json()) as { call: Call | null };
        if (isDone) return;
        const was = current.current;
        if (answer.call && answer.call.id !== was?.id) { current.current = answer.call; setCall(answer.call); setEndedBy(undefined); void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success); }
        else if (answer.call && (answer.call.gifts?.length ?? 0) !== (was?.gifts?.length ?? 0)) { current.current = answer.call; setCall(answer.call); }
        else if (!answer.call && was) { current.current = null; setCall(null); setEndedBy(was.other.name); }
      } catch { /* looked at again soon */ }
    };
    void checkIn();
    checkInNow.current = () => void checkIn();
    const pings = setInterval(() => void checkIn(), 20_000);
    const looks = setInterval(() => void look(), 3000);
    return () => {
      isDone = true; clearInterval(pings); clearInterval(looks);
      void talkFetch('live/offline', { method: 'POST', body: '{}' }).catch(() => {});
    };
  }, [start]);

  const end = async (how: 'end' | 'block' | 'report', why?: string) => {
    const open = current.current;
    current.current = null;
    setCall(null);
    if (open) await talkFetch('connect/leave', { method: 'POST', body: JSON.stringify({ call: open.id, how, why }) }).catch(() => {});
    setEndedBy(undefined);
  };

  if (problem) return <Stage tone="#1A1B22"><Message icon="flag" title={problem} action={t('Close')} onAction={leave} /></Stage>;
  if (call) return <OnCall call={call} now={now} onEnd={() => void end('end')} onReport={(why) => void end('report', why)} onBlock={() => void end('block')} />;

  const isGroup = start.mode === 'group';
  const me = app.profile?.name ?? '';
  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
    <Stage tone={isGroup ? '#2A0E14' : '#0E1A16'}>
      {isGroup ? (
        <View style={{ flex: 1 }}>
          <LiveVideo pass={video} sends isSolo fallback={<Spotlight name={me} />} />
          {!!online?.id && <HostStage />}
          <TopBar>
            <LiveTag since={online?.startedAt} now={now} />
            <Pressable role="button" accessibilityLabel={t('Change the language of your live')} onPress={() => { void Haptics.selectionAsync(); setPickingLanguage(true); }}>
              <Glass><Icon name="globe" size={13} color={color.white} /><T bold size={13}>{t(liveLanguageName(language) ?? 'Language')}</T><Icon name="down" size={11} color={color.white} /></Glass>
            </Pressable>
            {!!online?.id && <HostPrivateChip lock={lock} now={now} open={() => setShowsPrivate(true)} />}
          </TopBar>
        </View>
      ) : (
        <Searching icon={start.topic ? topicIcons[start.topic] : 'video'} isOnline
          title={endedBy ? t('{name} left the call', { name: endedBy }) : t('You’re online in {topic}', { topic: topicTitle(online?.topic ?? start.topic) })}
          note={online ? t('Online for {time} · people can call you now', { time: clock(online.startedAt, now) }) : t('Going online…')} />
      )}
      {/* On a live, the host reads and answers comments, and pins or hides them. */}
      {isGroup && online?.id ? (
        <LiveLayer hostId={online.id} onGift={(item) => setPops((before) => [...before, item])}>
          <View style={[styles.row, { justifyContent: 'center', marginTop: 8 }]}>
            <Round icon="hangUp" label={t('End live')} isRed onPress={leave} />
          </View>
        </LiveLayer>
      ) : (
        <BottomBar column={isGroup}>
          <View style={[styles.row, { justifyContent: 'center' }]}>
            <Round icon="hangUp" label={isGroup ? t('End live') : t('Go offline')} isRed onPress={leave} />
          </View>
        </BottomBar>
      )}
      {!canPlayVideo() && <VideoNote isLower={isGroup} />}
      {pops[0] && <GiftPop key={pops[0].id} item={pops[0]} onDone={() => setPops((before) => before.slice(1))} />}
      {showsPrivate && <HostPrivateSheet lock={lock} now={now} isCharity={!!start.charity} close={() => setShowsPrivate(false)} keep={setLock} />}
      {isPickingLanguage && <PickerSheet title={t('Language of your live')} choices={languageChoices(myLiveLanguages())} picked={language} pick={changeLanguage} close={() => setPickingLanguage(false)} searchLabel={t('Search languages')} />}
    </Stage>
    </KeyboardAvoidingView>
  );
}

/** In the Reels feed, how much room the feed's own bar takes at the bottom, so the chat sits above it. */
export const FeedBottom = createContext(0);

/** A fan watching a group live: the host's video, with nobody else on camera. In Reels (`inFeed`), one page of the feed. */
export function Watching({ start, inFeed }: { start: Extract<LiveCallStart, { kind: 'watch' }>; inFeed?: boolean }) {
  const insets = useSafeAreaInsets();
  const [live, setLive] = useState<{ title?: string; viewers: number; startedAt: number; topic?: string; isVerified?: boolean }>();
  const [profile, setProfile] = useState<Partial<LivePerson> & { isOfficial?: boolean }>();
  const [showsProfile, setShowsProfile] = useState(false);
  const [pops, setPops] = useState<GiftPopItem[]>([]);
  const [video, setVideo] = useState<VideoPass | null>(null);
  const [problem, setProblem] = useState<string>();
  const now = useNow(true);
  const [showsMenu, setShowsMenu] = useState(false);
  // A private live: the countdown, the free preview, or blurred until paid.
  const [lock, setLock] = useState<PrivateClock | null>(null);
  const lockState = lockOf(lock, now);
  const isLocked = lockState === 'locked';
  const { wallet } = useLiveWallet();
  const pay = () => void payForLive(start.id, setLock);
  // The host's song, played on this phone in step with the host, and the filter over the video.
  const { stage, offset } = useStage(start.id);
  const [isSongMuted, setSongMuted] = useState(false);
  useLiveSong(stage, offset, isSongMuted || isLocked);
  // What this person likes, for Reels: a live left within 10 seconds is a skip, a longer one a watch, a follow more.
  const topicNow = useRef(start.topic);
  useEffect(() => { if (live?.topic) topicNow.current = live.topic; }, [live?.topic]);
  useEffect(() => {
    const since = Date.now();
    const wasFollowing = app.follows.includes(liveFollowID(start.id));
    return () => {
      noteLive(topicNow.current, Date.now() - since < 10_000 ? 'skip' : 'watch');
      if (!wasFollowing && app.follows.includes(liveFollowID(start.id))) noteLive(topicNow.current, 'follow');
    };
  }, [start.id]);
  useEffect(() => {
    let isDone = false;
    const look = async () => {
      try {
        const response = await talkFetch(`live/watch/${encodeURIComponent(start.id)}`, { method: 'POST', body: '{}' });
        const answer = (await response.json()) as { live?: typeof live; profile?: typeof profile; video?: VideoPass | null; private?: PrivateView | null; error?: string };
        if (isDone) return;
        if (!response.ok) { setProblem(answer.error ?? t('This live has ended.')); return; }
        setLive(answer.live); setProfile(answer.profile ?? undefined); setVideo((before) => before ?? answer.video ?? null); setLock(clockOf(answer.private));
      } catch { /* tried again soon */ }
    };
    void look();
    // Every 10 seconds, so a live that goes private or public again shows soon.
    const timer = setInterval(() => void look(), 10_000);
    return () => { isDone = true; clearInterval(timer); };
  }, [start]);

  if (problem && inFeed) return <Stage tone="#1A1B22"><View style={[styles.center, { flex: 1, gap: 8 }]}><Icon name="live" size={28} color={color.muted} /><T bold size={16}>{problem}</T><T size={13} tone={color.muted}>{t('Swipe up for the next live')}</T></View></Stage>;
  if (problem) return <Stage tone="#1A1B22"><Message icon="live" title={problem} action={t('Close')} onAction={leave} /></Stage>;
  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
    <Stage tone="#2A0E14">
      {/* Blurred and not downloaded while locked: only the host's picture shows under the blur. */}
      {isLocked ? <Spotlight name={start.name} /> : <LiveVideo pass={video} sends={false} fallback={<Spotlight name={start.name} />} />}
      <FilterLayer filter={stage?.filter} />
      {lock && !isLocked && (
        <View style={{ position: 'absolute', left: 16, right: 16, top: insets.top + 56 }}>
          <PrivateBanner lock={lock} now={now} hostId={start.id} name={start.name} pay={pay} />
        </View>
      )}
      {/* The song: drag it anywhere, or to an edge to tuck it away. */}
      {!!stage?.song && stage.isOn && !isLocked && (
        <EdgeDrag left={16} top={insets.top + (lockState === 'countdown' && !lock?.isPaid && !lock?.isFree ? 196 : lockState === 'preview' ? 196 : lockState === 'none' ? 56 : 96)} width={200}>
          <SongChip stage={stage} offset={offset} isMuted={isSongMuted} toggle={() => setSongMuted((before) => !before)} />
        </EdgeDrag>
      )}
      <TopBar>
        <LiveTag since={live?.startedAt} now={now} />
        <Glass><Icon name="person" size={13} color={color.white} /><T bold size={13}>{t('{count} watching', { count: String(live?.viewers ?? 1) })}</T></Glass>
        <Pressable role="button" accessibilityLabel={t('More')} hitSlop={8} onPress={() => setShowsMenu(true)}>
          <Glass><Icon name="moreVertical" size={15} color={color.white} /></Glass>
        </Pressable>
      </TopBar>
      {isLocked && lock && <PrivateLock lock={lock} hostId={start.id} name={start.name} coins={wallet?.coins} pay={pay} inFeed={inFeed} leave={leave} />}
      {!isLocked && <LiveLayer hostId={start.id} hostName={start.name} canGift onGift={(item) => setPops((before) => [...before, item])}>
        <View style={[styles.row, { gap: 12, marginTop: 10 }]}>
        {/* Tap who's live to see their profile. */}
        <Pressable role="button" accessibilityLabel={t('See {name}’s profile', { name: start.name })} onPress={() => setShowsProfile(true)} style={{ flex: 1, gap: 2 }}>
          <View style={[styles.row, { gap: 6 }]}>
            <T bold size={20} numberOfLines={1} style={{ flexShrink: 1 }}>{start.name}</T>
            {start.isStar && <VerifiedBadge size={20} />}
            <Icon name="next" size={14} color="#FFFFFF99" />
          </View>
          {!!live?.title && <T size={13} tone="#FFFFFFCC" numberOfLines={2}>{live.title}</T>}
        </Pressable>
        <FollowButton id={start.id} name={start.name} />
        {!inFeed && <Round icon="close" label={t('Leave')} onPress={leave} />}
        </View>
      </LiveLayer>}
      {!canPlayVideo() && <VideoNote isLower />}
      {pops[0] && <GiftPop key={pops[0].id} item={pops[0]} onDone={() => setPops((before) => before.slice(1))} />}
      {showsProfile && (
        <LiveProfileSheet now={now} reasons={liveReasons} close={() => setShowsProfile(false)}
          person={{ ...profile, id: start.id, name: profile?.name ?? start.name, isVerified: start.isStar || live?.isVerified, kind: profile?.kind ?? (start.isStar ? 'star' : 'creator') }}
          live={{ kind: 'live', title: live?.title, topic: live?.topic, startedAt: live?.startedAt, viewers: live?.viewers }}
          onReport={(why) => void talkFetch(`live/report/${encodeURIComponent(start.id)}`, { method: 'POST', body: JSON.stringify({ why }) }).catch(() => {}).finally(leave)}
          onBlock={() => void talkFetch(`live/block/${encodeURIComponent(start.id)}`, { method: 'POST', body: '{}' }).catch(() => {}).finally(leave)} />
      )}
      {showsMenu && <LiveMenu live={{ id: start.id, name: start.name, title: live?.title ?? '', viewers: live?.viewers ?? 0, startedAt: live?.startedAt ?? 0 }} close={() => setShowsMenu(false)} onDone={leave} />}
    </Stage>
    </KeyboardAvoidingView>
  );
}

/** A call: the other person's video full screen, who they are on top, and the buttons at the bottom. */
function OnCall({ call, now, coins, onExtend, needsCoins, onBuySkips, canSkip, outOfSkips, onPlans, onSkip, onEnd, onReport, onBlock }: { call: Call; now: number; coins?: number; onExtend?: () => void; needsCoins?: boolean; onBuySkips?: () => void; canSkip?: boolean; outOfSkips?: boolean; onPlans?: () => void; onSkip?: () => void; onEnd: () => void; onReport: (why: string) => void; onBlock: () => void }) {
  const [isReporting, setReporting] = useState(false);
  const [showsProfile, setShowsProfile] = useState(false);
  const [isGifting, setGifting] = useState(false);
  const other = call.other;
  // Gifts sent on this call pop up for both; the ones already seen don't again.
  const [pops, setPops] = useState<GiftPopItem[]>([]);
  const seenGifts = useRef<Set<string> | null>(null);
  useEffect(() => {
    const ids = (call.gifts ?? []).map((one) => one.id);
    if (!seenGifts.current) { seenGifts.current = new Set(ids); return; }
    const fresh = (call.gifts ?? []).filter((one) => !seenGifts.current!.has(one.id));
    for (const one of fresh) seenGifts.current.add(one.id);
    if (fresh.length) setPops((before) => [...before, ...fresh]);
  }, [call.gifts]);
  return (
    <Stage tone="#101119">
      <LiveVideo pass={call.video} sends fallback={<Spotlight name={other.name} />} />
      <TopBar>
        <Glass>
          <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: '#3DD68C' }} />
          <T bold size={13} style={{ fontVariant: ['tabular-nums'] }}>{clock(call.startedAt, now)}</T>
        </Glass>
        {!!call.topic && <Glass><Icon name={topicIcons[call.topic]} size={13} color={color.white} /><T bold size={13}>{topicTitle(call.topic)}</T></Glass>}
        {!call.isProvider && !!call.endsAt && (
          <Glass><Icon name="sparkle" size={12} color={call.endsAt - now < 60_000 ? '#F5C451' : color.white} /><T bold size={13} tone={call.endsAt - now < 60_000 ? '#F5C451' : color.white} style={{ fontVariant: ['tabular-nums'] }}>{t('{time} left', { time: clock(now, call.endsAt) })}</T></Glass>
        )}
      </TopBar>
      <BottomBar column>
        <View style={[styles.row, { gap: 12 }]}>
          <Pressable role="button" accessibilityLabel={t('See {name}’s profile', { name: other.name })} onPress={() => setShowsProfile(true)} style={{ flex: 1, minWidth: 0, gap: 2 }}>
            <View style={[styles.row, { gap: 6 }]}>
              <T bold size={22} numberOfLines={1} style={{ flexShrink: 1 }}>{other.name}</T>
              {other.isOfficial && <VerifiedBadge size={20} />}
              {!!other.country && <T size={16}>{flagOf(other.country)}</T>}
              <Icon name="next" size={14} color="#FFFFFF99" />
            </View>
            <T size={13} tone="#FFFFFFB3" numberOfLines={2}>
              {call.isProvider ? t('Connected with you in {topic}', { topic: topicTitle(call.topic) }) : other.bio ?? (other.languages ?? []).join(' · ')}
            </T>
          </Pressable>
          {!call.isProvider && <GiftButton onPress={() => setGifting(true)} />}
          {!call.isProvider && <FollowButton id={other.id} name={other.name} />}
        </View>
        {/* Near the end of a call with a time limit: keep talking for coins. */}
        {!!onExtend && !!call.endsAt && call.endsAt - now < 2 * 60_000 && (
          <Pressable role="button" onPress={needsCoins ? onPlans : onExtend}
            style={({ pressed }) => [styles.row, { gap: 10, marginTop: 8, paddingVertical: 10, paddingHorizontal: 12, borderRadius: 16, backgroundColor: pressed ? '#F5C45133' : '#F5C4511F', borderWidth: 1, borderColor: '#F5C45166' }]}>
            <Coin size={22} />
            <View style={{ flex: 1 }}>
              <T bold size={14} tone="#F5C451">{needsCoins ? ((coins ?? 0) > 0 ? t('Not enough coins') : t('Your coins have run out')) : t('Keep talking: +{minutes} min', { minutes: String(callExtension.minutes) })}</T>
              <T size={12} tone="#FFFFFFB3">{needsCoins ? t('Tap to buy coins, or get Plus for no time limit') : t('{coins} coins · you have {count}', { coins: String(callExtension.coins), count: String(coins ?? 0) })}</T>
            </View>
            <Icon name={needsCoins ? 'next' : 'plus'} size={16} color="#F5C451" />
          </Pressable>
        )}
        {outOfSkips && (
          <Pressable role="button" onPress={(coins ?? 0) >= skipPack.coins ? onBuySkips : onPlans}
            style={({ pressed }) => [styles.row, { gap: 10, marginTop: 8, paddingVertical: 10, paddingHorizontal: 12, borderRadius: 16, backgroundColor: pressed ? '#F5C45133' : '#F5C4511F', borderWidth: 1, borderColor: '#F5C45166' }]}>
            <Coin size={22} />
            <View style={{ flex: 1 }}>
              <T bold size={14} tone="#F5C451">{t('No free skips left today')}</T>
              <T size={12} tone="#FFFFFFB3">{(coins ?? 0) >= skipPack.coins ? t('Get {skips} skips for {coins} coins · you have {count}', { skips: String(skipPack.skips), coins: String(skipPack.coins), count: String(coins ?? 0) }) : t('Get coins for more skips, or Plus for unlimited')}</T>
            </View>
            <Icon name={(coins ?? 0) >= skipPack.coins ? 'plus' : 'next'} size={16} color="#F5C451" />
          </Pressable>
        )}
        <View style={[styles.row, { justifyContent: 'space-evenly', marginTop: 10 }]}>
          <Round icon="flag" label={t('Report')} onPress={() => setReporting(true)} />
          <Round icon="hangUp" label={t('End')} isRed isBig onPress={onEnd} />
          {canSkip ? <Round icon="next" label={t('Skip')} isWhite onPress={onSkip} /> : <Round icon="eyeOff" label={t('Block')} onPress={onBlock} />}
        </View>
      </BottomBar>
      {!canPlayVideo() && <VideoNote />}
      {pops[0] && <GiftPop key={pops[0].id} item={pops[0]} onDone={() => setPops((before) => before.slice(1))} />}
      {isGifting && <GiftSheet to={other.id} name={other.name} close={() => setGifting(false)} onSent={(gift) => setPops((before) => [...before, { id: `mine-${gift}-${before.length}-${seenGifts.current?.size ?? 0}`, name: t('You'), gift }])} />}
      {/* The provider sees the caller's own public profile, and can follow them back. */}
      {showsProfile && call.isProvider && <PersonSheet id={other.id} name={other.name} close={() => setShowsProfile(false)} note={t('Report or block ends the call.')} />}
      {showsProfile && !call.isProvider && (
        <LiveProfileSheet now={now} reasons={reasons} canFollow={!call.isProvider} close={() => setShowsProfile(false)}
          person={{ ...other, isVerified: other.isOfficial }} live={{ kind: 'call', topic: call.topic, startedAt: call.startedAt }} onReport={onReport} onBlock={onBlock} />
      )}
      {isReporting && (
        <SwipeSheet close={() => setReporting(false)} header={
          <View style={{ paddingHorizontal: 18, paddingTop: 6, paddingBottom: 10, gap: 4 }}>
            <T bold size={18}>{t('Report {name}', { name: other.name })}</T>
            <T size={13} tone={color.muted}>{t('The call ends and you won’t meet them again. Huddle looks at every report.')}</T>
          </View>
        }>
          <View style={{ paddingHorizontal: 14, paddingBottom: 24, gap: 8 }}>
            {reasons.map((reason) => (
              <Pressable key={reason} role="button" onPress={() => { setReporting(false); onReport(reason); }}
                style={({ pressed }) => [styles.row, { gap: 12, minHeight: 52, paddingHorizontal: 14, borderRadius: 16, borderWidth: 1, borderColor: color.edge, backgroundColor: pressed ? '#1C1D21' : color.card }]}>
                <Icon name="flag" size={16} color={color.dangerText} />
                <T bold size={15} style={{ flex: 1 }}>{t(reason)}</T>
                <Icon name="next" size={16} color={color.faint} />
              </Pressable>
            ))}
            <Pressable role="button" onPress={() => { setReporting(false); onBlock(); }} style={[styles.center, { height: 48 }]}>
              <T bold size={15} tone={color.soft}>{t('Just block, don’t report')}</T>
            </Pressable>
          </View>
        </SwipeSheet>
      )}
    </Stage>
  );
}

/** The live screen's background: black with a soft glow of colour from the top. */
export function Stage({ tone, children }: { tone: string; children: React.ReactNode }) {
  return (
    // Tapping anywhere that isn't a button puts the keyboard away.
    <Pressable accessible={false} onPress={Keyboard.dismiss} style={{ flex: 1, backgroundColor: '#000' }}>
      <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: 0, height: '70%' }}>
        <Gradient vertical from={tone} to="#00000000" radius={0} />
      </View>
      {children}
    </Pressable>
  );
}

/** The person's picture, big and glowing, where their video would be. */
export function Spotlight({ name }: { name: string }) {
  return (
    <View style={[styles.center, { flex: 1 }]}>
      <View style={{ padding: 6, borderRadius: 999, borderWidth: 1, borderColor: '#FFFFFF26' }}>
        <View style={{ padding: 6, borderRadius: 999, borderWidth: 1, borderColor: '#FFFFFF40' }}>
          <Avatar name={name || '?'} size={148} />
        </View>
      </View>
    </View>
  );
}

/** Rings pulsing out from the topic's icon while looking for someone, or while online waiting. */
export function Searching({ icon, title, note, isOnline }: { icon: IconName; title: string; note: string; isOnline?: boolean }) {
  return (
    <View style={[styles.center, { flex: 1, gap: 30, paddingHorizontal: 28 }]}>
      <View style={[styles.center, { width: 260, height: 260 }]}>
        {[0, 1, 2].map((ring) => <Ring key={ring} delay={ring * 700} tint={isOnline ? '#3DD68C' : '#F5F5F7'} />)}
        <View style={[styles.center, { width: 96, height: 96, borderRadius: 48, backgroundColor: isOnline ? '#3DD68C' : '#F5F5F7' }]}>
          <Icon name={icon} size={38} color="#000000" />
        </View>
      </View>
      <View style={{ gap: 8, alignItems: 'center' }}>
        <T bold size={24} style={{ textAlign: 'center', lineHeight: 30 }}>{title}</T>
        <T size={14} tone={color.muted} style={{ textAlign: 'center' }}>{note}</T>
      </View>
    </View>
  );
}

function Ring({ delay, tint }: { delay: number; tint: string }) {
  const grow = useSharedValue(0);
  useEffect(() => {
    grow.value = withDelay(delay, withRepeat(withTiming(1, { duration: 2100, easing: Easing.out(Easing.quad) }), -1, false));
    return () => cancelAnimation(grow);
  }, [delay, grow]);
  const look = useAnimatedStyle(() => ({ opacity: 0.5 * (1 - grow.value), transform: [{ scale: 0.4 + grow.value * 0.75 }] }));
  return <Animated.View pointerEvents="none" style={[{ position: 'absolute', width: 260, height: 260, borderRadius: 130, borderWidth: 2, borderColor: tint }, look]} />;
}

export function Message({ icon, title, note, action, onAction, onDone = leave }: { icon: IconName; title: string; note?: string; action: string; onAction: () => void; onDone?: () => void }) {
  return (
    <View style={[styles.center, { flex: 1, gap: 22, paddingHorizontal: 32 }]}>
      <View style={[styles.center, { width: 84, height: 84, borderRadius: 28, backgroundColor: '#FFFFFF14', borderWidth: 1, borderColor: '#FFFFFF26' }]}>
        <Icon name={icon} size={34} color={color.white} />
      </View>
      <View style={{ gap: 8 }}>
        <T bold size={22} style={{ textAlign: 'center', lineHeight: 28 }}>{title}</T>
        {!!note && <T size={14} tone={color.muted} style={{ textAlign: 'center', lineHeight: 20 }}>{note}</T>}
      </View>
      <View style={[styles.row, { gap: 10 }]}>
        <Pressable role="button" onPress={onDone} style={({ pressed }) => [styles.center, { height: 50, paddingHorizontal: 24, borderRadius: 25, borderWidth: 1, borderColor: '#FFFFFF33', backgroundColor: pressed ? '#FFFFFF1A' : 'transparent' }]}>
          <T bold size={15}>{t('Done')}</T>
        </Pressable>
        <Pressable role="button" onPress={onAction} style={({ pressed }) => [styles.center, { height: 50, paddingHorizontal: 26, borderRadius: 25, backgroundColor: pressed ? '#C7C7CC' : '#F5F5F7' }]}>
          <T bold size={15} tone="#000000">{action}</T>
        </Pressable>
      </View>
    </View>
  );
}

export function TopBar({ children }: { children: React.ReactNode }) {
  const insets = useSafeAreaInsets();
  return <View pointerEvents="box-none" style={[styles.row, { position: 'absolute', left: 16, right: 16, top: insets.top + 10, gap: 8 }]}>{children}</View>;
}

/** The bottom of the live screen, over a fade to black so the words read over any video. */
export function BottomBar({ children, column }: { children: React.ReactNode; column?: boolean }) {
  const insets = useSafeAreaInsets();
  const feedBottom = useContext(FeedBottom);
  return (
    <View pointerEvents="box-none" style={{ position: 'absolute', left: 0, right: 0, bottom: 0 }}>
      <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: -80, bottom: 0 }}>
        <Gradient vertical from="#00000000" to="#000000E6" radius={0} />
      </View>
      <View style={[column ? { gap: 4 } : [styles.row, { gap: 12, justifyContent: 'center' }], { paddingHorizontal: 20, paddingBottom: (feedBottom || insets.bottom) + 14, paddingTop: 8 }]}>{children}</View>
    </View>
  );
}

export function Glass({ children }: { children: React.ReactNode }) {
  return <View style={[styles.row, { gap: 6, height: 32, paddingHorizontal: 12, borderRadius: 16, backgroundColor: '#00000073', borderWidth: 1, borderColor: '#FFFFFF26' }]}>{children}</View>;
}

function LiveTag({ since, now }: { since?: number; now: number }) {
  return (
    <View style={[styles.row, { gap: 6, height: 32, paddingHorizontal: 12, borderRadius: 16, backgroundColor: '#E5484D' }]}>
      <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: color.white }} />
      <T bold size={13} style={{ letterSpacing: 0.4, fontVariant: ['tabular-nums'] }}>{since ? `${t('LIVE')} · ${clock(since, now)}` : t('LIVE')}</T>
    </View>
  );
}

/** A round call button with its label under it. */
export function Round({ icon, label, onPress, isRed, isWhite, isBig }: { icon: IconName; label: string; onPress?: () => void; isRed?: boolean; isWhite?: boolean; isBig?: boolean }) {
  const size = isBig ? 72 : 58;
  return (
    <Pressable role="button" accessibilityLabel={label} onPress={onPress} style={{ alignItems: 'center', gap: 6 }}>
      {({ pressed }) => (
        <>
          <View style={[styles.center, { width: size, height: size, borderRadius: size / 2, transform: [{ scale: pressed ? 0.94 : 1 }],
            backgroundColor: isRed ? (pressed ? '#C23A3F' : '#E5484D') : isWhite ? (pressed ? '#C7C7CC' : '#F5F5F7') : pressed ? '#FFFFFF33' : '#FFFFFF1F',
            borderWidth: isRed || isWhite ? 0 : 1, borderColor: '#FFFFFF33' }]}>
            <Icon name={icon} size={isBig ? 30 : 24} color={isWhite ? '#000000' : color.white} />
          </View>
          <T bold size={12} tone="#FFFFFFCC">{label}</T>
        </>
      )}
    </Pressable>
  );
}

/** In Expo Go: video needs Huddle's own build. */
export function VideoNote({ isLower }: { isLower?: boolean }) {
  const insets = useSafeAreaInsets();
  // On a live it sits lower, leaving room for a charity bar under LIVE.
  return (
    <View pointerEvents="none" style={{ position: 'absolute', left: 16, right: 16, top: insets.top + (isLower ? 128 : 52), alignItems: 'center' }}>
      <View style={[styles.row, { gap: 6, paddingHorizontal: 12, paddingVertical: 6, borderRadius: 14, backgroundColor: '#00000080', borderWidth: 1, borderColor: '#FFFFFF1F' }]}>
        <Icon name="videoOff" size={13} color={color.muted} />
        <T size={12} tone={color.muted}>{t('Video works in Huddle’s own app, not Expo Go')}</T>
      </View>
    </View>
  );
}
