// Comments on a live, like Instagram Live: they rise on the left over the video, newest at the bottom, older ones
// fading; who joined shows faintly. Anyone watching writes in "Say something…". Tap a comment: the host can pin or
// hide it, a watcher can report it. A pinned comment stays on top.
import * as Haptics from 'expo-haptics';
import { useEffect, useRef, useState } from 'react';
import { Keyboard, Pressable, TextInput, View } from 'react-native';
import Animated, { FadeInDown, FadeOut, LinearTransition } from 'react-native-reanimated';
import { t } from '../core/language.ts';
import { Icon } from '../ui/icons.tsx';
import { T, styles } from '../ui/kit.tsx';
import { SwipeSheet } from '../ui/SwipeSheet.tsx';
import { color } from '../ui/theme.ts';
import { giftOf } from '../core/livePlans.ts';
import { GiftButton, GiftSheet, type GiftPopItem } from './LiveGifts.tsx';
import { Coin } from './LivePlans.tsx';
import { talkFetch } from './MovieTalk.tsx';
import { CharityBar, DonateSheet, type CharityView } from './LiveCharity.tsx';
import { PersonSheet } from './People.tsx';
import { BottomBar } from './LiveCall.tsx';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

export type ChatLine = { id: string; seq: number; kind: 'comment' | 'join' | 'gift' | 'donation'; from: string; name: string; text?: string; isHost?: boolean; gift?: string; amount?: number };
const shown = 7;
export const commentLength = 150;
const reportReasons = ['Spam', 'Hate, bullying or threats', 'Nudity or sexual', 'Asked for contact details or money', 'Something else'] as const;

/** The live's comments, asked for every 2 seconds while the live is open. */
function useLiveChat(hostId: string, onGift?: (item: GiftPopItem) => void) {
  const [lines, setLines] = useState<ChatLine[]>([]);
  const [topGifters, setTopGifters] = useState<{ name: string; coins: number }[]>([]);
  const [earned, setEarned] = useState<number>();
  const [charity, setCharity] = useState<CharityView | null>(null);
  const gifted = useRef(onGift);
  useEffect(() => { gifted.current = onGift; }, [onGift]);
  const [pinned, setPinned] = useState<ChatLine | null>(null);
  const [isHost, setHost] = useState(false);
  const seq = useRef(0);
  const look = useRef<() => Promise<void>>(async () => {});
  useEffect(() => {
    let isDone = false;
    look.current = async () => {
      try {
        const response = await talkFetch(`live/chat/${encodeURIComponent(hostId)}?after=${seq.current}`);
        if (!response.ok || isDone) return;
        const answer = (await response.json()) as { lines: ChatLine[]; pinned: ChatLine | null; hidden: string[]; seq: number; isHost: boolean; topGifters?: { name: string; coins: number }[]; earned?: number; charity?: CharityView | null };
        // Gifts sent since the last look pop up on screen; ones from before this person came don't.
        if (seq.current > 0) for (const line of answer.lines) if (line.kind === 'gift' && line.gift) gifted.current?.({ id: line.id, name: line.name, gift: line.gift });
        seq.current = answer.seq;
        setTopGifters(answer.topGifters ?? []); setEarned(answer.earned); setCharity(answer.charity ?? null);
        const hidden = new Set(answer.hidden);
        setLines((before) => [...before, ...answer.lines].filter((line, i, all) => !hidden.has(line.id) && all.findIndex((one) => one.id === line.id) === i).slice(-60));
        setPinned(answer.pinned); setHost(answer.isHost);
      } catch { /* asked again soon */ }
    };
    void look.current();
    const timer = setInterval(() => void look.current(), 2000);
    return () => { isDone = true; clearInterval(timer); };
  }, [hostId]);
  return { lines, pinned, isHost, topGifters, earned, charity, refresh: () => void look.current(), hideHere: (id: string) => setLines((before) => before.filter((line) => line.id !== id)) };
}

/** The comments and the box to write one, for the bottom of a live. */
type LiveChat = ReturnType<typeof useLiveChat>;

/** A live's comments at the bottom and, on a charity live, its fundraiser bar across the top under LIVE. */
export function LiveLayer({ hostId, hostName, canGift, onGift, children }: { hostId: string; hostName?: string; canGift?: boolean; onGift?: (item: GiftPopItem) => void; children?: React.ReactNode }) {
  const chat = useLiveChat(hostId, onGift);
  const [isDonating, setDonating] = useState(false);
  return (
    <>
      {chat.charity && <CharityTop charity={chat.charity} canDonate={!chat.isHost} onDonate={() => setDonating(true)} />}
      <BottomBar column>
        <LiveComments hostId={hostId} hostName={hostName} canGift={canGift} chat={chat} />
        {children}
      </BottomBar>
      {isDonating && chat.charity && <DonateSheet hostId={hostId} charity={chat.charity} close={() => setDonating(false)} onGiven={chat.refresh} />}
    </>
  );
}

