// Community groups: real group chats for any topic. Find a group, start one, or join a private one with its code;
// then chat with everyone in it. Travel groups also have Trips, to find people on the same flight, such as to help an
// elder. Each page here swipes right to go back one page; sheets drag down to close.
import { useEffect, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { Dimensions, Image, Keyboard, Modal, Platform, Pressable, ScrollView, Share, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { load, save } from '../storage.ts';
import { app, useApp, type GroupPage } from '../appModel.ts';
import type { GroupChat } from '../core/aiServer.ts';
import { groupKinds, groupProblems, iconOf, inviteMessage, isTravel, kindNames, tidyInvite, tripTags, type Group, type GroupKind, type GroupMember, type GroupMessage, type GroupTrip, type TripTag } from '../core/groups.ts';
import { localeOf, t } from '../core/language.ts';
import { pickAdPhoto } from '../pictureFiles.ts';
import { pickGroupFile, sizeText } from '../groupFiles.ts';
import { FileBadge, openFile } from './FileViewer';
import { tidyGroupName } from '../core/groupName.ts';
import { Icon } from '../ui/icons.tsx';
import { MessageText } from '../ui/RichText.tsx';
import { ScheduledCards, ScheduleSheet, useScheduled, type ScheduledMessage } from './ScheduleMessage.tsx';
import { hasShape, isWide } from '../core/richText.ts';
import { AIWave } from '../ui/AIWave.tsx';
import { Avatar, Button, Choice, Field, KeyboardScreen, Metal, PlainButton, RoundButton, T, Title, Wallpaper, styles, dismissMode } from '../ui/kit.tsx';
import { color } from '../ui/theme.ts';
import { Calendar } from '../ui/Calendar.tsx';
import { Sheet } from './Sheet.tsx';
import { AddFriend, NameGroup, NewChat } from './Friends.tsx';
import { AskPrediction, GroupGames, PredictionCard } from './GroupGames.tsx';
import { partyGames, StartRound } from './PartyGames.tsx';
import { ChromeRound, LeaveWithBalance, MySplitsPage, SplitOffer, SplitsPage } from './Splits.tsx';
import { moneyOf, spotExpense, type SplitsView } from '../core/splits.ts';
import { myPhoto } from '../ui/myPhoto.ts';
import { ChatAI, ForwardSheet, MessageMenu, PhotoViewer, Ticks, isOnlyEmoji, lineOf, presenceOf, readBlue } from './ChatExtras.tsx';
import { StickerPicker, GifView } from './StickerPicker.tsx';
import { stickerOf } from '../core/stickers.ts';
import { EditInPlace } from './Chat.tsx';
import { listen, type Voice } from '../voice';
import { recordVoiceNote, type NoteRecording, type VoiceNote } from '../recorder';
import { clockOf } from '../core/room.ts';
import { VoiceNoteBubble } from './MediaBubbles.tsx';
import type { Language } from '../core/language.ts';

const myName = () => app.profile?.name ?? '';
const number = (value: number) => value.toLocaleString(localeOf(app.language));
/** What the person sees of a group's size: exact inside, "New group" outside until it has 20. */
export const membersText = (group: Pick<Group, 'members'>) => (group.members === 'new' ? t('New group') : group.members === 1 ? t('1 member') : t('{count} members', { count: number(group.members) }));
const problemOf = (error: unknown) => {
  const code = (error as { code?: string }).code;
  return code && groupProblems[code] ? groupProblems[code] : error instanceof Error ? error.message : 'Something went wrong. Try again.';
};
const timeOf = (at: number) => new Date(at).toLocaleTimeString(localeOf(app.language), { hour: 'numeric', minute: '2-digit' });
const dayOf = (at: number) => new Date(at).toLocaleDateString(localeOf(app.language), { weekday: 'long', month: 'short', day: 'numeric' });
const tripDay = (day: string) => new Date(`${day}T12:00:00`).toLocaleDateString(localeOf(app.language), { weekday: 'short', month: 'short', day: 'numeric' });
/** Each person's name in a group chat has its own color, the same every time. */
const nameColors = ['#FF9F0A', '#64D2FF', '#30D158', '#BF5AF2', '#FF6482', '#FFD60A', '#5E9EFF', '#66D4CF'];
const colorOf = (code: string) => nameColors[[...code].reduce((sum, letter) => sum + letter.charCodeAt(0), 0) % nameColors.length]!;

/** Runs `load` now and every few seconds while the page is open. */
function usePoll(load: () => Promise<void>, deps: unknown[], every = 3000) {
  const latest = useRef(load);
  useEffect(() => { latest.current = load; });
  useEffect(() => {
    void latest.current();
    const timer = setInterval(() => void latest.current(), every);
    return () => clearInterval(timer);
  }, [...deps, every]); // eslint-disable-line react-hooks/exhaustive-deps
}

export function Groups() {
  useApp();
  const page = app.groupPages.at(-1) ?? { name: 'find' };
  const go = (next: GroupPage) => app.openGroupPage(next);
  /** Swaps the page on top, as after creating a group, so back doesn't return to the form. */
  const swap = (next: GroupPage) => app.set({ groupPages: [...app.groupPages.slice(0, -1), next] });
  const key = JSON.stringify(page);
  if (page.name === 'chat') return <GroupChatPage key={key} id={page.id} go={go} />;
  if (page.name === 'info') return <GroupInfo key={key} id={page.id} go={go} />;
  if (page.name === 'trips') return <Trips key={key} id={page.id} go={go} />;
  if (page.name === 'trip') return <PostTrip key={key} id={page.id} />;
  if (page.name === 'games') return <Scroll key={key}><Header title={t('Games')} detail={t('Play with your group. Right guesses are points on this week’s board.')} /><GroupGames id={page.id} go={go} /></Scroll>;
  if (page.name === 'splits') return <SplitsPage key={key} id={page.id} draft={page.draft} history={page.history} />;
  if (page.name === 'my-splits') return <MySplitsPage key={key} />;
  if (page.name === 'party') return <Scroll key={key}><Header title={t(partyGames.find((one) => one.kind === page.kind)!.name)} /><StartRound id={page.id} kind={page.kind} /></Scroll>;
  if (page.name === 'predict') return <Scroll key={key}><Header title={t('Ask a question')} /><AskPrediction id={page.id} /></Scroll>;
  return (
    <Scroll>
      {page.name === 'create' && <Create firstName={page.name_ ?? ''} made={(group) => swap({ name: 'chat', id: group.id })} />}
      {page.name === 'join' && <JoinWithCode joined={(group) => swap({ name: 'chat', id: group.id })} />}
      {page.name === 'find' && <Find firstKind={page.kind} firstSearch={page.search ?? ''} go={go} />}
      {page.name === 'new-chat' && <NewChat go={go} swap={swap} />}
      {page.name === 'add-friend' && <AddFriend />}
      {page.name === 'name-group' && <NameGroup usernames={page.usernames} swap={swap} />}
    </Scroll>
  );
}

function Scroll({ children }: { children: ReactNode }) {
  const insets = useSafeAreaInsets();
  return (
    <ScrollView keyboardDismissMode={dismissMode} keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 20, paddingTop: insets.top + 8, paddingBottom: insets.bottom + 24, gap: 14 }}>
      {children}
    </ScrollView>
  );
}

export function Header({ title, detail }: { title: string; detail?: string }) {
  return (
    <View style={[styles.row, { gap: 12 }]}>
      <RoundButton icon="back" label="Back" onPress={() => app.groupBack()} />
      <View style={{ flex: 1 }}>
        <Title size={22}>{title}</Title>
        {!!detail && <T size={13} tone={color.muted}>{detail}</T>}
      </View>
    </View>
  );
}

/** A group's picture, or its kind's icon in a circle. */
export function GroupPicture({ group, size = 48 }: { group: Pick<Group, 'picture' | 'kind' | 'name' | 'isDirect' | 'isSelf' | 'photo'>; size?: number }) {
  if (group.isSelf) return <Avatar name={app.profile?.name ?? 'You'} isMe size={size} />;
  if (group.isDirect) return <Avatar name={group.name} size={size} photo={group.photo ? `data:image/jpeg;base64,${group.photo}` : undefined} />;
  if (group.picture) return <Image source={{ uri: `data:image/jpeg;base64,${group.picture}` }} accessibilityLabel={t('{name} picture', { name: group.name })} style={{ width: size, height: size, borderRadius: size / 2 }} />;
  return (
    <View aria-hidden style={[styles.center, { width: size, height: size, borderRadius: size / 2, backgroundColor: color.raised, borderWidth: 1, borderColor: color.line }]}>
      <Icon name={iconOf(group.kind)} size={size * 0.45} color={color.white} />
    </View>
  );
}

/** One of the person's groups, as a chat row: picture, name, last message, time and new messages. */
export function GroupRow({ group }: { group: Group }) {
  const last = group.last;
  const isToday = last && new Date(last.at).toDateString() === new Date().toDateString();
  return (
    <Pressable role="button" accessibilityLabel={`${group.name}. ${group.unread ? t('{count} new', { count: group.unread }) : ''}`} onPress={() => app.openGroupPage({ name: 'chat', id: group.id })}
      style={({ pressed }) => [styles.row, styles.divider, { gap: 12, paddingVertical: 10, opacity: pressed ? 0.7 : 1 }]}>
      <View>
        <GroupPicture group={group} size={52} />
        {group.isOnline && <View accessibilityLabel={t('online')} style={{ position: 'absolute', right: 0, bottom: 1, width: 14, height: 14, borderRadius: 7, borderWidth: 2, borderColor: color.black, backgroundColor: '#34C759' }} />}
      </View>
      <View style={{ flex: 1, gap: 2, minWidth: 0 }}>
        <View style={[styles.row, { gap: 6 }]}>
          <T bold size={16} numberOfLines={1} style={{ flex: 1 }}>{group.name}</T>
          {!!last && <T size={12} tone={group.unread ? color.white : color.faint}>{isToday ? timeOf(last.at) : new Date(last.at).toLocaleDateString(localeOf(app.language), { month: 'short', day: 'numeric' })}</T>}
        </View>
        <View style={[styles.row, { gap: 6 }]}>
          {!!last && !last.name && <Ticks status={last.status} size={13} />}
          <T size={14} tone={group.isOnline && !last ? readBlue : color.muted} numberOfLines={1} style={{ flex: 1 }}>
            {last ? `${last.name ? (group.isDirect ? '' : `${last.name}: `) : last.status ? '' : `${t('You')}: `}${t(last.text)}` : group.isDirect ? t(group.about) : t('{kind} · {members}', { kind: t(group.kind), members: membersText(group) })}
          </T>
          {group.isMuted && <Icon name="muted" size={14} color={color.faint} />}
          {!!group.unread && (
            <View style={[styles.center, { minWidth: 22, height: 22, borderRadius: 11, paddingHorizontal: 6, backgroundColor: group.isMuted ? color.raised : color.white }]}>
              <T bold size={12} tone={group.isMuted ? color.white : color.ink}>{group.unread > 99 ? '99+' : String(group.unread)}</T>
            </View>
          )}
        </View>
      </View>
    </Pressable>
  );
}

