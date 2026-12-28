import { createContext, forwardRef, useContext, useEffect, useImperativeHandle, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { t } from '../core/language.ts';
import { ScrollHold } from '../ui/kit.tsx';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import * as Haptics from 'expo-haptics';
import { color } from '../ui/theme.ts';

export type LoopHandle = { go: (index: number, isQuick?: boolean) => void };
/** Something on a page, such as sliding along the movie dots, can hold the pages still while the finger is down. */
export const PageHold = createContext<(isHeld: boolean) => void>(() => {});

/**
 * Pages side by side that swipe left and right without an end: past the last page comes the first again, and before the
 * first comes the last. A copy of each end sits beyond the other, and once a swipe settles on a copy it jumps to the real page.
 */
export const Loop = forwardRef<LoopHandle, { pages: { id: string; content: ReactNode }[]; width: number; onPage: (index: number) => void; pageStyle?: object; /** The page it opens on. */ start?: number; /** Held still, as while sliding along its dots. */ isHeld?: boolean;
  /** As tall as the page on screen, not the tallest page, so a short page leaves no empty space and a long one shows all of it. */ fitsShown?: boolean }>(
  function Loop({ pages, width, onPage, pageStyle, start = 0, isHeld: isHeldOutside = false, fitsShown = false }, handle) {
    const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
    const count = pages.length;
    const loops = count > 1;
    // Where it opens is fixed at first. Were it to follow `start`, every new card would move the list mid-swipe and leave it stuck between two.
    const [first] = useState(() => (start < pages.length ? start : 0));
    const shown = useRef(first);
    const placed = useRef(false);
    const real = (slot: number) => (loops ? (slot - 1 + count) % count : 0);
    const [heights, setHeights] = useState<Record<string, number>>({});
    const [shownIndex, setShownIndex] = useState(first);
    const tell = (slot: number) => {
      const index = real(slot);
      if (index === shown.current) return;
      shown.current = index;
      setShownIndex(index);
      onPage(index);
    };
    // If the width changes, as when the screen rotates or settles, it lines the card up again instead of showing part of the next.
    useEffect(() => { scroll.current?.scrollTo({ x: (loops ? shown.current + 1 : shown.current) * width, animated: false }); }, [width, loops]);
    // A quick go, as while sliding along the dots, jumps without the slide so it keeps up with the finger.
    useImperativeHandle(handle, () => ({ go: (index: number, isQuick = false) => scroll.current?.scrollTo({ x: (loops ? index + 1 : index) * width, animated: !isQuick }) }), [width, loops]);
    const settle = (x: number) => {
      if (!loops) return;
      const slot = Math.round(x / width);
      if (slot === 0) scroll.current?.scrollTo({ x: count * width, animated: false });
      else if (slot === count + 1) scroll.current?.scrollTo({ x: width, animated: false });
    };
    const [isHeld, setHeld] = useState(false);
    const slots = loops ? [{ ...pages[count - 1]!, id: `${pages[count - 1]!.id}-before` }, ...pages, { ...pages[0]!, id: `${pages[0]!.id}-after` }] : pages;
    return (
      <PageHold.Provider value={setHeld}>
      <ScrollView ref={scroll} style={fitsShown ? { flexGrow: 0, height: heights[pages[shownIndex]?.id ?? ''] ?? undefined } : undefined} scrollEnabled={!isHeld && !isHeldOutside} horizontal pagingEnabled snapToInterval={width} snapToAlignment="start" decelerationRate="fast" disableIntervalMomentum showsHorizontalScrollIndicator={false} scrollEventThrottle={32}
        contentOffset={{ x: (loops ? first + 1 : first) * width, y: 0 }}
        onContentSizeChange={() => { if (!placed.current && loops) { placed.current = true; scroll.current?.scrollTo({ x: (shown.current + 1) * width, animated: false }); } }}
        onScroll={(event) => tell(Math.round(event.nativeEvent.contentOffset.x / width))}
        onMomentumScrollEnd={(event) => settle(event.nativeEvent.contentOffset.x)}
        onScrollEndDrag={(event) => { if (!event.nativeEvent.velocity?.x) settle(event.nativeEvent.contentOffset.x); }}>
        {slots.map(({ id, content }, slot) => (
          <View key={id} style={[{ width, overflow: 'hidden' }, fitsShown && { alignSelf: 'flex-start' }, pageStyle]}>
            {/* Measured inside the page, so the height is the card's own, never one stretched to a taller card. */}
            {fitsShown ? (
              <View onLayout={(event) => {
                if (slot !== (loops ? real(slot) + 1 : slot)) return;
                const page = pages[real(slot)]!.id;
                const tall = Math.ceil(event.nativeEvent.layout.height);
                setHeights((before) => (before[page] === tall ? before : { ...before, [page]: tall }));
              }}>{content}</View>
            ) : content}
          </View>
        ))}
      </ScrollView>
      </PageHold.Provider>
    );
  },
);

/**
 * The dots under swiping pages. Tapping one goes to its page. Sliding sideways along the row, with no hold first, as on
 * iPhone, goes back and forth through the
 * pages under the finger, quickly, with the page and the screen held still meanwhile.
 */
export function Dots({ count, shown, go, names, onHold, tone = color.bright }: {
  count: number; shown: number; go: (index: number, isQuick?: boolean) => void; names?: string[]; onHold?: (isHeld: boolean) => void; tone?: string;
}) {
  const [isHeld, setHeld] = useState(false);
  const holdScreen = useContext(ScrollHold);
  const holdPages = useContext(PageHold);
  const last = useRef(-1);
  const hold = (next: boolean) => { setHeld(next); holdScreen(next); holdPages(next); onHold?.(next); };
  // Where the slide started and on which page: each short step from there, about the gap between two dots, is one page.
  const start = useRef({ x: 0, index: 0 });
  const step = 22;
  const pick = (x: number) => {
    const index = Math.max(0, Math.min(count - 1, start.current.index + Math.round((x - start.current.x) / step)));
    if (index === last.current) return;
    // A light tick with each step, as in the phone's own pickers.
    if (last.current !== -1) void Haptics.selectionAsync().catch(() => {});
    last.current = index;
    go(index, true);
  };
  const slide = usePanGesture({
    // Starts as soon as the finger moves a little sideways; a move up or down is left to the page, and a tap to the dot.
    activeOffsetX: [-6, 6],
    failOffsetY: [-12, 12],
    runOnJS: true,
    // A firmer tap when the hold starts, so the person knows they can slide now.
    onActivate: (event) => { last.current = shown; start.current = { x: event.x - (event.translationX ?? 0), index: shown }; hold(true); pick(event.x); },
    onUpdate: (event) => pick(event.x),
    onDeactivate: () => { hold(false); last.current = -1; },
  });
  if (count < 2) return null;
  const label = (i: number) => names?.[i] ?? t('Page {page}', { page: i + 1 });
  const size = isHeld ? 8 : 6;
  return (
    <GestureDetector gesture={slide}>
      <View accessibilityLabel={t('Page {page} of {count}', { page: shown + 1, count })}
        accessibilityHint={t('Slide along the dots to go back and forth')} style={{ alignSelf: 'stretch', height: 30, justifyContent: 'center' }}>
        <View style={{ flexDirection: 'row', justifyContent: 'center', alignItems: 'center', alignSelf: 'center', gap: isHeld ? 7 : 6, paddingVertical: 6, paddingHorizontal: 10, borderRadius: 12, backgroundColor: isHeld ? '#FFFFFF14' : undefined }}>
          {Array.from({ length: count }, (_, i) => (
            <Pressable key={i} role="button" accessibilityLabel={label(i)} hitSlop={8} onPress={() => go(i)}>
              <View style={{ width: i === shown ? size * 3.4 : size, height: size, borderRadius: size / 2, backgroundColor: i === shown ? tone : color.lineStrong }} />
            </Pressable>
          ))}
        </View>
      </View>
    </GestureDetector>
  );
}

/** Pages that swipe left and right, round and round, with dots below. */
export function Pager({ pages, onPage, names, turns = 0 }: { pages: { id: string; content: ReactNode }[]; onPage?: (index: number) => void; names?: string[]; /** Each time it goes up, the next page slides in, such as when a video ends. */ turns?: number }) {
  const [width, setWidth] = useState(0);
  const [index, setIndex] = useState(0);
  const loop = useRef<LoopHandle>(null);
  const [isHeld, setHeld] = useState(false);
  const shown = Math.min(index, pages.length - 1);
  useEffect(() => { if (turns && pages.length > 1) loop.current?.go((shown + 1) % pages.length, false); }, [turns]);
  return (
    <View style={{ gap: 10 }} onLayout={(event) => setWidth(event.nativeEvent.layout.width)}>
      {width > 0 && <Loop ref={loop} pages={pages} width={width} isHeld={isHeld} onPage={(next) => { setIndex(next); onPage?.(next); }} />}
      <Dots count={pages.length} shown={shown} names={names} onHold={setHeld} go={(i, isQuick) => { if (isQuick) setIndex(i); loop.current?.go(i, isQuick); }} />
    </View>
  );
}
