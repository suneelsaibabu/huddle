// Dating in the Live tab: short video dates between people, 18 and over. The page shows your dating profile, who
// you want to meet, and your matches; Start opens the date screen, which finds someone who fits both ways. Their
// video is blurred for the first seconds. If both tap the heart, it's a match and a private chat opens for them.
// No one is paid here: there are no paid calls in Dating.
import { BlurView } from 'expo-blur';
import * as Haptics from 'expo-haptics';
import { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { app, useApp } from '../appModel.ts';
import { datingAges, datingBioLength, datingBlurSeconds, datingProblem, type DatingGender, type DatingProfile, type DatingScope, type DatingWant } from '../core/dating.ts';
import { t } from '../core/language.ts';
import { flagOf } from '../core/movieTalk.ts';
import { load, save, serverURL } from '../storage.ts';
import { Icon } from '../ui/icons.tsx';
import { Avatar, T, styles } from '../ui/kit.tsx';
import { LiveVideo, canPlayVideo, type VideoPass } from '../ui/LiveVideo.tsx';
import { SwipeSheet } from '../ui/SwipeSheet.tsx';
import { color } from '../ui/theme.ts';
import { BottomBar, Glass, Message, Round, Searching, Spotlight, Stage, TopBar, VideoNote, clock, useNow } from './LiveCall.tsx';
import { refreshInbox } from './Live.tsx';
import { homeCountry } from './LiveConnect.tsx';
import { MovieTalkRoom, talkFetch, type PrivateChat } from './MovieTalk.tsx';

const datingTint = '#FF375F';
const profileKey = 'huddle.datingProfile';
const reportReasons = ['Nudity or sexual content', 'Asked for money or gifts', 'Not who they say they are', 'Looks under 18', 'Hate, bullying or threats', 'Something else'] as const;

/** This person's dating profile: from the server, or the one this phone saved, sent again if the server lost it. */
function useDatingProfile() {
  const [profile, setProfile] = useState<DatingProfile | null>();
  useEffect(() => {
    let isDone = false;
    void (async () => {
      const saved = await load<DatingProfile>(profileKey);
      try {
        const response = await talkFetch('dating/profile');
        const answer = (await response.json()) as { profile: DatingProfile | null };
        if (answer.profile || !saved) { if (!isDone) setProfile(answer.profile); return; }
        const again = await talkFetch('dating/profile', { method: 'POST', body: JSON.stringify({ profile: saved }) });
        if (!isDone) setProfile(again.ok ? ((await again.json()) as { profile: DatingProfile }).profile : null);
      } catch { if (!isDone) setProfile(saved ?? null); }
    })();
    return () => { isDone = true; };
  }, []);
  const keep = (next: DatingProfile | null) => { setProfile(next); save(profileKey, next ?? undefined); };
  return { profile, keep };
}

const wantText = (want: DatingWant) => (want === 'f' ? t('Women') : want === 'm' ? t('Men') : t('Everyone'));

export function LiveDating() {
  useApp();
  const insets = useSafeAreaInsets();
  const { profile, keep } = useDatingProfile();
  const [isEditing, setEditing] = useState(false);
  const [chat, setChat] = useState<PrivateChat>();
  const isConnected = !!serverURL && !!app.aiServer;
  const matches = app.liveInbox?.chats.filter((one) => one.room === 'dating') ?? [];
  useEffect(() => { void refreshInbox(); }, []);

  if (profile === null || isEditing) {
    return <ProfileForm profile={profile ?? undefined} close={profile ? () => setEditing(false) : () => app.set({ livePage: undefined })}
      saved={(next) => { keep(next); setEditing(false); }} removed={profile ? () => { keep(null); setEditing(false); } : undefined} />;
  }
  return (
    <View style={{ flex: 1, backgroundColor: color.black }}>
      <Header title={t('Dating')} back={() => app.set({ livePage: undefined })} />
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: insets.bottom + 30, gap: 18 }}>
        {!isConnected && <T size={13} tone={color.muted}>{t('Dating needs Huddle’s server, which isn’t connected right now.')}</T>}

        {/* Who they are, and who they want to meet. */}
        {profile && (
          <Pressable role="button" onPress={() => setEditing(true)} style={({ pressed }) => [styles.row, { gap: 14, paddingVertical: 6, opacity: pressed ? 0.7 : 1 }]}>
            <View style={{ padding: 3, borderRadius: 40, borderWidth: 2, borderColor: datingTint }}><Avatar name={profile.name} size={64} /></View>
            <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
              <T bold size={20} numberOfLines={1}>{`${profile.name}, ${profile.age}`}</T>
              <T size={13} tone={color.muted} numberOfLines={2}>{profile.bio || t('Add a few words about you')}</T>
            </View>
            <T bold size={14} tone={color.soft}>{t('Edit')}</T>
          </Pressable>
        )}
        {profile && (
          <View>
            <InfoLine icon="heart" label={t('Show me')} value={wantText(profile.want)} />
            <InfoLine icon="person" label={t('Ages')} value={`${profile.ageMin}–${profile.ageMax}`} />
            <InfoLine icon="globe" label={t('Where')} value={profile.scope === 'world' ? t('Worldwide') : t('My country')} isLast />
          </View>
        )}

        <Pressable role="button" disabled={!isConnected || !profile} onPress={() => { void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium); app.set({ livePage: 'date' }); }}
          style={({ pressed }) => [styles.row, styles.center, { gap: 10, height: 58, borderRadius: 29, backgroundColor: !isConnected ? color.surface : pressed ? '#D92E50' : datingTint }]}>
          <Icon name="video" size={20} color={color.white} />
          <T bold size={17}>{t('Start a video date')}</T>
        </Pressable>
        <T size={12} tone={color.faint} style={{ textAlign: 'center', marginTop: -8, lineHeight: 17 }}>
          {t('Their video is blurred for the first {seconds} seconds. Tap the heart if you like them: if they do too, it’s a match.', { seconds: String(datingBlurSeconds) })}
        </T>

        {/* Matches: a private chat with each. */}
        <T bold size={12} tone={color.muted} style={{ letterSpacing: 0.6, marginTop: 6 }}>{t('Matches').toUpperCase()}</T>
        {matches.length === 0 && <T size={14} tone={color.muted}>{t('No matches yet. When you and someone both tap the heart, they show here.')}</T>}
        <View>
          {matches.map((one, i) => (
            <Pressable key={one.id} role="button" onPress={() => setChat({ kind: 'chat', id: one.id, withId: one.withId, name: one.name, language: 'English' })}
              style={({ pressed }) => [styles.row, { gap: 12, minHeight: 68, backgroundColor: pressed ? '#FFFFFF0D' : undefined }]}>
              <Avatar name={one.name} size={46} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <T bold size={16} numberOfLines={1}>{one.name}</T>
                <T size={14} tone={color.muted} numberOfLines={1}>{one.last ? `${one.last.isMine ? `${t('You')}: ` : ''}${one.last.kind === 'sticker' ? t('Sticker') : one.last.kind === 'gif' ? t('GIF') : one.last.text}` : t('Say hi to {name}', { name: one.name })}</T>
              </View>
              <Icon name="next" size={16} color={color.faint} />
              {i < matches.length - 1 && <View pointerEvents="none" style={{ position: 'absolute', left: 58, right: 0, bottom: 0, height: StyleSheet.hairlineWidth, backgroundColor: color.hairline }} />}
            </Pressable>
          ))}
        </View>

        <Rules />
      </ScrollView>
      {!!chat && <MovieTalkRoom chat={chat} close={() => { setChat(undefined); void refreshInbox(); }} />}
    </View>
  );
}

