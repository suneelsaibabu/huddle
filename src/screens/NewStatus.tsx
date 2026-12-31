// Posting a photo or video: it fills the screen, with tools to edit it, a caption box and a send button, as in other
// chat apps. Photos: Huddle's photo editor (PhotoEditor.tsx): crop, straighten, 16 filters and 11 adjustments, all
// saved into the photo. Videos: trim, a look and sound on or off, kept with the post and used when it
// plays, since Expo Go can't change a video file. Every change can be undone; Cancel throws them all away.
import * as Haptics from 'expo-haptics';
import { useEventListener } from 'expo';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';
import { Modal } from '../ui/Modal.tsx';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { maxVideoSeconds } from '../core/ads.ts';
import { t } from '../core/language.ts';
import { lookOf, tidyTrim, type LookId } from '../core/photoLooks.ts';
import { AdjustTool, CropTool, Drag, HoldToCompare, LookPicker, Slider, edge, isEdited, renderPhoto, usePhotoSteps } from './PhotoEditor.tsx';
import { mediaURI, deleteMedia, keepEditedPhoto, type Media, type VideoEdit } from '../postMedia.ts';
import { AIWave } from '../ui/AIWave.tsx';
import { Icon, type IconName } from '../ui/icons.tsx';
import { KeyboardScreen, PlainButton, RoundButton, T, styles } from '../ui/kit.tsx';
import { color } from '../ui/theme.ts';
import { app } from '../appModel.ts';
import type { Song } from '../core/music.ts';
import { MusicPicker } from './MusicPicker.tsx';
import { SongLayer } from '../ui/SongSticker.tsx';
import { useSong } from '../ui/songPlayer.ts';
import { wordsMost, type PostWords } from '../core/postWords.ts';
import { WordsEditor, WordsLayer } from '../ui/PostWords.tsx';

type Props = { media: Media; cancel: () => void; share: (caption: string, media: Media, song?: Song, words?: PostWords[]) => void; /** What was already typed in the status box, so words and picture go as one post. */ caption?: string };

/** A modal covers the whole phone, notch included, so it measures the phone's own edges rather than the app's. */
export function NewStatus(props: Props) {
  const drop = () => { deleteMedia(props.media); props.cancel(); };
  return (
    <Modal visible animationType="slide" presentationStyle="fullScreen" statusBarTranslucent onRequestClose={drop}>
      {/* Drags inside a modal need their own gesture root. */}
      <GestureHandlerRootView style={{ flex: 1 }}><SafeAreaProvider><Composer {...props} /></SafeAreaProvider></GestureHandlerRootView>
    </Modal>
  );
}

type Tool = 'crop' | 'looks' | 'adjust' | 'trim' | 'sound';

