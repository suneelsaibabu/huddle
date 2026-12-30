import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

/** Huddle in a web browser: it uses the same server, with the parts a browser can't do (maps, video, camera) left out. */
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

/** Deletes everything Huddle saved on this phone, for Delete account. The server pass stays, so the daily AI count isn't reset. */
export const wipeAll = () => AsyncStorage.clear().catch(() => {});

/** Where Huddle's server is, set when the app is built. Without it, Huddle AI stays on the phone. */
export const serverURL = process.env.EXPO_PUBLIC_HUDDLE_SERVER || undefined;

const claudeKeyName = 'huddle.claude-api-key';
const secureOptions = { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY };

/** Earlier versions could keep a person's own Claude key. The app no longer uses one, so it deletes it. */
export const forgetClaudeKey = async () => { if (!isWebPreview) await SecureStore.deleteItemAsync(claudeKeyName, secureOptions).catch(() => {}); };

const passName = 'huddle.server-pass';
/** Shows Huddle's server that it's the same phone, so signing out and in again doesn't reset the daily count. */
export const serverPassStore = {
  // A browser has no keychain: there the pass is kept in the browser's own storage for this site.
  read: () => (isWebPreview ? Promise.resolve(globalThis.localStorage?.getItem(passName) ?? null) : SecureStore.getItemAsync(passName, secureOptions).catch(() => null)),
  save: (pass: string) => (isWebPreview ? Promise.resolve(globalThis.localStorage?.setItem(passName, pass)) : SecureStore.setItemAsync(passName, pass, secureOptions)),
};
