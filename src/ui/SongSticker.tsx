// The song on a status, as in Instagram: its album picture, the song and the artist on a dark glass tag.
import { Image } from 'expo-image';
import { useEffect, useRef, useState } from 'react';
import { PanResponder, Pressable, StyleSheet, View } from 'react-native';
import { playSong } from './songPlayer.ts';
import { partStartOf, previewSeconds, songCardAt, songPartSeconds, type Song } from '../core/music.ts';
import { t } from '../core/language.ts';
import { Icon } from './icons.tsx';
import { T } from './kit.tsx';

export function SongSticker({ song, big, remove, onPress }: { song: Song; /** A song status on its own: a big album picture. */ big?: boolean; remove?: () => void; onPress?: () => void }) {
  if (big) {
    return (
      <Pressable accessibilityLabel={t('{song} by {artist}', { song: song.title, artist: song.artist })} onPress={onPress} disabled={!onPress} style={{ alignItems: 'center', gap: 14 }}>
        <Image source={{ uri: song.artwork }} contentFit="cover" style={{ width: 240, height: 240, borderRadius: 20, backgroundColor: '#2C2C2E' }} />
        <View style={{ alignItems: 'center', gap: 4, paddingHorizontal: 20 }}>
          <T bold size={22} numberOfLines={2} style={{ textAlign: 'center' }}>{song.title}</T>
          <T size={16} tone="#FFFFFFB3" numberOfLines={1}>{song.artist}{song.isExplicit ? ' · E' : ''}</T>
        </View>
        {remove && <RemoveButton remove={remove} />}
      </Pressable>
    );
  }
  return (
    <Pressable accessibilityLabel={t('{song} by {artist}', { song: song.title, artist: song.artist })} onPress={onPress} disabled={!onPress}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 10, alignSelf: 'center', maxWidth: 300, padding: 8, paddingRight: remove ? 8 : 16, borderRadius: 16, backgroundColor: 'rgba(0, 0, 0, 0.6)', borderWidth: 1, borderColor: '#FFFFFF26' }}>
      <Image source={{ uri: song.artwork }} contentFit="cover" style={{ width: 44, height: 44, borderRadius: 8, backgroundColor: '#2C2C2E' }} />
      <View style={{ flexShrink: 1 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
          <Icon name="music" size={12} color="#FFFFFF" />
          <T bold size={14} numberOfLines={1} style={{ flexShrink: 1 }}>{song.title}</T>
        </View>
        <T size={12} tone="#FFFFFFB3" numberOfLines={1}>{song.artist}{song.isExplicit ? ' · E' : ''}</T>
      </View>
      {remove && <RemoveButton remove={remove} />}
    </Pressable>
  );
}

/**
 * The song while making a status: its card, or, with the card turned off, a small line saying the song plays in the
 * background. A pill under it turns the card on or off.
 */
export function SongOnPost({ song, change, big, pick }: { song: Song; change: (song: Song | undefined) => void; big?: boolean; pick?: () => void }) {
  const toggle = () => change({ ...song, hidesCard: !song.hidesCard || undefined });
  return (
    <View style={{ alignItems: 'center', gap: 10 }}>
      {song.hidesCard ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, alignSelf: 'center', maxWidth: 300, height: 36, paddingLeft: 12, paddingRight: 4, borderRadius: 18, backgroundColor: 'rgba(0, 0, 0, 0.6)' }}>
          <Icon name="music" size={13} color="#FFFFFF" />
          <T size={13} numberOfLines={1} style={{ flexShrink: 1 }}>{t('{song} plays in the background', { song: song.title })}</T>
          <RemoveButton remove={() => change(undefined)} />
        </View>
      ) : <SongSticker song={song} big={big} remove={() => change(undefined)} onPress={pick} />}
      <Pressable role="switch" aria-checked={!song.hidesCard} accessibilityLabel={t('Song card')} onPress={toggle}
        style={{ flexDirection: 'row', alignItems: 'center', gap: 6, height: 32, paddingHorizontal: 12, borderRadius: 16, backgroundColor: '#FFFFFF1F' }}>
        <Icon name={song.hidesCard ? 'eye' : 'eyeOff'} size={13} color="#FFFFFF" />
        <T bold size={13}>{t(song.hidesCard ? 'Show card' : 'Hide card, just the song')}</T>
      </Pressable>
    </View>
  );
}

