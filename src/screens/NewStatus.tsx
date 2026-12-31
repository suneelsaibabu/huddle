// Posting a photo or video: it fills the screen, with tools to edit it, a caption box and a send button, as in other
// chat apps. Photos: Huddle's photo editor (PhotoEditor.tsx): crop, straighten, 16 filters and 11 adjustments, all
// saved into the photo. Videos: trim, a look and sound on or off, kept with the post and used when it
// plays, since Expo Go can't change a video file. Every change can be undone; Cancel throws them all away.
import * as Haptics from 'expo-haptics';
import { useEventListener } from 'expo';
import { useVideoPlayer, VideoView, type VideoThumbnail } from 'expo-video';
import { Image } from 'expo-image';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { PanResponder, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { Modal } from '../ui/Modal.tsx';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { statusVideoSeconds } from '../core/ads.ts';
import { t } from '../core/language.ts';
import { lookOf, looks, tidyTrim, type LookId } from '../core/photoLooks.ts';
import { AdjustTool, CropTool, Drag, HoldToCompare, LookPicker, Slider, edge, isEdited, renderPhoto, usePhotoSteps } from './PhotoEditor.tsx';
import { mediaURI, deleteMedia, keepEditedPhoto, type Media, type VideoEdit } from '../postMedia.ts';
import { AIWave } from '../ui/AIWave.tsx';
import { Icon, type IconName } from '../ui/icons.tsx';
import { KeyboardScreen, PlainButton, RoundButton, T, styles } from '../ui/kit.tsx';
import { color } from '../ui/theme.ts';
import { app } from '../appModel.ts';
import type { Song } from '../core/music.ts';
import { MusicPicker } from './MusicPicker.tsx';
import { DictateButton } from './Dictate.tsx';
import { SongLayer, SongPartBar } from '../ui/SongSticker.tsx';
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
  useSong(song?.preview, isPickingSong, song?.start);
  // Words on the picture, as in Instagram: 'new' while typing a new piece, or the id of the one being changed.
  const [words, setWords] = useState<PostWords[]>([]);
  const [editing, setEditing] = useState<string>();
  const shared = () => (words.length ? words : undefined);
  const uri = mediaURI(media);
  const isVideo = media.kind === 'video';
  // Every step, so each can be undone. A photo's steps are pictures in the cache until it's shared.
  const steps = usePhotoSteps(isVideo ? '' : uri, setProblem);
  const frame = useFirstFrame(isVideo ? uri : null);
  const { photos, photo, change, changeNow } = steps;
  const [videos, setVideos] = useState<VideoEdit[]>([{}]);
  const hasMeasured = useRef(false);
  const video = videos[videos.length - 1]!;
  const pickedLook: LookId = isVideo ? video.look ?? 'none' : photo?.look ?? 'none';
  const pickLook = (look: LookId) => (isVideo ? setVideos((before) => [...before, { ...video, look }]) : change({ look, strength: 1 }));
  // With Filters open, a swipe across the picture goes to the next filter (left) or the one before (right), as in Instagram.
  const lookNow = useRef({ isOn: false, picked: pickedLook, pick: pickLook });
  useEffect(() => { lookNow.current = { isOn: tool === 'looks', picked: pickedLook, pick: pickLook }; });
  // eslint-disable-next-line react-hooks/refs
  const lookSwipe = useMemo(() => PanResponder.create({
    onMoveShouldSetPanResponderCapture: (_, move) => lookNow.current.isOn && Math.abs(move.dx) > 18 && Math.abs(move.dx) > Math.abs(move.dy) * 2,
    onPanResponderTerminationRequest: () => false,
    onPanResponderRelease: (_, move) => {
      if (Math.abs(move.dx) < 40) return;
      const { picked, pick } = lookNow.current;
      const at = looks.findIndex((one) => one.id === picked);
      const next = looks[Math.min(looks.length - 1, Math.max(0, at + (move.dx < 0 ? 1 : -1)))];
      if (next && next.id !== picked) { void Haptics.selectionAsync(); pick(next.id); }
    },
  }), []);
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
    ? [{ id: 'trim', icon: 'scissors', name: 'Trim' }, { id: 'looks', icon: 'sparkle', name: 'Filters' }, { id: 'sound', icon: 'speaker', name: 'Sound' }]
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

      <View style={{ flex: 1 }} {...lookSwipe.panHandlers}>
        {isVideo ? <VideoPreview uri={uri} edit={song ? { ...video, muted: true } : video} measured={(seconds) => {
            // A video longer than a minute keeps its first minute, as in Instagram, and Trim opens to move them.
            if (seconds <= statusVideoSeconds + 0.5 || hasMeasured.current) return;
            hasMeasured.current = true;
            setVideos((before) => (before.length === 1 && before[0]!.end === undefined ? [{ ...before[0], ...tidyTrim(0, statusVideoSeconds, seconds, statusVideoSeconds) }] : before));
            setTool('trim');
          }} />
          : photo && tool === 'crop' ? <CropTool photo={photo} done={(cropped) => { change(cropped); setTool(undefined); }} />
          : photo ? <HoldToCompare photo={photo} /> : <View style={[StyleSheet.absoluteFill, styles.center]}><AIWave size={7} /></View>}
        {song && tool !== 'crop' && <SongLayer song={song} change={setSong} pick={() => setPickingSong(true)} />}
        {tool !== 'crop' && !!words.length && <WordsLayer words={words} change={setWords} edit={setEditing} />}
        {/* The tools, as in Instagram: round buttons down the right side. Tap one to open it, again to close it. Crop has its own Done and Cancel. */}
        {tool !== 'crop' && (
          <View style={{ position: 'absolute', right: 12, top: 12, gap: 12 }}>
            <SideButton label="Add words on the picture" disabled={words.length >= wordsMost} onPress={() => { setTool(undefined); setEditing('new'); }}>
              <T bold size={20} tone="#FFFFFF">Aa</T>
            </SideButton>
            {app.music.onPosts && <SideButton label={song ? 'Change song' : 'Add a song'} icon="music" isOn={!!song} onPress={() => { setTool(undefined); setPickingSong(true); }} />}
            {tools.map((one) => (
              <SideButton key={one.id} label={one.name} icon={one.id === 'sound' ? (video.muted ? 'speakerOff' : 'speaker') : one.icon} isOn={tool === one.id} disabled={!isVideo && !photo}
                onPress={() => (one.id === 'sound' ? setVideos((before) => [...before, { ...video, muted: !video.muted }]) : setTool(tool === one.id ? undefined : one.id))} />
            ))}
          </View>
        )}
      </View>
      {editing !== undefined && (
        <WordsEditor start={words.find((one) => one.id === editing)} done={(piece) => {
          setWords((before) => (editing === 'new' ? (piece ? [...before, piece].slice(0, wordsMost) : before) : piece ? before.map((one) => (one.id === editing ? piece : one)) : before.filter((one) => one.id !== editing)));
          setEditing(undefined);
        }} />
      )}
      {isPickingSong && <MusicPicker close={() => setPickingSong(false)} pick={(picked) => { setSong(picked); setPickingSong(false); }} />}

      {tool === 'looks' && (
        <LookPicker picked={pickedLook} photo={isVideo ? undefined : photo} frame={frame} pick={pickLook} />
      )}
      {tool === 'looks' && !isVideo && photo && photo.look !== 'none' && (
        <Slider label={t('Strength')} value={photo.strength} low={0} high={1} change={(strength, isFirst) => changeNow({ strength }, isFirst)} />
      )}
      {tool === 'adjust' && photo && (
        <AdjustTool adjust={photo.adjust} change={(adjust, isFirst) => changeNow({ adjust }, isFirst)} />
      )}
      {tool === 'trim' && <TrimTool uri={uri} edit={video} change={(next, isFirst) => setVideos((before) => [...(isFirst ? before : before.slice(0, -1)), { ...video, ...next }])} />}

      {/* Which 15 seconds of the song play, as in Instagram. */}
      {song && tool === undefined && <View style={{ paddingTop: 6 }}><SongPartBar song={song} change={setSong} /></View>}
      {!!problem && <T size={13} tone="#FF6961" style={{ paddingHorizontal: 16 }}>{problem}</T>}
      {tool !== 'crop' && (
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 10, paddingHorizontal: 12, paddingTop: 6, paddingBottom: insets.bottom + 10, backgroundColor: 'rgba(0, 0, 0, 0.85)' }}>
          <TextInput accessibilityLabel={t('Add a caption')} placeholder={t('Add a caption')} placeholderTextColor={color.faint} value={caption} onChangeText={setCaption}
            maxLength={140} multiline keyboardAppearance="dark"
            style={{ flex: 1, minHeight: 46, maxHeight: 110, borderRadius: 23, borderWidth: 1, borderColor: color.fieldLine, backgroundColor: color.field, paddingHorizontal: 16, paddingTop: 12, paddingBottom: 12, fontSize: 16, color: color.white }} />
          <DictateButton text={caption} setText={setCaption} size={46} />
          {isSaving ? <View style={[styles.center, { width: 46, height: 46 }]}><AIWave size={5} /></View>
            : <RoundButton icon="send" label="Share to Status" finish="silver" size={46} onPress={() => void send()} />}
        </View>
      )}
    </KeyboardScreen>
  );
}