function Header({ title, back }: { title: string; back: () => void }) {
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.row, { gap: 6, paddingTop: insets.top + 6, paddingHorizontal: 10, paddingBottom: 8 }]}>
      <Pressable role="button" accessibilityLabel={t('Back')} hitSlop={8} onPress={back} style={[styles.center, { width: 44, height: 44 }]}>
        <Icon name="back" size={22} />
      </Pressable>
      <T bold size={22} style={{ flex: 1, lineHeight: 27 }}>{title}</T>
    </View>
  );
}

function InfoLine({ icon, label, value, isLast }: { icon: 'heart' | 'person' | 'globe'; label: string; value: string; isLast?: boolean }) {
  return (
    <View style={[styles.row, { gap: 12, minHeight: 48, borderBottomWidth: isLast ? 0 : StyleSheet.hairlineWidth, borderBottomColor: color.hairline }]}>
      <Icon name={icon} size={17} color={color.soft} />
      <T size={15} style={{ flex: 1 }}>{label}</T>
      <T bold size={15}>{value}</T>
    </View>
  );
}

/** The rules, shown on the page and agreed to when making a profile. */
function Rules() {
  return (
    <View style={{ gap: 8, marginTop: 8 }}>
      <T bold size={12} tone={color.muted} style={{ letterSpacing: 0.6 }}>{t('Dating rules').toUpperCase()}</T>
      {[t('Everyone is 18 or over.'), t('No nudity or sexual content on video.'), t('Never ask for or send money.'), t('Be who you say you are.'), t('Report anything that feels wrong. It ends the date and blocks them.')].map((rule) => (
        <View key={rule} style={[styles.row, { gap: 10, alignItems: 'flex-start' }]}>
          <View style={{ width: 5, height: 5, borderRadius: 3, marginTop: 8, backgroundColor: color.soft }} />
          <T size={14} tone={color.soft} style={{ flex: 1, lineHeight: 20 }}>{rule}</T>
        </View>
      ))}
    </View>
  );
}

