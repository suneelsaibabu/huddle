// Speaking to type, in any box: tap the mic and talk, and the words appear in the box as they're heard, to check and change
// before sending. Hold the mic to choose the language spoken. Nothing is sent or spoken back.
import { StopListening } from '../ui/StopListening.tsx';
import { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, View, type StyleProp, type ViewStyle } from 'react-native';
import { Modal } from '../ui/Modal.tsx';
import { app, useApp } from '../appModel.ts';
import { t } from '../core/language.ts';
import { Icon } from '../ui/icons.tsx';
import { T, styles } from '../ui/kit.tsx';
import { color } from '../ui/theme.ts';
import { listen, type Voice } from '../voice';

/** Languages people can speak to type in, with the locale the phone's recognizer uses. */
export const speechLanguages: { id: string; name: string; english: string }[] = [
  { id: 'en', name: 'English', english: 'English' },
  { id: 'hi', name: 'हिन्दी', english: 'Hindi' },
  { id: 'te', name: 'తెలుగు', english: 'Telugu' },
  { id: 'ta-IN', name: 'தமிழ்', english: 'Tamil' },
  { id: 'kn-IN', name: 'ಕನ್ನಡ', english: 'Kannada' },
  { id: 'ml-IN', name: 'മലയാളം', english: 'Malayalam' },
  { id: 'mr-IN', name: 'मराठी', english: 'Marathi' },
  { id: 'bn-IN', name: 'বাংলা', english: 'Bengali' },
  { id: 'gu-IN', name: 'ગુજરાતી', english: 'Gujarati' },
  { id: 'pa-IN', name: 'ਪੰਜਾਬੀ', english: 'Punjabi' },
  { id: 'ur-PK', name: 'اردو', english: 'Urdu' },
  { id: 'es', name: 'Español', english: 'Spanish' },
  { id: 'it', name: 'Italiano', english: 'Italian' },
  { id: 'fr-FR', name: 'Français', english: 'French' },
  { id: 'de-DE', name: 'Deutsch', english: 'German' },
  { id: 'pt-BR', name: 'Português', english: 'Portuguese' },
  { id: 'ar-SA', name: 'العربية', english: 'Arabic' },
  { id: 'zh-CN', name: '中文', english: 'Chinese' },
  { id: 'ja-JP', name: '日本語', english: 'Japanese' },
  { id: 'ko-KR', name: '한국어', english: 'Korean' },
];
const spokenIn = () => app.speechLanguage ?? app.language;
const nameOfSpoken = (id: string) => speechLanguages.find((item) => item.id === id || item.id.split('-')[0] === id)?.name ?? id;

/** What was in the box before speaking, then the words heard so far. */
const joined = (before: string, words: string) => (before.trim() ? `${before.replace(/\s+$/, '')} ${words}` : words);

/** Listens and fills a box. `stop` keeps what was heard. */
export function useDictation(text: string, setText: (text: string) => void) {
  const voice = useRef<Voice | undefined>(undefined);
  const [isListening, setListening] = useState(false);
  const [problem, setProblem] = useState<string>();
  // The box's latest words, so speaking adds to what's there.
  const latest = useRef(text);
  useEffect(() => { latest.current = text; }, [text]);
  // Leaving the screen turns the microphone off.
  useEffect(() => () => voice.current?.cancel(), []);
  // A problem shows for a few seconds, then goes.
  useEffect(() => {
    if (!problem) return;
    const timer = setTimeout(() => setProblem(undefined), 4500);
    return () => clearTimeout(timer);
  }, [problem]);

  const start = () => {
    if (voice.current) return;
    const before = latest.current;
    let heard = '';
    setProblem(undefined);
    setListening(true);
    voice.current = listen(spokenIn(), {
      heard: (words) => { heard = words; setText(joined(before, words)); },
      done: (issue) => {
        voice.current = undefined;
        setListening(false);
        if (!heard && issue) setProblem(issue);
      },
    }, undefined, { continuous: true, live: true, transcribe: app.speechTranscribe });
  };
  const stop = () => voice.current?.stop();
  return { isListening, problem, start, stop, toggle: () => (voice.current ? stop() : start()) };
}

/**
 * The mic beside a box. A tap starts and stops listening; holding it chooses the language spoken.
 * `size` is the round button's width.
 */
