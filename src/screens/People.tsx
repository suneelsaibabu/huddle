// Everyone's public Huddle profile: your own (edit it, see your followers and who you follow), the quick sheet when
// you tap someone's name, and the parts the person page uses. Separate from the dating profile, which only matches
// see. The phone number is never shown.
import * as Haptics from 'expo-haptics';
import { Image } from 'expo-image';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, TextInput, View } from 'react-native';
import { Modal } from '../ui/Modal.tsx';
import { AIWave } from '../ui/AIWave.tsx';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { app, useApp } from '../appModel.ts';
import { t } from '../core/language.ts';
import { liveFollowID, liveLanguages, type StarField } from '../core/liveConnect.ts';
import { flagOf } from '../core/movieTalk.ts';
import { photoURI, pickProfilePhoto } from '../postMedia.ts';
import { PhotoViewer } from './ChatExtras.tsx';
import { myPhoto } from '../ui/myPhoto.ts';
import { syncPublicProfile } from '../profileSync.ts';
import { serverURL } from '../storage.ts';
import { Icon } from '../ui/icons.tsx';
import { Avatar, T, styles } from '../ui/kit.tsx';
import { SwipeSheet } from '../ui/SwipeSheet.tsx';
import { color } from '../ui/theme.ts';
import { VerifiedBadge } from '../ui/VerifiedBadge.tsx';
import { FollowButton, sendFollows } from './LiveFollow.tsx';
import { homeCountry } from './LiveConnect.tsx';
import { usePhotoHeaders } from './LiveDating.tsx';
import { MovieTalkRoom, talkFetch, talkURL, type PrivateChat } from './MovieTalk.tsx';

const isConnected = () => !!serverURL && !!app.aiServer;
export const interests = [
  ['movies', '🎬 Movies'], ['music', '🎵 Music'], ['travel', '✈️ Travel'], ['friendship', '🤝 Friendship'], ['fitness', '💪 Fitness'], ['food', '🍜 Food'],
  ['sports', '🏏 Sports'], ['books', '📚 Books'], ['gaming', '🎮 Gaming'], ['tech', '💻 Tech'], ['art', '🎨 Art'], ['motivation', '🔥 Motivation'],
] as const;
const interestName = (id: string) => t(interests.find(([one]) => one === id)?.[1] ?? id);

export type PersonView = {
  id: string; name: string; kind: 'person' | 'star' | 'connect' | 'creator'; isVerified: boolean; knownFor?: string; field?: StarField; photo?: string; bio?: string; city?: string;
  country?: string; interests: string[]; languages: string[]; isPrivate: boolean; canFollow: boolean; followers: number; following: number;
  isFollowed: boolean; followsMe: boolean; isFriend: boolean; isLive: boolean;
};
export type PersonInList = Pick<PersonView, 'id' | 'name' | 'kind' | 'isVerified' | 'knownFor' | 'photo' | 'isFollowed' | 'followsMe' | 'isLive' | 'isPrivate'>;
type MyProfile = { name: string; bio: string; city?: string; country?: string; interests: string[]; languages: string[]; visibility: 'everyone' | 'followers' | 'me'; photo?: string };

/** Someone's profile photo, or their initials. A red ring when they're live. */
export function PersonPhoto({ photo, name, size, isLive }: { photo?: string; name: string; size: number; isLive?: boolean }) {
  const headers = usePhotoHeaders();
  const face = photo && headers
    ? <Image source={{ uri: talkURL(`people/photo/${photo}`), headers, cacheKey: `person-${photo}` }} style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: color.surface }} contentFit="cover" transition={150} />
    : <Avatar name={name} size={size} />;
  if (!isLive) return face;
  return (
    <View>
      <View style={{ padding: 2.5, borderRadius: size, backgroundColor: '#E5484D' }}><View style={{ padding: 2, borderRadius: size, backgroundColor: color.black }}>{face}</View></View>
      <View style={{ position: 'absolute', bottom: -4, alignSelf: 'center', paddingHorizontal: 5, height: 16, borderRadius: 4, justifyContent: 'center', backgroundColor: '#E5484D', borderWidth: 1.5, borderColor: color.black }}>
        <T bold size={9} style={{ letterSpacing: 0.5 }}>{t('LIVE')}</T>
      </View>
    </View>
  );
}

