// react-native-maps doesn't run in a web browser, so the web preview shows a plain dark box where the map would be.
import type { ReactNode } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';

export function MapView({ style, children }: { style?: StyleProp<ViewStyle>; children?: ReactNode; [prop: string]: unknown }) {
  return <View style={[{ backgroundColor: '#1C1C1E' }, style]}>{children}</View>;
}
export function Marker(_props: Record<string, unknown>) { return null; }
