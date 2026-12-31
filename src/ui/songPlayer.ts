// Plays a song's 30-second preview from Apple, one song at a time across the app, as in Instagram.
import { useEffect } from 'react';
import { requireOptionalNativeModule } from 'expo-modules-core';

type Audio = typeof import('expo-audio');
type Player = import('expo-audio').AudioPlayer;
const audio: Audio | null = requireOptionalNativeModule('ExpoAudio') ? require('expo-audio') : null;

let playing: { url: string; player: Player } | undefined;
/** Whether songs play silently, set by tapping a status with a song. A muted song keeps going, so tapping again brings the sound back where it is. */
let isMuted = false;
export function setSongMuted(muted: boolean) {
  isMuted = muted;
  try { if (playing) playing.player.volume = muted ? 0 : 1; } catch { /* gone */ }
}

/** Stops whatever song is playing. */
export function stopSong() {
  wanted = undefined;
  if (!playing) return;
  try { playing.player.pause(); playing.player.remove(); } catch { /* already gone */ }
  playing = undefined;
}

/** The song the person wants now, so a slow start doesn't play one they've moved past. */
let wanted: string | undefined;

/**
 * Plays the preview at `url` from the start, stopping any other song. It loops, so a long look keeps its music.
 * The phone's sound is set first to play even with the silent switch on, as songs on Status do in other apps.
 */
export function playSong(url: string) {
  if (!audio) return;
  if (playing?.url === url) { wanted = url; try { playing.player.play(); } catch { /* gone */ } return; }
  // Stopping the old song comes first: it forgets which song is wanted, so the new one is set after it.
  stopSong();
  wanted = url;
  void audio.setAudioModeAsync({ playsInSilentMode: true, allowsRecording: false, interruptionMode: 'duckOthers' }).catch(() => {}).then(() => {
    if (wanted !== url || playing?.url === url) return;
    try {
      const player = audio.createAudioPlayer({ uri: url });
      player.loop = true;
      player.volume = isMuted ? 0 : 1;
      player.play();
      playing = { url, player };
    } catch { playing = undefined; }
  });
}

/** Pauses the song without forgetting where it was. */
export function pauseSong() { wanted = undefined; try { playing?.player.pause(); } catch { /* gone */ } }

/** Plays a song while a screen shows it: paused when `paused`, stopped when the screen goes. */
export function useSong(url: string | undefined, paused = false) {
  useEffect(() => {
    if (!url) return;
    if (paused) pauseSong(); else playSong(url);
  }, [url, paused]);
  useEffect(() => (url ? () => { if (playing?.url === url) stopSong(); } : undefined), [url]);
}
