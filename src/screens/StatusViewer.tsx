// Status updates shown full screen, one at a time, as in other chat apps.
// A bar for each update fills up; at the end it moves to the next update, then the next person, and closes after the last.
// Tap the right side for next, the left for back, hold to pause, swipe down to close.
import { useScreenSize } from '../ui/screenSize.ts';
import { useEventListener } from 'expo';
import { useVideoPlayer } from 'expo-video';
import { PlayingVideo, useTrim } from './NewStatus.tsx';
import { StatusBackdrop, glowOn, inkOn } from '../ui/statusBackgrounds.tsx';
import { useEffect, useRef, useState } from 'react';
import * as Haptics from 'expo-haptics';
import { Animated, Dimensions, Easing, Image, Linking, PanResponder, Pressable, StyleSheet, Text, View } from 'react-native';
import { Modal } from '../ui/Modal.tsx';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { t } from '../core/language.ts';
import { statusVideoSeconds } from '../core/ads.ts';
import { Icon } from '../ui/icons.tsx';
import { Avatar, Button, PlainButton, T, styles } from '../ui/kit.tsx';
import { fontStyle } from '../ui/statusFonts.ts';
import { color } from '../ui/theme.ts';
import { app, useApp, type PostCard } from '../appModel.ts';
import { reviewCategories, type ReviewCategory } from '../core/reviews.ts';
import { songStatusMs, tidySong, type Song } from '../core/music.ts';
import { SongLayer } from '../ui/SongSticker.tsx';
import { MusicPicker } from './MusicPicker.tsx';
import { setSongMuted, useSong } from '../ui/songPlayer.ts';
import { tidyAllWords, type PostWords } from '../core/postWords.ts';
import { WordsLayer } from '../ui/PostWords.tsx';
import { MovableWords, type WordsAt } from '../ui/MovableWords.tsx';

export type StoryItem = { id: string; kind: 'text' | 'image' | 'video'; text?: string; uri?: string; /** A video's trim, look and sound. */ edit?: import('../postMedia.ts').VideoEdit; /** A text status's background. */ background?: string; time: string; url?: string; source?: string; card?: PostCard; font?: string; /** A song on it: its preview plays while it shows. */ song?: Song; /** Words on a photo or video, where they were put. */ words?: PostWords[]; /** Where a text status's words were dragged. */ textAt?: WordsAt };
export type StoryPerson = { id: string; name: string; isMe?: boolean; items: StoryItem[] };

/** Photos and words stay this long. Videos play to their end, at most 30 seconds. */
const stillMs = 5000;

type ViewerProps = { people: StoryPerson[]; start: number; close: () => void; /** Deletes one of the person's own updates. */ remove: (id: string) => void; /** Starts the person's own status with a song picked from the song list. */ useSong?: (song: Song) => void };

/** A modal covers the whole phone, notch included, so it measures the phone's own edges rather than the app's. */
export function StatusViewer(props: ViewerProps) {
  return (
    <Modal visible animationType="fade" presentationStyle="fullScreen" statusBarTranslucent onRequestClose={props.close}>
      <SafeAreaProvider><Viewer {...props} /></SafeAreaProvider>
    </Modal>
  );
}

/** Songs muted by a tap stay muted on the next statuses, and the next time Status opens, until tapped again. */
let statusSongsMuted = false;