/** A group found in search: what it's about, how big, and Join. */
function GroupCard({ group, go }: { group: Group; go: (page: GroupPage) => void }) {
  const [isJoining, setJoining] = useState(false);
  const [problem, setProblem] = useState<string>();
  const join = async () => {
    setJoining(true);
    try {
      await app.aiServer!.joinGroup({ id: group.id, myName: myName() });
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      void app.loadGroups();
      go({ name: 'chat', id: group.id });
    } catch (error) { setProblem(problemOf(error)); } finally { setJoining(false); }
  };
  return (
    <View style={[styles.box, { padding: 14, gap: 10 }]}>
      <View style={[styles.row, { gap: 12 }]}>
        <GroupPicture group={group} />
        <View style={{ flex: 1, gap: 2 }}>
          <T bold size={16} numberOfLines={2}>{group.name}</T>
          <T size={13} tone={color.muted} numberOfLines={1}>{[t(group.kind), group.city, membersText(group)].filter(Boolean).join(' · ')}</T>
        </View>
      </View>
      {!!group.about && <T size={14} tone={color.soft} numberOfLines={2}>{group.about}</T>}
      {group.isMember
        ? <Button small label="Open chat" finish="graphite" onPress={() => go({ name: 'chat', id: group.id })} />
        : <Button small label={isJoining ? 'Joining…' : 'Join'} disabled={isJoining} onPress={() => void join()} />}
      {!!problem && <T size={13} tone={color.dangerText}>{t(problem)}</T>}
    </View>
  );
}

function KindChips({ kind, setKind, withAll }: { kind?: GroupKind; setKind: (kind?: GroupKind) => void; withAll?: boolean }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" style={{ flexGrow: 0, marginHorizontal: -20 }} contentContainerStyle={{ gap: 8, paddingHorizontal: 20 }}>
      {withAll && <Chip label="All" isOn={!kind} onPress={() => setKind(undefined)} />}
      {kindNames.map((one) => <Chip key={one} label={one} icon={iconOf(one)} isOn={kind === one} onPress={() => setKind(one)} />)}
    </ScrollView>
  );
}
function Chip({ label, icon, isOn, onPress }: { label: string; icon?: Parameters<typeof Icon>[0]['name']; isOn: boolean; onPress: () => void }) {
  return (
    <Pressable role="button" aria-selected={isOn} onPress={onPress} style={[styles.chip, styles.row, { gap: 6, minHeight: 40 }, isOn && { backgroundColor: color.white }]}>
      {icon && <Icon name={icon} size={14} color={isOn ? color.ink : color.white} />}
      <T bold size={13} tone={isOn ? color.ink : color.white}>{t(label)}</T>
    </Pressable>
  );
}

function Find({ firstKind, firstSearch, go }: { firstKind?: GroupKind; firstSearch: string; go: (page: GroupPage) => void }) {
  const [kind, setKind] = useState<GroupKind | undefined>(firstKind);
  const [search, setSearch] = useState(firstSearch);
  const [found, setFound] = useState<Group[]>();
  const [problem, setProblem] = useState<string>();
  useEffect(() => {
    let isOn = true;
    const timer = setTimeout(() => {
      void app.aiServer?.findGroups(search, kind).then((groups) => { if (isOn) { setFound(groups); setProblem(undefined); } }, (error: unknown) => { if (isOn) setProblem(problemOf(error)); });
    }, 300);
    return () => { isOn = false; clearTimeout(timer); };
  }, [search, kind]);
  const about = groupKinds.find((one) => one.kind === kind)?.about;
  return (
    <>
      <Header title={t('Find groups')} detail={t('Chat with people who share what you care about')} />
      <View style={[styles.row, { gap: 10, paddingHorizontal: 14, minHeight: 48, borderRadius: 24, borderWidth: 1, borderColor: color.fieldLine, backgroundColor: color.field }]}>
        <Icon name="search" size={18} color={color.muted} />
        <TextInput accessibilityLabel={t('Search groups')} placeholder={t('Search groups, such as runners or Dallas')} placeholderTextColor={color.faint} value={search} onChangeText={setSearch}
          keyboardAppearance="dark" returnKeyType="search" style={{ flex: 1, color: color.white, fontSize: 16, paddingVertical: 10 }} />
      </View>
      <KindChips kind={kind} setKind={setKind} withAll />
      {!!about && <T size={13} tone={color.soft}>{t(about)}</T>}
      {problem ? <T size={13} tone={color.dangerText}>{t(problem)}</T> : !found ? <AIWave /> : found.length ? found.map((group) => <GroupCard key={group.id} group={group} go={go} />) : (
        <View style={[styles.box, { padding: 16, gap: 10, alignItems: 'center' }]}>
          <Icon name={kind ? iconOf(kind) : 'together'} size={28} color={color.soft} />
          <T bold size={16} style={{ textAlign: 'center' }}>{t(search.trim() ? 'No groups match yet' : 'No groups here yet')}</T>
          <T size={14} tone={color.muted} style={{ textAlign: 'center' }}>{t('Be the first: start one, and invite people who’d like it.')}</T>
          <Button small label="Create a group" icon="plus" onPress={() => go({ name: 'create' })} />
        </View>
      )}
      <T size={12} tone={color.muted}>{t('Private groups don’t show here. Join them with the code an admin shares.')}</T>
    </>
  );
}

function Create({ firstName, made }: { firstName: string; made: (group: Group) => void }) {
  const [name, setName] = useState(firstName);
  const [kind, setKind] = useState<GroupKind>();
  const [about, setAbout] = useState('');
  const [city, setCity] = useState('');
  const [isPublic, setPublic] = useState(true);
  const [picture, setPicture] = useState<string>();
  const [problem, setProblem] = useState<string>();
  const [isMaking, setMaking] = useState(false);
  const pick = async () => {
    const picked = await pickAdPhoto();
    if (!picked) return;
    if ('problem' in picked) setProblem(picked.problem); else setPicture(picked.image);
  };
  const create = async () => {
    if (!kind) return;
    setMaking(true); setProblem(undefined);
    try {
      const group = await app.aiServer!.createGroup({ name: tidyGroupName(name.trim(), false), kind, about: about.trim(), city: city.trim(), isPublic, ...(picture && { picture }), myName: myName() });
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      void app.loadGroups();
      made(group);
    } catch (error) { setProblem(problemOf(error)); } finally { setMaking(false); }
  };
  return (
    <>
      <Header title={t('Create a group')} detail={t('You’ll be its admin')} />
      <View style={[styles.row, { gap: 14 }]}>
        <Pressable role="button" accessibilityLabel={t(picture ? 'Change the group picture' : 'Add a group picture')} onPress={() => void pick()}>
          {picture ? <Image source={{ uri: `data:image/jpeg;base64,${picture}` }} style={{ width: 72, height: 72, borderRadius: 36 }} />
            : <View style={[styles.center, { width: 72, height: 72, borderRadius: 36, backgroundColor: color.raised, borderWidth: 1, borderColor: color.line }]}><Icon name="image" size={24} color={color.soft} /></View>}
        </Pressable>
        <View style={{ flex: 1 }}><Field label="Group name" placeholder={t('Such as Dallas morning runners')} value={name} onChangeText={setName} maxLength={60} /></View>
      </View>
      <T bold size={15}>{t('What is it about?')}</T>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {groupKinds.map((one) => (
          <Pressable key={one.kind} role="button" aria-selected={kind === one.kind} onPress={() => setKind(one.kind)}
            style={[styles.box, { flexBasis: '47%', flexGrow: 1, padding: 12, gap: 6 }, kind === one.kind && { borderColor: color.white, backgroundColor: color.raised }]}>
            <View style={[styles.row, { gap: 8 }]}>
              <Icon name={one.icon} size={16} color={color.white} />
              <T bold size={14} style={{ flex: 1 }}>{t(one.kind)}</T>
              {kind === one.kind && <Icon name="check" size={14} color={color.white} />}
            </View>
            <T size={12} tone={color.muted} numberOfLines={2}>{t(one.about)}</T>
          </Pressable>
        ))}
      </View>
      <Field label={`${t('About the group')} (${t('optional')})`} placeholder={t('Who it’s for and what you share')} value={about} onChangeText={setAbout} maxLength={300} multiline />
      <Field label={`${t('City or area')} (${t('optional')})`} placeholder={t('Such as Irving, Texas')} value={city} onChangeText={setCity} maxLength={60} />
      <View style={[styles.box, { paddingHorizontal: 14 }]}>
        <Choice label={t('Public: anyone can find and join')} value={isPublic} onChange={setPublic} />
        <T size={12} tone={color.muted} style={{ paddingVertical: 10 }}>{t(isPublic ? 'It shows in Find groups.' : 'Private: only people with its invite code can join. It never shows in search.')}</T>
      </View>
      <Button label={isMaking ? 'Creating…' : 'Create group'} disabled={!name.trim() || !kind || isMaking} onPress={() => void create()} />
      {!kind && !!name.trim() && <T size={13} tone={color.muted}>{t('Pick what it’s about first.')}</T>}
      {!!problem && <T size={13} tone={color.dangerText} aria-live="polite">{t(problem)}</T>}
      <T size={12} tone={color.muted}>{t('Be kind, and keep it safe: no hate, scams, ads or sharing someone’s phone number or address. Anyone can report a message, and AI checks it.')}</T>
    </>
  );
}

function JoinWithCode({ joined }: { joined: (group: Group) => void }) {
  const [code, setCode] = useState('');
  const [problem, setProblem] = useState<string>();
  const [isJoining, setJoining] = useState(false);
  const join = async () => {
    setJoining(true); setProblem(undefined);
    try {
      const { group } = await app.aiServer!.joinGroup({ invite: tidyInvite(code), myName: myName() });
      void app.loadGroups();
      joined(group);
    } catch (error) { setProblem(problemOf(error)); } finally { setJoining(false); }
  };
  return (
    <>
      <Header title={t('Join with a code')} />
      <T size={14} tone={color.soft}>{t('Type the code a group’s admin shared with you.')}</T>
      <Field label="Invite code" placeholder="G1A2B3C4D" autoCapitalize="characters" autoCorrect={false} value={code} onChangeText={(text) => { setCode(text); setProblem(undefined); }} maxLength={12} />
      <Button label={isJoining ? 'Joining…' : 'Join'} disabled={tidyInvite(code).length < 5 || isJoining} onPress={() => void join()} />
      {!!problem && <T size={13} tone={color.dangerText} aria-live="polite">{t(problem)}</T>}
    </>
  );
}