/** Someone's public profile, asked for again every 20 seconds while shown. Null if it isn't there for this person. */
export function usePerson(id?: string) {
  const [person, setPerson] = useState<PersonView | null>();
  const [turn, setTurn] = useState(0);
  useEffect(() => {
    if (!id || !isConnected()) return;
    let isDone = false;
    const look = async () => {
      try {
        const response = await talkFetch(`people/${encodeURIComponent(id)}`);
        if (!isDone) setPerson(response.ok ? ((await response.json()) as { person: PersonView }).person : null);
      } catch { /* tried again soon */ }
    };
    void look();
    const timer = setInterval(() => void look(), 20_000);
    return () => { isDone = true; clearInterval(timer); };
  }, [id, turn]);
  return { person, refresh: () => setTurn((one) => one + 1) };
}

/** Followers and following counts, with the change from a Follow tapped here shown at once. */
export function useShownFollowers(person?: PersonView | null) {
  useApp();
  const isFollowing = !!person && app.follows.includes(liveFollowID(person.id));
  return person ? Math.max(0, person.followers + (isFollowing === person.isFollowed ? 0 : isFollowing ? 1 : -1)) : 0;
}

/** Message, for Friends who follow each other: opens or starts a private chat. */
export function MessageButton({ person }: { person: PersonView }) {
  useApp();
  const [chat, setChat] = useState<PrivateChat>();
  const [problem, setProblem] = useState<string>();
  const isFriend = person.followsMe && app.follows.includes(liveFollowID(person.id));
  if (!isFriend) {
    return person.followsMe
      ? <T size={12} tone={color.muted} style={{ textAlign: 'center' }}>{t('{name} follows you. Follow back to message.', { name: person.name.split(' ')[0] })}</T>
      : null;
  }
  const open = async () => {
    setProblem(undefined);
    try {
      const response = await talkFetch(`people/${encodeURIComponent(person.id)}/chat`, { method: 'POST', body: '{}' });
      const answer = (await response.json()) as { chat?: string; error?: string };
      if (answer.chat) setChat({ kind: 'chat', id: answer.chat, withId: person.id, name: person.name, language: 'English' });
      else setProblem(t(answer.error ?? 'Something went wrong. Try again.'));
    } catch { setProblem(t('Something went wrong. Try again.')); }
  };
  return (
    <>
      <Pressable role="button" onPress={() => void open()} style={({ pressed }) => [styles.row, styles.center, { gap: 6, height: 34, paddingHorizontal: 14, borderRadius: 17, borderWidth: 1, borderColor: color.edge, backgroundColor: pressed ? '#262628' : color.surface }]}>
        <Icon name="chats" size={14} color={color.white} /><T bold size={13}>{t('Message')}</T>
      </Pressable>
      {!!problem && <T size={12} tone="#FF6961">{problem}</T>}
      {chat && <Modal visible animationType="slide" onRequestClose={() => setChat(undefined)}><View style={{ flex: 1, backgroundColor: color.black }}><MovieTalkRoom chat={chat} close={() => setChat(undefined)} /></View></Modal>}
    </>
  );
}