/** One round button down the right side of the editor, as in Instagram: white when its tool is open. */
function SideButton({ label, icon, isOn, disabled, onPress, children }: { label: string; icon?: IconName; isOn?: boolean; disabled?: boolean; onPress: () => void; children?: ReactNode }) {
  return (
    <Pressable role="button" accessibilityLabel={t(label)} aria-selected={isOn} disabled={disabled} hitSlop={4} onPress={() => { void Haptics.selectionAsync(); onPress(); }}
      style={({ pressed }) => [styles.center, { width: 50, height: 50, borderRadius: 25, backgroundColor: isOn ? '#F5F5F7' : pressed ? '#FFFFFF40' : 'rgba(30, 30, 32, 0.62)', opacity: disabled ? 0.4 : 1 }]}>
      {children ?? (icon && <Icon name={icon} size={23} color={isOn ? '#000000' : '#FFFFFF'} />)}
    </Pressable>
  );
}

const tidyVideoEdit = (edit: VideoEdit): VideoEdit | undefined => {
  const kept: VideoEdit = { ...(edit.start !== undefined && { start: edit.start }), ...(edit.end !== undefined && { end: edit.end }), ...(edit.look && edit.look !== 'none' && { look: edit.look }), ...(edit.muted && { muted: true }) };
  return Object.keys(kept).length ? kept : undefined;
};

