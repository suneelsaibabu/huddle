// Friends and New chat: the pencil in Chats opens New chat. Tap a friend to chat with them, or pick several for a
// private group. Add a friend opens a search by username or invite code; they get a request to Accept or Decline.
// Each page swipes right to go back one page.
import { useEffect, useRef, useState } from 'react';
import { Linking, Platform, Pressable, Share, TextInput, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import { app, useApp, type GroupPage } from '../appModel.ts';
import { findFriend, friendInvite, friendProblems, smsInvite, tidyUsername, usernameProblem, type Friend } from '../core/friends.ts';
import { readContacts, type PhoneContact } from '../contacts.ts';
import { groupProblems } from '../core/groups.ts';
import { t } from '../core/language.ts';
import { pickAdPhoto } from '../pictureFiles.ts';
import { AIWave } from '../ui/AIWave.tsx';
import { Icon } from '../ui/icons.tsx';
import { Avatar, Button, Field, T, styles } from '../ui/kit.tsx';
import { color } from '../ui/theme.ts';
import { Header } from './Groups.tsx';
import { Sheet } from './Sheet.tsx';

const problemOf = (error: unknown) => {
  const code = (error as { code?: string }).code;
  return code && (friendProblems[code] ?? groupProblems[code]) ? (friendProblems[code] ?? groupProblems[code])! : error instanceof Error ? error.message : 'Something went wrong. Try again.';
};

/** Keeps the friends list fresh while a page is open, so new requests show. */
function useFriends() {
  useApp();
  useEffect(() => {
    void app.loadFriends();
    const timer = setInterval(() => void app.loadFriends(), 10_000);
    return () => clearInterval(timer);
  }, []);
  return app.friends;
}

const search = { minHeight: 46, borderRadius: 23, borderWidth: 1, borderColor: color.fieldLine, backgroundColor: color.panel, paddingHorizontal: 16, fontSize: 16, color: color.white } as const;

/** Your username: friends find you by it. Asked once, before adding anyone. */
function PickUsername({ done }: { done?: () => void } = {}) {
  const [username, setUsername] = useState(app.friends?.username ?? '');
  const [name, setName] = useState(app.friends?.name || app.profile?.name || '');
  const [problem, setProblem] = useState<string>();
  const [isSaving, setSaving] = useState(false);
  const save = async () => {
    const wrong = usernameProblem(username);
    if (wrong) { setProblem(wrong); return; }
    setSaving(true); setProblem(undefined);
    try { app.setFriends(await app.aiServer!.setUsername(tidyUsername(username), name.trim() || app.profile?.name || '')); done?.(); } catch (error) { setProblem(problemOf(error)); } finally { setSaving(false); }
  };
  return (
    <View style={[styles.box, { gap: 10, padding: 16 }]}>
      <T bold size={17}>{t(done ? 'Change your username' : 'Pick your username')}</T>
      <T size={14} tone={color.muted}>{t(done ? 'Your friends stay your friends. Your old username is freed for others.' : 'Friends add you by it, such as @sam_k. Your phone number stays private.')}</T>
      <Field label="Username" placeholder="sam_k" value={username} onChangeText={(next) => { setUsername(next); setProblem(undefined); }} autoCapitalize="none" autoCorrect={false} maxLength={21} />
      <Field label="Your name" value={name} onChangeText={setName} maxLength={40} />
      {!!problem && <T size={13} tone={color.dangerText}>{t(problem)}</T>}
      <View style={[styles.row, { gap: 8 }]}>
        {done && <Button label="Cancel" finish="graphite" onPress={done} style={{ flex: 1 }} />}
        <Button label={isSaving ? 'Saving…' : 'Save'} disabled={isSaving || !username.trim()} onPress={() => void save()} style={{ flex: 1 }} />
      </View>
    </View>
  );
}

function PersonRow({ friend, detail, onPress, onLongPress, right }: { friend: Friend; detail?: string; onPress?: () => void; onLongPress?: () => void; right?: React.ReactNode }) {
  return (
    <Pressable role="button" accessibilityLabel={friend.name} disabled={!onPress && !onLongPress} onPress={onPress} onLongPress={onLongPress}
      style={({ pressed }) => [styles.row, { gap: 12, minHeight: 64, opacity: pressed ? 0.7 : 1, borderBottomWidth: 1, borderColor: color.line }]}>
      <Avatar name={friend.name} size={44} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <T bold size={16} numberOfLines={1}>{friend.name}</T>
        <T size={13} tone={color.muted} numberOfLines={1}>{detail ?? `@${friend.username}`}</T>
      </View>
      {right}
    </Pressable>
  );
}

const Tick = ({ on }: { on: boolean }) => (
  <View style={[styles.center, { width: 26, height: 26, borderRadius: 13, borderWidth: 1.5, borderColor: on ? color.white : color.lineStrong, backgroundColor: on ? color.white : undefined }]}>
    {on && <Icon name="check" size={15} color={color.ink} />}
  </View>
);

/** The pencil: start a chat with a friend, or a private group of several. */
export function NewChat({ go, swap }: { go: (page: GroupPage) => void; swap: (page: GroupPage) => void }) {
  const friends = useFriends();
  const [query, setQuery] = useState('');
  const [isPicking, setPicking] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);
  const [held, setHeld] = useState<Friend>();
  const [problem, setProblem] = useState<string>();
  const [busy, setBusy] = useState<string>();
  const act = async (key: string, work: () => Promise<void>) => {
    setBusy(key); setProblem(undefined);
    try { await work(); } catch (error) { setProblem(problemOf(error)); } finally { setBusy(undefined); }
  };
  const chatWith = (friend: Friend) => act(friend.username, async () => {
    const chat = await app.aiServer!.friendChat(friend.username);
    void app.loadGroups();
    swap({ name: 'chat', id: chat.group.id });
  });
  if (!friends) return <><Header title={t('New chat')} /><View style={[styles.row, { gap: 10 }]}><AIWave size={5} /><T tone={color.muted}>{t('Loading your friends…')}</T></View></>;
  if (!friends.username) return <><Header title={t('New chat')} /><PickUsername /></>;
  const shown = findFriend(friends.friends, query);
  return (
    <>
      <Header title={t(isPicking ? 'New group' : 'New chat')} detail={isPicking ? t('Pick friends to add') : `@${friends.username}`} />
      <TextInput accessibilityLabel={t('Search friends')} placeholder={t('Search friends')} placeholderTextColor={color.faint} value={query} onChangeText={setQuery}
        autoCapitalize="none" autoCorrect={false} keyboardAppearance="dark" style={search} />
      {!isPicking && (
        <View style={[styles.row, { gap: 8 }]}>
          <Button small label="Add a friend" icon="plus" onPress={() => go({ name: 'add-friend' })} style={{ flex: 1 }} />
          <Button small label="New group" icon="together" finish="graphite" disabled={!friends.friends.length} onPress={() => { setPicking(true); setPicked([]); }} style={{ flex: 1 }} />
        </View>
      )}
      {!!problem && <T size={13} tone={color.dangerText}>{t(problem)}</T>}

      {!isPicking && friends.incoming.length > 0 && (
        <>
          <T bold size={15}>{t('Friend requests')}</T>
          <View>
            {friends.incoming.map((friend) => (
              <PersonRow key={friend.username} friend={friend} right={(
                <View style={[styles.row, { gap: 6 }]}>
                  <Button small label="Accept" disabled={!!busy} onPress={() => void act(friend.username, async () => { void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success); app.setFriends(await app.aiServer!.answerFriend(friend.username, true)); })} />
                  <Button small label="Decline" finish="graphite" disabled={!!busy} onPress={() => void act(friend.username, async () => app.setFriends(await app.aiServer!.answerFriend(friend.username, false)))} />
                </View>
              )} />
            ))}
          </View>
        </>
      )}

      <T bold size={15}>{t('Friends')}</T>
      {!friends.friends.length ? (
        <View style={[styles.box, { gap: 8, padding: 16 }]}>
          <T bold size={16}>{t('No friends yet')}</T>
          <T size={14} tone={color.muted}>{t('Add a friend by their username, or share your invite so they can add you.')}</T>
        </View>
      ) : !shown.length ? <T tone={color.muted}>{t('No friends match')}</T> : (
        <View>
          {shown.map((friend) => isPicking ? (
            <PersonRow key={friend.username} friend={friend} right={<Tick on={picked.includes(friend.username)} />}
              onPress={() => { void Haptics.selectionAsync(); setPicked(picked.includes(friend.username) ? picked.filter((one) => one !== friend.username) : [...picked, friend.username]); }} />
          ) : (
            <PersonRow key={friend.username} friend={friend} onPress={() => void chatWith(friend)} onLongPress={() => { void Haptics.selectionAsync(); setHeld(friend); }}
              right={busy === friend.username ? <AIWave size={4} /> : <Icon name="chats" size={18} color={color.soft} />} />
          ))}
        </View>
      )}

      {!isPicking && friends.outgoing.length > 0 && (
        <>
          <T bold size={15}>{t('Requests you sent')}</T>
          <View>
            {friends.outgoing.map((friend) => (
              <PersonRow key={friend.username} friend={friend} detail={t('Waiting for them to accept')}
                right={<Button small label="Cancel" finish="graphite" disabled={!!busy} onPress={() => void act(friend.username, async () => app.setFriends(await app.aiServer!.removeFriend(friend.username)))} />} />
            ))}
          </View>
        </>
      )}

      {isPicking && (
        <View style={[styles.row, { gap: 8 }]}>
          <Button label="Cancel" finish="graphite" onPress={() => setPicking(false)} style={{ flex: 1 }} />
          <Button label={picked.length ? t('Next ({count})', { count: picked.length }) : 'Next'} disabled={!picked.length} onPress={() => go({ name: 'name-group', usernames: picked })} style={{ flex: 1 }} />
        </View>
      )}

      {held && (
        <Sheet title={held.name} close={() => setHeld(undefined)}>
          <T size={14} tone={color.muted}>@{held.username}</T>
          <Button label="Message" icon="chats" onPress={() => { const friend = held; setHeld(undefined); void chatWith(friend); }} />
          <Button label="Remove friend" finish="graphite" onPress={() => { const friend = held; setHeld(undefined); void act(friend.username, async () => app.setFriends(await app.aiServer!.removeFriend(friend.username))); }} />
          <Button label="Block" finish="graphite" onPress={() => { const friend = held; setHeld(undefined); void act(friend.username, async () => app.setFriends(await app.aiServer!.blockPerson(friend.username))); }} />
          <T size={12} tone={color.muted}>{t('Blocked people can’t message you, call you, find you or send you requests.')}</T>
        </Sheet>
      )}
    </>
  );
}

