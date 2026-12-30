// CineChat's banner, drawn in the app instead of a photo, so there's no picture licence to buy: a cinema screen
// glowing in the dark, the projector's beam, the audience's heads in the seats, and a film strip sliding along the
// top. The screen plays short film-making scenes one after another (a clapperboard, a camera rolling, the director's
// chair, our own caped hero, a car chase, a dance number, the credits), and fans' messages in CineChat's languages
// rise from the seats in three lanes that never overlap. Every drawing is our own: no real film, character or person.
// With Reduce Motion on, the clapperboard stands still and three messages rest over the seats.
import { useScreenSize } from './screenSize.ts';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { Easing, FadeIn, FadeOut, cancelAnimation, interpolate, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withTiming, type SharedValue } from 'react-native-reanimated';
import Svg, { Circle, Defs, Line, LinearGradient, Path, Polygon, RadialGradient, Rect, Stop } from 'react-native-svg';
import { Image } from 'expo-image';
import { t } from '../core/language.ts';
import { T } from './kit.tsx';

const W = 1206;
const H = 532;
const accent = '#FF375F';
const ink = '#FFFFFF';
/** Where the screen is, as parts of the banner. */
const screen = { left: 0.2, top: 0.13, width: 0.6, height: 0.43 };

/**
 * What fans say, by language. General movie talk: no film or person is named. Only the languages of the country's
 * own rooms show, with English, which every country has.
 */
const linesByLanguage: Record<string, string[]> = {
  English: ['What a twist 😱', 'That climax 👏', 'Goosebumps ✨', 'Best movie this year 🍿', 'Instant classic ⭐', 'Mass scene 🔥'],
  Telugu: ['సూపర్ హిట్! 🔥', 'మాస్ సీన్ 👏', 'బ్లాక్‌బస్టర్ 🍿'],
  Hindi: ['क्या फ़िल्म है! 🍿', 'ज़बरदस्त 🔥', 'दिल जीत लिया ✨'],
  Tamil: ['மாஸ் சீன் 🎬', 'செம படம் 🔥'],
  Malayalam: ['അടിപൊളി പടം 👏', 'കിടിലൻ 🔥'],
  Kannada: ['ಸೂಪರ್ ಸಿನಿಮಾ ⭐', 'ಮಸ್ತ್ ಸೀನ್ 🔥'],
  Korean: ['대박 영화 👍', '소름 돋아 ✨'],
  Spanish: ['¡Qué peliculón!', '¡Qué giro! 😱'],
  Japanese: ['最高の映画 ✨', '泣けた 😭'],
};
/** The lines for these languages, taking turns so no language repeats twice in a row while others wait. */
export function bannerLines(languages: string[]) {
  const lists = [...new Set(['English', ...languages])].map((language) => linesByLanguage[language]).filter((list): list is string[] => !!list);
  const longest = Math.max(...lists.map((list) => list.length));
  const turns: string[] = [];
  for (let i = 0; i < longest; i++) for (const list of lists) if (list[i]) turns.push(list[i]);
  return turns;
}
const lanes = [0.03, 0.36, 0.68];
const rise = 4200;
const sceneMs = 3200;
const personMs = 4200;

/** A director or hero in the Cinema spotlight, from Huddle's server (TMDB). */
export type SpotlightPerson = { id: string; name: string; role: 'Director' | 'Hero'; photo: string; backdrop?: string; known: string; cinema: string; language: string };

