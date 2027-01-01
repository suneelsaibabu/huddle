// Songs and filters on a live. The host picks a song from Huddle's own free-to-use library, turns it on or off and sets
// how loud it is, and picks a filter. Each phone, the host's and every viewer's, plays the song itself at the same
// place in it and draws the filter over the video, so the song stays clear and the host's voice isn't covered.
import * as Haptics from 'expo-haptics';
import { requireOptionalNativeModule } from 'expo-modules-core';
import { useEffect, useRef, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Switch, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { t } from '../core/language.ts';
import { clockOffset, liveFilters, songPosition, type LiveFilter, type LiveStage } from '../core/liveStage.ts';
import { serverURL } from '../storage.ts';
import { Icon, type IconName } from '../ui/icons.tsx';
import { T, styles } from '../ui/kit.tsx';
import { stopSong } from '../ui/songPlayer.ts';
import { SwipeSheet } from '../ui/SwipeSheet.tsx';
import { color } from '../ui/theme.ts';
import { talkFetch } from './MovieTalk.tsx';
import { Slider } from './PhotoEditor.tsx';

const audio: typeof import('expo-audio') | null = requireOptionalNativeModule('ExpoAudio') ? require('expo-audio') : null;
type Song = { id: string; title: string; mood: string; seconds: number; url: string };

/** Plays the live's song on this phone, in step with the host, while it's on and not muted here. */
export function useLiveSong(stage: LiveStage | undefined, offset: number, isMutedHere = false) {
  const player = useRef<{ url: string; player: import('expo-audio').AudioPlayer } | null>(null);
  const url = stage?.song?.url;
  // A new song: a new player. It's removed when the song changes or the live screen closes.
  useEffect(() => {
    if (!url || !audio || !serverURL) return;
    let one: import('expo-audio').AudioPlayer | undefined;
    try { one = audio.createAudioPlayer({ uri: `${serverURL}${url}` }); one.loop = true; player.current = { url, player: one }; } catch { /* no song, the live goes on */ }
    return () => { try { one?.pause(); one?.remove(); } catch { /* gone */ } if (player.current?.url === url) player.current = null; };
  }, [url]);
  // On, off, volume and keeping in step: looked at on every change from the host.
  useEffect(() => {
    const now = player.current;
    if (!now || !stage || now.url !== stage.song?.url) return;
    try {
      if (!stage.isOn || isMutedHere) { now.player.pause(); return; }
      stopSong();
      now.player.volume = stage.volume;
      const at = songPosition(stage, Date.now(), offset);
      if (!now.player.playing || Math.abs(now.player.currentTime - at) > 1.5) void now.player.seekTo(at);
      if (!now.player.playing) now.player.play();
    } catch { /* tried again at the next change */ }
  }, [stage, offset, isMutedHere]);
}

/** The live's song and filter, asked for every 3 seconds, with how far this phone's clock is from the server's. */
export function useStage(hostId: string) {
  const [stage, setStage] = useState<LiveStage>();
  const [offset, setOffset] = useState(0);
  useEffect(() => {
    let isDone = false;
    const look = async () => {
      const askedAt = Date.now();
      try {
        const response = await talkFetch(`live/stage/${encodeURIComponent(hostId)}`);
        if (!response.ok || isDone) return;
        const answer = (await response.json()) as { stage: LiveStage };
        setOffset(clockOffset(answer.stage.now, askedAt, Date.now()));
        setStage((before) => (JSON.stringify({ ...before, now: 0 }) === JSON.stringify({ ...answer.stage, now: 0 }) ? before : answer.stage));
      } catch { /* asked again soon */ }
    };
    void look();
    const timer = setInterval(() => void look(), 3000);
    return () => { isDone = true; clearInterval(timer); };
  }, [hostId]);
  return { stage, offset };
}

/** The filter, drawn over the video. Nothing for None. */
export function FilterLayer({ filter }: { filter?: LiveFilter }) {
  const look = liveFilters.find((one) => one.id === filter);
  if (!look || look.id === 'none') return null;
  return <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: look.tint, mixBlendMode: look.blend }]} />;
}

function SideButton({ icon, label, isOn, onPress }: { icon: IconName; label: string; isOn?: boolean; onPress: () => void }) {
  return (
    <Pressable role="button" accessibilityLabel={label} hitSlop={6} onPress={() => { void Haptics.selectionAsync(); onPress(); }}
      style={({ pressed }) => [styles.center, { width: 44, height: 44, borderRadius: 22, backgroundColor: isOn ? '#8E7CFFE6' : pressed ? '#00000099' : '#00000073', borderWidth: StyleSheet.hairlineWidth, borderColor: '#FFFFFF40' }]}>
      <Icon name={icon} size={19} color={color.white} />
    </Pressable>
  );
}