export function DictateButton({ text, setText, size = 32, style, onStart, tipBelow, tone }: {
  text: string; setText: (text: string) => void; size?: number; style?: StyleProp<ViewStyle>; /** Such as putting the keyboard away. */ onStart?: () => void;
  /** The "Listening…" note shows under the mic, for a mic at the top of the screen. */ tipBelow?: boolean; /** The mic's colors on a photo or color: see-through dark. */ tone?: 'glass';
}) {
  useApp();
  const dictation = useDictation(text, setText);
  const [isChoosing, setChoosing] = useState(false);
  const { isListening, problem } = dictation;
  return (
    <View style={style}>
      {isListening ? <StopListening size={size} stop={() => dictation.toggle()} onLongPress={() => { dictation.stop(); setChoosing(true); }} /> : (
      <Pressable role="button" aria-pressed={isListening} hitSlop={8}
        accessibilityLabel={t(isListening ? 'Stop listening' : 'Speak to type')} accessibilityHint={t('Speaking in {language}. Hold to change the language.', { language: nameOfSpoken(spokenIn()) })}
        onPress={() => { if (!isListening) onStart?.(); dictation.toggle(); }} onLongPress={() => { dictation.stop(); setChoosing(true); }} delayLongPress={450}
        style={({ pressed }) => [styles.center, { width: size, height: size, borderRadius: size / 2, borderWidth: 1, borderColor: isListening ? '#F5F5F7' : color.edge,
          // Dark gray, white while listening: the same as the AI chat's.
          backgroundColor: isListening ? (pressed ? '#D1D1D6' : '#F5F5F7') : pressed ? '#2C2C2E' : tone === 'glass' ? '#00000066' : color.surface }, tone === 'glass' && { borderWidth: 0 }]}>
        {() => <Icon name="wave" size={size * 0.5} color={isListening ? '#000000' : color.white} />}
      </Pressable>
      )}
      {!!(isListening || problem) && (
        <View pointerEvents="none" aria-live="polite" style={[{ position: 'absolute', right: 0, width: 230, padding: 8, borderRadius: 10, backgroundColor: '#2C2C2E', zIndex: 5 }, tipBelow ? { top: size + 8 } : { bottom: size + 8 }]}>
          <T size={12} tone={problem ? color.dangerText : color.soft}>{problem ? t(problem) : t('Listening in {language}… tap the mic to stop.', { language: nameOfSpoken(spokenIn()) })}</T>
        </View>
      )}
      {isChoosing && <SpeechLanguagePicker close={() => setChoosing(false)} />}
    </View>
  );
}

/** Which language the person speaks in, for every mic in the app. */
export function SpeechLanguagePicker({ close }: { close: () => void }) {
  const current = spokenIn();
  return (
    <Modal transparent animationType="fade" visible onRequestClose={close}>
      <Pressable aria-hidden onPress={close} style={{ flex: 1, backgroundColor: '#000000AA', justifyContent: 'flex-end', padding: 12 }}>
        <Pressable onPress={() => undefined} style={{ maxHeight: '75%', gap: 10, padding: 16, paddingBottom: 24, borderRadius: 22, borderWidth: 1, borderColor: '#2C2C2E', backgroundColor: '#0E0E0F' }}>
          <T bold size={17}>{t('I speak in')}</T>
          <ScrollView contentContainerStyle={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {speechLanguages.map((language) => {
              const isOn = language.id === current || language.id.split('-')[0] === current;
              return (
                <Pressable key={language.id} role="radio" aria-checked={isOn} accessibilityLabel={language.english} onPress={() => { app.setSpeechLanguage(language.id); close(); }}
                  style={{ paddingHorizontal: 14, height: 38, borderRadius: 19, justifyContent: 'center', borderWidth: 1, borderColor: isOn ? '#F5F5F7' : '#3A3A3C', backgroundColor: isOn ? '#2C2C2E' : undefined }}>
                  <T bold={isOn} size={14}>{language.name}</T>
                </Pressable>
              );
            })}
          </ScrollView>
          <T size={12} tone={color.muted}>{t('Every mic in Huddle listens in this language. Hold a mic to change it.')}</T>
        </Pressable>
      </Pressable>
    </Modal>
  );
}