function RemoveButton({ remove }: { remove: () => void }) {
  return (
    <Pressable role="button" accessibilityLabel={t('Remove song')} hitSlop={10} onPress={remove}
      style={{ width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFFFF26' }}>
      <Icon name="close" size={13} color="#FFFFFF" />
    </Pressable>
  );
}

/**
 * The song's card on the whole status, where it was put. While making the status it can be dragged anywhere with a
 * finger, as in Instagram; friends see it in the same place.
 * The place is kept on a 9:16 frame around the middle of the screen, not on the screen's own height: the maker's screen
 * and the viewer's are as wide but not as tall, so the card would otherwise move against the words on the status.
 */
const frameOf = (size: { width: number; height: number }) => size.width * (16 / 9);
export function SongLayer({ song, change, pick }: { song: Song; /** Missing when only watching. */ change?: (song: Song | undefined) => void; pick?: () => void }) {
  const [box, setBox] = useState({ width: 0, height: 0 });
  const [card, setCard] = useState({ width: 0, height: 0 });
  const [drag, setDrag] = useState<{ x: number; y: number }>();
  const at = drag ?? song.at ?? songCardAt;
  const latest = useRef({ song, change, at, box });
  useEffect(() => { latest.current = { song, change, at, box }; });
  const start = useRef(songCardAt);
  // The drag reads the latest values from the ref only while a finger moves, never during a render.
  // eslint-disable-next-line react-hooks/refs
  const [pan] = useState(() => PanResponder.create({
    // A tap still reaches the card's buttons; only a real move drags it.
    // It takes the finger from the card's own buttons once it moves, or a press on the card would never drag it.
    onMoveShouldSetPanResponderCapture: (_e, { dx, dy }) => !!latest.current.change && Math.abs(dx) + Math.abs(dy) > 6,
    onPanResponderTerminationRequest: () => false,
    onPanResponderGrant: () => { start.current = latest.current.at; },
    onPanResponderMove: (_e, { dx, dy }) => {
      const { box: size } = latest.current;
      if (!size.width || !size.height) return;
      setDrag({ x: Math.min(0.95, Math.max(0.05, start.current.x + dx / size.width)), y: Math.min(0.92, Math.max(0.08, start.current.y + dy / frameOf(size))) });
    },
    onPanResponderRelease: (_e, { dx, dy }) => {
      const { box: size, song: now, change: changeNow } = latest.current;
      if (size.width && size.height) changeNow?.({ ...now, at: { x: Math.min(0.95, Math.max(0.05, start.current.x + dx / size.width)), y: Math.min(0.92, Math.max(0.08, start.current.y + dy / frameOf(size))) } });
      setDrag(undefined);
    },
    onPanResponderTerminate: () => setDrag(undefined),
  }));
  if (song.hidesCard && !change) return null;
  const left = Math.min(Math.max(at.x * box.width - card.width / 2, 8), Math.max(8, box.width - card.width - 8));
  // While making it, the card has the show/hide pill under it: the card itself, not the pill, sits on the place.
  const cardOnly = change && !song.hidesCard ? Math.max(0, card.height - 42) : card.height;
  const top = Math.min(Math.max(box.height / 2 + (at.y - 0.5) * frameOf(box) - cardOnly / 2, 8), Math.max(8, box.height - card.height - 8));
  return (
    <View pointerEvents="box-none" style={StyleSheet.absoluteFill} onLayout={(e) => setBox({ width: e.nativeEvent.layout.width, height: e.nativeEvent.layout.height })}>
      <View {...(change ? pan.panHandlers : {})} pointerEvents={change ? 'auto' : 'none'} onLayout={(e) => setCard({ width: e.nativeEvent.layout.width, height: e.nativeEvent.layout.height })}
        style={{ position: 'absolute', left, top, opacity: box.width && card.width ? 1 : 0, transform: [{ scale: drag ? 1.05 : 1 }] }}>
        {change ? <SongOnPost song={song} change={change} pick={pick} /> : <SongSticker song={song} />}
      </View>
    </View>
  );
}

const clockOf = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;
/** Bars for the song strip. Apple gives no sound wave, so these are drawn from the song's id: the same song always looks the same. */
const barsOf = (id: string, count: number) => {
  let seed = 0;
  for (const letter of id) seed = (seed * 31 + letter.charCodeAt(0)) >>> 0;
  return Array.from({ length: count }, () => { seed = (seed * 1103515245 + 12345) >>> 0; return 0.3 + ((seed >>> 16) % 70) / 100; });
};

/**
 * Picking which 15 seconds of the song play, as in Instagram: the strip is the whole 30-second preview, and the white box
 * is the part. Touch or drag anywhere on the strip: the part jumps there, and the song plays from where the finger is as it moves.
 */
export function SongPartBar({ song, change }: { song: Song; change: (song: Song) => void }) {
  const [width, setWidth] = useState(0);
  const [dragStart, setDragStart] = useState<number>();
  const start = dragStart ?? song.start ?? 0;
  const latest = useRef({ song, change, width });
  useEffect(() => { latest.current = { song, change, width }; });
  const from = useRef(0);
  // While dragging, the song follows the finger, a few times a second so it doesn't stutter.
  const heard = useRef({ at: -1, when: 0 });
  const hear = (seconds: number, now = false) => {
    const when = Date.now();
    if (!now && (seconds === heard.current.at || when - heard.current.when < 180)) return;
    heard.current = { at: seconds, when };
    playSong(latest.current.song.preview, seconds || undefined);
  };
  const secondsAt = (dx: number) => partStartOf(from.current + (dx / Math.max(1, latest.current.width)) * previewSeconds);
  // The drag reads the latest values from the ref only while a finger moves, never during a render.
  // eslint-disable-next-line react-hooks/refs
  const [pan] = useState(() => PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onPanResponderTerminationRequest: () => false,
    onPanResponderGrant: (e) => {
      // A touch outside the box moves the box there, centred on the finger; a touch on the box drags it from where it is.
      const { width: wide, song: now } = latest.current;
      const at = (e.nativeEvent.locationX / Math.max(1, wide)) * previewSeconds;
      const start = now.start ?? 0;
      from.current = at >= start && at <= start + songPartSeconds ? start : partStartOf(at - songPartSeconds / 2);
      setDragStart(from.current);
      hear(from.current, true);
    },
    onPanResponderMove: (_e, { dx }) => { const next = secondsAt(dx); setDragStart(next); hear(next); },
    onPanResponderRelease: (_e, { dx }) => {
      const next = secondsAt(dx);
      hear(next, true);
      const { song: now, change: changeNow } = latest.current;
      setDragStart(undefined);
      changeNow({ ...now, ...(next > 0 ? { start: next } : { start: undefined }) });
    },
    onPanResponderTerminate: () => setDragStart(undefined),
  }));
  const bars = barsOf(song.id, 48);
  const part = songPartSeconds / previewSeconds;
  const left = (start / previewSeconds) * width;
  return (
    <View style={{ paddingHorizontal: 20, gap: 6 }}>
      <T bold size={12} tone="#FFFFFFCC" style={{ textAlign: 'center', fontVariant: ['tabular-nums'] }}>{clockOf(start)} – {clockOf(start + songPartSeconds)}</T>
      <View {...pan.panHandlers} accessibilityLabel={t('Part of the song that plays')} accessibilityRole="adjustable"
        onLayout={(e) => setWidth(e.nativeEvent.layout.width)} style={{ height: 44, justifyContent: 'center' }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', height: 36 }}>
          {bars.map((height, i) => {
            const isIn = width > 0 && (i + 0.5) / bars.length >= start / previewSeconds && (i + 0.5) / bars.length <= start / previewSeconds + part;
            return <View key={i} style={{ width: 3, height: 36 * height, borderRadius: 2, backgroundColor: isIn ? '#FFFFFF' : '#FFFFFF55' }} />;
          })}
        </View>
        {width > 0 && <View pointerEvents="none" style={{ position: 'absolute', left: left - 4, width: width * part + 8, top: 0, bottom: 0, borderRadius: 10, borderWidth: 2.5, borderColor: '#FFFFFF', backgroundColor: dragStart !== undefined ? '#FFFFFF1A' : 'transparent' }} />}
      </View>
      <T size={11} tone="#FFFFFF99" style={{ textAlign: 'center' }}>{t('Touch or drag anywhere to pick the part that plays')}</T>
    </View>
  );
}
