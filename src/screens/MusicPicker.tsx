// Picking a song for a status, as in Instagram: the country's top songs first, a search box, and a play button on each song
// to hear it before picking it. Songs come from Apple Music through Huddle's server. Drags down to close.
import { Image } from 'expo-image';
import { useEffect, useState } from 'react';
import { Keyboard, Pressable, ScrollView, TextInput, View } from 'react-native';
import { app, useApp } from '../appModel.ts';
import { t } from '../core/language.ts';
import { tidySong, type Song } from '../core/music.ts';
import { serverURL } from '../storage.ts';
import { AIWave } from '../ui/AIWave.tsx';
import { Icon } from '../ui/icons.tsx';
import { T, styles } from '../ui/kit.tsx';
import { playSong, stopSong } from '../ui/songPlayer.ts';
import { SwipeSheet } from '../ui/SwipeSheet.tsx';
import { DictateButton } from './Dictate.tsx';
import { useScreenSize } from '../ui/screenSize.ts';
import { color } from '../ui/theme.ts';

/** Songs for what's typed, or the top songs when nothing is. */
function useSongSearch(query: string, isOn = true) {
  const [songs, setSongs] = useState<Song[]>([]);
  const [state, setState] = useState<'loading' | 'done' | string>('loading');
  useEffect(() => {
    const server = app.aiServer;
    if (!server || !serverURL || !isOn) return;
    let isDone = false;
    // Waits a moment after typing stops, so each letter isn't a search.
    const timer = setTimeout(async () => {
      setState('loading');
      try {
        const address = `${serverURL!.replace(/\/+$/, '')}/music/songs?q=${encodeURIComponent(query.trim())}&country=${encodeURIComponent(app.newsCountry.toLowerCase())}`;
        const go = async (isNew: boolean) => fetch(address, { headers: { authorization: `Bearer ${await server.talkPass(isNew)}` } });
        let response = await go(false);
        if (response.status === 401) response = await go(true);
        const answer = (await response.json()) as { songs?: unknown[]; error?: string };
        if (isDone) return;
        if (!response.ok) { setState(answer.error ?? 'Songs couldn’t load. Try again.'); return; }
        setSongs((answer.songs ?? []).flatMap((one) => { const song = tidySong(one); return song ? [song] : []; }));
        setState('done');
      } catch {
        if (!isDone) setState('Songs couldn’t load. Try again.');
      }
    }, query ? 350 : 0);
    return () => { isDone = true; clearTimeout(timer); };
  }, [query, isOn]);
  return { songs, state: !app.aiServer || !serverURL ? 'Songs need Huddle’s server, which isn’t connected right now.' : state };
}

