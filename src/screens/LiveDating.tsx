// Dating in the Live tab: short video dates between people, 18 and over. The page shows your dating profile, who
// you want to meet, and your matches; Start opens the date screen, which finds someone who fits both ways. Their
// video is blurred for the first seconds. If both tap the heart, it's a match and a private chat opens for them.
// No one is paid here: there are no paid calls in Dating.
import { useScreenSize } from '../ui/screenSize.ts';
import { BlurView } from 'expo-blur';
import { File, Paths } from 'expo-file-system';
import { Image } from 'expo-image';
import * as Haptics from 'expo-haptics';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Switch, TextInput, View, type ImageStyle, type StyleProp } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { app, useApp } from '../appModel.ts';
import { datingAges, datingBioLength, datingBlurSeconds, datingDistances, datingPhotoLimit, datingProblem, roughDistance, type DatingGender, type DatingPlace, type DatingProfile, type DatingScope, type DatingWant, type SeenPlace } from '../core/dating.ts';
import { homePlaceFrom, homePlaceHere } from '../roughLocation.ts';
import { bioChanges, bioInterestLimit, bioInterests, bioTones, type BioAsk } from '../core/datingBio.ts';
import { t } from '../core/language.ts';
import { flagOf } from '../core/movieTalk.ts';
import { pickDatingPhoto } from '../pictureFiles.ts';
import { photoURI } from '../postMedia.ts';
import { load, save, serverURL } from '../storage.ts';
import { Icon } from '../ui/icons.tsx';
import { Avatar, T, styles } from '../ui/kit.tsx';
import { LiveVideo, canPlayVideo, type VideoPass } from '../ui/LiveVideo.tsx';
import { AIWave } from '../ui/AIWave.tsx';
import { SwipeSheet } from '../ui/SwipeSheet.tsx';
import { color } from '../ui/theme.ts';
import { BottomBar, Glass, Message, Round, Searching, Spotlight, Stage, TopBar, VideoNote, clock, useNow } from './LiveCall.tsx';
import { refreshInbox } from './Live.tsx';
import { homeCountry } from './LiveConnect.tsx';
import { MovieTalkRoom, talkFetch, talkURL, type PrivateChat } from './MovieTalk.tsx';

const datingTint = '#FF375F';
const profileKey = 'huddle.datingProfile';
const reportReasons = ['Nudity or sexual content', 'Inappropriate photo', 'Asked for money or gifts', 'Asked to meet somewhere unsafe', 'Not who they say they are', 'Looks under 18', 'Hate, bullying or threats', 'Something else'] as const;

/** The phone keeps its own copy of each photo, in the profile's order, to send again if the server lost them. */
const photoFilesKey = 'huddle.datingPhotoFiles';
const photoFile = (name: string) => new File(Paths.document, name);
async function keepPhotoFile(image: string) {
  const name = `dating-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.jpg`;
  await photoFile(name).write(image, { encoding: 'base64' });
  return name;
}
const dropPhotoFiles = (names: string[]) => { for (const name of names) { try { const file = photoFile(name); if (file.exists) file.delete(); } catch { /* already gone */ } } };
/** Sends one photo to Huddle's server; its id there, or nothing if it didn't go. */
async function uploadPhoto(image: string) {
  const response = await talkFetch('dating/photo', { method: 'POST', body: JSON.stringify({ image }) });
  return response.ok ? ((await response.json()) as { id: string }).id : undefined;
}

/**
 * This person's dating profile: from the server, or the one this phone saved, sent again with its photos if the
 * server lost it. `draft` is a saved profile the server wouldn't take, such as one from before photos, to fill the form.
 */
function useDatingProfile() {
  const [profile, setProfile] = useState<DatingProfile | null>();
  const [files, setFiles] = useState<string[]>([]);
  const [draft, setDraft] = useState<DatingProfile>();
  useEffect(() => {
    let isDone = false;
    void (async () => {
      const saved = await load<DatingProfile>(profileKey);
      const names = (await load<string[]>(photoFilesKey)) ?? [];
      if (!isDone) setFiles(names);
      try {
        const response = await talkFetch('dating/profile');
        const answer = (await response.json()) as { profile: DatingProfile | null };
        // A profile from before photos: the form opens with it filled in, to add a photo.
        if (answer.profile && !answer.profile.photos?.length) { if (!isDone) { setDraft({ ...answer.profile, photos: [] }); setProfile(null); } return; }
        if (answer.profile || !saved?.photos?.length) { if (!isDone) { if (!answer.profile && saved) setDraft({ ...saved, photos: [] }); setProfile(answer.profile); } return; }
        // The server lost it, as the test server does on a restart: the photos go up again, then the profile.
        const ids: string[] = [];
        for (const name of names) { const file = photoFile(name); const id = file.exists ? await uploadPhoto(await file.base64()) : undefined; if (id) ids.push(id); }
        const again = await talkFetch('dating/profile', { method: 'POST', body: JSON.stringify({ profile: { ...saved, photos: ids } }) });
        if (isDone) return;
        if (again.ok) { const next = ((await again.json()) as { profile: DatingProfile }).profile; setProfile(next); save(profileKey, next); }
        else { setDraft({ ...saved, photos: [] }); setProfile(null); }
      } catch { if (!isDone) setProfile(saved?.photos?.length ? saved : null); }
    })();
    return () => { isDone = true; };
  }, []);
  const keep = (next: DatingProfile | null, nextFiles: string[] = []) => {
    dropPhotoFiles(files.filter((name) => !nextFiles.includes(name)));
    setProfile(next); setFiles(nextFiles); setDraft(undefined);
    save(profileKey, next ?? undefined); save(photoFilesKey, next ? nextFiles : undefined);
  };
  return { profile, files, draft, keep };
}

/** The pass for photos from Huddle's server, which shows them only to signed-in phones. */
let photoPass: Promise<string> | undefined;
export function usePhotoHeaders() {
  const [headers, setHeaders] = useState<Record<string, string>>();
  useEffect(() => {
    let isDone = false;
    photoPass ??= app.aiServer?.talkPass();
    void photoPass?.then((pass) => { if (!isDone) setHeaders({ authorization: `Bearer ${pass}` }); }).catch(() => { photoPass = undefined; });
    return () => { isDone = true; };
  }, []);
  return headers;
}

/** A dating photo from Huddle's server, or from this phone while it's still going up. */
function DatingPhoto({ id, file, style, blur }: { id?: string; file?: string; style: StyleProp<ImageStyle>; blur?: number }) {
  const headers = usePhotoHeaders();
  const source = file ? { uri: photoFile(file).uri } : id && headers ? { uri: talkURL(`dating/photo/${id}`), headers, cacheKey: `dating-${id}` } : undefined;
  if (!source) return <View style={[style as object, { backgroundColor: color.surface }]} />;
  return <Image source={source} style={style} contentFit="cover" blurRadius={blur} transition={150} />;
}

const wantText = (want: DatingWant) => (want === 'f' ? t('Women') : want === 'm' ? t('Men') : t('Everyone'));