/** Making or changing the dating profile. */
function ProfileForm({ profile, close, saved, removed }: { profile?: DatingProfile; close: () => void; saved: (profile: DatingProfile) => void; removed?: () => void }) {
  const insets = useSafeAreaInsets();
  const [name, setName] = useState(profile?.name ?? app.profile?.name.split(' ')[0] ?? '');
  const [age, setAge] = useState(profile ? String(profile.age) : '');
  const [gender, setGender] = useState<DatingGender | undefined>(profile?.gender);
  const [want, setWant] = useState<DatingWant | undefined>(profile?.want);
  const [ageMin, setAgeMin] = useState(profile?.ageMin ?? 18);
  const [ageMax, setAgeMax] = useState(profile?.ageMax ?? 35);
  const [scope, setScope] = useState<DatingScope>(profile?.scope ?? 'my');
  const [bio, setBio] = useState(profile?.bio ?? '');
  const [agreed, setAgreed] = useState(!!profile);
  const [problem, setProblem] = useState<string>();
  const [isSaving, setSaving] = useState(false);
  const form = { name, age: Number(age), gender, want, ageMin, ageMax, scope, bio, country: homeCountry() };
  const pick = <V,>(set: (value: V) => void, value: V) => { void Haptics.selectionAsync(); set(value); };

  const send = async () => {
    const wrong = datingProblem(form) ?? (agreed ? undefined : 'Agree to the dating rules first.');
    if (wrong) { setProblem(t(wrong)); return; }
    setSaving(true);
    try {
      const response = await talkFetch('dating/profile', { method: 'POST', body: JSON.stringify({ profile: form }) });
      const answer = (await response.json()) as { profile?: DatingProfile; error?: string };
      if (answer.profile) { void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success); saved(answer.profile); }
      else setProblem(answer.error ? t(answer.error) : t('Something went wrong. Try again.'));
    } catch { setProblem(t('Something went wrong. Try again.')); }
    setSaving(false);
  };
  const remove = async () => {
    try { await talkFetch('dating/profile', { method: 'DELETE' }); } catch { /* removed on this phone anyway */ }
    removed?.();
  };

  return (
    <View style={{ flex: 1, backgroundColor: color.black }}>
      <Header title={profile ? t('Your dating profile') : t('Dating')} back={close} />
      <ScrollView style={{ flex: 1 }} keyboardDismissMode="interactive" automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: insets.bottom + 30, gap: 22 }}>
        {!profile && (
          <View style={{ gap: 6 }}>
            <T bold size={26} style={{ lineHeight: 32 }}>{t('Meet someone on a video date')}</T>
            <T size={14} tone={color.muted} style={{ lineHeight: 20 }}>{t('Free, for people 18 and over. Only your first name, age and a few words show.')}</T>
          </View>
        )}
        <Group label={t('First name')}>
          <TextInput accessibilityLabel={t('First name')} value={name} onChangeText={setName} maxLength={30} keyboardAppearance="dark" returnKeyType="done" style={inputStyle} />
        </Group>
        <Group label={t('Age')}>
          <TextInput accessibilityLabel={t('Age')} value={age} onChangeText={(text) => setAge(text.replace(/\D/g, '').slice(0, 2))} keyboardType="number-pad" keyboardAppearance="dark" returnKeyType="done" placeholder="18+" placeholderTextColor={color.faint} style={[inputStyle, { width: 110 }]} />
        </Group>
        <Group label={t('I am')}>
          <Choices value={gender} pick={(one) => pick(setGender, one)} options={[['f', t('A woman')], ['m', t('A man')], ['x', t('Other')]]} />
        </Group>
        <Group label={t('Show me')}>
          <Choices value={want} pick={(one) => pick(setWant, one)} options={[['f', t('Women')], ['m', t('Men')], ['all', t('Everyone')]]} />
        </Group>
        <Group label={t('Ages {min} to {max}', { min: String(ageMin), max: String(ageMax) })}>
          <View style={[styles.row, { gap: 10 }]}>
            <Stepper label={t('From')} value={ageMin} change={(by) => setAgeMin((one) => Math.min(ageMax, Math.max(datingAges.min, one + by)))} />
            <Stepper label={t('To')} value={ageMax} change={(by) => setAgeMax((one) => Math.max(ageMin, Math.min(datingAges.max, one + by)))} />
          </View>
        </Group>
        <Group label={t('Where')}>
          <Choices value={scope} pick={(one) => pick(setScope, one)} options={[['my', t('My country')], ['world', t('Worldwide')]]} />
        </Group>
        <Group label={t('About you')}>
          <TextInput accessibilityLabel={t('About you')} value={bio} onChangeText={setBio} maxLength={datingBioLength} multiline keyboardAppearance="dark" placeholder={t('Coffee, cricket and long drives')} placeholderTextColor={color.faint}
            style={[inputStyle, { minHeight: 90, paddingTop: 12, paddingBottom: 12, textAlignVertical: 'top' }]} />
          <T size={11} tone={color.faint} style={{ alignSelf: 'flex-end' }}>{`${bio.length}/${datingBioLength}`}</T>
        </Group>

        <Rules />
        <Pressable role="checkbox" aria-checked={agreed} onPress={() => pick(setAgreed, !agreed)} style={[styles.row, { gap: 12 }]}>
          <View style={[styles.center, { width: 24, height: 24, borderRadius: 7, borderWidth: 1.5, borderColor: agreed ? color.white : color.faint, backgroundColor: agreed ? color.white : 'transparent' }]}>
            {agreed && <Icon name="check" size={15} color="#000000" />}
          </View>
          <T size={14} style={{ flex: 1, lineHeight: 20 }}>{t('I’m 18 or over and I’ll follow the dating rules.')}</T>
        </Pressable>

        {!!problem && <T size={13} tone={color.dangerText}>{problem}</T>}
        <Pressable role="button" disabled={isSaving} onPress={() => void send()}
          style={({ pressed }) => [styles.center, { height: 54, borderRadius: 27, backgroundColor: pressed || isSaving ? '#C7C7CC' : '#F5F5F7' }]}>
          <T bold size={16} tone="#000000">{profile ? t('Save') : t('Start dating')}</T>
        </Pressable>
        {!!removed && (
          <Pressable role="button" onPress={() => void remove()} style={[styles.center, { height: 44 }]}>
            <T bold size={14} tone={color.dangerText}>{t('Delete my dating profile')}</T>
          </Pressable>
        )}
      </ScrollView>
    </View>
  );
}