/** The chat: everyone's messages with their names, replies and photos. Long-press a message to reply, report or, for admins, delete it. */
/**
 * The phone's copy of the last 20 chats opened, kept between launches, so a chat shows at once instead of loading dots,
 * then updates from the server. Each keeps its last 60 messages; very big pictures are left out of the copy.
 */
const openedChats = new Map<string, GroupChat>();
let isSaving: ReturnType<typeof setTimeout> | undefined;
const keepOpened = (id: string, chat: GroupChat) => {
  const light = { ...chat, version: undefined, messages: chat.messages.slice(-60).map((one) => (one.picture && one.picture.length > 150_000 ? { ...one, picture: undefined } : one)) };
  openedChats.delete(id); openedChats.set(id, light);
  if (openedChats.size > 20) openedChats.delete(openedChats.keys().next().value!);
  if (!isSaving) isSaving = setTimeout(() => { isSaving = undefined; save('openedChats', [...openedChats.entries()]); }, 1500);
};
void load<[string, GroupChat][]>('openedChats').then((kept) => { for (const [id, chat] of kept ?? []) if (!openedChats.has(id)) openedChats.set(id, chat); }).catch(() => {});

function GroupChatPage({ id, go }: { id: string; go: (page: GroupPage) => void }) {
  const chatVersion = useRef<string | undefined>(undefined);
  const insets = useSafeAreaInsets();
  // A chat opened before shows at once from this phone's copy, then updates.
  const [chat, setChat] = useState<GroupChat | undefined>(() => openedChats.get(id));
  useEffect(() => { if (chat) keepOpened(id, chat); }, [id, chat]);
  const [preview, setPreview] = useState<Group>();
  const [problem, setProblem] = useState<string>();
  const [replyTo, setReplyTo] = useState<GroupMessage>();
  const [picked, setPicked] = useState<GroupMessage>();
  const [note, setNote] = useState<string>();
  const [forwarding, setForwarding] = useState<GroupMessage>();
  const [editingID, setEditingID] = useState<string>();
  // While a message is edited, the message box becomes a clear Editing bar with Cancel and Save.
  const [editWords, setEditWords] = useState({ words: '', isBusy: false });
  const saveEdit = () => {
    const message = messages.find((one) => one.id === editingID);
    const words = editWords.words.trim();
    setEditingID(undefined);
    if (message && words && words !== message.text) void change(message, 'edit', { text: words });
  };
  const [showsAI, setShowsAI] = useState(false);
  const [viewing, setViewing] = useState<string>();
  const [draft, setDraft] = useState('');
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const isMember = chat !== undefined;
  // Where each message sits in the chat, so Edit with AI moves to that message and not to the top.
  const rowTops = useRef<Record<string, number>>({});
  const [waiting, setWaiting] = useScheduled(id);
  const [schedulingHere, setSchedulingHere] = useState<ScheduledMessage | 'new'>();
  const change = async (message: GroupMessage, action: 'edit' | 'unsend' | 'react' | 'hide', extra: { text?: string; emoji?: string } = {}) => {
    setPicked(undefined);
    try { setChat(await app.aiServer!.changeGroupMessage({ id, message: message.id, action, ...extra })); } catch (error) { setNote(problemOf(error)); }
  };
  const forwardTo = async (to: Group, message: GroupMessage) => {
    const file = message.file ? { name: message.file.name, data: (await app.aiServer!.groupFile(id, message.id)).data } : undefined;
    await app.aiServer!.sendToGroup({ id: to.id, text: message.text ?? '', isForwarded: true, ...(message.picture && { picture: message.picture }), ...(message.gif && { gif: message.gif }), ...(file && { file }) });
    void app.loadGroups();
  };
  usePoll(async () => {
    try { const fresh = await app.aiServer!.groupMessages(id, myName(), chatVersion.current); if (fresh) { chatVersion.current = fresh.version; setChat(fresh); } setProblem(undefined); } catch (error) {
      if ((error as { code?: string }).code === 'gone' && !isMember) {
        // Not a member yet: show what the group is, with Join.
        try { setPreview(await app.aiServer!.getGroup({ id })); } catch (inner) { setProblem(problemOf(inner)); }
      } else if (!chat) setProblem(problemOf(error));
    }
  }, [id], isMember ? 3000 : 60_000);
  const shownGroup = chat?.group ?? preview;
  const group = shownGroup && app.namedGroup(shownGroup);
  const send = async (text: string, picture?: string, file?: { name: string; data: string }, gif?: GroupMessage['gif']) => {
    try {
      setChat(await app.aiServer!.sendToGroup({ id, text, ...(picture && { picture }), ...(file && { file }), ...(gif && { gif }), ...(replyTo && { replyTo: replyTo.id }) }));
      setReplyTo(undefined); setProblem(undefined);
      // "I paid 40 for pizza": offer to add it to Splits. Spotted on the phone; nothing goes to AI unless they tap Add.
      const spotted = !picture && !file && !gif && !group?.isSelf ? spotExpense(text) : undefined;
      setOffer(spotted && { ...spotted, text });
    } catch (error) { setProblem(problemOf(error)); throw error; }
  };
  const [offer, setOffer] = useState<{ amount: number; title: string; text: string }>();
  const [isAddingSplit, setAddingSplit] = useState(false);
  const addOffer = async () => {
    if (!offer) return;
    setAddingSplit(true);
    try {
      const found = await app.aiServer!.askSplits({ id, text: offer.text, offset: -new Date().getTimezoneOffset(), language: app.language });
      if (found.kind === 'expense' && found.expense.amount && !found.expense.needsAmounts) {
        await app.aiServer!.addSplit(id, found.expense);
        setOffer(undefined);
        setNote(t('Added to Splits.'));
      } else {
        setOffer(undefined);
        go({ name: 'splits', id, draft: found.kind === 'expense' ? found.expense : { title: offer.title, amount: offer.amount, paid: {}, people: [], method: 'equal' } });
      }
    } catch { setOffer(undefined); go({ name: 'splits', id, draft: { title: offer.title, amount: offer.amount, paid: {}, people: [], method: 'equal' } }); } finally { setAddingSplit(false); }
  };
  const join = async () => {
    try { setChat(await app.aiServer!.joinGroup({ id, myName: myName() })); void app.loadGroups(); } catch (error) { setProblem(problemOf(error)); }
  };
  const report = async (message: GroupMessage) => {
    setPicked(undefined);
    try {
      const { isHidden } = await app.aiServer!.reportGroupMessage(id, message.id);
      setNote(t(isHidden ? 'Thanks. That message broke the rules, so it’s hidden for everyone.' : 'Thanks for reporting it. It stays for now; more reports or an admin can remove it.'));
    } catch (error) { setNote(problemOf(error)); }
  };
  const remove = async (message: GroupMessage) => {
    setPicked(undefined);
    try { setChat(await app.aiServer!.groupAdmin({ id, action: 'delete', message: message.id })); } catch (error) { setNote(problemOf(error)); }
  };
  const messages = chat?.messages ?? [];
  return (
    <KeyboardScreen style={{ backgroundColor: color.black }}>
      <Wallpaper doodles />
      <View style={{ paddingTop: insets.top + 4, paddingLeft: 4, paddingRight: 12, paddingBottom: 8, backgroundColor: 'rgba(0, 0, 0, 0.55)', borderBottomWidth: 1, borderColor: '#1F2024', flexDirection: 'row', alignItems: 'center', gap: 6 }}>
        <PlainButton icon="back" label="Back" onPress={() => app.groupBack()} />
        <Pressable role="button" disabled={!isMember || (group?.isSelf && !myPhoto())} accessibilityLabel={`${group?.name ?? ''}. ${t(group?.isSelf ? 'See photo' : group?.isDirect ? 'Contact info' : 'Group info')}`} onPress={() => (group?.isSelf ? setViewing(myPhoto()) : go({ name: 'info', id }))} style={[styles.row, { flex: 1, minWidth: 0, minHeight: 48, gap: 10 }]}>
          {group && <GroupPicture group={group} size={38} />}
          <View style={{ flex: 1, minWidth: 0 }}>
            <T bold size={16} numberOfLines={1}>{group?.name ?? ''}</T>
            {!!group && <T size={12} tone={color.muted} numberOfLines={1}>{group.isSelf ? t('Only you see this chat') : group.isDirect ? (presenceOf(group) ?? t('tap for contact info')) : isMember ? `${membersText(group)} · ${t('tap for group info')}` : `${t(group.kind)} · ${membersText(group)}`}</T>}
          </View>
        </Pressable>
        {isMember && !!group && !group.isSelf && <ChromeRound icon="receipt" label="Splits" finish="chrome" size={38} onPress={() => go({ name: 'splits', id })} />}
        {isMember && !!group && <PlainButton icon="sparkle" label="Huddle AI" onPress={() => setShowsAI(true)} style={{ minWidth: 40 }} />}
        {isMember && !!group && isTravel(group.kind) && !group.isDirect && <ChromeRound icon="car" label="Trips" finish="chrome" size={38} onPress={() => go({ name: 'trips', id })} />}
        {/* Games is in Group info, to keep this bar clear. */}
        {/* A chat between two friends can call: friends only, the server checks. */}
        {!!group?.isDirect && !group.isSelf && (
          <>
            <PlainButton icon="video" label="Video call" onPress={() => void app.callFriend({ chat: id }, group.name, true).then((wrong) => wrong && setNote(t(wrong)))} style={{ minWidth: 40 }} />
            <PlainButton icon="phone" label="Voice call" onPress={() => void app.callFriend({ chat: id }, group.name, false).then((wrong) => wrong && setNote(t(wrong)))} style={{ minWidth: 40 }} />
          </>
        )}
        {/* A group call: everyone in the group rings, up to 8 on the call. */}
        {isMember && !!group && !group.isDirect && !group.isSelf && (
          <>
            <PlainButton icon="video" label="Group video call" onPress={() => void app.callGroup(id, group.name, true).then((wrong) => wrong && setNote(t(wrong)))} style={{ minWidth: 36 }} />
            <PlainButton icon="phone" label="Group voice call" onPress={() => void app.callGroup(id, group.name, false).then((wrong) => wrong && setNote(t(wrong)))} style={{ minWidth: 36 }} />
          </>
        )}
      </View>
      <ScrollView ref={scroll} style={{ flex: 1 }} onContentSizeChange={() => scroll.current?.scrollToEnd({ animated: false })} keyboardDismissMode={dismissMode} keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ padding: 12, gap: 6, flexGrow: 1, justifyContent: 'flex-end' }}>
        {!group ? (problem ? <T tone={color.dangerText}>{t(problem)}</T> : <AIWave size={6} />) : !isMember ? (
          <View style={[styles.box, { padding: 16, gap: 10, alignItems: 'center' }]}>
            <GroupPicture group={group} size={72} />
            <T bold size={18} style={{ textAlign: 'center' }}>{group.name}</T>
            <T size={13} tone={color.muted}>{[t(group.kind), group.city, membersText(group)].filter(Boolean).join(' · ')}</T>
            {!!group.about && <T size={14} tone={color.soft} style={{ textAlign: 'center' }}>{group.about}</T>}
            <Button label="Join group" onPress={() => void join()} style={{ alignSelf: 'stretch' }} />
          </View>
        ) : (
          <>
            {!messages.length && (
              <View style={{ alignItems: 'center', gap: 8, paddingVertical: 20 }}>
                <GroupPicture group={group} size={64} />
                <T size={14} tone={color.muted} style={{ textAlign: 'center' }}>{group.isSelf ? t('Send yourself notes, documents, photos and links. Only you see this chat.') : group.isDirect ? t('Say hello. Only the two of you see this chat.') : t('Say hello to the group. Everyone in it sees what you write.')}</T>
                {!group.isDirect && group.role === 'admin' && !!group.invite && <Button small label="Share invite code" icon="share" finish="graphite" onPress={() => void Share.share({ message: inviteMessage(group) })} />}
              </View>
            )}
            {messages.map((message, i) => {
              const before = messages[i - 1];
              const isNewDay = !before || new Date(before.at).toDateString() !== new Date(message.at).toDateString();
              const isSameSender = !isNewDay && before?.from === message.from && message.at - before.at < 5 * 60_000;
              return (
                <View key={message.id} style={{ gap: 6 }} onLayout={(event) => { rowTops.current[message.id] = event.nativeEvent.layout.y; }}>
                  {isNewDay && <T size={12} tone={color.faint} style={{ alignSelf: 'center', paddingVertical: 6 }}>{dayOf(message.at)}</T>}
                  {editingID === message.id ? (
                    <EditInPlace hasBar onWords={(words, isBusy) => setEditWords({ words, isBusy })} text={message.text ?? ''} cancel={() => setEditingID(undefined)} scrollTo={(y) => scroll.current?.scrollTo({ y: Math.max(0, (rowTops.current[message.id] ?? 0) + y), animated: true })}
                      rewrite={(words, how) => app.rewriteText(words, how).catch(() => undefined)}
                      save={(words) => { setEditingID(undefined); if (words.trim() && words.trim() !== message.text) void change(message, 'edit', { text: words.trim() }); }} />
                  ) : (
                  <Bubble chatID={id} message={message} sendPicture={(picture) => void send('', picture)} isGroup={!group.isDirect} showsName={!group.isDirect && !isSameSender} onLongPress={() => { void Haptics.selectionAsync(); setPicked(message); }}
                    react={(emoji) => void change(message, 'react', { emoji })} viewPhoto={setViewing}
                    openFile={async () => { if (!message.file) return; const failed = await openFile(`group-${message.id}`, message.file.name, async () => (await app.aiServer!.groupFile(id, message.id)).data); if (failed) setNote(t(failed)); }} />
                  )}
                </View>
              );
            })}
          </>
        )}
        {!!note && <T size={13} tone={color.soft} style={{ alignSelf: 'center', textAlign: 'center' }} aria-live="polite">{note}</T>}
      </ScrollView>
      {isMember && (
        <View style={{ paddingTop: 8, paddingBottom: insets.bottom + 10, gap: 8, backgroundColor: 'rgba(11, 11, 12, 0.72)' }}>
          {replyTo && (
            <View style={[styles.row, { marginHorizontal: 12, padding: 10, gap: 10, borderRadius: 12, backgroundColor: color.panel, borderLeftWidth: 3, borderLeftColor: colorOf(replyTo.from) }]}>
              <View style={{ flex: 1 }}>
                <T bold size={12} tone={colorOf(replyTo.from)}>{replyTo.isMine ? t('You') : replyTo.name}</T>
                <T size={13} tone={color.soft} numberOfLines={1}>{replyTo.text || replyTo.file?.name || t('Photo')}</T>
              </View>
              <Pressable role="button" accessibilityLabel={t('Cancel reply')} hitSlop={10} onPress={() => setReplyTo(undefined)}><Icon name="close" size={14} color={color.muted} /></Pressable>
            </View>
          )}
          {!!problem && <T size={13} tone={color.dangerText} style={{ paddingHorizontal: 14 }}>{t(problem)}</T>}
          {!!offer && <SplitOffer amount={offer.amount} title={offer.title} add={() => void addOffer()} close={() => setOffer(undefined)} isAdding={isAddingSplit} />}
          {editingID ? (
            <View style={[styles.row, { gap: 10, paddingHorizontal: 12 }]}>
              <Pressable role="button" onPress={() => setEditingID(undefined)}
                style={({ pressed }) => [styles.center, { height: 50, paddingHorizontal: 22, borderRadius: 25, borderWidth: 1, borderColor: '#FFFFFF33', backgroundColor: pressed ? '#262628' : '#151517' }]}>
                <T bold size={16}>{t('Cancel')}</T>
              </Pressable>
              <View style={{ flex: 1, minWidth: 0 }}>
                <T bold size={14} numberOfLines={1}>{t('Editing message')}</T>
                <T size={12} tone={color.muted} numberOfLines={1}>{t('Change the words above, then Save')}</T>
              </View>
              <Pressable role="button" accessibilityLabel={t('Save')} disabled={editWords.isBusy || !editWords.words.trim()} onPress={saveEdit}
                style={({ pressed }) => [styles.row, { gap: 8, height: 50, paddingHorizontal: 24, borderRadius: 25, backgroundColor: pressed ? '#C7C7CC' : '#F5F5F7', opacity: editWords.isBusy || !editWords.words.trim() ? 0.5 : 1 }]}>
                <Icon name="check" size={16} color="#000000" />
                <T bold size={16} tone="#000000">{t('Save')}</T>
              </Pressable>
            </View>
          ) : <Composer schedule={() => setSchedulingHere('new')} predict={group && !group.isDirect && !group.isSelf ? () => go({ name: 'predict', id }) : undefined} send={send} sendVoice={async (voice) => { try { setChat(await app.aiServer!.sendToGroup({ id, text: '', voice, ...(replyTo && { replyTo: replyTo.id }) })); setReplyTo(undefined); setProblem(undefined); } catch (error) { setProblem(problemOf(error)); throw error; } }} text={draft} setText={setDraft} placeholder={t(group?.isDirect ? 'Message' : 'Message the group')} />}
        </View>
      )}
      {picked && (
        <MessageMenu message={picked} canAdminDelete={chat?.group.role === 'admin' && !group?.isDirect} close={() => setPicked(undefined)}
          react={(emoji) => void change(picked, 'react', { emoji })} reply={() => { setReplyTo(picked); setPicked(undefined); }}
          forward={() => { setForwarding(picked); setPicked(undefined); }} edit={() => { setEditingID(picked.id); setPicked(undefined); }}
          unsend={() => void change(picked, 'unsend')} hide={() => void change(picked, 'hide')} report={() => void report(picked)} adminDelete={() => void remove(picked)} />
      )}
      {forwarding && <ForwardSheet fromID={id} close={() => setForwarding(undefined)} pick={(to) => forwardTo(to, forwarding)} />}
      {showsAI && <ChatAI chatID={id} isGroup={!group?.isDirect} close={() => setShowsAI(false)} putInBox={setDraft} sendPicture={(picture) => { setShowsAI(false); void send('', picture); }} />}
      {viewing && <PhotoViewer uri={viewing} close={() => setViewing(undefined)} />}
      {schedulingHere && group && <ScheduleSheet key={schedulingHere === 'new' ? 'new' : schedulingHere.id} chatID={id} to={app.namedGroup(group).name} editing={schedulingHere === 'new' ? undefined : schedulingHere} waiting={waiting} reopen={setSchedulingHere} close={() => setSchedulingHere(undefined)} changed={setWaiting} />}
    </KeyboardScreen>
  );
}

