// Live video through LiveKit. Expo Go can't run it (it needs native code), so LiveKit is loaded only in Huddle's own
// build; in Expo Go, and when the server has no LiveKit keys, the call screens show the person's picture instead.
import Constants, { ExecutionEnvironment } from 'expo-constants';
import * as Haptics from 'expo-haptics';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Platform, Pressable, Text, View, type ViewStyle } from 'react-native';
import type { LocalVideoTrack } from 'livekit-client';
import { t } from '../core/language.ts';
import { Icon } from './icons.tsx';

type LiveKitNative = typeof import('@livekit/react-native');
type LiveKitClient = typeof import('livekit-client');

/** Where to join and the pass to get in, from Huddle's server. */
export type VideoPass = { url: string; token: string };

let loaded: { native: LiveKitNative; client: LiveKitClient } | null | undefined;
/** LiveKit, if this build has it: never in Expo Go. */
function liveKit() {
  if (loaded !== undefined) return loaded;
  if (Constants.executionEnvironment === ExecutionEnvironment.StoreClient) return (loaded = null);
  try {
    // Loaded here, not at the top, so Expo Go never runs LiveKit's native code.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const native = require('@livekit/react-native') as LiveKitNative;
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const client = require('livekit-client') as LiveKitClient;
    native.registerGlobals();
    loaded = { native, client };
  } catch { loaded = null; }
  return loaded;
}

/** The call sound's starts and stops, one after another. */
let audioTurns: Promise<unknown> = Promise.resolve();

/** Whether video can play here: Huddle's own build, not Expo Go. */
export const canPlayVideo = () => !!liveKit();

/**
 * A LiveKit room filling its parent: the other person's camera, and (when `sends`) a small picture of your own.
 * `fallback` shows while no one's camera is on, and wherever LiveKit can't run.
 */
/** `isSolo`: a host on a group live sees their own camera full screen. */
export function LiveVideo({ pass, sends, isSolo, fallback, style, canSwap = true, over }: { pass?: VideoPass | null; sends: boolean; isSolo?: boolean; fallback: ReactNode; style?: ViewStyle; /** Whether tapping your small picture swaps it with theirs. Off while a date's video is still blurred. */ canSwap?: boolean; /** Drawn over their video but under your own small picture, such as a date's blur, so you still see yourself. */ over?: ReactNode }) {
  const kit = liveKit();
  if (!kit || !pass) return <View style={[{ flex: 1 }, style]}>{fallback}{over}</View>;
  const { LiveKitRoom } = kit.native;
  return (
    <View style={[{ flex: 1 }, style]}>
      <LiveKitRoom serverUrl={pass.url} token={pass.token} connect audio={sends} video={sends}>
        <Tracks kit={kit} sends={sends} isSolo={isSolo} fallback={fallback} canSwap={canSwap} over={over} />
      </LiveKitRoom>
    </View>
  );
}

