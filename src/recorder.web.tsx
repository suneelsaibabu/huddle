// The web preview has no microphone. It "hears" sample lines instead (see voice.web.ts).
import type { EarEvents } from './core/talk.ts';

export type Transcribe = (audio: string, format: string) => Promise<string>;
export const canRecord = () => false;
export function RecorderHost() { return null; }
export function recordSpeech({ done }: EarEvents, _transcribe: Transcribe) { done(); return { stop: () => {}, cancel: () => {} }; }

export type VoiceNote = { audio: string; seconds: number; bars: number[] };
export type NoteRecording = { stop: () => Promise<VoiceNote | { problem: string } | undefined>; cancel: () => void; seconds: () => number; level: () => number };
export async function recordVoiceNote(): Promise<NoteRecording | { problem: string }> { return { problem: 'Voice notes need the Huddle app on a phone.' }; }
export function voicePlayer(_id: string, _base64: string) { return undefined; }