function Bubble({ chatID, message, isGroup, showsName, onLongPress, openFile, react, viewPhoto, sendPicture }: {
  chatID: string; message: GroupMessage; /** A table drawn on with the pencil goes back into the chat as a photo. */ sendPicture?: (picture: string) => void; /** In a group, friends' messages keep room for their face; a one-to-one chat has none, so they sit at the edge. */ isGroup: boolean; showsName: boolean; onLongPress: () => void; openFile: () => Promise<void>; react: (emoji: string) => void; viewPhoto: (uri: string) => void;
}) {
  const isMine = message.isMine;
  const isBig = !message.reply && !message.isUnsent && isOnlyEmoji(message.text) && !message.picture && !message.file && !message.gif;
  const isBare = isBig || !!message.prediction || (!!message.gif && !message.text && !message.reply);
  const lastTap = useRef(0);
  // Double-tap a message to like it, as in other chat apps.
  const tap = () => { const at = Date.now(); if (at - lastTap.current < 300 && !message.isUnsent) { void Haptics.selectionAsync(); react(message.reactions?.some((one) => one.isMine && one.emoji === '❤️') ? '' : '❤️'); } lastTap.current = at; };
  const time = (
    <View style={[styles.row, { gap: 4, alignSelf: 'flex-end' }]}>
      {message.isEdited && <T size={11} tone={color.faint}>{t('edited')}</T>}
      <T size={11} tone={isMine ? '#FFFFFFB3' : color.faint}>{timeOf(message.at)}</T>
      {isMine && !message.isUnsent && <Ticks status={message.status} size={12} onGlow />}
    </View>
  );
  return (
    <View style={{ alignSelf: isMine ? 'flex-end' : 'flex-start', maxWidth: message.text && isWide(message.text) ? '96%' : '84%', marginBottom: message.reactions?.length ? 14 : 0 }}>
      <Pressable onPress={tap} onLongPress={onLongPress} delayLongPress={350} accessibilityHint={t('Long-press for more, double-tap to like')}
        style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-end' }}>
        {!isMine && isGroup && (showsName ? <Avatar name={message.name} size={28} /> : <View style={{ width: 28 }} />)}
        <View style={isBare ? { gap: 4 } : {
          flexShrink: 1, paddingHorizontal: 14, paddingVertical: 9, borderRadius: 22, gap: 4, overflow: 'hidden',
          borderBottomRightRadius: isMine ? 6 : 22, borderBottomLeftRadius: isMine ? 22 : 6,
          borderColor: isMine ? color.mineLine : color.theirsLine, backgroundColor: isMine ? color.mine : color.theirs,
        }}>
          {!isBare && <Metal finish={isMine ? 'bubble' : 'theirs'} />}
          {!isMine && showsName && (
            <View style={[styles.row, { gap: 6 }]}>
              <T bold size={13} tone={colorOf(message.from)}>{message.name}</T>
              {message.isAdmin && <T size={11} tone={color.muted}>{t('Admin')}</T>}
            </View>
          )}
          {message.isForwarded && !message.isUnsent && (
            <View style={[styles.row, { gap: 4 }]}><Icon name="forward" size={11} color={color.faint} /><T size={12} tone={color.faint} style={{ fontStyle: 'italic' }}>{t('Forwarded')}</T></View>
          )}
          {message.isUnsent ? (
            <View style={[styles.row, { gap: 6 }]}><Icon name="eyeOff" size={13} color={color.faint} /><T size={15} tone={color.faint} style={{ fontStyle: 'italic' }}>{t(isMine ? 'You deleted this message' : 'This message was deleted')}</T></View>
          ) : (
            <>
              {message.reply && (
                <View style={{ paddingHorizontal: 8, paddingVertical: 4, borderRadius: 8, backgroundColor: '#00000044', borderLeftWidth: 3, borderLeftColor: colorOf(message.reply.id) }}>
                  <T bold size={12} tone={color.soft}>{message.reply.name}</T>
                  <T size={13} tone={color.soft} numberOfLines={2}>{message.reply.text}</T>
                </View>
              )}
              {message.picture && (
                <Pressable role="button" accessibilityLabel={t('Photo from {name}', { name: message.name })} onPress={() => viewPhoto(`data:image/jpeg;base64,${message.picture}`)} onLongPress={onLongPress}>
                  <Image source={{ uri: `data:image/jpeg;base64,${message.picture}` }} style={{ width: 230, height: 230, borderRadius: 12 }} />
                </Pressable>
              )}
              {message.gif && <GifView gif={message.gif} most={230} />}
              {message.prediction && !message.isUnsent && <PredictionCard chatID={chatID} questionID={message.prediction} />}
              {message.voice && <GroupVoice chatID={chatID} message={message} />}
              {message.file && (
                <Pressable role="button" accessibilityLabel={t('Open {name}', { name: message.file.name })} onPress={() => void openFile()} onLongPress={onLongPress}
                  style={({ pressed }) => [styles.row, { gap: 10, padding: 10, borderRadius: 12, backgroundColor: '#00000044', opacity: pressed ? 0.7 : 1, minWidth: 200 }]}>
                  <FileBadge name={message.file.name} />
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <T bold size={14} numberOfLines={2}>{message.file.name}</T>
                    <T size={12} tone={color.soft}>{sizeText(message.file.size)} · {t('Tap to open')}</T>
                  </View>
                </Pressable>
              )}
              {!!message.text && !message.prediction && (isBig ? <T size={48} style={{ lineHeight: 58 }}>{message.text}</T>
                // A table, list, steps or code show in their shape, as in Huddle AI's answers.
                : hasShape(message.text) ? <MessageText text={message.text} size={16} drawn={sendPicture} /> : <T size={16} style={{ lineHeight: 22 }}>{message.text}</T>)}
            </>
          )}
          {time}
        </View>
      </Pressable>
      {/* Reactions sit on the bubble's lower edge; tap one to add yours or take it back. */}
      {!!message.reactions?.length && (
        <View style={[styles.row, { position: 'absolute', bottom: -14, [isMine ? 'right' : 'left']: isMine ? 10 : 46, gap: 4 }]}>
          {message.reactions.map((one) => (
            <Pressable key={one.emoji} role="button" accessibilityLabel={t('{emoji} {count}', { emoji: one.emoji, count: String(one.count) })} onPress={() => react(one.isMine ? '' : one.emoji)}
              style={[styles.row, { gap: 3, height: 26, paddingHorizontal: 7, borderRadius: 13, borderWidth: 1, borderColor: one.isMine ? readBlue : '#FFFFFF24', backgroundColor: '#1E1F22' }]}>
              <T size={14} style={{ lineHeight: 18 }}>{one.emoji}</T>
              {one.count > 1 && <T bold size={12} tone={color.soft}>{one.count}</T>}
            </Pressable>
          ))}
        </View>
      )}
    </View>
  );
}

