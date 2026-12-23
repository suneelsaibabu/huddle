// The web preview can't use the microphone, so it "hears" a sample request.
import type { BuiltInLanguage, Language } from './core/language.ts';
import type { ListenOptions, Voice, VoiceEvents } from './voice';

export const isSampleVoice = true;
export const hearsOverSpeech = () => false;

const samples: Record<BuiltInLanguage, string> = {
  en: 'order dinner from Uber Eats', te: 'డిన్నర్ ఆర్డర్ చేయి', hi: 'डिनर ऑर्डर करो', es: 'pide la cena en Uber Eats', it: 'ordina la cena su Uber Eats',
};

export function listen(language: Language, { heard, done }: VoiceEvents, sample?: string, _options?: ListenOptions): Voice {
  const words = (sample ?? samples[language as BuiltInLanguage] ?? samples.en).split(' ');
  let count = 0;
  const timer = setInterval(() => {
    heard(words.slice(0, ++count).join(' '));
    if (count === words.length) { clearInterval(timer); done(); }
  }, 250);
  const cancel = () => clearInterval(timer);
  return { stop: () => { if (count < words.length) { cancel(); heard(words.join(' ')); done(); } }, cancel };
}
