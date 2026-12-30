// The song on a status, as in Instagram: its album picture, the song and the artist on a dark glass tag.
import { Image } from 'expo-image';
import { Pressable, View } from 'react-native';
import type { Song } from '../core/music.ts';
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

function RemoveButton({ remove }: { remove: () => void }) {
  return (
    <Pressable role="button" accessibilityLabel={t('Remove song')} hitSlop={10} onPress={remove}
      style={{ width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFFFF26' }}>
      <Icon name="close" size={13} color="#FFFFFF" />
    </Pressable>
  );
}
