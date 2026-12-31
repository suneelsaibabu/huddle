// Huddle calls ring like phone calls on iPhone (CallKit). Not in Expo Go or on the web: there `calls` is null.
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
