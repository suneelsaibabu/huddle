// CineChat's banner, drawn in the app instead of a photo, so there's no picture licence to buy: a cinema screen
// glowing in the dark, the projector's beam, the audience's heads in the seats, and a film strip sliding along the
// top. The screen plays short film-making scenes one after another (a clapperboard, a camera rolling, the director's
// chair, our own caped hero, a car chase, a dance number, the credits), and fans' messages in CineChat's languages
// rise from the seats in three lanes that never overlap. Every drawing is our own: no real film, character or person.
// With Reduce Motion on, the clapperboard stands still and three messages rest over the seats.
import { useScreenSize } from './screenSize.ts';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { Easing, FadeIn, FadeOut, cancelAnimation, interpolate, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';
import { Image } from 'expo-image';
import { cinemaPhotos } from './cinemaPhotos.ts';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { T } from './kit.tsx';

const W = 1206;
const H = 532;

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
      <PhotoShow still={still} />
      {lanes.map((x, lane) => <Lane key={x} x={x} lane={lane} lines={lines} still={still} height={height} />)}
      <View style={{ position: 'absolute', left: 14, top: 22, flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 8, height: 22, borderRadius: 11, backgroundColor: '#E5484D' }}>
        <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: '#FFF' }} />
        <T bold size={11} style={{ letterSpacing: 0.6 }}>LIVE</T>
      </View>
    </View>
  );
}

/** Huddle's film photos, one after another, each fading into the next, dark at the bottom so the comments read. */
function PhotoShow({ still }: { still: boolean }) {
  const [step, setStep] = useState(0);
  useEffect(() => {
    if (still) return;
    const timer = setInterval(() => setStep((one) => one + 1), 5000);
    return () => clearInterval(timer);
  }, [still]);
  const photo = cinemaPhotos[step % cinemaPhotos.length]!;
  return (
    <View style={StyleSheet.absoluteFill}>
      <Animated.View key={step} entering={still ? undefined : FadeIn.duration(900)} exiting={still ? undefined : FadeOut.duration(900)} style={StyleSheet.absoluteFill}>
        <Image source={photo.image} contentFit="cover" style={StyleSheet.absoluteFill} />
      </Animated.View>
      <View style={[StyleSheet.absoluteFill, { backgroundColor: '#000', opacity: 0.25 }]} />
      <Svg width="100%" height="100%" preserveAspectRatio="none" viewBox="0 0 1 1" style={StyleSheet.absoluteFill}>
        <Defs><LinearGradient id="fade" x1="0" y1="0" x2="0" y2="1"><Stop offset="0.4" stopColor="#000" stopOpacity="0" /><Stop offset="1" stopColor="#000" stopOpacity="0.75" /></LinearGradient></Defs>
        <Rect x="0" y="0" width="1" height="1" fill="url(#fade)" />
      </Svg>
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
