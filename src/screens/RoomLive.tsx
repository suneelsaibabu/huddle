// CineChat Live on the phone: the red bar at the top of a room, starting a live (Huddle Plus), and the live itself —
// the stage (host and up to 3 speakers), who's watching, comments, raising a hand, and the host's controls.
// Video plays in Huddle's own app; in Expo Go the stage shows each speaker's picture instead.
import { useEffect, useRef, useState } from 'react';
import { FlatList, KeyboardAvoidingView, Platform, Pressable, ScrollView, Share, TextInput, View } from 'react-native';
import { Modal } from '../ui/Modal.tsx';
import { SafeAreaView } from 'react-native-safe-area-context';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import * as Haptics from 'expo-haptics';
import { app } from '../appModel.ts';
import { inviteLink } from '../core/referral.ts';
import { t } from '../core/language.ts';
import { AIWave } from '../ui/AIWave.tsx';
import { Icon } from '../ui/icons.tsx';
import { Avatar, Button, T, styles } from '../ui/kit.tsx';
import { StageVideo, canPlayVideo, type VideoPass } from '../ui/LiveVideo.tsx';
import { SwipeBack } from '../ui/SwipeBack.tsx';
import { SwipeSheet } from '../ui/SwipeSheet.tsx';
import { color } from '../ui/theme.ts';
import { talkPost } from './MovieTalk.tsx';

export type RoomLiveSummary = { topic: string; hostName: string; hostId: string; watching: number; startedAt: number; isHostAway?: boolean };
type Person = { userId: string; name: string; hasHand?: boolean; isOnStage?: boolean };
type Comment = { id: string; seq: number; userId: string; name: string; text: string; isHost?: boolean };
type LiveView = {
  id: string; topic: string; host: { userId: string; name: string }; startedAt: number; endsAt: number; isHost: boolean; isOnStage: boolean; hasHand: boolean;
  watching: number; mostWatching: number; isHostAway?: boolean; stage: Person[]; people: Person[]; comments: Comment[]; next: number; video: VideoPass | null; hasVideo: boolean; hands?: number;
};
const red = '#FF3B30';

/** What went wrong, from the server's answer. */
const problemOf = (error?: string) => ({
  'plus-only': 'Starting a live is part of Huddle Plus. Watching and commenting are free.',
  'host-limit': 'You can start one live a day. Try again tomorrow.',
  'too-new': 'You can start a live after your first day on Huddle.',
  'topic-rules': 'That topic breaks the community rules. Try another.',
  'live-already': 'Someone is already live in this room. Join theirs.',
  blocked: 'You can’t start a live while you’re blocked from CineChat.',
  topic: 'Give your live a topic of at least 3 letters.',
  full: 'This live is full right now. Try again in a little while.',
  removed: 'The host removed you from this live.',
  ended: 'This live has ended.',
  'video-paused': 'Live video is paused until next month. Try again then.',
} as Record<string, string>)[error ?? ''] ?? 'Something went wrong. Try again.';

/** The red bar at the top of a room while someone's live: the topic, the host, how many watch, and Join. */
export function RoomLiveBar({ live, isMine, join }: { live: RoomLiveSummary; isMine: boolean; join: () => void }) {
  return (
    <Pressable role="button" accessibilityLabel={t('Join live: {topic}', { topic: live.topic })} onPress={join}
      style={({ pressed }) => [styles.row, { gap: 10, paddingHorizontal: 12, paddingVertical: 10, borderRadius: 18, backgroundColor: pressed ? '#2A1212' : '#1A0B0B', borderWidth: 1, borderColor: '#FF3B3055' }]}>
      <View style={{ paddingHorizontal: 7, paddingVertical: 3, borderRadius: 6, backgroundColor: red }}><T bold size={11} tone="#FFFFFF">{t('LIVE')}</T></View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <T bold size={14} numberOfLines={1}>{live.topic}</T>
        <T size={12} tone={color.soft} numberOfLines={1}>{isMine && live.isHostAway ? t('Your live is waiting for you') : live.isHostAway ? t('{name} is reconnecting…', { name: live.hostName }) : t('{name} · {count} watching', { name: live.hostName, count: live.watching })}</T>
      </View>
      <View style={{ paddingHorizontal: 14, height: 32, borderRadius: 16, backgroundColor: '#F5F5F7', justifyContent: 'center' }}><T bold size={13} tone="#000000">{t(isMine ? 'Back to live' : 'Join')}</T></View>
    </Pressable>
  );
}

