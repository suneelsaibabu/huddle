// Turns speech into text, only while the person is talking to AI. Huddle's server does it when it can: it hears accents
// and mixed languages far better than the phone. The phone's own recognizer is the fallback, and is used while the phone
// itself is speaking, because only it can cancel the phone's own voice.
import { Platform } from 'react-native';
import { localeOf, type Language } from './core/language.ts';
import { requireOptionalNativeModule } from 'expo-modules-core';
import type { EarEvents } from './core/talk.ts';
import { canRecord, recordSpeech, type Transcribe } from './recorder';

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
};

export const isSampleVoice = false;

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
export const hearsOverSpeech = () => !!recognizer && Platform.OS === 'ios';

export function listen(language: Language, events: VoiceEvents, _sample?: string, options: ListenOptions = {}): Voice {
  // The server, unless the phone is speaking over the person or the server has no speech-to-text.
  const usesServer = !!options.transcribe && canRecord() && (!recognizer || (!options.overSpeech && !isServerEarOff));
  if (usesServer) return recordSpeech(events, serverEar(options.transcribe!));
  const { heard, done } = events;
  let isOver = false;
  let isStarted = false;
  let problem: string | undefined;
  let isQuiet = false;
  let subscriptions: { remove: () => void }[] = [];
  const finish = () => {
    if (isOver) return;
    isOver = true;
    subscriptions.forEach((item) => item.remove());
    done(problem, isQuiet ? 'quiet' : undefined);
  };

  const start = async () => {
    if (!recognizer) {
      problem = options.transcribe
        ? 'Talking needs the microphone, which this version of Huddle can’t use. You can type instead.'
        : 'Speaking to type uses the phone’s own speech recognition, which Expo Go doesn’t include. It works in Huddle’s own app build. You can type instead.';
      return finish();
    }
    const { granted } = await recognizer.requestPermissionsAsync();
    if (isOver) return;
    if (!granted) problem = 'Huddle needs the microphone and speech recognition to hear you. You can allow them in your phone settings.';
    else if (!recognizer.isRecognitionAvailable()) problem = "Speech recognition isn't available on this phone. You can type instead.";
    if (problem) return finish();
    subscriptions = [
      recognizer.addListener('result', ({ results }) => { if (results[0]) heard(results[0].transcript); }),
      recognizer.addListener('error', ({ error }) => {
        if (error === 'no-speech' || error === 'speech-timeout') { isQuiet = true; problem = "I didn't hear anything. Try again."; }
        else if (error !== 'aborted') problem = "Couldn't understand that. Try again, or type instead.";
      }),
      recognizer.addListener('end', finish),
    ];
    recognizer.start({
      lang: localeOf(language), interimResults: true, continuous: !!options.continuous || !!options.overSpeech,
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
    },
  };
}