export function MusicPicker({ close, pick, startQuery = '' }: { close: () => void; pick: (song: Song) => void; /** What the search starts with, such as a song tapped on a friend's status. */ startQuery?: string }) {
  useApp();
  const { height } = useScreenSize();
  const [query, setQuery] = useState(startQuery);
  const [hearing, setHearing] = useState<string>();
  /** Songs from Apple Music, or the ones you saved. */
  const [tab, setTab] = useState<'songs' | 'saved'>('songs');
  const isSaved = tab === 'saved';
  const search = useSongSearch(query, !isSaved);
  // Saved songs are on this phone, so they show at once; the search box narrows them too.
  const words = query.trim().toLowerCase();
  const songs = isSaved ? app.savedSongs.filter((song) => !words || `${song.title} ${song.artist}`.toLowerCase().includes(words)) : search.songs;
  const state = isSaved ? 'done' : search.state;
  // Closing stops the song being heard.
  useEffect(() => () => stopSong(), []);
  const hear = (song: Song) => {
    if (hearing === song.id) { stopSong(); setHearing(undefined); return; }
    playSong(song.preview); setHearing(song.id);
  };
  return (
    <SwipeSheet close={close} avoidsKeyboard style={{ height: height * 0.8 }} header={
      <T bold size={18} style={{ textAlign: 'center', paddingTop: 8, paddingBottom: 6 }}>{t('Add a song')}</T>
    }>
      {/* Songs and Saved, as in Instagram. */}
      <View style={[styles.row, { gap: 8, paddingHorizontal: 16, paddingBottom: 10 }]}>
        {(['songs', 'saved'] as const).map((one) => {
          const isOn = tab === one;
          return (
            <Pressable key={one} role="tab" aria-selected={isOn} accessibilityLabel={t(one === 'songs' ? 'Songs' : 'Saved')} onPress={() => { Keyboard.dismiss(); setTab(one); }}
              style={[styles.row, { gap: 6, paddingHorizontal: 16, height: 34, borderRadius: 17, backgroundColor: isOn ? '#F5F5F7' : '#2C2C2E' }]}>
              {one === 'saved' && <Icon name="bookmark" size={14} color={isOn ? '#000000' : color.white} filled={isOn} />}
              <T bold size={14} tone={isOn ? '#000000' : color.white}>{t(one === 'songs' ? 'Songs' : 'Saved')}</T>
            </Pressable>
          );
        })}
      </View>
      {/* The search box sits below the part that drags the sheet down, so tapping it types. */}
      <View style={{ paddingHorizontal: 16, paddingBottom: 6 }}>
        <View style={[styles.row, { gap: 8, paddingHorizontal: 12, height: 42, borderRadius: 21, backgroundColor: '#2C2C2E' }]}>
          <Icon name="search" size={16} color={color.faint} />
          <TextInput value={query} onChangeText={setQuery} placeholder={t('Search songs or artists')} placeholderTextColor={color.faint} keyboardAppearance="dark" returnKeyType="search"
            accessibilityLabel={t('Search songs or artists')} onSubmitEditing={Keyboard.dismiss} style={{ flex: 1, fontSize: 16, color: color.white, paddingVertical: 0 }} />
          {!!query && <Pressable role="button" accessibilityLabel={t('Clear search')} hitSlop={8} onPress={() => setQuery('')}><Icon name="close" size={15} color={color.soft} /></Pressable>}
          <DictateButton text={query} setText={setQuery} size={30} tipBelow />
        </View>
      </View>
      {/* Scrolling or tapping the list puts the keyboard away. */}
      <ScrollView keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" onScrollBeginDrag={Keyboard.dismiss} contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 40 }}>
        {!isSaved && !query && state === 'done' && !!songs.length && <T bold size={14} tone={color.soft} style={{ marginTop: 6, marginBottom: 4 }}>{t('Top songs')}</T>}
        {state === 'loading' ? <View style={{ alignItems: 'center', marginTop: 30 }}><AIWave size={7} /></View>
          : state !== 'done' ? <T size={14} tone={color.muted} style={{ textAlign: 'center', marginTop: 30 }}>{t(state)}</T>
            : !songs.length ? <T size={14} tone={color.muted} style={{ textAlign: 'center', marginTop: 30 }}>{t(isSaved && !words ? 'Songs you save show here. Tap the bookmark on any song.' : 'No songs found')}</T>
              : songs.map((song) => {
                const isHearing = hearing === song.id;
                const isKept = app.isSongSaved(song.id);
                return (
                  <Pressable key={song.id} role="button" accessibilityLabel={t('Add {song} by {artist}', { song: song.title, artist: song.artist })}
                    onPress={() => { Keyboard.dismiss(); stopSong(); pick(song); }}
                    style={({ pressed }) => [styles.row, { gap: 12, paddingVertical: 8, borderRadius: 12, backgroundColor: pressed ? '#1C1C1E' : 'transparent' }]}>
                    <Image source={{ uri: song.artwork }} contentFit="cover" style={{ width: 52, height: 52, borderRadius: 8, backgroundColor: '#2C2C2E' }} />
                    <View style={{ flex: 1 }}>
                      <T bold size={15} numberOfLines={1}>{song.title}</T>
                      <T size={13} tone={color.soft} numberOfLines={1}>{song.artist}{song.isExplicit ? ' · E' : ''}</T>
                    </View>
                    <Pressable role="button" accessibilityLabel={t(isKept ? 'Unsave {song}' : 'Save {song}', { song: song.title })} hitSlop={8} onPress={() => app.toggleSaveSong(song)}
                      style={[styles.center, { width: 34, height: 38 }]}>
                      <Icon name="bookmark" size={20} color={color.white} filled={isKept} />
                    </Pressable>
                    <Pressable role="button" accessibilityLabel={t(isHearing ? 'Stop' : 'Play')} hitSlop={8} onPress={() => hear(song)}
                      style={[styles.center, { width: 38, height: 38, borderRadius: 19, borderWidth: 1, borderColor: isHearing ? '#F5F5F7' : color.edge, backgroundColor: isHearing ? '#F5F5F7' : 'transparent' }]}>
                      <Icon name={isHearing ? 'pause' : 'play'} size={15} color={isHearing ? '#000000' : color.white} />
                    </Pressable>
                  </Pressable>
                );
              })}
        {!isSaved && state === 'done' && !!songs.length && <T size={11} tone={color.faint} style={{ textAlign: 'center', marginTop: 14 }}>{t('Songs from Apple Music. Previews are 30 seconds.')}</T>}
      </ScrollView>
    </SwipeSheet>
  );
}
