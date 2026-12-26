import { useState, type ReactNode } from 'react';
import { Pressable, ScrollView, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { app } from '../appModel.ts';
import { maxGroupName, tidyGroupName } from '../core/groupName.ts';
import { findGroups, groupKinds, inOrder, isRoute, routeCodes, sameGroup, sampleFlight, samplePosts, sampleTrips, tripTags, type Group, type GroupKind, type GroupTrip, type TripTag } from '../core/groups.ts';
import { localeOf, t } from '../core/language.ts';
import { Icon } from '../ui/icons.tsx';
import { Avatar, Button, Choice, Field, PrivateBox, RoundButton, T, Title, styles, dismissMode } from '../ui/kit.tsx';
import { color } from '../ui/theme.ts';
import { Chips } from './BusinessAccount.tsx';

type Page = { name: 'list' } | { name: 'create' } | { name: 'group'; group: Group; day?: number } | { name: 'post'; group: Group } | { name: 'person'; group: Group; trip: GroupTrip };
type Go = (view: Page, note?: string) => void;

const number = (value: number) => value.toLocaleString(localeOf(app.language));
const countText = (members: number) => (members === 1 ? t('1 member') : t('{count} members', { count: number(members) }));
export const memberText = (group: Group) => `${countText(group.members)} · ${t(group.isPublic ? 'Public' : 'Private')}`;
const dayName = (day: number) => {
  const date = new Date();
  date.setDate(date.getDate() + 7 + day);
  return date.toLocaleDateString(localeOf(app.language), { month: 'short', day: 'numeric' });
};
const days = [0, 1, 2];

export function Groups() {
  const insets = useSafeAreaInsets();
  const start = app.groupStart;
  const [view, setView] = useState<Page>(() => {
    const group = app.groups.find((item) => item.id === start?.openID);
    return group ? { name: 'group', group } : { name: start?.create === undefined ? 'list' : 'create' };
  });
  const [kind, setKind] = useState<GroupKind>('Travel routes');
  const [search, setSearch] = useState(start?.search ?? '');
  const [note, setNote] = useState('');
  const go: Go = (next, text = '') => { setNote(text); setView(next); };
  const toList = () => go({ name: 'list' });
  const said = !!note && <View style={styles.privateBox}><T aria-live="polite" size={13} tone={color.soft}>{note}</T></View>;

  return (
    <ScrollView keyboardDismissMode={dismissMode} key={view.name} keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 20, paddingTop: 8, paddingBottom: insets.bottom + 24, gap: 14 }}>
      {view.name === 'list' && <List kind={kind} setKind={setKind} search={search} setSearch={(text) => { setNote(''); setSearch(text); }} go={go} said={said} />}
      {view.name === 'create' && (
        <Create firstName={start?.create ?? ''} firstKind={kind} back={toList} open={(group) => go({ name: 'group', group })} made={(group) => {
          setKind(group.kind);
          setSearch('');
          go({ name: 'list' }, `${t('Group created. You’re its admin.')} ${group.name}`);
        }} />
      )}
      {view.name === 'group' && (view.group.kind === 'Travel routes' ? <Route group={view.group} day={view.day ?? 0} go={go} back={toList} said={said} /> : <Topic group={view.group} back={toList} />)}
      {view.name === 'post' && <PostTrip group={view.group} go={go} />}
      {view.name === 'person' && <Person group={view.group} trip={view.trip} back={() => go({ name: 'group', group: view.group, day: view.trip.day })} say={setNote} said={said} />}
    </ScrollView>
  );
}

function Header({ title, detail, back }: { title: string; detail?: string; back: () => void }) {
  return (
    <View style={[styles.row, { gap: 12 }]}>
      <RoundButton icon="back" label="Back" onPress={back} />
      <View style={{ flex: 1 }}>
        <Title size={22}>{title}</Title>
        {!!detail && <T size={13} tone={color.muted}>{detail}</T>}
      </View>
    </View>
  );
}
const Box = ({ children }: { children: ReactNode }) => <View style={[styles.box, { padding: 14, gap: 8 }]}>{children}</View>;

