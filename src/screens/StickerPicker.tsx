// Stickers and GIFs, as in WhatsApp: a sheet from the bottom with a GIF search and Huddle's own stickers. Tapping one sends it.
import { Image } from 'expo-image';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView, TextInput, View, useWindowDimensions } from 'react-native';
import { app } from '../appModel.ts';
import { t } from '../core/language.ts';
import { stickerOf, stickers, tidyGif, type Gif } from '../core/stickers.ts';
import { serverURL } from '../storage.ts';
import { Icon } from '../ui/icons.tsx';
import { T, styles } from '../ui/kit.tsx';
import { color } from '../ui/theme.ts';

/** One of Huddle's own stickers: a big emoji with its line on a white tag, like a sticker. */
export function StickerArt({ id, size = 120 }: { id: string; size?: number }) {
  const sticker = stickerOf(id);
  if (!sticker) return null;
  return (
    <View accessibilityLabel={t('Sticker: {words}', { words: sticker.words })} style={{ width: size, alignItems: 'center' }}>
      <T size={size * 0.56} style={{ lineHeight: size * 0.7, textShadowColor: '#00000066', textShadowRadius: 6, textShadowOffset: { width: 0, height: 2 } }}>{sticker.emoji}</T>
      <View style={{ marginTop: -size * 0.06, paddingHorizontal: size * 0.08, paddingVertical: size * 0.03, borderRadius: size * 0.1, backgroundColor: '#FFFFFF', transform: [{ rotate: '-4deg' }],
        shadowColor: '#000', shadowOpacity: 0.35, shadowRadius: 4, shadowOffset: { width: 0, height: 2 } }}>
        <T bold size={Math.max(10, size * 0.12)} tone="#000000" numberOfLines={1}>{sticker.words}</T>
      </View>
    </View>
  );
}

/** A GIF in a message, no wider than `most`, with GIPHY's name as their terms ask. */
export function GifView({ gif, most = 220 }: { gif: Gif; most?: number }) {
  const width = Math.min(most, gif.width);
  const height = Math.max(60, Math.min(most * 1.4, width * (gif.height / gif.width)));
  return (
    <View style={{ width, height, borderRadius: 16, overflow: 'hidden', backgroundColor: '#1C1C1E' }}>
      <Image source={{ uri: gif.url }} style={{ width, height }} contentFit="cover" autoplay accessibilityLabel={gif.title ? t('GIF: {title}', { title: gif.title }) : t('GIF')} />
      <View style={{ position: 'absolute', left: 6, bottom: 6, paddingHorizontal: 6, height: 18, borderRadius: 6, justifyContent: 'center', backgroundColor: '#00000099' }}>
        <T bold size={10} tone={color.white}>GIF</T>
      </View>
    </View>
  );
}

type Found = Gif & { id: string; preview: string };

/** Looks up GIFs through Huddle's server, which asks GIPHY. With nothing typed, what's trending. */
function useGifSearch(query: string) {
  const [gifs, setGifs] = useState<Found[]>([]);
  const [state, setState] = useState<'loading' | 'done' | string>('loading');
  const isOff = !app.aiServer || !serverURL;
  useEffect(() => {
    const server = app.aiServer;
    if (!server || !serverURL) return;
    let isDone = false;
    // Waits a moment after typing stops, so each letter isn't a search.
    const timer = setTimeout(async () => {
      setState('loading');
      try {
        const address = `${serverURL!.replace(/\/+$/, '')}/gifs?q=${encodeURIComponent(query.trim())}&lang=${encodeURIComponent((app.language ?? 'en').slice(0, 2))}`;
        const go = async (isNew: boolean) => fetch(address, { headers: { authorization: `Bearer ${await server.talkPass(isNew)}` } });
        let response = await go(false);
        if (response.status === 401) response = await go(true);
        const answer = (await response.json()) as { gifs?: Found[]; error?: string };
        if (isDone) return;
        if (!response.ok) { setState(answer.error ?? 'GIFs couldn’t load. Try again.'); return; }
        setGifs((answer.gifs ?? []).flatMap((gif) => { const tidy = tidyGif(gif); return tidy && typeof gif.preview === 'string' ? [{ ...tidy, id: gif.id, preview: gif.preview }] : []; }));
        setState('done');
      } catch {
        if (!isDone) setState('GIFs couldn’t load. Try again.');
      }
    }, query ? 350 : 0);
    return () => { isDone = true; clearTimeout(timer); };
  }, [query]);
  return { gifs, state: isOff ? 'GIFs need Huddle’s server, which isn’t connected right now.' : state };
}

