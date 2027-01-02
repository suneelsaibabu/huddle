// Stars on Huddle: search for a star, their page, the list of who you follow, and the live alert bell. Everyone here
// comes from Huddle's server: stars only after approval on the Mac review page, so nobody is made up.
import * as Haptics from 'expo-haptics';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Pressable, ScrollView, TextInput, View } from 'react-native';
import Animated, { FadeInUp, FadeOutUp } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { app, useApp } from '../appModel.ts';
import { t } from '../core/language.ts';
import { followedLiveIDs, liveFollowID, starFieldNames, type StarCard, type StarField } from '../core/liveConnect.ts';
import { flagOf } from '../core/movieTalk.ts';
import { load, save, serverURL } from '../storage.ts';
import { Icon } from '../ui/icons.tsx';
import { Avatar, T, styles } from '../ui/kit.tsx';
import { color } from '../ui/theme.ts';
import { VerifiedBadge } from '../ui/VerifiedBadge.tsx';
import { FollowButton } from './LiveFollow.tsx';
import { talkFetch } from './MovieTalk.tsx';
import { MessageButton, PersonFacts, PersonPhoto, PersonSheet, usePerson, useShownFollowers } from './People.tsx';

const liveRed = '#E5484D';
const isConnected = () => !!serverURL && !!app.aiServer;

/** 340K, 1.2M: follower counts, short. */
export function shortCount(count: number) {
  if (count < 1000) return String(count);
  if (count < 1_000_000) return `${(count / 1000).toFixed(count < 10_000 ? 1 : 0).replace(/\.0$/, '')}K`;
  return `${(count / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`;
}
/** "Singer · 340K followers", or what's said about someone who isn't a star. */
export function starLine(star: StarCard) {
  const followers = t(star.followers === 1 ? '{count} follower' : '{count} followers', { count: shortCount(star.followers) });
  const what = star.knownFor || (star.field ? t(starFieldNames[star.field]) : star.kind === 'connect' ? t('Live Connect') : t('Goes live on Huddle'));
  return `${what} · ${followers}`;
}

// ── The live alert bell: which people to be told about when they go live, kept on this phone. ──
let alerts: string[] = [];
const listeners = new Set<() => void>();
void load<string[]>('huddle.liveAlerts').then((saved) => { if (Array.isArray(saved)) { alerts = saved; listeners.forEach((one) => one()); } });
const subscribe = (listener: () => void) => { listeners.add(listener); return () => listeners.delete(listener); };
export function useLiveAlerts() { return useSyncExternalStore(subscribe, () => alerts); }
export function setLiveAlert(id: string, isOn: boolean) {
  alerts = isOn ? [...new Set([...alerts, id])] : alerts.filter((one) => one !== id);
  save('huddle.liveAlerts', alerts);
  listeners.forEach((one) => one());
}

/** The bell beside Follow: on, they tell you when they go live. Only for people you follow. */
export function AlertBell({ id, name }: { id: string; name: string }) {
  useApp();
  const on = useLiveAlerts().includes(id);
  const isFollowing = app.follows.includes(liveFollowID(id));
  if (!isFollowing) return null;
  return (
    <Pressable role="switch" aria-checked={on} accessibilityLabel={t(on ? 'Stop live alerts from {name}' : 'Tell me when {name} goes live', { name })}
      onPress={() => { void Haptics.selectionAsync(); setLiveAlert(id, !on); }}
      style={({ pressed }) => [styles.center, { width: 34, height: 34, borderRadius: 17, borderWidth: 1, borderColor: on ? '#F5F5F7' : color.edge, backgroundColor: on ? '#F5F5F7' : pressed ? '#262628' : color.surface }]}>
      <Icon name={on ? 'bellOn' : 'bell'} size={16} color={on ? '#000000' : color.soft} />
    </Pressable>
  );
}

