// Community groups: real group chats for any topic. Find a group, start one, or join a private one with its code;
// then chat with everyone in it. Travel groups also have Trips, to find people on the same flight, such as to help an
// elder. Each page here swipes right to go back one page; sheets drag down to close.
import { useEffect, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { Image, Pressable, ScrollView, Share, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { app, useApp, type GroupPage } from '../appModel.ts';
import type { GroupChat } from '../core/aiServer.ts';
import { groupKinds, groupProblems, iconOf, inviteMessage, isTravel, kindNames, tidyInvite, tripTags, type Group, type GroupKind, type GroupMember, type GroupMessage, type GroupTrip, type TripTag } from '../core/groups.ts';
import { localeOf, t } from '../core/language.ts';
import { pickAdPhoto } from '../pictureFiles.ts';
import { pickGroupFile, sizeText } from '../groupFiles.ts';
import { FileBadge, openFile } from './FileViewer';
import { tidyGroupName } from '../core/groupName.ts';
import { Icon } from '../ui/icons.tsx';
import { AIWave } from '../ui/AIWave.tsx';
import { Avatar, Button, Choice, Field, KeyboardScreen, Metal, PlainButton, RoundButton, T, Title, styles, dismissMode } from '../ui/kit.tsx';
import { color } from '../ui/theme.ts';
import { Calendar } from '../ui/Calendar.tsx';
import { Sheet } from './Sheet.tsx';
import { AddFriend, NameGroup, NewChat } from './Friends.tsx';
import { AskPrediction, GroupGames } from './GroupGames.tsx';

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
  if (page.name === 'games') return <Scroll key={key}><Header title={t('Predictions')} detail={t('Guess what happens. Nobody sees your guess until the answer is out.')} /><GroupGames id={page.id} go={go} /></Scroll>;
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
export function GroupPicture({ group, size = 48 }: { group: Pick<Group, 'picture' | 'kind' | 'name' | 'isDirect' | 'isSelf'>; size?: number }) {
  if (group.isSelf) return <Avatar name={app.profile?.name ?? 'You'} isMe size={size} />;
  if (group.isDirect) return <Avatar name={group.name} size={size} />;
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
      <GroupPicture group={group} size={52} />
      <View style={{ flex: 1, gap: 2, minWidth: 0 }}>
        <View style={[styles.row, { gap: 6 }]}>
          <T bold size={16} numberOfLines={1} style={{ flex: 1 }}>{group.name}</T>
          {!!last && <T size={12} tone={group.unread ? color.white : color.faint}>{isToday ? timeOf(last.at) : new Date(last.at).toLocaleDateString(localeOf(app.language), { month: 'short', day: 'numeric' })}</T>}
        </View>
        <View style={[styles.row, { gap: 6 }]}>
          <T size={14} tone={color.muted} numberOfLines={1} style={{ flex: 1 }}>
            {last ? `${last.name ? `${last.name}: ` : `${t('You')}: `}${last.text}` : group.isDirect ? t(group.about) : t('{kind} · {members}', { kind: t(group.kind), members: membersText(group) })}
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
function GroupChatPage({ id, go }: { id: string; go: (page: GroupPage) => void }) {
  const insets = useSafeAreaInsets();
  const [chat, setChat] = useState<GroupChat>();
  const [preview, setPreview] = useState<Group>();
  const [problem, setProblem] = useState<string>();
  const [replyTo, setReplyTo] = useState<GroupMessage>();
  const [picked, setPicked] = useState<GroupMessage>();
  const [note, setNote] = useState<string>();
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const isMember = chat !== undefined;
  usePoll(async () => {
    try { setChat(await app.aiServer!.groupMessages(id, myName())); setProblem(undefined); } catch (error) {
      if ((error as { code?: string }).code === 'gone' && !isMember) {
        // Not a member yet: show what the group is, with Join.
        try { setPreview(await app.aiServer!.getGroup({ id })); } catch (inner) { setProblem(problemOf(inner)); }
      } else if (!chat) setProblem(problemOf(error));
    }
  }, [id], isMember ? 3000 : 60_000);
  const shownGroup = chat?.group ?? preview;
  const group = shownGroup && app.namedGroup(shownGroup);
  const send = async (text: string, picture?: string, file?: { name: string; data: string }) => {
    try {
      setChat(await app.aiServer!.sendToGroup({ id, text, ...(picture && { picture }), ...(file && { file }), ...(replyTo && { replyTo: replyTo.id }) }));
      setReplyTo(undefined); setProblem(undefined);
    } catch (error) { setProblem(problemOf(error)); throw error; }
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
      <View style={{ paddingTop: insets.top + 4, paddingLeft: 4, paddingRight: 12, paddingBottom: 8, backgroundColor: color.black, borderBottomWidth: 1, borderColor: '#1F2024', flexDirection: 'row', alignItems: 'center', gap: 6 }}>
        <PlainButton icon="back" label="Back" onPress={() => app.groupBack()} />
        <Pressable role="button" disabled={!isMember || group?.isDirect} accessibilityLabel={`${group?.name ?? ''}. ${t('Group info')}`} onPress={() => go({ name: 'info', id })} style={[styles.row, { flex: 1, minWidth: 0, minHeight: 48, gap: 10 }]}>
          {group && <GroupPicture group={group} size={38} />}
          <View style={{ flex: 1, minWidth: 0 }}>
            <T bold size={16} numberOfLines={1}>{group?.name ?? ''}</T>
            {!!group && <T size={12} tone={color.muted} numberOfLines={1}>{group.isSelf ? t('Only you see this chat') : group.isDirect ? t('Private chat · {about}', { about: group.about }) : isMember ? `${membersText(group)} · ${t('tap for group info')}` : `${t(group.kind)} · ${membersText(group)}`}</T>}
          </View>
        </Pressable>
        {isMember && !!group && isTravel(group.kind) && !group.isDirect && <Button small label="Trips" icon="car" finish="graphite" onPress={() => go({ name: 'trips', id })} />}
        {isMember && !!group && !group.isDirect && <Button small label="Games" icon="star" finish="graphite" onPress={() => go({ name: 'games', id })} />}
        {/* A chat between two friends can call: friends only, the server checks. */}
        {!!group?.isDirect && !group.isSelf && (
          <>
            <PlainButton icon="video" label="Video call" onPress={() => void app.callFriend({ chat: id }, group.name, true).then((wrong) => wrong && setNote(t(wrong)))} style={{ minWidth: 40 }} />
            <PlainButton icon="phone" label="Voice call" onPress={() => void app.callFriend({ chat: id }, group.name, false).then((wrong) => wrong && setNote(t(wrong)))} style={{ minWidth: 40 }} />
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
                <View key={message.id} style={{ gap: 6 }}>
                  {isNewDay && <T size={12} tone={color.faint} style={{ alignSelf: 'center', paddingVertical: 6 }}>{dayOf(message.at)}</T>}
                  <Bubble message={message} showsName={!group.isDirect && !isSameSender} onLongPress={() => { void Haptics.selectionAsync(); setPicked(message); }}
                    openFile={async () => { if (!message.file) return; const failed = await openFile(`group-${message.id}`, message.file.name, async () => (await app.aiServer!.groupFile(id, message.id)).data); if (failed) setNote(t(failed)); }} />
                </View>
              );
            })}
          </>
        )}
        {!!note && <T size={13} tone={color.soft} style={{ alignSelf: 'center', textAlign: 'center' }} aria-live="polite">{note}</T>}
      </ScrollView>
      {isMember && (
        <View style={{ paddingTop: 8, paddingBottom: insets.bottom + 10, gap: 8, backgroundColor: color.black, borderTopWidth: 1, borderColor: '#1F2024' }}>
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
          <Composer send={send} placeholder={t(group?.isDirect ? 'Message' : 'Message the group')} />
        </View>
      )}
      {picked && (
        <Sheet title={picked.isMine ? 'Your message' : picked.name} close={() => setPicked(undefined)}>
          <T size={14} tone={color.soft} numberOfLines={3}>{picked.text || picked.file?.name || t('Photo')}</T>
          <Button label="Reply" icon="reply" finish="graphite" onPress={() => { setReplyTo(picked); setPicked(undefined); }} />
          {!picked.isMine && <Button label="Report" icon="flag" finish="graphite" onPress={() => void report(picked)} />}
          {chat?.group.role === 'admin' && !group?.isDirect && <Button label="Delete for everyone" icon="trash" finish="graphite" onPress={() => void remove(picked)} />}
        </Sheet>
      )}
    </KeyboardScreen>
  );
}

