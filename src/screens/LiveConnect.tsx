// Live Connect: pick a topic, who to talk with, and your country or the whole world, then connect on video with a
// verified person. Who's online comes from Huddle's server, as counts only; nobody is made up.
import * as Haptics from 'expo-haptics';
import { useContext, useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { app, useApp } from '../appModel.ts';
import { connectTopics, countOnline, countriesOnline, talkWith, type ConnectScope, type ConnectTopic, type OnlineCounts, type TalkWith } from '../core/liveConnect.ts';
import { t } from '../core/language.ts';
import { flagOf, talkCountries } from '../core/movieTalk.ts';
import { serverURL } from '../storage.ts';
import { Icon, type IconName } from '../ui/icons.tsx';
import { T, TabBarSpace, styles } from '../ui/kit.tsx';
import { color } from '../ui/theme.ts';
import { Gradient, talkFetch } from './MovieTalk.tsx';
import { useLiveWallet } from './LivePlans.tsx';
import { callsAreFree, liveTrial } from '../core/livePlans.ts';

/** Each topic's icon. */
export const topicIcons: Record<ConnectTopic, IconName> = {
  motivation: 'up', friendship: 'smile', travel: 'globe', general: 'chats', love: 'heart', fitness: 'wave',
};

/** Each topic's colour, for its box, like the categories on the Live tab. */
const topicTints: Record<ConnectTopic, string> = {
  motivation: '#FF9F0A', friendship: '#F5C451', travel: '#64D2FF', general: '#BF5AF2', love: '#FF375F', fitness: '#30D158',
};

/** How many are in Dating now, looked at every 15 seconds while the Live tab is open. */
export function useDatingCount() {
  const [count, setCount] = useState(0);
  useEffect(() => {
    if (!serverURL || !app.aiServer) return;
    let isDone = false;
    const look = async () => {
      try {
        const response = await talkFetch('dating/count');
        if (response.ok && !isDone) setCount(((await response.json()) as { looking: number }).looking);
      } catch { /* looked at again soon */ }
    };
    void look();
    const timer = setInterval(() => void look(), 15_000);
    return () => { isDone = true; clearInterval(timer); };
  }, []);
  return count;
}

/** Who's online in Live Connect, looked at every 15 seconds while it's shown. Empty without Huddle's server. */
export function useConnectOnline() {
  const [online, setOnline] = useState<OnlineCounts>({});
  const [isLoaded, setLoaded] = useState(false);
  useEffect(() => {
    if (!serverURL || !app.aiServer) return;
    let isDone = false;
    const look = async () => {
      try {
        const response = await talkFetch('connect/online');
        if (response.ok && !isDone) { setOnline(((await response.json()) as { online: OnlineCounts }).online ?? {}); setLoaded(true); }
      } catch { /* tried again soon */ }
    };
    void look();
    const timer = setInterval(() => void look(), 15_000);
    return () => { isDone = true; clearInterval(timer); };
  }, []);
  return { online, isLoaded };
}

/** The country Live Connect starts on: the one in the person's profile, else their phone's. */
export function homeCountry() {
  if (app.profile?.country) return app.profile.country;
  try { return new Intl.Locale(Intl.DateTimeFormat().resolvedOptions().locale).region; } catch { return undefined; }
}

export function LiveConnect() {
  useApp();
  const insets = useSafeAreaInsets();
  const barSpace = useContext(TabBarSpace);
  const { online } = useConnectOnline();
  const { wallet } = useLiveWallet();
  const [scope, setScope] = useState<ConnectScope>('my');
  const [gender, setGender] = useState<TalkWith>('any');
  const [topic, setTopic] = useState<ConnectTopic>('motivation');
  const country = homeCountry();
  const countryName = talkCountries.find((one) => one.id === country)?.name;
  const isConnected = !!serverURL && !!app.aiServer;
  const all = countOnline(online, { gender, scope, country });
  const picked = countOnline(online, { topic, gender, scope, country });
  const topicTitle = connectTopics.find((one) => one.id === topic)?.title ?? '';
  const countries = countriesOnline(online);
  const onlineLine = !isConnected ? t('Live Connect needs Huddle’s server, which isn’t connected right now.')
    : scope === 'world' ? t('{count} online in {countries} countries', { count: String(all.people + all.groups), countries: String(countries) })
    : t('{count} online in {country}', { count: String(all.people + all.groups), country: countryName ? t(countryName) : t('your country') });
  const pick = <V,>(set: (value: V) => void, value: V) => { void Haptics.selectionAsync(); set(value); };
  const canConnect = picked.people + picked.groups > 0;
  return (
    <View style={{ flex: 1, backgroundColor: color.black }}>
      <View style={[styles.row, { gap: 6, paddingTop: insets.top + 6, paddingHorizontal: 10, paddingBottom: 8 }]}>
        <Pressable role="button" accessibilityLabel={t('Back')} hitSlop={8} onPress={() => app.set({ livePage: undefined })} style={[styles.center, { width: 44, height: 44 }]}>
          <Icon name="back" size={22} />
        </Pressable>
        <View style={{ flex: 1, minWidth: 0 }}>
          <T bold size={22} style={{ lineHeight: 27 }}>{t('Live Connect')}</T>
          <View style={[styles.row, { gap: 6 }]}>
            <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: isConnected ? '#3DD68C' : color.faint }} />
            <T size={12} tone={color.muted} numberOfLines={1} style={{ flex: 1, lineHeight: 16 }}>{onlineLine}</T>
          </View>
        </View>
      </View>

      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 6, paddingBottom: 16, gap: 10 }}>
        {/* Calls are free for callers for now, so there's no trial to show. */}
        {isConnected && !callsAreFree && <TrialBanner wallet={wallet} />}
        <Switch label={t('Where people are from')} options={[
          { id: 'my', title: countryName ? `${flagOf(country ?? '')} ${t('My country')}` : t('My country') },
          { id: 'world', title: `🌍 ${t('Worldwide')}` },
        ]} picked={scope} pick={(id) => pick(setScope, id as ConnectScope)} />
        <Switch label={t('Talk with')} options={talkWith.map((one) => ({ id: one.id, title: t(one.title) }))} picked={gender} pick={(id) => pick(setGender, id as TalkWith)} />

        <T bold size={12} tone={color.muted} style={{ letterSpacing: 0.6, marginTop: 8 }}>{t('Pick what you want to talk about').toUpperCase()}</T>
        {/* The topics as boxes, two side by side; scroll for the rest. The picked one has a white edge and a tick. */}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
          {connectTopics.map((one) => {
            const isOn = one.id === topic;
            const count = countOnline(online, { topic: one.id, gender, scope, country });
            const here = count.people + count.groups;
            const tint = topicTints[one.id];
            return (
              <Pressable key={one.id} role="radio" aria-checked={isOn} accessibilityLabel={t(one.title)} onPress={() => pick(setTopic, one.id)}
                style={({ pressed }) => ({ width: '47.5%', flexGrow: 1, minHeight: 156, justifyContent: 'space-between', padding: 14, borderRadius: 22,
                  overflow: 'hidden', backgroundColor: pressed ? '#16171B' : '#0E0F12', borderWidth: isOn ? 1.5 : StyleSheet.hairlineWidth, borderColor: isOn ? tint : '#FFFFFF2E', transform: [{ scale: pressed ? 0.98 : 1 }] })}>
                {/* A soft glow of the topic's colour from the top, stronger when picked. */}
                <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: 0, height: '75%' }}>
                  <Gradient vertical from={`${tint}${isOn ? '3D' : '1F'}`} to="#00000000" radius={0} />
                </View>
                <View style={[styles.row, { alignItems: 'flex-start', justifyContent: 'space-between' }]}>
                  <View style={[styles.center, { width: 44, height: 44, borderRadius: 22, backgroundColor: isOn ? tint : `${tint}24`, borderWidth: 1, borderColor: isOn ? tint : `${tint}55` }]}>
                    <Icon name={topicIcons[one.id]} size={20} color={isOn ? '#000000' : tint} />
                  </View>
                  <View style={[styles.center, { width: 22, height: 22, borderRadius: 11, borderWidth: isOn ? 0 : 1.5, borderColor: color.lineStrong, backgroundColor: isOn ? tint : 'transparent' }]}>
                    {isOn && <Icon name="check" size={13} color="#000000" />}
                  </View>
                </View>
                <View style={{ gap: 4 }}>
                  <T bold size={16} numberOfLines={1} style={{ lineHeight: 21 }}>{t(one.title)}</T>
                  <T size={12} tone={color.muted} numberOfLines={2} style={{ lineHeight: 16 }}>{t(one.about)}</T>
                  <View style={[styles.row, { gap: 5, marginTop: 4 }]}>
                    <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: here > 0 ? '#3DD68C' : color.lineStrong }} />
                    <T bold size={13} tone={color.soft}>{here}</T>
                    <T size={12} tone={color.faint}>{t('online')}</T>
                    {count.groups > 0 && (
                      <View style={{ marginLeft: 'auto', borderRadius: 9, paddingHorizontal: 6, paddingVertical: 1, backgroundColor: '#D9363C' }}>
                        <T bold size={10} style={{ lineHeight: 14 }}>{t('{count} GROUP LIVE', { count: String(count.groups) })}</T>
                      </View>
                    )}
                  </View>
                </View>
              </Pressable>
            );
          })}
        </View>
        {topic === 'love' && (
          <T size={12} tone={color.faint} style={{ lineHeight: 17, paddingHorizontal: 4 }}>{t('Love and relationships is for advice about your own life. No flirting with the person you talk to.')}</T>
        )}
      </ScrollView>

      <View style={{ paddingHorizontal: 16, paddingTop: 10, paddingBottom: Math.max(barSpace, insets.bottom) + 10, gap: 8, borderTopWidth: 1, borderTopColor: '#1F2024' }}>
        <Pressable role="button" disabled={!canConnect} onPress={() => { void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium); app.set({ livePage: 'call', liveCall: { kind: 'connect', topic, gender, scope, country } }); }} accessibilityLabel={t('Connect · {topic}', { topic: t(topicTitle) })}
          style={({ pressed }) => [styles.row, { justifyContent: 'center', gap: 8, height: 52, borderRadius: 26, backgroundColor: !canConnect ? color.surface : pressed ? '#C7C7CC' : '#F5F5F7', borderWidth: 1, borderColor: canConnect ? '#F5F5F7' : color.edge }]}>
          <Icon name="video" size={19} color={canConnect ? '#000000' : color.faint} />
          <T bold size={16} tone={canConnect ? '#000000' : color.faint} style={{ lineHeight: 20 }}>
            {canConnect ? t('Connect · {topic}', { topic: t(topicTitle) }) : t('No one online in {topic} yet', { topic: t(topicTitle) })}
          </T>
        </Pressable>
        <T size={11} tone={color.faint} style={{ textAlign: 'center', lineHeight: 15 }}>
          {scope === 'world' ? t('Worldwide calls use ✦ AI translate on chat. Everyone is 18+ and agrees to the rules.') : t('A private video call: both cameras on, so you see who you’re talking to. Everyone is 18+ and agrees to the rules. Report or leave at once. Calls are not recorded.')}
        </T>
      </View>
    </View>
  );
}