export function CineChatBanner({ people = [], languages = [] }: { people?: SpotlightPerson[]; languages?: string[] }) {
  const still = useReducedMotion();
  const lines = bannerLines(languages);
  // Edge to edge, so the banner is as wide as the screen.
  const width = useScreenSize().width;
  const height = width / (W / H);
  return (
    <View aria-hidden style={{ width: '100%', aspectRatio: W / H, overflow: 'hidden', backgroundColor: '#000' }}>
      <Svg width="100%" height="100%" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMid slice" style={StyleSheet.absoluteFill}>
        <Defs>
          <RadialGradient id="room" cx="50%" cy="30%" r="70%">
            <Stop offset="0" stopColor="#1A2340" stopOpacity="0.55" />
            <Stop offset="0.55" stopColor="#070A16" stopOpacity="0.9" />
            <Stop offset="1" stopColor="#000" stopOpacity="1" />
          </RadialGradient>
          <RadialGradient id="screen" cx="50%" cy="45%" r="65%">
            <Stop offset="0" stopColor="#FFFFFF" stopOpacity="0.34" />
            <Stop offset="0.6" stopColor="#DDE6FF" stopOpacity="0.12" />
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
        {/* A starry ceiling, like the old picture palaces: small stars, brighter ones here and there. */}
        {stars.map(([x, y, r, o], i) => <Circle key={`s${i}`} cx={x} cy={y} r={r} fill="#FFFFFF" opacity={o} />)}
        <Polygon points={`${W * 0.5 - 30},${H} ${W * 0.5 + 30},${H} ${W * 0.8},${H * 0.56} ${W * 0.2},${H * 0.56}`} fill="url(#beam)" />
        <Rect x={W * screen.left} y={H * screen.top} width={W * screen.width} height={H * screen.height} rx="10" fill="url(#screen)" stroke="#FFFFFF" strokeOpacity="0.22" strokeWidth="2" />
        {Array.from({ length: 15 }, (_, i) => <Circle key={`b${i}`} cx={40 + i * 82} cy={H * 0.86} r="30" fill="#0E1018" stroke="#FFFFFF" strokeOpacity="0.06" />)}
        {Array.from({ length: 13 }, (_, i) => <Circle key={`f${i}`} cx={80 + i * 90} cy={H * 0.98} r="42" fill="#07080C" stroke="#FFFFFF" strokeOpacity="0.05" />)}
        <Rect x="0" y={H * 0.72} width={W} height={H * 0.28} fill="url(#floor)" />
      </Svg>
      <View pointerEvents="none" style={{ position: 'absolute', left: `${screen.left * 100}%`, top: `${screen.top * 100}%`, width: `${screen.width * 100}%`, height: `${screen.height * 100}%`, overflow: 'hidden', borderRadius: 6 }}>
        <Program still={still} people={people} />
      </View>
      <Twinkles still={still} />
      <FilmStrip still={still} />
      {lanes.map((x, lane) => <Lane key={x} x={x} lane={lane} lines={lines} still={still} height={height} />)}
      <View style={{ position: 'absolute', left: 14, top: 22, flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 8, height: 22, borderRadius: 11, backgroundColor: '#E5484D' }}>
        <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: '#FFF' }} />
        <T bold size={11} style={{ letterSpacing: 0.6 }}>LIVE</T>
      </View>
    </View>
  );
}

/**
 * What the screen plays, one after another, each fading into the next: two people from the spotlight, then a
 * film-making scene, and again. With no one in the spotlight (no TMDB key, or offline), only the scenes.
 */
const scenes = [Clapper, Camera, DirectorChair, Hero, CarChase, Dance, Credits];
function Program({ still, people }: { still: boolean; people: SpotlightPerson[] }) {
  const [step, setStep] = useState(0);
  // Step n: every third step is a scene, the others are people.
  const isScene = !people.length || step % 3 === 2;
  const sceneIndex = people.length ? Math.floor(step / 3) % scenes.length : step % scenes.length;
  const person = people.length ? people[(Math.floor(step / 3) * 2 + (step % 3)) % people.length] : undefined;
  useEffect(() => {
    if (still) return;
    const timer = setTimeout(() => setStep((one) => one + 1), isScene ? sceneMs : personMs);
    return () => clearTimeout(timer);
  }, [still, step, isScene]);
  // The next person's pictures load while this one shows.
  const next = people.length ? people[(Math.floor((step + 1) / 3) * 2 + ((step + 1) % 3)) % people.length] : undefined;
  useEffect(() => { if (next) void Image.prefetch([next.photo, ...(next.backdrop ? [next.backdrop] : [])], 'memory-disk').catch(() => {}); }, [next]);
  const Scene = scenes[still ? 0 : sceneIndex];
  return (
    <Animated.View key={step} entering={FadeIn.duration(450)} exiting={FadeOut.duration(350)} style={StyleSheet.absoluteFill}>
      {still && person ? <Spotlight person={person} still /> : isScene || !person ? <Scene still={still} /> : <Spotlight person={person} still={still} />}
    </Animated.View>
  );
}

