// Turns speech into text, only while the person is talking to AI. Huddle's server does it when it can: it hears accents
// and mixed languages far better than the phone. The phone's own recognizer is the fallback, and is used while the phone
// itself is speaking, because only it can cancel the phone's own voice.
import { Platform } from 'react-native';
import { localeOf, type Language } from './core/language.ts';
import { requireOptionalNativeModule } from 'expo-modules-core';
import type { EarEvents } from './core/talk.ts';
import { canRecord, recordSpeech, type Transcribe } from './recorder';
import { askPermission } from './permission.ts';

// Expo Go doesn't include the speech recognition module, so load it only where the phone has it.
const recognizer: typeof import('expo-speech-recognition').ExpoSpeechRecognitionModule | null =
  requireOptionalNativeModule('ExpoSpeechRecognition') ? require('expo-speech-recognition').ExpoSpeechRecognitionModule : null;

/** `heard` gets the words so far. `done` runs once, with a problem to show if there was one, or `quiet` if nothing was said. */
export type VoiceEvents = EarEvents;
/** `stop` keeps what was said. `cancel` throws it away and never calls back. */
export type Voice = { stop: () => void; cancel: () => void };
export type ListenOptions = {
  /** Keeps listening through pauses. The conversation decides when the person is done. */
  continuous?: boolean;
  /** Listens while the phone itself speaks, cancelling its own voice where the phone can. */
  overSpeech?: boolean;
  /** Huddle's server, for phones without a recognizer. */
  transcribe?: Transcribe;
  /**
   * Words appear as they're said, from the phone's own recognizer, and it listens until stopped. With `transcribe`, the
   * recording then goes to Huddle's server for a cleaner version, which replaces the live words. Expo Go has no
   * recognizer, so there the words come once the person stops.
   */
  live?: boolean;
};

export const isSampleVoice = false;

/** Whether a call is on. The call has the microphone then, so voice typing waits until it ends. */
let isOnCall = false;
export const setOnCall = (on: boolean) => { isOnCall = on; };
const onCallProblem = 'You’re on a call, so the microphone is in use. Type for now, or talk to text after the call.';

/** Set once the server has no speech-to-text for this person (off, or today's minutes used), so the phone's own takes over until the app restarts. */
let isServerEarOff = false;
const serverEar = (transcribe: Transcribe): Transcribe => async (audio, format) => {
  try { return await transcribe(audio, format); } catch (error) {
    const code = (error as { code?: string }).code;
    if (code === 'hear-off' && recognizer) { isServerEarOff = true; throw new Error('Clearer speech-to-text isn’t on yet. Tap the microphone again to use the phone’s own.'); }
    if (code === 'hear-limit' && recognizer) { isServerEarOff = true; throw new Error('Today’s clear voice minutes are used. Tap the microphone again to use the phone’s own.'); }
    throw error;
  }
};

/** Whether talking can interrupt the phone's own voice. iPhones cancel their own voice from the microphone; on Android it's off until tried on real phones. */
/** The longest recording sent for a cleaner version: about a minute of 16 kHz speech. */
const longestCleanBytes = 2_000_000;
/** Sends a finished recording to Huddle's server and answers its words, or nothing when it's too long or empty. */
async function cleaner(uri: string, transcribe: Transcribe) {
  const { File } = require('expo-file-system') as typeof import('expo-file-system');
  const file = new File(uri);
  if (!file.exists || !file.size || file.size > longestCleanBytes) return undefined;
  return (await transcribe(await file.base64(), 'wav')).trim() || undefined;
}
const dropRecording = (uri?: string) => {
  if (!uri) return;
  try { const { File } = require('expo-file-system') as typeof import('expo-file-system'); new File(uri).delete(); } catch { /* already gone */ }
};

export const hearsOverSpeech = () => !!recognizer && Platform.OS === 'ios';