/** Find people by username or invite code, and share your own invite. */
export function AddFriend() {
  const friends = useFriends();
  const [query, setQuery] = useState('');
  const [found, setFound] = useState<Friend[]>();
  const [problem, setProblem] = useState<string>();
  const [busy, setBusy] = useState<string>();
  const [isChanging, setChanging] = useState(false);
  const asked = useRef(0);
  useEffect(() => {
    const words = tidyUsername(query);
    const number = ++asked.current;
    if (words.length < 2) return;
    const timer = setTimeout(() => {
      void app.aiServer?.findPeople(words).then((people) => { if (number === asked.current) setFound(people); }).catch(() => {});
    }, 350);
    return () => clearTimeout(timer);
  }, [query]);
  if (!friends) return <><Header title={t('Add a friend')} /><AIWave size={5} /></>;
  if (!friends.username) return <><Header title={t('Add a friend')} /><PickUsername /></>;
  const stateOf = (person: Friend) => friends.friends.some((one) => one.username === person.username) ? 'friend'
    : friends.outgoing.some((one) => one.username === person.username) ? 'sent'
    : friends.incoming.some((one) => one.username === person.username) ? 'asked' : 'none';
  const add = (to: { username?: string; link?: string }, key: string) => {
    setBusy(key); setProblem(undefined);
    void app.aiServer!.addFriend(to).then((next) => { void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success); app.setFriends(next); })
      .catch((error: unknown) => setProblem(problemOf(error))).finally(() => setBusy(undefined));
  };
  const words = tidyUsername(query);
  const isCode = /^[a-f0-9]{10}$/.test(words);
  const results = words.length >= 2 ? found : undefined;
  return (
    <>
      <Header title={t('Add a friend')} />
      <TextInput accessibilityLabel={t('Username or invite code')} placeholder={t('Username or invite code')} placeholderTextColor={color.faint} value={query}
        onChangeText={(next) => { setQuery(next); setProblem(undefined); if (tidyUsername(next).length < 2) setFound(undefined); }} autoFocus
        autoCapitalize="none" autoCorrect={false} keyboardAppearance="dark" style={search} />
      {!!problem && <T size={13} tone={color.dangerText}>{t(problem)}</T>}
      {isCode && <Button label="Add with this invite code" disabled={!!busy} onPress={() => add({ link: words }, words)} />}
      {results && (results.length ? (
        <View>
          {results.map((person) => {
            const state = stateOf(person);
            return (
              <PersonRow key={person.username} friend={person} right={
                state === 'friend' ? <T size={13} tone={color.muted}>{t('Friends')}</T>
                  : state === 'sent' ? <T size={13} tone={color.muted}>{t('Requested')}</T>
                  : <Button small label={state === 'asked' ? 'Accept' : 'Add'} disabled={!!busy} onPress={() => add({ username: person.username }, person.username)} />
              } />
            );
          })}
        </View>
      ) : !isCode && <T tone={color.muted}>{t('No one on Huddle has that username.')}</T>)}

      {/* Friends from your contacts: once your number is checked by a texted code. */}
      {friends.hasPhone ? <FromContacts query={isCode ? '' : query} stateOf={stateOf} add={add} busy={busy} /> : <ConfirmPhone />}

      {isChanging ? <PickUsername done={() => setChanging(false)} /> : (
      <View style={[styles.box, { gap: 10, padding: 16, marginTop: 8 }]}>
        <View style={[styles.row, { justifyContent: 'space-between' }]}>
          <T bold size={15}>{t('Your username')}</T>
          <Button small label="Change" finish="graphite" onPress={() => setChanging(true)} />
        </View>
        <T bold size={22}>@{friends.username}</T>
        <T size={13} tone={color.muted}>{t('Friends find and add you by it.')}</T>
        <T size={14} tone={color.muted}>{t('Your invite code: {code}', { code: friends.link })}</T>
        <Button label="Share my invite" icon="share" finish="graphite" onPress={() => void Share.share({ message: t(friendInvite(friends)) })} />
      </View>
      )}
    </>
  );
}

