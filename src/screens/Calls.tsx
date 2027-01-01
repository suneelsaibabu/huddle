import { useScreenSize } from '../ui/screenSize.ts';
import { androidCalls, phoneCalls } from '../../modules/huddle-calls/index.ts';
import { useEffect, useRef, useState } from 'react';
import { Animated, AppState, Linking, PanResponder, Pressable, ScrollView, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { app, useApp } from '../appModel.ts';
import { byDay, callFilters, callWords, favoritesOf, filterCalls, isMissed, lengthText, type CallFilter, type CallRecord } from '../core/calls.ts';
import { localeOf, t } from '../core/language.ts';
import { Sheet } from './Sheet.tsx';
import type { ChatSession } from '../core/session.ts';
import { Icon } from '../ui/icons.tsx';
import { Avatar, Button, Metal, NeonFrame, Page, RoundButton, T, Title, styles } from '../ui/kit.tsx';
import { color } from '../ui/theme.ts';
import { useRingback, useRingtone } from '../ui/ringtone.ts';
import { CallRoom, canPlayVideo } from '../ui/LiveVideo.tsx';
import { setOnCall } from '../voice';

/** Real calls with friends: favorites, recent calls by day, missed calls, and a call back on each row. */
/** A picture sent with a call, ready for an Avatar. */
const photoIn = (person: { photo?: string }) => (person.photo ? `data:image/jpeg;base64,${person.photo}` : undefined);

/** Notifications are off for Huddle: friends' calls can't ring while it's closed. One tap opens Huddle's settings. */
export function NotificationsOffNote() {
  useApp();
  const isOff = app.notificationsOff;
  // Back from Settings with notifications on: Huddle sends this phone's address at once, and the note goes.
  useEffect(() => {
    if (!isOff) return;
    const subscription = AppState.addEventListener('change', (now) => { if (now === 'active') void app.startPush(); });
    return () => subscription.remove();
  }, [isOff]);
  if (!isOff) return null;
  return (
    <View style={[styles.box, { gap: 8, padding: 14 }]}>
      <T bold size={15}>{t('Turn on notifications')}</T>
      <T size={13} tone={color.muted}>{t('Notifications are off for Huddle, so friends’ calls can’t ring when Huddle is closed.')}</T>
      <Button small label="Open Settings" icon="bell" onPress={() => void Linking.openSettings().catch(() => {})} />
    </View>
  );
}

export function Calls() {
  const [canFillScreen, setCanFillScreen] = useState(() => { try { return androidCalls?.canFillScreen() ?? true; } catch { return true; } });
  useEffect(() => {
    if (canFillScreen || !androidCalls) return;
    const subscription = AppState.addEventListener('change', (now) => { if (now === 'active') { try { setCanFillScreen(androidCalls?.canFillScreen() ?? true); } catch { /* an older build */ } } });
    return () => subscription.remove();
  }, [canFillScreen]);
  useApp();
  const [filter, setFilter] = useState<CallFilter>(() => (app.missedOpenedAt && Date.now() - app.missedOpenedAt < 10_000 ? 'Missed' : 'All'));
  // A tapped missed-call alert opens the Missed list (each tap once, even if Calls was already open).
  const [missedSeenAt, setMissedSeenAt] = useState(app.missedOpenedAt);
  if (app.missedOpenedAt !== missedSeenAt) { setMissedSeenAt(app.missedOpenedAt); setFilter('Missed'); }
  const [query, setQuery] = useState('');
  const [picksFriend, setPicksFriend] = useState(false);
  const [person, setPerson] = useState<{ username: string; name: string }>();
  const [isClearing, setClearing] = useState(false);
  const [problem, setProblem] = useState<string>();
  const [openedAt] = useState(Date.now);
  // Opening Calls marks missed calls as seen, and gets the newest list.
  useEffect(() => {
    void app.loadCalls(); void app.loadFriends();
    return () => app.setCallChoices({ seenAt: Date.now() });
  }, []);
  const friends = app.friends?.friends ?? [];
  const calls = app.shownCalls;
  const shown = filterCalls(calls, filter, query);
  const favorites = favoritesOf(calls, app.callChoices.starred, friends);
  const ring = (to: { username: string; name: string }, isVideo: boolean) => {
    setProblem(undefined);
    void app.callFriend({ username: to.username }, to.name, isVideo).then((wrong) => wrong && setProblem(wrong));
  };
  const isStarred = (username: string) => app.callChoices.starred.includes(username);
  const dayName = (at: number) => new Date(at).toLocaleDateString(localeOf(app.language), { weekday: 'long', month: 'short', day: 'numeric' });

  return (
    <Page title="Calls">
      <View style={[styles.row, { gap: 8 }]}>
        <TextInput accessibilityLabel={t('Search calls')} placeholder={t('Search calls')} placeholderTextColor={color.faint} value={query} onChangeText={setQuery}
          autoCapitalize="none" autoCorrect={false} keyboardAppearance="dark"
          style={{ flex: 1, minHeight: 44, borderRadius: 22, borderWidth: 1, borderColor: color.fieldLine, backgroundColor: color.panel, paddingHorizontal: 16, fontSize: 16, color: color.white }} />
        <RoundButton icon="plus" label="New call" finish="silver" onPress={() => setPicksFriend(true)} />
      </View>
      {!!problem && <T size={13} tone={color.dangerText}>{t(problem)}</T>}

      {favorites.length > 0 && !query && (
        <>
          <T bold size={15}>{t('Favorites')}</T>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 16, paddingRight: 8 }}>
            {favorites.map((one) => (
              <Pressable key={one.username} role="button" accessibilityLabel={t('Call {name}', { name: one.name })} onPress={() => ring(one, false)} onLongPress={() => setPerson(one)}
                style={({ pressed }) => [{ alignItems: 'center', gap: 6, width: 64, opacity: pressed ? 0.7 : 1 }]}>
                <Avatar name={one.name} size={56} photo={app.photoOf(one.username)} />
                <T size={12} numberOfLines={1}>{one.name.split(' ')[0]}</T>
              </Pressable>
            ))}
          </ScrollView>
        </>
      )}

      <View style={[styles.row, { gap: 8 }]}>
        {callFilters.map((name) => (
          <Pressable key={name} role="button" aria-selected={filter === name} onPress={() => setFilter(name)} style={[styles.chip, filter === name && { borderColor: color.silverLine }]}>
            {filter === name && <Metal finish="silver" />}
            <T bold size={13} tone={filter === name ? color.ink : color.soft}>{t(name)}{name === 'Missed' && app.missedCalls ? ` · ${app.missedCalls}` : ''}</T>
          </Pressable>
        ))}
      </View>

      <NotificationsOffNote />
      {!canFillScreen && (
        // Android 14 and newer can stop calls filling the screen: then a call only shows as a notification.
        <View style={[styles.box, { gap: 8, padding: 14 }]}>
          <T bold size={15}>{t('Let calls fill the screen')}</T>
          <T size={13} tone={color.muted}>{t('So a friend’s call shows full screen, even when your phone is locked.')}</T>
          <Button small label="Turn on" icon="phone" onPress={() => { try { androidCalls?.openFillScreenSettings(); } catch { /* an older build */ } }} />
        </View>
      )}
      {!calls.length ? (
        <View style={[styles.box, { gap: 8, padding: 16 }]}>
          <T bold size={16}>{t('No calls yet')}</T>
          <T size={14} tone={color.muted}>{t(friends.length ? 'Tap + to call a friend, or call from your chat with them.' : 'Add friends first, then call them from here or from your chat.')}</T>
          {!friends.length && <Button small label="Add a friend" icon="plus" onPress={() => app.openGroupPage({ name: 'add-friend' })} />}
        </View>
      ) : !shown.length ? <T tone={color.muted}>{t(filter === 'Missed' ? 'No missed calls' : 'No calls here')}</T> : (
        byDay(shown, openedAt, dayName).map((day) => (
          <View key={day.title} style={{ gap: 2 }}>
            <T bold size={15} style={{ marginTop: 6 }}>{t(day.title)}</T>
            {day.calls.map((call) => (
              <CallRow key={call.id} call={call}
                open={() => (call.isGroup && call.group ? app.openGroupPage({ name: 'chat', id: call.group }) : call.with.username && setPerson({ username: call.with.username, name: call.with.name }))}
                callBack={() => (call.isGroup && call.group ? void app.callGroup(call.group, call.with.name, call.isVideo) : call.with.username && ring({ username: call.with.username, name: call.with.name }, call.isVideo))}
                remove={() => app.setCallChoices({ hidden: [...app.callChoices.hidden, call.id] })} />
            ))}
          </View>
        ))
      )}
      {calls.length > 0 && (isClearing ? (
        <View style={[styles.box, { gap: 10, padding: 14 }]}>
          <T size={14}>{t('Clear your call history on this phone?')}</T>
          <View style={[styles.row, { gap: 8 }]}>
            <Button small label="Cancel" finish="graphite" onPress={() => setClearing(false)} style={{ flex: 1 }} />
            <Button small label="Clear all" onPress={() => { app.setCallChoices({ hidden: [...app.callChoices.hidden, ...calls.map((call) => call.id)] }); setClearing(false); }} style={{ flex: 1 }} />
          </View>
        </View>
      ) : <Pressable role="button" onPress={() => setClearing(true)} style={{ alignSelf: 'center', padding: 12 }}><T size={14} tone={color.muted}>{t('Clear call history')}</T></Pressable>)}

      {picksFriend && (
        <Sheet title="New call" close={() => setPicksFriend(false)}>
          {!friends.length ? (
            <>
              <T size={14} tone={color.muted}>{t('Add friends first, then call them from here or from your chat.')}</T>
              <Button label="Add a friend" icon="plus" onPress={() => { setPicksFriend(false); app.openGroupPage({ name: 'add-friend' }); }} />
            </>
          ) : friends.map((one) => (
            <View key={one.username} style={[styles.row, { gap: 12, minHeight: 60, borderBottomWidth: 1, borderColor: color.line }]}>
              <Avatar name={one.name} size={42} photo={app.photoOf(one.username)} />
              <View style={{ flex: 1, minWidth: 0 }}><T bold size={16} numberOfLines={1}>{app.nameFor(one.username, one.name)}</T></View>
              <RoundButton icon="phone" label={t('Voice call {name}', { name: one.name })} onPress={() => { setPicksFriend(false); ring(one, false); }} />
              <RoundButton icon="video" label={t('Video call {name}', { name: one.name })} onPress={() => { setPicksFriend(false); ring(one, true); }} />
            </View>
          ))}
        </Sheet>
      )}
      {person && (
        <Sheet title={person.name} close={() => setPerson(undefined)}>
          <View style={[styles.row, { gap: 8 }]}>
            <Button small label="Voice" icon="phone" onPress={() => { const one = person; setPerson(undefined); ring(one, false); }} style={{ flex: 1 }} />
            <Button small label="Video" icon="video" onPress={() => { const one = person; setPerson(undefined); ring(one, true); }} style={{ flex: 1 }} />
            <Button small label="Message" icon="chats" finish="graphite" style={{ flex: 1 }} onPress={() => {
              const one = person; setPerson(undefined);
              void app.aiServer?.friendChat(one.username).then((chat) => { void app.loadGroups(); app.openGroupPage({ name: 'chat', id: chat.group.id }); }).catch(() => setProblem('You can message only your friends.'));
            }} />
          </View>
          <Button small label={isStarred(person.username) ? 'Remove from favorites' : 'Add to favorites'} icon="star" finish="graphite"
            onPress={() => app.setCallChoices({ starred: isStarred(person.username) ? app.callChoices.starred.filter((one) => one !== person.username) : [...app.callChoices.starred, person.username] })} />
          <T bold size={15}>{t('Calls with {name}', { name: person.name })}</T>
          {calls.filter((call) => call.with.username === person.username).slice(0, 30).map((call) => (
            <View key={call.id} style={[styles.row, { gap: 10, minHeight: 40 }]}>
              <Icon name={call.isVideo ? 'video' : 'phone'} size={15} color={isMissed(call) ? color.dangerText : color.soft} />
              <T size={14} tone={isMissed(call) ? color.dangerText : color.white} style={{ flex: 1 }}>{t(callWords(call))}{call.seconds ? ` · ${lengthText(call.seconds)}` : ''}</T>
              <T size={13} tone={color.muted}>{dayName(call.at)}, {timeOfCall(call.at)}</T>
            </View>
          ))}
        </Sheet>
      )}
    </Page>
  );
}

