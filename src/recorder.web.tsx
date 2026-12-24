// The web preview has no microphone. It "hears" sample lines instead (see voice.web.ts).
import type { EarEvents } from './core/talk.ts';

export type Transcribe = (audio: string, format: string) => Promise<string>;
export const canRecord = () => false;
export function RecorderHost() { return null; }
export function recordSpeech({ done }: EarEvents, _transcribe: Transcribe) { done(); return { stop: () => {}, cancel: () => {} }; }
