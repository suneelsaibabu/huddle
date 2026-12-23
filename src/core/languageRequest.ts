// Understands requests to change the app's language, such as "switch to Telugu", "भाषा बदलो" or "pon la app en español".
import { languages, type Language } from './language.ts';
import { moreLanguages } from './moreLanguages.ts';

const fold = (text: string) => text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f\u093c\u200b-\u200d]/g, '').normalize('NFC');

/** What people call each built-in language, in all of them. */
const builtInNames: Record<string, string> = {
  en: 'english ingles inglese angrezi angreji ఇంగ్లీష్ ఇంగ్లిష్ ఇంగ్లీషు ఆంగ్లం अंग्रेज़ी अंग्रेजी इंग्लिश',
  te: 'telugu తెలుగు तेलुगु तेलुगू',
  hi: 'hindi హిందీ హిందీలో हिन्दी हिंदी',
  es: 'spanish espanol castellano spagnolo స్పానిష్ स्पेनिश स्पैनिश',
  it: 'italian italiano ఇటాలియన్ इतालवी इटैलियन इटालियन',
};
const names = [
  ...languages.flatMap(({ id }) => builtInNames[id].split(' ').map((name) => ({ id: id as Language, name: fold(name) }))),
  ...moreLanguages.flatMap(({ id, name, english }) => [...new Set([fold(name), fold(english), fold(english.replace(/ \(.*/, ''))])].map((item) => ({ id, name: item }))),
];

/** Where the text last names a language. Telugu and Hindi endings such as "lo" may follow a name. */
function lastNamed(text: string): Language | undefined {
  let best: { id: Language; at: number; length: number } | undefined;
  for (const { id, name } of names) {
    const isLatin = /^[a-z ]+$/.test(name);
    // Other scripts join endings to the name, so only its start has to match.
    const pattern = new RegExp(`(?<![\\p{L}\\p{M}])${name.replace(/[()]/g, '\\$&')}${isLatin ? '(lo|loki|ki|ku)?(?![\\p{L}\\p{M}])' : ''}`, 'gu');
    for (const match of text.matchAll(pattern)) {
      if (!best || match.index > best.at || (match.index === best.at && name.length > best.length)) best = { id, at: match.index, length: name.length };
    }
  }
  return best?.id;
}

const word = (list: string) => new RegExp(`(?<![\\p{L}\\p{M}])(${fold(list).split(' ').join('|')})`, 'u');
const theLanguage = word('language bhasha basha idioma lengua lingua భాష भाषा');
const theApp = word('app huddle aplicacion applicazione యాప్ ऐप एप');
const changes = [
  /^(switch|change|set|turn|go|put|use|speak|talk|show)\b/, /\bmake (it|this|the app|huddle)\b/, /^(everything |all )?in /,
  word('marchu maarchu marchandi maarchandi marchava pettu pettandi kavali kaavali మార్చ మార్చు పెట్టు పెట్టండి కావాలి'),
  word('badlo badal badlna karo kardo chahiye बदल करो कर करें चाहिए'),
  word('cambia cambiar cambiame pon poner ponme pasa habla hablame usa quiero cambiare metti imposta passa parla voglio'),
];
/** Asks about other things that can also name a language, such as "show Hindi movies". */
const otherThings = word('movie film ticket cinema show food dinner restaurant song music message translate translation learn class pelicula entradas bigliett comida cena cibo సినిమా టికెట్ భోజనం फिल्म मूवी टिकट खाना sinima khana');

/** The language asked for, `{}` when the text only asks to change it, or nothing when it asks something else. */
export function languageRequestIn(text: string): { language?: Language } | undefined {
  const ask = fold(text).replace(/^\s*@ai\b[\s,:]*/, '').replace(/[?.!¿¡।]+/g, ' ').replace(/\bfrom \p{L}+/gu, ' ').replace(/\s+/g, ' ').trim()
    .replace(/^((please|hey|hi|can you|could you|i want to|por favor|puedes|puoi|dayachesi|kripya) )+/, '').replace(/^show me /, 'show ');
  if (!ask || ask.length > 80) return undefined;
  const named = names.find((item) => item.name === ask)?.id;
  if (named) return { language: named };
  const isChange = changes.some((pattern) => pattern.test(ask));
  const aboutLanguage = theLanguage.test(ask);
  if (!isChange && !aboutLanguage) return undefined;
  const language = lastNamed(ask);
  if (language) return otherThings.test(ask.replace(/^show /, '')) && !aboutLanguage && !theApp.test(ask) ? undefined : { language };
  return aboutLanguage && (isChange || ask.split(' ').length <= 2) ? {} : undefined;
}
