// The song on a status, as in Instagram: its album picture, the song and the artist on a dark glass tag.
import { Image } from 'expo-image';
import { useEffect, useRef, useState } from 'react';
import { PanResponder, Pressable, StyleSheet, View } from 'react-native';
import { songCardAt, type Song } from '../core/music.ts';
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
 */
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
      setDrag({ x: Math.min(0.95, Math.max(0.05, start.current.x + dx / size.width)), y: Math.min(0.92, Math.max(0.08, start.current.y + dy / size.height)) });
    },
    onPanResponderRelease: (_e, { dx, dy }) => {
      const { box: size, song: now, change: changeNow } = latest.current;
      if (size.width && size.height) changeNow?.({ ...now, at: { x: Math.min(0.95, Math.max(0.05, start.current.x + dx / size.width)), y: Math.min(0.92, Math.max(0.08, start.current.y + dy / size.height)) } });
      setDrag(undefined);
    },
    onPanResponderTerminate: () => setDrag(undefined),
  }));
  if (song.hidesCard && !change) return null;
  const left = Math.min(Math.max(at.x * box.width - card.width / 2, 8), Math.max(8, box.width - card.width - 8));
  const top = Math.min(Math.max(at.y * box.height - card.height / 2, 8), Math.max(8, box.height - card.height - 8));
  return (
    <View pointerEvents="box-none" style={StyleSheet.absoluteFill} onLayout={(e) => setBox({ width: e.nativeEvent.layout.width, height: e.nativeEvent.layout.height })}>
      <View {...(change ? pan.panHandlers : {})} pointerEvents={change ? 'auto' : 'none'} onLayout={(e) => setCard({ width: e.nativeEvent.layout.width, height: e.nativeEvent.layout.height })}
        style={{ position: 'absolute', left, top, opacity: box.width && card.width ? 1 : 0, transform: [{ scale: drag ? 1.05 : 1 }] }}>
        {change ? <SongOnPost song={song} change={change} pick={pick} /> : <SongSticker song={song} />}
      </View>
    </View>
  );
}