/** Approved stars, found by name or what they're known for, and by field. Asked again 300 ms after typing stops. */
export function useStarSearch(words: string, field?: StarField) {
  const [stars, setStars] = useState<StarCard[]>();
  useEffect(() => {
    if (!isConnected()) return;
    let isDone = false;
    const timer = setTimeout(() => void (async () => {
      try {
        const asked = new URLSearchParams({ ...(words.trim() && { q: words.trim() }), ...(field && { field }) }).toString();
        const response = await talkFetch(`stars${asked ? `?${asked}` : ''}`);
        if (response.ok && !isDone) setStars(((await response.json()) as { stars: StarCard[] }).stars ?? []);
      } catch { /* tried again on the next change */ }
    })(), words ? 300 : 0);
    return () => { isDone = true; clearTimeout(timer); };
  }, [words, field]);
  return stars;
}

/** A face with a red ring when they're live. */
export function LiveFace({ name, size, isLive }: { name: string; size: number; isLive: boolean }) {
  return (
    <View>
      <View style={{ padding: 2.5, borderRadius: size, backgroundColor: isLive ? liveRed : 'transparent' }}>
        <View style={{ padding: 2, borderRadius: size, backgroundColor: color.black }}><Avatar name={name} size={size} /></View>
      </View>
      {isLive && (
        <View style={{ position: 'absolute', bottom: -4, alignSelf: 'center', paddingHorizontal: 5, height: 16, borderRadius: 4, justifyContent: 'center', backgroundColor: liveRed, borderWidth: 1.5, borderColor: color.black }}>
          <T bold size={9} style={{ letterSpacing: 0.5 }}>{t('LIVE')}</T>
        </View>
      )}
    </View>
  );
}

/** One person in a list: face, name and tick, what they do and their followers, and Follow. Tap for their page. */
export function StarRow({ star, from, isLast }: { star: StarCard; from: 'stars' | 'following'; isLast?: boolean }) {
  return (
    <Pressable role="button" accessibilityLabel={t('See {name}’s profile', { name: star.name })} onPress={() => app.set({ livePage: 'star', liveStar: { id: star.id, name: star.name, from } })}
      style={({ pressed }) => [styles.row, { gap: 12, paddingVertical: 10, borderBottomWidth: isLast ? 0 : 0.5, borderColor: '#FFFFFF1A', opacity: pressed ? 0.7 : 1 }]}>
      <LiveFace name={star.name} size={46} isLive={star.isLive} />
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <View style={[styles.row, { gap: 5 }]}>
          <T bold size={15} numberOfLines={1} style={{ flexShrink: 1 }}>{star.name}</T>
          {star.isVerified && <VerifiedBadge size={15} />}
          {!!star.country && <T size={13}>{flagOf(star.country)}</T>}
        </View>
        <T size={13} tone={color.muted} numberOfLines={1}>{starLine(star)}</T>
      </View>
      <FollowButton id={star.id} name={star.name} />
    </Pressable>
  );
}

function PageTop({ title, sub, back }: { title: string; sub?: string; back: () => void }) {
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.row, { gap: 6, paddingTop: insets.top + 6, paddingHorizontal: 10, paddingBottom: 8 }]}>
      <Pressable role="button" accessibilityLabel={t('Back')} hitSlop={8} onPress={back} style={[styles.center, { width: 44, height: 44 }]}><Icon name="back" size={22} /></Pressable>
      <View style={{ flex: 1, minWidth: 0 }}>
        <T bold size={22} numberOfLines={1} style={{ lineHeight: 27 }}>{title}</T>
        {!!sub && <T size={12} tone={color.muted} numberOfLines={1} style={{ lineHeight: 16 }}>{sub}</T>}
      </View>
    </View>
  );
}

type LiveOn = { title: string; viewers: number; startedAt: number; isCharity: boolean; private?: { price: number; isOn: boolean; isPaid: boolean; isFree: boolean } } | null;

/** Anyone's page, star or not: photo, name and tick, followers, about, Follow and the bell, Message for Friends,
 * Watch live when they're on, and Report or Block. */