/** Names a private group of the friends picked. They're in it at once; it never shows in search. */
export function NameGroup({ usernames, swap }: { usernames: string[]; swap: (page: GroupPage) => void }) {
  useApp();
  const [name, setName] = useState('');
  const [picture, setPicture] = useState<string>();
  const [problem, setProblem] = useState<string>();
  const [isMaking, setMaking] = useState(false);
  const people = (app.friends?.friends ?? []).filter((one) => usernames.includes(one.username));
  const make = async () => {
    setMaking(true); setProblem(undefined);
    try { const group = await app.aiServer!.friendGroup(name.trim(), usernames, picture); void app.loadGroups(); swap({ name: 'chat', id: group.id }); }
    catch (error) { setProblem(problemOf(error)); } finally { setMaking(false); }
  };
  return (
    <>
      <Header title={t('New group')} detail={people.length === 1 ? t('With 1 friend') : t('With {count} friends', { count: people.length })} />
      <Field label="Group name" placeholder={t('Such as Beach trip')} value={name} onChangeText={setName} maxLength={60} autoFocus />
      <Button small label={picture ? 'Change picture' : 'Add a picture'} icon="image" finish="graphite"
        onPress={() => void pickAdPhoto().then((one) => { if (one && 'problem' in one) setProblem(one.problem); else if (one) setPicture(one.image); })} />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {people.map((one) => <View key={one.username} style={[styles.chip, { gap: 6 }]}><Avatar name={one.name} size={22} /><T size={13}>{one.name}</T></View>)}
      </View>
      {!!problem && <T size={13} tone={color.dangerText}>{t(problem)}</T>}
      <Button label={isMaking ? 'Making the group…' : 'Create group'} disabled={!name.trim() || isMaking} onPress={() => void make()} />
      <T size={12} tone={color.muted}>{t('Only the friends you picked are in it. It never shows in search, and you can share its code later.')}</T>
    </>
  );
}