function Bubble({ message, showsName, onLongPress, openFile }: { message: GroupMessage; showsName: boolean; onLongPress: () => void; openFile: () => Promise<void> }) {
  const isMine = message.isMine;
  return (
    <Pressable onLongPress={onLongPress} delayLongPress={350} accessibilityHint={t('Long-press to reply or report')}
      style={{ alignSelf: isMine ? 'flex-end' : 'flex-start', maxWidth: '84%', flexDirection: 'row', gap: 8, alignItems: 'flex-end' }}>
      {!isMine && (showsName ? <Avatar name={message.name} size={28} /> : <View style={{ width: 28 }} />)}
      <View style={{
        flexShrink: 1, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 16, borderWidth: 1, gap: 4, overflow: 'hidden',
        borderBottomRightRadius: isMine ? 4 : 16, borderBottomLeftRadius: isMine ? 16 : 4,
        borderColor: isMine ? color.mineLine : color.theirsLine, backgroundColor: isMine ? color.mine : color.theirs,
      }}>
        <Metal finish={isMine ? 'bubble' : 'theirs'} />
        {!isMine && showsName && (
          <View style={[styles.row, { gap: 6 }]}>
            <T bold size={13} tone={colorOf(message.from)}>{message.name}</T>
            {message.isAdmin && <T size={11} tone={color.muted}>{t('Admin')}</T>}
          </View>
        )}
        {message.reply && (
          <View style={{ paddingHorizontal: 8, paddingVertical: 4, borderRadius: 8, backgroundColor: '#00000044', borderLeftWidth: 3, borderLeftColor: colorOf(message.reply.id) }}>
            <T bold size={12} tone={color.soft}>{message.reply.name}</T>
            <T size={13} tone={color.soft} numberOfLines={2}>{message.reply.text}</T>
          </View>
        )}
        {message.picture && <Image source={{ uri: `data:image/jpeg;base64,${message.picture}` }} accessibilityLabel={t('Photo from {name}', { name: message.name })} style={{ width: 220, height: 220, borderRadius: 10 }} />}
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
        {!!message.text && <T size={16}>{message.text}</T>}
        <T size={11} tone={isMine ? color.soft : color.faint} style={{ alignSelf: 'flex-end' }}>{timeOf(message.at)}</T>
      </View>
    </Pressable>
  );
}