function Viewer({ people, start, close, remove, useSong: startWith }: ViewerProps) {
  useApp();
  const insets = useSafeAreaInsets();
  const [who, setWho] = useState(start);
  const [index, setIndex] = useState(0);
  const [isPaused, setPaused] = useState(false);
  const [showsMenu, setShowsMenu] = useState(false);
  /** The song list, opened from a status's song: it starts with that song. */
  const [songList, setSongList] = useState<string>();
  const [isMuted, setMuted] = useState(statusSongsMuted);
  // Two fingers zoom in, as in Instagram: the status pauses while zoomed, and springs back when the fingers lift.
  const [isZooming, setZooming] = useState(false);
  const [zoom] = useState(() => ({ scale: new Animated.Value(1), x: new Animated.Value(0), y: new Animated.Value(0), from: { spread: 0, x: 0, y: 0 } }));
  const [pinch] = useState(() => {
    type Touch = { pageX: number; pageY: number };
    const two = (touches: readonly Touch[]) => (touches.length >= 2 ? { spread: Math.hypot(touches[0]!.pageX - touches[1]!.pageX, touches[0]!.pageY - touches[1]!.pageY), x: (touches[0]!.pageX + touches[1]!.pageX) / 2, y: (touches[0]!.pageY + touches[1]!.pageY) / 2 } : undefined);
    const back = () => {
      zoom.from.spread = 0;
      Animated.parallel([zoom.scale, zoom.x, zoom.y].map((value, i) => Animated.spring(value, { toValue: i ? 0 : 1, useNativeDriver: true, friction: 7 }))).start();
      setZooming(false);
    };
    return PanResponder.create({
      onStartShouldSetPanResponderCapture: (e) => e.nativeEvent.touches.length >= 2,
      onMoveShouldSetPanResponderCapture: (e) => e.nativeEvent.touches.length >= 2,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => setZooming(true),
      onPanResponderMove: (e) => {
        const now = two(e.nativeEvent.touches);
        if (!now) return;
        if (!zoom.from.spread) { zoom.from = now; return; }
        const scale = Math.min(4, Math.max(1, now.spread / zoom.from.spread));
        const { width, height } = Dimensions.get('window');
        // It grows from between the fingers, and follows them as they move.
        zoom.scale.setValue(scale);
        zoom.x.setValue(now.x - zoom.from.x + (zoom.from.x - width / 2) * (1 - scale));
        zoom.y.setValue(now.y - zoom.from.y + (zoom.from.y - height / 2) * (1 - scale));
      },
      onPanResponderRelease: back,
      onPanResponderTerminate: back,
    });
  });
  /** The speaker shown for a moment after tapping to mute or unmute. */
  const [mutedNote, setMutedNote] = useState(0);
  useEffect(() => { statusSongsMuted = isMuted; setSongMuted(isMuted); }, [isMuted]);
  // Muting is only for Status: songs elsewhere, such as the song list, play with sound.
  useEffect(() => () => setSongMuted(false), []);
  useEffect(() => { if (!mutedNote) return; const timer = setTimeout(() => setMutedNote(0), 900); return () => clearTimeout(timer); }, [mutedNote]);
  /** A short "Saved" or "Removed" note after tapping the bookmark. */
  const [savedNote, setSavedNote] = useState<string>();
  useEffect(() => { if (!savedNote) return; const timer = setTimeout(() => setSavedNote(undefined), 1500); return () => clearTimeout(timer); }, [savedNote]);
  const person = people[who];
  const item = person?.items[Math.min(index, person.items.length - 1)];

  const next = () => {
    if (!person) return close();
    if (index < person.items.length - 1) return setIndex(index + 1);
    if (who < people.length - 1) { setWho(who + 1); setIndex(0); return; }
    close();
  };
  const back = () => {
    if (index > 0) return setIndex(index - 1);
    if (who > 0) { setWho(who - 1); setIndex(people[who - 1].items.length - 1); }
  };

  // People without updates leave the list, so after deleting your last one the next person is already in your place.
  const removed = () => {
    const isLast = person.items.length === 1;
    remove(item.id);
    if (isLast) { setIndex(0); if (who >= people.length - 1) close(); } else if (index === person.items.length - 1) setIndex(index - 1);
  };

  // Everyone's updates are gone, such as after deleting the last one.
  useEffect(() => { if (!person || !item) close(); }, [person, item]);

  // Sideways goes to the next or previous person, as in other apps; down closes.
  // A light tick on each new person, the same as Business cards' dots.
  const tick = () => { void Haptics.selectionAsync().catch(() => {}); };
  const nextPerson = () => { if (who < people.length - 1) { tick(); setWho(who + 1); setIndex(0); } else close(); };
  const backPerson = () => { if (who > 0) { tick(); setWho(who - 1); setIndex(0); } };
  const latest = useRef({ nextPerson, backPerson, close });
  useEffect(() => { latest.current = { nextPerson, backPerson, close }; });
  const [swipe] = useState(() => PanResponder.create({
    onMoveShouldSetPanResponder: (event, { dy, dx }) => event.nativeEvent.touches.length < 2 && ((dy > 12 && Math.abs(dy) > Math.abs(dx)) || (Math.abs(dx) > 14 && Math.abs(dx) > Math.abs(dy) * 1.5)),
    onPanResponderRelease: (_event, { dx, dy, vx }) => {
      if (Math.abs(dx) > Math.abs(dy)) {
        if (dx < -60 || vx < -0.5) latest.current.nextPerson();
        else if (dx > 60 || vx > 0.5) latest.current.backPerson();
      } else if (dy > 80) latest.current.close();
    },
  }));

  const paused = isPaused || showsMenu || songList !== undefined || isZooming;
  // The song plays while its status shows, pauses with it, and stops when it moves on.
  const song = tidySong(item?.song);
  useSong(song?.preview, paused, song?.start);
  if (!person || !item) return null;

  return (
      <View style={{ flex: 1, backgroundColor: color.black }} {...swipe.panHandlers}>
        <Animated.View style={[StyleSheet.absoluteFill, { transform: [{ translateX: zoom.x }, { translateY: zoom.y }, { scale: zoom.scale }] }]}>
          <Content key={`${person.id}-${item.id}`} item={song ? { ...item, song } : { ...item, song: undefined }} paused={paused} finished={next} />
          {item.kind !== 'text' && !!item.words?.length && <View pointerEvents="none" style={[StyleSheet.absoluteFill, { top: insets.top + 64, bottom: 170 }]}><WordsLayer words={tidyAllWords(item.words)} /></View>}
        </Animated.View>

        {/* Tap left for back, right for next, hold anywhere to pause. */}
        <View style={[StyleSheet.absoluteFill, { flexDirection: 'row' }]} {...pinch.panHandlers}>
          {/* With a song, as in Instagram, tapping the middle mutes it and tapping again brings the sound back; the edges still go back and next. */}
          <Pressable accessibilityLabel={t('Previous')} style={{ flex: 1 }} onPress={back} onLongPress={() => setPaused(true)} onPressOut={() => setPaused(false)} delayLongPress={180} />
          {song && <Pressable accessibilityLabel={t(isMuted ? 'Sound on' : 'Mute')} style={{ flex: 2 }} onPress={() => { setMuted(!isMuted); setMutedNote(Date.now()); }} onLongPress={() => setPaused(true)} onPressOut={() => setPaused(false)} delayLongPress={180} />}
          <Pressable accessibilityLabel={t('Next')} style={{ flex: song ? 1 : 2 }} onPress={next} onLongPress={() => setPaused(true)} onPressOut={() => setPaused(false)} delayLongPress={180} />
        </View>

        {/* Top: a bar for each update, then who posted it, with close and, for your own, more options. */}
        <View style={{ position: 'absolute', top: 0, left: 0, right: 0, paddingTop: insets.top + 8, paddingHorizontal: 10, paddingBottom: 12, gap: 10, backgroundColor: 'rgba(0, 0, 0, 0.35)' }}>
          <View style={{ flexDirection: 'row', gap: 4 }}>
            {person.items.map((each, i) => <Bar key={each.id} state={i < index ? 'done' : i > index ? 'waiting' : 'playing'} itemKey={`${person.id}-${each.id}`} />)}
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <Avatar name={person.name} isMe={person.isMe} size={36} />
            <View style={{ flex: 1 }}>
              <T bold size={15} style={shade}>{person.isMe ? t('My status') : person.name}</T>
              {/* The song, small under the name as in Instagram: tapping it opens the song list; the bookmark saves it. */}
              {song ? (
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <Pressable role="button" accessibilityLabel={t('{song} by {artist}', { song: song.title, artist: song.artist })} hitSlop={6} onPress={() => setSongList(`${song.title} ${song.artist}`)}
                  style={{ flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start' }}>
                  <Icon name={isMuted ? 'speakerOff' : 'music'} size={11} color={color.white} />
                  <T size={12} numberOfLines={1} style={[shade, { flexShrink: 1 }]}>{song.title} · {song.artist}</T>
                </Pressable>
                {!person.isMe && (
                  <Pressable role="button" accessibilityLabel={t(app.isSongSaved(song.id) ? 'Unsave {song}' : 'Save {song}', { song: song.title })} hitSlop={10}
                    onPress={() => setSavedNote(app.toggleSaveSong(song) ? 'Saved' : 'Removed from Saved')}>
                    <Icon name="bookmark" size={15} color={color.white} filled={app.isSongSaved(song.id)} />
                  </Pressable>
                )}
                </View>
              ) : <T size={12} tone={color.soft} style={shade}>{item.time}</T>}
            </View>
            {person.isMe && <PlainButton icon="moreVertical" label="More options" tone={color.white} onPress={() => setShowsMenu(true)} style={backdrop} />}
            <PlainButton icon="close" label="Close" tone={color.white} onPress={close} style={backdrop} />
          </View>
        </View>

        {/* Bottom: the words of a photo or video, and the article a story came from. */}
        {/* The song's card sits where it was put, over a photo, a video or words, as in Instagram. */}
        {song && !song.hidesCard && <View pointerEvents="none" style={[StyleSheet.absoluteFill, { top: insets.top + 64, bottom: 170 }]}><SongLayer song={song} /></View>}
        {(item.kind !== 'text' && item.text) || item.url || item.card ? (
          <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, padding: 20, paddingBottom: insets.bottom + 20, gap: 12, backgroundColor: 'rgba(0, 0, 0, 0.45)' }}>
            {item.kind !== 'text' && !item.card && !!item.text && <T size={16} style={{ textAlign: 'center' }}>{item.text}</T>}
            {/* A card from Reviews opens that item in Reviews, or its category when this phone doesn't have it. */}
            {!!item.card && <Button label="See in Reviews" icon="star" onPress={() => { const { itemId, category } = item.card!; close(); app.openReviews(app.reviews.items.some((one) => one.id === itemId) ? itemId : undefined, reviewCategories.includes(category as ReviewCategory) ? category as ReviewCategory : undefined); }} />}
            {!!item.url && !item.card && <Button label="Open the article" icon="share" onPress={() => void Linking.openURL(item.url!).catch(() => {})} />}
          </View>
        ) : null}

        {!!mutedNote && (
          <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.center]}>
            <View style={[styles.center, { width: 64, height: 64, borderRadius: 32, backgroundColor: 'rgba(0, 0, 0, 0.6)' }]}>
              <Icon name={isMuted ? 'speakerOff' : 'speaker'} size={28} color={color.white} />
            </View>
          </View>
        )}
        {!!savedNote && (
          <View pointerEvents="none" style={{ position: 'absolute', top: insets.top + 96, alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, paddingVertical: 8, borderRadius: 18, backgroundColor: 'rgba(28, 28, 30, 0.92)' }}>
            <Icon name="bookmark" size={14} color={color.white} filled={savedNote === 'Saved'} />
            <T bold size={13}>{t(savedNote)}</T>
          </View>
        )}
        {songList !== undefined && (
          <MusicPicker startQuery={songList} close={() => setSongList(undefined)} pick={(picked) => { setSongList(undefined); if (startWith) { close(); setTimeout(() => startWith(picked), 450); } }} />
        )}

        {showsMenu && (
          <Pressable accessibilityLabel={t('Close')} onPress={() => setShowsMenu(false)} style={[StyleSheet.absoluteFill, { justifyContent: 'flex-end', backgroundColor: 'rgba(0, 0, 0, 0.5)' }]}>
            <View style={{ margin: 12, marginBottom: insets.bottom + 12, gap: 8 }}>
              <View style={{ borderRadius: 18, overflow: 'hidden', backgroundColor: color.surface, borderWidth: 1, borderColor: color.edge }}>
                <Pressable role="button" onPress={() => { setShowsMenu(false); removed(); }}
                  style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, minHeight: 56 }}>
                  <Icon name="close" size={18} color={color.dangerText} />
                  <T bold size={16} tone={color.dangerText}>{t('Delete')}</T>
                </Pressable>
              </View>
              <Pressable role="button" onPress={() => setShowsMenu(false)} style={{ borderRadius: 18, minHeight: 56, alignItems: 'center', justifyContent: 'center', backgroundColor: color.surface, borderWidth: 1, borderColor: color.edge }}>
                <T bold size={16}>{t('Cancel')}</T>
              </Pressable>
            </View>
          </Pressable>
        )}
      </View>
  );
}

