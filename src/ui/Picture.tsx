import { useId } from 'react';
import { Image, View } from 'react-native';
import Svg, { Defs, LinearGradient, Path, Rect, Stop, Text as SvgText } from 'react-native-svg';
import type { Picture as PictureData, Shape } from '../core/pictures.ts';
import { color } from './theme.ts';

/** Simple drawn shapes in a 24 by 24 box, for sample logos and posters. */
const shapes: Record<Shape, string> = {
  burger: 'M4 10a8 5 0 0116 0zM3 12h18v2H3zM4 16h16a2 2 0 01-2 3H6a2 2 0 01-2-3z',
  bed: 'M3 18V8M3 14h18v4M21 14v-2a3 3 0 00-3-3h-7v5M6 11a1.5 1.5 0 103 0 1.5 1.5 0 10-3 0',
  plane: 'M2 13l8-2 4-8h2l-2 8 6 1 2-2h1l-1 4 1 4h-1l-2-2-6 1 2 8h-2l-4-8-8-2z',
  leaf: 'M5 19C5 9 11 4 20 4c0 9-5 15-15 15zM5 19l9-9',
  cup: 'M5 8h11v6a5 5 0 01-5 5H10a5 5 0 01-5-5zM16 10h2a2 2 0 010 4h-2M8 3v3M11 3v3',
  film: 'M4 5h16v14H4zM8 5v14M16 5v14M4 9h4M4 15h4M16 9h4M16 15h4',
  bag: 'M5 8h14l-1 12H6zM9 8V6a3 3 0 016 0v2',
  book: 'M4 5a2 2 0 012-2h13v16H6a2 2 0 00-2 2zM4 19V5M8 7h7',
  bolt: 'M13 2L5 14h6l-1 8 8-12h-6z',
  moon: 'M15 3a9 9 0 100 18 7 7 0 010-18z',
  planet: 'M12 6a6 6 0 100 12 6 6 0 100-12zM2 15c3-2 17-8 20-7',
  signal: 'M12 20v-8M8 8a6 6 0 018 0M5 5a10 10 0 0114 0M10.5 10.5a2 2 0 013 0',
  fork: 'M7 3v8a2 2 0 002 2v8M11 3v8M17 3c-2 2-2 8 0 10v8',
};

/**
 * A business's logo or a movie's poster. An uploaded picture shows as it is; a sample is drawn.
 * `tall` draws a poster, 2 by 3. `label` is read out by screen readers.
 */
export function Picture({ picture, size = 44, tall, label }: { picture?: PictureData; size?: number; tall?: boolean; label?: string }) {
  const id = useId().replace(/[^a-z0-9]/gi, '');
  const [width, height] = [size, tall ? Math.round(size * 1.5) : size];
  const radius = tall ? 8 : size / 4;
  const box = { width, height, borderRadius: radius, overflow: 'hidden' as const, backgroundColor: color.surface };
  if (picture?.uri) return <Image source={{ uri: picture.uri }} accessibilityLabel={label} style={box} resizeMode="cover" />;
  const art = picture?.sample;
  if (!art) return <View aria-hidden style={box} />;
  const [top, bottom] = art.colors;
  return (
    <View accessible={!!label} accessibilityLabel={label} aria-hidden={!label} style={box}>
      <Svg width={width} height={height} viewBox={`0 0 24 ${tall ? 36 : 24}`}>
        <Defs>
          <LinearGradient id={id} x1="0" y1="0" x2="0.4" y2="1">
            <Stop offset="0" stopColor={top} />
            <Stop offset="1" stopColor={bottom} />
          </LinearGradient>
        </Defs>
        <Rect width="24" height={tall ? 36 : 24} fill={`url(#${id})`} />
        <Path d={shapes[art.shape]} transform={tall ? 'translate(4 5) scale(0.67)' : 'translate(5 3) scale(0.58)'} fill="none" stroke="#FFFFFF" strokeOpacity={0.9} strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" />
        {!!art.letters && (
          <SvgText x="12" y={tall ? 31 : 21.5} fontSize={tall ? 5 : art.letters.length > 2 ? 4.2 : 5} fontWeight="700" fill="#FFFFFF" textAnchor="middle">{art.letters}</SvgText>
        )}
      </Svg>
    </View>
  );
}
