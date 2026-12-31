// Records what the person says and stops by itself when they pause, for Expo Go, which can record but has no speech recognizer.
// The recording goes to Huddle's server to be turned into text, and is deleted from the phone right after.
import { useEffect } from 'react';
import { requireOptionalNativeModule } from 'expo-modules-core';
import { SpeechGate } from './core/speechGate.ts';
import type { EarEvents } from './core/talk.ts';
import { askPermission } from './permission.ts';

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
/** `untilStopped` keeps recording through pauses until the person taps stop (up to 3 minutes), instead of ending at a silence. */
export function recordSpeech({ heard, done }: EarEvents, transcribe: Transcribe, untilStopped = false): { stop: () => void; cancel: () => void } {
  const gate = new SpeechGate();
  const startedAt = Date.now();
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
    const granted = await askPermission(() => audio.requestRecordingPermissionsAsync());
    if (isOver) return;
    if (!granted) return end('Huddle needs the microphone to hear you. You can allow it in your phone settings.');
    isBusy = true;
    await audio.setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
    await recorder.prepareToRecordAsync();
    if (isOver) { await stopRecording(); return; }
    recorder.record();
    timer = setInterval(() => {
      const state = gate.feed(recorder?.getStatus().metering, Date.now());
      if (untilStopped) { if (Date.now() - startedAt > 180_000) void finish(true); return; }
      if (state === 'done') void finish(true);
      else if (state === 'nothing') void finish(false);
    }, 100);
  };
  start().catch(() => { void stopRecording(); end("Couldn't start listening. You can type instead."); });

  return {
    stop: () => {
      if (isOver || isFinishing) return;
      if (timer) void finish(untilStopped || gate.state === 'talking' || gate.state === 'done');
      else end(undefined, true);
    },
    cancel: () => { if (isOver) return; isOver = true; void stopRecording(); },
  };
}

export type VoiceNote = { audio: string; seconds: number; bars: number[] };
export type NoteRecording = { stop: () => Promise<VoiceNote | { problem: string } | undefined>; cancel: () => void; seconds: () => number; level: () => number };

/** How loud, from 0 to 1, out of the recorder's decibels (about −60 quiet to 0 loud). */
const levelOf = (decibels?: number) => (decibels === undefined ? 0 : Math.min(1, Math.max(0.06, (decibels + 55) / 50)));

/** Records a voice note for a friend, up to a minute. `stop` gives it back ready to send; `cancel` throws it away. */
export async function recordVoiceNote(longest = 60): Promise<NoteRecording | { problem: string }> {
  if (!audio || !recorder) return { problem: 'Voice notes need the microphone, which this version of Huddle can’t use.' };
  if (isBusy) return { problem: 'The microphone is busy. Try again.' };
  const granted = await askPermission(() => audio.requestRecordingPermissionsAsync());
  if (!granted) return { problem: 'Huddle needs the microphone to record. You can allow it in your phone settings.' };
  isBusy = true;
  const levels: number[] = [];
  let startedAt = Date.now();
  let timer: ReturnType<typeof setInterval> | undefined;
  let latest = 0;
  let isDone = false;
  try {
    await audio.setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
    await recorder.prepareToRecordAsync();
    recorder.record();
    startedAt = Date.now();
  } catch {
    isBusy = false;
    return { problem: 'Couldn’t start recording. Try again.' };
  }
  const halt = async () => {
    if (isDone) return undefined;
    isDone = true;
    clearInterval(timer);
    const uri = recorder?.uri;
    await recorder?.stop().catch(() => {});
    await audio?.setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true }).catch(() => {});
    isBusy = false;
    return uri ?? recorder?.uri ?? undefined;
  };
  let finished: Promise<VoiceNote | { problem: string } | undefined> | undefined;
  const stop = () => (finished ??= (async () => {
    const seconds = Math.min(longest, (Date.now() - startedAt) / 1000);
    const uri = await halt();
    if (!uri) return undefined;
    const { File } = require('expo-file-system') as typeof import('expo-file-system');
    const file = new File(uri);
    try {
      if (seconds < 0.7) return undefined;
      const sound = await file.base64();
      // Forty bars, each the loudest moment of its share of the note, like the waveform in other chat apps.
      const bars = Array.from({ length: 40 }, (_, i) => {
        const part = levels.slice(Math.floor((i * levels.length) / 40), Math.max(Math.floor(((i + 1) * levels.length) / 40), Math.floor((i * levels.length) / 40) + 1));
        return Math.round((part.length ? Math.max(...part) : 0.06) * 100) / 100;
      });
      return { audio: sound, seconds, bars };
    } catch {
      return { problem: 'Couldn’t save the voice note. Try again.' };
    } finally {
      try { file.delete(); } catch {}
    }
  })());
  timer = setInterval(() => {
    latest = levelOf(recorder?.getStatus().metering);
    levels.push(latest);
    if ((Date.now() - startedAt) / 1000 >= longest) void stop();
  }, 120);
  return {
    stop, seconds: () => Math.min(longest, (Date.now() - startedAt) / 1000), level: () => latest,
    cancel: () => { void halt().then((uri) => { if (uri) try { new (require('expo-file-system') as typeof import('expo-file-system')).File(uri).delete(); } catch {} }); },
  };
}

/** Plays a voice note from its base64, writing it to a cached file once. */
export function voicePlayer(id: string, base64: string) {
  if (!audio) return undefined;
  const { File, Paths } = require('expo-file-system') as typeof import('expo-file-system');
  const file = new File(Paths.cache, `voice-${id.replace(/[^A-Za-z0-9_-]/g, '')}.m4a`);
  if (!file.exists) { file.create(); file.write(base64, { encoding: 'base64' }); }
  return audio.createAudioPlayer({ uri: file.uri });
}