/** A dark circle behind a button, so it stays clear over a bright photo. */
const backdrop = { width: 44, height: 44, borderRadius: 22, backgroundColor: 'rgba(0, 0, 0, 0.55)', borderWidth: 1, borderColor: 'rgba(255, 255, 255, 0.25)' };

/** Keeps the words readable over a bright photo. */
const shade = { textShadowColor: 'rgba(0, 0, 0, 0.6)', textShadowRadius: 6, textShadowOffset: { width: 0, height: 1 } };

/** One update's bar. The playing one is filled by `Content` through the shared progress. */
function Bar({ state, itemKey }: { state: 'done' | 'playing' | 'waiting'; itemKey: string }) {
  const [fill, setFill] = useState(0);
  useEffect(() => {
    if (state !== 'playing') return;
    setFill(0);
    return progress.listen(itemKey, setFill);
  }, [state, itemKey]);
  const width = state === 'done' ? 1 : state === 'waiting' ? 0 : fill;
  return (
    <View style={{ flex: 1, height: 3, borderRadius: 2, overflow: 'hidden', backgroundColor: 'rgba(255, 255, 255, 0.3)' }}>
      <View style={{ width: `${width * 100}%`, height: '100%', backgroundColor: color.white }} />
    </View>
  );
}

/** Tells the playing bar how far the update has played. */
const progress = (() => {
  let listener: { key: string; set: (value: number) => void } | undefined;
  return {
    listen(key: string, set: (value: number) => void) { listener = { key, set }; return () => { if (listener?.key === key) listener = undefined; }; },
    tell(key: string, value: number) { if (listener?.key === key) listener.set(value); },
  };
})();