/** Like the main chat's: + opens Photo and Document, then the box and Send. */
function Composer({ send, placeholder }: { send: (text: string, picture?: string, file?: { name: string; data: string }) => Promise<void>; placeholder: string }) {
  const [text, setText] = useState('');
  const [isSending, setSending] = useState(false);
  const [showsAdd, setShowsAdd] = useState(false);
  const [problem, setProblem] = useState<string>();
  const go = async (picture?: string, file?: { name: string; data: string }) => {
    if ((!text.trim() && !picture && !file) || isSending) return;
    setSending(true); setProblem(undefined);
    try { await send(text.trim(), picture, file); setText(''); } catch { /* shown above */ } finally { setSending(false); }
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
  return (
    <View style={{ gap: 8, paddingHorizontal: 12 }}>
      {showsAdd && (
        <View style={{ borderRadius: 24, borderWidth: 1, borderColor: '#FFFFFF1F', backgroundColor: '#0A0A0B', overflow: 'hidden' }}>
          <AddRow first icon="image" label="Photo" onPress={() => void photo()} />
          <AddRow icon="doc" label="Document" onPress={() => void document()} />
        </View>
      )}
      {!!problem && <T size={13} tone={color.dangerText}>{t(problem)}</T>}
      {isSending && <View style={[styles.row, { gap: 8 }]}><AIWave size={4} /><T size={12} tone={color.muted}>{t('Sending…')}</T></View>}
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8 }}>
        <RoundButton icon={showsAdd ? 'close' : 'plus'} label={showsAdd ? 'Close' : 'Add a photo or document'} selected={showsAdd} onPress={() => setShowsAdd(!showsAdd)} disabled={isSending} />
        <TextInput accessibilityLabel={t('Message')} placeholder={placeholder} placeholderTextColor={color.faint} value={text} onChangeText={setText} onFocus={() => setShowsAdd(false)} multiline maxLength={2000}
          keyboardAppearance="dark" style={{ flex: 1, minWidth: 0, minHeight: 44, maxHeight: 120, borderRadius: 22, borderWidth: 1, borderColor: color.fieldLine, backgroundColor: color.panel, paddingHorizontal: 16, paddingTop: 12, paddingBottom: 10, fontSize: 16, color: color.white }} />
        <RoundButton icon="send" label="Send" finish="silver" disabled={!text.trim() || isSending} onPress={() => void go()} />
      </View>
    </View>
  );
}