/** A voice note in a real chat: its sound loads the first time it's played, then plays like any voice note. */
function GroupVoice({ chatID, message }: { chatID: string; message: GroupMessage }) {
  const [audio, setAudio] = useState<string>();
  const [state, setState] = useState<'idle' | 'loading' | 'failed'>('idle');
  const load = async () => {
    setState('loading');
    try { setAudio((await app.aiServer!.groupFile(chatID, message.id)).data); setState('idle'); } catch { setState('failed'); }
  };
  if (audio) return <VoiceNoteBubble id={`group-${message.id}`} audio={audio} seconds={message.voice!.seconds} bars={message.voice!.bars} isMine={message.isMine} />;
  return (
    <Pressable role="button" accessibilityLabel={t('Play voice message')} onPress={() => void load()} style={[styles.row, { gap: 10, minWidth: 200, minHeight: 40 }]}>
      <View style={[styles.center, { width: 36, height: 36, borderRadius: 18, backgroundColor: '#FFFFFF1F' }]}>{state === 'loading' ? <AIWave size={3} /> : <Icon name="play" size={16} color={color.white} />}</View>
      <View style={[styles.row, { flex: 1, gap: 2 }]} aria-hidden>
        {(message.voice!.bars.length ? message.voice!.bars : Array.from({ length: 24 }, () => 0.3)).slice(0, 28).map((bar, i) => <View key={i} style={{ width: 3, borderRadius: 2, height: 4 + Math.round(bar * 20), backgroundColor: color.soft }} />)}
      </View>
      <T size={12} tone={state === 'failed' ? color.dangerText : color.soft}>{state === 'failed' ? t('Try again') : clockOf(message.voice!.seconds)}</T>
    </Pressable>
  );
}

