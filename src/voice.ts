// Turns speech into text with the phone's own recognizer, only while the person is holding or has tapped the button.
import { localeOf, type Language } from './core/language.ts';
import { requireOptionalNativeModule } from 'expo-modules-core';

// Expo Go doesn't include the speech recognition module, so load it only where the phone has it.
const recognizer: typeof import('expo-speech-recognition').ExpoSpeechRecognitionModule | null =
  requireOptionalNativeModule('ExpoSpeechRecognition') ? require('expo-speech-recognition').ExpoSpeechRecognitionModule : null;

/** `heard` gets the words so far. `done` runs once, with a problem to show if there was one. */
export type VoiceEvents = { heard: (text: string) => void; done: (problem?: string) => void };
/** `stop` keeps what was said. `cancel` throws it away and never calls back. */
export type Voice = { stop: () => void; cancel: () => void };

export const isSampleVoice = false;

export function listen(language: Language, { heard, done }: VoiceEvents, _sample?: string): Voice {
  let isOver = false;
  let isStarted = false;
  let problem: string | undefined;
  let subscriptions: { remove: () => void }[] = [];
  const finish = () => {
    if (isOver) return;
    isOver = true;
    subscriptions.forEach((item) => item.remove());
    done(problem);
  };

  const start = async () => {
    if (!recognizer) {
      problem = "Talking to AI needs the full Huddle app. In Expo Go you can type instead.";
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
        if (error !== 'aborted') problem = error === 'no-speech' ? "I didn't hear anything. Try again." : "Couldn't understand that. Try again, or type instead.";
      }),
      recognizer.addListener('end', finish),
    ];
    recognizer.start({
      lang: localeOf(language), interimResults: true,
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