const inputStyle = { minHeight: 48, paddingHorizontal: 14, borderRadius: 16, borderWidth: 1, borderColor: color.edge, backgroundColor: color.card, color: color.white, fontSize: 16 } as const;

function Group({ label, children }: { label: string; children: React.ReactNode }) {
  return <View style={{ gap: 8 }}><T bold size={13} tone={color.muted}>{label}</T>{children}</View>;
}

function Choices<V extends string>({ value, pick, options }: { value?: V; pick: (value: V) => void; options: [V, string][] }) {
  return (
    <View style={[styles.row, { gap: 8 }]}>
      {options.map(([id, label]) => {
        const isOn = value === id;
        return (
          <Pressable key={id} role="radio" aria-checked={isOn} onPress={() => pick(id)}
            style={[styles.center, { flex: 1, height: 44, borderRadius: 22, borderWidth: 1, borderColor: isOn ? color.white : color.edge, backgroundColor: isOn ? color.white : 'transparent' }]}>
            <T bold size={14} tone={isOn ? '#000000' : color.soft}>{label}</T>
          </Pressable>
        );
      })}
    </View>
  );
}

function Stepper({ label, value, change }: { label: string; value: number; change: (by: number) => void }) {
  const button = (by: number) => (
    <Pressable role="button" accessibilityLabel={`${label} ${by > 0 ? '+' : '−'}`} onPress={() => { void Haptics.selectionAsync(); change(by); }} hitSlop={6}
      style={({ pressed }) => [styles.center, { width: 36, height: 36, borderRadius: 18, backgroundColor: pressed ? '#FFFFFF33' : '#FFFFFF14' }]}>
      <Icon name={by > 0 ? 'plus' : 'minus'} size={16} color={color.white} />
    </Pressable>
  );
  return (
    <View style={[styles.row, { flex: 1, gap: 8, height: 52, paddingHorizontal: 8, borderRadius: 16, borderWidth: 1, borderColor: color.edge, backgroundColor: color.card }]}>
      {button(-1)}
      <View style={{ flex: 1, alignItems: 'center' }}>
        <T size={11} tone={color.faint}>{label}</T>
        <T bold size={17} style={{ fontVariant: ['tabular-nums'] }}>{String(value)}</T>
      </View>
      {button(1)}
    </View>
  );
}