/** Find a friend. `inTab`: the Connect tab itself, with no Back and room for the Live bar at the bottom. */
export function LiveDating({ inTab, bottom = 0 }: { inTab?: boolean; bottom?: number } = {}) {
  useApp();
  const insets = useSafeAreaInsets();
  const { profile, files, draft, keep } = useDatingProfile();
  const [isEditing, setEditing] = useState(false);
  const [chat, setChat] = useState<PrivateChat>();
  const [seeing, setSeeing] = useState<{ id: string; name: string; chat: string }>();
  const isConnected = !!serverURL && !!app.aiServer;
  const matches = app.liveInbox?.chats.filter((one) => one.room === 'dating') ?? [];
  useEffect(() => { void refreshInbox(); }, []);

  if (profile === null || isEditing) {
    return <ProfileForm profile={profile ?? draft} files={profile ? files : []} isNew={!profile} close={profile ? () => setEditing(false) : () => app.set({ livePage: undefined })}
      saved={(next, nextFiles) => { keep(next, nextFiles); setEditing(false); }} removed={profile ? () => { keep(null); setEditing(false); } : undefined} />;
  }
  return (
    <View style={{ flex: 1, backgroundColor: color.black }}>
      <Header title={t('Find a friend')} back={inTab ? undefined : () => app.set({ livePage: undefined })} />
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: inTab ? bottom + 30 : insets.bottom + 30, gap: 18 }}>
        {!isConnected && <T size={13} tone={color.muted}>{t('Find a friend needs Huddle’s server, which isn’t connected right now.')}</T>}

        {/* A profile from before locations: one nudge to add where they live. */}
        {profile && !profile.place && (
          <Pressable role="button" onPress={() => setEditing(true)} style={({ pressed }) => [styles.row, { gap: 12, padding: 14, borderRadius: 16, backgroundColor: pressed ? '#FF375F33' : '#FF375F1F', borderWidth: 1, borderColor: '#FF375F55' }]}>
            <Icon name="pin" size={18} color={datingTint} />
            <T bold size={14} style={{ flex: 1, lineHeight: 19 }}>{t('Add where you live to meet people nearby.')}</T>
            <Icon name="next" size={16} color={color.soft} />
          </Pressable>
        )}

        {/* Who they are, and who they want to meet. */}
        {profile && (
          <Pressable role="button" onPress={() => setEditing(true)} style={({ pressed }) => [styles.row, { gap: 14, paddingVertical: 6, opacity: pressed ? 0.7 : 1 }]}>
            <View style={{ padding: 3, borderRadius: 40, borderWidth: 2, borderColor: datingTint }}>
              {profile.photos?.[0] ? <DatingPhoto id={profile.photos[0]} file={files[0]} style={{ width: 64, height: 64, borderRadius: 32 }} /> : <Avatar name={profile.name} size={64} />}
            </View>
            <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
              <T bold size={20} numberOfLines={1}>{`${profile.name}, ${profile.age}`}</T>
              <T size={13} tone={color.muted} numberOfLines={2}>{profile.bio || t('Add a few words about you')}</T>
            </View>
            {/* A bright pill, so it's clear the profile can be changed. */}
            <View style={[styles.row, { gap: 6, height: 36, paddingHorizontal: 14, borderRadius: 18, backgroundColor: '#F5F5F7' }]}>
              <Icon name="compose" size={14} color="#000000" />
              <T bold size={14} tone="#000000">{t('Edit')}</T>
            </View>
          </Pressable>
        )}
        {profile && (
          <View>
            <InfoLine icon="handshake" label={t('Show me')} value={wantText(profile.want)} />
            <InfoLine icon="person" label={t('Ages')} value={`${profile.ageMin}–${profile.ageMax}`} />
            <InfoLine icon="globe" label={t('Where')} value={profile.scope === 'near' ? t('Within {amount} {unit}', { amount: String(roughDistance(profile.distance ?? 25, profile.place?.country).amount), unit: roughDistance(profile.distance ?? 25, profile.place?.country).unit }) : profile.scope === 'world' ? t('Anywhere') : t('My country')} isLast />
          </View>
        )}

        <Pressable role="button" disabled={!isConnected || !profile} onPress={() => { void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium); app.set({ livePage: 'date' }); }}
          style={({ pressed }) => [styles.row, styles.center, { gap: 10, height: 58, borderRadius: 29, backgroundColor: !isConnected ? color.surface : pressed ? '#D92E50' : datingTint }]}>
          <Icon name="video" size={20} color={color.white} />
          <T bold size={17}>{t('Start a video call')}</T>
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
              <Pressable role="button" accessibilityLabel={t('See {name}’s profile', { name: one.name })} hitSlop={6} onPress={() => setSeeing({ id: one.withId, name: one.name, chat: one.id })}>
                {one.photo ? <DatingPhoto id={one.photo} style={{ width: 46, height: 46, borderRadius: 23 }} /> : <Avatar name={one.name} size={46} />}
              </Pressable>
              <View style={{ flex: 1, minWidth: 0 }}>
                <T bold size={16} numberOfLines={1}>{one.name}</T>
                {!!one.place && <T size={12} tone={color.soft} numberOfLines={1}>{placeLine(one.place)}</T>}
                <T size={14} tone={color.muted} numberOfLines={1}>{one.last ? `${one.last.isMine ? `${t('You')}: ` : ''}${one.last.kind === 'sticker' ? t('Sticker') : one.last.kind === 'gif' ? t('GIF') : one.last.kind === 'photo' ? `📷 ${t('Photo')}` : one.last.kind === 'video' ? `🎬 ${t('Video')}` : one.last.kind === 'voice' ? `🎤 ${t('Voice message')}` : one.last.text}` : t('Say hi to {name}', { name: one.name })}</T>
              </View>
              <Icon name="next" size={16} color={color.faint} />
              {i < matches.length - 1 && <View pointerEvents="none" style={{ position: 'absolute', left: 58, right: 0, bottom: 0, height: StyleSheet.hairlineWidth, backgroundColor: color.hairline }} />}
            </Pressable>
          ))}
        </View>

        <Rules />
      </ScrollView>
      {!!seeing && <MatchProfile match={seeing} close={() => setSeeing(undefined)} message={() => { setChat({ kind: 'chat', id: seeing.chat, withId: seeing.id, name: seeing.name, language: 'English' }); setSeeing(undefined); }} />}
      {!!chat && <MovieTalkRoom chat={chat} close={() => { setChat(undefined); void refreshInbox(); }} />}
    </View>
  );
}

function Header({ title, back }: { title: string; back?: () => void }) {
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.row, { gap: 6, paddingTop: insets.top + 6, paddingHorizontal: 10, paddingBottom: 8 }]}>
      {back ? (
        <Pressable role="button" accessibilityLabel={t('Back')} hitSlop={8} onPress={back} style={[styles.center, { width: 44, height: 44 }]}>
          <Icon name="back" size={22} />
        </Pressable>
      ) : <View style={{ width: 10 }} />}
      <T bold size={22} style={{ flex: 1, lineHeight: 27 }}>{title}</T>
    </View>
  );
}