/** A video looping between its trim, with its look over it and its sound on or off. */
function VideoPreview({ uri, edit, measured }: { uri: string; edit: VideoEdit; /** Gets the video's length once it's known. */ measured?: (seconds: number) => void }) {
  const player = useVideoPlayer(uri, (made) => { made.loop = true; made.timeUpdateEventInterval = 0.2; made.play(); });
  useEventListener(player, 'statusChange', ({ status }) => { if (status === 'readyToPlay' && player.duration) measured?.(player.duration); });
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

/**
 * Pick the start and end of the clip, a minute at most, as in Instagram: a strip of frames from the video, with a white
 * frame whose sides drag. Outside the frame is dimmed.
 */
function TrimTool({ uri, edit, change }: { uri: string; edit: VideoEdit; change: (next: VideoEdit, isFirst: boolean) => void }) {
  const [duration, setDuration] = useState(0);
  const [frames, setFrames] = useState<VideoThumbnail[]>([]);
  const probe = useVideoPlayer(uri);
  useEventListener(probe, 'statusChange', ({ status }) => {
    if (status !== 'readyToPlay' || duration) return;
    const length = probe.duration;
    setDuration(length);
    // Ten frames across the whole video, small so they come quickly.
    const times = Array.from({ length: 10 }, (_, i) => (length * (i + 0.5)) / 10);
    probe.generateThumbnailsAsync(times, { maxWidth: 120, maxHeight: 200 }).then(setFrames).catch(() => {});
  });
  const [width, setWidth] = useState(0);
  const start = edit.start ?? 0;
  const end = edit.end ?? Math.min(duration, statusVideoSeconds);
  const from = useRef(0);
  const isFirst = useRef(true);
  const dragFrom = (side: 'start' | 'end') => { from.current = side === 'start' ? start : end; isFirst.current = true; };
  // Holding the middle of the box slides the whole clip, keeping its length, as in Instagram.
  const slideFrom = useRef({ start: 0, end: 0 });
  const slideTo = (dx: number) => {
    if (!width || !duration) return;
    const length = slideFrom.current.end - slideFrom.current.start;
    const next = Math.min(Math.max(0, slideFrom.current.start + (dx / width) * duration), Math.max(0, duration - length));
    change(tidyTrim(next, next + length, duration, statusVideoSeconds), isFirst.current);
    isFirst.current = false;
  };
  const dragTo = (side: 'start' | 'end', dx: number) => {
    if (!width || !duration) return;
    const seconds = from.current + (dx / width) * duration;
    change(tidyTrim(side === 'start' ? seconds : start, side === 'end' ? seconds : end, duration, statusVideoSeconds), isFirst.current);
    isFirst.current = false;
  };
  if (!duration) return <View style={[styles.center, { height: 76 }]}><AIWave size={5} /></View>;
  const x = (seconds: number) => (seconds / duration) * width;
  const handle = 16;
  return (
    <View style={{ paddingHorizontal: 20, paddingVertical: 8, gap: 8 }}>
      <View onLayout={(event) => setWidth(event.nativeEvent.layout.width)} style={{ height: 56, borderRadius: 8, overflow: 'hidden', backgroundColor: '#2C2C2E' }}>
        {/* The video's frames, side by side. */}
        <View pointerEvents="none" style={[StyleSheet.absoluteFill, { flexDirection: 'row' }]}>
          {frames.map((frame, i) => <Image key={i} source={frame} contentFit="cover" style={{ flex: 1, height: '100%' }} />)}
        </View>
        {width > 0 && (
          <>
            <View pointerEvents="none" style={{ position: 'absolute', left: 0, width: x(start), top: 0, bottom: 0, backgroundColor: '#000000A6' }} />
            <View pointerEvents="none" style={{ position: 'absolute', left: x(end), right: 0, top: 0, bottom: 0, backgroundColor: '#000000A6' }} />
            <View pointerEvents="none" style={{ position: 'absolute', left: x(start), width: x(end) - x(start), top: 0, bottom: 0, borderRadius: 8, borderTopWidth: 3, borderBottomWidth: 3, borderColor: '#FFFFFF' }} />
            <Drag start={() => { slideFrom.current = { start, end }; isFirst.current = true; }} move={slideTo} label={t('Move the clip')}
              style={{ position: 'absolute', left: x(start) + handle, width: Math.max(0, x(end) - x(start) - handle * 2), top: 0, bottom: 0 }} />
            {[start, end].map((seconds, i) => (
              <Drag key={i} start={() => dragFrom(i ? 'end' : 'start')} move={(dx) => dragTo(i ? 'end' : 'start', dx)} label={i ? t('End of the clip') : t('Start of the clip')}
                style={{ position: 'absolute', left: x(seconds) - (i ? handle : 0), width: handle, top: 0, bottom: 0, borderTopLeftRadius: i ? 0 : 8, borderBottomLeftRadius: i ? 0 : 8, borderTopRightRadius: i ? 8 : 0, borderBottomRightRadius: i ? 8 : 0, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' }}>
                <View style={{ width: 3, height: 18, borderRadius: 2, backgroundColor: '#00000066' }} />
              </Drag>
            ))}
          </>
        )}
      </View>
      <T size={12} tone={color.muted} style={{ textAlign: 'center', fontVariant: ['tabular-nums'] }}>{t('{start}s to {end}s · {length} seconds', { start: start.toFixed(1), end: end.toFixed(1), length: (end - start).toFixed(1) })}</T>
    </View>
  );
}

/** One picture from early in a video, for the filter buttons to show the video itself. */
function useFirstFrame(uri: string | null) {
  const [frame, setFrame] = useState<VideoThumbnail>();
  const probe = useVideoPlayer(uri);
  useEventListener(probe, 'statusChange', ({ status }) => {
    if (status !== 'readyToPlay' || frame) return;
    probe.generateThumbnailsAsync([Math.min(0.5, probe.duration / 2)], { maxWidth: 160, maxHeight: 160 }).then((made) => setFrame(made[0])).catch(() => {});
  });
  return frame;
}
