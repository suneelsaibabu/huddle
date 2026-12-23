import { t } from '../core/language.ts';
import { View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import { timeLabel } from '../core/catalog.ts';
import type { RideCard } from '../core/room.ts';
import type { ChatSession } from '../core/session.ts';
import { T } from '../ui/kit.tsx';
import { color } from '../ui/theme.ts';

const route = [[24, 92], [84, 92], [84, 58], [160, 58], [160, 84], [226, 84], [226, 30], [276, 30]];
const legs = route.slice(1).map(([x, y], i) => ({ from: route[i], to: [x, y], length: Math.abs(x - route[i][0]) + Math.abs(y - route[i][1]) }));
const routeLength = legs.reduce((sum, leg) => sum + leg.length, 0);
const line = (points: number[][]) => points.map(([x, y], i) => `${i ? 'L' : 'M'}${x} ${y}`).join('');

/** The part of the route already driven. It ends where the car is. */
function driven(progress: number): number[][] {
  let left = progress * routeLength;
  const points = [route[0]];
  for (const { from, to, length } of legs) {
    const part = Math.min(1, left / length);
    points.push([from[0] + (to[0] - from[0]) * part, from[1] + (to[1] - from[1]) * part]);
    left -= length;
    if (left <= 0) break;
  }
  return points;
}

/** How far along a trip is. The streets are not real. */
export function RouteMap({ progress, label }: { progress: number; label: string }) {
  const done = driven(progress);
  const [carX, carY] = done[done.length - 1];
  return (
    <View accessibilityLabel={label} style={{ borderRadius: 12, overflow: 'hidden', backgroundColor: color.field }}>
      <Svg width="100%" height={112} viewBox="0 0 300 112" fill="none">
        <Path d="M0 30H300M0 58H300M0 84H300M50 0V112M118 0V112M190 0V112M250 0V112" stroke={color.line} strokeWidth={5} />
        <Path d={line(route)} stroke={color.lineStrong} strokeWidth={5} strokeLinejoin="round" strokeLinecap="round" />
        <Path d={line(done)} stroke={color.bright} strokeWidth={5} strokeLinejoin="round" strokeLinecap="round" />
        <Circle cx={276} cy={30} r={7} fill={color.field} stroke={color.white} strokeWidth={3} />
        <Circle cx={carX} cy={carY} r={9} fill={color.white} stroke={color.ink} strokeWidth={3} />
      </Svg>
    </View>
  );
}

/** A shared ride as it happens. */
export function LiveTrip({ session, card }: { session: ChatSession; card: RideCard }) {
  const { tracking } = card;
  if (!tracking) return null;
  const isMine = tracking.by === session.me;
  const name = session.nameOf(tracking.by);
  const title = tracking.state === 'arrived' ? isMine ? t('You arrived') : t('{who} arrived', { who: name })
    : tracking.state === 'stopped' ? isMine ? t('You stopped sharing') : t('{who} stopped sharing', { who: name })
      : t(isMine ? "You're about {minutes} min away" : '{who} is about {minutes} min away', { who: name, minutes: Math.max(1, tracking.minutesLeft) });
  return (
    <View style={{ gap: 6 }}>
      <RouteMap progress={tracking.progress} label={`Ride ${Math.round(tracking.progress * 100)}% done`} />
      <T bold size={15}>{title}</T>
      <T size={12} tone={color.muted}>
        {tracking.state === 'live' ? `${tracking.milesLeft.toFixed(1)} mi to ${card.dropoff} · ` : `${card.dropoff} · `}{session.isDemo ? 'sample ride' : `updated ${timeLabel(tracking.updatedAt)}`}
      </T>
    </View>
  );
}
