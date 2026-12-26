import { createContext, forwardRef, useEffect, useImperativeHandle, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { t } from '../core/language.ts';
import { T } from '../ui/kit.tsx';
import { color } from '../ui/theme.ts';

export type LoopHandle = { go: (index: number) => void };
/** Something on a page, such as sliding along the movie dots, can hold the pages still while the finger is down. */
export const PageHold = createContext<(isHeld: boolean) => void>(() => {});

/**
 * Pages side by side that swipe left and right without an end: past the last page comes the first again, and before the
 * first comes the last. A copy of each end sits beyond the other, and once a swipe settles on a copy it jumps to the real page.
 */
export const Loop = forwardRef<LoopHandle, { pages: { id: string; content: ReactNode }[]; width: number; onPage: (index: number) => void; pageStyle?: object; /** The page it opens on. */ start?: number }>(
  function Loop({ pages, width, onPage, pageStyle, start = 0 }, handle) {
    const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
    const count = pages.length;
    const loops = count > 1;
    // Where it opens is fixed at first. Were it to follow `start`, every new card would move the list mid-swipe and leave it stuck between two.
    const [first] = useState(() => (start < pages.length ? start : 0));
    const shown = useRef(first);
    const placed = useRef(false);
    const real = (slot: number) => (loops ? (slot - 1 + count) % count : 0);
    const tell = (slot: number) => {
      const index = real(slot);
      if (index === shown.current) return;
      shown.current = index;
      onPage(index);
    };
    // If the width changes, as when the screen rotates or settles, it lines the card up again instead of showing part of the next.
    useEffect(() => { scroll.current?.scrollTo({ x: (loops ? shown.current + 1 : shown.current) * width, animated: false }); }, [width, loops]);
    useImperativeHandle(handle, () => ({ go: (index: number) => scroll.current?.scrollTo({ x: (loops ? index + 1 : index) * width, animated: true }) }), [width, loops]);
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
      <ScrollView ref={scroll} scrollEnabled={!isHeld} horizontal pagingEnabled snapToInterval={width} snapToAlignment="start" decelerationRate="fast" disableIntervalMomentum showsHorizontalScrollIndicator={false} scrollEventThrottle={32}
        contentOffset={{ x: (loops ? first + 1 : first) * width, y: 0 }}
        onContentSizeChange={() => { if (!placed.current && loops) { placed.current = true; scroll.current?.scrollTo({ x: (shown.current + 1) * width, animated: false }); } }}
        onScroll={(event) => tell(Math.round(event.nativeEvent.contentOffset.x / width))}
        onMomentumScrollEnd={(event) => settle(event.nativeEvent.contentOffset.x)}
        onScrollEndDrag={(event) => { if (!event.nativeEvent.velocity?.x) settle(event.nativeEvent.contentOffset.x); }}>
        {slots.map(({ id, content }) => <View key={id} style={[{ width, overflow: 'hidden' }, pageStyle]}>{content}</View>)}
      </ScrollView>
      </PageHold.Provider>
    );
  },
);

/**
 * The dots under swiping pages. Tapping one goes to its page. A long press lists every page by name, to jump straight to the one wanted.
 */
export function Dots({ count, shown, go, names }: { count: number; shown: number; go: (index: number) => void; names?: string[] }) {
  const [isPicking, setPicking] = useState(false);
  if (count < 2) return null;
  const label = (i: number) => names?.[i] ?? t('Page {page}', { page: i + 1 });
  return (
    <View style={{ gap: 10 }}>
      <Pressable accessibilityLabel={t('Page {page} of {count}', { page: shown + 1, count })} accessibilityHint={t('Hold to pick a page')} delayLongPress={300}
        onLongPress={() => setPicking(!isPicking)} style={{ flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 6, paddingVertical: 6 }}>
        {Array.from({ length: count }, (_, i) => (
          <Pressable key={i} role="button" accessibilityLabel={label(i)} hitSlop={8} onPress={() => go(i)} delayLongPress={300} onLongPress={() => setPicking(!isPicking)}>
            <View style={{ width: i === shown ? 22 : 6, height: 6, borderRadius: 3, backgroundColor: i === shown ? color.bright : color.lineStrong }} />
          </Pressable>
        ))}
      </Pressable>
      {isPicking && (
        <View role="menu" style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8, padding: 12, borderRadius: 18, borderWidth: 1, borderColor: color.edge, backgroundColor: color.card }}>
          {Array.from({ length: count }, (_, i) => (
            <Pressable key={i} role="menuitem" onPress={() => { go(i); setPicking(false); }}
              style={{ minHeight: 36, paddingHorizontal: 14, justifyContent: 'center', borderRadius: 18, borderWidth: 1, borderColor: i === shown ? color.bright : color.graphiteLine, backgroundColor: color.surface }}>
              <T bold size={13} tone={i === shown ? color.white : color.soft} numberOfLines={1}>{label(i)}</T>
            </Pressable>
          ))}
        </View>
      )}
    </View>
  );
}

/** Pages that swipe left and right, round and round, with dots below. */
export function Pager({ pages, onPage, names }: { pages: { id: string; content: ReactNode }[]; onPage?: (index: number) => void; names?: string[] }) {
  const [width, setWidth] = useState(0);
  const [index, setIndex] = useState(0);
  const loop = useRef<LoopHandle>(null);
  const shown = Math.min(index, pages.length - 1);
  return (
    <View style={{ gap: 10 }} onLayout={(event) => setWidth(event.nativeEvent.layout.width)}>
      {width > 0 && <Loop ref={loop} pages={pages} width={width} onPage={(next) => { setIndex(next); onPage?.(next); }} />}
      <Dots count={pages.length} shown={shown} names={names} go={(i) => loop.current?.go(i)} />
    </View>
  );
}
