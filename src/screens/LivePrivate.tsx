// Private lives. The host picks a price and when it goes private (5, 10 or 20 minutes, or their own time); until then
// it's free for everyone, with a countdown. After that, people who paid once for this live, top fans and the host
// watch; someone who scrolls in later gets 30 seconds free, once; everyone else sees it blurred with the sound off.
// The host can go public again at any time: then it's clear for all.
import { BlurView } from 'expo-blur';
import * as Haptics from 'expo-haptics';
import { useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';
import { app, useApp } from '../appModel.ts';
import { liveFollowID } from '../core/liveConnect.ts';
import { t } from '../core/language.ts';
import { Icon } from '../ui/icons.tsx';
import { T, styles } from '../ui/kit.tsx';
import { SwipeSheet } from '../ui/SwipeSheet.tsx';
import { color } from '../ui/theme.ts';
import { FollowButton } from './LiveFollow.tsx';
import { Coin } from './LivePlans.tsx';
import { talkFetch } from './MovieTalk.tsx';

/** What the server says about a private live, for one person. */
export type PrivateView = { price: number; startsIn: number; isOn: boolean; isPaid: boolean; isFree: boolean; previewLeft: number; paidCount?: number; earned?: number };
/** The same, with its times on this phone's clock. */
export type PrivateClock = PrivateView & { startsAt: number; previewEndsAt: number };

export const privatePrices = [10, 20, 50, 100, 200, 500];
export const countdownChoices = [5, 10, 20];
const defaultMinutes = 10, defaultPrice = 50;
const purple = '#8E7CFF', lilac = '#C9BFFF';

/** Puts the server's times on this phone's clock, when the answer arrives. */
export const clockOf = (view: PrivateView | null | undefined): PrivateClock | null =>
  view ? { ...view, startsAt: Date.now() + view.startsIn, previewEndsAt: view.previewLeft > 0 ? Date.now() + view.previewLeft : 0 } : null;

/** Where a viewer is: no private live, the countdown, the free preview, in (paid or a top fan), or blurred. */
export function lockOf(lock: PrivateClock | null, now: number): 'none' | 'countdown' | 'preview' | 'in' | 'locked' {
  if (!lock) return 'none';
  if (now < lock.startsAt) return 'countdown';
  if (lock.isPaid || lock.isFree) return 'in';
  return lock.previewEndsAt > now ? 'preview' : 'locked';
}

/** Minutes left before it goes private, on this phone's clock. */
const minutesLeft = (lock: PrivateClock) => Math.max(0, (lock.startsAt - Date.now()) / 60_000);
const clock = (ms: number) => { const seconds = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`; };

/** Paying once for the rest of this live. With too few coins, the coins page. */
export async function payForLive(hostId: string, keep: (view: PrivateClock | null) => void) {
  try {
    const response = await talkFetch(`live/pay/${encodeURIComponent(hostId)}`, { method: 'POST', body: JSON.stringify({ country: app.profile?.country }) });
    const answer = (await response.json()) as { private?: PrivateView; error?: string };
    if (response.status === 402) { app.set({ livePage: 'plans' }); return; }
    if (answer.private) { keep(clockOf(answer.private)); void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success); }
  } catch { /* the button stays */ }
}

/** For viewers, at the top: the countdown with Follow and Pay now, the free preview, or "You're in". */
export function PrivateBanner({ lock, now, hostId, name, pay }: { lock: PrivateClock; now: number; hostId: string; name: string; pay: () => void }) {
  useApp();
  const state = lockOf(lock, now);
  const isIn = lock.isPaid || lock.isFree;
  if (state === 'in') {
    return (
      <View style={[styles.row, { alignSelf: 'flex-start', gap: 6, height: 30, paddingHorizontal: 12, borderRadius: 15, backgroundColor: '#3DD68CE6' }]}>
        <Icon name="check" size={13} color="#000000" /><T bold size={13} tone="#000000">{lock.isFree && !lock.isPaid ? t('Top fan · you watch free') : t('You’re in · Private')}</T>
      </View>
    );
  }
  if (state === 'locked' || state === 'none') return null;
  const isFollowing = app.follows.includes(liveFollowID(hostId));
  const total = state === 'countdown' ? Math.max(1, lock.startsIn) : 30_000;
  const left = state === 'countdown' ? lock.startsAt - now : lock.previewEndsAt - now;
  const isSoon = state === 'countdown' && left <= 60_000;
  return (
    <View style={{ gap: 8, padding: 12, borderRadius: 20, backgroundColor: '#1C1C1EEB', borderWidth: isSoon ? 2 : 1, borderColor: purple }}>
      <View style={[styles.row, { gap: 10 }]}>
        <Icon name="lock" size={isSoon ? 20 : 16} color={lilac} />
        <View style={{ flex: 1, gap: 1 }}>
          <T bold size={isSoon ? 17 : 15}>{state === 'countdown' ? t('Going private in {time}', { time: clock(left) }) : t('Private live · free preview {time}', { time: clock(left) })}</T>
          <T size={12} tone={lilac}>{isIn ? t('You’re in: you paid for this live') : t('{count} coins to keep watching', { count: String(lock.price) })}</T>
        </View>
      </View>
      <View style={{ height: 4, borderRadius: 2, backgroundColor: '#3A3A3C', overflow: 'hidden' }}>
        <View style={{ width: `${Math.min(100, Math.max(0, (1 - left / total) * 100))}%`, height: 4, backgroundColor: purple }} />
      </View>
      {!isIn && (
        <View style={[styles.row, { gap: 8 }]}>
          {!isFollowing ? <View style={{ flex: 1 }}><FollowButton id={hostId} name={name} /></View> : (
            <View style={[styles.row, styles.center, { flex: 1, gap: 6, height: 34, borderRadius: 17, backgroundColor: '#3DD68C26' }]}><Icon name="check" size={12} color="#3DD68C" /><T bold size={13} tone="#3DD68C">{t('Following')}</T></View>
          )}
          <Pressable role="button" onPress={pay} style={({ pressed }) => [styles.row, styles.center, { flex: 1, gap: 6, height: 34, borderRadius: 17, backgroundColor: pressed ? '#C7C7CC' : '#F5F5F7' }]}>
            <Coin size={16} /><T bold size={13} tone="#000000">{t('Pay {count} now', { count: String(lock.price) })}</T>
          </Pressable>
        </View>
      )}
    </View>
  );
}

/** For viewers who didn't pay once it's private: the live blurred, with a card to pay and watch. */
export function PrivateLock({ lock, hostId, name, coins, pay, inFeed, leave }: { lock: PrivateClock; hostId: string; name: string; coins?: number; pay: () => void; inFeed?: boolean; leave: () => void }) {
  useApp();
  const isFollowing = app.follows.includes(liveFollowID(hostId));
  return (
    <View style={[StyleSheet.absoluteFill, styles.center, { paddingHorizontal: 28 }]}>
      <BlurView intensity={90} tint="dark" style={StyleSheet.absoluteFill} />
      <View style={{ alignSelf: 'stretch', alignItems: 'center', gap: 10, padding: 22, borderRadius: 26, backgroundColor: '#1C1C1EF2' }}>
        <View style={[styles.center, { width: 60, height: 60, borderRadius: 30, backgroundColor: '#8E7CFF40' }]}><Icon name="lock" size={26} color={lilac} /></View>
        <T bold size={20} style={{ textAlign: 'center' }}>{t('{name}’s live is private', { name })}</T>
        <T size={13} tone={color.muted} style={{ textAlign: 'center' }}>{t('Blurred until you pay or {name} goes public', { name })}</T>
        <Pressable role="button" onPress={pay} style={({ pressed }) => [styles.row, styles.center, { alignSelf: 'stretch', gap: 8, height: 52, borderRadius: 26, marginTop: 4, backgroundColor: pressed ? '#C7C7CC' : '#F5F5F7' }]}>
          <Coin size={20} /><T bold size={16} tone="#000000">{t('Pay {count} and watch', { count: String(lock.price) })}</T>
        </Pressable>
        {isFollowing ? (
          <View style={[styles.row, styles.center, { alignSelf: 'stretch', gap: 6, height: 40, borderRadius: 20, backgroundColor: '#3DD68C26', borderWidth: 1, borderColor: '#3DD68C99' }]}>
            <Icon name="check" size={13} color="#3DD68C" /><T bold size={13} tone="#3DD68C">{t('Following · find {name} in your list', { name })}</T>
          </View>
        ) : <View style={{ alignSelf: 'stretch' }}><FollowButton id={hostId} name={name} /></View>}
        <T size={12} tone={color.faint} style={{ textAlign: 'center' }}>
          {[coins !== undefined ? t('You have {count} coins', { count: String(coins) }) : undefined, t('Pay once: join again free, any time in this live')].filter(Boolean).join(' · ')}
        </T>
        {inFeed ? <T size={12} tone={color.faint}>{t('Swipe up for the next live')}</T> : (
          <Pressable role="button" onPress={leave} hitSlop={8}><T bold size={13} tone={color.soft}>{t('Leave')}</T></Pressable>
        )}
      </View>
    </View>
  );
}

/** For the host, in the top bar: Go private, the countdown, or who paid. Tapping opens the sheet. */
export function HostPrivateChip({ lock, now, open }: { lock: PrivateClock | null; now: number; open: () => void }) {
  const label = !lock ? t('Go private') : now < lock.startsAt ? t('Private in {time}', { time: clock(lock.startsAt - now) }) : t('Private · {count} paid', { count: String(lock.paidCount ?? 0) });
  return (
    <Pressable role="button" accessibilityLabel={label} onPress={() => { void Haptics.selectionAsync(); open(); }}
      style={({ pressed }) => [styles.row, { gap: 6, height: 30, paddingHorizontal: 11, borderRadius: 15, backgroundColor: lock ? purple : '#00000073', borderWidth: lock ? 0 : 1, borderColor: '#FFFFFF40', opacity: pressed ? 0.8 : 1 }]}>
      <Icon name="lock" size={13} color={color.white} /><T bold size={13}>{label}</T>
    </Pressable>
  );
}

/** The host's sheet: pick when and the price, or, once set, add time, go private now, or go public. */
export function HostPrivateSheet({ lock, now, isCharity, close, keep }: { lock: PrivateClock | null; now: number; isCharity?: boolean; close: () => void; keep: (view: PrivateClock | null) => void }) {
  const [minutes, setMinutes] = useState(defaultMinutes);
  const [isTyping, setTyping] = useState(false);
  const [typed, setTyped] = useState('');
  const [price, setPrice] = useState(lock?.price ?? defaultPrice);
  const [problem, setProblem] = useState<string>();
  const [isSending, setSending] = useState(false);
  const send = async (body: { price?: number; minutes: number } | null) => {
    setSending(true); setProblem(undefined);
    try {
      const response = await talkFetch('live/private', body ? { method: 'POST', body: JSON.stringify(body) } : { method: 'DELETE' });
      const answer = (await response.json()) as { private?: PrivateView | null; error?: string };
      if (!response.ok) { setProblem(t(answer.error ?? 'Something went wrong. Try again.')); return; }
      keep(clockOf(answer.private)); void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success); close();
    } catch { setProblem(t('Something went wrong. Try again.')); } finally { setSending(false); }
  };
  const chosen = isTyping ? Math.round(Number(typed)) : minutes;
  const isGood = chosen >= 1 && chosen <= 60;
  const pill = (isOn: boolean) => ({ flex: 1, height: 44, borderRadius: 22, backgroundColor: isOn ? '#F5F5F7' : color.surface });
  const button = (label: string, onPress: () => void, isMain?: boolean, isRed?: boolean) => (
    <Pressable role="button" disabled={isSending} onPress={onPress}
      style={({ pressed }) => [styles.center, { height: 52, borderRadius: 26, backgroundColor: isMain ? (pressed ? '#C7C7CC' : '#F5F5F7') : isRed ? '#E5484D26' : color.surface, borderWidth: isRed ? 1 : 0, borderColor: '#E5484D80', opacity: isSending ? 0.6 : 1 }]}>
      <T bold size={16} tone={isMain ? '#000000' : isRed ? '#FF8A80' : color.white}>{label}</T>
    </Pressable>
  );

  if (lock) {
    const isWaiting = now < lock.startsAt;
    return (
      <SwipeSheet close={close}>
        <View style={{ gap: 12, paddingHorizontal: 20, paddingBottom: 30 }}>
          <T bold size={22}>{isWaiting ? t('Going private in {time}', { time: clock(lock.startsAt - now) }) : t('Your live is private')}</T>
          <T size={14} tone={color.muted}>{t('{count} coins to watch · {paid} paid · {coins} coins earned', { count: String(lock.price), paid: String(lock.paidCount ?? 0), coins: String(lock.earned ?? 0) })}</T>
          {isWaiting && button(t('Add 5 minutes'), () => void send({ price: lock.price, minutes: Math.min(60, minutesLeft(lock) + 5) }))}
          {isWaiting && button(t('Go private now'), () => void send({ price: lock.price, minutes: 0 }), true)}
          {button(isWaiting ? t('Cancel: stay public') : t('Go public: free for everyone'), () => void send(null), false, true)}
          {!!problem && <T size={13} tone="#FF8A80">{problem}</T>}
        </View>
      </SwipeSheet>
    );
  }
  return (
    <SwipeSheet close={close} avoidsKeyboard>
      <View style={{ gap: 12, paddingHorizontal: 20, paddingBottom: 30 }}>
        <T bold size={22}>{t('Go private')}</T>
        <T size={13} tone={color.muted}>{t('Your live stays free until then. Viewers see a countdown, and can follow you or pay early. People who scroll in later get 30 seconds free.')}</T>
        {isCharity ? <T size={13} tone="#FF8A80">{t('A charity live stays free for everyone.')}</T> : (
          <>
            <T bold size={15}>{t('When')}</T>
            <View style={[styles.row, { gap: 8 }]}>
              {countdownChoices.map((one) => (
                <Pressable key={one} role="radio" aria-checked={!isTyping && minutes === one} onPress={() => { void Haptics.selectionAsync(); setTyping(false); setMinutes(one); }} style={[styles.center, pill(!isTyping && minutes === one)]}>
                  <T bold size={15} tone={!isTyping && minutes === one ? '#000000' : color.white}>{t('{count} min', { count: String(one) })}</T>
                </Pressable>
              ))}
              <Pressable role="radio" aria-checked={isTyping} onPress={() => { void Haptics.selectionAsync(); setTyping(true); }} style={[styles.center, pill(isTyping)]}>
                <T bold size={15} tone={isTyping ? '#000000' : color.white}>{t('Edit')}</T>
              </Pressable>
            </View>
            {isTyping && (
              <View style={[styles.row, { gap: 10, height: 48, paddingHorizontal: 16, borderRadius: 14, backgroundColor: color.surface }]}>
                <TextInput value={typed} onChangeText={(words) => setTyped(words.replace(/\D/g, '').slice(0, 2))} keyboardType="number-pad" autoFocus placeholder="15" placeholderTextColor={color.faint}
                  style={{ flex: 1, color: color.white, fontSize: 17, fontWeight: '700' }} accessibilityLabel={t('Minutes until private')} />
                <T size={14} tone={color.muted}>{t('minutes · 1 to 60')}</T>
              </View>
            )}
            <T bold size={15}>{t('Price to watch')}</T>
            <View style={[styles.row, { flexWrap: 'wrap', gap: 8 }]}>
              {privatePrices.map((one) => (
                <Pressable key={one} role="radio" aria-checked={price === one} onPress={() => { void Haptics.selectionAsync(); setPrice(one); }}
                  style={[styles.row, styles.center, { width: '31%', gap: 6, height: 44, borderRadius: 22, backgroundColor: price === one ? '#F5F5F7' : color.surface }]}>
                  <Coin size={16} /><T bold size={15} tone={price === one ? '#000000' : color.white}>{String(one)}</T>
                </Pressable>
              ))}
            </View>
            <View style={[styles.row, { gap: 10, padding: 12, borderRadius: 16, backgroundColor: color.surface }]}>
              <Icon name="star" size={16} color="#F5C451" />
              <View style={{ flex: 1 }}><T bold size={13}>{t('Top fans watch free')}</T><T size={12} tone={color.muted}>{t('Anyone who sent 100+ coins in gifts on this live')}</T></View>
            </View>
            <View style={[styles.row, { gap: 10, padding: 12, borderRadius: 16, backgroundColor: '#E5484D26', borderWidth: 1, borderColor: '#E5484D80' }]}>
              <Icon name="flag" size={16} color="#FF8A80" />
              <T bold size={12} style={{ flex: 1 }}>{t('No nudity or sexual content. Breaking the rules ends the live and removes your earnings.')}</T>
            </View>
            {button(isGood ? t('Go private in {count} min', { count: String(chosen) }) : t('Pick 1 to 60 minutes'), () => { if (isGood) void send({ price, minutes: chosen }); }, true)}
            <T size={12} tone={color.faint} style={{ textAlign: 'center' }}>{t('You get 60% after the store fee · Change or go public any time')}</T>
          </>
        )}
        {!!problem && <T size={13} tone="#FF8A80">{problem}</T>}
      </View>
    </SwipeSheet>
  );
}