/** Starting a live: name the topic. Huddle Plus only; one a day, up to 2 hours, up to 50 watching. */
export function StartLiveSheet({ room, close, started }: { room: string; close: () => void; started: (live: LiveView) => void }) {
  const [topic, setTopic] = useState('');
  const [problem, setProblem] = useState<string>();
  const [isStarting, setStarting] = useState(false);
  const hasPlus = !!app.aiUse.plus || !!app.aiUse.isUnlimited;
  const start = async () => {
    setStarting(true); setProblem(undefined);
    try {
      const response = await talkPost(`roomlive/${room}/start`, { topic: topic.trim() });
      const answer = (await response.json().catch(() => ({}))) as { live?: LiveView; error?: string };
      if (answer.live) { void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success); started(answer.live); } else setProblem(problemOf(answer.error));
    } catch { setProblem('Couldn’t reach Huddle’s server. Try again.'); } finally { setStarting(false); }
  };
  return (
    <SwipeSheet close={close} avoidsKeyboard style={{ paddingBottom: 30 }} header={
      <View style={{ paddingHorizontal: 18, paddingVertical: 12 }}><T bold size={20}>{t('Go live')}</T></View>
    }>
      <View style={{ paddingHorizontal: 18, gap: 14 }}>
        <T size={14} tone={color.soft}>{t('Talk about a movie with fans in this room. You’re the host: you choose who speaks.')}</T>
        <T bold size={15}>{t('Topic')}</T>
        <TextInput value={topic} onChangeText={setTopic} maxLength={80} placeholder={t('Nani movie discussion')} placeholderTextColor={color.faint} keyboardAppearance="dark"
          accessibilityLabel={t('Topic')} style={{ minHeight: 48, paddingHorizontal: 14, borderRadius: 14, backgroundColor: color.surface, borderWidth: 1, borderColor: color.edge, color: color.white, fontSize: 16 }} />
        <View style={{ gap: 6 }}>
          {['Up to 2 hours, one live a day', 'Up to 50 people watching', 'You and up to 3 speakers on stage', 'Talk only: no movie clips or film songs'].map((line) => (
            <View key={line} style={[styles.row, { gap: 8 }]}><Icon name="check" size={14} color={color.soft} /><T size={13} tone={color.soft}>{t(line)}</T></View>
          ))}
        </View>
        {!!problem && <T size={13} tone={color.dangerText}>{t(problem)}</T>}
        {hasPlus
          ? <Button label={isStarting ? 'Starting…' : 'Start live'} icon="live" disabled={isStarting || topic.trim().length < 3} onPress={() => void start()} />
          : (
            <View style={{ gap: 8 }}>
              <T size={13} tone={color.soft}>{t('Starting a live is part of Huddle Plus. Watching and commenting are free.')}</T>
              <Button label="See Huddle Plus" icon="sparkle" onPress={() => { close(); app.set({ showsPlans: true }); }} />
            </View>
          )}
      </View>
    </SwipeSheet>
  );
}

