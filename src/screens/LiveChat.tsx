// Comments on a live, like Instagram Live: they rise on the left over the video, newest at the bottom, older ones
// fading; who joined shows faintly. Anyone watching writes in "Say something…". Tap a comment: the host can pin or
// hide it, a watcher can report it. A pinned comment stays on top.
import * as Haptics from 'expo-haptics';
import { useEffect, useRef, useState } from 'react';
import { Pressable, TextInput, View } from 'react-native';
import Animated, { FadeInDown, FadeOut, LinearTransition } from 'react-native-reanimated';
import { t } from '../core/language.ts';
import { Icon } from '../ui/icons.tsx';
import { T, styles } from '../ui/kit.tsx';
import { SwipeSheet } from '../ui/SwipeSheet.tsx';
import { color } from '../ui/theme.ts';
import { talkFetch } from './MovieTalk.tsx';

export type ChatLine = { id: string; seq: number; kind: 'comment' | 'join'; from: string; name: string; text?: string; isHost?: boolean };
const shown = 7;
export const commentLength = 150;
const reportReasons = ['Spam', 'Hate, bullying or threats', 'Nudity or sexual', 'Asked for contact details or money', 'Something else'] as const;

/** The live's comments, asked for every 2 seconds while the live is open. */
function useLiveChat(hostId: string) {
  const [lines, setLines] = useState<ChatLine[]>([]);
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
        const answer = (await response.json()) as { lines: ChatLine[]; pinned: ChatLine | null; hidden: string[]; seq: number; isHost: boolean };
        seq.current = answer.seq;
        const hidden = new Set(answer.hidden);
        setLines((before) => [...before, ...answer.lines].filter((line, i, all) => !hidden.has(line.id) && all.findIndex((one) => one.id === line.id) === i).slice(-60));
        setPinned(answer.pinned); setHost(answer.isHost);
      } catch { /* asked again soon */ }
    };
    void look.current();
    const timer = setInterval(() => void look.current(), 2000);
    return () => { isDone = true; clearInterval(timer); };
  }, [hostId]);
  return { lines, pinned, isHost, refresh: () => void look.current(), hideHere: (id: string) => setLines((before) => before.filter((line) => line.id !== id)) };
}

/** The comments and the box to write one, for the bottom of a live. */
export function LiveComments({ hostId }: { hostId: string }) {
  const { lines, pinned, isHost, refresh, hideHere } = useLiveChat(hostId);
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
      {pinned && (
        <Pressable role="button" onPress={() => setPicked(pinned)} style={[styles.row, { gap: 8, alignSelf: 'flex-start', maxWidth: '86%', paddingVertical: 8, paddingHorizontal: 12, borderRadius: 14, backgroundColor: '#FFFFFF26', borderWidth: 0.5, borderColor: '#FFFFFF4D' }]}>
          <Icon name="pin" size={13} color={color.white} />
          <T size={13} style={{ flexShrink: 1, lineHeight: 18 }}><T bold size={13}>{pinned.name} </T>{pinned.text}</T>
        </Pressable>
      )}
      <View style={{ gap: 6, maxWidth: '86%' }}>
        {recent.map((line, i) => (
          <Animated.View key={line.id} entering={FadeInDown.duration(250)} exiting={FadeOut.duration(200)} layout={LinearTransition.duration(200)}
            style={{ opacity: 0.45 + (0.55 * (i + 1)) / recent.length }}>
            {line.kind === 'join' ? (
              <T size={12} tone="#FFFFFFA6" style={{ lineHeight: 16 }}>{t('{name} joined', { name: line.name })}</T>
            ) : (
              <Pressable role="button" accessibilityLabel={`${line.name}: ${line.text}`} onPress={() => setPicked(line)} style={{ alignSelf: 'flex-start' }}>
                <T size={14} style={{ lineHeight: 19, textShadowColor: '#000000AA', textShadowRadius: 4 }}>
                  <T bold size={14} tone={line.isHost ? '#FF8A80' : color.white}>{line.name}{line.isHost ? ` · ${t('Host')}` : ''}  </T>{line.text}
                </T>
              </Pressable>
            )}
          </Animated.View>
        ))}
      </View>
      <View style={[styles.row, { gap: 8 }]}>
        <TextInput value={text} onChangeText={(value) => { setText(value); setProblem(undefined); }} maxLength={commentLength} placeholder={t('Say something…')} placeholderTextColor="#FFFFFF99"
          accessibilityLabel={t('Say something…')} returnKeyType="send" onSubmitEditing={() => void send()} blurOnSubmit={false}
          style={{ flex: 1, height: 44, borderRadius: 22, paddingHorizontal: 16, color: color.white, fontSize: 15, backgroundColor: '#FFFFFF1A', borderWidth: 1, borderColor: '#FFFFFF33' }} />
        {!!text.trim() && (
          <Pressable role="button" accessibilityLabel={t('Send')} disabled={isSending} onPress={() => void send()}
            style={({ pressed }) => [styles.center, { width: 44, height: 44, borderRadius: 22, backgroundColor: pressed ? '#C7C7CC' : '#F5F5F7', opacity: isSending ? 0.5 : 1 }]}>
            <Icon name="send" size={18} color="#000000" />
          </Pressable>
        )}
      </View>
      {!!problem && <T size={12} tone="#FF6961">{problem}</T>}
      {picked && <LineSheet line={picked} isHost={isHost} isPinned={pinned?.id === picked.id} close={() => setPicked(undefined)} act={(action, why) => void act(picked, action, why)} />}
    </View>
  );
}

/** What can be done with one comment: the host pins or hides it; anyone else reports it. */
function LineSheet({ line, isHost, isPinned, close, act }: { line: ChatLine; isHost: boolean; isPinned: boolean; close: () => void; act: (action: 'pin' | 'unpin' | 'hide' | 'report', why?: string) => void }) {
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
            {isHost && <Row icon="pin" label={isPinned ? t('Unpin') : t('Pin to the top')} onPress={() => act(isPinned ? 'unpin' : 'pin')} />}
            {isHost && <Row icon="eyeOff" label={t('Hide for everyone')} onPress={() => act('hide')} />}
            {!isHost && <Row icon="flag" label={t('Report comment')} tone={color.dangerText} onPress={() => setReporting(true)} />}
          </>
        )}
      </View>
    </SwipeSheet>
  );
}

function Row({ icon, label, tone, onPress }: { icon: 'pin' | 'eyeOff' | 'flag'; label: string; tone?: string; onPress: () => void }) {
  return (
    <Pressable role="button" onPress={onPress} style={({ pressed }) => [styles.row, { gap: 12, height: 52, paddingHorizontal: 14, borderRadius: 16, backgroundColor: pressed ? '#1C1D21' : color.card, borderWidth: 1, borderColor: color.edge }]}>
      <Icon name={icon} size={17} color={tone ?? color.white} />
      <T bold size={15} tone={tone} style={{ flex: 1 }}>{label}</T>
    </Pressable>
  );
}
