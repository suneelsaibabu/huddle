// Songs and filters on a live. The host picks a song from Huddle's own free-to-use library, turns it on or off and sets
// how loud it is, and picks a filter. Each phone, the host's and every viewer's, plays the song itself at the same
// place in it and draws the filter over the video, so the song stays clear and the host's voice isn't covered.
import * as Haptics from 'expo-haptics';
import { requireOptionalNativeModule } from 'expo-modules-core';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Dimensions, FlatList, PanResponder, Pressable, ScrollView, StyleSheet, Switch, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { t } from '../core/language.ts';
import { clockOffset, liveFilters, nowPlaying, type LiveFilter, type LiveStage } from '../core/liveStage.ts';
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

/** Moves a player's volume to `target` over about a third of a second, so louder or softer is smooth, not a jump. */
const ramps = new WeakMap<object, ReturnType<typeof setInterval>>();
function rampTo(player: import('expo-audio').AudioPlayer, target: number) {
  clearInterval(ramps.get(player));
  const step = () => {
    try {
      const gap = target - player.volume;
      if (Math.abs(gap) < 0.02) { player.volume = target; clearInterval(ramps.get(player)); return; }
      player.volume = player.volume + gap * 0.35;
    } catch { clearInterval(ramps.get(player)); }
  };
  ramps.set(player, setInterval(step, 30));
  step();
}

/** The host's song playing now, looked at every second, so the next one starts when one ends. */
export function useNowPlaying(stage: LiveStage | undefined, offset: number) {
  const [tick, setTick] = useState(0);
  const count = stage?.playlist?.length ?? 0;
  useEffect(() => {
    if (count < 2) return;
    const timer = setInterval(() => setTick((before) => before + 1), 1000);
    return () => clearInterval(timer);
  }, [count]);
  return useMemo(() => (stage ? nowPlaying(stage, phoneClock(), offset) : undefined), [stage, offset, tick]); // eslint-disable-line react-hooks/exhaustive-deps
}
const phoneClock = () => Date.now();

