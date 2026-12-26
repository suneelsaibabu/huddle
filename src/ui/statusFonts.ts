import { Platform } from 'react-native';

/**
 * Fonts a text status can be in, as in WhatsApp. They are fonts the phone already has, so nothing is downloaded: iPhone's
 * own, and the nearest Android has. `id` is what is saved with the status.
 */
export const statusFonts = [
  { id: 'clean', name: 'Clean', ios: undefined, android: undefined },
  { id: 'serif', name: 'Classic', ios: 'Georgia', android: 'serif' },
  { id: 'type', name: 'Typewriter', ios: 'Courier New', android: 'monospace' },
  { id: 'script', name: 'Script', ios: 'Snell Roundhand', android: 'cursive' },
  { id: 'marker', name: 'Marker', ios: 'Marker Felt', android: 'casual' },
  { id: 'elegant', name: 'Elegant', ios: 'Didot', android: 'serif' },
  { id: 'round', name: 'Rounded', ios: 'Avenir Next', android: 'sans-serif-medium' },
] as const;
export type StatusFont = (typeof statusFonts)[number]['id'];

/** The style for a status font: the phone's own font family for it, or nothing for the app's usual font. */
export function fontStyle(id?: string): { fontFamily?: string } {
  const font = statusFonts.find((one) => one.id === id);
  const family = font && (Platform.OS === 'ios' ? font.ios : font.android);
  return family ? { fontFamily: family } : {};
}