function GroupRow({ group, onPress }: { group: Group; onPress: () => void }) {
  return (
    <Pressable role="button" onPress={onPress} style={({ pressed }) => [styles.row, styles.divider, { paddingVertical: 12, gap: 12, opacity: pressed ? 0.7 : 1 }]}>
      <Icon name={group.kind === 'Travel routes' ? 'together' : 'chats'} size={20} />
      <View style={{ flex: 1, gap: 2 }}>
        <T bold size={15}>{group.name}</T>
        <T size={13} tone={color.muted}>{memberText(group)}</T>
      </View>
      <Icon name="next" size={16} color={color.faint} />
    </Pressable>
  );
}

function List({ kind, setKind, search, setSearch, go, said }: { kind: GroupKind; setKind: (kind: GroupKind) => void; search: string; setSearch: (text: string) => void; go: Go; said: ReactNode }) {
  // A search looks in every kind of group.
  const found = inOrder(search.trim() ? findGroups(app.groups, search, t) : app.groups.filter((group) => group.kind === kind));
  return (
    <>
      <Header title={t('Community groups')} back={() => app.set({ showsGroups: false, groupStart: undefined })} />
      <T size={14} tone={color.muted}>{t('Groups on any topic. Anyone can start one, public or private.')}</T>
      <View style={[styles.row, { height: 46, paddingHorizontal: 14, borderRadius: 14, borderWidth: 1, borderColor: color.line, backgroundColor: color.field }]}>
        <Icon name="search" size={18} color={color.muted} />
        <TextInput accessibilityLabel={t('Search groups')} placeholder={t('City, route or topic')} placeholderTextColor={color.faint} value={search} onChangeText={setSearch}
          keyboardAppearance="dark" style={{ flex: 1, minWidth: 0, height: 44, color: color.white, fontSize: 16 }} />
      </View>
      {!search.trim() && <Chips options={groupKinds} chosen={kind} onChoose={setKind} />}
      {said}
      <View style={{ gap: 8 }}>
        {found.map((group) => <GroupRow key={group.id} group={group} onPress={() => go({ name: 'group', group })} />)}
        {!found.length && <T tone={color.muted} style={{ textAlign: 'center', paddingVertical: 20 }}>{t('No groups found. Create the first one.')}</T>}
      </View>
      <T size={13} tone={color.soft}>{t('Sample groups. Only verified members can send connect requests, and a chat opens after both people accept.')}</T>
      <Button label="Create a group" icon="plus" onPress={() => { app.groupStart = { create: search.trim() }; go({ name: 'create' }); }} />
    </>
  );
}

/** AI names the group the way other groups are named, and points to one that already exists. */
function Create({ firstName, firstKind, back, open, made }: { firstName: string; firstKind: GroupKind; back: () => void; open: (group: Group) => void; made: (group: Group) => void }) {
  const [typed, setTyped] = useState(firstName);
  const [chosenKind, setChosenKind] = useState<GroupKind>();
  const [isPublic, setPublic] = useState(true);
  const [keepsSpelling, setKeepsSpelling] = useState(false);
  const suggested = tidyGroupName(typed);
  const own = tidyGroupName(typed, false);
  const name = keepsSpelling ? own : suggested;
  const kind = chosenKind ?? (isRoute(name) ? 'Travel routes' : firstKind);
  const existing = name ? sameGroup(app.groups, name) : undefined;
  return (
    <>
      <Header title={t('Create a group')} back={back} />
      <Field label="Group name" value={typed} maxLength={maxGroupName} onChangeText={(text) => { setTyped(text); setKeepsSpelling(false); }} />
      {!!name && (
        <PrivateBox label="AI group name">
          <T aria-live="polite" bold size={18}>{name}</T>
          {isRoute(name) ? <T size={13} tone={color.soft}>{t('Every trip group is named From → To, so people can find it.')}</T>
            : name !== typed.trim() && <T size={13} tone={color.soft}>{t('AI tidied the name so it matches other groups.')}</T>}
          {own !== suggested && <Button small label={keepsSpelling ? 'Use AI spelling' : 'Keep my spelling'} finish="graphite" onPress={() => setKeepsSpelling(!keepsSpelling)} />}
        </PrivateBox>
      )}
      {existing ? (
        <Box>
          <T bold size={15}>{t('This group already exists')}</T>
          <T size={13} tone={color.muted}>{existing.name} · {memberText(existing)}</T>
          <Button small label="Open the group" onPress={() => open(existing)} />
        </Box>
      ) : (
        <>
          <T bold size={13} tone={color.muted}>{t('Category')}</T>
          <Chips options={groupKinds} chosen={kind} onChoose={setChosenKind} />
          <Chips options={['Public', 'Private'] as const} chosen={isPublic ? 'Public' : 'Private'} onChoose={(option) => setPublic(option === 'Public')} />
          <T size={13} tone={color.muted}>{t(isPublic ? 'Anyone can find and join.' : 'People join by request.')}</T>
          <Box>
            <T bold size={14}>{t('Group rules')}</T>
            {['Be kind and respectful.', 'No home addresses or full trip plans in posts.', 'Report anything that feels unsafe.'].map((rule, i) => (
              <T key={rule} size={14} tone={color.soft}>{i + 1}. {t(rule)}</T>
            ))}
          </Box>
          <Button label="Create group" disabled={!name} onPress={() => made(app.createGroup({ name, kind, isPublic }))} />
        </>
      )}
    </>
  );
}