/** Plays the live's songs on this phone, one after another, in step with the host, while on and not muted here. */
export function useLiveSong(stage: LiveStage | undefined, offset: number, isMutedHere = false) {
  const player = useRef<{ url: string; player: import('expo-audio').AudioPlayer } | null>(null);
  const playing = useNowPlaying(stage, offset);
  const url = playing?.song?.url;
  const isOneSong = (playing?.count ?? 0) < 2;
  // A new song: a new player. It's removed when the song changes or the live screen closes.
  useEffect(() => {
    if (!url || !audio || !serverURL) return;
    let one: import('expo-audio').AudioPlayer | undefined;
    try { one = audio.createAudioPlayer({ uri: `${serverURL}${url}` }); one.loop = isOneSong; player.current = { url, player: one }; } catch { /* no song, the live goes on */ }
    return () => { try { one?.pause(); one?.remove(); } catch { /* gone */ } if (player.current?.url === url) player.current = null; };
  }, [url, isOneSong]);
  // On, off, volume and keeping in step: looked at on every change from the host.
  useEffect(() => {
    const now = player.current;
    if (!now || !stage || !playing?.song || now.url !== playing.song.url) return;
    try {
      if (!stage.isOn || isMutedHere) { now.player.pause(); return; }
      stopSong();
      rampTo(now.player, stage.volume);
      const at = nowPlaying(stage, phoneClock(), offset).at;
      if (!now.player.playing || Math.abs(now.player.currentTime - at) > 1.5) void now.player.seekTo(at);
      if (!now.player.playing) now.player.play();
    } catch { /* tried again at the next change */ }
  }, [stage, offset, isMutedHere, url]); // eslint-disable-line react-hooks/exhaustive-deps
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
  const volumeNow = useRef<number | undefined>(undefined);
  const [isSmall, setSmall] = useState(false);
  useLiveSong(stage, offset);
  const playing = useNowPlaying(stage, offset);
  const songs = stage?.playlist?.length ? stage.playlist : stage?.song ? [stage.song] : [];
  // Like WhatsApp's video-call window: drag the song card by its top row anywhere on the screen. Push it past the left or
  // right edge and it tucks away there, leaving a small arrow; tap or pull the arrow to bring it back.
  // Tap the little bar at its bottom to shrink it to a small tab at the top instead.
  const cardWidth = Math.min(Dimensions.get('window').width - 100, 300);
  const [place] = useState(() => new Animated.ValueXY({ x: 0, y: 0 }));
  const [tucked, setTucked] = useState<'left' | 'right'>();
  const [tuckedY, setTuckedY] = useState(0);
  const lastY = useRef(0);
  const showCard = () => { void Haptics.selectionAsync(); setTucked(undefined); Animated.spring(place, { toValue: { x: 0, y: lastY.current }, useNativeDriver: true, speed: 18, bounciness: 5 }).start(); };
  // eslint-disable-next-line react-hooks/refs -- the card's last height is read only inside the drag, never while drawing
  const [swipe] = useState(() => {
    let from = { x: 0, y: 0 };
    return PanResponder.create({
      // Any drag that starts on the top row moves the card, before the switch can take it.
      onStartShouldSetPanResponder: () => false,
      onMoveShouldSetPanResponderCapture: (_event, move) => Math.abs(move.dx) > 6 || Math.abs(move.dy) > 6,
      onPanResponderGrant: () => { place.stopAnimation((now) => { from = now; }); },
      onPanResponderMove: (_event, move) => place.setValue({ x: from.x + move.dx, y: from.y + move.dy }),
      onPanResponderTerminationRequest: () => false,
      onPanResponderRelease: (_event, move) => {
        const screen = Dimensions.get('window');
        const width = Math.min(screen.width - 100, 300);
        const x = from.x + move.dx, y = Math.min(Math.max(from.y + move.dy, -40), screen.height - 380);
        lastY.current = y;
        const left = 14 + x;
        // Mostly off an edge, or flung at it: tuck it away on that side.
        const side = left + width * 0.45 < 0 || move.vx < -1.2 ? 'left' : left + width * 0.55 > screen.width || move.vx > 1.2 ? 'right' : undefined;
        if (side) {
          void Haptics.selectionAsync();
          setTucked(side); setTuckedY(y);
          Animated.spring(place, { toValue: { x: side === 'left' ? -(width + 20) : screen.width - 14 + 6, y }, useNativeDriver: true, speed: 18, bounciness: 2 }).start();
          return;
        }
        Animated.spring(place, { toValue: { x: Math.min(Math.max(x, -6), screen.width - width - 20), y }, useNativeDriver: true, speed: 20, bounciness: 4 }).start();
      },
    });
  });
  // Pulling the arrow back onto the screen brings the card out too.
  // eslint-disable-next-line react-hooks/refs -- runs only when the arrow is let go
  const [pullOut] = useState(() => PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onPanResponderRelease: () => showCard(),
  }));
  const [pullDown] = useState(() => PanResponder.create({
    onMoveShouldSetPanResponder: (_event, move) => move.dy > 8,
    onPanResponderRelease: (_event, move) => { if (move.dy > 16) { void Haptics.selectionAsync(); setSmall(false); } },
  }));
  const send = async (change: Partial<{ song: string | null; songs: string[]; isOn: boolean; volume: number; filter: LiveFilter }>) => {
    const askedAt = Date.now();
    try {
      const response = await talkFetch('live/stage', { method: 'POST', body: JSON.stringify(change) });
      const answer = (await response.json()) as { stage?: LiveStage; error?: string };
      if (!answer.stage) { setProblem(answer.error ?? t('Something went wrong. Try again.')); return; }
      setProblem(undefined);
      setOffset(clockOffset(answer.stage.now, askedAt, Date.now()));
      setStage(volumeNow.current === undefined ? answer.stage : { ...answer.stage, volume: volumeNow.current });
    } catch { setProblem(t('Something went wrong. Try again.')); }
  };
  const changeVolume = (volume: number) => {
    volumeNow.current = volume;
    setStage((before) => before && { ...before, volume });
    clearTimeout(volumeTimer.current);
    volumeTimer.current = setTimeout(() => { void send({ volume }).finally(() => { if (volumeNow.current === volume) volumeNow.current = undefined; }); }, 300);
  };
  useEffect(() => () => clearTimeout(volumeTimer.current), []);
  const isFiltered = !!stage && stage.filter !== 'none';
  return (
    <>
      <FilterLayer filter={stage?.filter} />
      <View pointerEvents="box-none" style={{ position: 'absolute', right: 14, top: Math.max(top, 130) + 52, gap: 12 }}>
        <SideButton icon="music" label={t('Add a song')} isOn={!!stage?.isOn} onPress={() => setSheet('songs')} />
        <SideButton icon="sparkle" label={t('Filters')} isOn={isFiltered} onPress={() => setSheet('filters')} />
      </View>
      {!!stage?.song && isSmall && (
        <View {...pullDown.panHandlers} style={{ position: 'absolute', left: 14, top }}>
          <Pressable role="button" accessibilityLabel={t('Show the song')} onPress={() => { void Haptics.selectionAsync(); setSmall(false); }}
            style={[styles.row, { gap: 6, height: 30, paddingHorizontal: 12, borderRadius: 15, backgroundColor: '#1C1C1EE6', borderWidth: 1, borderColor: '#8E7CFF80' }]}>
            <Icon name="music" size={13} color="#C9BFFF" />
            <T bold size={12} numberOfLines={1} style={{ maxWidth: 150 }}>{playing?.song?.title ?? stage.song.title}</T>
            <Icon name="down" size={12} color={color.soft} />
          </Pressable>
        </View>
      )}
      {!!stage?.song && !isSmall && (
        <Animated.View style={{ transform: place.getTranslateTransform(), position: 'absolute', left: 14, width: cardWidth, top, gap: 4, paddingTop: 10, paddingBottom: 4, borderRadius: 20, backgroundColor: '#1C1C1EE6', borderWidth: 1, borderColor: '#8E7CFF80' }}>
          <View {...swipe.panHandlers} style={[styles.row, { gap: 10, paddingHorizontal: 12 }]}>
            <View style={[styles.center, { width: 36, height: 36, borderRadius: 11, backgroundColor: '#8E7CFF59' }]}><Icon name="music" size={17} color="#C9BFFF" /></View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <T bold size={14} numberOfLines={1}>{playing?.song?.title ?? stage.song.title}</T>
              <T size={11} tone={color.muted} numberOfLines={1}>{!stage.isOn ? t('Off') : songs.length > 1 ? t('Song {n} of {count} · plays for everyone', { n: String((playing?.index ?? 0) + 1), count: String(songs.length) }) : t('Playing for everyone')}</T>
            </View>
            <Switch value={stage.isOn} onValueChange={(isOn) => { void Haptics.selectionAsync(); setStage({ ...stage, isOn }); void send({ isOn }); }} accessibilityLabel={t('Song on or off')} />
          </View>
          <Slider label={t('Volume')} value={stage.volume} low={0} high={1} change={(value) => changeVolume(value)} />
          {/* The songs in order, the one playing lit; Edit changes them. */}
          <View style={[styles.row, { gap: 6, paddingHorizontal: 12, paddingTop: 2 }]}>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flex: 1 }} contentContainerStyle={{ gap: 6 }}>
              {songs.map((one, index) => {
                const isNow = index === (playing?.index ?? 0);
                return (
                  <View key={one.id} style={[styles.row, { gap: 4, height: 26, paddingHorizontal: 9, borderRadius: 13, backgroundColor: isNow ? '#8E7CFF59' : '#FFFFFF14' }]}>
                    <T bold size={11} tone={isNow ? color.white : color.soft}>{index + 1}. {one.title}</T>
                  </View>
                );
              })}
            </ScrollView>
            <Pressable role="button" accessibilityLabel={t('Edit songs')} hitSlop={6} onPress={() => setSheet('songs')}
              style={({ pressed }) => [styles.row, { gap: 4, height: 26, paddingHorizontal: 10, borderRadius: 13, backgroundColor: pressed ? '#FFFFFF33' : '#FFFFFF1F' }]}>
              <Icon name="compose" size={12} color={color.white} />
              <T bold size={11}>{t('Edit')}</T>
            </Pressable>
          </View>
          <Pressable role="button" accessibilityLabel={t('Hide the song card')} hitSlop={6} onPress={() => { void Haptics.selectionAsync(); setSmall(true); }} style={{ alignItems: 'center', paddingBottom: 4 }}>
            <View style={{ width: 36, height: 4, borderRadius: 2, backgroundColor: '#FFFFFF40' }} />
          </Pressable>
        </Animated.View>
      )}
      {!!stage?.song && !isSmall && tucked && (
        <View {...pullOut.panHandlers} accessible role="button" accessibilityLabel={t('Show the song')}
          style={[styles.center, { position: 'absolute', [tucked]: 0, top: top + tuckedY + 30, width: 30, height: 64, backgroundColor: '#1C1C1EE6', borderColor: '#8E7CFF80', borderWidth: 1,
            ...(tucked === 'left' ? { borderTopRightRadius: 16, borderBottomRightRadius: 16, borderLeftWidth: 0 } : { borderTopLeftRadius: 16, borderBottomLeftRadius: 16, borderRightWidth: 0 }) }]}>
          <Icon name={tucked === 'left' ? 'forward' : 'back'} size={16} color="#C9BFFF" />
          <Icon name="music" size={12} color="#C9BFFF" />
        </View>
      )}
      {!!problem && <T size={12} tone="#FF6961" style={{ position: 'absolute', left: 14, top: top + (stage?.song ? 112 : 0), maxWidth: 240 }}>{problem}</T>}
      {sheet === 'songs' && <SongSheet picked={songs.map((one) => one.id)} close={() => setSheet(undefined)} pick={(ids) => void send(ids.length ? { songs: ids, isOn: true } : { songs: [], isOn: false })} />}
      {sheet === 'filters' && (
        <SwipeSheet close={() => setSheet(undefined)} style={{ paddingBottom: 34 }} header={<T bold size={18} style={{ paddingHorizontal: 18, paddingVertical: 12 }}>{t('Filters')}</T>}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 14, paddingHorizontal: 18 }}>
            {liveFilters.map((one) => {
              const isOn = (stage?.filter ?? 'none') === one.id;
              return (
                <Pressable key={one.id} role="button" aria-selected={isOn} accessibilityLabel={t(one.name)} onPress={() => { void Haptics.selectionAsync(); setStage((before) => before && { ...before, filter: one.id }); void send({ filter: one.id }); }}
                  style={{ alignItems: 'center', gap: 8, width: 66 }}>
                  <View style={{ width: 58, height: 58, borderRadius: 29, overflow: 'hidden', borderWidth: 3, borderColor: isOn ? color.white : 'transparent', backgroundColor: '#5A6B7D' }}>
                    <View style={[StyleSheet.absoluteFill, { backgroundColor: one.blend === 'saturation' ? '#8A8A8A' : one.tint }]} />
                  </View>
                  <T bold={isOn} size={12} numberOfLines={1} tone={isOn ? color.white : color.soft}>{t(one.name)}</T>
                </Pressable>
              );
            })}
          </ScrollView>
        </SwipeSheet>
      )}
    </>
  );
}