/** What the update shows, and how long. It calls `finished` when its time is up. */
function Content({ item, paused, finished }: { item: StoryItem; paused: boolean; finished: () => void }) {
  if (item.kind === 'video' && item.uri) return <VideoContent item={item} paused={paused} finished={finished} />;
  return <StillContent item={item} paused={paused} finished={finished} />;
}

/** Runs a timer that can pause, reporting how far it is. */
function useTimer(key: string, ms: number | undefined, paused: boolean, finished: () => void) {
  const value = useRef(new Animated.Value(0)).current;
  const done = useRef(finished);
  done.current = finished;
  useEffect(() => {
    const id = value.addListener(({ value: now }) => progress.tell(key, now));
    return () => value.removeListener(id);
  }, [key, value]);
  useEffect(() => {
    if (!ms || paused) return;
    let at = 0;
    value.stopAnimation((now) => { at = now; });
    const run = Animated.timing(value, { toValue: 1, duration: ms * (1 - at), easing: Easing.linear, useNativeDriver: false });
    run.start(({ finished: ended }) => { if (ended) done.current(); });
    return () => run.stop();
  }, [ms, paused, value]);
}

function StillContent({ item, paused, finished }: { item: StoryItem; paused: boolean; finished: () => void }) {
  useTimer(item.id, item.song ? songStatusMs : stillMs, paused, finished);
  if (item.kind === 'image' && item.uri) {
    return <Image source={{ uri: item.uri }} accessibilityLabel={item.text || t('Photo')} resizeMode="contain" style={StyleSheet.absoluteFill} />;
  }
  if (item.card) return <CardContent card={item.card} />;
  if (item.textAt && item.text) return <PlacedWords item={item} at={item.textAt} />;
  return (
    <View style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center', padding: 32 }]}>
      <StatusBackdrop id={item.background} fallback={color.surface} />
      <T bold={!item.font} size={item.font ? 30 : 26} tone={inkOn(item.background)} style={[{ textAlign: 'center', lineHeight: item.font ? 40 : 36 }, fontStyle(item.font), glowOn(item.background)]}>{item.text}</T>
      {!!item.source && <T size={13} tone={color.muted} style={{ marginTop: 14 }}>{item.source}</T>}
    </View>
  );
}