/** Bio, interests, city and languages, for the sheet and the person page. */
export function PersonFacts({ person }: { person: PersonView }) {
  if (person.isPrivate) {
    return (
      <View style={[styles.row, { gap: 10, padding: 14, borderRadius: 16, borderWidth: 1, borderColor: color.edge, backgroundColor: color.card }]}>
        <Icon name="lock" size={16} color={color.soft} />
        <T size={13} tone={color.soft} style={{ flex: 1, lineHeight: 18 }}>{t('This profile is private.')}</T>
      </View>
    );
  }
  return (
    <View style={{ gap: 12 }}>
      {!!person.bio && <T size={15} style={{ lineHeight: 22 }}>{person.bio}</T>}
      {(!!person.city || !!person.country) && (
        <View style={[styles.row, { gap: 6 }]}><Icon name="pin" size={14} color={color.muted} /><T size={14} tone={color.soft}>{[person.city, person.country && `${flagOf(person.country)} ${person.country}`].filter(Boolean).join(' · ')}</T></View>
      )}
      {person.interests.length > 0 && (
        <View style={[styles.row, { gap: 6, flexWrap: 'wrap' }]}>
          {person.interests.map((one) => <View key={one} style={{ paddingHorizontal: 11, height: 30, borderRadius: 15, justifyContent: 'center', backgroundColor: '#FFFFFF14' }}><T size={13}>{interestName(one)}</T></View>)}
        </View>
      )}
      {person.languages.length > 0 && <T size={13} tone={color.muted}>{`${t('Speaks')} ${person.languages.map((one) => t(one)).join(', ')}`}</T>}
    </View>
  );
}

const reportReasons = ['Fake profile', 'Inappropriate photo', 'Hate, bullying or threats', 'Spam', 'Looks under 18', 'Something else'] as const;

/** The quick sheet when you tap someone's name: who they are, Follow, Message for Friends, and Report or Block. */
export function PersonSheet({ id, name, close, note }: { id: string; name: string; close: () => void; note?: string }) {
  useApp();
  const insets = useSafeAreaInsets();
  const { person } = usePerson(id);
  const followers = useShownFollowers(person);
  const [isReporting, setReporting] = useState(false);
  const headers = usePhotoHeaders();
  const [seesPhoto, setSeesPhoto] = useState(false);
  const [done, setDone] = useState<string>();
  const shown = person?.name ?? name;
  const leave = (how: 'block' | 'report', why?: string) => {
    if (app.follows.includes(liveFollowID(id))) { app.follow(liveFollowID(id), false); sendFollows(); }
    void (how === 'report'
      ? talkFetch(`people/${encodeURIComponent(id)}/report`, { method: 'POST', body: JSON.stringify({ why }) })
      : talkFetch('block', { method: 'POST', body: JSON.stringify({ who: id }) })).catch(() => {});
    setDone(how === 'report' ? t('Thanks. Huddle will look at it, and you won’t see {name} again.', { name: shown }) : t('Blocked. You won’t see {name} again.', { name: shown }));
  };
  return (
    <SwipeSheet close={close}>
      <View style={{ paddingHorizontal: 20, paddingBottom: insets.bottom + 18, gap: 14 }}>
        {done ? <T size={15} tone={color.soft} style={{ textAlign: 'center', paddingVertical: 20 }}>{done}</T> : isReporting ? (
          <View style={{ gap: 4 }}>
            <T bold size={18} style={{ paddingBottom: 6 }}>{t('Why are you reporting {name}?', { name: shown })}</T>
            {reportReasons.map((why) => (
              <Pressable key={why} role="button" onPress={() => leave('report', why)} style={({ pressed }) => [{ paddingVertical: 14, borderBottomWidth: 0.5, borderColor: '#FFFFFF1F', opacity: pressed ? 0.6 : 1 }]}>
                <T size={16}>{t(why)}</T>
              </Pressable>
            ))}
          </View>
        ) : (
          <>
            <View style={[styles.row, { gap: 14 }]}>
              <Pressable role="button" accessibilityLabel={t('See photo')} disabled={!person?.photo || !headers} onPress={() => setSeesPhoto(true)}>
                <PersonPhoto photo={person?.photo} name={shown} size={68} isLive={person?.isLive} />
              </Pressable>
              {seesPhoto && !!person?.photo && !!headers && <PhotoViewer uri={talkURL(`people/photo/${person.photo}`)} headers={headers} close={() => setSeesPhoto(false)} />}
              <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
                <View style={[styles.row, { gap: 5 }]}>
                  <T bold size={20} numberOfLines={1} style={{ flexShrink: 1 }}>{shown}</T>
                  {person?.isVerified && <VerifiedBadge size={18} />}
                </View>
                {!!person?.knownFor && <T size={13} tone={color.muted} numberOfLines={1}>{person.knownFor}</T>}
                {person && (
                  <T size={13} tone={color.muted}>
                    <T bold size={13}>{followers.toLocaleString()}</T>{` ${t(followers === 1 ? 'follower' : 'followers')} · `}<T bold size={13}>{person.following.toLocaleString()}</T>{` ${t('following')}`}
                  </T>
                )}
              </View>
            </View>
            {person === undefined && isConnected() && <ActivityIndicator color={color.muted} />}
            {person === null && <T size={13} tone={color.muted}>{t('This profile isn’t available.')}</T>}
            {person && <PersonFacts person={person} />}
            {!!note && <T size={12} tone={color.faint}>{note}</T>}
            {person && (
              <View style={[styles.row, { gap: 8, flexWrap: 'wrap' }]}>
                {person.canFollow && <FollowButton id={id} name={shown} />}
                <MessageButton person={person} />
                <View style={{ flex: 1 }} />
                <Pressable role="button" onPress={() => { close(); app.set({ tab: 'live', livePage: 'star', liveStar: { id, name: shown } }); }} hitSlop={8}>
                  <T bold size={13} tone={color.soft}>{t('See full profile')}</T>
                </Pressable>
              </View>
            )}
            <View style={[styles.row, { gap: 18, justifyContent: 'center', paddingTop: 4 }]}>
              <Pressable role="button" onPress={() => setReporting(true)} hitSlop={8}><T bold size={14} tone="#FF6961">{t('Report')}</T></Pressable>
              <Pressable role="button" onPress={() => leave('block')} hitSlop={8}><T bold size={14} tone="#FF6961">{t('Block')}</T></Pressable>
            </View>
          </>
        )}
      </View>
    </SwipeSheet>
  );
}