/** A live, across the whole screen. Swipe right or tap back to leave; the host ends it for everyone. */
export function RoomLiveScreen({ room, first, close }: { room: string; first?: LiveView; close: () => void }) {
  const [live, setLive] = useState<LiveView | undefined>(first);
  const [comments, setComments] = useState<Comment[]>(first?.comments ?? []);
  const [ended, setEnded] = useState<string>();
  const [draft, setDraft] = useState('');
  const [note, setNote] = useState<string>();
  const [showsPeople, setShowsPeople] = useState(false);
  const after = useRef(0);
  const list = useRef<FlatList<Comment>>(null);

  // Checks in every 3 seconds: counts as watching, and brings new comments and who's on stage.
  useEffect(() => {
    let isOn = true;
    const look = async () => {
      try {
        const response = await talkPost(`roomlive/${room}/watch`, { after: after.current });
        const answer = (await response.json().catch(() => ({}))) as { live?: LiveView; error?: string };
        if (!isOn) return;
        if (!answer.live) { setEnded(problemOf(answer.error)); return; }
        setLive(answer.live);
        if (answer.live.comments.length) setComments((shown) => [...shown, ...answer.live!.comments].slice(-120));
        after.current = answer.live.next;
      } catch { /* the next check tries again */ }
    };
    void look();
    const timer = setInterval(() => void look(), 3000);
    return () => { isOn = false; clearInterval(timer); };
  }, [room]);

  const act = async (action: string, body: object = {}) => {
    setNote(undefined);
    try {
      const response = await talkPost(`roomlive/${room}/${action}`, body);
      const answer = (await response.json().catch(() => ({}))) as { live?: LiveView; error?: string };
      if (answer.live) setLive(answer.live);
      if (!response.ok) setNote(answer.error === 'stage-full' ? 'The stage is full: up to 3 speakers.' : problemOf(answer.error));
    } catch { setNote('Couldn’t reach Huddle’s server. Try again.'); }
  };
  const send = async () => {
    const text = draft.trim();
    if (!text) return;
    setDraft('');
    await act('comment', { text });
  };
  // End asks first, so a stray tap doesn't end the live.
  const [isEnding, setEnding] = useState(false);
  const end = async () => { setEnding(false); await act('end'); close(); };
  const share = () => void Share.share({ message: t('Join my live on Huddle CineChat: “{topic}”. Get Huddle at https://huddlechat.org', { topic: live?.topic ?? '' }).replace('https://huddlechat.org', app.referral ? inviteLink(app.referral.code) : 'https://huddlechat.org') }).catch(() => {});

  const stageFallback = (
    <View style={{ flex: 1, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'center', gap: 22, padding: 20 }}>
      {(live?.stage ?? []).map((one, i) => (
        <View key={one.userId} style={{ alignItems: 'center', gap: 6, width: 110 }}>
          <Avatar name={one.name} size={i === 0 ? 84 : 64} />
          <T bold size={13} numberOfLines={1}>{one.name}</T>
          <T size={11} tone={color.soft}>{t(i === 0 ? 'Host' : 'Speaker')}</T>
        </View>
      ))}
      {!!live && !canPlayVideo() && <T size={12} tone={color.faint} style={{ width: '100%', textAlign: 'center' }}>{t('Video plays in Huddle’s own app, not in this preview.')}</T>}
    </View>
  );

  return (
    <Modal visible animationType="slide" presentationStyle="fullScreen" onRequestClose={close}>
      <GestureHandlerRootView style={{ flex: 1 }}>
      <SwipeBack close={close}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, backgroundColor: color.black }}>
        <SafeAreaView edges={['top', 'bottom']} style={{ flex: 1 }}>
          {/* The top: back, LIVE and the topic, how many watch (tap for the list), share, and End for the host. */}
          <View style={[styles.row, { gap: 8, paddingHorizontal: 10, paddingVertical: 8 }]}>
            <Pressable role="button" accessibilityLabel={t('Leave live')} onPress={close} hitSlop={8} style={[styles.center, { width: 36, height: 44 }]}>
              <Icon name="back" size={22} color={color.white} />
            </Pressable>
            <View style={{ flex: 1, minWidth: 0 }}>
              <View style={[styles.row, { gap: 6 }]}>
                <View style={{ paddingHorizontal: 6, paddingVertical: 2, borderRadius: 5, backgroundColor: red }}><T bold size={10} tone="#FFFFFF">{t('LIVE')}</T></View>
                <T bold size={15} numberOfLines={1} style={{ flex: 1 }}>{live?.topic ?? ''}</T>
              </View>
              <T size={12} tone={color.soft} numberOfLines={1}>{live ? t('Hosted by {name}', { name: live.host.name }) : ''}</T>
            </View>
            <Pressable role="button" accessibilityLabel={t('{count} watching. See who’s here', { count: live?.watching ?? 0 })} onPress={() => setShowsPeople(true)}
              style={[styles.row, { gap: 4, paddingHorizontal: 10, height: 32, borderRadius: 16, backgroundColor: '#2C2C2E' }]}>
              <Icon name="eye" size={14} color={color.soft} />
              <T bold size={12} tone={color.soft}>{live?.watching ?? 0}</T>
              {!!live?.isHost && !!live.hands && <View style={{ marginLeft: 2, paddingHorizontal: 5, borderRadius: 8, backgroundColor: '#FFD60A' }}><T bold size={10} tone="#000000">✋{live.hands}</T></View>}
            </Pressable>
            <Pressable role="button" accessibilityLabel={t('Share this live')} hitSlop={6} onPress={share} style={[styles.center, { width: 36, height: 36 }]}>
              <Icon name="share" size={19} color={color.white} />
            </Pressable>
            {live?.isHost && (
              <Pressable role="button" accessibilityLabel={t('End live')} onPress={() => setEnding(true)}
                style={({ pressed }) => [styles.center, { paddingHorizontal: 12, height: 32, borderRadius: 16, backgroundColor: pressed ? '#B3261E' : red }]}>
                <T bold size={13} tone="#FFFFFF">{t('End')}</T>
              </Pressable>
            )}
          </View>

          {ended ? (
            <View style={[styles.center, { flex: 1, gap: 14, padding: 30 }]}>
              <T bold size={18}>{t(ended)}</T>
              <Button label="Back to the room" onPress={close} />
            </View>
          ) : !live ? (
            <View style={[styles.center, { flex: 1, gap: 10 }]}><AIWave size={7} tint={color.soft} /><T tone={color.soft}>{t('Joining…')}</T></View>
          ) : (
            <>
              {/* The stage: host and speakers. */}
              <View style={{ height: '42%', backgroundColor: '#0A0A0B', borderBottomWidth: 1, borderColor: '#1F2024' }}>
                <StageVideo pass={live.video} sends={live.isHost || live.isOnStage} fallback={stageFallback} />
                {!live.isHost && live.isHostAway && (
                  <View style={[styles.row, { position: 'absolute', top: 10, alignSelf: 'center', gap: 8, paddingHorizontal: 12, paddingVertical: 6, borderRadius: 14, backgroundColor: '#000000B3' }]}>
                    <AIWave size={4} tint={color.white} /><T bold size={12}>{t('{name} is reconnecting…', { name: live.host.name })}</T>
                  </View>
                )}
              </View>
              {/* Comments, newest at the bottom. */}
              <FlatList ref={list} data={comments} keyExtractor={(one) => one.id} style={{ flex: 1 }} contentContainerStyle={{ padding: 12, gap: 8 }}
                onContentSizeChange={() => list.current?.scrollToEnd({ animated: true })}
                ListEmptyComponent={<T size={13} tone={color.faint}>{t('Comments show here. Say hi!')}</T>}
                renderItem={({ item }) => (
                  <Pressable onLongPress={() => (live.isHost && item.userId !== live.host.userId ? void act('hide', { id: item.id }) : void act('report', { id: item.id }))} delayLongPress={400}
                    accessibilityHint={t(live.isHost ? 'Hold to hide this comment' : 'Hold to report this comment')} style={[styles.row, { gap: 8, alignItems: 'flex-start' }]}>
                    <Avatar name={item.name} size={26} />
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <T bold size={12} tone={item.isHost ? red : color.soft}>{item.isHost ? t('{name} · Host', { name: item.name }) : item.name}</T>
                      <T size={14}>{item.text}</T>
                    </View>
                  </Pressable>
                )} />
              {!!note && <T size={12} tone={color.dangerText} style={{ paddingHorizontal: 14 }}>{t(note)}</T>}
              {/* Write a comment, raise a hand or step down. */}
              <View style={[styles.row, { gap: 8, paddingHorizontal: 12, paddingVertical: 8 }]}>
                <TextInput value={draft} onChangeText={setDraft} maxLength={150} placeholder={t('Comment')} placeholderTextColor={color.faint} keyboardAppearance="dark"
                  returnKeyType="send" onSubmitEditing={() => void send()} accessibilityLabel={t('Comment')}
                  style={{ flex: 1, minHeight: 44, paddingHorizontal: 16, borderRadius: 22, backgroundColor: color.surface, borderWidth: 1, borderColor: color.edge, color: color.white, fontSize: 15 }} />
                {!live.isHost && (live.isOnStage
                  ? <Button small label="Leave stage" finish="graphite" onPress={() => void act('stage', { userId: '', on: false, self: true })} />
                  : (
                    <Pressable role="button" accessibilityLabel={t(live.hasHand ? 'Cancel request to talk' : 'Request to talk')} onPress={() => { void Haptics.selectionAsync(); void act('hand', { up: !live.hasHand }); }}
                      style={({ pressed }) => [styles.center, { width: 44, height: 44, borderRadius: 22, backgroundColor: live.hasHand ? '#FFD60A' : pressed ? '#2C2C2E' : color.surface, borderWidth: 1, borderColor: color.edge }]}>
                      <T size={20}>✋</T>
                    </Pressable>
                  ))}
                <Pressable role="button" accessibilityLabel={t('Send')} disabled={!draft.trim()} onPress={() => void send()}
                  style={({ pressed }) => [styles.center, { width: 44, height: 44, borderRadius: 22, backgroundColor: draft.trim() ? (pressed ? '#C7C7CC' : '#F5F5F7') : '#2C2C2E' }]}>
                  <Icon name="send" size={18} color={draft.trim() ? '#000000' : color.faint} />
                </Pressable>
              </View>
            </>
          )}
        </SafeAreaView>
        {isEnding && (
          <SwipeSheet close={() => setEnding(false)} style={{ paddingBottom: 30 }} header={
            <View style={{ paddingHorizontal: 18, paddingVertical: 12 }}><T bold size={20}>{t('Do you want to end the live?')}</T></View>
          }>
            <View style={{ paddingHorizontal: 18, gap: 12 }}>
              <T size={14} tone={color.soft}>{t('Everyone watching leaves. If you end it by mistake, you can start it again until its 2 hours are up.')}</T>
              <Pressable role="button" onPress={() => void end()} style={({ pressed }) => [styles.center, { height: 50, borderRadius: 25, backgroundColor: pressed ? '#B3261E' : red }]}>
                <T bold size={16} tone="#FFFFFF">{t('End live')}</T>
              </Pressable>
              <Button label="Keep going" finish="graphite" onPress={() => setEnding(false)} />
            </View>
          </SwipeSheet>
        )}
        {showsPeople && !!live && (
          <WatchingSheet live={live} close={() => setShowsPeople(false)} act={(action, body) => void act(action, body)} />
        )}
      </KeyboardAvoidingView>
      </SwipeBack>
      </GestureHandlerRootView>
    </Modal>
  );
}

