// Live video through LiveKit. Expo Go can't run it (it needs native code), so LiveKit is loaded only in Huddle's own
// build; in Expo Go, and when the server has no LiveKit keys, the call screens show the person's picture instead.
import Constants, { ExecutionEnvironment } from 'expo-constants';
import type { ReactNode } from 'react';
import { View, type ViewStyle } from 'react-native';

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

/** Whether video can play here: Huddle's own build, not Expo Go. */
export const canPlayVideo = () => !!liveKit();

/**
 * A LiveKit room filling its parent: the other person's camera, and (when `sends`) a small picture of your own.
 * `fallback` shows while no one's camera is on, and wherever LiveKit can't run.
 */
/** `isSolo`: a host on a group live sees their own camera full screen. */
export function LiveVideo({ pass, sends, isSolo, fallback, style }: { pass?: VideoPass | null; sends: boolean; isSolo?: boolean; fallback: ReactNode; style?: ViewStyle }) {
  const kit = liveKit();
  if (!kit || !pass) return <View style={[{ flex: 1 }, style]}>{fallback}</View>;
  const { LiveKitRoom } = kit.native;
  return (
    <View style={[{ flex: 1 }, style]}>
      <LiveKitRoom serverUrl={pass.url} token={pass.token} connect audio={sends} video={sends}>
        <Tracks kit={kit} sends={sends} isSolo={isSolo} fallback={fallback} />
      </LiveKitRoom>
    </View>
  );
}

function Tracks({ kit, sends, isSolo, fallback }: { kit: NonNullable<typeof loaded>; sends: boolean; isSolo?: boolean; fallback: ReactNode }) {
  const tracks = kit.native.useTracks([kit.client.Track.Source.Camera]);
  const { VideoTrack, isTrackReference } = kit.native;
  const theirs = tracks.find((track) => isTrackReference(track) && !track.participant.isLocal);
  const mine = tracks.find((track) => isTrackReference(track) && track.participant.isLocal);
  return (
    <View style={{ flex: 1 }}>
      {isSolo && mine && isTrackReference(mine) ? <VideoTrack trackRef={mine} objectFit="cover" mirror style={{ flex: 1 }} />
        : theirs && isTrackReference(theirs) ? <VideoTrack trackRef={theirs} objectFit="cover" style={{ flex: 1 }} /> : fallback}
      {sends && !isSolo && mine && isTrackReference(mine) && (
        <View style={{ position: 'absolute', right: 14, top: 120, width: 104, height: 150, borderRadius: 18, overflow: 'hidden', borderWidth: 1, borderColor: '#FFFFFF33', backgroundColor: '#111' }}>
          <VideoTrack trackRef={mine} objectFit="cover" mirror style={{ flex: 1 }} />
        </View>
      )}
    </View>
  );
}
