// The blue tick, shaped like Instagram's: a blue rosette with wavy edges and a white tick. Only people Huddle has
// checked (approved on the review page) have it.
import Svg, { Path } from 'react-native-svg';

export const verifiedBlue = '#0095F6';

/** The rosette's edge: 12 soft bumps around a circle, drawn once at 24 units. */
const rosette = (() => {
  const bumps = 12;
  const center = 12;
  const inner = 10.2;
  const point = (angle: number, radius: number) => `${(center + Math.cos(angle) * radius).toFixed(2)} ${(center + Math.sin(angle) * radius).toFixed(2)}`;
  const step = (Math.PI * 2) / bumps;
  let path = `M ${point(-Math.PI / 2, inner)}`;
  for (let i = 0; i < bumps; i++) {
    const from = -Math.PI / 2 + i * step;
    // Each bump bulges out between two dips on the inner circle.
    path += ` Q ${point(from + step / 2, 13.2)} ${point(from + step, inner)}`;
  }
  return `${path} Z`;
})();

export function VerifiedBadge({ size = 16 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" accessibilityLabel="Verified">
      <Path d={rosette} fill={verifiedBlue} />
      <Path d="M7.4 12.3 l3 3 l6.2 -6.4" fill="none" stroke="#FFFFFF" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}