function CharityTop(props: React.ComponentProps<typeof CharityBar>) {
  const insets = useSafeAreaInsets();
  return <View pointerEvents="box-none" style={{ position: 'absolute', left: 16, right: 16, top: insets.top + 52 }}><CharityBar {...props} /></View>;
}

/** The comments and the box to write one, for the bottom of a live. */
function LiveComments({ hostId, hostName, canGift, chat }: { hostId: string; hostName?: string; canGift?: boolean; chat: LiveChat }) {
  const { lines, pinned, isHost, topGifters, earned, refresh, hideHere } = chat;
  const [isGifting, setGifting] = useState(false);
  const [seeing, setSeeing] = useState<{ id: string; name: string }>();
  const [text, setText] = useState('');
  const [problem, setProblem] = useState<string>();
  const [isSending, setSending] = useState(false);
  const [picked, setPicked] = useState<ChatLine>();
  const recent = lines.slice(-shown);

  const send = async () => {
    const words = text.trim();
    if (!words || isSending) return;
    setSending(true);
    try {
      const response = await talkFetch(`live/chat/${encodeURIComponent(hostId)}`, { method: 'POST', body: JSON.stringify({ text: words }) });
      const answer = (await response.json()) as { error?: string };
      if (!response.ok) setProblem(t(answer.error ?? 'Something went wrong. Try again.'));
      else { setText(''); setProblem(undefined); void Haptics.selectionAsync(); refresh(); }
    } catch { setProblem(t('Something went wrong. Try again.')); }
    setSending(false);
  };
  const act = async (line: ChatLine, action: 'pin' | 'unpin' | 'hide' | 'report', why?: string) => {
    setPicked(undefined);
    if (action === 'report' || action === 'hide') hideHere(line.id);
    await talkFetch(`live/chat/${encodeURIComponent(hostId)}/${line.id}/${action}`, { method: 'POST', body: JSON.stringify({ why }) }).catch(() => {});
    refresh();
  };

  return (
    <View style={{ gap: 8 }}>
      {/* The host's earnings this live, and the biggest givers, for everyone. */}
      {(earned !== undefined || topGifters.length > 0) && (
        <View style={[styles.row, { gap: 6, flexWrap: 'wrap' }]}>
          {earned !== undefined && (
            <View style={[styles.row, { gap: 5, height: 26, paddingLeft: 4, paddingRight: 10, borderRadius: 13, backgroundColor: '#F5C45126', borderWidth: 0.5, borderColor: '#F5C45166' }]}>
              <Coin size={17} /><T bold size={12} tone="#F5C451">{t('You earned {coins} this live', { coins: earned.toLocaleString() })}</T>
            </View>
          )}
          {topGifters.map((giver, i) => (
            <View key={giver.name} style={[styles.row, { gap: 4, height: 26, paddingHorizontal: 9, borderRadius: 13, backgroundColor: '#00000066' }]}>
              <T size={12}>{['👑', '🥈', '🥉'][i]}</T><T bold size={12} numberOfLines={1} style={{ maxWidth: 90 }}>{giver.name}</T>
            </View>
          ))}
        </View>
      )}
      {pinned && (
        <Pressable role="button" onPress={() => setPicked(pinned)} style={[styles.row, { gap: 8, alignSelf: 'flex-start', maxWidth: '86%', paddingVertical: 8, paddingHorizontal: 12, borderRadius: 14, backgroundColor: '#FFFFFF26', borderWidth: 0.5, borderColor: '#FFFFFF4D' }]}>
          <Icon name="pin" size={13} color={color.white} />
          <T size={13} style={{ flexShrink: 1, lineHeight: 18 }}><T bold size={13}>{pinned.name} </T>{pinned.text}</T>
        </Pressable>
      )}
      <View style={{ gap: 6, maxWidth: '86%' }}>
        {recent.map((line, i) => (
          <Animated.View key={line.id} entering={FadeInDown.duration(250)} exiting={FadeOut.duration(200)} layout={LinearTransition.duration(200)}
            // Every line bright, on a dark pill, so the host reads it over any video.
            style={{ opacity: 1 }}>
            {line.kind === 'join' ? (
              <T bold size={13} tone={color.white} style={{ lineHeight: 17, textShadowColor: '#000000', textShadowRadius: 4 }}>{t('{name} joined', { name: line.name })}</T>
            ) : line.kind === 'donation' ? (
              <View style={[styles.row, { gap: 6, alignSelf: 'flex-start', paddingVertical: 4, paddingHorizontal: 10, borderRadius: 12, backgroundColor: '#FF375F33' }]}>
                <T size={14}>💖</T>
                <T bold size={13} tone="#FF8FA6">{t('{name} donated ${amount}', { name: line.from === 'someone' ? t('Someone') : line.name, amount: (line.amount ?? 0).toLocaleString() })}</T>
              </View>
            ) : line.kind === 'gift' ? (
              <View style={[styles.row, { gap: 6, alignSelf: 'flex-start', paddingVertical: 4, paddingHorizontal: 10, borderRadius: 12, backgroundColor: '#F5C45129' }]}>
                <T size={15}>{giftOf(line.gift)?.emoji ?? '🎁'}</T>
                <T bold size={13} tone="#F5C451">{t('{name} sent a {gift}', { name: line.name, gift: t(giftOf(line.gift)?.name ?? 'gift') })}</T>
              </View>
            ) : (
              <Pressable role="button" accessibilityLabel={`${line.name}: ${line.text}`} onPress={() => setPicked(line)}
                style={{ alignSelf: 'flex-start', maxWidth: '92%', paddingVertical: 5, paddingHorizontal: 11, borderRadius: 14, backgroundColor: '#00000073' }}>
                <T size={15} tone="#FFFFFF" style={{ lineHeight: 20, textShadowColor: '#000000', textShadowRadius: 3 }}>
                  <T bold size={15} tone={line.isHost ? '#FF8A80' : '#FFE08A'}>{line.name}{line.isHost ? ` · ${t('Host')}` : ''}  </T>{line.text}
                </T>
              </Pressable>
            )}
          </Animated.View>
        ))}
      </View>
      <View style={[styles.row, { gap: 8 }]}>
        {canGift && <GiftButton onPress={() => setGifting(true)} />}
        <TextInput value={text} onChangeText={(value) => { setText(value); setProblem(undefined); }} maxLength={commentLength} placeholder={t('Say something…')} placeholderTextColor="#FFFFFF99"
          accessibilityLabel={t('Say something…')} returnKeyType="send" onSubmitEditing={() => (text.trim() ? void send() : Keyboard.dismiss())} submitBehavior="submit"
          style={{ flex: 1, height: 44, borderRadius: 22, paddingHorizontal: 16, color: color.white, fontSize: 15, backgroundColor: '#FFFFFF1A', borderWidth: 1, borderColor: '#FFFFFF33' }} />
        {!!text.trim() && (
          <Pressable role="button" accessibilityLabel={t('Send')} disabled={isSending} onPress={() => void send()}
            style={({ pressed }) => [styles.center, { width: 44, height: 44, borderRadius: 22, backgroundColor: pressed ? '#C7C7CC' : '#F5F5F7', opacity: isSending ? 0.5 : 1 }]}>
            <Icon name="send" size={18} color="#000000" />
          </Pressable>
        )}
      </View>
      {!!problem && <T size={12} tone="#FF6961">{problem}</T>}
      {isGifting && <GiftSheet to={hostId} name={hostName ?? ''} close={() => setGifting(false)} onSent={refresh} />}
      {picked && <LineSheet line={picked} isHost={isHost} isPinned={pinned?.id === picked.id} close={() => setPicked(undefined)} act={(action, why) => void act(picked, action, why)}
        see={picked.from && picked.from !== 'someone' ? () => { setPicked(undefined); setSeeing({ id: picked.from, name: picked.name }); } : undefined} />}
      {seeing && <PersonSheet id={seeing.id} name={seeing.name} close={() => setSeeing(undefined)} />}
    </View>
  );
}

