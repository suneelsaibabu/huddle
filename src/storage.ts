import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

/** The web version is only a preview: it can't reach Claude or a chat server. */
export const isWebPreview = Platform.OS === 'web';

export async function load<T>(key: string): Promise<T | undefined> {
  try {
    const text = await AsyncStorage.getItem(key);
    return text ? JSON.parse(text) : undefined;
  } catch {
    return undefined;
  }
}

/** Losing a saved value only means setting it again, so failures are ignored. */
export function save(key: string, value: unknown) {
  const work = value === undefined ? AsyncStorage.removeItem(key) : AsyncStorage.setItem(key, JSON.stringify(value));
  work.catch(() => {});
}

/** Where Huddle's server is, set when the app is built. Without it, Huddle AI stays on the phone. */
export const serverURL = isWebPreview ? undefined : process.env.EXPO_PUBLIC_HUDDLE_SERVER || undefined;

const claudeKeyName = 'huddle.claude-api-key';
const secureOptions = { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY };

/** The Claude key is kept encrypted, on this phone only. */
export const claudeKeyStore = {
  read: async () => (isWebPreview ? null : SecureStore.getItemAsync(claudeKeyName, secureOptions).catch(() => null)),
  save: (key: string) => SecureStore.setItemAsync(claudeKeyName, key, secureOptions),
  remove: async () => { if (!isWebPreview) await SecureStore.deleteItemAsync(claudeKeyName, secureOptions); },
};

const passName = 'huddle.server-pass';
/** Shows Huddle's server that it's the same phone, so signing out and in again doesn't reset the daily count. */
export const serverPassStore = {
  read: () => SecureStore.getItemAsync(passName, secureOptions).catch(() => null),
  save: (pass: string) => SecureStore.setItemAsync(passName, pass, secureOptions),
};