/** A list of people, for Followers and Following: tap for their page; on your own Followers, Remove. */
export function PeopleList({ people, canRemove, removed }: { people: PersonInList[]; canRemove?: boolean; removed?: (id: string) => void }) {
  return (
    <View>
      {people.map((one, i) => (
        <Pressable key={one.id} role="button" onPress={() => app.set({ livePage: 'star', liveStar: { id: one.id, name: one.name, from: 'me' } })}
          style={({ pressed }) => [styles.row, { gap: 12, paddingVertical: 10, borderBottomWidth: i === people.length - 1 ? 0 : 0.5, borderColor: '#FFFFFF1A', opacity: pressed ? 0.7 : 1 }]}>
          <PersonPhoto photo={one.photo} name={one.name} size={46} isLive={one.isLive} />
          <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
            <View style={[styles.row, { gap: 5 }]}>
              <T bold size={15} numberOfLines={1} style={{ flexShrink: 1 }}>{one.name}</T>
              {one.isVerified && <VerifiedBadge size={15} />}
            </View>
            <T size={13} tone={color.muted} numberOfLines={1}>{one.isFollowed && one.followsMe ? t('Friends') : one.followsMe ? t('Follows you') : one.knownFor ?? ''}</T>
          </View>
          {canRemove ? (
            <Pressable role="button" onPress={() => { void Haptics.selectionAsync(); void talkFetch(`people/followers/${encodeURIComponent(one.id)}/remove`, { method: 'POST', body: '{}' }).catch(() => {}); removed?.(one.id); }}
              style={({ pressed }) => [styles.center, { height: 32, paddingHorizontal: 12, borderRadius: 16, borderWidth: 1, borderColor: color.edge, backgroundColor: pressed ? '#262628' : color.surface }]}>
              <T bold size={13} tone={color.soft}>{t('Remove')}</T>
            </Pressable>
          ) : <FollowButton id={one.id} name={one.name} />}
        </Pressable>
      ))}
    </View>
  );
}