function InfoLine({ icon, label, value, isLast }: { icon: 'handshake' | 'person' | 'globe'; label: string; value: string; isLast?: boolean }) {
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
      <T bold size={12} tone={color.muted} style={{ letterSpacing: 0.6 }}>{t('Rules').toUpperCase()}</T>
      {[t('Everyone is 18 or over.'), t('No nudity or sexual content on video.'), t('Never ask for or send money.'), t('Be who you say you are.'), t('Report anything that feels wrong. It ends the call and blocks them.')].map((rule) => (
        <View key={rule} style={[styles.row, { gap: 10, alignItems: 'flex-start' }]}>
          <View style={{ width: 5, height: 5, borderRadius: 3, marginTop: 8, backgroundColor: color.soft }} />
          <T size={14} tone={color.soft} style={{ flex: 1, lineHeight: 20 }}>{rule}</T>
        </View>
      ))}
    </View>
  );
}

/** Making or changing the dating profile. */
type Slot = { key: string; id?: string; file?: string; status: 'uploading' | 'done' | 'failed' };

function ProfileForm({ profile, files, isNew, close, saved, removed }: { profile?: DatingProfile; files: string[]; isNew: boolean; close: () => void; saved: (profile: DatingProfile, files: string[]) => void; removed?: () => void }) {
  const insets = useSafeAreaInsets();
  const [slots, setSlots] = useState<Slot[]>(() => (profile?.photos ?? []).map((id, i) => ({ key: id, id, file: files[i], status: 'done' })));
  const [choosing, setChoosing] = useState<Slot>();
  const [isAskingAI, setAskingAI] = useState(false);
  const [isWriting, setWriting] = useState(false);
  const [bioBefore, setBioBefore] = useState<string>();
  const [bioProblem, setBioProblem] = useState<string>();
  // The first name from the one Huddle profile, kept in step with it.
  const name = app.profile?.name.split(' ')[0] ?? profile?.name ?? '';
  const [age, setAge] = useState(profile ? String(profile.age) : '');
  const [gender, setGender] = useState<DatingGender | undefined>(profile?.gender);
  const [want, setWant] = useState<DatingWant | undefined>(profile?.want);
  const [ageMin, setAgeMin] = useState(profile?.ageMin ?? 18);
  const [ageMax, setAgeMax] = useState(profile?.ageMax ?? 35);
  const [scope, setScope] = useState<DatingScope>(profile?.scope ?? (profile ? 'my' : 'near'));
  const [place, setPlace] = useState<DatingPlace | undefined>(profile?.place);
  const [showsDistances, setShowsDistances] = useState(false);
  const [distance, setDistance] = useState<number>(profile?.distance ?? 25);
  const [bio, setBio] = useState(profile?.bio ?? '');
  const [agreed, setAgreed] = useState(!isNew);
  const [problem, setProblem] = useState<string>();
  const [isSaving, setSaving] = useState(false);
  const photoIDs = slots.flatMap((one) => (one.status === 'done' && one.id ? [one.id] : []));
  const isUploading = slots.some((one) => one.status === 'uploading');
  const form = { name, age: Number(age), gender, want, ageMin, ageMax, scope, bio, country: place?.country ?? homeCountry(), place, ...(scope === 'near' && { distance }), photos: photoIDs };

  /** Picks a photo and sends it, in place of `replacing` or in the next free slot. */
  const addPhoto = async (replacing?: Slot) => {
    const picked = await pickDatingPhoto();
    if (!picked) return;
    if ('problem' in picked) { setProblem(t(picked.problem)); return; }
    setProblem(undefined);
    const file = await keepPhotoFile(picked.image).catch(() => undefined);
    const key = file ?? `new-${picked.image.slice(-32)}`;
    setSlots((all) => (replacing ? all.map((one) => (one.key === replacing.key ? { key, file, status: 'uploading' } : one)) : [...all, { key, file, status: 'uploading' }]));
    await send1(key, picked.image);
  };
  /** Sends one slot's photo; a failed one shows Try again. */
  const send1 = async (key: string, image: string) => {
    setSlots((all) => all.map((one) => (one.key === key ? { ...one, status: 'uploading' } : one)));
    const id = await uploadPhoto(image).catch(() => undefined);
    setSlots((all) => all.map((one) => (one.key === key ? { ...one, id, status: id ? 'done' : 'failed' } : one)));
  };
  const retry = async (slot: Slot) => { if (slot.file && photoFile(slot.file).exists) await send1(slot.key, await photoFile(slot.file).base64()); else await addPhoto(slot); };
  const makeMain = (slot: Slot) => setSlots((all) => [slot, ...all.filter((one) => one.key !== slot.key)]);
  const removeSlot = (slot: Slot) => setSlots((all) => all.filter((one) => one.key !== slot.key));
  // A new dating profile starts with the Huddle profile photo as its main photo, and its About as the bio.
  const startedFrom = useRef(false);
  useEffect(() => {
    if (startedFrom.current || !isNew) return;
    startedFrom.current = true;
    void (async () => {
      try {
        const about = ((await (await talkFetch('people/me?peek=1')).json()) as { profile?: { bio?: string } | null }).profile?.bio;
        if (about) setBio((before) => before || about.slice(0, datingBioLength));
      } catch { /* the bio stays empty */ }
      const file = app.profile?.photo;
      if (!file) return;
      try {
        const { manipulateAsync, SaveFormat } = await import('expo-image-manipulator');
        const made = await manipulateAsync(photoURI(file), [{ resize: { width: 1080 } }], { compress: 0.7, format: SaveFormat.JPEG, base64: true });
        if (!made.base64) return;
        const kept = await keepPhotoFile(made.base64).catch(() => undefined);
        const key = kept ?? 'profile-photo';
        setSlots((all) => (all.length ? all : [{ key, file: kept, status: 'uploading' }]));
        await send1(key, made.base64);
      } catch { /* they add one themselves */ }
    })();
  });
  /** AI writes the bio, or changes the one typed; Undo brings back what was there. */
  const askAI = async (ask: BioAsk) => {
    setAskingAI(false);
    if (!app.aiServer) { setBioProblem(t('AI needs Huddle’s server, which isn’t connected right now.')); return; }
    setWriting(true); setBioProblem(undefined);
    try {
      const written = await app.writeBio(ask);
      if (written) { setBioBefore(bio); setBio(written); void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success); }
      else setBioProblem(t('AI couldn’t write that. Try again.'));
    } catch (error) {
      setBioProblem(error instanceof Error && error.message ? t(error.message) : t('AI couldn’t write that. Try again.'));
    }
    setWriting(false);
  };
  /** Leaving without saving: photos picked here and not saved go from the phone. */
  const leave = () => { dropPhotoFiles(slots.flatMap((one) => (one.file && !files.includes(one.file) ? [one.file] : []))); close(); };
  const pick = <V,>(set: (value: V) => void, value: V) => { void Haptics.selectionAsync(); set(value); };

  const send = async () => {
    const wrong = datingProblem(form) ?? (agreed ? undefined : 'Agree to the rules first.');
    if (wrong) { setProblem(t(wrong)); return; }
    setSaving(true);
    try {
      const response = await talkFetch('dating/profile', { method: 'POST', body: JSON.stringify({ profile: form }) });
      const answer = (await response.json()) as { profile?: DatingProfile; error?: string };
      if (answer.profile) {
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        const kept = slots.filter((one) => one.status === 'done' && one.id).map((one) => one.file ?? '');
        dropPhotoFiles(files.filter((name) => !kept.includes(name)));
        saved(answer.profile, kept);
      }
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
      <Header title={isNew ? t('Find a friend') : t('Your profile')} back={leave} />
      <ScrollView style={{ flex: 1 }} keyboardDismissMode="interactive" automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: insets.bottom + 30, gap: 22 }}>
        {isNew && (
          <View style={{ gap: 6 }}>
            <T bold size={26} style={{ lineHeight: 32 }}>{t('Meet someone new on a video call')}</T>
            <View style={{ gap: 8, paddingTop: 4 }}>
              {(['Free, for everyone 18 and over', 'Others see only your first name, age, photos and a few words about you', 'Your phone number and exact location are never shown'] as const).map((line) => (
                <View key={line} style={[styles.row, { gap: 10, alignItems: 'flex-start' }]}>
                  <View style={{ marginTop: 2 }}><Icon name="check" size={15} color="#34C759" /></View>
                  <T size={14} tone={color.soft} style={{ flex: 1, lineHeight: 20 }}>{t(line)}</T>
                </View>
              ))}
            </View>
          </View>
        )}
        <Group label={t('Photos')}>
          <PhotoSlots slots={slots} add={() => void addPhoto()} choose={(slot) => (slot.status === 'failed' ? void retry(slot) : setChoosing(slot))} />
          <T size={12} tone={color.faint} style={{ lineHeight: 17 }}>{t('Add 1 to 3 photos of you. The first one is your main photo, so show your face clearly. Not allowed: nudity, photos of only children, other people, or phone numbers and links.')}</T>
        </Group>
        {/* Who they are comes from their one Huddle profile; Dating keeps only its own photos and preferences. */}
        <Pressable role="button" onPress={() => app.set({ livePage: 'me' })} style={[styles.row, { gap: 12, padding: 12, borderRadius: 16, borderWidth: 1, borderColor: color.edge, backgroundColor: color.card }]}>
          <Avatar name={name || '?'} isMe size={40} />
          <View style={{ flex: 1, gap: 2 }}>
            <T bold size={15}>{t('Shown as {name}', { name })}</T>
            <T size={12} tone={color.muted}>{t('From your Huddle profile. Change your name and photo there.')}</T>
          </View>
          <Icon name="next" size={15} color={color.soft} />
        </Pressable>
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
        <Group label={t('Where you live')}>
          <PlacePicker place={place} change={setPlace} />
        </Group>
        <Group label={t('Who to meet')}>
          {/* Nearby is a drop-down of distances; My country and Anywhere sit beside it, as before. */}
          <View style={[styles.row, { gap: 8 }]}>
            {(['near', 'my', 'world'] as const).map((one) => {
              const isOn = scope === one;
              const shown = roughDistance(distance, place?.country ?? homeCountry());
              const label = one === 'near' ? (isOn ? t('Within {amount} {unit}', { amount: String(shown.amount), unit: shown.unit }) : t('Nearby')) : one === 'my' ? t('My country') : t('Anywhere');
              return (
                <Pressable key={one} role="radio" aria-checked={isOn} accessibilityLabel={one === 'near' ? t('Nearby') : label}
                  onPress={() => { void Haptics.selectionAsync(); if (one === 'near') setShowsDistances(isOn ? !showsDistances : true); else setShowsDistances(false); if (!isOn) pick(setScope, one); }}
                  style={[styles.row, { flex: 1, gap: 4, height: 44, borderRadius: 22, justifyContent: 'center', borderWidth: 1, borderColor: isOn ? '#F5F5F7' : color.edge, backgroundColor: isOn ? '#F5F5F7' : 'transparent' }]}>
                  <T bold size={14} numberOfLines={1} tone={isOn ? '#000000' : color.white}>{label}</T>
                  {one === 'near' && <Icon name={showsDistances && isOn ? 'up' : 'down'} size={13} color={isOn ? '#000000' : color.soft} />}
                </Pressable>
              );
            })}
          </View>
          {scope === 'near' && showsDistances && (
            <View style={{ borderRadius: 16, borderWidth: 1, borderColor: color.edge, backgroundColor: '#151517', overflow: 'hidden' }}>
              {datingDistances.map((miles, index) => {
                const isOn = distance === miles;
                const shown = roughDistance(miles, place?.country ?? homeCountry());
                return (
                  <Pressable key={miles} role="radio" aria-checked={isOn} onPress={() => { void Haptics.selectionAsync(); setDistance(miles); setShowsDistances(false); }}
                    style={({ pressed }) => [styles.row, { height: 48, paddingHorizontal: 16, borderTopWidth: index ? 1 : 0, borderColor: color.edge, backgroundColor: pressed ? '#FFFFFF14' : 'transparent' }]}>
                    <T bold={isOn} size={15} style={{ flex: 1 }}>{t('Within {amount} {unit}', { amount: String(shown.amount), unit: shown.unit })}</T>
                    {isOn && <Icon name="check" size={16} color={color.white} />}
                  </Pressable>
                );
              })}
            </View>
          )}
          {scope === 'near' && !place && <T size={12} tone="#F5C451">{t('Add where you live above to meet people nearby.')}</T>}
        </Group>
        <View style={{ gap: 8 }}>
          <View style={[styles.row, { gap: 8 }]}>
            <T bold size={13} tone={color.muted} style={{ flex: 1 }}>{t('About you')}</T>
            <Pressable role="button" accessibilityLabel={bio.trim() ? t('Change your bio with AI') : t('Write your bio with AI')} disabled={isWriting} onPress={() => setAskingAI(true)} hitSlop={6}
              style={({ pressed }) => [styles.row, { gap: 5, height: 30, paddingHorizontal: 11, borderRadius: 15, borderWidth: 1, borderColor: color.edge, backgroundColor: pressed ? '#FFFFFF1A' : color.surface }]}>
              {isWriting ? <AIWave size={5} /> : <><Icon name="sparkle" size={13} color={color.white} /><T bold size={13}>{t('AI')}</T></>}
            </Pressable>
          </View>
          <TextInput accessibilityLabel={t('About you')} value={bio} onChangeText={(text) => { setBio(text); setBioBefore(undefined); }} maxLength={datingBioLength} multiline editable={!isWriting} keyboardAppearance="dark" placeholder={t('Coffee, cricket and long drives')} placeholderTextColor={color.faint}
            style={[inputStyle, { minHeight: 90, paddingTop: 12, paddingBottom: 12, textAlignVertical: 'top', opacity: isWriting ? 0.35 : 1 }]} />
          {isWriting && (
            <View pointerEvents="none" style={[styles.row, { position: 'absolute', left: 0, right: 0, top: 38, height: 90, justifyContent: 'center', gap: 10 }]}>
              <AIWave size={7} />
              <T bold size={14} tone={color.soft}>{t('AI is writing')}</T>
            </View>
          )}
          <View style={[styles.row, { gap: 8 }]}>
            {bioBefore !== undefined && (
              <Pressable role="button" onPress={() => { setBio(bioBefore); setBioBefore(undefined); }} hitSlop={8}><T bold size={13} tone={color.soft}>{t('Undo')}</T></Pressable>
            )}
            {!!bioProblem && <T size={12} tone={color.dangerText} style={{ flex: 1 }}>{bioProblem}</T>}
            <T size={11} tone={color.faint} style={{ marginLeft: 'auto' }}>{`${bio.length}/${datingBioLength}`}</T>
          </View>
        </View>

        <Rules />
        <Pressable role="checkbox" aria-checked={agreed} onPress={() => pick(setAgreed, !agreed)} style={[styles.row, { gap: 12 }]}>
          <View style={[styles.center, { width: 24, height: 24, borderRadius: 7, borderWidth: 1.5, borderColor: agreed ? color.white : color.faint, backgroundColor: agreed ? color.white : 'transparent' }]}>
            {agreed && <Icon name="check" size={15} color="#000000" />}
          </View>
          <T size={14} style={{ flex: 1, lineHeight: 20 }}>{t('I’m 18 or over and I’ll follow the rules.')}</T>
        </Pressable>

        {!!problem && <T size={13} tone={color.dangerText}>{problem}</T>}
        {photoIDs.length === 0 && <T size={13} tone={color.muted} style={{ textAlign: 'center' }}>{isUploading ? t('Your photo is still uploading…') : t('Add at least one photo to start.')}</T>}
        <Pressable role="button" disabled={isSaving || isUploading || photoIDs.length === 0} onPress={() => void send()}
          style={({ pressed }) => [styles.center, { height: 54, borderRadius: 27, backgroundColor: photoIDs.length === 0 || isUploading ? color.surface : pressed || isSaving ? '#C7C7CC' : '#F5F5F7' }]}>
          <T bold size={16} tone={photoIDs.length === 0 || isUploading ? color.faint : '#000000'}>{isNew ? t('Start meeting people') : t('Save')}</T>
        </Pressable>
        {!!removed && (
          <Pressable role="button" onPress={() => void remove()} style={[styles.center, { height: 44 }]}>
            <T bold size={14} tone={color.dangerText}>{t('Delete my Find a friend profile')}</T>
          </Pressable>
        )}
      </ScrollView>
      {isAskingAI && <BioSheet text={bio} close={() => setAskingAI(false)} ask={(one) => void askAI(one)} />}
      {!!choosing && (
        <SwipeSheet close={() => setChoosing(undefined)} header={<View style={{ height: 4 }} />}>
          <View style={{ paddingHorizontal: 14, paddingBottom: insets.bottom + 16, gap: 8 }}>
            {[
              { label: t('Replace'), icon: 'image' as const, run: () => void addPhoto(choosing) },
              ...(slots[0]?.key !== choosing.key ? [{ label: t('Make main photo'), icon: 'star' as const, run: () => makeMain(choosing) }] : []),
              { label: t('Remove'), icon: 'trash' as const, run: () => removeSlot(choosing), isDanger: true },
            ].map((one) => (
              <Pressable key={one.label} role="button" onPress={() => { setChoosing(undefined); one.run(); }}
                style={({ pressed }) => [styles.row, { gap: 12, minHeight: 52, paddingHorizontal: 14, borderRadius: 16, borderWidth: 1, borderColor: color.edge, backgroundColor: pressed ? '#1C1D21' : color.card }]}>
                <Icon name={one.icon} size={18} color={one.isDanger ? color.dangerText : color.white} />
                <T bold size={15} tone={one.isDanger ? color.dangerText : color.white}>{one.label}</T>
              </Pressable>
            ))}
          </View>
        </SwipeSheet>
      )}
    </View>
  );
}

