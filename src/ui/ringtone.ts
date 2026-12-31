// Huddle's own ring for a friend's call while Huddle is open: a soft chime on a loop with a buzz, until the call is
// answered, declined or stops ringing. It follows the phone's ring/silent switch: on silent, only the buzz.
import { useEffect } from 'react';
import { Vibration } from 'react-native';
import { requireOptionalNativeModule } from 'expo-modules-core';
import { stopSong } from './songPlayer.ts';

const audio: typeof import('expo-audio') | null = requireOptionalNativeModule('ExpoAudio') ? require('expo-audio') : null;
const ringSound = require('../../assets/sounds/ring.wav');

/** Rings while `isRinging`. */
export function useRingtone(isRinging: boolean) {
  useEffect(() => {
    if (!isRinging) return;
    stopSong();
    let player: import('expo-audio').AudioPlayer | undefined;
    let isOver = false;
    Vibration.vibrate([0, 800, 1400], true);
    void audio?.setAudioModeAsync({ playsInSilentMode: false, allowsRecording: false }).catch(() => {}).then(() => {
      if (isOver || !audio) return;
      try { player = audio.createAudioPlayer(ringSound); player.loop = true; player.play(); } catch { /* the buzz still rings */ }
    });
    return () => {
      isOver = true;
      Vibration.cancel();
      try { player?.pause(); player?.remove(); } catch { /* already gone */ }
    };
  }, [isRinging]);
}