/** Checks your number with a texted code, once, so contacts who have it can find you and you can find them. */
function ConfirmPhone() {
  const saved = app.profile?.phone ?? '';
  const [phone, setPhone] = useState(saved.replace(/\s+/g, ''));
  const [code, setCode] = useState('');
  const [testCode, setTestCode] = useState<string>();
  const [isSent, setSent] = useState(false);
  const [problem, setProblem] = useState<string>();
  const [isBusy, setBusy] = useState(false);
  const full = phone.trim().startsWith('+') ? `+${phone.replace(/\D/g, '')}` : '';
  const send = async () => {
    setBusy(true); setProblem(undefined);
    try { const sent = await app.aiServer!.sendPhoneCode(full); setTestCode(sent.testCode); setSent(true); }
    catch (error) { setProblem((error as { code?: string }).code === 'too-many' ? 'Too many codes for now. Try again in an hour.' : 'Couldn’t send the code. Check the number and try again.'); }
    finally { setBusy(false); }
  };
  const check = async () => {
    setBusy(true); setProblem(undefined);
    try { app.setFriends((await app.aiServer!.checkPhoneCode(full, code)).friends); }
    catch { setProblem('That code doesn’t match. Check it and try again.'); } finally { setBusy(false); }
  };
  return (
    <View style={[styles.box, { gap: 10, padding: 16 }]}>
      <T bold size={16}>{t('Confirm your number')}</T>
      <T size={14} tone={color.muted}>{t('We text you a code once. Then friends who have your number can find you, and you can find them.')}</T>
      {!isSent ? (
        <>
          <Field label="Phone number with country code" placeholder="+1 512 555 0147" value={phone} onChangeText={setPhone} keyboardType="phone-pad" autoComplete="tel" />
          <Button label={isBusy ? 'Sending…' : 'Send code'} disabled={isBusy || full.length < 9} onPress={() => void send()} />
        </>
      ) : (
        <>
          <Field label="6-digit code" value={code} onChangeText={(text) => setCode(text.replace(/\D/g, ''))} keyboardType="number-pad" autoComplete="one-time-code" maxLength={6} autoFocus />
          {!!testCode && <T size={13} tone={color.soft}>{t('Test version: no text was sent. Your code is {code}.', { code: testCode })}</T>}
          <Button label={isBusy ? 'Checking…' : 'Confirm'} disabled={isBusy || code.length !== 6} onPress={() => void check()} />
        </>
      )}
      {!!problem && <T size={13} tone={color.dangerText}>{t(problem)}</T>}
    </View>
  );
}