/** AI for the bio: interests and a tone to write one, or quick changes to the one typed. Drag down to close. */
function BioSheet({ text, close, ask }: { text: string; close: () => void; ask: (ask: BioAsk) => void }) {
  const insets = useSafeAreaInsets();
  const [interests, setInterests] = useState<string[]>([]);
  const [tone, setTone] = useState<string>('Friendly');
  const hasText = !!text.trim();
  const toggle = (one: string) => {
    void Haptics.selectionAsync();
    setInterests((all) => (all.includes(one) ? all.filter((other) => other !== one) : all.length < bioInterestLimit ? [...all, one] : all));
  };
  const chip = (label: string, isOn: boolean, onPress: () => void, isDim = false) => (
    <Pressable key={label} role="button" aria-pressed={isOn} onPress={onPress}
      style={[styles.center, { height: 38, paddingHorizontal: 14, borderRadius: 19, borderWidth: 1, borderColor: isOn ? color.white : color.edge, backgroundColor: isOn ? color.white : 'transparent', opacity: isDim ? 0.4 : 1 }]}>
      <T bold size={14} tone={isOn ? '#000000' : color.soft}>{t(label)}</T>
    </Pressable>
  );
  return (
    <SwipeSheet close={close} header={
      <View style={{ paddingHorizontal: 18, paddingTop: 6, paddingBottom: 10, gap: 4 }}>
        <T bold size={18}>{hasText ? t('Change your bio') : t('Write my bio')}</T>
        <T size={13} tone={color.muted}>{hasText ? t('AI keeps your facts and makes nothing up.') : t('Pick up to 3 things you like. AI uses only these.')}</T>
      </View>
    }>
      <View style={{ paddingHorizontal: 16, paddingBottom: insets.bottom + 16, gap: 14 }}>
        {hasText ? (
          <View style={{ gap: 8 }}>
            {bioChanges.map((change) => (
              <Pressable key={change} role="button" onPress={() => ask({ kind: 'change', change, text })}
                style={({ pressed }) => [styles.row, { gap: 12, minHeight: 50, paddingHorizontal: 14, borderRadius: 16, borderWidth: 1, borderColor: color.edge, backgroundColor: pressed ? '#1C1D21' : color.card }]}>
                <Icon name="sparkle" size={15} color={color.soft} />
                <T bold size={15} style={{ flex: 1 }}>{t(change)}</T>
              </Pressable>
            ))}
            <Pressable role="button" onPress={() => ask({ kind: 'write', interests: [], tone: 'Friendly' })} style={[styles.center, { height: 40 }]}>
              <T bold size={14} tone={color.soft}>{t('Write a new one instead')}</T>
            </Pressable>
          </View>
        ) : (
          <>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {bioInterests.map((one) => chip(one, interests.includes(one), () => toggle(one), !interests.includes(one) && interests.length >= bioInterestLimit))}
            </View>
            <T bold size={13} tone={color.muted}>{t('Tone')}</T>
            <View style={[styles.row, { gap: 8 }]}>{bioTones.map((one) => chip(one, tone === one, () => { void Haptics.selectionAsync(); setTone(one); }))}</View>
            <Pressable role="button" onPress={() => ask({ kind: 'write', interests, tone })}
              style={({ pressed }) => [styles.row, styles.center, { gap: 8, height: 52, borderRadius: 26, marginTop: 4, backgroundColor: pressed ? '#C7C7CC' : '#F5F5F7' }]}>
              <Icon name="sparkle" size={16} color="#000000" />
              <T bold size={16} tone="#000000">{t('Write my bio')}</T>
            </Pressable>
          </>
        )}
        <T size={11} tone={color.faint} style={{ textAlign: 'center' }}>{t('Uses one of your Huddle AI answers.')}</T>
      </View>
    </SwipeSheet>
  );
}

