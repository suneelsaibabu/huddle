import { useEffect, useRef, useState } from 'react';
import { app } from '../appModel.ts';
import { listen, type Voice } from '../voice';

/** Listens for one request to AI. `submit` gets it only if something was heard. */
export function useVoice({ begin, heard, submit }: { begin(): void; heard(text: string): void; submit(text: string): void }) {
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
    begin();
    // In the language chosen to speak in (hold a mic to change it), which may differ from Huddle's own.
    voice.current = listen(app.speechLanguage ?? app.language, {
      heard: (words) => { text = words; heard(words); },
      done: (issue) => {
        voice.current = undefined;
        setListening(false);
        if (text) submit(text);
        else setProblem(issue);
      },
    }, undefined, { transcribe: app.speechTranscribe });
  };
  return { isListening, problem, start, stop: () => voice.current?.stop(), clearProblem: () => setProblem(undefined) };
}
