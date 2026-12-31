import { useEffect, useRef, useState } from 'react';
import * as Haptics from 'expo-haptics';
import { app } from '../appModel.ts';
import { listen, type Voice } from '../voice';

/** Listens for one request to AI. `submit` gets it only if something was heard. */
/** `live: false` records and lets Huddle's server write it down, which hears accents and mixed languages better; words come when you stop. */
/** `untilStopped` listens through pauses until the person taps stop. */
export function useVoice({ begin, heard, submit, live = true, untilStopped = false }: { begin(): void; heard(text: string): void; submit(text: string): void; live?: boolean; untilStopped?: boolean }) {
  const voice = useRef<Voice | undefined>(undefined);
  const [isListening, setListening] = useState(false);
  const [problem, setProblem] = useState<string>();

  // Leaving the page turns the microphone off.
  useEffect(() => () => voice.current?.cancel(), []);

  const start = () => {
    if (voice.current) return;
    let text = '';
    setProblem(undefined);
    setListening(true);
    // A buzz when the mic turns on, and another when it turns off, so it's felt without looking.
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    begin();
    // In the language chosen to speak in (hold a mic to change it), which may differ from Huddle's own.
    voice.current = listen(app.speechLanguage ?? app.language, {
      heard: (words) => { text = words; heard(words); },
      done: (issue) => {
        voice.current = undefined;
        setListening(false);
        void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
        if (text) submit(text);
        else setProblem(issue);
      },
    }, undefined, { live: live || !app.speechTranscribe, transcribe: app.speechTranscribe, untilStopped });
  };
  return { isListening, problem, start, stop: () => voice.current?.stop(), clearProblem: () => setProblem(undefined) };
}