/** Who's watching, hands raised first. The host brings people onto the stage, takes them off, or removes them. */
function WatchingSheet({ live, close, act }: { live: LiveView; close: () => void; act: (action: string, body: object) => void }) {
  const others = live.people.filter((one) => one.userId !== live.host.userId);
  const stageFull = live.stage.length - 1 >= 3;
  return (
    <SwipeSheet close={close} style={{ maxHeight: '75%', paddingBottom: 30 }} header={
      <View style={{ paddingHorizontal: 18, paddingVertical: 12 }}>
        <T bold size={18}>{t('{count} watching', { count: live.watching })}</T>
        <T size={12} tone={color.muted}>{t(live.isHost ? 'Requests to talk show first. Approve up to 3 people.' : 'Up to {count} can watch this live.', { count: live.mostWatching })}</T>
      </View>
    }>
      <ScrollView contentContainerStyle={{ paddingHorizontal: 12, gap: 2 }}>
        {others.length === 0 && <T size={14} tone={color.faint} style={{ padding: 12 }}>{t('No one else is watching yet. Share the live to bring people in.')}</T>}
        {others.map((one) => (
          <View key={one.userId} style={[styles.row, { gap: 12, minHeight: 58, paddingHorizontal: 6 }]}>
            <Avatar name={one.name} size={38} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <T bold size={15} numberOfLines={1}>{one.name}</T>
              {(one.hasHand || one.isOnStage) && <T size={12} tone={one.isOnStage ? '#30D158' : '#FFD60A'}>{t(one.isOnStage ? 'On stage' : '✋ Requested to talk')}</T>}
            </View>
            {live.isHost && (one.isOnStage
              ? <Button small finish="graphite" label="Take off stage" onPress={() => act('stage', { userId: one.userId, on: false })} />
              : <Button small label="Approve" disabled={stageFull} onPress={() => act('stage', { userId: one.userId, on: true })} />)}
            {live.isHost && (
              <Pressable role="button" accessibilityLabel={t('Remove {name} from this live', { name: one.name })} hitSlop={6} onPress={() => act('remove', { userId: one.userId })} style={[styles.center, { width: 34, height: 34 }]}>
                <Icon name="close" size={16} color={color.dangerText} />
              </Pressable>
            )}
          </View>
        ))}
        {!live.isHost && (
          <Pressable role="button" onPress={() => { act('report', { reason: 'live' }); close(); }} style={[styles.row, { gap: 10, minHeight: 50, paddingHorizontal: 6 }]}>
            <Icon name="flag" size={16} color={color.dangerText} /><T bold size={14} tone={color.dangerText}>{t('Report this live')}</T>
          </Pressable>
        )}
      </ScrollView>
    </SwipeSheet>
  );
}

export type { LiveView };
