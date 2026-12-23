// Says answers out loud with the phone's own voice. Nothing is sent anywhere.
import * as Speech from 'expo-speech';
import type { Mouth } from './core/talk.ts';
import { localeOf, type Language } from './core/language.ts';

/** The phone's best voice for a language. People can download better ones in their phone's settings. */
async function voiceFor(locale: string): Promise<string | undefined> {
  const voices = await Speech.getAvailableVoicesAsync().catch(() => []);
  const same = voices.filter((voice) => voice.language.replace('_', '-').toLowerCase().startsWith(locale.slice(0, 2).toLowerCase()));
  const exact = same.filter((voice) => voice.language.replace('_', '-').toLowerCase() === locale.toLowerCase());
  return [...exact, ...same].find((voice) => voice.quality === Speech.VoiceQuality.Enhanced)?.identifier;
}

export function mouthFor(language: () => Language): Mouth {
  let finish: (() => void) | undefined;
  return {
    speak: (text) => new Promise((done) => {
      const locale = localeOf(language());
      let timer: ReturnType<typeof setTimeout> | undefined;
      const end = () => { clearTimeout(timer); if (finish === end) finish = undefined; done(); };
      finish = end;
      // Some browsers and phones without a voice for the language never say they're done.
      timer = setTimeout(end, 3000 + text.length * 110);
      void voiceFor(locale).then((voice) => {
        if (finish !== end) return;
        Speech.speak(text.slice(0, Speech.maxSpeechInputLength), { language: locale, voice, onDone: end, onStopped: end, onError: end });
      });
    }),
    stop() { const end = finish; finish = undefined; void Speech.stop(); end?.(); },
  };
}