/** Like the main chat's: + opens Photo, Document and GIFs; the smile opens stickers; then the box and Send. */
function Composer({ send, sendVoice, placeholder, text, setText, predict, schedule }: {
  /** Opens Schedule a message. */ schedule?: () => void;
  send: (text: string, picture?: string, file?: { name: string; data: string }, gif?: GroupMessage['gif']) => Promise<void>; sendVoice: (note: VoiceNote) => Promise<void>;
  placeholder: string; text: string; setText: (text: string) => void;
  /** In a group: start a Prediction game, which comes into the chat as a card. */
  predict?: () => void;
}) {
  const [isSending, setSending] = useState(false);
  // Only a photo, document or GIF shows Sending…: words go too fast for a line that would move the box.
  const [isSendingMedia, setSendingMedia] = useState(false);
  const [showsAdd, setShowsAdd] = useState(false);
  // Where the + list sits: just above the message box, measured when it opens.
  const [addAbove, setAddAbove] = useState<number>();
  const boxRef = useRef<ComponentRef<typeof View>>(null);
  // A photo or document picker can't open while the + list is still closing on iPhone: it gets stuck, and every try after
  // fails with "different document picking in progress". So what was tapped runs once the list has fully closed.
  const pending = useRef<(() => void) | undefined>(undefined);
  const runPending = () => { const work = pending.current; pending.current = undefined; work?.(); };
  const afterClose = (work: () => void) => {
    pending.current = work;
    setShowsAdd(false);
    // Only iPhone says when a Modal has closed; elsewhere, a moment is enough.
    if (Platform.OS !== 'ios') setTimeout(runPending, 80);
  };
  const openAdd = () => {
    Keyboard.dismiss();
    const box = boxRef.current;
    if (!box) return;
    box.measureInWindow((_x: number, y: number) => { setAddAbove(Dimensions.get('window').height - y + 8); setShowsAdd(true); });
  };
  const [showsStickers, setShowsStickers] = useState(false);
  const [problem, setProblem] = useState<string>();
  const [isPolishing, setPolishing] = useState(false);
  // Speak to type: the words appear in the box as they're said, added after anything already typed. Nothing is sent until Send.
  const voice = useRef<Voice | undefined>(undefined);
  const [isListening, setListening] = useState(false);
  useEffect(() => () => voice.current?.cancel(), []);
  const speak = () => {
    if (voice.current) { voice.current.stop(); return; }
    const before = text.trim();
    setProblem(undefined); setShowsAdd(false); setListening(true);
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    voice.current = listen((app.speechLanguage ?? app.language) as Language, {
      heard: (words) => setText([before, words].filter(Boolean).join(' ')),
      done: (issue, end) => { voice.current = undefined; setListening(false); void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {}); if (issue && end !== 'quiet') setProblem(issue); },
    }, undefined, { live: true, transcribe: app.speechTranscribe });
  };
  // A voice note: tap the mic to record, then the bin to throw it away or Send. At most a minute.
  const [note, setNote] = useState<NoteRecording>();
  const noteRef = useRef<NoteRecording | undefined>(undefined);
  // After stopping: the note to play back, then Send or throw away.
  const [recorded, setRecorded] = useState<VoiceNote>();
  const [, tick] = useState(0);
  useEffect(() => {
    if (!note) return;
    const timer = setInterval(() => tick((n) => n + 1), 200);
    return () => clearInterval(timer);
  }, [note]);
  useEffect(() => () => noteRef.current?.cancel(), []);
  const startNote = async () => {
    setProblem(undefined); setShowsAdd(false);
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    const started = await recordVoiceNote();
    if ('problem' in started) { setProblem(started.problem); return; }
    noteRef.current = started;
    setNote(started);
  };
  /** Stops recording: to listen first (`andSend` false), or to send it straight away. */
  const stopNote = async (andSend: boolean) => {
    const recording = noteRef.current;
    noteRef.current = undefined;
    setNote(undefined);
    if (!recording) return;
    if (recording.seconds() < 1) { recording.cancel(); setProblem('That was too short. Tap the mic and speak, then tap stop.'); return; }
    const made = await recording.stop();
    if (!made) return;
    if ('problem' in made) { setProblem(made.problem); return; }
    if (andSend) void sendNote(made); else setRecorded(made);
  };
  const cancelNote = () => { noteRef.current?.cancel(); noteRef.current = undefined; setNote(undefined); setRecorded(undefined); };
  const sendNote = async (made: VoiceNote) => {
    setRecorded(undefined);
    setSending(true);
    try { await sendVoice(made); } catch { setRecorded(made); } finally { setSending(false); }
  };
  const go = async (picture?: string, file?: { name: string; data: string }, gif?: GroupMessage['gif'], words = text.trim()) => {
    if ((!words && !picture && !file && !gif) || isSending) return;
    // Words leave the box at once, as in other chat apps, so the box doesn't jump while it sends; they come back if it fails.
    const isWords = !picture && !file && !gif;
    const typed = text;
    if (isWords && words === text.trim()) setText('');
    setSending(true); setSendingMedia(!isWords); setProblem(undefined);
    try { await send(gif ? '' : words, picture, file, gif); if (!isWords && !gif && words === text.trim()) setText(''); } catch { if (isWords) setText(typed); } finally { setSending(false); setSendingMedia(false); }
  };
  const photo = async () => {
    setShowsAdd(false);
    const picked = await pickAdPhoto();
    if (!picked) return;
    if ('problem' in picked) setProblem(picked.problem); else void go(picked.image);
  };
  const document = async () => {
    setShowsAdd(false);
    const picked = await pickGroupFile();
    if (!picked) return;
    if ('problem' in picked) setProblem(picked.problem); else void go(undefined, picked);
  };
  // AI fixes the spelling and grammar of what's typed, in place; nothing is sent.
  const polish = async () => {
    if (!text.trim() || isPolishing) return;
    setPolishing(true);
    try { const fixed = await app.rewriteText(text.trim()); if (fixed) setText(fixed); } catch { setProblem('AI couldn’t change it this time.'); } finally { setPolishing(false); }
  };
  return (
    <View style={{ gap: 8, paddingHorizontal: 12 }}>
      {/* The + list floats over the chat; a tap anywhere else on the screen closes it. */}
      <Modal visible={showsAdd && addAbove !== undefined} transparent animationType="fade" onRequestClose={() => setShowsAdd(false)} onDismiss={runPending}>
        <Pressable accessibilityLabel={t('Close')} onPress={() => setShowsAdd(false)} style={StyleSheet.absoluteFill} />
        <View style={{ position: 'absolute', left: 12, right: 12, bottom: addAbove ?? 0, borderRadius: 24, borderWidth: 1, borderColor: '#FFFFFF1F', backgroundColor: '#0A0A0B', overflow: 'hidden' }}>
          <AddRow first icon="image" label="Photo" onPress={() => afterClose(() => void photo())} />
          <AddRow icon="doc" label="Document" onPress={() => afterClose(() => void document())} />
          {/* GIFs and stickers open from the smiley in the message box, so they're not repeated here. */}
          {schedule && <AddRow icon="clock" label="Schedule a message" onPress={() => afterClose(schedule)} />}
          {predict && <AddRow icon="sparkle" label="Prediction game" onPress={() => afterClose(predict)} />}
        </View>
      </Modal>
      {!!problem && <T size={13} tone={color.dangerText}>{t(problem)}</T>}
      {(isSendingMedia || isPolishing) && <View style={[styles.row, { gap: 8 }]}><AIWave size={4} /><T size={12} tone={color.muted}>{t(isPolishing ? 'Huddle AI is fixing it…' : 'Sending…')}</T></View>}
      <View ref={boxRef} collapsable={false} style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 6 }}>
        {recorded && !note ? (
          <>
            <RoundButton icon="trash" label="Delete voice note" onPress={cancelNote} disabled={isSending} />
            <View style={{ flex: 1, minWidth: 0 }}><VoiceNoteBubble id="draft-note" audio={recorded.audio} seconds={recorded.seconds} bars={recorded.bars} isMine={false} /></View>
          </>
        ) : note ? (
          <>
            <RoundButton icon="trash" label="Delete voice note" onPress={cancelNote} />
            <View style={[styles.row, { flex: 1, minWidth: 0, minHeight: 44, paddingHorizontal: 14, borderRadius: 22, backgroundColor: color.panel, borderWidth: 1, borderColor: color.fieldLine, gap: 10 }]} aria-live="polite">
              <View style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: color.danger }} />
              <T bold size={14} style={{ fontVariant: ['tabular-nums'] }}>{clockOf(note.seconds())}</T>
              <View style={[styles.row, { flex: 1, gap: 2, overflow: 'hidden', justifyContent: 'flex-end' }]} aria-hidden>
                {Array.from({ length: 20 }, (_, i) => <View key={i} style={{ width: 3, borderRadius: 2, height: 4 + Math.round(18 * (i === 19 ? note.level() : Math.abs(Math.sin((note.seconds() * 4 + i) * 1.7)) * note.level())), backgroundColor: color.soft }} />)}
              </View>
            </View>
          </>
        ) : (
          <>
            <RoundButton icon={showsAdd ? 'close' : 'plus'} label={showsAdd ? 'Close' : 'Add a photo, document or GIF'} selected={showsAdd} onPress={openAdd} disabled={isSending} />
            <View style={{ flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'flex-end', borderRadius: 24, borderWidth: 1, borderColor: isListening ? '#8FA2FF' : '#FFFFFF1A', backgroundColor: '#1C1C21' }}>
              <TextInput accessibilityLabel={t('Message')} placeholder={isListening ? t('Listening…') : placeholder} placeholderTextColor={color.faint} value={text} onChangeText={(value) => { setProblem(undefined); setText(value); }} onFocus={() => setShowsAdd(false)} multiline maxLength={2000}
                keyboardAppearance="dark" style={{ flex: 1, minWidth: 0, minHeight: 44, maxHeight: 120, paddingLeft: 16, paddingRight: 4, paddingTop: 12, paddingBottom: 10, fontSize: 16, color: color.white }} />
              {text.trim() && !isListening ? (
                <Pressable role="button" accessibilityLabel={t('Fix with AI')} hitSlop={4} onPress={() => void polish()} style={[styles.center, { width: 38, height: 44 }]}>
                  <Icon name="sparkle" size={18} color={color.soft} />
                </Pressable>
              ) : (
                <Pressable role="button" accessibilityLabel={t('GIFs and stickers')} hitSlop={4} onPress={() => setShowsStickers(true)} style={[styles.center, { width: 38, height: 44 }]}>
                  <Icon name="smile" size={19} color={color.soft} />
                </Pressable>
              )}
            </View>
            {/* Speak to type, outside the box: the words appear in it as they're said. */}
            {isListening ? (
              <Pressable role="button" accessibilityLabel={t('Stop listening')} onPress={speak}
                style={({ pressed }) => [styles.center, { width: 44, height: 44, borderRadius: 22, backgroundColor: pressed ? '#D1D1D6' : '#F5F5F7' }]}>
                <AIWave size={4} tint="#000000" />
              </Pressable>
            ) : <RoundButton icon="wave" label="Speak to type" onPress={speak} disabled={isSending} />}
          </>
        )}
        {/* A voice note: tap the mic to record, tap stop to listen to it, then Send. Or Send while recording. */}
        {recorded && !note ? <RoundButton icon="send" label="Send voice note" finish="silver" disabled={isSending} onPress={() => void sendNote(recorded)} />
          : note ? (
            <>
              <Pressable role="button" accessibilityLabel={t('Stop and listen')} onPress={() => void stopNote(false)}
                style={({ pressed }) => [styles.center, { width: 44, height: 44, borderRadius: 22, backgroundColor: pressed ? '#3A3A3C' : '#2C2C2E' }]}>
                <View style={{ width: 14, height: 14, borderRadius: 3, backgroundColor: color.danger }} />
              </Pressable>
              <RoundButton icon="send" label="Send voice note" finish="silver" onPress={() => void stopNote(true)} />
            </>
          )
          : text.trim() && !isListening
            ? <RoundButton icon="send" label="Send" finish="silver" disabled={isSending} onPress={() => void go()} />
            : <RoundButton icon="mic" label="Record a voice note" disabled={isSending || isListening} onPress={() => void startNote()} />}
      </View>
      {!!note && <T size={12} tone={color.muted} style={{ paddingHorizontal: 4 }}>{t('Recording… tap stop to listen first, or send.')}</T>}
      {!!recorded && !note && <T size={12} tone={color.muted} style={{ paddingHorizontal: 4 }}>{t('Play it to check, then send. The bin throws it away.')}</T>}
      {isListening && <T size={12} tone={color.muted} style={{ paddingHorizontal: 4 }}>{t('Listening… tap the dots when you’re done, then Send.')}</T>}
      {showsStickers && (
        <StickerPicker close={() => setShowsStickers(false)}
          sendSticker={(sticker) => { const one = stickerOf(sticker); if (one) void go(undefined, undefined, undefined, one.emoji); }}
          sendGif={(gif) => void go(undefined, undefined, { url: gif.url, width: gif.width, height: gif.height })} />
      )}
    </View>
  );
}

const AddRow = ({ icon, label, detail, onPress, first }: { icon: 'image' | 'doc' | 'smile' | 'sparkle' | 'clock'; label: string; detail?: string; onPress: () => void; first?: boolean }) => (
  <Pressable role="button" accessibilityLabel={t(label)} onPress={onPress}
    style={({ pressed }) => [styles.row, { gap: 14, minHeight: 56, paddingHorizontal: 16, paddingVertical: 8, borderTopWidth: first ? 0 : 1, borderColor: '#FFFFFF12', backgroundColor: pressed ? '#1C1C1E' : undefined }]}>
    <View style={[styles.center, { width: 34, height: 34, borderRadius: 11, backgroundColor: '#151517', borderWidth: 1, borderColor: '#FFFFFF17' }]}><Icon name={icon} size={17} color={color.white} /></View>
    <View style={{ flex: 1 }}>
      <T bold size={16}>{t(label)}</T>
      {!!detail && <T size={12} tone={color.muted}>{t(detail)}</T>}
    </View>
  </Pressable>
);

