// A premiere night, drawn for CineChat's banner: a red carpet up to a lit theatre with a marquee of bulbs, gold posts
// and velvet ropes along it, spotlights in the sky and camera flashes. Drawn here, so it's sharp on every phone and
// needs no photo or licence.
import { View } from 'react-native';
import Svg, { Circle, Defs, G, LinearGradient, Path, RadialGradient, Rect, Stop, Text as SvgText } from 'react-native-svg';

const W = 360;
const H = 170;
/** The carpet runs from the bottom of the banner up to the theatre's doors. */
const top = 74;
const carpet = { topLeft: 162, topRight: 198, bottomLeft: 70, bottomRight: 290 };

/** Where along an edge of the carpet a post stands: 0 at the doors, 1 at the bottom. */
const along = (side: 'left' | 'right', t: number) => {
  const x = side === 'left' ? carpet.topLeft + (carpet.bottomLeft - carpet.topLeft) * t : carpet.topRight + (carpet.bottomRight - carpet.topRight) * t;
  return { x: x + (side === 'left' ? -10 - 14 * t : 10 + 14 * t), y: top + (H - top) * t, size: 0.35 + t * 0.9 };
};

/** Gold posts down one side, with a red velvet rope hanging between each two. */
function Ropes({ side }: { side: 'left' | 'right' }) {
  const posts = [0.12, 0.3, 0.52, 0.78, 1.05].map((t) => along(side, t));
  return (
    <G>
      {posts.slice(1).map((post, i) => {
        const before = posts[i];
        const sag = 6 * post.size;
        const midX = (before.x + post.x) / 2;
        const midY = (before.y + post.y) / 2 - 10 * post.size + sag;
        return <Path key={`rope${i}`} d={`M${before.x} ${before.y - 12 * before.size} Q${midX} ${midY} ${post.x} ${post.y - 12 * post.size}`} stroke="#B3122A" strokeWidth={2.6 * post.size} fill="none" strokeLinecap="round" />;
      })}
      {posts.map((post, i) => (
        <G key={`post${i}`}>
          <Rect x={post.x - 1.4 * post.size} y={post.y - 14 * post.size} width={2.8 * post.size} height={14 * post.size} fill="url(#gold)" />
          <Circle cx={post.x} cy={post.y - 14 * post.size} r={2.4 * post.size} fill="#FFE08A" />
        </G>
      ))}
    </G>
  );
}

/** A camera flash: a bright point with four rays. */
function Flash({ x, y, size }: { x: number; y: number; size: number }) {
  return (
    <G>
      <Circle cx={x} cy={y} r={size * 2.6} fill="url(#flash)" />
      <Path d={`M${x - size * 3} ${y} H${x + size * 3} M${x} ${y - size * 3} V${y + size * 3}`} stroke="#FFFFFF" strokeOpacity={0.85} strokeWidth={0.8} />
      <Circle cx={x} cy={y} r={size * 0.7} fill="#FFFFFF" />
    </G>
  );
}