/** Your own profile: how others see it, Edit, and your Followers and Following, with new followers first. */
export function MyProfilePage() {
  useApp();
  const insets = useSafeAreaInsets();
  const [saved, setSaved] = useState<MyProfile | null>();
  const [me, setMe] = useState<PersonView>();
  const [fresh, setFresh] = useState<(PersonInList & { at: number })[]>([]);
  const [isEditing, setEditing] = useState(false);
  const [seesPhoto, setSeesPhoto] = useState(false);
  const [tab, setTab] = useState<'followers' | 'following'>('followers');
  const [list, setList] = useState<PersonInList[]>();
  const [turn, setTurn] = useState(0);
  useEffect(() => {
    if (!isConnected()) return;
    let isDone = false;
    void (async () => {
      try {
        const answer = (await (await talkFetch('people/me')).json()) as { profile: MyProfile | null; view: PersonView | null; newFollowers?: (PersonInList & { at: number })[] };
        if (isDone) return;
        setSaved(answer.profile); setMe(answer.view ?? undefined);
        if (answer.newFollowers?.length) setFresh(answer.newFollowers);
        if (!answer.profile) setEditing(true);
      } catch { /* shown as not connected */ }
    })();
    return () => { isDone = true; };
  }, [turn]);
  useEffect(() => {
    if (!me?.id) return;
    let isDone = false;
    void talkFetch(`people/${encodeURIComponent(me.id)}/${tab}`).then(async (response) => { if (response.ok && !isDone) setList(((await response.json()) as { people: PersonInList[] }).people); }).catch(() => {});
    return () => { isDone = true; };
  }, [me?.id, tab, turn]);

  if (isEditing) return <EditProfile saved={saved ?? undefined} close={() => (saved ? setEditing(false) : app.set({ livePage: undefined }))} done={() => { setEditing(false); setTurn((one) => one + 1); }} />;
  const name = app.profile?.name ?? saved?.name ?? '';
  // The picture the avatar shows: this phone's own, else the one on your profile.
  const shownPhoto = myPhoto() ?? (app.profile?.photo ? photoURI(app.profile.photo) : undefined);
  return (
    <View style={{ flex: 1, backgroundColor: color.black }}>
      <View style={[styles.row, { gap: 6, paddingTop: insets.top + 6, paddingHorizontal: 10, paddingBottom: 8 }]}>
        <Pressable role="button" accessibilityLabel={t('Back')} hitSlop={8} onPress={() => app.set({ livePage: undefined })} style={[styles.center, { width: 44, height: 44 }]}><Icon name="back" size={22} /></Pressable>
        <T bold size={22} style={{ flex: 1 }}>{t('Your profile')}</T>
        <Pressable role="button" onPress={() => setEditing(true)} style={({ pressed }) => [styles.center, { height: 34, paddingHorizontal: 14, borderRadius: 17, backgroundColor: pressed ? '#C7C7CC' : '#F5F5F7' }]}>
          <T bold size={13} tone="#000000">{t('Edit')}</T>
        </Pressable>
      </View>
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: insets.bottom + 40, gap: 16 }}>
        {!isConnected() && <T size={13} tone={color.muted}>{t('Profiles need Huddle’s server, which isn’t connected right now.')}</T>}
        <View style={{ alignItems: 'center', gap: 8, paddingTop: 6 }}>
          <Pressable role="button" accessibilityLabel={t('See photo')} disabled={!shownPhoto} onPress={() => setSeesPhoto(true)}>
            <Avatar name={name} isMe size={92} />
          </Pressable>
          {seesPhoto && !!shownPhoto && <PhotoViewer uri={shownPhoto} close={() => setSeesPhoto(false)} />}
          <T bold size={22}>{name}</T>
          {me && (
            <View style={[styles.row, { gap: 26 }]}>
              <Pressable onPress={() => setTab('followers')} style={{ alignItems: 'center' }}><T bold size={17}>{me.followers.toLocaleString()}</T><T size={12} tone={color.muted}>{t('Followers')}</T></Pressable>
              <Pressable onPress={() => setTab('following')} style={{ alignItems: 'center' }}><T bold size={17}>{me.following.toLocaleString()}</T><T size={12} tone={color.muted}>{t('Following')}</T></Pressable>
            </View>
          )}
          <T size={12} tone={color.faint}>{saved?.visibility === 'me' ? t('Only you can see your profile.') : saved?.visibility === 'followers' ? t('Only people you follow can see your profile.') : t('Everyone on Huddle can see your profile.')}</T>
        </View>
        {me && <PersonFacts person={{ ...me, isPrivate: false }} />}
        {/* The blue tick: asked for here, given only after the Huddle team checks who someone is. */}
        {me?.isVerified ? (
          <View style={[styles.row, { gap: 10, padding: 14, borderRadius: 16, backgroundColor: '#0A84FF1A', borderWidth: 1, borderColor: '#0A84FF55' }]}>
            <VerifiedBadge size={18} />
            <T bold size={14} style={{ flex: 1 }}>{t('You have the blue tick')}</T>
          </View>
        ) : me && (
          <Pressable role="button" onPress={() => app.set({ livePage: 'apply-star' })}
            style={({ pressed }) => [styles.row, { gap: 10, padding: 14, borderRadius: 16, borderWidth: 1, borderColor: '#FFFFFF2E', backgroundColor: pressed ? '#1C1D21' : '#0E0F12' }]}>
            <VerifiedBadge size={18} />
            <View style={{ flex: 1, gap: 2 }}>
              <T bold size={15}>{t('Apply for blue tick')}</T>
              <T size={12} tone={color.muted} style={{ lineHeight: 16 }}>{t('For stars and known people. The Huddle team checks who you are first.')}</T>
            </View>
            <Icon name="next" size={15} color={color.soft} />
          </Pressable>
        )}
        {fresh.length > 0 && (
          <View style={{ gap: 4, padding: 14, borderRadius: 16, backgroundColor: '#0A84FF1A', borderWidth: 1, borderColor: '#0A84FF55' }}>
            <T bold size={14}>{fresh.length === 1 ? t('{name} followed you', { name: fresh[0].name }) : t('{count} new followers', { count: String(fresh.length) })}</T>
            <PeopleList people={fresh} />
          </View>
        )}
        <View style={[styles.row, { borderBottomWidth: 0.5, borderColor: '#FFFFFF1F' }]}>
          {(['followers', 'following'] as const).map((one) => (
            <Pressable key={one} role="tab" aria-selected={tab === one} onPress={() => setTab(one)} style={{ flex: 1, alignItems: 'center', paddingVertical: 12, borderBottomWidth: 2, borderColor: tab === one ? color.white : 'transparent' }}>
              <T bold size={15} tone={tab === one ? color.white : color.muted}>{t(one === 'followers' ? 'Followers' : 'Following')}</T>
            </Pressable>
          ))}
        </View>
        {list && <PeopleList people={list} canRemove={tab === 'followers'} removed={(id) => setList((before) => before?.filter((one) => one.id !== id))} />}
        {list?.length === 0 && (
          <T size={14} tone={color.muted} style={{ textAlign: 'center', paddingVertical: 20, lineHeight: 20 }}>
            {tab === 'followers' ? t('No followers yet. People you meet in CineChat, Live Connect and lives can follow you.') : t('You don’t follow anyone yet.')}
          </T>
        )}
      </ScrollView>
    </View>
  );
}