/** One person in the spotlight: their film's still behind, their photo slowly zooming, and who they are. */
function Spotlight({ person, still }: { person: SpotlightPerson; still: boolean }) {
  const time = useScene(still, personMs);
  const zoom = useAnimatedStyle(() => ({ transform: [{ scale: interpolate(time.value, [0, 1], [1, 1.08]) }] }));
  const pan = useAnimatedStyle(() => ({ transform: [{ scale: 1.1 }, { translateX: interpolate(time.value, [0, 1], [-6, 6]) }] }));
  return (
    <View style={StyleSheet.absoluteFill}>
      {person.backdrop && (
        <Animated.View style={[StyleSheet.absoluteFill, pan]}>
          <Image source={person.backdrop} contentFit="cover" style={StyleSheet.absoluteFill} />
        </Animated.View>
      )}
      <View style={[StyleSheet.absoluteFill, { backgroundColor: '#000000A6' }]} />
      <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 8 }}>
        <View style={{ height: '88%', aspectRatio: 2 / 3, borderRadius: 6, overflow: 'hidden', borderWidth: StyleSheet.hairlineWidth, borderColor: '#FFFFFF66', backgroundColor: '#111' }}>
          <Animated.View style={[StyleSheet.absoluteFill, zoom]}>
            <Image source={person.photo} contentFit="cover" style={StyleSheet.absoluteFill} />
          </Animated.View>
        </View>
        <View style={{ flex: 1, minWidth: 0, gap: 1 }}>
          <View style={{ alignSelf: 'flex-start', paddingHorizontal: 5, height: 14, borderRadius: 4, justifyContent: 'center', backgroundColor: person.role === 'Director' ? '#FFFFFF' : accent }}>
            <T bold size={8} tone={person.role === 'Director' ? '#000000' : '#FFFFFF'} style={{ letterSpacing: 0.8, lineHeight: 10 }}>{t(person.role).toUpperCase()}</T>
          </View>
          <T bold size={14} numberOfLines={1} style={{ lineHeight: 18 }}>{person.name}</T>
          <T size={10} tone="#FFFFFFCC" numberOfLines={1} style={{ lineHeight: 13 }}>{t('Known for: {film}', { film: person.known })}</T>
          <T size={9} tone="#FFFFFF99" numberOfLines={1} style={{ lineHeight: 12 }}>{t(person.cinema)}</T>
        </View>
      </View>
      <View style={{ position: 'absolute', right: 5, bottom: 3 }}><T size={7} tone="#FFFFFF80">TMDB</T></View>
    </View>
  );
}

/** Runs once from 0 to 1 over the scene's time; at 1 at once with Reduce Motion. */
function useScene(still: boolean, ms = sceneMs) {
  const time = useSharedValue(still ? 1 : 0);
  useEffect(() => {
    if (still) return;
    time.value = withTiming(1, { duration: ms, easing: Easing.linear });
    return () => cancelAnimation(time);
  }, [still, time, ms]);
  return time;
}
/** Loops from 0 to 1 for as long as the scene shows. */
function useLoop(still: boolean, ms: number) {
  const time = useSharedValue(0);
  useEffect(() => {
    if (still) return;
    time.value = withRepeat(withTiming(1, { duration: ms, easing: Easing.linear }), -1, false);
    return () => cancelAnimation(time);
  }, [still, time, ms]);
  return time;
}
const Box = ({ children }: { children: React.ReactNode }) => <View style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center' }]}>{children}</View>;
const Word = ({ text, time, from, size = 13 }: { text: string; time: SharedValue<number>; from: number; size?: number }) => {
  const look = useAnimatedStyle(() => ({ opacity: interpolate(time.value, [from, from + 0.08], [0, 1], 'clamp'), transform: [{ scale: interpolate(time.value, [from, from + 0.08, from + 0.16], [0.6, 1.15, 1], 'clamp') }] }));
  return <Animated.View style={look}><T bold size={size} style={{ letterSpacing: 1.2 }}>{text}</T></Animated.View>;
};

