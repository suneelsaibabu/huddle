// Backgrounds a text status can have, as in WhatsApp and Instagram: solid colours, gradients, and a few themes drawn in
// code (a starry night, paper, neon). `id` is what is saved with the status. Each says whether its words are light or
// dark, so the words always read clearly.
import { View, StyleSheet } from 'react-native';
import Svg, { Circle, Defs, Line, LinearGradient, RadialGradient, Rect, Stop } from 'react-native-svg';
import { useId } from 'react';

export type StatusBackground = {
  id: string; name: string; kind: 'solid' | 'gradient' | 'theme';
  /** One colour, or the two ends of a gradient, top to bottom. */ colors: [string] | [string, string];
  /** Dark words on light backgrounds. */ isLight?: boolean;
};

export const statusBackgrounds: StatusBackground[] = [
  { id: 'black', name: 'Black', kind: 'solid', colors: ['#0B0B0D'] },
  { id: 'charcoal', name: 'Charcoal', kind: 'solid', colors: ['#2A2B30'] },
  { id: 'red', name: 'Deep red', kind: 'solid', colors: ['#7A1E24'] },
  { id: 'navy', name: 'Navy', kind: 'solid', colors: ['#14254A'] },
  { id: 'forest', name: 'Forest', kind: 'solid', colors: ['#1E4A33'] },
  { id: 'plum', name: 'Plum', kind: 'solid', colors: ['#4A2149'] },
  { id: 'sand', name: 'Sand', kind: 'solid', colors: ['#D9C7A7'], isLight: true },
  { id: 'white', name: 'White', kind: 'solid', colors: ['#F5F5F7'], isLight: true },
  { id: 'sunset', name: 'Sunset', kind: 'gradient', colors: ['#FF7A59', '#8E2DE2'] },
  { id: 'ocean', name: 'Ocean', kind: 'gradient', colors: ['#2BC0E4', '#1A2A6C'] },
  { id: 'aurora', name: 'Aurora', kind: 'gradient', colors: ['#43E97B', '#2C3E7A'] },
  { id: 'night', name: 'Night', kind: 'gradient', colors: ['#232526', '#0F2027'] },
  { id: 'rose', name: 'Rose', kind: 'gradient', colors: ['#F7A8C4', '#B3446C'] },
  { id: 'gold', name: 'Gold', kind: 'gradient', colors: ['#F7D774', '#B9832E'], isLight: true },
  { id: 'stars', name: 'Starry night', kind: 'theme', colors: ['#0A1230', '#1B1F4A'] },
  { id: 'paper', name: 'Paper', kind: 'theme', colors: ['#F3EBDD'], isLight: true },
  { id: 'neon', name: 'Neon', kind: 'theme', colors: ['#07060D'] },
];

export const backgroundOf = (id?: string) => statusBackgrounds.find((one) => one.id === id);
/** The words' colour on a background: white, or near-black on light ones. */
export const inkOn = (id?: string) => (backgroundOf(id)?.isLight ? '#111114' : '#FFFFFF');
/** Neon words glow. */
export const glowOn = (id?: string) => (id === 'neon' ? { textShadowColor: '#FF3EA5', textShadowRadius: 14, textShadowOffset: { width: 0, height: 0 } } : {});

/** The same small stars every time, so a status looks the same each time it's seen. */
const stars = Array.from({ length: 60 }, (_, i) => {
  const r = (n: number) => { const x = Math.sin((i + 1) * 9301 + n * 49297) * 233280; return x - Math.floor(x); };
  return { x: r(1) * 100, y: r(2) * 100, size: 0.25 + r(3) * 0.7, glow: 0.35 + r(4) * 0.65 };
});

/** A status's background, filling what it's in. With no id, the app's usual dark gray. */
export function StatusBackdrop({ id, fallback = '#1C1C1E' }: { id?: string; fallback?: string }) {
  const one = backgroundOf(id);
  const gradient = useId().replace(/[^a-zA-Z0-9]/g, '');
  if (!one) return <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: fallback }]} />;
  const [from, to] = one.colors;
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: from, overflow: 'hidden' }]}>
      {(to || one.kind === 'theme') && (
        <Svg width="100%" height="100%" viewBox="0 0 100 100" preserveAspectRatio="none">
          <Defs>
            <LinearGradient id={`${gradient}l`} x1="0" y1="0" x2="0.4" y2="1"><Stop offset="0" stopColor={from} /><Stop offset="1" stopColor={to ?? from} /></LinearGradient>
            <RadialGradient id={`${gradient}p`} cx="30%" cy="35%" r="60%"><Stop offset="0" stopColor="#FF3EA5" stopOpacity={0.55} /><Stop offset="1" stopColor="#FF3EA5" stopOpacity={0} /></RadialGradient>
            <RadialGradient id={`${gradient}c`} cx="75%" cy="70%" r="55%"><Stop offset="0" stopColor="#22D3EE" stopOpacity={0.5} /><Stop offset="1" stopColor="#22D3EE" stopOpacity={0} /></RadialGradient>
          </Defs>
          <Rect x={0} y={0} width={100} height={100} fill={`url(#${gradient}l)`} />
          {one.id === 'stars' && stars.map((star, i) => <Circle key={i} cx={star.x} cy={star.y} r={star.size * 0.35} fill="#FFFFFF" opacity={star.glow} />)}
          {/* Paper: faint lines, like a notebook page. */}
          {one.id === 'paper' && Array.from({ length: 14 }, (_, i) => <Line key={i} x1={0} x2={100} y1={8 + i * 7} y2={8 + i * 7} stroke="#C9B99A" strokeWidth={0.15} />)}
          {one.id === 'neon' && <><Rect x={0} y={0} width={100} height={100} fill={`url(#${gradient}p)`} /><Rect x={0} y={0} width={100} height={100} fill={`url(#${gradient}c)`} /></>}
        </Svg>
      )}
    </View>
  );
}