export function listen(language: Language, events: VoiceEvents, _sample?: string, options: ListenOptions = {}): Voice {
  if (isOnCall) { setTimeout(() => events.done(onCallProblem), 0); return { stop: () => {}, cancel: () => {} }; }
  // The server, unless the phone is speaking over the person or the server has no speech-to-text.
  const usesServer = !!options.transcribe && canRecord() && (!recognizer || (!options.live && !options.overSpeech && !isServerEarOff));
  if (usesServer) return recordSpeech(events, serverEar(options.transcribe!));
  const { heard, done } = events;
  let isOver = false;
  let isStarted = false;
  let problem: string | undefined;
  let isQuiet = false;
  let subscriptions: { remove: () => void }[] = [];
  // Live words: what's settled so far, and what's being said now. Some phones settle each pause and start again.
  let settled = '';
  let saying = '';
  let recording: string | undefined;
  const words = () => [settled, saying].filter(Boolean).join(' ').trim();
  // The cleaner version goes only to Huddle's server, only while it has clear voice time left today.
  const polish = options.live && options.transcribe && !isServerEarOff ? serverEar(options.transcribe) : undefined;
  const finish = () => {
    if (isOver) return;
    isOver = true;
    subscriptions.forEach((item) => item.remove());
    const said = words();
    if (!polish || !recording) { dropRecording(recording); done(problem, isQuiet ? 'quiet' : undefined); return; }
    // The phone heard nothing it could use: Huddle's server tries the same recording before giving up.
    if (!said) {
      const kept = recording;
      void cleaner(kept, polish).catch(() => undefined).then((clean) => { dropRecording(kept); if (clean) { heard(clean); done(undefined); } else done(problem, isQuiet ? 'quiet' : undefined); });
      return;
    }
    // The live words stay while the server makes the cleaner ones; if it can't, they're kept as they are.
    // It waits at most 2.5 seconds, so the button never looks stuck; a slow server just keeps the live words.
    const file = recording;
    const slow = new Promise<undefined>((resolve) => setTimeout(() => resolve(undefined), 2500));
    void Promise.race([cleaner(file, polish).catch(() => undefined), slow]).then((clean) => { if (clean) heard(clean); }).finally(() => { dropRecording(file); done(undefined); });
  };

  const start = async () => {
    if (!recognizer) {
      problem = options.transcribe
        ? 'Talking needs the microphone, which this version of Huddle can’t use. You can type instead.'
        : 'Speaking to type uses the phone’s own speech recognition, which Expo Go doesn’t include. It works in Huddle’s own app build. You can type instead.';
      return finish();
    }
    const granted = await askPermission(() => recognizer.requestPermissionsAsync());
    if (isOver) return;
    if (!granted) problem = 'Huddle needs the microphone and speech recognition to hear you. You can allow them in your phone settings.';
    else if (!recognizer.isRecognitionAvailable()) problem = "Speech recognition isn't available on this phone. You can type instead.";
    if (problem) return finish();
    subscriptions = [
      recognizer.addListener('result', ({ results, isFinal }) => {
        const said = results[0]?.transcript?.trim();
        if (!said) return;
        if (options.live && isFinal) { settled = [settled, said].filter(Boolean).join(' '); saying = ''; } else saying = said;
        heard(options.live ? words() : said);
      }),
      recognizer.addListener('audioend', ({ uri }) => { if (uri) recording = uri; }),
      recognizer.addListener('error', ({ error }) => {
        if (error === 'no-speech' || error === 'speech-timeout') { isQuiet = true; problem = "I didn't hear anything. Try again."; }
        else if (error !== 'aborted') problem = "Couldn't understand that. Try again, or type instead.";
      }),
      recognizer.addListener('end', finish),
    ];
    recognizer.start({
      lang: localeOf(language), interimResults: true, continuous: !!options.continuous || !!options.overSpeech || !!options.live,
      // Kept only for the cleaner version: 16 kHz, one channel, deleted right after.
      ...(polish && { recordingOptions: { persist: true, outputSampleRate: 16000, outputEncoding: 'pcmFormatInt16' as const } }),
      // Without voice processing, the microphone would hear the phone's own answer.
      iosVoiceProcessingEnabled: !!options.overSpeech,
      // The usual mode makes spoken answers quiet on iPhones.
      iosCategory: { category: 'playAndRecord', categoryOptions: ['defaultToSpeaker', 'allowBluetooth'], mode: 'default' },
    });
    isStarted = true;
  };
  start().catch(() => { problem = "Couldn't start listening. You can type instead."; finish(); });

  return {
    // Letting go before listening began, such as to answer the permission question, just ends it.
    stop: () => { if (isStarted) recognizer?.stop(); else finish(); },
    cancel: () => {
      if (isOver) return;
      isOver = true;
      subscriptions.forEach((item) => item.remove());
      if (isStarted) recognizer?.abort();
      dropRecording(recording);
    },
  };
}
