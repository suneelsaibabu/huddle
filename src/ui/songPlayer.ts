// Plays a song's 30-second preview from Apple, one song at a time across the app, as in Instagram.
import { useEffect } from 'react';
import { requireOptionalNativeModule } from 'expo-modules-core';

type Audio = typeof import('expo-audio');
type Player = import('expo-audio').AudioPlayer;
const audio: Audio | null = requireOptionalNativeModule('ExpoAudio') ? require('expo-audio') : null;

let playing: { url: string; player: Player } | undefined;

/** Stops whatever song is playing. */
export function stopSong() {
  if (!playing) return;
  try { playing.player.pause(); playing.player.remove(); } catch { /* already gone */ }
  playing = undefined;
}

/** Plays the preview at `url` from the start, stopping any other song. It loops, so a long look keeps its music. */
export function playSong(url: string) {
  if (!audio) return;
  if (playing?.url === url) { try { playing.player.play(); } catch { /* gone */ } return; }
  stopSong();
  try {
    void audio.setAudioModeAsync({ playsInSilentMode: true, allowsRecording: false }).catch(() => {});
    const player = audio.createAudioPlayer({ uri: url });
    player.loop = true;
    player.play();
    playing = { url, player };
  } catch { playing = undefined; }
}

/** Pauses the song without forgetting where it was. */
export function pauseSong() { try { playing?.player.pause(); } catch { /* gone */ } }

/** Plays a song while a screen shows it: paused when `paused`, stopped when the screen goes. */
export function useSong(url: string | undefined, paused = false) {
  useEffect(() => {
    if (!url) return;
    if (paused) pauseSong(); else playSong(url);
  }, [url, paused]);
  useEffect(() => (url ? () => { if (playing?.url === url) stopSong(); } : undefined), [url]);
}