const timeOfCall = (at: number) => new Date(at).toLocaleTimeString(localeOf(app.language), { hour: 'numeric', minute: '2-digit' });

/** One call: swipe it left to delete it from the list, tap it for that person, or call back. */
function CallRow({ call, open, callBack, remove }: { call: CallRecord; open: () => void; callBack: () => void; remove: () => void }) {
  const [shift] = useState(() => new Animated.Value(0));
  const [pan] = useState(() => PanResponder.create({
    onMoveShouldSetPanResponder: (_, gesture) => gesture.dx < -12 && Math.abs(gesture.dx) > Math.abs(gesture.dy) * 2,
    onPanResponderMove: (_, gesture) => shift.setValue(Math.max(-96, Math.min(0, gesture.dx))),
    onPanResponderRelease: (_, gesture) => Animated.spring(shift, { toValue: gesture.dx < -48 ? -88 : 0, useNativeDriver: true }).start(),
    onPanResponderTerminate: () => Animated.spring(shift, { toValue: 0, useNativeDriver: true }).start(),
  }));
  const missed = isMissed(call);
  return (
    <View style={{ overflow: 'hidden', borderBottomWidth: 1, borderColor: color.line }}>
      <Pressable role="button" accessibilityLabel={t('Delete from history')} onPress={remove} style={[styles.center, { position: 'absolute', right: 0, top: 0, bottom: 0, width: 88, backgroundColor: color.danger }]}>
        <Icon name="trash" size={18} color={color.white} />
      </Pressable>
      <Animated.View {...pan.panHandlers} style={{ transform: [{ translateX: shift }], backgroundColor: color.black }}>
        <Pressable role="button" accessibilityLabel={`${call.with.name}, ${t(callWords(call))}`} onPress={open} style={({ pressed }) => [styles.row, { gap: 12, minHeight: 66, opacity: pressed ? 0.7 : 1 }]}>
          <Avatar name={call.with.name} size={44} photo={photoIn(call.with) ?? app.photoOf(call.with.username)} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <T bold size={16} tone={missed ? color.dangerText : color.white} numberOfLines={1}>{call.with.name}</T>
            <View style={[styles.row, { gap: 5 }]}>
              <Icon name={call.isVideo ? 'video' : 'phone'} size={13} color={missed ? color.dangerText : color.muted} />
              <T size={13} tone={missed ? color.dangerText : color.muted} numberOfLines={1}>{t(callWords(call))}{call.seconds ? ` · ${lengthText(call.seconds)}` : ''}</T>
            </View>
          </View>
          <T size={13} tone={color.muted}>{timeOfCall(call.at)}</T>
          <RoundButton icon={call.isVideo ? 'video' : 'phone'} label={t('Call {name}', { name: call.with.name })} onPress={callBack} />
        </Pressable>
      </Animated.View>
    </View>
  );
}

