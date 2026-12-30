// Voice notes and photos inside a chat bubble: a play button with a waveform, as in the design, and a photo that opens full screen.
import { useEffect, useRef, useState } from 'react';
import { Image, Pressable, View } from 'react-native';
import { Modal } from '../ui/Modal.tsx';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { t } from '../core/language.ts';
import { clockOf } from '../core/room.ts';
import { voicePlayer } from '../recorder';
import { Icon } from '../ui/icons.tsx';
import { RoundButton, T, styles } from '../ui/kit.tsx';
import { color } from '../ui/theme.ts';

type Player = NonNullable<ReturnType<typeof voicePlayer>>;

export function VoiceNoteBubble({ id, audio, seconds, bars, isMine }: { id: string; audio: string; seconds: number; bars: number[]; isMine: boolean }) {
  const player = useRef<Player | undefined>(undefined);
  const [isPlaying, setPlaying] = useState(false);
  const [at, setAt] = useState(0);
  const [problem, setProblem] = useState(false);
  useEffect(() => () => { player.current?.remove(); }, []);
  useEffect(() => {
    if (!isPlaying) return;
    const timer = setInterval(() => {
      const now = player.current?.currentTime ?? 0;
      setAt(now);
      if (!player.current?.playing && now >= (player.current?.duration || seconds) - 0.15) { setPlaying(false); setAt(0); }
    }, 120);
    return () => clearInterval(timer);
  }, [isPlaying, seconds]);

  const toggle = () => {
    try {
      player.current ??= voicePlayer(id, audio);
      const sound = player.current;
      if (!sound) return setProblem(true);
      if (isPlaying) { sound.pause(); setPlaying(false); return; }
      if (at === 0) void sound.seekTo(0);
      sound.play();
      setPlaying(true);
    } catch {
      setProblem(true);
    }
  };
  const shown = bars.length ? bars : Array.from({ length: 40 }, () => 0.3);
  const done = seconds ? at / seconds : 0;
  return (
    <View style={{ gap: 4 }}>
      <View style={[styles.row, { gap: 10, minWidth: 210 }]}>
        <RoundButton icon={isPlaying ? 'pause' : 'play'} label={isPlaying ? 'Pause' : 'Play voice message'} finish="silver" size={36} onPress={toggle} />
        <View style={[styles.row, { flex: 1, gap: 2, height: 26 }]} aria-hidden>
          {shown.map((bar, i) => (
            <View key={i} style={{ flex: 1, maxWidth: 3, borderRadius: 2, height: 4 + Math.round(bar * 20), backgroundColor: i / shown.length <= done && (isPlaying || at > 0) ? color.white : isMine ? color.muted : color.faint }} />
          ))}
        </View>
        <T size={12} tone={color.soft} style={{ fontVariant: ['tabular-nums'] }}>{clockOf(isPlaying || at > 0 ? at : seconds)}</T>
      </View>
      {problem && <T size={12} tone={color.dangerText}>{t('Voice messages play in the Huddle app on a phone.')}</T>}
    </View>
  );
}

export function PhotoBubble({ image, width, height }: { image: string; width: number; height: number }) {
  const [isOpen, setOpen] = useState(false);
  const uri = `data:image/jpeg;base64,${image}`;
  const shown = 220;
  return (
    <>
      <Pressable role="button" accessibilityLabel={t('Photo')} accessibilityHint={t('Opens it full screen')} onPress={() => setOpen(true)}>
        <Image source={{ uri }} style={{ width: shown, height: Math.min(320, Math.round((shown * height) / width)), borderRadius: 12 }} resizeMode="cover" />
      </Pressable>
      {isOpen && (
        <Modal visible animationType="fade" presentationStyle="fullScreen" onRequestClose={() => setOpen(false)} statusBarTranslucent>
          <SafeAreaProvider><FullPhoto uri={uri} close={() => setOpen(false)} /></SafeAreaProvider>
        </Modal>
      )}
    </>
  );
}

export function FullPhoto({ uri, close }: { uri: string; close: () => void }) {
  const insets = useSafeAreaInsets();
  return (
    <View style={{ flex: 1, backgroundColor: color.black }}>
      <Image source={{ uri }} style={{ flex: 1 }} resizeMode="contain" accessibilityLabel={t('Photo')} />
      <View style={{ position: 'absolute', top: insets.top + 8, right: 12 }}>
        <RoundButton icon="close" label="Close" onPress={close} />
      </View>
      <View style={{ position: 'absolute', bottom: insets.bottom + 12, alignSelf: 'center' }} aria-hidden>
        <Icon name="image" size={16} color={color.faint} />
      </View>
    </View>
  );
}