/** Making or changing the public profile. */
function EditProfile({ saved, close, done }: { saved?: MyProfile; close: () => void; done: () => void }) {
  const insets = useSafeAreaInsets();
  const [form, setForm] = useState<MyProfile>(() => ({ ...(saved ?? { bio: '', interests: [], languages: [], country: homeCountry(), visibility: 'everyone' as const }), name: app.profile?.name ?? saved?.name ?? '' }));
  const [isSaving, setSaving] = useState(false);
  const [isWriting, setWriting] = useState(false);
  const [problem, setProblem] = useState<string>();
  const change = (part: Partial<MyProfile>) => { setForm((before) => ({ ...before, ...part })); setProblem(undefined); };
  const toggle = (list: string[], one: string, most: number) => (list.includes(one) ? list.filter((x) => x !== one) : list.length < most ? [...list, one] : list);
  const photo = async () => {
    // The same photo as on the You tab and in Chats: changing it here changes it everywhere.
    const picked = await pickProfilePhoto();
    if (!picked) return;
    if ('problem' in picked) { setProblem(t(picked.problem)); return; }
    app.setProfilePhoto(picked.file);
  };
  const write = async () => {
    setWriting(true);
    const written = await app.writeBio(form.bio.trim() ? { kind: 'change', change: 'Make it better', text: form.bio } : { kind: 'write', interests: form.interests.map(interestName), tone: 'Friendly' }).catch(() => undefined);
    setWriting(false);
    if (typeof written === 'string') change({ bio: written.slice(0, 160) });
  };
  const save = async () => {
    setSaving(true); setProblem(undefined);
    try {
      app.setProfileName(form.name);
      const { photo: _photo, name: _name, ...rest } = form;
      const wrong = await syncPublicProfile(rest);
      if (!wrong) { void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success); done(); } else setProblem(t(wrong));
    } catch { setProblem(t('Something went wrong. Try again.')); }
    setSaving(false);
  };
  const chip = (isOn: boolean, label: string, onPress: () => void, key: string) => (
    <Pressable key={key} role="checkbox" aria-checked={isOn} onPress={() => { void Haptics.selectionAsync(); onPress(); }}
      style={{ height: 34, paddingHorizontal: 12, borderRadius: 17, justifyContent: 'center', borderWidth: 1, borderColor: isOn ? '#F5F5F7' : color.edge, backgroundColor: isOn ? '#F5F5F7' : 'transparent' }}>
      <T bold size={13} tone={isOn ? '#000000' : color.white}>{label}</T>
    </Pressable>
  );
  const input = { borderRadius: 14, borderWidth: 1, borderColor: color.edge, backgroundColor: color.card, paddingHorizontal: 14, color: color.white, fontSize: 16 } as const;
  return (
    <View style={{ flex: 1, backgroundColor: color.black }}>
      <View style={[styles.row, { gap: 6, paddingTop: insets.top + 6, paddingHorizontal: 10, paddingBottom: 8 }]}>
        <Pressable role="button" accessibilityLabel={t('Back')} hitSlop={8} onPress={close} style={[styles.center, { width: 44, height: 44 }]}><Icon name="back" size={22} /></Pressable>
        <T bold size={22} style={{ flex: 1 }}>{saved ? t('Edit profile') : t('Make your profile')}</T>
      </View>
      <ScrollView style={{ flex: 1 }} keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: insets.bottom + 40, gap: 18 }}>
        <T size={13} tone={color.muted} style={{ lineHeight: 19 }}>{t('Your one profile for all of Huddle: Chats, CineChat, Live and Find a friend use this name and photo. Your phone number is only seen by people who already have it.')}</T>
        <Pressable role="button" onPress={() => void photo()} style={{ alignSelf: 'center', alignItems: 'center', gap: 8 }}>
          <Avatar name={form.name || '?'} isMe size={96} />
          <T bold size={14} tone={color.soft}>{app.profile?.photo ? t('Change photo') : t('Add a photo')}</T>
        </Pressable>
        <View style={{ gap: 8 }}>
          <T bold size={13} tone={color.muted}>{t('Name people see')}</T>
          <TextInput value={form.name} onChangeText={(name) => change({ name: name.slice(0, 40) })} keyboardAppearance="dark" accessibilityLabel={t('Name people see')} style={[input, { height: 48 }]} />
        </View>
        <View style={{ gap: 8 }}>
          <View style={[styles.row, { gap: 8 }]}>
            <T bold size={13} tone={color.muted} style={{ flex: 1 }}>{t('About you')}</T>
            <Pressable role="button" disabled={isWriting} onPress={() => void write()} style={({ pressed }) => [styles.row, { gap: 5, height: 28, paddingHorizontal: 11, borderRadius: 14, backgroundColor: pressed ? '#FFFFFF33' : '#FFFFFF1F' }]}>
              {isWriting ? <AIWave size={5} /> : <><Icon name="sparkle" size={12} color={color.white} /><T bold size={12}>{t('AI')}</T></>}
            </Pressable>
          </View>
          <TextInput value={form.bio} onChangeText={(bio) => change({ bio: bio.slice(0, 160) })} multiline placeholder={t('A few words about you')} placeholderTextColor={color.faint} keyboardAppearance="dark"
            accessibilityLabel={t('About you')} editable={!isWriting} style={[input, { minHeight: 80, paddingTop: 12, opacity: isWriting ? 0.5 : 1 }]} />
          <T size={12} tone={color.faint} style={{ textAlign: 'right' }}>{`${form.bio.length}/160`}</T>
        </View>
        <View style={{ gap: 8 }}>
          <T bold size={13} tone={color.muted}>{t('Interests · up to 6')}</T>
          <View style={[styles.row, { gap: 8, flexWrap: 'wrap' }]}>{interests.map(([id, label]) => chip(form.interests.includes(id), t(label), () => change({ interests: toggle(form.interests, id, 6) }), id))}</View>
        </View>
        <View style={{ gap: 8 }}>
          <T bold size={13} tone={color.muted}>{t('Languages you speak')}</T>
          <View style={[styles.row, { gap: 8, flexWrap: 'wrap' }]}>{liveLanguages.map((one) => chip(form.languages.includes(one), t(one), () => change({ languages: toggle(form.languages, one, 6) }), one))}</View>
        </View>
        <View style={{ gap: 8 }}>
          <T bold size={13} tone={color.muted}>{t('City · optional')}</T>
          <View style={[styles.row, { gap: 8 }]}>
            <TextInput value={form.city ?? ''} onChangeText={(city) => change({ city: city.slice(0, 60) })} placeholder={t('City')} placeholderTextColor={color.faint} keyboardAppearance="dark" accessibilityLabel={t('City')} style={[input, { flex: 1, height: 48 }]} />
            <View style={[input, styles.row, { height: 48, gap: 6 }]}><T size={16}>{flagOf(form.country ?? homeCountry() ?? 'US')}</T><T bold size={14}>{form.country ?? homeCountry()}</T></View>
          </View>
        </View>
        <View style={{ gap: 8 }}>
          <T bold size={13} tone={color.muted}>{t('Who can see your profile')}</T>
          {([['everyone', 'Everyone', 'Anyone on Huddle can see it and follow you.'], ['followers', 'People I follow', 'Others see only your name and photo.'], ['me', 'Only me', 'No one can see it or follow you.']] as const).map(([id, label, sub]) => (
            <Pressable key={id} role="radio" aria-checked={form.visibility === id} onPress={() => change({ visibility: id })}
              style={[styles.row, { gap: 12, padding: 14, borderRadius: 14, borderWidth: 1, borderColor: form.visibility === id ? '#F5F5F7' : color.edge, backgroundColor: color.card }]}>
              <View style={{ flex: 1, gap: 2 }}><T bold size={15}>{t(label)}</T><T size={12} tone={color.muted}>{t(sub)}</T></View>
              {form.visibility === id && <Icon name="check" size={18} color={color.white} />}
            </Pressable>
          ))}
        </View>
        {!!problem && <T size={13} tone="#FF6961">{problem}</T>}
        <Pressable role="button" disabled={isSaving} onPress={() => void save()} style={({ pressed }) => [styles.center, { height: 52, borderRadius: 26, backgroundColor: pressed ? '#C7C7CC' : '#F5F5F7', opacity: isSaving ? 0.6 : 1 }]}>
          {isSaving ? <ActivityIndicator color="#000000" /> : <T bold size={16} tone="#000000">{t('Save')}</T>}
        </Pressable>
      </ScrollView>
    </View>
  );
}