/** The photo slots: a big main one and two small ones, each 4:5. An empty one adds a photo. */
function PhotoSlots({ slots, add, choose }: { slots: Slot[]; add: () => void; choose: (slot: Slot) => void }) {
  const { width } = useScreenSize();
  const gap = 10;
  const total = Math.min(width, 600) - 40;
  const small = (total - gap) / 3;
  const main = total - gap - small;
  const height = main * 1.25;
  const one = (index: number, w: number, h: number) => {
    const slot = slots[index];
    const canAdd = !slot && index === slots.length && slots.length < datingPhotoLimit;
    return (
      <Pressable key={index} role="button" accessibilityLabel={slot ? t('Photo {number}', { number: String(index + 1) }) : t('Add a photo')} disabled={!slot && !canAdd}
        onPress={() => (slot ? choose(slot) : add())}
        style={({ pressed }) => [styles.center, { width: w, height: h, borderRadius: 16, overflow: 'hidden', opacity: pressed ? 0.8 : 1,
          borderWidth: slot ? 0 : 1, borderStyle: 'dashed', borderColor: canAdd ? color.soft : color.edge, backgroundColor: color.card }]}>
        {slot ? (
          <>
            <DatingPhoto id={slot.id} file={slot.file} style={StyleSheet.absoluteFill} />
            {slot.status === 'uploading' && <View style={[StyleSheet.absoluteFill, styles.center, { backgroundColor: '#00000080' }]}><ActivityIndicator color={color.white} /></View>}
            {slot.status === 'failed' && (
              <View style={[StyleSheet.absoluteFill, styles.center, { backgroundColor: '#000000B3', gap: 4 }]}>
                <Icon name="up" size={18} color={color.white} /><T bold size={12}>{t('Try again')}</T>
              </View>
            )}
            {index === 0 && slot.status === 'done' && <View style={{ position: 'absolute', left: 8, bottom: 8, paddingHorizontal: 8, paddingVertical: 2, borderRadius: 9, backgroundColor: '#000000A6' }}><T bold size={11}>{t('Main')}</T></View>}
          </>
        ) : canAdd ? <Icon name="plus" size={index === 0 ? 30 : 22} color={color.soft} /> : null}
      </Pressable>
    );
  };
  return (
    <View style={[styles.row, { gap, alignItems: 'flex-start' }]}>
      {one(0, main, height)}
      <View style={{ gap }}>
        {one(1, small, (height - gap) / 2)}
        {one(2, small, (height - gap) / 2)}
      </View>
    </View>
  );
}