function Tracks({ kit, sends, isSolo, fallback, canSwap, over, onlyTheirs }: { kit: NonNullable<typeof loaded>; sends: boolean; isSolo?: boolean; fallback: ReactNode; canSwap: boolean; over?: ReactNode; /** Only the other person's camera, as in a call made small. */ onlyTheirs?: boolean }) {
  const tracks = kit.native.useTracks([kit.client.Track.Source.Camera]);
  const { VideoTrack, isTrackReference } = kit.native;
  const theirs = tracks.find((track) => isTrackReference(track) && !track.participant.isLocal);
  const mine = tracks.find((track) => isTrackReference(track) && track.participant.isLocal);
  // Front or back camera. Only the front one is shown mirrored, the way a mirror looks.
  const [facing, setFacing] = useState<'user' | 'environment'>('user');
  const [isFlipping, setFlipping] = useState(false);
  const flip = async () => {
    const track = mine && isTrackReference(mine) ? mine.publication.track as LocalVideoTrack | undefined : undefined;
    if (!track || isFlipping) return;
    const next = facing === 'user' ? 'environment' : 'user';
    void Haptics.selectionAsync();
    setFlipping(true);
    try { await track.restartTrack({ facingMode: next }); setFacing(next); } catch { /* This phone has one camera, or it's busy: keep the one on. */ }
    setFlipping(false);
  };
  const isMirrored = facing === 'user';
  // Tapping the small picture swaps it with the big one, as on FaceTime.
  const [swapped, setSwapped] = useState(false);
  const isSwapped = swapped && canSwap && !isSolo;
  const big = theirs && isTrackReference(theirs) ? <VideoTrack trackRef={theirs} objectFit="cover" style={{ flex: 1 }} /> : fallback;
  const flipButton = (
    <Pressable role="button" accessibilityLabel={t('Flip camera')} hitSlop={8} disabled={isFlipping} onPress={() => void flip()}
      style={({ pressed }) => ({ width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: pressed ? '#FFFFFF40' : '#00000073', borderWidth: 1, borderColor: '#FFFFFF33', opacity: isFlipping ? 0.5 : 1 })}>
      <Icon name="flipCamera" size={20} color="#FFFFFF" />
    </Pressable>
  );
  if (onlyTheirs) return <View style={{ flex: 1 }}>{big}</View>;
  return (
    <View style={{ flex: 1 }}>
      {(isSolo || isSwapped) && mine && isTrackReference(mine) ? <VideoTrack trackRef={mine} objectFit="cover" mirror={isMirrored} style={{ flex: 1 }} /> : big}
      {over}
      {sends && !isSolo && mine && isTrackReference(mine) && (
        <Pressable role="button" accessibilityLabel={t('Swap pictures')} disabled={!canSwap} onPress={() => { void Haptics.selectionAsync(); setSwapped(!swapped); }}
          style={{ position: 'absolute', right: 14, top: 120, width: 104, height: 150, borderRadius: 18, overflow: 'hidden', borderWidth: 1, borderColor: '#FFFFFF33', backgroundColor: '#111' }}>
          {isSwapped ? <View pointerEvents="none" style={{ flex: 1 }}>{big}</View> : <VideoTrack trackRef={mine} objectFit="cover" mirror={isMirrored} style={{ flex: 1 }} />}
        </Pressable>
      )}
      {/* Flip camera: under your own small picture, or at the right when your camera fills the screen. */}
      {sends && mine && isTrackReference(mine) && <View style={{ position: 'absolute', right: isSolo ? 16 : 46, top: isSolo ? 130 : 278 }}>{flipButton}</View>}
    </View>
  );
}

/**
 * A call between two friends: sound always, cameras on a video call. The mic, camera and loudspeaker follow the call
 * screen's buttons. Voice calls start on the earpiece and video calls on the loudspeaker, as on other phones.
 */