/** The most songs a host can line up: they play one after another, then round again. */
const mostSongs = 4;

/**
 * Huddle's free-to-use songs: tap up to 4, in the order they should play (each shows its number), then Play. They go
 * round and round until changed. Opening it again shows the songs playing now, to add, take off or reorder by tapping.
 */
function SongSheet({ picked, pick, close }: { picked: string[]; pick: (ids: string[]) => void; close: () => void }) {
  const [songs, setSongs] = useState<Song[]>();
  const [problem, setProblem] = useState<string>();
  const [chosen, setChosen] = useState<string[]>(picked);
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
  const toggle = (id: string) => {
    void Haptics.selectionAsync();
    setProblem(undefined);
    setChosen((before) => {
      if (before.includes(id)) return before.filter((one) => one !== id);
      if (before.length >= mostSongs) { setProblem(t('Up to {count} songs. Take one off to add another.', { count: String(mostSongs) })); return before; }
      return [...before, id];
    });
  };
  const isSame = chosen.join(',') === picked.join(',');
  return (
    <SwipeSheet close={close} style={{ height: '70%' }} header={
      <View style={{ gap: 3, paddingHorizontal: 18, paddingTop: 6, paddingBottom: 10 }}>
        <T bold size={18}>{picked.length ? t('Edit songs') : t('Add songs')}</T>
        <T size={12} tone={color.muted}>{t('Pick up to {count}, in the order to play. They play one after another, then start again.', { count: String(mostSongs) })}</T>
      </View>
    }>
      {!!problem && <T size={13} tone="#FF6961" style={{ paddingHorizontal: 18, paddingBottom: 6 }}>{problem}</T>}
      <FlatList data={songs ?? []} keyExtractor={(one) => one.id} style={{ flex: 1 }} contentContainerStyle={{ paddingHorizontal: 14, paddingBottom: 12, gap: 8 }}
        ListEmptyComponent={songs ? <T size={14} tone={color.muted} style={{ textAlign: 'center', paddingVertical: 24 }}>{t('No songs yet.')}</T> : undefined}
        renderItem={({ item, index }) => {
          const place = chosen.indexOf(item.id);
          const isOn = place >= 0;
          const tint = ['#8E7CFF', '#FF7AC6', '#4FD1C5', '#5E9EFF', '#F5C451'][index % 5]!;
          return (
            <Pressable role="checkbox" aria-checked={isOn} onPress={() => toggle(item.id)}
              style={({ pressed }) => [styles.row, { gap: 12, padding: 10, borderRadius: 16, borderWidth: isOn ? 1 : 0, borderColor: '#8E7CFF', backgroundColor: isOn ? '#8E7CFF38' : pressed ? '#3A3A3C' : '#2C2C2E' }]}>
              <View style={[styles.center, { width: 42, height: 42, borderRadius: 12, backgroundColor: `${tint}59` }]}><Icon name="music" size={17} color={color.white} /></View>
              <View style={{ flex: 1 }}>
                <T bold size={15}>{item.title}</T>
                <T size={12} tone={color.muted}>{t(item.mood)} · {length(item.seconds)}</T>
              </View>
              <View style={[styles.center, { width: 28, height: 28, borderRadius: 14, backgroundColor: isOn ? '#F5F5F7' : 'transparent', borderWidth: isOn ? 0 : 1.5, borderColor: '#FFFFFF4D' }]}>
                {isOn && <T bold size={14} tone="#000000">{place + 1}</T>}
              </View>
            </Pressable>
          );
        }} />
      <View style={[styles.row, { gap: 10, paddingHorizontal: 14, paddingTop: 8, paddingBottom: 30 }]}>
        {picked.length > 0 && (
          <Pressable role="button" onPress={() => { void Haptics.selectionAsync(); pick([]); close(); }}
            style={({ pressed }) => [styles.center, { height: 50, paddingHorizontal: 18, borderRadius: 25, borderWidth: 1, borderColor: '#FFFFFF33', backgroundColor: pressed ? '#262628' : 'transparent' }]}>
            <T bold size={15}>{t('Stop music')}</T>
          </Pressable>
        )}
        <Pressable role="button" disabled={!chosen.length || isSame} onPress={() => { void Haptics.selectionAsync(); pick(chosen); close(); }}
          style={({ pressed }) => [styles.row, styles.center, { flex: 1, gap: 8, height: 50, borderRadius: 25, backgroundColor: pressed ? '#C7C7CC' : '#F5F5F7', opacity: !chosen.length || isSame ? 0.45 : 1 }]}>
          <Icon name="play" size={15} color="#000000" />
          <T bold size={16} tone="#000000">{chosen.length > 1 ? t('Play {count} songs', { count: String(chosen.length) }) : t('Play')}</T>
        </Pressable>
      </View>
    </SwipeSheet>
  );
}

