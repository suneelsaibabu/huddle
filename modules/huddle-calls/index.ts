// Huddle calls ring like phone calls: on iPhone through CallKit, on Android as a full-screen call with the phone's
// ringtone. Not in Expo Go or on the web: there both are null.
import { Platform } from 'react-native';
import { requireOptionalNativeModule, type EventSubscription } from 'expo-modules-core';

type Events = {
  token: (event: { token: string }) => void;
  incoming: (event: { callID: string; name: string; isVideo: boolean }) => void;
  answer: (event: { callID: string }) => void;
  end: (event: { callID: string }) => void;
  mute: (event: { callID: string; isMuted: boolean }) => void;
  cancelled: (event: { callID: string }) => void;
};
type Native = {
  start(): void;
  token(): string | null;
  end(callID: string): void;
  addListener<K extends keyof Events>(name: K, listener: Events[K]): EventSubscription;
};

export const phoneCalls: Native | null = Platform.OS === 'ios' ? requireOptionalNativeModule<Native>('HuddleCalls') : null;

type AndroidNative = {
  /** Where Decline on a call notification tells the server. */
  setServer(url: string): void;
  /** Stops a call's notification ringing. */
  stop(callID: string): void;
  /** While a call is on, Huddle shows over the lock screen. */
  showOverLock(isOn: boolean): void;
  /** Whether Android lets calls fill the screen (Android 14 and newer can turn it off). */
  canFillScreen(): boolean;
  openFillScreenSettings(): void;
};
export const androidCalls: AndroidNative | null = Platform.OS === 'android' ? requireOptionalNativeModule<AndroidNative>('HuddleRing') : null;

/** A link a call notification opened Huddle with: huddle://call?ring=ID shows the call, ?answer=ID answers it. */
export function callLinkIn(url?: string | null): { ring?: string; answer?: string } | undefined {
  const found = /^huddle:\/\/call\?(ring|answer)=([a-f0-9]{6,40})/i.exec(url ?? '');
  return found ? { [found[1].toLowerCase()]: found[2] } : undefined;
}