function Composer({ media, cancel, share, caption: typed = '' }: Props) {
  const insets = useSafeAreaInsets();
  const [caption, setCaption] = useState(typed);
  const [tool, setTool] = useState<Tool>();
  const [isSaving, setSaving] = useState(false);
  const [problem, setProblem] = useState<string>();
  // A song on the photo or video, as in Instagram. It plays here as friends will hear it; a video with a song plays without its own sound.
  const [song, setSong] = useState<Song>();
  const [isPickingSong, setPickingSong] = useState(false);
  useSong(song?.preview, isPickingSong);
  // Words on the picture, as in Instagram: 'new' while typing a new piece, or the id of the one being changed.
  const [words, setWords] = useState<PostWords[]>([]);
  const [editing, setEditing] = useState<string>();
  const shared = () => (words.length ? words : undefined);
  const uri = mediaURI(media);
  const isVideo = media.kind === 'video';
  // Every step, so each can be undone. A photo's steps are pictures in the cache until it's shared.
  const steps = usePhotoSteps(isVideo ? '' : uri, setProblem);
  const { photos, photo, change, changeNow } = steps;
  const [videos, setVideos] = useState<VideoEdit[]>([{}]);
  const video = videos[videos.length - 1]!;
  const canUndo = isVideo ? videos.length > 1 : steps.canUndo;
  const undo = () => { if (isVideo) { void Haptics.selectionAsync(); setVideos((before) => before.slice(0, -1)); } else steps.undo(); };
  // Cancelling throws the copied file away, so nothing is left behind.
  const drop = () => { deleteMedia(media); cancel(); };

  const send = async () => {
    if (isSaving) return;
    setSaving(true); setProblem(undefined);
    try {
      if (isVideo) share(caption.trim(), { ...media, edit: tidyVideoEdit(video) }, song, shared());
      else if (!photo || !isEdited(photos)) share(caption.trim(), media, song, shared());
      else share(caption.trim(), await keepEditedPhoto(media, await renderPhoto(photo)), song, shared());
    } catch {
      setProblem(t('Couldn’t save the edited photo. Try again.'));
    } finally {
      setSaving(false);
    }
  };

  const tools: { id: Tool; icon: IconName; name: string }[] = isVideo
    ? [{ id: 'trim', icon: 'video', name: 'Trim' }, { id: 'looks', icon: 'sparkle', name: 'Filters' }, { id: 'sound', icon: 'speaker', name: 'Sound' }]
    : [{ id: 'crop', icon: 'crop', name: 'Crop' }, { id: 'looks', icon: 'sparkle', name: 'Filters' }, { id: 'adjust', icon: 'sliders', name: 'Adjust' }];
  return (
    <KeyboardScreen style={{ backgroundColor: color.black }}>
      <View style={{ paddingTop: insets.top + 8, paddingHorizontal: 10, paddingBottom: 8, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <PlainButton icon="close" label="Cancel" tone={color.white} onPress={drop}
          style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: 'rgba(255, 255, 255, 0.08)', borderWidth: 1, borderColor: edge }} />
        <T bold size={16} style={{ flex: 1, textAlign: 'center' }}>{t(isVideo ? 'Video' : 'Photo')}</T>
        <Pressable role="button" accessibilityLabel={t('Undo')} disabled={!canUndo} onPress={undo}
          style={[styles.row, { gap: 5, height: 36, paddingHorizontal: 12, borderRadius: 18, borderWidth: 1, borderColor: edge, opacity: canUndo ? 1 : 0.35 }]}>
          <Icon name="undo" size={15} color={color.white} /><T bold size={13}>{t('Undo')}</T>
        </Pressable>
      </View>

      <View style={{ flex: 1 }}>
        {isVideo ? <VideoPreview uri={uri} edit={song ? { ...video, muted: true } : video} />
          : photo && tool === 'crop' ? <CropTool photo={photo} done={(cropped) => { change(cropped); setTool(undefined); }} />
          : photo ? <HoldToCompare photo={photo} /> : <View style={[StyleSheet.absoluteFill, styles.center]}><AIWave size={7} /></View>}
        {song && tool !== 'crop' && <SongLayer song={song} change={setSong} pick={() => setPickingSong(true)} />}
        {tool !== 'crop' && !!words.length && <WordsLayer words={words} change={setWords} edit={setEditing} />}
      </View>
      {editing !== undefined && (
        <WordsEditor start={words.find((one) => one.id === editing)} done={(piece) => {
          setWords((before) => (editing === 'new' ? (piece ? [...before, piece].slice(0, wordsMost) : before) : piece ? before.map((one) => (one.id === editing ? piece : one)) : before.filter((one) => one.id !== editing)));
          setEditing(undefined);
        }} />
      )}
      {isPickingSong && <MusicPicker close={() => setPickingSong(false)} pick={(picked) => { setSong(picked); setPickingSong(false); }} />}

      {tool === 'looks' && (
        <LookPicker picked={isVideo ? video.look ?? 'none' : photo?.look ?? 'none'} photo={isVideo ? undefined : photo}
          pick={(look) => (isVideo ? setVideos((before) => [...before, { ...video, look }]) : change({ look, strength: 1 }))} />
      )}
      {tool === 'looks' && !isVideo && photo && photo.look !== 'none' && (
        <Slider label={t('Strength')} value={photo.strength} low={0} high={1} change={(strength, isFirst) => changeNow({ strength }, isFirst)} />
      )}
      {tool === 'adjust' && photo && (
        <AdjustTool adjust={photo.adjust} change={(adjust, isFirst) => changeNow({ adjust }, isFirst)} />
      )}
      {tool === 'trim' && <TrimTool uri={uri} edit={video} change={(next, isFirst) => setVideos((before) => [...(isFirst ? before : before.slice(0, -1)), { ...video, ...next }])} />}
      {tool === 'sound' && (
        <Pressable role="switch" aria-checked={!video.muted} onPress={() => { void Haptics.selectionAsync(); setVideos((before) => [...before, { ...video, muted: !video.muted }]); }}
          style={[styles.row, { gap: 12, marginHorizontal: 16, marginBottom: 6, padding: 14, borderRadius: 16, backgroundColor: color.card }]}>
          <Icon name={video.muted ? 'speakerOff' : 'speaker'} size={20} color={color.white} />
          <T bold size={15} style={{ flex: 1 }}>{video.muted ? t('Sound off') : t('Sound on')}</T>
          <T size={13} tone={color.muted}>{t('Tap to change')}</T>
        </Pressable>
      )}

      {/* The tools: tap one to open it, again to close it. Crop has its own Done and Cancel. */}
      {tool !== 'crop' && (
        <View style={[styles.row, { justifyContent: 'center', gap: 8, paddingHorizontal: 12, paddingVertical: 8, flexWrap: 'wrap' }]}>
          {/* Words on the picture, as in Instagram. */}
          <Pressable role="button" accessibilityLabel={t('Add words on the picture')} disabled={words.length >= wordsMost} onPress={() => { void Haptics.selectionAsync(); setTool(undefined); setEditing('new'); }}
            style={[styles.row, { gap: 6, height: 38, paddingHorizontal: 14, borderRadius: 19, borderWidth: 1, borderColor: edge, opacity: words.length >= wordsMost ? 0.4 : 1 }]}>
            <T bold size={15}>Aa</T>
            <T bold size={13}>{t('Text')}</T>
          </Pressable>
          {app.music.onPosts && (
            <Pressable role="button" accessibilityLabel={t(song ? 'Change song' : 'Add a song')} onPress={() => { void Haptics.selectionAsync(); setTool(undefined); setPickingSong(true); }}
              style={[styles.row, { gap: 6, height: 38, paddingHorizontal: 14, borderRadius: 19, borderWidth: 1, borderColor: song ? '#F5F5F7' : edge, backgroundColor: song ? '#F5F5F7' : 'transparent' }]}>
              <Icon name="music" size={15} color={song ? '#000000' : color.white} />
              <T bold size={13} tone={song ? '#000000' : color.white}>{t('Music')}</T>
            </Pressable>
          )}
          {tools.map((one) => {
            const isOn = tool === one.id;
            return (
              <Pressable key={one.id} role="button" aria-selected={isOn} accessibilityLabel={t(one.name)} disabled={!isVideo && !photo}
                onPress={() => { void Haptics.selectionAsync(); setTool(isOn ? undefined : one.id); }}
                style={[styles.row, { gap: 6, height: 38, paddingHorizontal: 14, borderRadius: 19, borderWidth: 1, borderColor: isOn ? '#F5F5F7' : edge, backgroundColor: isOn ? '#F5F5F7' : 'transparent' }]}>
                <Icon name={one.icon} size={15} color={isOn ? '#000000' : color.white} />
                <T bold size={13} tone={isOn ? '#000000' : color.white}>{t(one.name)}</T>
              </Pressable>
            );
          })}
        </View>
      )}
      {!!problem && <T size={13} tone="#FF6961" style={{ paddingHorizontal: 16 }}>{problem}</T>}
      {tool !== 'crop' && (
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 10, paddingHorizontal: 12, paddingTop: 6, paddingBottom: insets.bottom + 10, backgroundColor: 'rgba(0, 0, 0, 0.85)' }}>
          <TextInput accessibilityLabel={t('Add a caption')} placeholder={t('Add a caption')} placeholderTextColor={color.faint} value={caption} onChangeText={setCaption}
            maxLength={140} multiline keyboardAppearance="dark"
            style={{ flex: 1, minHeight: 46, maxHeight: 110, borderRadius: 23, borderWidth: 1, borderColor: color.fieldLine, backgroundColor: color.field, paddingHorizontal: 16, paddingTop: 12, paddingBottom: 12, fontSize: 16, color: color.white }} />
          {isSaving ? <View style={[styles.center, { width: 46, height: 46 }]}><AIWave size={5} /></View>
            : <RoundButton icon="send" label="Share to Status" finish="silver" size={46} onPress={() => void send()} />}
        </View>
      )}
    </KeyboardScreen>
  );
}