const inputStyle = { minHeight: 48, paddingHorizontal: 14, borderRadius: 16, borderWidth: 1, borderColor: color.edge, backgroundColor: color.card, color: color.white, fontSize: 16 } as const;

/** Where the person lives: from the phone's location, or typed and checked on the map. Others see only the city and state. */
function PlacePicker({ place, change }: { place?: DatingPlace; change: (place: DatingPlace | undefined) => void }) {
  const [isTyping, setTyping] = useState(false);
  const [typed, setTyped] = useState({ zip: place?.zip ?? '', city: place?.city ?? '', state: place?.state ?? '' });
  const [isFinding, setFinding] = useState(false);
  const [problem, setProblem] = useState<string>();
  const country = place?.country ?? homeCountry() ?? 'US';
  const here = async () => {
    setFinding(true); setProblem(undefined);
    const found = await homePlaceHere();
    setFinding(false);
    if (found === 'denied') { setProblem(t('Location is off for Huddle. Type your ZIP or city instead.')); setTyping(true); return; }
    if (!found) { setProblem(t('Couldn’t find where you are. Type your ZIP or city instead.')); setTyping(true); return; }
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    change({ ...found, showsCity: place?.showsCity ?? true }); setTyping(false);
  };
  const find = async () => {
    setFinding(true); setProblem(undefined);
    const found = await homePlaceFrom({ ...typed, country });
    setFinding(false);
    if (!found) { setProblem(t('Couldn’t find that place. Check the ZIP or city.')); return; }
    void Haptics.selectionAsync();
    change({ ...found, showsCity: place?.showsCity ?? true }); setTyping(false);
  };
  return (
    <View style={{ gap: 10 }}>
      {place && !isTyping ? (
        <View style={{ borderRadius: 16, borderWidth: 1, borderColor: color.edge, backgroundColor: color.card }}>
          <View style={[styles.row, { gap: 12, padding: 14 }]}>
            <Icon name="pin" size={18} color={color.white} />
            <View style={{ flex: 1, gap: 2 }}>
              <T bold size={15}>{[place.city, place.state].filter(Boolean).join(', ') || flagOf(place.country)}</T>
              <T size={12} tone={color.muted}>{[place.zip, `${flagOf(place.country)} ${place.country}`].filter(Boolean).join(' · ')}</T>
            </View>
            <Pressable role="button" hitSlop={8} onPress={() => setTyping(true)}><T bold size={14} tone={color.soft}>{t('Change')}</T></Pressable>
          </View>
          <View style={[styles.row, { gap: 12, paddingHorizontal: 14, paddingVertical: 10, borderTopWidth: 0.5, borderColor: '#FFFFFF1F' }]}>
            <View style={{ flex: 1, gap: 2 }}>
              <T bold size={14}>{t('Show my city')}</T>
              <T size={12} tone={color.muted}>{place.showsCity ? t('Others see your city and state, and about how far you are.') : t('Others see only your state, and about how far you are.')}</T>
            </View>
            <Switch value={place.showsCity} onValueChange={(showsCity) => change({ ...place, showsCity })} accessibilityLabel={t('Show my city')} />
          </View>
        </View>
      ) : (
        <>
          <Pressable role="button" disabled={isFinding} onPress={() => void here()}
            style={({ pressed }) => [styles.row, styles.center, { gap: 8, height: 48, borderRadius: 24, backgroundColor: pressed ? '#C7C7CC' : '#F5F5F7', opacity: isFinding ? 0.6 : 1 }]}>
            {isFinding ? <ActivityIndicator color="#000000" /> : <Icon name="pin" size={17} color="#000000" />}
            <T bold size={15} tone="#000000">{t('Use my location')}</T>
          </Pressable>
          {!isTyping ? (
            <Pressable role="button" onPress={() => setTyping(true)} style={[styles.center, { height: 36 }]}><T bold size={14} tone={color.soft}>{t('Or type your ZIP or city')}</T></Pressable>
          ) : (
            <View style={{ gap: 8 }}>
              <View style={[styles.row, { gap: 8 }]}>
                <TextInput accessibilityLabel={t('ZIP or postal code')} value={typed.zip} onChangeText={(zip) => setTyped({ ...typed, zip: zip.slice(0, 12) })} placeholder={t('ZIP')} placeholderTextColor={color.faint} keyboardAppearance="dark" autoCapitalize="characters" style={[inputStyle, { width: 110 }]} />
                <TextInput accessibilityLabel={t('City')} value={typed.city} onChangeText={(city) => setTyped({ ...typed, city: city.slice(0, 60) })} placeholder={t('City')} placeholderTextColor={color.faint} keyboardAppearance="dark" style={[inputStyle, { flex: 1 }]} />
              </View>
              <View style={[styles.row, { gap: 8 }]}>
                <TextInput accessibilityLabel={t('State')} value={typed.state} onChangeText={(state) => setTyped({ ...typed, state: state.slice(0, 60) })} placeholder={t('State')} placeholderTextColor={color.faint} keyboardAppearance="dark" style={[inputStyle, { flex: 1 }]} />
                <View style={[inputStyle, styles.row, { gap: 6, justifyContent: 'center' }]}><T size={16}>{flagOf(country)}</T><T bold size={14}>{country}</T></View>
              </View>
              <Pressable role="button" disabled={isFinding || (!typed.zip.trim() && !typed.city.trim())} onPress={() => void find()}
                style={({ pressed }) => [styles.row, styles.center, { gap: 8, height: 46, borderRadius: 23, borderWidth: 1, borderColor: color.edge, backgroundColor: pressed ? '#26262A' : color.surface, opacity: isFinding || (!typed.zip.trim() && !typed.city.trim()) ? 0.5 : 1 }]}>
                {isFinding ? <ActivityIndicator color={color.white} /> : <T bold size={15}>{t('Find it')}</T>}
              </Pressable>
              {place && <Pressable role="button" onPress={() => setTyping(false)} style={[styles.center, { height: 32 }]}><T bold size={13} tone={color.muted}>{t('Cancel')}</T></Pressable>}
            </View>
          )}
        </>
      )}
      {!!problem && <T size={12} tone="#FF6961">{problem}</T>}
      <T size={12} tone={color.faint} style={{ lineHeight: 17 }}>{t('Your ZIP and exact spot are never shown. Huddle uses them only to find people nearby.')}</T>
    </View>
  );
}