export function StickerPicker({ close, sendSticker, sendGif }: { close: () => void; sendSticker: (id: string) => void; sendGif: (gif: Gif) => void }) {
  const [tab, setTab] = useState<'stickers' | 'gifs'>('stickers');
  const [query, setQuery] = useState('');
  const { width, height } = useWindowDimensions();
  const { gifs, state } = useGifSearch(tab === 'gifs' ? query : '');
  const cell = (width - 16 * 2 - 10 * 3) / 4;
  const gifWidth = (width - 16 * 2 - 8) / 2;
  // GIFs in two columns that each fill from the top, as in WhatsApp.
  const columns: Found[][] = [[], []];
  const heights = [0, 0];
  for (const gif of gifs) { const at = heights[0]! <= heights[1]! ? 0 : 1; columns[at]!.push(gif); heights[at]! += gif.height / gif.width; }
  return (
    <Modal transparent visible animationType="slide" onRequestClose={close}>
      <Pressable aria-hidden onPress={close} style={{ flex: 1, backgroundColor: '#00000066' }} />
      <View style={{ height: height * 0.58, paddingTop: 8, borderTopLeftRadius: 26, borderTopRightRadius: 26, backgroundColor: '#1C1C1E', borderWidth: 1, borderColor: color.edge }}>
        <View style={{ alignSelf: 'center', width: 38, height: 5, borderRadius: 3, backgroundColor: '#48484A' }} />
        {/* Stickers or GIFs, side by side as in WhatsApp. */}
        <View style={[styles.row, { gap: 6, alignSelf: 'center', marginTop: 10, padding: 4, borderRadius: 20, backgroundColor: '#2C2C2E' }]}>
          {(['stickers', 'gifs'] as const).map((one) => (
            <Pressable key={one} role="tab" aria-selected={tab === one} onPress={() => setTab(one)}
              style={[styles.center, { height: 32, paddingHorizontal: 18, borderRadius: 16, backgroundColor: tab === one ? '#F5F5F7' : undefined }]}>
              <T bold size={14} tone={tab === one ? '#000000' : color.soft}>{t(one === 'gifs' ? 'GIFs' : 'Stickers')}</T>
            </Pressable>
          ))}
        </View>
        {tab === 'gifs' && (
          <View style={[styles.row, { gap: 8, marginHorizontal: 16, marginTop: 12, paddingHorizontal: 12, height: 40, borderRadius: 20, backgroundColor: '#2C2C2E' }]}>
            <Icon name="search" size={16} color={color.faint} />
            <TextInput value={query} onChangeText={setQuery} placeholder={t('Search GIPHY')} placeholderTextColor={color.faint} keyboardAppearance="dark" returnKeyType="search"
              accessibilityLabel={t('Search GIPHY')} style={{ flex: 1, fontSize: 16, color: color.white, paddingVertical: 0 }} />
            {!!query && <Pressable role="button" accessibilityLabel={t('Clear search')} hitSlop={8} onPress={() => setQuery('')}><Icon name="close" size={15} color={color.soft} /></Pressable>}
          </View>
        )}
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
          {tab === 'stickers' ? (
            <View style={[styles.row, { flexWrap: 'wrap', gap: 10 }]}>
              {stickers.map((sticker) => (
                <Pressable key={sticker.id} role="button" onPress={() => { sendSticker(sticker.id); close(); }}
                  style={({ pressed }) => [styles.center, { width: cell, height: cell * 1.05, borderRadius: 16, backgroundColor: pressed ? '#3A3A3C' : '#232325' }]}>
                  <StickerArt id={sticker.id} size={cell * 0.86} />
                </Pressable>
              ))}
            </View>
          ) : state === 'loading' ? <ActivityIndicator color={color.soft} style={{ marginTop: 30 }} />
            : state !== 'done' ? <T size={14} tone={color.muted} style={{ textAlign: 'center', marginTop: 30 }}>{t(state)}</T>
              : !gifs.length ? <T size={14} tone={color.muted} style={{ textAlign: 'center', marginTop: 30 }}>{t('No GIFs found')}</T> : (
                <>
                  <View style={[styles.row, { gap: 8, alignItems: 'flex-start' }]}>
                    {columns.map((column, i) => (
                      <View key={i} style={{ flex: 1, gap: 8 }}>
                        {column.map((gif) => (
                          <Pressable key={gif.id} role="button" accessibilityLabel={gif.title ? t('Send GIF: {title}', { title: gif.title }) : t('Send GIF')} onPress={() => { sendGif(gif); close(); }}>
                            <Image source={{ uri: gif.preview }} style={{ width: gifWidth, height: gifWidth * (gif.height / gif.width), borderRadius: 12, backgroundColor: '#2C2C2E' }} contentFit="cover" autoplay />
                          </Pressable>
                        ))}
                      </View>
                    ))}
                  </View>
                  <T size={11} tone={color.faint} style={{ textAlign: 'center', marginTop: 12 }}>Powered by GIPHY</T>
                </>
              )}
        </ScrollView>
      </View>
    </Modal>
  );
}