const tidyVideoEdit = (edit: VideoEdit): VideoEdit | undefined => {
  const kept: VideoEdit = { ...(edit.start !== undefined && { start: edit.start }), ...(edit.end !== undefined && { end: edit.end }), ...(edit.look && edit.look !== 'none' && { look: edit.look }), ...(edit.muted && { muted: true }) };
  return Object.keys(kept).length ? kept : undefined;
};

/** A video looping between its trim, with its look over it and its sound on or off. */
function VideoPreview({ uri, edit }: { uri: string; edit: VideoEdit }) {
  const player = useVideoPlayer(uri, (made) => { made.loop = true; made.timeUpdateEventInterval = 0.2; made.play(); });
  useTrim(player, edit);
  return <PlayingVideo player={player} look={edit.look} />;
}

/** Keeps a playing video between its trim, with its sound on or off. The player is the video's, so it's changed directly. */
export function useTrim(player: ReturnType<typeof useVideoPlayer>, edit: VideoEdit) {
  const seek = (to: number) => player.seekBy(to - player.currentTime);
  useEffect(() => { player.muted = !!edit.muted; }, [player, edit.muted]); // eslint-disable-line react-hooks/immutability
  useEffect(() => { if (edit.start !== undefined) player.seekBy(edit.start - player.currentTime); }, [player, edit.start]);
  useEventListener(player, 'timeUpdate', ({ currentTime }) => {
    if ((edit.end !== undefined && currentTime >= edit.end) || (edit.start !== undefined && currentTime < edit.start - 0.3)) seek(edit.start ?? 0);
  });
}