/**
 * Something small that floats over a live and can be dragged anywhere, such as the song a viewer hears. Pushed past the
 * left or right edge it tucks away, leaving a small arrow with a music note; tapping the arrow brings it back. Taps on
 * it still work: only a drag moves it.
 */
export function EdgeDrag({ children, width, left, top }: { children: React.ReactNode; /** About how wide it is. */ width: number; left: number; top: number }) {
  const [place] = useState(() => new Animated.ValueXY({ x: 0, y: 0 }));
  const [tucked, setTucked] = useState<'left' | 'right'>();
  const [tuckedY, setTuckedY] = useState(0);
  const [at] = useState(() => ({ y: 0 }));
  const [drag] = useState(() => {
    let from = { x: 0, y: 0 };
    return PanResponder.create({
      onMoveShouldSetPanResponderCapture: (_event, move) => Math.abs(move.dx) > 6 || Math.abs(move.dy) > 6,
      onPanResponderGrant: () => { place.stopAnimation((now) => { from = now; }); },
      onPanResponderMove: (_event, move) => place.setValue({ x: from.x + move.dx, y: from.y + move.dy }),
      onPanResponderTerminationRequest: () => false,
      onPanResponderRelease: (_event, move) => {
        const screen = Dimensions.get('window');
        const x = from.x + move.dx, y = Math.min(Math.max(from.y + move.dy, -top + 40), screen.height - top - 260);
        at.y = y;
        const edge = left + x;
        const side = edge + width * 0.45 < 0 || move.vx < -1.2 ? 'left' : edge + width * 0.55 > screen.width || move.vx > 1.2 ? 'right' : undefined;
        if (side) {
          void Haptics.selectionAsync();
          setTucked(side); setTuckedY(y);
          Animated.spring(place, { toValue: { x: side === 'left' ? -(left + width + 10) : screen.width - left + 10, y }, useNativeDriver: true, speed: 18, bounciness: 2 }).start();
          return;
        }
        Animated.spring(place, { toValue: { x: Math.min(Math.max(x, -left + 6), screen.width - left - width - 6), y }, useNativeDriver: true, speed: 20, bounciness: 4 }).start();
      },
    });
  });
  const bringBack = () => { void Haptics.selectionAsync(); setTucked(undefined); Animated.spring(place, { toValue: { x: 0, y: at.y }, useNativeDriver: true, speed: 18, bounciness: 5 }).start(); };
  return (
    <>
      <Animated.View {...drag.panHandlers} style={{ position: 'absolute', left, top, transform: place.getTranslateTransform() }}>{children}</Animated.View>
      {tucked && (
        <Pressable role="button" accessibilityLabel={t('Show the song')} onPress={bringBack} hitSlop={8}
          style={[styles.center, { position: 'absolute', [tucked]: 0, top: top + tuckedY - 14, width: 28, height: 58, backgroundColor: '#1C1C1EE6', borderColor: '#C9BFFF', borderWidth: 1,
            ...(tucked === 'left' ? { borderTopRightRadius: 14, borderBottomRightRadius: 14, borderLeftWidth: 0 } : { borderTopLeftRadius: 14, borderBottomLeftRadius: 14, borderRightWidth: 0 }) }]}>
          <Icon name={tucked === 'left' ? 'forward' : 'back'} size={14} color="#C9BFFF" />
          <Icon name="music" size={11} color="#C9BFFF" />
        </Pressable>
      )}
    </>
  );
}