/** Two or three choices side by side; the picked one is white. */
function Switch({ label, options, picked, pick }: { label: string; options: { id: string; title: string }[]; picked: string; pick: (id: string) => void }) {
  return (
    <View role="radiogroup" accessibilityLabel={label} style={[styles.row, { gap: 4, padding: 4, borderRadius: 16, backgroundColor: color.card, borderWidth: 1, borderColor: color.edge }]}>
      {options.map((option) => {
        const isOn = option.id === picked;
        return (
          <Pressable key={option.id} role="radio" aria-checked={isOn} onPress={() => pick(option.id)}
            style={[styles.center, { flex: 1, height: 40, borderRadius: 12, backgroundColor: isOn ? '#F5F5F7' : 'transparent' }]}>
            <T bold size={14} tone={isOn ? '#000000' : color.soft} numberOfLines={1}>{option.title}</T>
          </Pressable>
        );
      })}
    </View>
  );
}

/** The trial or plan, at the top of Live Connect. Tapping it opens plans and coins. */
function TrialBanner({ wallet }: { wallet?: ReturnType<typeof useLiveWallet>['wallet'] }) {
  const [now] = useState(() => Date.now());
  const hasPlan = !!wallet?.plan;
  const isOver = !!wallet?.trial.isOver && !hasPlan;
  const daysLeft = wallet?.trial.endsAt ? Math.max(0, Math.ceil((wallet.trial.endsAt - now) / 86_400_000)) : liveTrial.days;
  const title = hasPlan ? t('Live Connect Plus') : isOver ? t('Your free trial has ended') : !wallet?.trial.startedAt ? t('{days} days free, starting with your first call', { days: String(liveTrial.days) })
    : daysLeft === 1 ? t('1 day left of your free trial') : t('{days} days left of your free trial', { days: String(daysLeft) });
  const detail = hasPlan ? t('Unlimited skips · no call time limit') : isOver ? t('Get Plus to keep connecting')
    : t('{count} skips left today · calls up to {minutes} min', { count: String(wallet?.trial.skipsLeft ?? liveTrial.skipsPerDay), minutes: String(liveTrial.callMinutes) });
  return (
    <Pressable role="button" accessibilityLabel={`${title}. ${detail}`} onPress={() => app.set({ livePage: 'plans' })}
      style={({ pressed }) => [styles.row, { gap: 12, padding: 12, borderRadius: 18, borderWidth: 1, borderColor: isOver ? '#E5484D66' : hasPlan ? '#3DD68C55' : color.edge, backgroundColor: pressed ? '#1C1D21' : color.card }]}>
      <View style={[styles.center, { width: 38, height: 38, borderRadius: 12, backgroundColor: hasPlan ? '#3DD68C' : isOver ? '#E5484D' : '#F5F5F7' }]}>
        <Icon name={hasPlan ? 'check' : 'sparkle'} size={18} color={isOver ? color.white : '#000000'} />
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <T bold size={14} numberOfLines={1}>{title}</T>
        <T size={12} tone={color.muted} numberOfLines={1}>{detail}</T>
      </View>
      {!hasPlan && <View style={[styles.center, { height: 30, paddingHorizontal: 12, borderRadius: 15, backgroundColor: '#F5F5F7' }]}><T bold size={13} tone="#000000">{t('Plans')}</T></View>}
    </Pressable>
  );
}