/** A friend calling: Accept or Decline, over everything. */
export function IncomingCall({ call }: { call: CallRecord }) {
  const insets = useSafeAreaInsets();
  useEffect(() => { void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning); }, [call.id]);
  // Android: the call's notification stops ringing once this screen has it (answered, declined or gone).
  useEffect(() => () => { try { androidCalls?.stop(call.id); } catch { /* an older build */ } }, [call.id]);
  // Android rings with the phone's own ringtone, from the call's notification; Huddle's ring is only for a phone it can't reach.
  useRingtone(!(androidCalls && app.pushToken));
  return (
    <View style={{ flex: 1, backgroundColor: color.black, paddingTop: insets.top + 60, paddingBottom: insets.bottom + 40, paddingHorizontal: 32, justifyContent: 'space-between' }}>
      <View style={{ alignItems: 'center', gap: 14 }}>
        <Avatar name={call.with.name} size={120} photo={call.isGroup ? undefined : photoIn(call.with) ?? app.photoOf(call.with.username)} />
        <Title>{call.with.name}</Title>
        <T tone={color.muted}>{call.isGroup ? `${call.from?.name ?? ''} · ${t(call.isVideo ? 'Group video call' : 'Group voice call')}` : t(call.isVideo ? 'Huddle video call' : 'Huddle voice call')}</T>
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-around' }}>
        <View style={{ alignItems: 'center', gap: 8 }}>
          <RoundButton size={72} icon="hangUp" label="Decline" danger onPress={() => void app.declineIncoming()} />
          <T size={13}>{t('Decline')}</T>
        </View>
        <View style={{ alignItems: 'center', gap: 8 }}>
          <RoundButton size={72} icon={call.isVideo ? 'video' : 'phone'} label="Accept" finish="silver" onPress={() => void app.answerIncoming()} />
          <T size={13}>{t('Accept')}</T>
        </View>
      </View>
    </View>
  );
}