export function StarProfile() {
  useApp();
  const insets = useSafeAreaInsets();
  const open = app.liveStar;
  const { person } = usePerson(open?.id);
  const followers = useShownFollowers(person);
  const [live, setLive] = useState<LiveOn>(null);
  const [isActing, setActing] = useState(false);
  useEffect(() => {
    if (!open || !isConnected()) return;
    let isDone = false;
    const look = async () => {
      try {
        const response = await talkFetch(`stars/${encodeURIComponent(open.id)}`);
        if (!isDone) setLive(response.ok ? ((await response.json()) as { live: LiveOn }).live : null);
      } catch { /* tried again soon */ }
    };
    void look();
    const timer = setInterval(() => void look(), 20_000);
    return () => { isDone = true; clearInterval(timer); };
  }, [open]);
  const back = () => app.set({ livePage: !open?.from || open.from === 'stars' ? undefined : open.from, liveStar: undefined });
  const name = person?.name ?? open?.name ?? '';
  const isFollowing = !!open && app.follows.includes(liveFollowID(open.id));
  return (
    <View style={{ flex: 1, backgroundColor: color.black }}>
      <PageTop title={name} back={back} />
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: insets.bottom + 40, gap: 18 }}>
        {person === null ? (
          <T size={14} tone={color.muted} style={{ textAlign: 'center', paddingTop: 40 }}>{t('This profile isn’t available.')}</T>
        ) : (
          <>
            <View style={{ alignItems: 'center', gap: 10, paddingTop: 8 }}>
              <PersonPhoto photo={person?.photo} name={name} size={96} isLive={!!live} />
              <View style={[styles.row, { gap: 6, marginTop: 6 }]}>
                <T bold size={24} numberOfLines={1} style={{ flexShrink: 1 }}>{name}</T>
                {person?.isVerified && <VerifiedBadge size={22} />}
              </View>
              {!!person && (!!person.knownFor || !!person.field) && <T size={14} tone={color.muted} style={{ textAlign: 'center' }}>{person.knownFor || (person.field && t(starFieldNames[person.field]))}</T>}
              {person && (
                <View style={[styles.row, { gap: 26 }]}>
                  <View style={{ alignItems: 'center' }}><T bold size={17}>{shortCount(followers)}</T><T size={12} tone={color.muted}>{t('Followers')}</T></View>
                  <View style={{ alignItems: 'center' }}><T bold size={17}>{shortCount(person.following)}</T><T size={12} tone={color.muted}>{t('Following')}</T></View>
                </View>
              )}
              {person?.followsMe && <T size={12} tone={color.soft}>{isFollowing ? t('Friends · you follow each other') : t('Follows you')}</T>}
              {!!open && person && (
                <View style={[styles.row, { gap: 8, marginTop: 4, flexWrap: 'wrap', justifyContent: 'center' }]}>
                  {person.canFollow && <FollowButton id={open.id} name={name} />}
                  <AlertBell id={open.id} name={name} />
                  <MessageButton person={person} />
                </View>
              )}
              {isFollowing && person?.kind !== 'person' && <T size={12} tone={color.faint} style={{ textAlign: 'center' }}>{t('Tap the bell to hear when {name} goes live.', { name })}</T>}
            </View>
            {live && open && (
              <Pressable role="button" onPress={() => app.set({ livePage: 'call', liveCall: { kind: 'watch', id: open.id, name, isStar: person?.isVerified } })}
                style={({ pressed }) => [{ gap: 6, padding: 16, borderRadius: 20, backgroundColor: pressed ? '#3A1214' : '#2A0E10', borderWidth: 1, borderColor: '#E5484D66' }]}>
                <View style={[styles.row, { gap: 8 }]}>
                  <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: liveRed }} />
                  <T bold size={13} tone="#FF8A80">{t('LIVE NOW · {count} watching', { count: live.viewers.toLocaleString() })}</T>
                  {live.isCharity && <T size={13}>❤️</T>}
                </View>
                {!!live.private && (
                  <T bold size={13} tone={live.private.isPaid || live.private.isFree ? '#3DD68C' : '#C9BFFF'}>
                    {live.private.isPaid ? t('🔒 Private · ✓ You paid · Join free') : live.private.isFree ? t('🔒 Private · ✓ Top fan · Join free') : live.private.isOn ? t('🔒 Private · {count} coins to watch', { count: String(live.private.price) }) : t('🔒 Going private soon · {count} coins', { count: String(live.private.price) })}
                  </T>
                )}
                {!!live.title && <T bold size={16} numberOfLines={2}>{live.title}</T>}
                <View style={[styles.row, styles.center, { gap: 8, height: 46, marginTop: 6, borderRadius: 23, backgroundColor: liveRed }]}>
                  <Icon name="live" size={17} color={color.white} /><T bold size={15}>{live.private?.isPaid || live.private?.isFree ? t('Join live') : t('Watch live')}</T>
                </View>
              </Pressable>
            )}
            {person && <PersonFacts person={person} />}
            {person?.isVerified && (
              <View style={[styles.row, { gap: 10, padding: 14, borderRadius: 16, borderWidth: 1, borderColor: color.edge, backgroundColor: color.card }]}>
                <VerifiedBadge size={18} />
                <T size={13} tone={color.soft} style={{ flex: 1, lineHeight: 18 }}>{t('Huddle checked this is really {name}.', { name })}</T>
              </View>
            )}
            {!!open && person && (
              <Pressable role="button" onPress={() => setActing(true)} style={[styles.center, { height: 40 }]}><T bold size={14} tone={color.muted}>{t('Report or block')}</T></Pressable>
            )}
          </>
        )}
      </ScrollView>
      {isActing && open && <PersonSheet id={open.id} name={name} close={() => setActing(false)} />}
    </View>
  );
}