/**
 * The host's song and filter controls: a music button and a filter button down the side, the song card (on/off and
 * volume) under the top bar, and the sheets to pick a song or a filter. Every change goes to the server at once.
 */
export function HostStage() {
  const top = useSafeAreaInsets().top + 58;
  const [stage, setStage] = useState<LiveStage>();
  const [offset, setOffset] = useState(0);
  const [sheet, setSheet] = useState<'songs' | 'filters'>();
  const [problem, setProblem] = useState<string>();
  const volumeTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useLiveSong(stage, offset);
  const send = async (change: Partial<{ song: string | null; isOn: boolean; volume: number; filter: LiveFilter }>) => {
    const askedAt = Date.now();
    try {
      const response = await talkFetch('live/stage', { method: 'POST', body: JSON.stringify(change) });
      const answer = (await response.json()) as { stage?: LiveStage; error?: string };
      if (!answer.stage) { setProblem(answer.error ?? t('Something went wrong. Try again.')); return; }
      setProblem(undefined);
      setOffset(clockOffset(answer.stage.now, askedAt, Date.now()));
      setStage(answer.stage);
    } catch { setProblem(t('Something went wrong. Try again.')); }
  };
  const changeVolume = (volume: number) => {
    setStage((before) => before && { ...before, volume });
    clearTimeout(volumeTimer.current);
    volumeTimer.current = setTimeout(() => void send({ volume }), 300);
  };
  useEffect(() => () => clearTimeout(volumeTimer.current), []);
  const isFiltered = !!stage && stage.filter !== 'none';
  return (
    <>
      <FilterLayer filter={stage?.filter} />
      <View pointerEvents="box-none" style={{ position: 'absolute', right: 14, top, gap: 12 }}>
        <SideButton icon="music" label={t('Add a song')} isOn={!!stage?.isOn} onPress={() => setSheet('songs')} />
        <SideButton icon="sparkle" label={t('Filters')} isOn={isFiltered} onPress={() => setSheet('filters')} />
      </View>
      {!!stage?.song && (
        <View style={{ position: 'absolute', left: 14, right: 72, top, gap: 4, paddingTop: 10, paddingBottom: 4, borderRadius: 20, backgroundColor: '#1C1C1EE6', borderWidth: 1, borderColor: '#8E7CFF80' }}>
          <View style={[styles.row, { gap: 10, paddingHorizontal: 12 }]}>
            <View style={[styles.center, { width: 36, height: 36, borderRadius: 11, backgroundColor: '#8E7CFF59' }]}><Icon name="music" size={17} color="#C9BFFF" /></View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <T bold size={14} numberOfLines={1}>{stage.song.title}</T>
              <T size={11} tone={color.muted} numberOfLines={1}>{stage.isOn ? t('Playing for everyone') : t('Off')}</T>
            </View>
            <Switch value={stage.isOn} onValueChange={(isOn) => { void Haptics.selectionAsync(); setStage({ ...stage, isOn }); void send({ isOn }); }} accessibilityLabel={t('Song on or off')} />
          </View>
          <Slider label={t('Volume')} value={stage.volume} low={0} high={1} change={(value) => changeVolume(value)} />
        </View>
      )}
      {!!problem && <T size={12} tone="#FF6961" style={{ position: 'absolute', left: 14, top: top + (stage?.song ? 112 : 0), maxWidth: 240 }}>{problem}</T>}
      {sheet === 'songs' && <SongSheet picked={stage?.song?.id} close={() => setSheet(undefined)} pick={(id) => void send(id ? { song: id, isOn: true } : { song: null, isOn: false })} />}
      {sheet === 'filters' && (
        <SwipeSheet close={() => setSheet(undefined)} style={{ paddingBottom: 34 }} header={<T bold size={18} style={{ paddingHorizontal: 18, paddingVertical: 12 }}>{t('Filters')}</T>}>
          <View style={[styles.row, { justifyContent: 'space-around', paddingHorizontal: 10 }]}>
            {liveFilters.map((one) => {
              const isOn = (stage?.filter ?? 'none') === one.id;
              return (
                <Pressable key={one.id} role="button" aria-selected={isOn} accessibilityLabel={t(one.name)} onPress={() => { void Haptics.selectionAsync(); setStage((before) => before && { ...before, filter: one.id }); void send({ filter: one.id }); }}
                  style={{ alignItems: 'center', gap: 8 }}>
                  <View style={{ width: 58, height: 58, borderRadius: 29, overflow: 'hidden', borderWidth: 3, borderColor: isOn ? color.white : 'transparent', backgroundColor: '#5A6B7D' }}>
                    <View style={[StyleSheet.absoluteFill, { backgroundColor: one.id === 'mono' ? '#8A8A8A' : one.tint }]} />
                  </View>
                  <T bold={isOn} size={13} tone={isOn ? color.white : color.soft}>{t(one.name)}</T>
                </Pressable>
              );
            })}
          </View>
        </SwipeSheet>
      )}
    </>
  );
}