function Reel({ spin }: { spin: SharedValue<number> }) {
  const look = useAnimatedStyle(() => ({ transform: [{ rotate: `${spin.value * 360}deg` }] }));
  return (
    <Animated.View style={[{ width: 22, height: 22 }, look]}>
      <Svg width={22} height={22}><Circle cx="11" cy="11" r="10" fill="none" stroke={ink} strokeWidth="1.5" />{[0, 1, 2].map((i) => <Circle key={i} cx={11 + Math.cos(i * 2.09) * 5.5} cy={11 + Math.sin(i * 2.09) * 5.5} r="2.2" fill={ink} />)}<Circle cx="11" cy="11" r="1.5" fill={ink} /></Svg>
    </Animated.View>
  );
}
function Car({ tint }: { tint: string }) {
  return (
    <Svg width={48} height={22}>
      <Path d="M3 15 L7 9 L16 6 L30 6 L38 10 L45 11 L45 16 L3 16 Z" fill={tint} stroke={ink} strokeWidth="1.2" strokeLinejoin="round" />
      <Circle cx="13" cy="17" r="4" fill="#000" stroke={ink} strokeWidth="1.3" /><Circle cx="36" cy="17" r="4" fill="#000" stroke={ink} strokeWidth="1.3" />
    </Svg>
  );
}
function Dancer({ flip }: { flip?: boolean }) {
  return (
    <Svg width={30} height={52} style={flip ? { transform: [{ scaleX: -1 }] } : undefined}>
      <Circle cx="15" cy="7" r="5" fill={ink} />
      <Path d="M15 12 L15 32 M15 17 L4 8 M15 17 L26 22 M15 32 L7 50 M15 32 L24 50" stroke={ink} strokeWidth="2.4" strokeLinecap="round" fill="none" />
      <Path d="M9 30 L21 30 L25 40 L5 40 Z" fill={accent} fillOpacity="0.9" />
    </Svg>
  );
}

/** 1. The clapperboard snaps shut: Action! */
function Clapper({ still }: { still: boolean }) {
  const time = useScene(still);
  const arm = useAnimatedStyle(() => ({ transform: [{ rotate: `${interpolate(time.value, [0, 0.25, 0.32, 0.36], [-30, -30, 2, 0], 'clamp')}deg` }] }));
  return (
    <Box>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
        <View style={{ width: 62, height: 48 }}>
          <Animated.View style={[{ position: 'absolute', left: 0, top: 0, width: 62, height: 11, transformOrigin: 'left bottom' }, arm]}>
            <Svg width={62} height={11}><Rect x="1" y="1" width="60" height="9" rx="2" fill="#000" stroke={ink} strokeWidth="1.5" />{[0, 1, 2, 3].map((i) => <Polygon key={i} points={`${6 + i * 15},1 ${14 + i * 15},1 ${8 + i * 15},10 ${0 + i * 15},10`} fill={ink} />)}</Svg>
          </Animated.View>
          <Svg width={62} height={37} style={{ position: 'absolute', left: 0, top: 11 }}>
            <Rect x="1" y="1" width="60" height="35" rx="3" fill="#000" stroke={ink} strokeWidth="1.5" />
            <Line x1="1" y1="13" x2="61" y2="13" stroke={ink} strokeWidth="1" /><Line x1="31" y1="13" x2="31" y2="36" stroke={ink} strokeWidth="1" />
          </Svg>
          <View style={{ position: 'absolute', left: 4, top: 14 }}><T bold size={7} tone="#FFFFFFCC">SCENE 1</T></View>
          <View style={{ position: 'absolute', left: 4, top: 29 }}><T bold size={7} tone="#FFFFFFCC">TAKE 1</T></View>
        </View>
        <Word text="ACTION!" time={time} from={still ? 0 : 0.36} size={15} />
      </View>
    </Box>
  );
}