function Topic({ group, back }: { group: Group; back: () => void }) {
  const posts = group.isMine ? [] : samplePosts[group.kind];
  return (
    <>
      <Header title={group.name} detail={`${memberText(group)} · ${t(group.kind)}`} back={back} />
      {!group.isPublic && <T size={13} tone={color.muted}>{t('Private group: posts are only for members, and new members join by request.')}</T>}
      {!posts.length && <T size={14} tone={color.soft}>{t('No posts yet. Invite people to get it started.')}</T>}
      {posts.map((post) => (
        <Box key={post.name}>
          <View style={[styles.row, { gap: 10 }]}><Avatar name={post.name} size={36} /><T bold size={15}>{post.name}</T></View>
          <T size={14} tone={color.soft}>{post.text}</T>
        </Box>
      ))}
      <T size={13} tone={color.muted}>{t('Never post a home address or phone number in a group. Report anything that feels unsafe.')}</T>
    </>
  );
}

const linkLabels = { chat: 'Open chat', sent: 'Request sent', blocked: 'Blocked' };

function Route({ group, day, go, back, said }: { group: Group; day: number; go: Go; back: () => void; said: ReactNode }) {
  const all = [...(app.myTrips[group.id] ?? []), ...(group.isMine ? [] : sampleTrips)];
  const trips = all.filter((trip) => day < 0 || trip.day === day);
  const options = [...days.map(dayName), t('Any day')];
  const others = trips.filter((trip) => !trip.isMine);
  const chosen = day < 0 ? t('Any day') : dayName(day);
  return (
    <>
      <Header title={group.name} detail={memberText(group)} back={back} />
      <Chips options={options} chosen={chosen} onChoose={(option) => go({ name: 'group', group, day: options.indexOf(option) < days.length ? options.indexOf(option) : -1 })} />
      {all.some((trip) => !trip.isMine) ? (
        <PrivateBox label="Matches for you">
          <T size={14} tone={color.soft}>{day < 0 ? t('{count} travelers on this route in the next days.', { count: others.length })
            : t('Travelers on {date}: {count}. On flight {flight}: {same}.', { count: others.length, date: chosen, same: others.filter((trip) => trip.flight === sampleFlight).length, flight: sampleFlight })}</T>
        </PrivateBox>
      ) : !all.length && <T size={14} tone={color.soft}>{t('No posts yet. Invite people to get it started.')}</T>}
      {said}
      {trips.map((trip) => {
        const link = app.tripLinks[trip.id];
        return (
          <Box key={trip.id}>
            <View style={[styles.row, { gap: 10 }]}>
              <Avatar name={trip.name} size={40} isMe={trip.isMine} />
              <View style={{ flex: 1, gap: 1 }}>
                <T bold size={15}>{trip.name}{trip.isVerified && ` · ${t('Verified')}`}</T>
                <T size={13} tone={color.muted}>{dayName(trip.day)} · {trip.flight} · {routeCodes(group.name)}</T>
              </View>
            </View>
            <T size={14} tone={color.soft}>{trip.isMine ? t(trip.text) : trip.text}</T>
            <T bold size={12} tone={color.muted}>{t(trip.tag)}</T>
            {!trip.isMine && <Button small finish={link ? 'graphite' : 'silver'} label={link ? linkLabels[link] : 'Connect'} onPress={() => go({ name: 'person', group, trip })} />}
          </Box>
        );
      })}
      <Button label="Post your trip" icon="plus" onPress={() => go({ name: 'post', group })} />
    </>
  );
}