export function CallRoom({ pass, isVideo, isMuted, isCameraOff, isSpeakerOn, fallback, connected, headsetIn, isSmall = false, isGroup = false }: {
  /** Made small: only their camera shows. */ isSmall?: boolean; /** A group call: everyone's camera in a grid. */ isGroup?: boolean;
  pass?: VideoPass | null; isVideo: boolean; isMuted: boolean; isCameraOff: boolean; isSpeakerOn: boolean; fallback: ReactNode; /** Headphones or Bluetooth came in during the call: the loudspeaker should go off. */ headsetIn?: () => void; /** Says when the other person's sound has arrived. */ connected?: (isConnected: boolean) => void;
}) {
  const kit = liveKit();
  const [isStarted, setStarted] = useState(false);
  useEffect(() => {
    if (!kit) return;
    const { AudioSession } = kit.native;
    let isOver = false;
    // Calls one after another: this call's sound starts only once the last call's has finished stopping, or that stop
    // would silence this call. Starts and stops take turns.
    const starting = audioTurns.then(async () => {
      try {
        await AudioSession.configureAudio({ ios: { defaultOutput: isVideo ? 'speaker' : 'earpiece' }, android: { preferredOutputList: isVideo ? ['bluetooth', 'headset', 'speaker', 'earpiece'] : ['bluetooth', 'headset', 'earpiece', 'speaker'], audioTypeOptions: kit.native.AndroidAudioTypePresets.communication } });
        await AudioSession.startAudioSession();
      } catch { /* The call still connects; the phone picks where sound plays. */ }
    });
    audioTurns = starting;
    void starting.then(() => { if (!isOver) setStarted(true); });
    return () => { isOver = true; audioTurns = audioTurns.then(() => AudioSession.stopAudioSession()).catch(() => {}); };
  }, [kit, isVideo]);
  // The loudspeaker, or back to the earpiece (or headphones, when they're in).
  useEffect(() => {
    if (!kit || !isStarted) return;
    const { AudioSession } = kit.native;
    if (Platform.OS === 'ios') {
      // On iPhone, "default" alone stays on the loudspeaker while the session says "default to speaker" or is in video mode,
      // so turning the speaker off did nothing. Set the session for the earpiece (voice chat) or the speaker (video chat) first.
      const sound = {
        audioCategory: 'playAndRecord' as const,
        audioCategoryOptions: ['allowBluetooth' as const, 'allowBluetoothA2DP' as const, 'allowAirPlay' as const, ...(isSpeakerOn ? ['defaultToSpeaker' as const] : [])],
        audioMode: isSpeakerOn ? 'videoChat' as const : 'voiceChat' as const,
      };
      // LiveKit sets iPhone's sound up again, preferring the loudspeaker, each time the call's audio starts or changes,
      // which undid the switch. Its automatic setup is told to use this choice too, so it sticks.
      try { kit.native.AudioDeviceModule.setAutomaticAudioSessionConfiguration({ recording: sound, recordingWithoutVoiceProcessing: sound, playout: sound, deactivateOnStop: true }); } catch { /* older LiveKit: the line below still switches it */ }
      const apply = () => void AudioSession.setAppleAudioConfiguration(sound).catch(() => {}).then(() => AudioSession.selectAudioOutput(isSpeakerOn ? 'force_speaker' : 'default')).catch(() => {});
      apply();
      // The call's sound engine starts a moment after joining, and again when the other person's sound arrives, and
      // can move the sound back then: the choice is set again after each of those.
      const timers = [1200, 3000, 6000].map((wait) => setTimeout(apply, wait));
      return () => timers.forEach(clearTimeout);
    }
  }, [kit, isStarted, isSpeakerOn]);
  // Android: picking an output by hand overrides the automatic order, so Bluetooth and headphones have to be picked too.
  // With the speaker off, sound goes to Bluetooth, else headphones, else the earpiece, and follows them as they come and go.
  // When one comes in with the speaker on, the speaker goes off, as on a phone call. (iPhone moves to them by itself.)
  const heard = useRef<string>(undefined);
  const onHeadset = useRef(headsetIn);
  useEffect(() => { onHeadset.current = headsetIn; });
  useEffect(() => {
    if (!kit || !isStarted || Platform.OS === 'ios') return;
    const { AudioSession } = kit.native;
    let isOver = false;
    let chosen = '';
    const pick = async () => {
      const outputs = await AudioSession.getAudioOutputs().catch(() => [] as string[]);
      if (isOver) return;
      const worn = outputs.includes('bluetooth') ? 'bluetooth' : outputs.includes('headset') ? 'headset' : undefined;
      // Newly put on while the speaker is on: turn the speaker off, and this runs again to move the sound to them.
      if (worn && (heard.current === undefined || heard.current === 'none') && isSpeakerOn) { heard.current = worn; onHeadset.current?.(); return; }
      heard.current = worn ?? 'none';
      const want = isSpeakerOn ? 'speaker' : worn ?? 'earpiece';
      if (want !== chosen) { chosen = want; await AudioSession.selectAudioOutput(want).catch(() => {}); }
    };
    void pick();
    const timer = setInterval(() => void pick(), 2000);
    return () => { isOver = true; clearInterval(timer); };
  }, [kit, isStarted, isSpeakerOn]);
  if (!kit || !pass || !isStarted) return <View style={{ flex: 1 }}>{fallback}</View>;
  const { LiveKitRoom } = kit.native;
  return (
    <View style={{ flex: 1 }}>
      <LiveKitRoom serverUrl={pass.url} token={pass.token} connect audio video={isVideo && !isCameraOff} options={{ adaptiveStream: true, dynacast: true }}>
        <CallControls kit={kit} isMuted={isMuted} isCameraOff={!isVideo || isCameraOff} connected={connected} />
        {isVideo && isGroup ? <GroupTracks kit={kit} isSmall={isSmall} fallback={fallback} /> : isVideo ? <Tracks kit={kit} sends={!isCameraOff} fallback={fallback} canSwap onlyTheirs={isSmall} /> : fallback}
      </LiveKitRoom>
    </View>
  );
}

function CallControls({ kit, isMuted, isCameraOff, connected }: { kit: NonNullable<typeof loaded>; isMuted: boolean; isCameraOff: boolean; connected?: (isConnected: boolean) => void }) {
  const { localParticipant } = kit.native.useLocalParticipant();
  const others = kit.native.useRemoteParticipants();
  useEffect(() => { void localParticipant.setMicrophoneEnabled(!isMuted).catch(() => {}); }, [localParticipant, isMuted]);
  useEffect(() => { void localParticipant.setCameraEnabled(!isCameraOff).catch(() => {}); }, [localParticipant, isCameraOff]);
  const isConnected = others.length > 0;
  useEffect(() => { connected?.(isConnected); }, [connected, isConnected]);
  return null;
}

/**
 * A group video call: everyone on it in a grid, you too, up to 8. Someone with the camera off shows as their first
 * letter. Made small, only the first other person shows.
 */