/** Everyone this phone follows, live ones first, from Huddle's server. */
export function useFollowing() {
  useApp();
  const ids = followedLiveIDs(app.follows).join(',');
  const [people, setPeople] = useState<StarCard[]>();
  useEffect(() => {
    if (!isConnected()) return;
    if (!ids) return;
    let isDone = false;
    const look = async () => {
      try {
        const response = await talkFetch('live/followed', { method: 'POST', body: JSON.stringify({ ids: ids.split(',') }) });
        if (response.ok && !isDone) setPeople(((await response.json()) as { people?: StarCard[] }).people ?? []);
      } catch { /* tried again soon */ }
    };
    void look();
    const timer = setInterval(() => void look(), 20_000);
    return () => { isDone = true; clearInterval(timer); };
  }, [ids]);
  if (!ids) return isConnected() ? [] : undefined;
  return people?.filter((one) => ids.split(',').includes(one.id)).sort((a, b) => Number(b.isLive) - Number(a.isLive) || a.name.localeCompare(b.name));
}

/** Who you follow: two tabs, everyone and live now, with a search box. */
export function FollowingList() {
  const insets = useSafeAreaInsets();
  const people = useFollowing();
  const [tab, setTab] = useState<'all' | 'live'>('all');
  const [words, setWords] = useState('');
  const live = people?.filter((one) => one.isLive) ?? [];
  const shown = (tab === 'live' ? live : people ?? []).filter((one) => !words.trim() || one.name.toLowerCase().includes(words.trim().toLowerCase()));
  return (
    <View style={{ flex: 1, backgroundColor: color.black }}>
      <PageTop title={t('Following')} back={() => app.set({ livePage: undefined, liveTab: 'stars' })} />
      <View style={[styles.row, { borderBottomWidth: 0.5, borderColor: '#FFFFFF1F' }]}>
        {([['all', t('Following · {count}', { count: String(people?.length ?? 0) })], ['live', t('Live now · {count}', { count: String(live.length) })]] as const).map(([id, label]) => (
          <Pressable key={id} role="tab" aria-selected={tab === id} onPress={() => setTab(id)} style={{ flex: 1, alignItems: 'center', paddingVertical: 12, borderBottomWidth: 2, borderColor: tab === id ? color.white : 'transparent' }}>
            <T bold size={15} tone={tab === id ? color.white : color.muted}>{label}</T>
          </Pressable>
        ))}
      </View>
      <ScrollView style={{ flex: 1 }} keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: insets.bottom + 40 }}>
        <View style={[styles.row, { gap: 10, height: 42, paddingHorizontal: 14, borderRadius: 21, backgroundColor: '#1C1C1E', marginBottom: 6 }]}>
          <Icon name="search" size={17} color={color.muted} />
          <TextInput value={words} onChangeText={setWords} placeholder={t('Search who you follow')} placeholderTextColor={color.muted} keyboardAppearance="dark" accessibilityLabel={t('Search who you follow')}
            style={{ flex: 1, color: color.white, fontSize: 15 }} />
        </View>
        {shown.map((one, i) => <StarRow key={one.id} star={one} from="following" isLast={i === shown.length - 1} />)}
        {people !== undefined && shown.length === 0 && (
          <T size={14} tone={color.muted} style={{ textAlign: 'center', paddingVertical: 30, lineHeight: 20 }}>
            {words.trim() ? t('No one you follow matches that.') : tab === 'live' ? t('No one you follow is live right now.') : t('You don’t follow anyone yet. Find stars on Live now and tap Follow.')}
          </T>
        )}
      </ScrollView>
    </View>
  );
}