/** A text status whose words were dragged: they sit in the same frame, and the same place, as when it was made. */
function PlacedWords({ item, at }: { item: StoryItem; at: WordsAt }) {
  const insets = useSafeAreaInsets();
  return (
    <View style={StyleSheet.absoluteFill}>
      <StatusBackdrop id={item.background} fallback={color.surface} />
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, { top: insets.top + 64, bottom: 170 }]}>
        <MovableWords at={at}>
          <T bold={!item.font} size={item.font ? 30 : 26} tone={inkOn(item.background)} style={[{ textAlign: 'center', lineHeight: item.font ? 40 : 36 }, fontStyle(item.font), glowOn(item.background)]}>{item.text}</T>
        </MovableWords>
      </View>
    </View>
  );
}

function VideoContent({ item, paused, finished }: { item: StoryItem; paused: boolean; finished: () => void }) {
  const player = useVideoPlayer(item.uri!, (made) => { made.loop = false; made.timeUpdateEventInterval = 0.2; });
  const [seconds, setSeconds] = useState<number>();
  const edit = { ...item.edit, ...(item.song && { muted: true }) };
  useEventListener(player, 'statusChange', ({ status }) => {
    // A trimmed video plays only its part.
    if (status === 'readyToPlay' && !seconds) setSeconds(Math.min((edit.end ?? player.duration ?? statusVideoSeconds) - (edit.start ?? 0) || statusVideoSeconds, statusVideoSeconds));
    if (status === 'error') finished();
  });
  useTrim(player, edit);
  useEffect(() => { if (seconds && !paused) player.play(); else player.pause(); }, [player, seconds, paused]);
  useTimer(item.id, seconds && seconds * 1000, paused, finished);
  return <PlayingVideo player={player} look={edit.look} />;
}