function GroupTracks({ kit, isSmall, fallback }: { kit: NonNullable<typeof loaded>; isSmall: boolean; fallback: ReactNode }) {
  const { VideoTrack, isTrackReference } = kit.native;
  const all = kit.native.useTracks([{ source: kit.client.Track.Source.Camera, withPlaceholder: true }]).slice(0, 8);
  // Others first, you last, as on WhatsApp.
  const tiles = [...all.filter((one) => !one.participant.isLocal), ...all.filter((one) => one.participant.isLocal)];
  if (tiles.length < 2) return <>{fallback}</>;
  const shown = isSmall ? tiles.filter((one) => !one.participant.isLocal).slice(0, 1) : tiles;
  const count = shown.length;
  const columns = count <= 2 ? 1 : 2;
  const rows = Math.ceil(count / columns);
  return (
    <View style={{ flex: 1, flexDirection: 'row', flexWrap: 'wrap', gap: 2, backgroundColor: '#000000' }}>
      {shown.map((one) => {
        const name = one.participant.name && one.participant.name !== 'Huddle' ? one.participant.name : '';
        return (
          <View key={`${one.participant.identity}-${one.participant.isLocal}`}
            style={{ width: columns === 1 ? '100%' : '49.7%', height: `${100 / rows - 0.4}%`, backgroundColor: '#16171C', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
            {isTrackReference(one) && !one.publication.isMuted
              ? <VideoTrack trackRef={one} objectFit="cover" mirror={one.participant.isLocal} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} />
              : <View style={{ width: 64, height: 64, borderRadius: 32, backgroundColor: '#2C2C31', alignItems: 'center', justifyContent: 'center' }}><Text style={{ color: '#FFFFFF', fontSize: 26, fontWeight: '700' }}>{(one.participant.isLocal ? t('You') : name || '?').slice(0, 1).toUpperCase()}</Text></View>}
            {!isSmall && (
              <View style={{ position: 'absolute', left: 8, bottom: 8, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 10, backgroundColor: '#00000088', flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                {!one.participant.isMicrophoneEnabled && <Icon name="micOff" size={12} color="#FFFFFF" />}
                <Text style={{ color: '#FFFFFF', fontSize: 12, fontWeight: '700' }} numberOfLines={1}>{one.participant.isLocal ? t('You') : name}</Text>
              </View>
            )}
          </View>
        );
      })}
    </View>
  );
}

/**
 * CineChat Live's stage: up to 4 cameras in a grid (the host and up to 3 speakers). To keep data, and LiveKit's bill,
 * small: cameras send at 360p, and a picture that isn't on screen (the app in the background) isn't downloaded, so
 * only the sound plays. `sends` is whether this phone is on the stage.
 */
export function StageVideo({ pass, sends, fallback }: { pass?: VideoPass | null; sends: boolean; fallback: ReactNode }) {
  const kit = liveKit();
  if (!kit || !pass) return <View style={{ flex: 1 }}>{fallback}</View>;
  const { LiveKitRoom } = kit.native;
  const options = { adaptiveStream: true, dynacast: true, videoCaptureDefaults: { resolution: { width: 640, height: 360, frameRate: 24 } } };
  return (
    <View style={{ flex: 1 }}>
      <LiveKitRoom key={sends ? 'stage' : 'watch'} serverUrl={pass.url} token={pass.token} connect audio={sends} video={sends} options={options}>
        <StageTracks kit={kit} fallback={fallback} />
      </LiveKitRoom>
    </View>
  );
}

function StageTracks({ kit, fallback }: { kit: NonNullable<typeof loaded>; fallback: ReactNode }) {
  const { VideoTrack, isTrackReference } = kit.native;
  const tracks = kit.native.useTracks([kit.client.Track.Source.Camera]).filter(isTrackReference).slice(0, 4);
  if (!tracks.length) return <>{fallback}</>;
  const isGrid = tracks.length > 2;
  return (
    <View style={{ flex: 1, flexDirection: isGrid ? 'row' : 'column', flexWrap: isGrid ? 'wrap' : 'nowrap', gap: 2 }}>
      {tracks.map((track) => (
        <View key={track.participant.identity} style={isGrid ? { width: '49.6%', height: '49.6%' } : { flex: 1 }}>
          <VideoTrack trackRef={track} objectFit="cover" mirror={track.participant.isLocal} style={{ flex: 1 }} />
          <View style={{ position: 'absolute', left: 8, bottom: 8, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 10, backgroundColor: '#00000088' }}>
            <Text style={{ color: '#FFFFFF', fontSize: 12, fontWeight: '700' }} numberOfLines={1}>{track.participant.name || t('Speaker')}</Text>
          </View>
        </View>
      ))}
    </View>
  );
}