/** For viewers: what's playing, with a speaker to hear the live without the song on this phone. */
export function SongChip({ stage, offset = 0, isMuted, toggle }: { stage?: LiveStage; offset?: number; isMuted: boolean; toggle: () => void }) {
  const playing = useNowPlaying(stage, offset);
  if (!stage?.song || !stage.isOn) return null;
  return (
    <Pressable role="button" accessibilityLabel={isMuted ? t('Play the song') : t('Mute the song')} onPress={() => { void Haptics.selectionAsync(); toggle(); }}
      // Bright, so the song playing is easy to see over any video: tap it to mute it on this phone.
      style={[styles.row, { gap: 7, alignSelf: 'flex-start', height: 34, paddingHorizontal: 13, borderRadius: 17, backgroundColor: '#000000A6', borderWidth: 1, borderColor: '#C9BFFF' }]}>
      <Icon name="music" size={15} color="#C9BFFF" />
      <T bold size={14} tone="#FFFFFF" numberOfLines={1} style={{ maxWidth: 170, textShadowColor: '#000000', textShadowRadius: 3 }}>{playing?.song?.title ?? stage.song.title}</T>
      <Icon name={isMuted ? 'speakerOff' : 'speaker'} size={15} color="#FFFFFF" />
    </Pressable>
  );
}