/** A deal or review shared from Reviews: a big photo, the price or the stars, and the words. */
function CardContent({ card }: { card: PostCard }) {
  const { width } = useScreenSize();
  const side = Math.min(width - 48, 360);
  const stars = card.stars ?? (card.rating ? Math.round(card.rating) : 0);
  return (
    <View style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center', padding: 24, gap: 14, backgroundColor: color.surface }]}>
      <T bold size={13} tone={color.accent}>{t(card.price ? 'Deal' : card.stars ? 'Review' : card.category).toUpperCase()}</T>
      {card.image
        ? <Image source={{ uri: card.image }} accessibilityIgnoresInvertColors resizeMode="cover" style={{ width: side, height: side, borderRadius: 24, backgroundColor: color.raised }} />
        : <View style={{ width: side, height: side * 0.6, borderRadius: 24, backgroundColor: color.raised }} />}
      <T bold size={24} style={{ textAlign: 'center' }}>{card.title}</T>
      {!!card.price && (
        <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 10 }}>
          <T bold size={28} tone="#32D74B">{card.price}</T>
          {!!card.wasPrice && <Text style={{ fontSize: 18, color: color.label2, textDecorationLine: 'line-through' }}>{card.wasPrice}</Text>}
          {!!card.store && <T size={15} tone={color.label2}>{card.store}</T>}
        </View>
      )}
      {stars > 0 && <Text accessibilityLabel={t('{count} stars', { count: stars })} style={{ fontSize: 26, letterSpacing: 3, color: color.star }}>{'★'.repeat(stars)}<Text style={{ color: color.starEmpty }}>{'★'.repeat(5 - stars)}</Text></Text>}
      {!!card.review && <T size={17} style={{ textAlign: 'center', lineHeight: 24 }}>“{card.review}”</T>}
    </View>
  );
}