/** 2. A film camera on its tripod, both reels turning. */
function Camera({ still }: { still: boolean }) {
  const spin = useLoop(still, 1400);
  return (
    <Box>
      <View style={{ width: 90, height: 66 }}>
        <View style={{ position: 'absolute', left: 14, top: 0, flexDirection: 'row', gap: 4 }}><Reel spin={spin} /><Reel spin={spin} /></View>
        <Svg width={90} height={66} style={StyleSheet.absoluteFill}>
          <Rect x="12" y="22" width="44" height="22" rx="3" fill="#000" stroke={ink} strokeWidth="1.5" />
          <Polygon points="56,27 72,21 72,45 56,39" fill="#000" stroke={ink} strokeWidth="1.5" strokeLinejoin="round" />
          <Circle cx="22" cy="33" r="2.5" fill={accent} />
          <Line x1="34" y1="44" x2="22" y2="65" stroke={ink} strokeWidth="1.5" /><Line x1="34" y1="44" x2="34" y2="65" stroke={ink} strokeWidth="1.5" /><Line x1="34" y1="44" x2="46" y2="65" stroke={ink} strokeWidth="1.5" />
        </Svg>
      </View>
    </Box>
  );
}

/** 3. The director's chair and megaphone: Cut! */
function DirectorChair({ still }: { still: boolean }) {
  const time = useScene(still);
  return (
    <Box>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <Svg width={70} height={62}>
          <Rect x="10" y="6" width="40" height="13" rx="2" fill={accent} fillOpacity="0.85" stroke={ink} strokeWidth="1.5" />
          <Line x1="12" y1="19" x2="12" y2="36" stroke={ink} strokeWidth="1.5" /><Line x1="48" y1="19" x2="48" y2="36" stroke={ink} strokeWidth="1.5" />
          <Rect x="8" y="33" width="44" height="6" rx="1" fill={ink} />
          <Line x1="12" y1="39" x2="48" y2="61" stroke={ink} strokeWidth="1.5" /><Line x1="48" y1="39" x2="12" y2="61" stroke={ink} strokeWidth="1.5" />
          <Polygon points="52,24 66,16 66,34" fill="#000" stroke={ink} strokeWidth="1.5" strokeLinejoin="round" />
        </Svg>
        <Word text="CUT!" time={time} from={still ? 0 : 0.4} size={18} />
      </View>
    </Box>
  );
}

/** 4. Our own caped hero flies across the screen, past a few stars. No one's character. */
function Hero({ still }: { still: boolean }) {
  const time = useScene(still);
  const fly = useAnimatedStyle(() => ({ transform: [{ translateX: interpolate(time.value, [0, 1], [-140, 140]) }, { translateY: Math.sin(time.value * Math.PI * 3) * 4 }, { rotate: '-8deg' }] }));
  return (
    <Box>
      <Svg width="100%" height="100%" style={StyleSheet.absoluteFill}>
        {[[30, 14], [190, 18], [120, 8], [60, 60], [210, 56]].map(([x, y]) => <Circle key={`${x}`} cx={x} cy={y} r="1.3" fill={ink} opacity="0.7" />)}
      </Svg>
      <Animated.View style={fly}>
        <Svg width={84} height={34}>
          {[4, 12, 20].map((y) => <Line key={y} x1="0" y1={y + 6} x2="16" y2={y + 6} stroke={ink} strokeOpacity="0.5" strokeWidth="1.2" strokeLinecap="round" />)}
          <Path d="M24 12 C38 4, 52 6, 58 12 L40 22 C34 26, 26 22, 24 12 Z" fill={accent} />
          <Path d="M40 13 L70 13 C74 13, 74 19, 70 19 L40 19 Z" fill={ink} />
          <Circle cx="76" cy="15" r="5" fill={ink} />
          <Path d="M70 13 L82 8" stroke={ink} strokeWidth="2.6" strokeLinecap="round" />
        </Svg>
      </Animated.View>
    </Box>
  );
}