/** A video with its look laid over it. Used in the editor and in Status. */
export function PlayingVideo({ player, look }: { player: ReturnType<typeof useVideoPlayer>; look?: LookId }) {
  const over = lookOf(look).over;
  return (
    <View style={StyleSheet.absoluteFill}>
      <VideoView player={player} contentFit="contain" nativeControls={false} style={StyleSheet.absoluteFill} />
      {over && <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: over.color, mixBlendMode: over.blend }]} />}
    </View>
  );
}

/** Pick the start and end of the clip, 30 seconds at most, on a bar the length of the video. */
function TrimTool({ uri, edit, change }: { uri: string; edit: VideoEdit; change: (next: VideoEdit, isFirst: boolean) => void }) {
  const [duration, setDuration] = useState(0);
  const probe = useVideoPlayer(uri);
  useEventListener(probe, 'statusChange', ({ status }) => { if (status === 'readyToPlay') setDuration(probe.duration); });
  const [width, setWidth] = useState(0);
  const start = edit.start ?? 0;
  const end = edit.end ?? Math.min(duration, maxVideoSeconds);
  const from = useRef(0);
  const isFirst = useRef(true);
  const dragFrom = (side: 'start' | 'end') => { from.current = side === 'start' ? start : end; isFirst.current = true; };
  const dragTo = (side: 'start' | 'end', dx: number) => {
    if (!width || !duration) return;
    const seconds = from.current + (dx / width) * duration;
    change(tidyTrim(side === 'start' ? seconds : start, side === 'end' ? seconds : end, duration, maxVideoSeconds), isFirst.current);
    isFirst.current = false;
  };
  if (!duration) return <View style={[styles.center, { height: 70 }]}><AIWave size={5} /></View>;
  const x = (seconds: number) => (seconds / duration) * width;
  return (
    <View style={{ paddingHorizontal: 24, paddingVertical: 8, gap: 6 }}>
      <View onLayout={(event) => setWidth(event.nativeEvent.layout.width)} style={{ height: 44, borderRadius: 10, backgroundColor: '#2C2C2E', justifyContent: 'center' }}>
        {width > 0 && (
          <>
            <View pointerEvents="none" style={{ position: 'absolute', left: x(start), width: x(end) - x(start), top: 0, bottom: 0, borderRadius: 10, borderWidth: 3, borderColor: '#F5C451', backgroundColor: '#F5C45126' }} />
            {[start, end].map((seconds, i) => (
              <Drag key={i} start={() => dragFrom(i ? 'end' : 'start')} move={(dx) => dragTo(i ? 'end' : 'start', dx)} label={i ? t('End of the clip') : t('Start of the clip')}
                style={{ position: 'absolute', left: x(seconds) - (i ? 18 : 0), width: 18, top: 0, bottom: 0, borderRadius: 6, backgroundColor: '#F5C451', alignItems: 'center', justifyContent: 'center' }}>
                <View style={{ width: 3, height: 16, borderRadius: 2, backgroundColor: '#00000088' }} />
              </Drag>
            ))}
          </>
        )}
      </View>
      <T size={12} tone={color.muted} style={{ textAlign: 'center' }}>{t('{start}s to {end}s · {length} seconds', { start: start.toFixed(1), end: end.toFixed(1), length: (end - start).toFixed(1) })}</T>
    </View>
  );
}