/** A friend's page, from tapping their name at the top of a chat: their photo (tap for full screen), online or last seen, calls, AI's summary, and what was shared. */
function ContactInfo({ id, group, other, messages, act, go }: { id: string; group: Group; other?: GroupMember; messages: GroupMessage[]; act: (work: () => Promise<unknown>) => Promise<void>; go: (page: GroupPage) => void }) {
  const named = app.namedGroup(group);
  const [viewing, setViewing] = useState<string>();
  // The picture shown at the top, full size: yours in your own chat, the friend's, or the group's.
  const own = named.isSelf ? myPhoto() : named.isDirect ? named.photo : named.picture;
  const shownPhoto = own ? (own.startsWith('data:') || own.startsWith('file:') || own.startsWith('http') ? own : `data:image/jpeg;base64,${own}`) : named.isDirect ? app.photoOf(named.withUsername) : undefined;
  // Schedule a message to this friend: Huddle sends it at its time. (Summary is in Huddle AI in the chat.)
  const [scheduledList, setScheduledList] = useScheduled(id);
  const [scheduling, setScheduling] = useState<ScheduledMessage | 'new'>();
  const [note, setNote] = useState<string>();
  const photos = messages.filter((one) => one.picture && !one.isUnsent).reverse();
  const docs = messages.filter((one) => one.file && !one.isUnsent).reverse();
  const call = (isVideo: boolean) => void app.callFriend({ chat: id }, named.name, isVideo).then((wrong) => wrong && setNote(t(wrong)));
  return (
    <Scroll>
      <Header title={t('Contact info')} />
      <View style={{ alignItems: 'center', gap: 6 }}>
        <Pressable role="button" accessibilityLabel={t('See photo')} disabled={!shownPhoto} onPress={() => { if (shownPhoto) setViewing(shownPhoto); }}>
          <GroupPicture group={named} size={110} />
        </Pressable>
        <T bold size={24} numberOfLines={1}>{named.name}</T>
        {!!presenceOf(group) && <T size={14} tone={group.isOnline ? readBlue : color.muted}>{presenceOf(group)}</T>}
      </View>
      <View style={[styles.row, { gap: 10 }]}>
        {([['phone', 'Audio', () => call(false)], ['video', 'Video', () => call(true)], ['clock', 'Schedule', () => setScheduling('new')]] as const).map(([icon, label, onPress]) => (
          <Pressable key={label} role="button" onPress={onPress} style={({ pressed }) => [styles.center, { flex: 1, gap: 6, height: 72, borderRadius: 16, borderWidth: 1, borderColor: '#FFFFFF17', backgroundColor: pressed ? '#262628' : '#151517' }]}>
            <Icon name={icon} size={20} color={color.white} /><T bold size={13}>{t(label)}</T>
          </Pressable>
        ))}
      </View>
      {!!note && <T size={13} tone={color.dangerText}>{note}</T>}
      {!!scheduledList.length && (
        <View style={{ gap: 8 }}>
          <T bold size={15}>{t('Scheduled')}</T>
          <ScheduledCards list={scheduledList} open={setScheduling} />
        </View>
      )}
      {scheduling && <ScheduleSheet key={scheduling === 'new' ? 'new' : scheduling.id} chatID={id} to={named.name} editing={scheduling === 'new' ? undefined : scheduling} close={() => setScheduling(undefined)} changed={setScheduledList} />}
      {!!photos.length && (
        <View style={{ gap: 8 }}>
          <T bold size={15}>{t('Photos')}</T>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
            {photos.slice(0, 30).map((one) => (
              <Pressable key={one.id} role="button" accessibilityLabel={t('Photo')} onPress={() => setViewing(`data:image/jpeg;base64,${one.picture}`)}>
                <Image source={{ uri: `data:image/jpeg;base64,${one.picture}` }} style={{ width: 86, height: 86, borderRadius: 10 }} />
              </Pressable>
            ))}
          </ScrollView>
        </View>
      )}
      {!!docs.length && (
        <View style={{ gap: 6 }}>
          <T bold size={15}>{t('Documents')}</T>
          {docs.slice(0, 20).map((one) => (
            <Pressable key={one.id} role="button" onPress={() => void openFile(`group-${one.id}`, one.file!.name, async () => (await app.aiServer!.groupFile(id, one.id)).data).then((failed) => failed && setNote(t(failed)))}
              style={({ pressed }) => [styles.row, { gap: 10, padding: 10, borderRadius: 12, backgroundColor: pressed ? '#262628' : '#151517' }]}>
              <FileBadge name={one.file!.name} /><T bold size={14} numberOfLines={1} style={{ flex: 1 }}>{one.file!.name}</T>
            </Pressable>
          ))}
        </View>
      )}
      <View style={[styles.box, { padding: 4 }]}>
        <Choice label={t('Mute notifications')} value={!!group.isMuted} onChange={(isMuted) => void act(() => app.aiServer!.groupChoose({ id, isMuted }))} />
      </View>
      {!!other && (
        <Button label={other.isBlocked ? 'Unblock' : 'Block'} finish="graphite" icon="flag"
          onPress={() => void act(() => app.aiServer!.groupChoose({ id, ...(other.isBlocked ? { unblock: other.code } : { block: other.code }) }))} />
      )}
      <Button label="Back to the chat" finish="graphite" onPress={() => app.groupBack()} />
      {viewing && <PhotoViewer uri={viewing} sharper={named.isDirect && viewing === shownPhoto ? () => app.fullPhotoOf(named.withUsername) : undefined} close={() => setViewing(undefined)} />}
    </Scroll>
  );
}

/** About the group, its members, the invite code, mute, and leaving. Admins can edit it and manage members. */
function GroupInfo({ id, go }: { id: string; go: (page: GroupPage) => void }) {
  const [group, setGroup] = useState<Group>();
  const [members, setMembers] = useState<GroupMember[]>();
  const [picked, setPicked] = useState<GroupMember>();
  const [isEditing, setEditing] = useState(false);
  const [isLeaving, setLeaving] = useState(false);
  // Shown before leaving: any balance in Splits, which stays after they leave.
  const [splitView, setSplitView] = useState<SplitsView>();
  const [problem, setProblem] = useState<string>();
  const [shared, setShared] = useState<GroupMessage[]>([]);
  const load = async () => {
    try {
      const [chat, list] = await Promise.all([app.aiServer!.groupMessages(id, myName()), app.aiServer!.groupMembers(id)]);
      if (chat) { setGroup(chat.group); setShared(chat.messages); }
      setMembers(list);
    } catch (error) { setProblem(problemOf(error)); }
  };
  // Loaded once when it opens, and again after each change.
  usePoll(load, [id], 60_000);
  const isAdmin = group?.role === 'admin';
  const act = async (work: () => Promise<unknown>) => {
    setPicked(undefined);
    try { await work(); await load(); } catch (error) { setProblem(problemOf(error)); }
  };
  const leave = async () => {
    try { await app.aiServer!.leaveGroup(id); app.closeGroups(); } catch (error) { setProblem(problemOf(error)); }
  };
  if (!group) return <Scroll><Header title={t('Group info')} />{problem ? <T tone={color.dangerText}>{t(problem)}</T> : <AIWave />}</Scroll>;
  if (group.isDirect) return <ContactInfo group={group} other={members?.find((one) => !one.isMe)} messages={shared} act={act} go={go} id={id} />;
  if (isEditing) return <Scroll><EditGroup group={group} done={(next) => { setEditing(false); if (next) setGroup(next); }} /></Scroll>;
  return (
    <Scroll>
      <Header title={t('Group info')} />
      <View style={{ alignItems: 'center', gap: 6 }}>
        <GroupPicture group={group} size={88} />
        <T bold size={22}>{group.name}</T>
        <T size={13} tone={color.muted}>{[t(group.kind), group.city, membersText(group), t(group.isPublic ? 'Public' : 'Private')].filter(Boolean).join(' · ')}</T>
      </View>
      {!!group.about && <View style={[styles.box, { padding: 14 }]}><T size={14} tone={color.soft}>{group.about}</T></View>}
      {isAdmin && <Button small label="Edit group" icon="compose" finish="graphite" onPress={() => setEditing(true)} />}
      {!!group.invite && (
        <View style={[styles.box, { padding: 14, gap: 8 }]}>
          <T bold size={15}>{t('Invite people')}</T>
          <T size={13} tone={color.muted}>{t(group.isPublic ? 'Anyone can also find this group in Find groups.' : 'Only people with this code can join.')}</T>
          <View style={[styles.row, { gap: 10 }]}>
            <T bold size={20} selectable style={{ flex: 1, letterSpacing: 2 }}>{group.invite}</T>
            <Button small label="Share" icon="share" onPress={() => void Share.share({ message: inviteMessage(group) })} />
          </View>
        </View>
      )}
      <View style={[styles.box, { paddingHorizontal: 14 }]}>
        <Choice label={t('Mute notifications')} value={!!group.isMuted} onChange={(isMuted) => void act(() => app.aiServer!.groupChoose({ id, isMuted }))} />
      </View>
      {isTravel(group.kind) && <Button label="Trips" icon="car" finish="graphite" onPress={() => go({ name: 'trips', id })} />}
      {!group.isDirect && <Button label="Games" icon="star" finish="graphite" onPress={() => go({ name: 'games', id })} />}
      <T bold size={15}>{t('Members ({count})', { count: number(members?.length ?? 0) })}</T>
      {!members ? <AIWave /> : members.map((member) => (
        <Pressable key={member.code} role="button" disabled={member.isMe} onPress={() => setPicked(member)} style={({ pressed }) => [styles.row, { gap: 12, paddingVertical: 6, opacity: pressed ? 0.7 : 1 }]}>
          <Avatar name={member.name} size={40} isMe={member.isMe} photo={member.photo ? `data:image/jpeg;base64,${member.photo}` : undefined} />
          <T size={15} style={{ flex: 1 }} numberOfLines={1}>{member.isMe ? t('You') : member.name}{member.isBlocked ? ` · ${t('Blocked')}` : ''}</T>
          {member.role === 'admin' && <T size={12} tone={color.soft} style={{ borderWidth: 1, borderColor: color.line, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 2 }}>{t('Admin')}</T>}
        </Pressable>
      ))}
      {!!problem && <T size={13} tone={color.dangerText}>{t(problem)}</T>}
      {isLeaving ? (
        <View style={[styles.box, { padding: 14, gap: 10 }]}>
          <T bold size={15}>{t('Leave {name}?', { name: group.name })}</T>
          <T size={13} tone={color.muted}>{t(isAdmin ? 'If you’re the only admin, the member who joined first becomes admin.' : 'You can join again later if it’s public.')}</T>
          {!!splitView?.debts.some((one) => one.from === splitView.me || one.to === splitView.me) && (
            <LeaveWithBalance groupName={group.name} view={splitView} cancel={() => { setLeaving(false); setSplitView(undefined); }} leave={() => void leave()} settle={() => { setLeaving(false); setSplitView(undefined); go({ name: 'splits', id }); }} />
          )}
          <View style={styles.row}>
            <Button small label="Leave group" onPress={() => void leave()} style={{ flex: 1 }} />
            <Button small label="Cancel" finish="graphite" onPress={() => setLeaving(false)} />
          </View>
        </View>
      ) : <Button label="Leave group" finish="graphite" onPress={() => { setLeaving(true); void app.aiServer!.splits(id).then(setSplitView, () => {}); }} />}
      {picked && (
        <Sheet title={picked.name} close={() => setPicked(undefined)}>
          <Button label="Message privately" icon="chats" finish="graphite" onPress={() => void act(async () => { const chat = await app.aiServer!.directChat(id, picked.code); void app.loadGroups(); go({ name: 'chat', id: chat.group.id }); })} />
          <Button label={picked.isBlocked ? 'Unblock' : 'Block'} finish="graphite" onPress={() => void act(() => app.aiServer!.groupChoose({ id, ...(picked.isBlocked ? { unblock: picked.code } : { block: picked.code }) }))} />
          {!picked.isBlocked && <T size={12} tone={color.muted}>{t('Blocking hides their messages for you, and they can’t message you privately.')}</T>}
          {isAdmin && (
            <>
              <Button label={picked.role === 'admin' ? 'Remove as admin' : 'Make admin'} finish="graphite" onPress={() => void act(() => app.aiServer!.groupAdmin({ id, action: picked.role === 'admin' ? 'unadmin' : 'admin', member: picked.code }))} />
              <Button label="Remove from group" finish="graphite" onPress={() => void act(() => app.aiServer!.groupAdmin({ id, action: 'remove', member: picked.code }))} />
            </>
          )}
        </Sheet>
      )}
    </Scroll>
  );
}