function PostTrip({ group, go }: { group: Group; go: Go }) {
  const [day, setDay] = useState(0);
  const [flight, setFlight] = useState(sampleFlight);
  const [tag, setTag] = useState<TripTag>(tripTags[0]);
  const options = days.map(dayName);
  return (
    <>
      <Header title={t('Post your trip')} detail={group.name} back={() => go({ name: 'group', group })} />
      <T bold size={13} tone={color.muted}>{t('Date')}</T>
      <Chips options={options} chosen={dayName(day)} onChoose={(option) => setDay(options.indexOf(option))} />
      <Field label="Flight number" value={flight} maxLength={10} onChangeText={setFlight} autoCapitalize="characters" autoCorrect={false} />
      <T size={13} tone={color.muted}>{routeCodes(group.name)}</T>
      <Chips options={tripTags} chosen={tag} onChoose={setTag} />
      <T size={13} tone={color.muted}>{t('Only the date, flight and airports show in the group. Never your address or full trip plan.')}</T>
      <Button label="Post to group" disabled={!flight.trim()} onPress={() => {
        app.postTrip(group.id, { day, flight: flight.trim().toUpperCase(), text: 'Others on this route can now find your trip.', tag });
        go({ name: 'group', group, day }, t('Your trip is posted.'));
      }} />
    </>
  );
}

function Person({ group, trip, back, say, said }: { group: Group; trip: GroupTrip; back: () => void; say: (note: string) => void; said: ReactNode }) {
  const [canFollow, setCanFollow] = useState(true);
  const link = app.tripLinks[trip.id];
  return (
    <>
      <Header title={trip.name} detail={`${dayName(trip.day)} · ${trip.flight} · ${routeCodes(group.name)}`} back={back} />
      <Box>
        {trip.isVerified ? (
          <>
            <T bold size={13} tone={color.muted}>{t('Verified by Huddle')}</T>
            {['Government ID checked', 'Phone number confirmed', 'Ticket for this flight confirmed'].map((check) => (
              <View key={check} style={styles.row}><Icon name="check" size={16} /><T size={14}>{t(check)}</T></View>
            ))}
          </>
        ) : <T size={14} tone={color.soft}>{t('Not verified yet. Connect requests open once their ID and phone number are checked.')}</T>}
      </Box>
      {trip.isVerified && !link && <Button label="Send connect request" onPress={() => app.linkTrip(trip.id, 'sent')} />}
      {link === 'sent' && (
        <Box>
          <T bold size={14}>{t('Request sent. The chat opens only when {name} accepts.', { name: trip.name })}</T>
          <Button small finish="graphite" label="Show them accepting (demo)" onPress={() => app.linkTrip(trip.id, 'chat')} />
        </Box>
      )}
      {link === 'chat' && (
        <Box>
          <T size={13} tone={color.muted}>{t('Private chat. You both accepted.')}</T>
          <T size={14}>{trip.name}: {t('Hi! Happy to help on the flight.')}</T>
        </Box>
      )}
      {said}
      <Choice label={t('Family can follow the trip')} value={canFollow} onChange={setCanFollow} />
      <T size={13} tone={color.muted}>{t('Never shown publicly: home address, phone number and full trip plans.')}</T>
      <View style={styles.row}>
        <Button small finish="graphite" label="Report" style={{ flex: 1 }} onPress={() => say(t('Thanks. Our safety team will review this profile.'))} />
        <Button small finish="graphite" label={link === 'blocked' ? 'Unblock' : 'Block'} style={{ flex: 1 }} onPress={() => {
          app.linkTrip(trip.id, link === 'blocked' ? undefined : 'blocked');
          say(link === 'blocked' ? '' : t('Blocked. They can’t see your posts or message you.'));
        }} />
      </View>
    </>
  );
}