/** Fills whatever holds it, cropped to fit, so the scene runs edge to edge. */
export function CinemaScene() {
  const bulbs = Array.from({ length: 13 }, (_, i) => 128 + i * 8.66);
  return (
    <View aria-hidden pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 }}>
      <Svg width="100%" height="100%" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMid slice">
        <Defs>
          <LinearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor="#120A1E" />
            <Stop offset="1" stopColor="#060408" />
          </LinearGradient>
          <LinearGradient id="beam" x1="0" y1="1" x2="0" y2="0">
            <Stop offset="0" stopColor="#FFFFFF" stopOpacity={0.34} />
            <Stop offset="1" stopColor="#FFFFFF" stopOpacity={0} />
          </LinearGradient>
          <LinearGradient id="carpet" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor="#7A0C1D" />
            <Stop offset="1" stopColor="#D0182F" />
          </LinearGradient>
          <LinearGradient id="gold" x1="0" y1="0" x2="1" y2="0">
            <Stop offset="0" stopColor="#8C6A1C" />
            <Stop offset="0.5" stopColor="#F5D27A" />
            <Stop offset="1" stopColor="#8C6A1C" />
          </LinearGradient>
          <RadialGradient id="doors" cx="50%" cy="100%" rx="60%" ry="100%">
            <Stop offset="0" stopColor="#FFD9A0" />
            <Stop offset="1" stopColor="#B86A2A" />
          </RadialGradient>
          <RadialGradient id="spill" cx="50%" cy="45%" rx="50%" ry="50%">
            <Stop offset="0" stopColor="#FFB85C" stopOpacity={0.35} />
            <Stop offset="1" stopColor="#FFB85C" stopOpacity={0} />
          </RadialGradient>
          <RadialGradient id="flash" cx="50%" cy="50%" rx="50%" ry="50%">
            <Stop offset="0" stopColor="#FFFFFF" stopOpacity={0.9} />
            <Stop offset="1" stopColor="#FFFFFF" stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Rect x={0} y={0} width={W} height={H} fill="url(#sky)" />
        {/* Spotlights sweeping the sky from behind the theatre. */}
        <Path d="M150 70 L40 -10 L80 -10 Z" fill="url(#beam)" />
        <Path d="M210 70 L280 -10 L320 -10 Z" fill="url(#beam)" />
        <Path d="M180 70 L150 -10 L200 -10 Z" fill="url(#beam)" opacity={0.6} />
        {/* Soft city lights in the night, out of focus. */}
        {[[22, 30, 5, '#FFB85C'], [58, 52, 3.5, '#FF6A8A'], [96, 24, 4, '#FFE08A'], [268, 26, 4.5, '#FFB85C'], [304, 50, 3.5, '#9EC2FF'], [340, 28, 5, '#FFE08A'], [12, 70, 3, '#FFE08A'], [350, 70, 3, '#FF6A8A']]
          .map(([x, y, r, tone]) => <Circle key={`l${x}`} cx={x as number} cy={y as number} r={r as number} fill={tone as string} opacity={0.4} />)}
        {/* The theatre: its front, warm doors, and a marquee of bulbs that says PREMIERE. */}
        <Rect x={0} y={60} width={W} height={20} fill="#0B0710" />
        <Rect x={120} y={40} width={120} height={38} fill="#1A1020" />
        <Rect x={150} y={56} width={60} height={22} fill="url(#doors)" />
        <Path d="M180 56 V78" stroke="#7A4A1C" strokeWidth={1} />
        <Rect x={124} y={22} width={112} height={22} rx={3} fill="#2A0A12" stroke="url(#gold)" strokeWidth={1.4} />
        <SvgText x={180} y={37.5} fill="#FFE7B0" fontSize={11} fontWeight="700" letterSpacing={2.4} textAnchor="middle">PREMIERE</SvgText>
        {bulbs.map((x) => <Circle key={`b${x}`} cx={x} cy={20} r={1.4} fill="#FFE08A" />)}
        {bulbs.map((x) => <Circle key={`c${x}`} cx={x} cy={46} r={1.4} fill="#FFE08A" />)}
        <Rect x={90} y={30} width={180} height={70} fill="url(#spill)" />
        {/* The red carpet, gold-edged, up to the doors. */}
        <Path d={`M${carpet.topLeft} ${top} L${carpet.topRight} ${top} L${carpet.bottomRight} ${H} L${carpet.bottomLeft} ${H} Z`} fill="url(#carpet)" />
        <Path d={`M${carpet.topLeft} ${top} L${carpet.bottomLeft} ${H} M${carpet.topRight} ${top} L${carpet.bottomRight} ${H}`} stroke="#E8C267" strokeWidth={1.2} strokeOpacity={0.8} />
        <Ropes side="left" />
        <Ropes side="right" />
        {/* Cameras flashing from both sides. */}
        <Flash x={34} y={92} size={2.4} />
        <Flash x={62} y={118} size={1.8} />
        <Flash x={18} y={140} size={2} />
        <Flash x={326} y={96} size={2.2} />
        <Flash x={300} y={126} size={2.6} />
        <Flash x={344} y={146} size={1.6} />
      </Svg>
    </View>
  );
}