function EditGroup({ group, done }: { group: Group; done: (group?: Group) => void }) {
  const [name, setName] = useState(group.name);
  const [about, setAbout] = useState(group.about);
  const [city, setCity] = useState(group.city ?? '');
  const [isPublic, setPublic] = useState(group.isPublic);
  const [picture, setPicture] = useState<string | null | undefined>(undefined);
  const [problem, setProblem] = useState<string>();
  const shown = picture === undefined ? group.picture : picture ?? undefined;
  const pick = async () => {
    const picked = await pickAdPhoto();
    if (picked && !('problem' in picked)) setPicture(picked.image);
  };
  const save = async () => {
    try { done(await app.aiServer!.editGroup({ id: group.id, name: name.trim(), about: about.trim(), city: city.trim(), isPublic, ...(picture !== undefined && { picture }) })); } catch (error) { setProblem(problemOf(error)); }
  };
  return (
    <>
      <View style={[styles.row, { gap: 12 }]}>
        <RoundButton icon="back" label="Back" onPress={() => done()} />
        <View style={{ flex: 1 }}><Title size={22}>{t('Edit group')}</Title></View>
      </View>
      <View style={[styles.row, { gap: 14 }]}>
        <Pressable role="button" accessibilityLabel={t('Change the group picture')} onPress={() => void pick()}><GroupPicture group={{ ...group, picture: shown }} size={72} /></Pressable>
        <View style={{ flex: 1, gap: 6 }}>
          <Button small label="Change picture" finish="graphite" onPress={() => void pick()} />
          {!!shown && <Button small label="Remove picture" finish="graphite" onPress={() => setPicture(null)} />}
        </View>
      </View>
      <Field label="Group name" value={name} onChangeText={setName} maxLength={60} />
      <Field label={`${t('About the group')} (${t('optional')})`} value={about} onChangeText={setAbout} maxLength={300} multiline />
      <Field label={`${t('City or area')} (${t('optional')})`} value={city} onChangeText={setCity} maxLength={60} />
      <View style={[styles.box, { paddingHorizontal: 14 }]}><Choice label={t('Public: anyone can find and join')} value={isPublic} onChange={setPublic} /></View>
      <Button label="Save" disabled={!name.trim()} onPress={() => void save()} />
      {!!problem && <T size={13} tone={color.dangerText}>{t(problem)}</T>}
    </>
  );
}

/** Travel groups: who's traveling when, so people on the same flight can find each other, such as to help an elder. */
function Trips({ id, go }: { id: string; go: (page: GroupPage) => void }) {
  const [trips, setTrips] = useState<GroupTrip[]>();
  const [problem, setProblem] = useState<string>();
  const [tag, setTag] = useState<TripTag>();
  usePoll(async () => { try { setTrips(await app.aiServer!.groupTrips(id)); } catch (error) { setProblem(problemOf(error)); } }, [id], 30_000);
  const message = async (trip: GroupTrip) => {
    try { const chat = await app.aiServer!.directChat(id, trip.member); void app.loadGroups(); go({ name: 'chat', id: chat.group.id }); } catch (error) { setProblem(problemOf(error)); }
  };
  const remove = async (trip: GroupTrip) => { try { setTrips(await app.aiServer!.removeGroupTrip(id, trip.id)); } catch (error) { setProblem(problemOf(error)); } };
  const shown = (trips ?? []).filter((one) => !tag || one.tag === tag);
  const days = [...new Set(shown.map((one) => one.day))];
  return (
    <Scroll>
      <Header title={t('Trips')} detail={t('Find people on the same flight or route')} />
      <Button label="Post your trip" icon="plus" onPress={() => go({ name: 'trip', id })} />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0, marginHorizontal: -20 }} contentContainerStyle={{ gap: 8, paddingHorizontal: 20 }}>
        <Chip label="All" isOn={!tag} onPress={() => setTag(undefined)} />
        {tripTags.map((one) => <Chip key={one} label={one} isOn={tag === one} onPress={() => setTag(one)} />)}
      </ScrollView>
      {problem ? <T size={13} tone={color.dangerText}>{t(problem)}</T> : !trips ? <AIWave /> : !shown.length ? (
        <View style={[styles.box, { padding: 16, gap: 8, alignItems: 'center' }]}>
          <Icon name="car" size={26} color={color.soft} />
          <T size={14} tone={color.muted} style={{ textAlign: 'center' }}>{t('No trips posted yet. Post yours, so others on the same day can find you.')}</T>
        </View>
      ) : days.map((day) => (
        <View key={day} style={{ gap: 8 }}>
          <T bold size={15}>{tripDay(day)}</T>
          {shown.filter((one) => one.day === day).map((trip) => (
            <View key={trip.id} style={[styles.box, { padding: 14, gap: 8 }]}>
              <View style={[styles.row, { gap: 10 }]}>
                <Avatar name={trip.name} size={40} />
                <View style={{ flex: 1 }}>
                  <T bold size={15}>{trip.isMine ? t('You') : trip.name}</T>
                  <T size={13} tone={color.muted}>{[`${trip.from} → ${trip.to}`, trip.flight].filter(Boolean).join(' · ')}</T>
                </View>
              </View>
              <T size={12} tone={color.white} style={{ alignSelf: 'flex-start', borderWidth: 1, borderColor: color.line, borderRadius: 10, paddingHorizontal: 8, paddingVertical: 3 }}>{t(trip.tag)}</T>
              {!!trip.text && <T size={14} tone={color.soft}>{trip.text}</T>}
              {trip.isMine ? <Button small label="Remove my trip" finish="graphite" onPress={() => void remove(trip)} /> : <Button small label="Message" icon="chats" onPress={() => void message(trip)} />}
            </View>
          ))}
        </View>
      ))}
      <View style={styles.privateBox}>
        <T size={13} tone={color.soft}>{t('Stay safe: meet at the gate or another public place, and never share your passport, seat number or home address. Report anyone who makes you uneasy.')}</T>
      </View>
    </Scroll>
  );
}

function PostTrip({ id }: { id: string }) {
  const [opened] = useState(() => Date.now());
  const [day, setDay] = useState<string>();
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [flight, setFlight] = useState('');
  const [text, setText] = useState('');
  const [tag, setTag] = useState<TripTag>('Looking for a companion');
  const [problem, setProblem] = useState<string>();
  const post = async () => {
    if (!day) return;
    try { await app.aiServer!.postGroupTrip({ id, day, from: from.trim(), to: to.trim(), flight: flight.trim(), text: text.trim(), tag }); app.groupBack(); } catch (error) { setProblem(problemOf(error)); }
  };
  return (
    <Scroll>
      <Header title={t('Post your trip')} />
      <T bold size={15}>{t('When do you travel?')}</T>
      <Calendar chosen={day} onChoose={setDay} locale={localeOf(app.language)} today={opened} />
      {!!day && <T size={14} tone={color.soft}>{t('Traveling {day}', { day: tripDay(day) })}</T>}
      <View style={styles.row}>
        <View style={{ flex: 1 }}><Field label="From" placeholder={t('Such as Hyderabad')} value={from} onChangeText={setFrom} maxLength={40} /></View>
        <View style={{ flex: 1 }}><Field label="To" placeholder={t('Such as Dallas')} value={to} onChangeText={setTo} maxLength={40} /></View>
      </View>
      <Field label={`${t('Flight')} (${t('optional')})`} placeholder="EK 527" autoCapitalize="characters" value={flight} onChangeText={setFlight} maxLength={10} />
      <T bold size={15}>{t('What are you looking for?')}</T>
      <View style={{ gap: 8 }}>
        {tripTags.map((one) => (
          <Pressable key={one} role="button" aria-selected={tag === one} onPress={() => setTag(one)} style={[styles.box, styles.row, { padding: 14, gap: 10 }, tag === one && { borderColor: color.white, backgroundColor: color.raised }]}>
            <T bold size={15} style={{ flex: 1 }}>{t(one)}</T>
            {tag === one && <Icon name="check" size={16} color={color.white} />}
          </Pressable>
        ))}
      </View>
      <Field label={`${t('A few words')} (${t('optional')})`} placeholder={t('Such as My mother flies alone, her first trip abroad')} value={text} onChangeText={setText} maxLength={300} multiline />
      <Button label="Post trip" disabled={!day || !from.trim() || !to.trim()} onPress={() => void post()} />
      {!day && !!from.trim() && !!to.trim() && <T size={13} tone={color.muted}>{t('Pick your travel day on the calendar.')}</T>}
      {!!problem && <T size={13} tone={color.dangerText}>{t(problem)}</T>}
      <T size={12} tone={color.muted}>{t('Only members of this group see your trip. Don’t add your seat number.')}</T>
    </Scroll>
  );
}
