// CineChat's banner, drawn in the app instead of a photo, so there's no picture licence to buy: a cinema screen
// glowing in the dark, the projector's beam, the audience's heads in the seats, a film strip sliding along the top,
// and fans' messages in different languages rising from the seats and fading, with a LIVE tag. With Reduce Motion
// on, everything stands still.
import { useEffect } from 'react';
import { StyleSheet, View, useWindowDimensions } from 'react-native';
import Animated, { Easing, cancelAnimation, interpolate, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withRepeat, withTiming } from 'react-native-reanimated';
import Svg, { Circle, Defs, LinearGradient, Polygon, RadialGradient, Rect, Stop } from 'react-native-svg';
import { T } from './kit.tsx';

const W = 1206;
const H = 532;
const accent = '#FF375F';

/** What fans say, in CineChat's languages. General movie talk: no film or person is named. */
const lines = [
  { text: 'సూపర్ హిట్! 🔥', x: 0.06 },
  { text: 'क्या फ़िल्म है! 🍿', x: 0.6 },
  { text: 'That interval twist 😱', x: 0.3 },
  { text: 'மாஸ் சீன் 🎬', x: 0.72 },
  { text: '¡Qué peliculón!', x: 0.1 },
  { text: 'അടിപൊളി പടം 👏', x: 0.5 },
  { text: '대박 영화 👍', x: 0.2 },
  { text: 'ಸೂಪರ್ ಸಿನಿಮಾ ⭐', x: 0.66 },
  { text: '最高の映画 ✨', x: 0.38 },
] as const;
const rise = 9000;

export function CineChatBanner() {
  const still = useReducedMotion();
  // Edge to edge, so the banner is as wide as the screen.
  const height = useWindowDimensions().width / (W / H);
  return (
    <View aria-hidden style={{ width: '100%', aspectRatio: W / H, overflow: 'hidden', backgroundColor: '#000' }}>
      <Svg width="100%" height="100%" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMid slice" style={StyleSheet.absoluteFill}>
        <Defs>
          <RadialGradient id="room" cx="50%" cy="30%" r="70%">
            <Stop offset="0" stopColor={accent} stopOpacity="0.28" />
            <Stop offset="0.55" stopColor="#3A0A1A" stopOpacity="0.35" />
            <Stop offset="1" stopColor="#000" stopOpacity="1" />
          </RadialGradient>
          <RadialGradient id="screen" cx="50%" cy="45%" r="65%">
            <Stop offset="0" stopColor="#FFFFFF" stopOpacity="0.55" />
            <Stop offset="0.6" stopColor="#FFD9E2" stopOpacity="0.18" />
            <Stop offset="1" stopColor="#FFFFFF" stopOpacity="0.04" />
          </RadialGradient>
          <LinearGradient id="beam" x1="0" y1="1" x2="0" y2="0">
            <Stop offset="0" stopColor="#FFFFFF" stopOpacity="0.16" />
            <Stop offset="1" stopColor="#FFFFFF" stopOpacity="0" />
          </LinearGradient>
          <LinearGradient id="floor" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor="#000" stopOpacity="0" />
            <Stop offset="1" stopColor="#000" stopOpacity="1" />
          </LinearGradient>
        </Defs>
        <Rect x="0" y="0" width={W} height={H} fill="url(#room)" />
        {/* The screen, and the beam from the projector at the back. */}
        <Polygon points={`${W * 0.5 - 30},${H} ${W * 0.5 + 30},${H} ${W * 0.8},${H * 0.56} ${W * 0.2},${H * 0.56}`} fill="url(#beam)" />
        <Rect x={W * 0.2} y={H * 0.13} width={W * 0.6} height={H * 0.43} rx="10" fill="url(#screen)" stroke="#FFFFFF" strokeOpacity="0.22" strokeWidth="2" />
        {/* The audience: rows of heads, darker at the front. */}
        {Array.from({ length: 15 }, (_, i) => <Circle key={`b${i}`} cx={40 + i * 82} cy={H * 0.86} r="30" fill="#140A0E" stroke="#FFFFFF" strokeOpacity="0.06" />)}
        {Array.from({ length: 13 }, (_, i) => <Circle key={`f${i}`} cx={80 + i * 90} cy={H * 0.98} r="42" fill="#0A0507" stroke="#FFFFFF" strokeOpacity="0.05" />)}
        <Rect x="0" y={H * 0.72} width={W} height={H * 0.28} fill="url(#floor)" />
      </Svg>
      <FilmStrip still={still} />
      {lines.map((line, i) => <Bubble key={line.text} text={line.text} x={line.x} delay={i * (rise / lines.length)} still={still} index={i} height={height} />)}
      <View style={{ position: 'absolute', left: 14, top: 22, flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 8, height: 22, borderRadius: 11, backgroundColor: '#E5484D' }}>
        <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: '#FFF' }} />
        <T bold size={11} style={{ letterSpacing: 0.6 }}>LIVE</T>
      </View>
    </View>
  );
}

/** A strip of film along the top, sliding slowly to the left. */
function FilmStrip({ still }: { still: boolean }) {
  const slide = useSharedValue(0);
  const hole = 22;
  useEffect(() => {
    if (still) return;
    slide.value = withRepeat(withTiming(1, { duration: 2400, easing: Easing.linear }), -1, false);
    return () => cancelAnimation(slide);
  }, [still, slide]);
  const look = useAnimatedStyle(() => ({ transform: [{ translateX: -slide.value * hole }] }));
  return (
    <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: 0, height: 14, backgroundColor: '#0D0D0F', overflow: 'hidden', opacity: 0.9 }}>
      <Animated.View style={[{ flexDirection: 'row', gap: hole - 12, paddingTop: 3, width: 2000 }, look]}>
        {Array.from({ length: 90 }, (_, i) => <View key={i} style={{ width: 12, height: 8, borderRadius: 2, backgroundColor: '#FFFFFF2E' }} />)}
      </Animated.View>
    </View>
  );
}

/** One message rising from the seats, showing, then fading near the screen. */
function Bubble({ text, x, delay, still, index, height }: { text: string; x: number; delay: number; still: boolean; index: number; height: number }) {
  const go = useSharedValue(still ? 0.25 + (index % 3) * 0.22 : 0);
  useEffect(() => {
    if (still) return;
    go.value = withDelay(delay, withRepeat(withTiming(1, { duration: rise, easing: Easing.linear }), -1, false));
    return () => cancelAnimation(go);
  }, [delay, still, go]);
  const look = useAnimatedStyle(() => ({
    opacity: still ? (index < 5 ? 1 : 0) : interpolate(go.value, [0, 0.12, 0.7, 1], [0, 1, 1, 0]),
    transform: [{ translateY: interpolate(go.value, [0, 1], [height * 0.8, height * 0.1]) }, { scale: interpolate(go.value, [0, 0.12, 1], [0.85, 1, 0.92]) }],
  }));
  return (
    <Animated.View pointerEvents="none" style={[{ position: 'absolute', top: 0, left: `${x * 100}%`, paddingHorizontal: 10, height: 26, justifyContent: 'center', borderRadius: 13,
      backgroundColor: '#FFFFFF1F', borderWidth: StyleSheet.hairlineWidth, borderColor: '#FFFFFF4D' }, look]}>
      <T bold size={12} numberOfLines={1}>{text}</T>
    </Animated.View>
  );
}