/** 5. A car chase along a road, with speed lines. */
function CarChase({ still }: { still: boolean }) {
  const road = useLoop(still, 500);
  const time = useScene(still);
  const dashes = useAnimatedStyle(() => ({ transform: [{ translateX: -road.value * 30 }] }));
  const cars = useAnimatedStyle(() => ({ transform: [{ translateX: interpolate(time.value, [0, 1], [-30, 30]) }] }));
  return (
    <Box>
      <Animated.View style={[{ flexDirection: 'row', alignItems: 'flex-end', gap: 26, marginBottom: 6 }, cars]}>
        <Car tint="#000" /><Car tint={accent} />
      </Animated.View>
      <View style={{ position: 'absolute', left: 0, right: 0, bottom: 12, height: 2, overflow: 'hidden' }}>
        <Animated.View style={[{ flexDirection: 'row', gap: 14, width: 600 }, dashes]}>{Array.from({ length: 20 }, (_, i) => <View key={i} style={{ width: 16, height: 2, backgroundColor: '#FFFFFF80' }} />)}</Animated.View>
      </View>
    </Box>
  );
}

/** 6. A dance number: two dancers under spotlights, swaying in turn. */
function Dance({ still }: { still: boolean }) {
  const beat = useLoop(still, 900);
  const left = useAnimatedStyle(() => ({ transform: [{ rotate: `${Math.sin(beat.value * Math.PI * 2) * 12}deg` }, { translateY: -Math.abs(Math.sin(beat.value * Math.PI * 2)) * 3 }] }));
  const right = useAnimatedStyle(() => ({ transform: [{ rotate: `${-Math.sin(beat.value * Math.PI * 2) * 12}deg` }, { translateY: -Math.abs(Math.cos(beat.value * Math.PI * 2)) * 3 }] }));
  return (
    <Box>
      <Svg width="100%" height="100%" style={StyleSheet.absoluteFill}>
        <Polygon points="70,0 90,0 110,80 40,80" fill="#FFFFFF" fillOpacity="0.08" />
        <Polygon points="150,0 170,0 200,80 130,80" fill="#FFFFFF" fillOpacity="0.08" />
      </Svg>
      <View style={{ flexDirection: 'row', gap: 34, marginTop: 8 }}>
        <Animated.View style={[{ transformOrigin: 'bottom' }, left]}><Dancer /></Animated.View>
        <Animated.View style={[{ transformOrigin: 'bottom' }, right]}><Dancer flip /></Animated.View>
      </View>
    </Box>
  );
}

/** 7. The credits roll, ending on CineChat. */
function Credits({ still }: { still: boolean }) {
  const time = useScene(still);
  const roll = useAnimatedStyle(() => ({ transform: [{ translateY: interpolate(time.value, [0, 0.8, 1], [70, -52, -52]) }] }));
  return (
    <View style={[StyleSheet.absoluteFill, { alignItems: 'center' }]}>
      <Animated.View style={[{ alignItems: 'center', gap: 6 }, roll]}>
        <T size={9} tone="#FFFFFFB3" style={{ letterSpacing: 1 }}>DIRECTED BY</T>
        <T bold size={11} style={{ letterSpacing: 1 }}>YOU</T>
        <T size={9} tone="#FFFFFFB3" style={{ letterSpacing: 1 }}>STARRING</T>
        <T bold size={11} style={{ letterSpacing: 1 }}>FANS EVERYWHERE</T>
        <T bold size={20} tone={ink} style={{ marginTop: 8 }}>CineChat</T>
      </Animated.View>
    </View>
  );
}