/** Huddle's free-to-use songs: tap one and it plays for everyone; tap it again to take it off. */
function SongSheet({ picked, pick, close }: { picked?: string; pick: (id: string | null) => void; close: () => void }) {
  const [songs, setSongs] = useState<Song[]>();
  const [problem, setProblem] = useState<string>();
  useEffect(() => {
    let isDone = false;
    void (async () => {
      try {
        const answer = (await (await talkFetch('live/music')).json()) as { songs?: Song[] };
        if (!isDone) setSongs(answer.songs ?? []);
      } catch { if (!isDone) setProblem(t('Couldn’t load songs. Try again.')); }
    })();
    return () => { isDone = true; };
  }, []);
  const length = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.round(seconds % 60)).padStart(2, '0')}`;
  return (
    <SwipeSheet close={close} style={{ height: '65%' }} header={
      <View style={{ gap: 3, paddingHorizontal: 18, paddingTop: 6, paddingBottom: 10 }}>
        <T bold size={18}>{t('Add a song')}</T>
        <T size={12} tone={color.muted}>{t('Free-to-use music. Tap a song and it plays for everyone watching.')}</T>
      </View>
    }>
      {!!problem && <T size={13} tone="#FF6961" style={{ paddingHorizontal: 18 }}>{problem}</T>}
      <FlatList data={songs ?? []} keyExtractor={(one) => one.id} contentContainerStyle={{ paddingHorizontal: 14, paddingBottom: 30, gap: 8 }}
        ListEmptyComponent={songs ? <T size={14} tone={color.muted} style={{ textAlign: 'center', paddingVertical: 24 }}>{t('No songs yet.')}</T> : undefined}
        renderItem={({ item, index }) => {
          const isOn = item.id === picked;
          const tint = ['#8E7CFF', '#FF7AC6', '#4FD1C5', '#5E9EFF', '#F5C451'][index % 5]!;
          return (
            <Pressable role="button" aria-selected={isOn} onPress={() => { void Haptics.selectionAsync(); pick(isOn ? null : item.id); close(); }}
              style={({ pressed }) => [styles.row, { gap: 12, padding: 10, borderRadius: 16, borderWidth: isOn ? 1 : 0, borderColor: '#8E7CFF', backgroundColor: isOn ? '#8E7CFF38' : pressed ? '#3A3A3C' : '#2C2C2E' }]}>
              <View style={[styles.center, { width: 42, height: 42, borderRadius: 12, backgroundColor: `${tint}59` }]}><Icon name={isOn ? 'pause' : 'play'} size={17} color={color.white} /></View>
              <View style={{ flex: 1 }}>
                <T bold size={15}>{item.title}</T>
                <T size={12} tone={color.muted}>{t(item.mood)} · {length(item.seconds)}</T>
              </View>
              {isOn && <T bold size={12} tone="#C9BFFF">{t('Playing')}</T>}
            </Pressable>
          );
        }} />
    </SwipeSheet>
  );
}

/** For viewers: what's playing, with a speaker to hear the live without the song on this phone. */
export function SongChip({ stage, isMuted, toggle }: { stage?: LiveStage; isMuted: boolean; toggle: () => void }) {
  if (!stage?.song || !stage.isOn) return null;
  return (
    <Pressable role="button" accessibilityLabel={isMuted ? t('Play the song') : t('Mute the song')} onPress={() => { void Haptics.selectionAsync(); toggle(); }}
      style={[styles.row, { gap: 6, alignSelf: 'flex-start', height: 30, paddingHorizontal: 12, borderRadius: 15, backgroundColor: '#00000073', borderWidth: StyleSheet.hairlineWidth, borderColor: '#FFFFFF40' }]}>
      <Icon name="music" size={13} color={color.white} />
      <T bold size={12} numberOfLines={1} style={{ maxWidth: 160 }}>{stage.song.title}</T>
      <Icon name={isMuted ? 'speakerOff' : 'speaker'} size={13} color={color.white} />
    </Pressable>
  );
}
