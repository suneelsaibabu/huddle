// A cinema in the dark, drawn for CineChat's banner: red curtains, a glowing screen, the projector's beam through
// the dark, and rows of red seats. Drawn here, so it's sharp on every phone and needs no photo.
import { View } from 'react-native';
import Svg, { Defs, Ellipse, G, LinearGradient, Path, RadialGradient, Rect, Stop } from 'react-native-svg';

const W = 360;
const H = 170;

/** One row of seats: backs side by side, smaller and darker toward the screen. */
function SeatRow({ y, seat, gap, tone, count }: { y: number; seat: number; gap: number; tone: string; count: number }) {
  const width = count * seat + (count - 1) * gap;
  const left = (W - width) / 2;
  return (
    <G>
      {Array.from({ length: count }, (_, i) => {
        const x = left + i * (seat + gap);
        const h = seat * 0.9;
        // A seat back with a rounded top, and a lighter line where the screen's light catches it.
        return (
          <G key={i}>
            <Path d={`M${x} ${y + h} V${y + seat * 0.3} Q${x} ${y} ${x + seat * 0.3} ${y} H${x + seat * 0.7} Q${x + seat} ${y} ${x + seat} ${y + seat * 0.3} V${y + h} Z`} fill={tone} />
            <Path d={`M${x + seat * 0.18} ${y + seat * 0.12} H${x + seat * 0.82}`} stroke="#FF8A8A" strokeOpacity={0.35} strokeWidth={1} />
          </G>
        );
      })}
    </G>
  );
}

export function CinemaScene({ height = 150 }: { height?: number }) {
  return (
    <View aria-hidden pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: 0, height }}>
      <Svg width="100%" height="100%" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMid slice">
        <Defs>
          <LinearGradient id="room" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor="#0B0710" />
            <Stop offset="1" stopColor="#050306" />
          </LinearGradient>
          <LinearGradient id="screen" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor="#EAF2FF" />
            <Stop offset="0.6" stopColor="#B9D2FF" />
            <Stop offset="1" stopColor="#6C8FDA" />
          </LinearGradient>
          <RadialGradient id="glow" cx="50%" cy="30%" rx="55%" ry="60%">
            <Stop offset="0" stopColor="#9EC2FF" stopOpacity={0.45} />
            <Stop offset="1" stopColor="#9EC2FF" stopOpacity={0} />
          </RadialGradient>
          <LinearGradient id="beam" x1="0" y1="1" x2="0" y2="0">
            <Stop offset="0" stopColor="#FFFFFF" stopOpacity={0.28} />
            <Stop offset="1" stopColor="#FFFFFF" stopOpacity={0.02} />
          </LinearGradient>
          <LinearGradient id="curtain" x1="0" y1="0" x2="1" y2="0">
            <Stop offset="0" stopColor="#3A0710" />
            <Stop offset="0.5" stopColor="#8E1426" />
            <Stop offset="1" stopColor="#4A0912" />
          </LinearGradient>
        </Defs>
        <Rect x={0} y={0} width={W} height={H} fill="url(#room)" />
        {/* The screen and its light on the room. */}
        <Ellipse cx={W / 2} cy={50} rx={190} ry={110} fill="url(#glow)" />
        <Rect x={78} y={16} width={204} height={78} rx={3} fill="url(#screen)" />
        {/* Curtains each side, in folds. */}
        {[0, 1].map((side) => (
          <G key={side}>
            {[0, 1, 2, 3].map((fold) => {
              const x = side === 0 ? fold * 18 : W - (fold + 1) * 18;
              return <Rect key={fold} x={x} y={0} width={20} height={H} fill="url(#curtain)" />;
            })}
          </G>
        ))}
        <Rect x={0} y={0} width={W} height={10} fill="#5A0B18" />
        {/* The projector's beam, from the back of the room to the screen, with a little haze. */}
        <Path d={`M${W / 2 - 6} ${H} L84 22 L276 22 L${W / 2 + 6} ${H} Z`} fill="url(#beam)" />
        {/* Seats, back rows smaller, front rows bigger and darker. */}
        <SeatRow y={104} seat={13} gap={4} tone="#6E1220" count={14} />
        <SeatRow y={118} seat={17} gap={5} tone="#5C0E1A" count={12} />
        <SeatRow y={136} seat={22} gap={6} tone="#470A14" count={10} />
        <SeatRow y={156} seat={28} gap={7} tone="#33070E" count={9} />
      </Svg>
    </View>
  );
}