type Alert = { id: string; name: string; title?: string; isStar: boolean };

/** Over every screen: a banner when someone with the bell on goes live, while Huddle is open. */
export function LiveAlertBanner() {
  useApp();
  const insets = useSafeAreaInsets();
  const bells = useLiveAlerts();
  const ids = followedLiveIDs(app.follows).join(',');
  const [alert, setAlert] = useState<Alert>();
  const told = useRef(new Set<string>());
  const watched = bells.filter((one) => ids.split(',').includes(one)).join(',');
  useEffect(() => {
    if (!isConnected() || !watched) return;
    let isDone = false;
    const look = async () => {
      try {
        const response = await talkFetch('live/followed', { method: 'POST', body: JSON.stringify({ ids: ids.split(',') }) });
        if (!response.ok || isDone) return;
        const { live } = (await response.json()) as { live: { id: string; name: string; kind: string; title?: string; mode?: string; startedAt: number }[] };
        const fresh = live.find((one) => watched.split(',').includes(one.id) && one.mode !== 'call' && !told.current.has(`${one.id}:${one.startedAt}`));
        if (!fresh) return;
        told.current.add(`${fresh.id}:${fresh.startedAt}`);
        // Not while they're already watching that live.
        if (app.liveCall?.kind === 'watch' && app.liveCall.id === fresh.id) return;
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        setAlert({ id: fresh.id, name: fresh.name, title: fresh.title, isStar: fresh.kind === 'star' });
      } catch { /* tried again soon */ }
    };
    void look();
    const timer = setInterval(() => void look(), 20_000);
    return () => { isDone = true; clearInterval(timer); };
  }, [ids, watched]);
  useEffect(() => {
    if (!alert) return;
    const timer = setTimeout(() => setAlert(undefined), 8000);
    return () => clearTimeout(timer);
  }, [alert]);
  if (!alert) return null;
  return (
    <Animated.View entering={FadeInUp.duration(300)} exiting={FadeOutUp.duration(250)} style={{ position: 'absolute', top: insets.top + 6, left: 10, right: 10 }}>
      <Pressable role="button" accessibilityLabel={t('{name} is live. Watch', { name: alert.name })}
        onPress={() => { setAlert(undefined); app.set({ tab: 'live', livePage: 'call', liveCall: { kind: 'watch', id: alert.id, name: alert.name, isStar: alert.isStar } }); }}
        style={[styles.row, { gap: 12, padding: 12, borderRadius: 20, backgroundColor: '#1C1C1EF2', borderWidth: 0.5, borderColor: '#FFFFFF33', shadowColor: '#000', shadowOpacity: 0.5, shadowRadius: 16, shadowOffset: { width: 0, height: 6 } }]}>
        <LiveFace name={alert.name} size={40} isLive />
        <View style={{ flex: 1, minWidth: 0, gap: 1 }}>
          <View style={[styles.row, { gap: 5 }]}>
            <T bold size={15} numberOfLines={1} style={{ flexShrink: 1 }}>{t('{name} is live', { name: alert.name })}</T>
            {alert.isStar && <VerifiedBadge size={14} />}
          </View>
          <T size={13} tone={color.muted} numberOfLines={1}>{alert.title || t('Tap to watch')}</T>
        </View>
        <View style={[styles.center, { height: 32, paddingHorizontal: 14, borderRadius: 16, backgroundColor: liveRed }]}><T bold size={13}>{t('Watch')}</T></View>
        <Pressable role="button" accessibilityLabel={t('Close')} hitSlop={10} onPress={() => setAlert(undefined)}><Icon name="close" size={16} color={color.muted} /></Pressable>
      </Pressable>
    </Animated.View>
  );
}