type DateView = { id: string; startedAt: number; liked: boolean; matched: boolean; chat?: string; other: { id: string; name: string; age: number; country?: string; bio: string }; video: VideoPass | null };
type Ended = { id: string; how: 'me' | 'them'; matched: boolean; chat?: string };

const backToDating = () => app.set({ livePage: 'dating' });

/** The date screen: looking for someone, then the video date, then the next one. */
export function DatingDate() {
  const [date, setDate] = useState<DateView | null>(null);
  const [round, setRound] = useState(0);
  const [ended, setEnded] = useState<{ name: string; matched: boolean; chat?: string; withId: string }>();
  const [problem, setProblem] = useState<string>();
  const [chat, setChat] = useState<PrivateChat>();
  const [isReporting, setReporting] = useState(false);
  const skipped = useRef<string[]>([]);
  const current = useRef<DateView | null>(null);
  const now = useNow(!!date);
  const next = () => { setDate(null); setEnded(undefined); setRound((one) => one + 1); };

  // Looking: asks every 3 seconds until there's a date.
  useEffect(() => {
    let isDone = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const find = async () => {
      try {
        const response = await talkFetch('dating/find', { method: 'POST', body: JSON.stringify({ skipped: skipped.current }) });
        const answer = (await response.json()) as { date?: DateView | null; error?: string };
        if (isDone) return;
        if (!response.ok) { setProblem(answer.error === 'blocked' ? t('You can’t date right now because of a report.') : answer.error ? t(answer.error) : t('Something went wrong. Try again.')); return; }
        if (answer.date) { current.current = answer.date; setDate(answer.date); void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success); return; }
      } catch { /* tried again soon */ }
      if (!isDone) timer = setTimeout(() => void find(), 3000);
    };
    void find();
    return () => { isDone = true; clearTimeout(timer); };
  }, [round]);

  // On a date: notices a match, and when the other person leaves.
  useEffect(() => {
    if (!date) return;
    let isDone = false;
    const timer = setInterval(async () => {
      try {
        const answer = (await (await talkFetch('dating/date')).json()) as { date: DateView | null; ended?: Ended | null };
        if (isDone) return;
        if (answer.date?.id === date.id) {
          if (answer.date.matched && !date.matched) void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
          current.current = answer.date; setDate(answer.date);
        } else {
          current.current = null; setDate(null);
          setEnded({ name: date.other.name, matched: answer.ended?.matched ?? date.matched, chat: answer.ended?.chat ?? date.chat, withId: date.other.id });
        }
      } catch { /* looked at again soon */ }
    }, 3000);
    return () => { isDone = true; clearInterval(timer); };
  }, [date]);

  // Leaving the screen ends the date, or stops looking.
  useEffect(() => () => {
    const open = current.current;
    if (open) void talkFetch('dating/leave', { method: 'POST', body: JSON.stringify({ date: open.id, how: 'end' }) }).catch(() => {});
    else void talkFetch('dating/stop', { method: 'POST', body: '{}' }).catch(() => {});
  }, []);

  const like = async () => {
    const open = current.current;
    if (!open || open.liked) return;
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    setDate({ ...open, liked: true });
    try {
      const response = await talkFetch('dating/like', { method: 'POST', body: JSON.stringify({ date: open.id }) });
      const answer = (await response.json()) as { date?: DateView };
      if (answer.date) { current.current = answer.date; setDate(answer.date); if (answer.date.matched) void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success); }
    } catch { /* stays liked here; sent again on the next tap */ }
  };
  const leaveDate = async (how: 'skip' | 'end' | 'block' | 'report', why?: string) => {
    const open = current.current;
    current.current = null;
    if (open) {
      skipped.current = [...skipped.current, open.other.id].slice(-100);
      await talkFetch('dating/leave', { method: 'POST', body: JSON.stringify({ date: open.id, how, why }) }).catch(() => undefined);
    }
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    if (how === 'end') {
      if (open?.matched) { setDate(null); setEnded({ name: open.other.name, matched: true, chat: open.chat, withId: open.other.id }); } else backToDating();
    } else if (how === 'skip') next();
    else { setDate(null); setProblem(how === 'report' ? t('Reported and blocked. Huddle will look at it.') : t('Blocked. You won’t meet them again.')); }
  };
  const openChat = (id: string, withId: string, name: string) => setChat({ kind: 'chat', id, withId, name, language: 'English' });

  if (chat) return <MovieTalkRoom chat={chat} close={() => { setChat(undefined); void refreshInbox(); backToDating(); }} />;
  if (problem) {
    return <Stage tone="#1A1B22"><Message icon="flag" title={problem} action={t('Next date')} onAction={() => { setProblem(undefined); next(); }} onDone={backToDating} /></Stage>;
  }
  if (ended) {
    return (
      <Stage tone={ended.matched ? '#4A0F22' : '#1A1B22'}>
        <Message icon={ended.matched ? 'heart' : 'hangUp'} title={ended.matched ? t('You and {name} matched', { name: ended.name }) : t('{name} left the date', { name: ended.name })}
          note={ended.matched ? t('Your chat is in Matches on the Dating page.') : undefined}
          action={ended.matched && ended.chat ? t('Message {name}', { name: ended.name }) : t('Next date')}
          onAction={() => (ended.matched && ended.chat ? openChat(ended.chat, ended.withId, ended.name) : next())} onDone={backToDating} />
      </Stage>
    );
  }
  if (!date) {
    return (
      <Stage tone="#3A0A1A">
        <Searching icon="heart" title={t('Finding someone for you')} note={t('Only people who want to meet you too')} />
        <BottomBar><Round icon="close" label={t('Cancel')} onPress={backToDating} /></BottomBar>
      </Stage>
    );
  }

  const other = date.other;
  const isBlurred = now - date.startedAt < datingBlurSeconds * 1000;
  return (
    <Stage tone="#101119">
      <LiveVideo pass={date.video ?? undefined} sends fallback={<Spotlight name={other.name} />} />
      {isBlurred && (
        <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.center]}>
          <BlurView intensity={80} tint="dark" style={StyleSheet.absoluteFill} />
          <T bold size={22}>{t('Say hi')}</T>
          <T size={14} tone="#FFFFFFB3">{t('Video in {seconds}', { seconds: String(Math.max(1, Math.ceil((date.startedAt + datingBlurSeconds * 1000 - now) / 1000))) })}</T>
        </View>
      )}
      <TopBar>
        <Glass>
          <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: datingTint }} />
          <T bold size={13} style={{ fontVariant: ['tabular-nums'] }}>{clock(date.startedAt, now)}</T>
        </Glass>
        {date.matched && <Glass><Icon name="heart" size={13} color={datingTint} /><T bold size={13}>{t('It’s a match')}</T></Glass>}
      </TopBar>
      <BottomBar column>
        <View style={{ gap: 2 }}>
          <View style={[styles.row, { gap: 8 }]}>
            <T bold size={24} numberOfLines={1} style={{ flexShrink: 1 }}>{`${other.name}, ${other.age}`}</T>
            {!!other.country && <T size={18}>{flagOf(other.country)}</T>}
          </View>
          {!!other.bio && <T size={14} tone="#FFFFFFCC" numberOfLines={2}>{other.bio}</T>}
          {date.liked && !date.matched && <T size={13} tone="#FFFFFF99">{t('You liked {name}. If they like you too, it’s a match.', { name: other.name })}</T>}
        </View>
        <View style={[styles.row, { justifyContent: 'space-evenly', marginTop: 12 }]}>
          <Round icon="flag" label={t('Report')} onPress={() => setReporting(true)} />
          <Round icon="hangUp" label={t('End')} isRed onPress={() => void leaveDate('end')} />
          <HeartButton isOn={date.liked} onPress={() => void like()} />
          <Round icon="next" label={t('Skip')} isWhite onPress={() => void leaveDate('skip')} />
        </View>
      </BottomBar>
      {!canPlayVideo() && <VideoNote />}
      {isReporting && (
        <SwipeSheet close={() => setReporting(false)} header={
          <View style={{ paddingHorizontal: 18, paddingTop: 6, paddingBottom: 10, gap: 4 }}>
            <T bold size={18}>{t('Report {name}', { name: other.name })}</T>
            <T size={13} tone={color.muted}>{t('The date ends and you won’t meet them again. Huddle looks at every report.')}</T>
          </View>
        }>
          <View style={{ paddingHorizontal: 14, paddingBottom: 24, gap: 8 }}>
            {reportReasons.map((reason) => (
              <Pressable key={reason} role="button" onPress={() => { setReporting(false); void leaveDate('report', reason); }}
                style={({ pressed }) => [styles.row, { gap: 12, minHeight: 52, paddingHorizontal: 14, borderRadius: 16, borderWidth: 1, borderColor: color.edge, backgroundColor: pressed ? '#1C1D21' : color.card }]}>
                <Icon name="flag" size={16} color={color.dangerText} />
                <T bold size={15} style={{ flex: 1 }}>{t(reason)}</T>
                <Icon name="next" size={16} color={color.faint} />
              </Pressable>
            ))}
            <Pressable role="button" onPress={() => { setReporting(false); void leaveDate('block'); }} style={[styles.center, { height: 48 }]}>
              <T bold size={15} tone={color.soft}>{t('Just block, don’t report')}</T>
            </Pressable>
          </View>
        </SwipeSheet>
      )}
    </Stage>
  );
}

/** The big heart: pink and filled once tapped. */
function HeartButton({ isOn, onPress }: { isOn: boolean; onPress: () => void }) {
  return (
    <Pressable role="button" accessibilityLabel={t('Like')} aria-pressed={isOn} onPress={onPress} style={{ alignItems: 'center', gap: 6 }}>
      {({ pressed }) => (
        <>
          <View style={[styles.center, { width: 72, height: 72, borderRadius: 36, transform: [{ scale: pressed ? 0.94 : 1 }], backgroundColor: isOn ? datingTint : '#FFFFFF1F', borderWidth: isOn ? 0 : 1, borderColor: `${datingTint}99` }]}>
            <Icon name="heart" size={32} color={isOn ? color.white : datingTint} />
          </View>
          <T bold size={12} tone="#FFFFFFCC">{isOn ? t('Liked') : t('Like')}</T>
        </>
      )}
    </Pressable>
  );
}