/** Where a date or a match lives, as one line: "Dallas, Texas 🇺🇸 · about 12 mi away". */
export function placeLine(place: SeenPlace | undefined, country?: string) {
  if (!place) return country ? flagOf(country) : '';
  const where = [[place.city, place.state].filter(Boolean).join(', '), flagOf(place.country)].filter(Boolean).join(' ');
  const far = place.distance && (place.distance.kind === 'under' ? t('less than {amount} {unit} away', { amount: String(place.distance.amount), unit: place.distance.unit })
    : t('about {amount} {unit} away', { amount: String(place.distance.amount), unit: place.distance.unit }));
  return [where, far].filter(Boolean).join(' · ');
}

type DatingCard = { id: string; name: string; age: number; bio: string; country?: string; place?: SeenPlace; photos: string[] };

/** Someone's full dating profile: every photo, their age, where they are, and their bio. Only matches and dates see it. */
function DatingProfileSheet({ person, close, children }: { person: DatingCard; close: () => void; children?: ReactNode }) {
  const insets = useSafeAreaInsets();
  const { width } = useScreenSize();
  const size = width - 40;
  return (
    <SwipeSheet close={close} style={{ maxHeight: '92%' }}>
      <ScrollView contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: insets.bottom + 20, gap: 14 }}>
        {person.photos.length > 0 && (
          <ScrollView horizontal pagingEnabled showsHorizontalScrollIndicator={false} style={{ width: size, borderRadius: 18 }}>
            {person.photos.map((id) => <DatingPhoto key={id} id={id} style={{ width: size, height: size * 1.25 }} />)}
          </ScrollView>
        )}
        {person.photos.length > 1 && <T size={12} tone={color.muted} style={{ textAlign: 'center' }}>{t('Swipe for more photos')}</T>}
        <T bold size={24}>{`${person.name}, ${person.age}`}</T>
        {(!!person.place || !!person.country) && (
          <View style={[styles.row, { gap: 6 }]}><Icon name="pin" size={14} color={color.soft} /><T size={14} tone={color.soft}>{placeLine(person.place, person.country)}</T></View>
        )}
        {!!person.bio && <T size={15} style={{ lineHeight: 22 }}>{person.bio}</T>}
        {children}
        <T size={12} tone={color.faint} style={{ lineHeight: 17 }}>{t('Your Find a friend profile is only shown to people you call and your matches, never on your Huddle profile.')}</T>
      </ScrollView>
    </SwipeSheet>
  );
}

/** A match's dating profile from Matches, with Message, Unmatch and Report. */
function MatchProfile({ match, close, message }: { match: { id: string; name: string; chat: string }; close: () => void; message: () => void }) {
  const [person, setPerson] = useState<DatingCard | null>();
  const [isReporting, setReporting] = useState(false);
  useEffect(() => {
    let isDone = false;
    void talkFetch(`dating/match/${encodeURIComponent(match.id)}`)
      .then(async (response) => { if (!isDone) setPerson(response.ok ? ((await response.json()) as { profile: DatingCard }).profile : null); })
      .catch(() => { if (!isDone) setPerson(null); });
    return () => { isDone = true; };
  }, [match.id]);
  const leave = (how: 'unmatch' | 'report', why?: string) => {
    void talkFetch(`dating/${how}/${encodeURIComponent(match.id)}`, { method: 'POST', body: JSON.stringify({ why }) }).catch(() => {}).finally(() => { void refreshInbox(); });
    close();
  };
  if (person === undefined) return null;
  if (person === null) {
    return <SwipeSheet close={close}><T size={14} tone={color.muted} style={{ textAlign: 'center', padding: 30 }}>{t('This profile isn’t available.')}</T></SwipeSheet>;
  }
  return (
    <DatingProfileSheet person={person} close={close}>
      {isReporting ? (
        <View style={{ gap: 2 }}>
          <T bold size={16} style={{ paddingBottom: 6 }}>{t('Why are you reporting {name}?', { name: person.name })}</T>
          {reportReasons.map((why) => (
            <Pressable key={why} role="button" onPress={() => leave('report', why)} style={({ pressed }) => [{ paddingVertical: 13, borderBottomWidth: 0.5, borderColor: '#FFFFFF1F', opacity: pressed ? 0.6 : 1 }]}>
              <T size={15}>{t(why)}</T>
            </Pressable>
          ))}
        </View>
      ) : (
        <>
          <Pressable role="button" onPress={message} style={({ pressed }) => [styles.row, styles.center, { gap: 8, height: 48, borderRadius: 24, backgroundColor: pressed ? '#C92E4D' : datingTint }]}>
            <Icon name="chats" size={16} color={color.white} /><T bold size={15}>{t('Message {name}', { name: person.name })}</T>
          </Pressable>
          <View style={[styles.row, { gap: 22, justifyContent: 'center' }]}>
            <Pressable role="button" hitSlop={8} onPress={() => leave('unmatch')}><T bold size={14} tone={color.soft}>{t('Unmatch')}</T></Pressable>
            <Pressable role="button" hitSlop={8} onPress={() => setReporting(true)}><T bold size={14} tone="#FF6961">{t('Report')}</T></Pressable>
          </View>
          <T size={12} tone={color.faint} style={{ textAlign: 'center' }}>{t('Unmatching closes your chat, and you won’t meet again.')}</T>
        </>
      )}
    </DatingProfileSheet>
  );
}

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