/** A call screen. With a friend it is a real call through Huddle's server: it rings (the caller hears ringback), then
 *  sound and video go through LiveKit once they answer. Mute, camera and the loudspeaker work on the real call. */
export function Call({ session, name, isVideo, friend }: { session?: ChatSession; name: string; isVideo: boolean; friend?: { callID: string; isOutgoing: boolean; username?: string; isGroup?: boolean } }) {
  const insets = useSafeAreaInsets();
  const [startedAt] = useState(Date.now);
  const [now, setNow] = useState(startedAt);
  const isGroup = !!friend?.isGroup;
  const [state, setState] = useState<CallRecord['state']>(friend && friend.isOutgoing && !isGroup ? 'ringing' : 'live');
  const [answeredAt, setAnsweredAt] = useState<number | undefined>(friend?.isOutgoing && !isGroup ? undefined : startedAt);
  const [media, setMedia] = useState<CallRecord['media']>();
  const [isConnected, setConnected] = useState(false);
  // A group call: who else is on it now. Until someone joins, the one who started it hears it ringing.
  const [people, setPeople] = useState<NonNullable<CallRecord['people']>>([]);
  const [hadOthers, setHadOthers] = useState(false);
  const isWaiting = isGroup && !hadOthers && state === 'live';
  useEffect(() => {
    if (!friend) return;
    let isDone = false;
    const check = () => void app.aiServer?.callState(friend.callID).then((call) => {
      if (isDone) return;
      setState(call.state);
      if (call.state === 'live') setAnsweredAt((at) => at ?? Date.now());
      if (call.media) setMedia((was) => was ?? call.media);
      if (call.isGroup) { setPeople(call.people ?? []); if (call.people?.length) setHadOthers(true); }
      // Declined, missed or hung up by the other person: show it a moment, then close.
      if (['answered', 'missed', 'declined'].includes(call.state)) { isDone = true; if (friend) phoneCalls?.end(friend.callID); setTimeout(() => { app.set({ call: undefined }); void app.loadCalls(); }, 1600); }
    }).catch(() => {});
    const timer = setInterval(check, 1500);
    return () => { isDone = true; clearInterval(timer); };
  }, [friend]);
  const hangUp = () => {
    if (friend) phoneCalls?.end(friend.callID);
    if (friend) void app.aiServer?.endCall(friend.callID).catch(() => {}).finally(() => void app.loadCalls());
    app.set({ call: undefined });
  };
  // A group call ends for you when everyone else has left, or when no one joined while it rang.
  const hangUpRef = useRef(hangUp);
  useEffect(() => { hangUpRef.current = hangUp; });
  useEffect(() => {
    if (!isGroup || state !== 'live') return;
    if (hadOthers && !people.length) { const timer = setTimeout(() => hangUpRef.current(), 4000); return () => clearTimeout(timer); }
    if (!hadOthers) {
      const timer = setTimeout(() => { setState('missed'); setTimeout(() => hangUpRef.current(), 1600); }, Math.max(0, startedAt + 47_000 - Date.now()));
      return () => clearTimeout(timer);
    }
  }, [isGroup, state, hadOthers, people.length, startedAt]);
  const [isMuted, setMuted] = useState(false);
  // Voice calls start on the earpiece, video calls on the loudspeaker.
  const [isSpeakerOn, setSpeaker] = useState(isVideo);
  useRingback((!!friend?.isOutgoing && state === 'ringing') || (isWaiting && !!friend?.isOutgoing), isSpeakerOn);
  const [isCameraOff, setCameraOff] = useState(false);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const seconds = Math.max(0, Math.floor((now - (answeredAt ?? startedAt)) / 1000));
  const clock = `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
  const { width, height } = useScreenSize();
  const isShort = height < 720;
  const face = height < 620 ? 72 : isShort ? 96 : 140;

  // Made small, the call is a tile over the app that can be dragged anywhere; let go, it moves to the nearest side.
  const [isSmall, setSmall] = useState(false);
  const isVideoShown = isVideo && !!friend && state === 'live' && !!media && isConnected && canPlayVideo();
  const tile = isVideoShown ? { width: 112, height: 168 } : { width: 176, height: 60 };
  const edges = { left: 12, right: width - tile.width - 12, top: insets.top + 8, bottom: height - tile.height - insets.bottom - 96 };
  const [spot] = useState(() => new Animated.ValueXY({ x: width - tile.width - 12, y: insets.top + 60 }));
  const edgesRef = useRef(edges);
  useEffect(() => { edgesRef.current = edges; });
  // eslint-disable-next-line react-hooks/refs -- read when the finger lifts, not while drawing
  const [drag] = useState(() => {
    let from = { x: 0, y: 0 };
    return PanResponder.create({
      onMoveShouldSetPanResponderCapture: (_, move) => Math.abs(move.dx) > 5 || Math.abs(move.dy) > 5,
      onPanResponderGrant: () => { spot.stopAnimation((value) => { from = value; }); },
      onPanResponderMove: (_, move) => spot.setValue({ x: from.x + move.dx, y: from.y + move.dy }),
      onPanResponderRelease: (_, move) => {
        const box = edgesRef.current;
        const x = from.x + move.dx + move.vx * 120 < (box.left + box.right) / 2 ? box.left : box.right;
        const y = Math.min(box.bottom, Math.max(box.top, from.y + move.dy + move.vy * 120));
        Animated.spring(spot, { toValue: { x, y }, useNativeDriver: false, friction: 7 }).start();
      },
    });
  });
  // While a call is on, the microphone is the call's: voice typing says so instead of failing.
  useEffect(() => { setOnCall(true); return () => setOnCall(false); }, []);
  // Keeps the tile on the screen when it changes size, such as when their video starts.
  useEffect(() => {
    if (!isSmall) return;
    spot.stopAnimation(({ x, y }) => Animated.spring(spot, { toValue: { x: x < width / 2 ? edges.left : edges.right, y: Math.min(edges.bottom, Math.max(edges.top, y)) }, useNativeDriver: false }).start());
  }, [isSmall, tile.width, tile.height]); // eslint-disable-line react-hooks/exhaustive-deps
  // On the big call screen, swiping down makes it small.
  const [shrink] = useState(() => PanResponder.create({
    onMoveShouldSetPanResponder: (_, move) => move.dy > 14 && Math.abs(move.dy) > Math.abs(move.dx) * 2,
    onPanResponderRelease: (_, move) => { if (move.dy > 90 || move.vy > 0.9) setSmall(true); },
  }));

  return (
    <Animated.View {...(isSmall ? drag.panHandlers : shrink.panHandlers)}
      style={isSmall
        ? { position: 'absolute', left: 0, top: 0, width: tile.width, height: tile.height, transform: spot.getTranslateTransform(), borderRadius: 18, overflow: 'hidden', backgroundColor: '#1C1D22', borderWidth: 1, borderColor: '#FFFFFF33', shadowColor: '#000000', shadowOpacity: 0.6, shadowRadius: 12, shadowOffset: { width: 0, height: 6 }, elevation: 12 }
        : { position: 'absolute', left: 0, top: 0, right: 0, bottom: 0, backgroundColor: isVideo ? '#0B0D14' : color.black }}>
      {/* The real call: sound, and on a video call their camera across the screen, under the buttons. It stays connected when made small. */}
      {!!friend && state === 'live' && !!media && (
        <View pointerEvents={isSmall ? 'none' : 'auto'} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}>
          <CallRoom pass={media} isGroup={isGroup} isVideo={isVideo} isMuted={isMuted} isCameraOff={isCameraOff} isSpeakerOn={isSpeakerOn} headsetIn={() => setSpeaker(false)} fallback={null} connected={setConnected} isSmall={isSmall} />
        </View>
      )}
      {isSmall ? (
        <Pressable role="button" accessibilityLabel={t('Back to the call with {name}', { name })} onPress={() => setSmall(false)}
          style={isVideoShown ? { flex: 1, justifyContent: 'flex-end', padding: 6 } : [styles.row, { flex: 1, gap: 10, paddingHorizontal: 10 }]}>
          {isVideoShown ? (
            <View style={{ alignSelf: 'center', paddingHorizontal: 8, paddingVertical: 2, borderRadius: 10, backgroundColor: '#000000AA' }}><T bold size={11} style={{ fontVariant: ['tabular-nums'] }}>{clock}</T></View>
          ) : (
            <>
              <Avatar name={name} size={40} photo={app.photoOf(friend?.username)} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <T bold size={13} numberOfLines={1}>{name}</T>
                <T size={12} tone="#30D158" style={{ fontVariant: ['tabular-nums'] }}>{state === 'ringing' ? t('Ringing…') : clock}</T>
              </View>
            </>
          )}
        </Pressable>
      ) : (
    <View style={{ flex: 1, paddingHorizontal: 20, paddingTop: insets.top + 20, paddingBottom: insets.bottom + 24, gap: isShort ? 12 : 20 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', minHeight: isVideo && !isShort ? face : 0, zIndex: 1 }}>
        <View style={[styles.row, { gap: 10 }]}>
        <RoundButton icon="down" label="Make the call small" hint="Swipe down to do it too" onPress={() => setSmall(true)} />
        <NeonFrame radius={16} style={{ backgroundColor: color.panel, paddingHorizontal: 12, paddingVertical: 6 }}>
          <T bold size={12} tone={color.soft}>{t(!friend ? 'Preview · not connected' : state === 'ringing' ? 'Calling…' : !canPlayVideo() ? 'Sound needs Huddle’s app, not Expo Go' : state === 'live' && !isConnected ? 'Connecting…' : state === 'live' ? 'Connected' : 'Call ended')}</T>
        </NeonFrame>
        </View>
        {isVideo && !(media && canPlayVideo() && state === 'live') && (
          <View accessibilityLabel={isCameraOff ? 'Your camera is off' : 'You'} style={[styles.center, { width: face * 0.72, height: face, position: isShort ? 'absolute' : 'relative', right: 0, borderRadius: 18, borderWidth: 2, borderColor: '#FFFFFF55', overflow: 'hidden' }]}>
            <Metal finish="graphite" />
            {isCameraOff ? <Icon name="videoOff" /> : <Avatar name={app.profile?.name ?? ''} isMe size={40} />}
          </View>
        )}
      </View>
      <View pointerEvents="none" style={[styles.center, { flex: 1, gap: isShort ? 8 : 14, opacity: isVideo && isConnected ? 0 : 1 }]}>
        <View style={[styles.center, { width: face * 1.8, height: isVideo ? face : face * 1.8 }]}>
          {!isVideo && !(isGroup && people.length) && [1.8, 1.46, 1.2].map((scale) => scale * face).map((size) => (
            <View key={size} style={{ position: 'absolute', width: size, height: size, borderRadius: size / 2, borderWidth: 1.5, borderColor: color.line }} />
          ))}
          {isGroup && people.length ? (
            // A group voice call: a face for each person on it.
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 14, width: width - 60 }}>
              {people.slice(0, 7).map((one, index) => (
                <View key={`${one.username ?? one.name}-${index}`} style={{ alignItems: 'center', gap: 6, width: 84 }}>
                  <Avatar name={one.name} size={64} photo={photoIn(one) ?? app.photoOf(one.username)} />
                  <T size={13} numberOfLines={1}>{one.username ? app.nameFor(one.username, one.name) : one.name}</T>
                </View>
              ))}
            </View>
          ) : <Avatar name={name} size={face} photo={isGroup ? undefined : app.photoOf(friend?.username)} />}
        </View>
        <Title>{name}</Title>
        <T tone={state === 'declined' || state === 'missed' ? color.dangerText : color.muted} style={{ fontVariant: ['tabular-nums'] }}>
          {isWaiting ? t('Calling…') : isGroup && state === 'live' ? `${t('{count} on the call', { count: String(people.length + 1) })} · ${clock}` : state === 'ringing' ? t('Ringing…') : state === 'declined' ? t('Declined') : state === 'missed' ? t(friend?.isOutgoing ? 'No answer' : 'Call ended') : state === 'answered' ? t('Call ended')
            : `${t(isVideo ? 'Video call' : 'Voice call')} · ${clock}`}
        </T>
        {isMuted && <T bold size={13} style={{ backgroundColor: color.line, paddingHorizontal: 12, paddingVertical: 4, borderRadius: 14, overflow: 'hidden' }}>{t('You’re muted')}</T>}
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <RoundButton size={60} icon={isMuted ? 'micOff' : 'mic'} label={isMuted ? 'Unmute' : 'Mute'} finish={isMuted ? 'silver' : 'graphite'} onPress={() => setMuted(!isMuted)} />
        {isVideo && <RoundButton size={60} icon={isCameraOff ? 'videoOff' : 'video'} label={isCameraOff ? 'Turn camera on' : 'Turn camera off'} finish={isCameraOff ? 'silver' : 'graphite'} onPress={() => setCameraOff(!isCameraOff)} />}
        <RoundButton size={60} icon={isSpeakerOn ? 'speaker' : 'speakerOff'} label={isSpeakerOn ? 'Turn speaker off' : 'Turn speaker on'} finish={isSpeakerOn ? 'silver' : 'graphite'} onPress={() => { void Haptics.selectionAsync(); setSpeaker(!isSpeakerOn); }} />
        {session && !friend && <RoundButton size={60} icon={isVideo ? 'phone' : 'video'} label={isVideo ? 'Switch to voice' : 'Switch to video'} onPress={() => app.set({ call: { session, name, isVideo: !isVideo } })} />}
        <RoundButton size={60} icon="hangUp" label="End call" danger onPress={hangUp} />
      </View>
    </View>
      )}
    </Animated.View>
  );
}