const AddRow = ({ icon, label, detail, onPress, first }: { icon: 'image' | 'doc'; label: string; detail?: string; onPress: () => void; first?: boolean }) => (
  <Pressable role="button" accessibilityLabel={t(label)} onPress={onPress}
    style={({ pressed }) => [styles.row, { gap: 14, minHeight: 56, paddingHorizontal: 16, paddingVertical: 8, borderTopWidth: first ? 0 : 1, borderColor: '#FFFFFF12', backgroundColor: pressed ? '#1C1C1E' : undefined }]}>
    <View style={[styles.center, { width: 34, height: 34, borderRadius: 11, backgroundColor: '#151517', borderWidth: 1, borderColor: '#FFFFFF17' }]}><Icon name={icon} size={17} color={color.white} /></View>
    <View style={{ flex: 1 }}>
      <T bold size={16}>{t(label)}</T>
      {!!detail && <T size={12} tone={color.muted}>{t(detail)}</T>}
    </View>
  </Pressable>
);

/** About the group, its members, the invite code, mute, and leaving. Admins can edit it and manage members. */
function GroupInfo({ id, go }: { id: string; go: (page: GroupPage) => void }) {
  const [group, setGroup] = useState<Group>();
  const [members, setMembers] = useState<GroupMember[]>();
  const [picked, setPicked] = useState<GroupMember>();
  const [isEditing, setEditing] = useState(false);
  const [isLeaving, setLeaving] = useState(false);
  const [problem, setProblem] = useState<string>();
  const load = async () => {
    try {
      const [chat, list] = await Promise.all([app.aiServer!.groupMessages(id, myName()), app.aiServer!.groupMembers(id)]);
      setGroup(chat.group); setMembers(list);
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
          <Avatar name={member.name} size={40} isMe={member.isMe} />
          <T size={15} style={{ flex: 1 }} numberOfLines={1}>{member.isMe ? t('You') : member.name}{member.isBlocked ? ` · ${t('Blocked')}` : ''}</T>
          {member.role === 'admin' && <T size={12} tone={color.soft} style={{ borderWidth: 1, borderColor: color.line, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 2 }}>{t('Admin')}</T>}
        </Pressable>
      ))}
      {!!problem && <T size={13} tone={color.dangerText}>{t(problem)}</T>}
      {isLeaving ? (
        <View style={[styles.box, { padding: 14, gap: 10 }]}>
          <T bold size={15}>{t('Leave {name}?', { name: group.name })}</T>
          <T size={13} tone={color.muted}>{t(isAdmin ? 'If you’re the only admin, the member who joined first becomes admin.' : 'You can join again later if it’s public.')}</T>
          <View style={styles.row}>
            <Button small label="Leave group" onPress={() => void leave()} style={{ flex: 1 }} />
            <Button small label="Cancel" finish="graphite" onPress={() => setLeaving(false)} />
          </View>
        </View>
      ) : <Button label="Leave group" finish="graphite" onPress={() => setLeaving(true)} />}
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