/** Your contacts on Huddle, to add, and the rest, to invite by text. */
function FromContacts({ query, stateOf, add, busy }: { query: string; stateOf: (person: Friend) => string; add: (to: { username: string }, key: string) => void; busy?: string }) {
  const [contacts, setContacts] = useState<PhoneContact[]>();
  const [onHuddle, setOnHuddle] = useState<Map<string, Friend>>(new Map());
  const [problem, setProblem] = useState<string>();
  const [isLoading, setLoading] = useState(false);
  const [shows, setShows] = useState(30);
  const myCode = /^\+\d+/.exec(app.profile?.phone ?? '')?.[0] ?? '+1';
  const look = async () => {
    setLoading(true); setProblem(undefined);
    try {
      const read = await readContacts(myCode);
      if (read === 'denied') { setProblem('Huddle can’t see your contacts. Turn on Contacts for Huddle in the iPhone’s Settings, then try again.'); return; }
      const found = await app.aiServer!.contactsOnHuddle(read.map((one) => one.hash));
      setOnHuddle(new Map(found.map((one) => [one.hash, { username: one.username, name: one.name }])));
      setContacts(read);
    } catch { setProblem('Couldn’t check your contacts. Try again.'); } finally { setLoading(false); }
  };
  if (!contacts) {
    return (
      <View style={[styles.box, { gap: 10, padding: 16 }]}>
        <T bold size={16}>{t('From your contacts')}</T>
        <T size={14} tone={color.muted}>{t('See which of your contacts are on Huddle. Numbers are scrambled on your phone first, and your contacts are never saved.')}</T>
        {!!problem && <T size={13} tone={color.dangerText}>{t(problem)}</T>}
        <Button label={isLoading ? 'Checking your contacts…' : 'Find friends in my contacts'} icon="person" disabled={isLoading} onPress={() => void look()} />
      </View>
    );
  }
  const words = query.trim().toLowerCase();
  const matches = (one: PhoneContact) => !words || one.name.toLowerCase().includes(words) || one.phone.includes(words);
  const on = contacts.filter((one) => onHuddle.has(one.hash) && matches(one));
  const off = contacts.filter((one) => !onHuddle.has(one.hash) && matches(one));
  const invite = (one: PhoneContact) => {
    const body = encodeURIComponent(t(smsInvite(app.friends ?? { link: '' })));
    void Linking.openURL(`sms:${one.phone}${Platform.OS === 'ios' ? '&' : '?'}body=${body}`).catch(() => void Share.share({ message: t(smsInvite(app.friends ?? { link: '' })) }));
  };
  return (
    <>
      <T bold size={15}>{t('On Huddle')}</T>
      {!on.length ? <T tone={color.muted}>{t('None of your contacts are on Huddle yet. Invite them below.')}</T> : (
        <View>
          {on.map((one) => {
            const person = onHuddle.get(one.hash)!;
            const state = stateOf(person);
            return (
              <PersonRow key={one.hash} friend={{ ...person, name: one.name }} detail={`${person.name} · @${person.username}`} right={
                state === 'friend' ? <T size={13} tone={color.muted}>{t('Friends')}</T>
                  : state === 'sent' ? <T size={13} tone={color.muted}>{t('Requested')}</T>
                  : <Button small label={state === 'asked' ? 'Accept' : 'Add'} disabled={!!busy} onPress={() => add({ username: person.username }, person.username)} />
              } />
            );
          })}
        </View>
      )}
      <T bold size={15}>{t('Invite to Huddle')}</T>
      <View>
        {off.slice(0, shows).map((one) => (
          <PersonRow key={one.hash} friend={{ username: '', name: one.name }} detail={one.phone} right={<Button small label="Invite" finish="graphite" onPress={() => invite(one)} />} />
        ))}
      </View>
      {off.length > shows && <Button small label="Show more" finish="graphite" onPress={() => setShows(shows + 50)} />}
    </>
  );
}