type DateView = { id: string; startedAt: number; liked: boolean; matched: boolean; chat?: string; other: { id: string; name: string; age: number; country?: string; place?: SeenPlace; bio: string; photos: string[] }; video: VideoPass | null };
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
  const [seesProfile, setSeesProfile] = useState(false);
  const [viewing, setViewing] = useState<number>();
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
        if (!response.ok) { setProblem(answer.error === 'blocked' ? t('You can’t use Find a friend right now because of a report.') : answer.error ? t(answer.error) : t('Something went wrong. Try again.')); return; }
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
    return <Stage tone="#1A1B22"><Message icon="flag" title={problem} action={t('Next person')} onAction={() => { setProblem(undefined); next(); }} onDone={backToDating} /></Stage>;
  }
  if (ended) {
    return (
      <Stage tone={ended.matched ? '#4A0F22' : '#1A1B22'}>
        <Message icon={ended.matched ? 'heart' : 'hangUp'} title={ended.matched ? t('You and {name} matched', { name: ended.name }) : t('{name} left the call', { name: ended.name })}
          note={ended.matched ? `${t('Your chat is in Matches on the Find a friend page.')}\n\n${t('Meeting in person? Meet somewhere public, tell a friend where you’re going, get there and back on your own, and don’t share your home address. Video call again first if you’re unsure.')}` : undefined}
          action={ended.matched && ended.chat ? t('Message {name}', { name: ended.name }) : t('Next person')}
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

  const other = { ...date.other, photos: date.other.photos ?? [] };
  const isBlurred = now - date.startedAt < datingBlurSeconds * 1000;
  return (
    <Stage tone="#101119">
      <LiveVideo pass={date.video ?? undefined} sends canSwap={!isBlurred} fallback={other.photos[0] ? <DatingPhoto id={other.photos[0]} style={StyleSheet.absoluteFill} /> : <Spotlight name={other.name} />} over={isBlurred && (
        <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.center]}>
          {!!other.photos[0] && <DatingPhoto id={other.photos[0]} style={StyleSheet.absoluteFill} blur={30} />}
          <BlurView intensity={80} tint="dark" style={StyleSheet.absoluteFill} />
          <T bold size={22}>{t('Say hi')}</T>
          <T size={14} tone="#FFFFFFB3">{t('Video in {seconds}', { seconds: String(Math.max(1, Math.ceil((date.startedAt + datingBlurSeconds * 1000 - now) / 1000))) })}</T>
        </View>
      )} />
      <TopBar>
        <Glass>
          <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: datingTint }} />
          <T bold size={13} style={{ fontVariant: ['tabular-nums'] }}>{clock(date.startedAt, now)}</T>
        </Glass>
        {date.matched && <Glass><Icon name="heart" size={13} color={datingTint} /><T bold size={13}>{t('It’s a match')}</T></Glass>}
      </TopBar>
      <BottomBar column>
        <View style={{ gap: 2 }}>
          {other.photos.length > 0 && (
            <View style={[styles.row, { gap: 6, marginBottom: 6 }]}>
              {other.photos.map((id, i) => (
                <Pressable key={id} role="button" accessibilityLabel={t('See {name}’s photos', { name: other.name })} onPress={() => setViewing(i)}>
                  <DatingPhoto id={id} style={{ width: 40, height: 50, borderRadius: 8, borderWidth: 1, borderColor: '#FFFFFF40' }} />
                </Pressable>
              ))}
            </View>
          )}
          <Pressable role="button" accessibilityLabel={t('See {name}’s profile', { name: other.name })} onPress={() => setSeesProfile(true)} style={[styles.row, { gap: 8 }]}>
            <T bold size={24} numberOfLines={1} style={{ flexShrink: 1 }}>{`${other.name}, ${other.age}`}</T>
            {!other.place && !!other.country && <T size={18}>{flagOf(other.country)}</T>}
            <Icon name="next" size={14} color="#FFFFFF99" />
          </Pressable>
          {!!other.place && <View style={[styles.row, { gap: 5 }]}><Icon name="pin" size={13} color="#FFFFFFCC" /><T size={13} tone="#FFFFFFCC" numberOfLines={1}>{placeLine(other.place)}</T></View>}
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
      {viewing !== undefined && <PhotoViewer photos={other.photos} first={viewing} close={() => setViewing(undefined)} />}
      {seesProfile && <DatingProfileSheet person={other} close={() => setSeesProfile(false)} />}
      {isReporting && (
        <SwipeSheet close={() => setReporting(false)} header={
          <View style={{ paddingHorizontal: 18, paddingTop: 6, paddingBottom: 10, gap: 4 }}>
            <T bold size={18}>{t('Report {name}', { name: other.name })}</T>
            <T size={13} tone={color.muted}>{t('The call ends and you won’t meet them again. Huddle looks at every report.')}</T>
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

/** Their photos, big, side by side to swipe through. Drag down to close. */
function PhotoViewer({ photos, first, close }: { photos: string[]; first: number; close: () => void }) {
  const { width } = useScreenSize();
  const insets = useSafeAreaInsets();
  const size = width - 28;
  return (
    <SwipeSheet close={close} dragsAnywhere header={<View style={{ height: 4 }} />}>
      <ScrollView horizontal pagingEnabled showsHorizontalScrollIndicator={false} contentOffset={{ x: first * size, y: 0 }} style={{ marginHorizontal: 14 }}>
        {photos.map((id) => <DatingPhoto key={id} id={id} style={{ width: size, height: size * 1.25, borderRadius: 18 }} />)}
      </ScrollView>
      <View style={{ height: insets.bottom + 16 }} />
    </SwipeSheet>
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
