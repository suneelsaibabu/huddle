// Records what the person says and stops by itself when they pause, for Expo Go, which can record but has no speech recognizer.
// The recording goes to Huddle's server to be turned into text, and is deleted from the phone right after.
import { useEffect } from 'react';
import { requireOptionalNativeModule } from 'expo-modules-core';
import { SpeechGate } from './core/speechGate.ts';
import type { EarEvents } from './core/talk.ts';

type Audio = typeof import('expo-audio');
type Recorder = import('expo-audio').AudioRecorder;
/** Turns a recording, in base64, into words. */
export type Transcribe = (audio: string, format: string) => Promise<string>;

const audio: Audio | null = requireOptionalNativeModule('ExpoAudio') ? require('expo-audio') : null;
let recorder: Recorder | undefined;
let isBusy = false;

/** Whether this phone can record for Huddle to turn into text. */
export const canRecord = () => !!recorder;

/** Keeps a recorder ready. It's a component because expo-audio makes recorders with a hook. */
export function RecorderHost() {
  return audio ? <Host audio={audio} /> : null;
}

function Host({ audio }: { audio: Audio }) {
  // Speech needs little: one channel at 16 kHz is what speech-to-text services use anyway, and keeps uploads small.
  const made = audio.useAudioRecorder({ ...audio.RecordingPresets.HIGH_QUALITY, sampleRate: 16000, numberOfChannels: 1, bitRate: 32000, isMeteringEnabled: true });
  useEffect(() => {
    recorder = made;
    return () => { if (recorder === made) recorder = undefined; };
  }, [made]);
  return null;
}

/** Records until the person pauses, then turns it into text. `stop` sends what's recorded so far, `cancel` throws it away. */
export function recordSpeech({ heard, done }: EarEvents, transcribe: Transcribe): { stop: () => void; cancel: () => void } {
  const gate = new SpeechGate();
  let isOver = false;
  let isFinishing = false;
  let timer: ReturnType<typeof setInterval> | undefined;
  const end = (problem?: string, quiet?: boolean) => { if (!isOver) { isOver = true; done(problem, quiet ? 'quiet' : undefined); } };
  const stopRecording = async () => {
    clearInterval(timer);
    timer = undefined;
    const uri = recorder?.uri;
    await recorder?.stop().catch(() => {});
    // Back to playing out loud, so spoken answers aren't quiet or sent to the earpiece.
    await audio?.setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true }).catch(() => {});
    isBusy = false;
    return uri ?? recorder?.uri ?? undefined;
  };
  const finish = async (send: boolean) => {
    if (isFinishing) return;
    isFinishing = true;
    const uri = await stopRecording();
    if (isOver) return;
    if (!send || !uri) return end(undefined, true);
    try {
      const { File } = require('expo-file-system') as typeof import('expo-file-system');
      const file = new File(uri);
      const sound = await file.base64();
      try { file.delete(); } catch {}
      const text = (await transcribe(sound, 'm4a')).trim();
      if (isOver) return;
      if (text) heard(text);
      end(undefined, !text);
    } catch (error) {
      end(error instanceof Error ? error.message : "Couldn't understand that. Try again, or type instead.");
    }
  };

  const start = async () => {
    if (!audio || !recorder) return end('Talking needs the microphone, which this version of Huddle can’t use. You can type instead.');
    if (isBusy) return end('Couldn’t start listening. Try again.');
    const { granted } = await audio.requestRecordingPermissionsAsync();
    if (isOver) return;
    if (!granted) return end('Huddle needs the microphone to hear you. You can allow it in your phone settings.');
    isBusy = true;
    await audio.setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
    await recorder.prepareToRecordAsync();
    if (isOver) { await stopRecording(); return; }
    recorder.record();
    timer = setInterval(() => {
      const state = gate.feed(recorder?.getStatus().metering, Date.now());
      if (state === 'done') void finish(true);
      else if (state === 'nothing') void finish(false);
    }, 100);
  };
  start().catch(() => { void stopRecording(); end("Couldn't start listening. You can type instead."); });

  return {
    stop: () => {
      if (isOver || isFinishing) return;
      if (timer) void finish(gate.state === 'talking' || gate.state === 'done');
      else end(undefined, true);
    },
    cancel: () => { if (isOver) return; isOver = true; void stopRecording(); },
  };
}
