// The app's own width and height. On a phone that's the screen; in a web browser the app is a 460-wide column in the
// middle (App.tsx), so pictures and tiles sized from the whole browser window would come out too large.
import { Platform, useWindowDimensions } from 'react-native';

export const webWidth = 460;

export function useScreenSize() {
  const { width, height, ...rest } = useWindowDimensions();
  return { ...rest, width: Platform.OS === 'web' ? Math.min(width, webWidth) : width, height };
}
