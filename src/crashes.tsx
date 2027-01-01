import { Component, type ReactNode } from 'react';
import { Platform } from 'react-native';
import * as Application from 'expo-application';
import { load, save } from './storage.ts';

/**
 * When Huddle breaks on someone's phone, the error is kept and sent to Huddle's server (only the error, where it
 * happened and the app version: no messages, names or numbers), so it can be found and fixed. A part of a screen that
 * breaks hides itself instead of closing the app.
 */
export type CrashNote = { message: string; stack?: string; where: string; platform: string; version: string; at: number };
const key = 'huddle.crashes';
let send: ((note: CrashNote) => Promise<unknown>) | undefined;

function noteOf(error: unknown, where: string): CrashNote {
  const made = error instanceof Error ? error : new Error(String(error));
  return {
    message: made.message.slice(0, 300), stack: made.stack?.slice(0, 1500), where,
    platform: `${Platform.OS} ${Platform.Version}`, version: `${Application.nativeApplicationVersion ?? '?'} (${Application.nativeBuildVersion ?? '?'})`, at: Date.now(),
  };
}

async function keep(note: CrashNote) {
  const waiting = (await load<CrashNote[]>(key)) ?? [];
  save(key, [...waiting, note].slice(-10));
  void flush();
}

/** Sends the errors kept on this phone, including ones from a crash the last time Huddle was open. */
export async function flush() {
  if (!send) return;
  const waiting = (await load<CrashNote[]>(key)) ?? [];
  if (!waiting.length) return;
  save(key, undefined);
  for (const note of waiting) await send(note).catch(() => {});
}

export function reportCrash(error: unknown, where: string) { void keep(noteOf(error, where)); }

/** Starts keeping errors that would close the app, and sends any kept from before. */
export function watchCrashes(sender: (note: CrashNote) => Promise<unknown>) {
  send = sender;
  const errors = (globalThis as { ErrorUtils?: { getGlobalHandler: () => (error: unknown, isFatal?: boolean) => void; setGlobalHandler: (handler: (error: unknown, isFatal?: boolean) => void) => void } }).ErrorUtils;
  if (errors) {
    const before = errors.getGlobalHandler();
    errors.setGlobalHandler((error, isFatal) => {
      // Written to the phone at once: a fatal error closes the app before anything could be sent.
      const note = noteOf(error, isFatal ? 'fatal' : 'error');
      void load<CrashNote[]>(key).then((waiting) => save(key, [...(waiting ?? []), note].slice(-10)));
      before(error, isFatal);
    });
  }
  void flush();
}

/** A part of a screen that hides itself if it breaks, so the rest keeps working. */
export class Guard extends Component<{ where: string; children: ReactNode }, { isBroken: boolean }> {
  state = { isBroken: false };
  static getDerivedStateFromError() { return { isBroken: true }; }
  componentDidCatch(error: unknown) { reportCrash(error, this.props.where); }
  render() { return this.state.isBroken ? null : this.props.children; }
}