/** The stars on the ceiling, placed the same every time: [x, y, size, brightness], away from the screen. */
const stars: [number, number, number, number][] = Array.from({ length: 70 }, (_, i) => {
  const x = ((i * 977) % W);
  const y = 18 + ((i * 613) % Math.round(H * 0.62));
  const onScreen = x > W * 0.18 && x < W * 0.82 && y > H * 0.11 && y < H * 0.58;
  return [x, onScreen ? (y * 0.1) + 16 : y, i % 9 === 0 ? 2.6 : i % 3 === 0 ? 1.7 : 1.1, i % 9 === 0 ? 0.95 : i % 3 === 0 ? 0.7 : 0.45];
});
/** A few stars that twinkle, in turn. */
const twinkleAt = [[0.07, 0.2], [0.93, 0.16], [0.13, 0.48], [0.88, 0.44], [0.5, 0.05], [0.31, 0.06], [0.7, 0.07]] as const;
function Twinkles({ still }: { still: boolean }) {
  const time = useSharedValue(0);
  useEffect(() => {
    if (still) return;
    time.value = withRepeat(withTiming(1, { duration: 3600, easing: Easing.inOut(Easing.sin) }), -1, true);
    return () => cancelAnimation(time);
  }, [still, time]);
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      {twinkleAt.map(([x, y], i) => <Twinkle key={i} x={x} y={y} time={time} odd={i % 2 === 1} still={still} />)}
    </View>
  );
}
function Twinkle({ x, y, time, odd, still }: { x: number; y: number; time: SharedValue<number>; odd: boolean; still: boolean }) {
  const look = useAnimatedStyle(() => {
    const glow = still ? 0.7 : odd ? 1 - time.value : time.value;
    return { opacity: 0.25 + glow * 0.75, transform: [{ scale: 0.6 + glow * 0.6 }] };
  });
  return (
    <Animated.View style={[{ position: 'absolute', left: `${x * 100}%`, top: `${y * 100}%`, width: 8, height: 8, alignItems: 'center', justifyContent: 'center' }, look]}>
      <View style={{ position: 'absolute', width: 8, height: 1.2, borderRadius: 1, backgroundColor: '#FFFFFF' }} />
      <View style={{ position: 'absolute', width: 1.2, height: 8, borderRadius: 1, backgroundColor: '#FFFFFF' }} />
      <View style={{ width: 3, height: 3, borderRadius: 1.5, backgroundColor: '#FFFFFF', shadowColor: '#FFFFFF', shadowOpacity: 1, shadowRadius: 4 }} />
    </Animated.View>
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

/** One lane of messages over the seats: one at a time, each rising a little and fading before the screen. */
function Lane({ x, lane, lines, still, height }: { x: number; lane: number; lines: string[]; still: boolean; height: number }) {
  const [round, setRound] = useState(0);
  useEffect(() => {
    if (still) return;
    let timer: ReturnType<typeof setInterval> | undefined;
    // The lanes start a third of a rise apart, so messages come one by one.
    const start = setTimeout(() => { setRound(1); timer = setInterval(() => setRound((one) => one + 1), rise); }, lane * (rise / lanes.length));
    return () => { clearTimeout(start); clearInterval(timer); };
  }, [still, lane]);
  if (!still && round === 0) return null;
  return <Bubble key={round} text={lines[(lane + round * lanes.length) % lines.length]} x={x} still={still} height={height} />;
}

function Bubble({ text, x, still, height }: { text: string; x: number; still: boolean; height: number }) {
  const go = useSharedValue(still ? 0.5 : 0);
  useEffect(() => {
    if (still) return;
    go.value = withTiming(1, { duration: rise, easing: Easing.out(Easing.quad) });
    return () => cancelAnimation(go);
  }, [still, go]);
  const look = useAnimatedStyle(() => ({
    opacity: still ? 1 : interpolate(go.value, [0, 0.15, 0.75, 1], [0, 1, 1, 0]),
    transform: [{ translateY: interpolate(go.value, [0, 1], [height * 0.86, height * 0.6]) }, { scale: interpolate(go.value, [0, 0.15], [0.85, 1], 'clamp') }],
  }));
  return (
    <Animated.View pointerEvents="none" style={[{ position: 'absolute', top: 0, left: `${x * 100}%`, maxWidth: '31%', paddingHorizontal: 10, height: 26, justifyContent: 'center', borderRadius: 13,
      backgroundColor: '#FFFFFF24', borderWidth: StyleSheet.hairlineWidth, borderColor: '#FFFFFF4D' }, look]}>
      <T bold size={12} numberOfLines={1}>{text}</T>
    </Animated.View>
  );
}
