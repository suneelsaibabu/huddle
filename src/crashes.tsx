import { Component, type ReactNode } from 'react';
import { AppState, Platform } from 'react-native';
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
    platform: `${Platform.OS} ${Platform.Version} ${phoneModel()}`.trim(), version: `${Application.nativeApplicationVersion ?? '?'} (${Application.nativeBuildVersion ?? '?'})`, at: Date.now(),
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

/** The phone's make and model, from Android (iPhone doesn't say). */
function phoneModel() {
  const about = Platform.constants as { Brand?: string; Model?: string };
  return [about.Brand, about.Model].filter(Boolean).join(' ').slice(0, 60);
}

/**
 * Some crashes happen below JavaScript (the phone runs out of memory drawing pictures, say), where no error reaches
 * Huddle. So Huddle notes which screen part was last on, and whether it was left normally. If Huddle closed while a
 * part was on, the next time it opens it sends "closed suddenly" with that part's name.
 */
const trailKey = 'huddle.trail';
let trail: { where: string; at: number } | undefined;
export function markWhere(where: string) {
  trail = { where, at: Date.now() };
  save(trailKey, trail);
}
function watchTrail() {
  void load<{ where: string; at: number }>(trailKey).then((last) => {
    if (last && Date.now() - last.at < 30 * 60_000 && !trail) void keep(noteOf(new Error('Huddle closed suddenly'), `after: ${last.where}`));
    if (!trail) save(trailKey, undefined);
  });
  // Leaving Huddle normally clears it: only a sudden close leaves it behind.
  AppState.addEventListener('change', (now) => { if (now !== 'active') { trail = undefined; save(trailKey, undefined); } });
}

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
  watchTrail();
  void flush();
}

/** A part of a screen that hides itself if it breaks, so the rest keeps working. */
export class Guard extends Component<{ where: string; children: ReactNode }, { isBroken: boolean }> {
  state = { isBroken: false };
  static getDerivedStateFromError() { return { isBroken: true }; }
  componentDidCatch(error: unknown) { reportCrash(error, this.props.where); }
  render() { return this.state.isBroken ? null : this.props.children; }
}
