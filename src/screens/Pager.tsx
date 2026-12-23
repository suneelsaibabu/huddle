import { useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { ScrollView, View } from 'react-native';
import { t } from '../core/language.ts';
import { RoundButton } from '../ui/kit.tsx';
import { color } from '../ui/theme.ts';

/** Pages side by side that swipe left and right. The arrows are for people who can't swipe, such as with a mouse. */
export function Pager({ pages, onPage }: { pages: { id: string; content: ReactNode }[]; onPage?: (index: number) => void }) {
  const [width, setWidth] = useState(0);
  const [index, setIndex] = useState(0);
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const shown = Math.min(index, pages.length - 1);
  const moved = (x: number) => {
    const next = Math.min(pages.length - 1, Math.max(0, Math.round(x / width)));
    if (next === index) return;
    setIndex(next);
    onPage?.(next);
  };
  const go = (by: number) => scroll.current?.scrollTo({ x: (shown + by) * width, animated: true });
  return (
    <View style={{ gap: 10 }} onLayout={(event) => setWidth(event.nativeEvent.layout.width)}>
      {width > 0 && (
        <ScrollView ref={scroll} horizontal pagingEnabled showsHorizontalScrollIndicator={false} scrollEventThrottle={32} onScroll={(event) => moved(event.nativeEvent.contentOffset.x)}>
          {pages.map(({ id, content }) => <View key={id} style={{ width }}>{content}</View>)}
        </ScrollView>
      )}
      {pages.length > 1 && (
        <View style={{ flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 16 }}>
          <RoundButton icon="back" label="Previous page" disabled={shown === 0} onPress={() => go(-1)} />
          <View accessible accessibilityLabel={t('Page {page} of {count}', { page: shown + 1, count: pages.length })} style={{ flexDirection: 'row', gap: 6 }}>
            {pages.map(({ id }, i) => <View key={id} style={{ width: i === shown ? 22 : 6, height: 6, borderRadius: 3, backgroundColor: i === shown ? color.bright : color.lineStrong }} />)}
          </View>
          <RoundButton icon="next" label="Next page" disabled={shown === pages.length - 1} onPress={() => go(1)} />
        </View>
      )}
    </View>
  );
}