/** What can be done with one comment: the host pins or hides it; anyone else reports it. */
function LineSheet({ line, isHost, isPinned, close, act, see }: { line: ChatLine; isHost: boolean; isPinned: boolean; close: () => void; see?: () => void; act: (action: 'pin' | 'unpin' | 'hide' | 'report', why?: string) => void }) {
  const [isReporting, setReporting] = useState(false);
  return (
    <SwipeSheet close={close} header={
      <View style={{ paddingHorizontal: 18, paddingTop: 6, paddingBottom: 10, gap: 4 }}>
        <T bold size={16}>{line.name}</T>
        <T size={14} tone={color.soft} numberOfLines={3}>{line.text}</T>
      </View>
    }>
      <View style={{ paddingHorizontal: 14, paddingBottom: 30, gap: 8 }}>
        {isReporting ? reportReasons.map((reason) => <Row key={reason} icon="flag" label={t(reason)} tone={color.dangerText} onPress={() => act('report', reason)} />) : (
          <>
            {!!see && <Row icon="person" label={t('See profile')} onPress={see} />}
            {isHost && <Row icon="pin" label={isPinned ? t('Unpin') : t('Pin to the top')} onPress={() => act(isPinned ? 'unpin' : 'pin')} />}
            {isHost && <Row icon="eyeOff" label={t('Hide for everyone')} onPress={() => act('hide')} />}
            {!isHost && <Row icon="flag" label={t('Report comment')} tone={color.dangerText} onPress={() => setReporting(true)} />}
          </>
        )}
      </View>
    </SwipeSheet>
  );
}

function Row({ icon, label, tone, onPress }: { icon: 'pin' | 'eyeOff' | 'flag' | 'person'; label: string; tone?: string; onPress: () => void }) {
  return (
    <Pressable role="button" onPress={onPress} style={({ pressed }) => [styles.row, { gap: 12, height: 52, paddingHorizontal: 14, borderRadius: 16, backgroundColor: pressed ? '#1C1D21' : color.card, borderWidth: 1, borderColor: color.edge }]}>
      <Icon name={icon} size={17} color={tone ?? color.white} />
      <T bold size={15} tone={tone} style={{ flex: 1 }}>{label}</T>
    </Pressable>
  );
}
