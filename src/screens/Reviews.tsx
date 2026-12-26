// Reviews: new movies, cars, phones, tech and products. A category's poll, what's trending and what's older; then an item's
// rating, AI summary, reviews as cards (friends first, then most Helpful), and replies one level deep.
import { memo, useEffect, useState } from 'react';
import { Image as WebImage } from 'expo-image';
import { GestureDetector, GestureHandlerRootView, usePanGesture } from 'react-native-gesture-handler';
import Reanimated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import type { LiveMovies } from '../core/liveMovies.ts';
import { LiveMoviesCard } from './LiveMoviesCard.tsx';
import { recall, remember } from '../ui/remember.ts';
import { ActivityIndicator, RefreshControl, TextInput, Linking, Modal, PanResponder, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { app, useApp } from '../appModel.ts';
import { localeOf, t } from '../core/language.ts';
import { brandsOf, chipsMatching, forYou, likedChipsIn, searchItems, buyLinkOf, videoLinkOf, buyWhere, isBuyable, photosLinkOf, designPollOf, hotToday, isUpcoming, itemsIn, pollIn, looksFake, pollPercents, repliesOf, reviewCategories, reviewLimits, sortReviews, type Review, type ReviewCategory, type ReviewItem, type ReviewPoll } from '../core/reviews.ts';
import { Icon, type IconName } from '../ui/icons.tsx';
import { Field, T, styles, dismissMode } from '../ui/kit.tsx';
import { color } from '../ui/theme.ts';
import { useNow } from './useNow.ts';
import { SendTo } from './SendTo.tsx';
import { Sheet } from './Sheet.tsx';

export const categoryIcons: Record<ReviewCategory, IconName> = { Deals: 'tag', Beauty: 'beauty', Movies: 'film', Music: 'music', Cars: 'car', Phones: 'phone', Tech: 'globe', Products: 'store', Gifts: 'gift' };
/** Gold stars, filled to the rating, with a half star for ratings such as 4.5. */
/** A deal's price now, the usual price crossed out, and the store. */
export function DealPrice({ item, size = 14 }: { item: ReviewItem; size?: number }) {
  if (!item.price) return null;
  return (
    <View style={[styles.row, { gap: 6, flexWrap: 'wrap' }]}>
      <T bold size={size + 2} tone="#32D74B">{item.price}</T>
      {!!item.wasPrice && <Text style={{ fontSize: size - 1, color: '#8E8E93', textDecorationLine: 'line-through' }}>{item.wasPrice}</Text>}
      {!!item.store && <T size={size - 2} tone="#8E8E93">{item.store}</T>}
    </View>
  );
}

export function Stars({ value, size = 14 }: { value: number; size?: number }) {
  const halves = Math.round(value * 2);
  return (
    <View accessibilityLabel={t('{count} out of 5 stars', { count: value.toFixed(1) })} style={{ flexDirection: 'row', gap: 1 }}>
      {[1, 2, 3, 4, 5].map((star) => {
        const fill = halves >= star * 2 ? 1 : halves === star * 2 - 1 ? 0.5 : 0;
        return (
          <View key={star} style={{ width: size, height: size * 1.2, justifyContent: 'center' }}>
            <Text style={{ position: 'absolute', fontSize: size, lineHeight: size * 1.2, color: color.starEmpty }}>★</Text>
            {fill > 0 && <View style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: size * fill, overflow: 'hidden' }}><Text style={{ fontSize: size, lineHeight: size * 1.2, color: color.star }}>★</Text></View>}
          </View>
        );
      })}
    </View>
  );
}
const dateText = (value: string | number) => new Date(typeof value === 'string' ? `${value}T12:00:00` : value).toLocaleDateString(localeOf(app.language), { month: 'short', day: 'numeric', year: 'numeric' });

// A modern iOS look for this screen: flat rounded cards on black, a pill-shaped category switcher, big picture cards to swipe,
// and the system blue for actions, rather than the metal buttons used elsewhere.
const ui = { card: '#1C1C1E', raised: '#2C2C2E', line: '#38383A', label: '#FFFFFF', second: '#8E8E93', blue: '#0A84FF', red: '#FF453A' };
export const tintOf: Record<ReviewCategory, string> = { Deals: '#FF453A', Beauty: '#FF2D92', Movies: '#5E5CE6', Music: '#BF5AF2', Cars: '#30B0C7', Phones: '#FF9F0A', Tech: '#32D74B', Products: '#FF375F', Gifts: '#FF6482' };

/** The bright white of the words on buttons. */
const pearl = '#F5F5F7';

function Pill({ label, icon, onPress, filled, disabled, style }: { label: string; icon?: IconName; onPress: () => void; filled?: boolean; disabled?: boolean; style?: object }) {
  return (
    <Pressable role="button" accessibilityLabel={t(label)} disabled={disabled} onPress={onPress}
      style={({ pressed }) => [{ minHeight: 46, borderRadius: 23, paddingHorizontal: 18, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7,
        // Matte gray with pearl-white words; the main action is a shade lighter. Blue is kept for links and AI's labels.
        backgroundColor: pressed ? '#48484A' : filled ? '#3A3A3C' : ui.raised, opacity: disabled ? 0.4 : 1 }, style]}>
      {!!icon && <Icon name={icon} size={16} color={pearl} />}
      <T bold size={15} tone={pearl}>{t(label)}</T>
    </Pressable>
  );
}

export function Reviews() {
  useApp();
  const insets = useSafeAreaInsets();
  const [category, setShown] = useState<ReviewCategory>(app.reviewCategory);
  const setCategory = (next: ReviewCategory) => { setShown(next); app.reviewCategory = next; app.reviewChip = undefined; void app.findMissingPictures(); };
  const item = app.reviews.items.find((entry) => entry.id === app.reviewItemID);
  const back = (label: string) => (
    <Pressable role="button" accessibilityLabel={t('Back')} hitSlop={10} onPress={() => app.closeReviews()} style={[styles.row, { gap: 2, alignSelf: 'flex-start', paddingVertical: 6 }]}>
      <Icon name="back" size={22} color={ui.blue} />
      <T size={17} tone={ui.blue}>{t(label)}</T>
    </Pressable>
  );
  const page = { paddingHorizontal: 16, paddingTop: 4, paddingBottom: insets.bottom + 28, gap: 16 };
  const [query, setQuery] = useState('');
  const open = (next: ReviewCategory, chip?: string) => { setQuery(''); app.setShowsForYou(false); setCategory(next); if (chip) app.showChip(chip); };
  // Pull down to search this category (or chip) again now, and look for missing pictures.
  const [isRefreshing, setRefreshing] = useState(false);
  const refresh = async () => {
    setRefreshing(true);
    try { await Promise.all([app.showsForYou ? app.loadForYou() : app.loadReviewItems(category, app.reviewChip, true), app.findMissingPictures()]); } finally { setRefreshing(false); }
  };
  return (
    <View style={{ flex: 1, backgroundColor: color.black }}>
      {/* The list stays underneath an open item, so going back lands on the same category, brand and spot. */}
      <ScrollView keyboardDismissMode={dismissMode} keyboardShouldPersistTaps="handled" style={{ flex: 1 }} contentContainerStyle={page}
        refreshControl={<RefreshControl refreshing={isRefreshing} onRefresh={() => void refresh()} tintColor={tintOf[category]} title={t('Finding the newest…')} titleColor={ui.second} />}
        contentOffset={{ x: 0, y: recall(`reviews:${category}`) }} scrollEventThrottle={64} onScroll={(event) => remember(`reviews:${category}`, event.nativeEvent.contentOffset.y)}
        importantForAccessibility={item ? 'no-hide-descendants' : 'auto'} accessibilityElementsHidden={!!item}>
        {back('Status')}
        <Text role="heading" style={{ fontSize: 34, lineHeight: 41, fontWeight: '700', color: ui.label, letterSpacing: 0.3 }}>{t('Reviews')}</Text>
        <SearchBox query={query} setQuery={setQuery} />
        {query.trim() ? <SearchResults query={query} open={open} category={category} />
          : app.showsForYou ? <ForYou category={category} open={open} />
          : <List key={category} category={category} setCategory={(next) => open(next)} />}
      </ScrollView>
      {!!item && (
        <ScrollView key={item.id} keyboardDismissMode={dismissMode} keyboardShouldPersistTaps="handled" style={[StyleSheet.absoluteFill, { backgroundColor: color.black }]} contentContainerStyle={page}>
          {back('Reviews')}
          <ItemView item={item} />
        </ScrollView>
      )}
    </View>
  );
}

/** For you first, then each category. The one on screen is filled with its colour. */
function CategoryTabs({ category, pick }: { category?: ReviewCategory; pick: (category: ReviewCategory) => void }) {
  const isForYou = app.showsForYou;
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0 }} contentContainerStyle={{ gap: 8 }}>
      <Pressable role="tab" aria-selected={isForYou} onPress={() => app.setShowsForYou(true)}
        style={{ flexDirection: 'row', alignItems: 'center', gap: 6, height: 36, paddingHorizontal: 14, borderRadius: 18, backgroundColor: isForYou ? '#FF375F' : ui.card }}>
        <Icon name="heart" size={15} color={isForYou ? ui.label : ui.second} />
        <T bold size={14} tone={ui.label}>{t('For you')}</T>
      </Pressable>
      {reviewCategories.map((name) => {
        const isOn = !isForYou && name === category;
        return (
          <Pressable key={name} role="tab" aria-selected={isOn} onPress={() => pick(name)}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 6, height: 36, paddingHorizontal: 14, borderRadius: 18, backgroundColor: isOn ? tintOf[name] : ui.card }}>
            <Icon name={categoryIcons[name]} size={15} color={isOn ? ui.label : ui.second} />
            <T bold size={14} tone={ui.label}>{t(name)}</T>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

/** Searches every category on the phone: names, brands, stars, directors, languages. No AI unless asked. */
function SearchBox({ query, setQuery }: { query: string; setQuery: (query: string) => void }) {
  return (
    <View style={[styles.row, { gap: 8, height: 40, paddingHorizontal: 12, borderRadius: 12, backgroundColor: ui.card }]}>
      <Icon name="search" size={16} color={ui.second} />
      <TextInput value={query} onChangeText={setQuery} placeholder={t('Search movies, brands, deals…')} placeholderTextColor={ui.second}
        accessibilityLabel={t('Search reviews')} returnKeyType="search" autoCorrect={false} keyboardAppearance="dark"
        style={{ flex: 1, fontSize: 16, color: ui.label, paddingVertical: 0 }} />
      {!!query && <Pressable role="button" accessibilityLabel={t('Clear search')} hitSlop={10} onPress={() => setQuery('')}><Icon name="close" size={15} color={ui.second} /></Pressable>}
    </View>
  );
}

function SearchResults({ query, open, category }: { query: string; open: (category: ReviewCategory, chip?: string) => void; category: ReviewCategory }) {
  const items = searchItems(app.reviews, query);
  const chips = chipsMatching(query);
  // Asking AI looks in the category the words point to, or else the one last open.
  const where = chips[0]?.category ?? category;
  const typed = query.trim().slice(0, 40);
  const isLoading = app.isLoadingReviews(where, typed);
  return (
    <View style={{ gap: 14 }}>
      {chips.length > 0 && (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
          {chips.map(({ category: name, chip }) => (
            <Pressable key={`${name}:${chip ?? ''}`} role="button" onPress={() => open(name, chip)}
              style={[styles.row, { gap: 6, height: 32, paddingHorizontal: 12, borderRadius: 16, backgroundColor: ui.raised }]}>
              <Icon name={categoryIcons[name]} size={13} color={tintOf[name]} />
              <T bold size={13}>{chip ? `${t(name)} · ${t(chip)}` : t(name)}</T>
            </Pressable>
          ))}
        </View>
      )}
      {items.length > 0 ? (
        <View style={{ borderRadius: 14, backgroundColor: ui.card, overflow: 'hidden' }}>
          {items.map((item, i) => <ItemRow key={item.id} item={item} isLast={i === items.length - 1} showsCategory />)}
        </View>
      ) : <T size={14} tone={ui.second}>{t('Nothing here matches “{query}” yet.', { query: typed })}</T>}
      {isLoading ? (
        <View style={[styles.row, { gap: 8 }]}><ActivityIndicator color={tintOf[where]} /><T size={13} tone={ui.second}>{t('Huddle is searching for the newest from {brand}…', { brand: typed })}</T></View>
      ) : typed.length > 1 && (
        <Pill label={t('Search Huddle for “{query}” in {category}', { query: typed, category: t(where) })} icon="sparkle" onPress={() => void app.loadReviewItems(where, typed, true)} />
      )}
    </View>
  );
}

/** Only what the person picked: their categories, and in them their languages, brands or genres. */
function ForYou({ category, open }: { category: ReviewCategory; open: (category: ReviewCategory, chip?: string) => void }) {
  const now = useNow(false);
  const [isPicking, setPicking] = useState(false);
  const likes = app.reviewLikes;
  const picked = forYou(app.reviews, likes, now);
  useEffect(() => { void app.loadForYou(); }, []);
  const summary = likes.categories.map((name) => { const chips = likedChipsIn(likes, name); return chips.length ? `${t(name)} · ${chips.map((chip) => t(chip)).join(', ')}` : t(name); }).join('  ·  ');
  return (
    <View style={{ gap: 16 }}>
      <CategoryTabs category={category} pick={(name) => open(name)} />
      {!likes.categories.length ? (
        <View style={{ padding: 16, borderRadius: 14, backgroundColor: ui.card, gap: 10 }}>
          <T bold size={17}>{t('See only what you like')}</T>
          <T size={14} tone={ui.second}>{t('Pick categories, and in them languages, brands or genres, such as Telugu movies, Toyota cars or Sephora deals.')}</T>
          <Pill label="Choose what you like" icon="heart" filled onPress={() => setPicking(true)} />
        </View>
      ) : (
        <>
          <View style={[styles.row, { gap: 10 }]}>
            <T size={13} tone={ui.second} style={{ flex: 1 }} numberOfLines={2}>{summary}</T>
            <Pressable role="button" hitSlop={8} onPress={() => setPicking(true)}><T bold size={14} tone={ui.blue}>{t('Edit')}</T></Pressable>
          </View>
          <Section title="New for you" />
          {picked.out.length > 0 ? (
            <View style={{ borderRadius: 14, backgroundColor: ui.card, overflow: 'hidden' }}>
              {picked.out.map((item, i) => <ItemRow key={item.id} item={item} isLast={i === picked.out.length - 1} showsCategory />)}
            </View>
          ) : <T size={14} tone={ui.second}>{t('Huddle is searching for the newest releases…')}</T>}
          {picked.upcoming.length > 0 && <Section title="Coming soon" />}
          {picked.upcoming.map((item) => <ComingSoon key={item.id} item={item} />)}
        </>
      )}
      {!!isPicking && <PickLikes close={() => setPicking(false)} />}
    </View>
  );
}

/** Choosing For you: tap a category to add it, then its chips to narrow it. No chips means all of that category. */
function PickLikes({ close }: { close: () => void }) {
  const [likes, setLikes] = useState(app.reviewLikes);
  const toggleCategory = (name: ReviewCategory) => setLikes(likes.categories.includes(name)
    ? { categories: likes.categories.filter((one) => one !== name), chips: likes.chips.filter((key) => !key.startsWith(`${name}:`)) }
    : { ...likes, categories: [...likes.categories, name] });
  const toggleChip = (name: ReviewCategory, chip: string) => {
    const key = `${name}:${chip}`;
    setLikes({ ...likes, chips: likes.chips.includes(key) ? likes.chips.filter((one) => one !== key) : [...likes.chips, key] });
  };
  return (
    <Sheet title={t('What you like')} close={close}>
      <T size={13} tone={ui.second}>{t('Leave a category’s choices empty to see all of it.')}</T>
      {reviewCategories.map((name) => {
        const isOn = likes.categories.includes(name);
        return (
          <View key={name} style={{ gap: 8 }}>
            <Pressable role="checkbox" aria-checked={isOn} onPress={() => toggleCategory(name)} style={[styles.row, { gap: 10, minHeight: 40 }]}>
              <View style={[styles.center, { width: 24, height: 24, borderRadius: 12, borderWidth: 1.5, borderColor: isOn ? tintOf[name] : ui.line, backgroundColor: isOn ? tintOf[name] : undefined }]}>
                {!!isOn && <Icon name="check" size={13} color={ui.label} />}
              </View>
              <Icon name={categoryIcons[name]} size={16} color={tintOf[name]} />
              <T bold size={16}>{t(name)}</T>
            </Pressable>
            {!!(isOn && brandsOf[name].length > 0) && (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, paddingLeft: 34 }}>
                {brandsOf[name].map((chip) => {
                  const isPicked = likes.chips.includes(`${name}:${chip}`);
                  return (
                    <Pressable key={chip} role="checkbox" aria-checked={isPicked} onPress={() => toggleChip(name, chip)}
                      style={{ height: 30, paddingHorizontal: 12, borderRadius: 15, justifyContent: 'center', borderWidth: 1, borderColor: isPicked ? tintOf[name] : ui.line, backgroundColor: isPicked ? `${tintOf[name]}33` : undefined }}>
                      <T bold size={13} tone={isPicked ? ui.label : ui.second}>{t(chip)}</T>
                    </Pressable>
                  );
                })}
              </View>
            )}
          </View>
        );
      })}
      <Pill label="Save" icon="check" filled onPress={() => { app.setReviewLikes(likes); close(); }} />
    </Sheet>
  );
}

/** Which movie languages show as chips, and are mixed into the Movies list. */
function PickLanguages({ close }: { close: () => void }) {
  const [picked, setPicked] = useState(app.tasteLanguages);
  return (
    <Sheet title={t('Your movie languages')} close={close}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {brandsOf.Movies.map((name) => {
          const isOn = picked.includes(name);
          return (
            <Pressable key={name} role="checkbox" aria-checked={isOn} onPress={() => setPicked(isOn ? picked.filter((one) => one !== name) : [...picked, name])}
              style={[styles.row, { gap: 6, height: 36, paddingHorizontal: 14, borderRadius: 18, borderWidth: 1, borderColor: isOn ? tintOf.Movies : ui.line, backgroundColor: isOn ? `${tintOf.Movies}33` : undefined }]}>
              {!!isOn && <Icon name="check" size={13} color={ui.label} />}
              <T bold size={14} tone={isOn ? ui.label : ui.second}>{t(name)}</T>
            </Pressable>
          );
        })}
      </View>
      <Pill label="Save" icon="check" filled disabled={!picked.length} onPress={() => { app.setMovieLanguages(picked); close(); }} />
    </Sheet>
  );
}

function List({ category, setCategory }: { category: ReviewCategory; setCategory: (category: ReviewCategory) => void }) {
  const now = useNow(false);
  // A chip opened from search or For you shows at once.
  const [brand, setShownBrand] = useState<string | undefined>(() => app.reviewChip);
  const setBrand = (next?: string) => { setShownBrand(next); app.showChip(next); };
  const found = itemsIn(app.reviews, category, now, brand);
  // With nothing brand new, the newest releases take the top spot rather than an empty one.
  // Not for movies: an older film is never shown as in theaters now.
  const isNewest = category !== 'Movies' && !found.trending.length && found.older.length > 0;
  const trending = isNewest ? [...found.older].sort((a, b) => b.releaseDate.localeCompare(a.releaseDate)).slice(0, 6) : found.trending;
  const older = isNewest ? found.older.filter((item) => !trending.includes(item)) : found.older;
  const { upcoming } = found;
  const hot = hotToday(app.reviews, now);
  const poll = brand && category !== 'Movies' ? undefined : pollIn(app.reviews, category, now, category === 'Movies' ? brand : undefined);
  const isSample = [...trending, ...older].every((item) => item.isSample);
  const isLoading = app.isLoadingReviews(category, brand);
  useEffect(() => { void (brand ? app.loadReviewItems(category, brand) : app.loadReviewItems(category)); }, [category, brand]);
  useEffect(() => { void app.loadAllReviewItems(category); }, []);
  // Movies show only the person's own languages, with More to change them.
  const brands = category === 'Movies' ? app.tasteLanguages.filter((name) => brandsOf.Movies.includes(name)) : brandsOf[category];
  const [isPickingLanguages, setPickingLanguages] = useState(false);
  // Swiping sideways goes to the next or previous category, as in other apps. Rows that scroll sideways keep their own swipes.
  const at = reviewCategories.indexOf(category);
  // The list is made fresh for each category, so `at` stays the same while it's on screen.
  const [swipe] = useState(() => PanResponder.create({
    onMoveShouldSetPanResponder: (_event, { dx, dy }) => Math.abs(dx) > 24 && Math.abs(dx) > Math.abs(dy) * 2,
    onPanResponderRelease: (_event, { dx }) => {
      const next = reviewCategories[at + (dx < 0 ? 1 : -1)];
      if (Math.abs(dx) > 60 && next) setCategory(next);
    },
  }));
  return (
    <View style={{ gap: 16 }} {...swipe.panHandlers}>
      <CategoryTabs category={category} pick={setCategory} />
      {brands.length > 0 && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0 }} contentContainerStyle={{ gap: 6 }}>
          {category === 'Movies' && (
            <Pressable role="button" accessibilityLabel={t('Choose your movie languages')} onPress={() => setPickingLanguages(true)}
              style={[styles.row, { gap: 4, height: 30, paddingHorizontal: 12, borderRadius: 15, borderWidth: 1, borderColor: ui.line }]}>
              <Icon name="plus" size={12} color={ui.second} /><T bold size={13} tone={ui.second}>{t('More')}</T>
            </Pressable>
          )}
          {[undefined, ...brands].map((name) => {
            const isOn = name === brand;
            return (
              <Pressable key={name ?? 'all'} role="radio" aria-checked={isOn} onPress={() => { setBrand(name); if (name && category === 'Movies') app.pickLanguage(name); }}
                style={{ height: 30, paddingHorizontal: 12, borderRadius: 15, justifyContent: 'center', borderWidth: 1, borderColor: isOn ? tintOf[category] : ui.line, backgroundColor: isOn ? `${tintOf[category]}33` : undefined }}>
                <T bold size={13} tone={isOn ? ui.label : ui.second}>{name ? t(name) : t(category === 'Movies' ? 'All languages' : category === 'Music' ? 'All genres' : category === 'Gifts' || category === 'Deals' ? 'All' : 'All brands')}</T>
              </Pressable>
            );
          })}
        </ScrollView>
      )}
      {!!isPickingLanguages && <PickLanguages close={() => setPickingLanguages(false)} />}
      {!!isLoading && (
        <View style={[styles.row, { gap: 8 }]}>
          <ActivityIndicator color={tintOf[category]} />
          <T size={13} tone={ui.second}>{brand ? t('Huddle is searching for the newest from {brand}…', { brand }) : t('Huddle is searching for the newest releases…')}</T>
        </View>
      )}
      {/* Movies: what's on near the person, with theaters and times, right in the list; a language chip narrows it. */}
      {category === 'Movies' && <Showtimes key={brand ?? 'all'} search={brand ? `${brand} movies` : ''} most={3} />}
      <Section title={category === 'Movies' ? 'Now in theaters' : isNewest ? 'Latest releases' : 'Trending now'} />
      {trending.length ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0, marginHorizontal: -16 }} contentContainerStyle={{ gap: 12, paddingHorizontal: 16 }}>
          {trending.map((item) => <BigCard key={item.id} item={item} isHot={hot.has(item.id)} />)}
        </ScrollView>
      ) : !isLoading && (app.reviewsArePaused ? (
        <View style={{ padding: 14, borderRadius: 14, backgroundColor: ui.card, gap: 4 }}>
          <T bold size={15}>{t('Huddle has reached today’s search limit')}</T>
          <T size={13} tone={ui.second}>{t('New {category} will load when it resets. Everything else still works.', { category: t(category).toLowerCase() })}</T>
          <Pressable role="button" hitSlop={6} onPress={() => void app.loadReviewItems(category, brand, true)}><T bold size={14} tone={ui.blue}>{t('Try again')}</T></Pressable>
        </View>
      ) : (
        <Pressable role="button" onPress={() => void app.loadReviewItems(category, brand, true)}><T size={15} tone={ui.blue}>{t('Search again')}</T></Pressable>
      ))}
      {category === 'Gifts' && <SuggestGift />}
      {!!poll && <PollBox poll={poll} />}
      {upcoming.length > 0 && <Section title={category === 'Movies' ? 'Coming soon · trailers and buzz' : 'Coming soon'} />}
      {[...upcoming].sort((a, b) => a.releaseDate.localeCompare(b.releaseDate)).map((item) => <ComingSoon key={item.id} item={item} />)}
      {older.length > 0 && <Section title="Older" />}
      {older.length > 0 && (
        <View style={{ borderRadius: 14, backgroundColor: ui.card, overflow: 'hidden' }}>
          {older.map((item, i) => <ItemRow key={item.id} item={item} isLast={i === older.length - 1} />)}
        </View>
      )}
      <T size={12} tone={ui.second}>{isSample ? t(app.aiServer ? 'Finding the newest real ones on the web…' : 'These are made-up samples. Connect Huddle’s server to see real ones with photos.') : t('Found on the web by Huddle, with photos from Wikipedia or the maker. Ratings and reviews are from people on Huddle.')}</T>
    </View>
  );
}

/** A small Buy button under a card: the store page, or a shopping search for it. */
/** Where a movie plays near the person, today or tomorrow: each theater with its times, which open the ticket page. */
function Showtimes({ title, search = title, heading = 'Showtimes near you', most }: {
  /** One movie's page: only its times. */ title?: string; /** What to look for, such as "Telugu movies"; everything playing if empty. */ search?: string;
  heading?: string; /** How many movies show before "Show all". */ most?: number }) {
  const [isTomorrow, setTomorrow] = useState(false);
  const [showsAll, setShowsAll] = useState(false);
  // The whole section folds away with a tap on its name.
  const [isShut, setShut] = useState(false);
  // An area or ZIP code the person typed, kept for next time; empty is near the phone.
  useApp();
  const area = app.movieArea;
  const [typing, setTyping] = useState<string>();
  const [found, setFound] = useState<{ day: string; area: string; movies?: LiveMovies; problem?: string }>();
  const day = localDay(isTomorrow ? 1 : 0);
  useEffect(() => {
    let isOpen = true;
    app.movieShowtimes(search ?? '', day, area)
      .then((movies) => { if (isOpen) setFound({ day, area, movies }); })
      .catch((error: unknown) => { if (isOpen) setFound({ day, area, problem: error instanceof Error ? error.message : 'Couldn’t find showtimes. Try again.' }); });
    return () => { isOpen = false; };
  }, [search, day, area]);
  const isLoading = found?.day !== day || found?.area !== area;
  // This movie's own times, not other films the search found playing too.
  const matching = found?.movies && (title ? found.movies.movies.filter((movie) => isSameTitle(movie.title, title)) : found.movies.movies);
  const mine = found?.movies && matching && { ...found.movies, movies: most && !showsAll ? matching.slice(0, most) : matching };
  const hidden = (matching?.length ?? 0) - (mine?.movies.length ?? 0);
  return (
    <View style={{ gap: 10 }}>
      <View style={[styles.row, { gap: 8 }]}>
        <Pressable role="button" aria-expanded={!isShut} onPress={() => setShut(!isShut)} style={[styles.row, { flex: 1, gap: 6 }]}>
          <T bold size={17}>{t(heading)}</T>
          <Icon name={isShut ? 'down' : 'up'} size={15} color={ui.second} />
        </Pressable>
        {([[false, 'Today'], [true, 'Tomorrow']] as const).map(([tomorrow, label]) => (
          <Pressable key={label} role="radio" aria-checked={isTomorrow === tomorrow} onPress={() => setTomorrow(tomorrow)}
            style={{ height: 30, paddingHorizontal: 12, borderRadius: 15, justifyContent: 'center', borderWidth: 1, borderColor: isTomorrow === tomorrow ? pearl : ui.line, backgroundColor: isTomorrow === tomorrow ? '#2C2C2E' : undefined }}>
            <T bold size={13} tone={isTomorrow === tomorrow ? pearl : ui.second}>{t(label)}</T>
          </Pressable>
        ))}
      </View>
      {!isShut && (typing === undefined ? (
        <Pressable role="button" accessibilityLabel={t('Change area or ZIP code')} onPress={() => setTyping(area)} style={[styles.row, { gap: 6, alignSelf: 'flex-start' }]}>
          <Icon name="pin" size={14} color={ui.second} />
          <T size={13} tone={ui.second}>{area || t('Near you')}</T>
          <T bold size={13} tone={pearl}>{t('Change')}</T>
        </Pressable>
      ) : (
        <View style={[styles.row, { gap: 8 }]}>
          <TextInput autoFocus value={typing} onChangeText={setTyping} placeholder={t('Area, city or ZIP code')} placeholderTextColor={ui.second}
            returnKeyType="search" maxLength={80} onSubmitEditing={() => { app.setMovieArea(typing); setTyping(undefined); }}
            style={{ flex: 1, height: 38, paddingHorizontal: 12, borderRadius: 19, borderWidth: 1, borderColor: ui.line, color: pearl, fontSize: 14 }} />
          <Pressable role="button" onPress={() => { app.setMovieArea(typing); setTyping(undefined); }} style={{ height: 38, paddingHorizontal: 14, borderRadius: 19, justifyContent: 'center', backgroundColor: '#2C2C2E' }}>
            <T bold size={13} tone={pearl}>{t('Search')}</T>
          </Pressable>
          {!!area && (
            <Pressable role="button" accessibilityLabel={t('Use my location')} onPress={() => { app.setMovieArea(''); setTyping(undefined); }} hitSlop={6}>
              <Icon name="pin" size={18} color={pearl} />
            </Pressable>
          )}
        </View>
      ))}
      {isShut ? null : isLoading ? (
        <View style={[styles.row, { gap: 8 }]}><ActivityIndicator color={pearl} /><T size={13} tone={ui.second}>{t('Finding theaters and times near you…')}</T></View>
      ) : found?.problem ? <T size={13} tone={ui.second}>{t(found.problem)}</T>
        : mine?.movies.length ? (
          <>
            {/* A list of movies drops each one down on a tap; one movie's own page shows its times at once. */}
            <LiveMoviesCard found={mine} folds={!title} />
            {hidden > 0 && <Pill label={t('Show all {count} movies', { count: matching!.length })} icon="film" onPress={() => setShowsAll(true)} />}
          </>
        )
          : <T size={13} tone={ui.second}>{t('No showtimes found within 20 miles of {where} for {day}.', { where: area || t('you'), day: t(isTomorrow ? 'tomorrow' : 'today') })}</T>}
    </View>
  );
}
/** Today or a day ahead, as YYYY-MM-DD where the person is. */
const localDay = (ahead: number) => { const date = new Date(Date.now() + ahead * 86_400_000); return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`; };
/** "Kalki 2898 AD" and "Kalki 2898 A.D. (Telugu)" are the same film. */
const isSameTitle = (a: string, b: string) => {
  const plain = (value: string) => value.toLowerCase().replace(/\(.*?\)/g, ' ').replace(/[^\p{L}\p{N}]+/gu, '');
  return plain(a).includes(plain(b)) || plain(b).includes(plain(a));
};

/** An item's name: hold it to copy it, so it can be searched for in a store. */
function ItemName({ item }: { item: ReviewItem }) {
  return <Text role="heading" selectable style={{ fontSize: 26, lineHeight: 31, fontWeight: '700', color: ui.label }}>{item.title}</Text>;
}

export function BuyChip({ item }: { item: ReviewItem }) {
  return (
    <Pressable role="link" accessibilityLabel={t('Buy {item}', { item: item.title })} hitSlop={6} onPress={() => void Linking.openURL(buyLinkOf(item))}
      style={({ pressed }) => [styles.row, { alignSelf: 'flex-start', gap: 5, height: 30, paddingHorizontal: 12, borderRadius: 15, backgroundColor: pressed ? '#48484A' : '#3A3A3C' }]}>
      <Icon name="tag" size={13} color={pearl} />
      <T bold size={13} tone={pearl}>{buyWhere(item) ? t('Buy at {store}', { store: buyWhere(item)! }) : t('Buy')}</T>
    </Pressable>
  );
}

/** Over a tile with no photo yet: a link to see what it looks like. */
/** Anyone can suggest a gift idea for everyone to rate. */
function SuggestGift() {
  const [isOpen, setOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [link, setLink] = useState('');
  const [about, setAbout] = useState('');
  const done = () => { setOpen(false); setTitle(''); setLink(''); setAbout(''); };
  return (
    <>
      <Pill label="Suggest a gift" icon="gift" filled onPress={() => setOpen(true)} />
      {!!isOpen && (
        <Sheet title={t('Suggest a gift')} close={done}>
          <Field label="The gift" placeholder={t('Such as a weighted blanket')} value={title} onChangeText={setTitle} maxLength={80} />
          <Field label="Who it's for, or why" value={about} onChangeText={setAbout} maxLength={200} />
          <Field label="A link to it (optional)" value={link} onChangeText={setLink} autoCapitalize="none" keyboardType="url" />
          <Pill label="Suggest it" filled disabled={!title.trim()} onPress={() => { void app.suggestGift(title, link.trim() || undefined, about.trim() || undefined); done(); }} />
        </Sheet>
      )}
    </>
  );
}

/** Something revealed but not out yet: its picture, when it's due, the latest news, and how people like the design. */
function ComingSoon({ item }: { item: ReviewItem }) {
  const poll = designPollOf(app.reviews, item.id);
  return (
    <View style={{ borderRadius: 18, backgroundColor: ui.card, overflow: 'hidden' }}>
      <Pressable role="button" onPress={() => openItem(item)} style={({ pressed }) => [styles.row, { gap: 12, padding: 12, opacity: pressed ? 0.75 : 1 }]}>
        <Picture item={item} width={84} height={84} radius={14} />
        <View style={{ flex: 1, gap: 3 }}>
          <View style={{ alignSelf: 'flex-start', paddingHorizontal: 8, paddingVertical: 2, borderRadius: 8, backgroundColor: `${tintOf[item.category]}40` }}>
            <T bold size={11} tone={ui.label}>{t('Due {date}', { date: monthText(item.releaseDate) })}</T>
          </View>
          <T bold size={16} numberOfLines={2}>{item.title}</T>
          {!!item.update && <T size={13} tone="#FF9F0A" numberOfLines={2}>🔥 {item.update}</T>}
          {!!(!item.update && !!item.about) && <T size={13} tone={ui.second} numberOfLines={2}>{item.about}</T>}
        </View>
      </Pressable>
      {!!(item.category === 'Movies' && !!videoLinkOf(item)) && (
        <View style={{ paddingHorizontal: 12, paddingBottom: poll ? 0 : 12 }}>
          <Pill label="Watch trailer" icon="play" filled onPress={() => void Linking.openURL(videoLinkOf(item)!)} />
        </View>
      )}
      {!!poll && <View style={{ paddingHorizontal: 12, paddingBottom: 12 }}><PollBox poll={poll} compact /></View>}
    </View>
  );
}
const monthText = (value: string) => new Date(`${value}T12:00:00`).toLocaleDateString(localeOf(app.language), { month: 'short', year: 'numeric' });

const Section = ({ title }: { title: string }) => <Text role="heading" style={{ fontSize: 22, lineHeight: 28, fontWeight: '700', color: ui.label, marginTop: 4 }}>{t(title)}</Text>;
const openItem = (item: ReviewItem) => { app.openReviews(item.id, item.category); void app.summarizeReviews(item.id); };

export function PollBox({ poll, compact }: { poll: ReviewPoll; /** Inside another card, with no box of its own. */ compact?: boolean }) {
  const mine = app.profile && poll.voters[app.profile.id];
  const percents = pollPercents(poll);
  const lead = Math.max(...percents) > 0 ? percents.indexOf(Math.max(...percents)) : -1;
  // A design poll picks from words; a category poll from items.
  const labels = poll.choices ?? poll.options.map((id) => app.reviews.items.find((entry) => entry.id === id)?.title ?? id);
  return (
    <View style={compact ? { gap: 8 } : { gap: 10, padding: 16, borderRadius: 18, backgroundColor: ui.card }}>
      {!compact && <View style={[styles.row, { gap: 6 }]}><Icon name="poll" size={14} color={ui.blue} /><T bold size={13} tone={ui.blue}>{t('Poll')}</T></View>}
      <T bold size={compact ? 15 : 17}>{poll.choices ? t('How’s the design?') : poll.question}</T>
      {labels.map((label, i) => {
        const isMine = mine === i;
        return (
          <Pressable key={label} role="radio" aria-checked={isMine} onPress={() => void app.voteReviewPoll(poll.id, i)}
            style={{ height: compact ? 40 : 46, borderRadius: 12, backgroundColor: ui.raised, overflow: 'hidden', justifyContent: 'center' }}>
            <View style={{ position: 'absolute', top: 0, bottom: 0, left: 0, width: `${percents[i]}%`, borderRadius: 12,
              backgroundColor: isMine ? color.pollMine : i === lead ? color.pollLead : '#48484A' }} />
            <View style={[styles.row, { paddingHorizontal: 14, gap: 8 }]}>
              {!!isMine && <Icon name="check" size={15} color={ui.label} />}
              <T bold={isMine || i === lead} size={15} style={{ flex: 1 }}>{poll.choices ? t(label) : label}</T>
              <T bold size={15}>{percents[i]}%</T>
            </View>
          </Pressable>
        );
      })}
      <T size={13} tone={ui.second}>{t('{count} votes · tap to vote', { count: poll.votes.reduce((sum, count) => sum + count, 0).toLocaleString(localeOf(app.language)) })}</T>
    </View>
  );
}

export function Picture({ item, width, height = width, radius = 12, whole, zoomable, onShape }: { item: ReviewItem; width: number; height?: number; radius?: number;
  /** Shows all of the picture, whatever its shape, over a soft blurred copy of it, instead of filling the tile and cutting the edges. */ whole?: boolean;
  /** Only on the item's own page: a tap opens the picture full screen. Elsewhere a tap opens the item's page. */ zoomable?: boolean;
  /** Told the picture's width over its height once it loads, so a card can take its shape. */ onShape?: (shape: number) => void }) {
  // A photo that won't load shows the item's name and kind, never an empty space.
  const [failed, setFailed] = useState<string>();
  const [isZoomed, setZoomed] = useState(false);
  if (item.image && failed !== item.image) {
    // expo-image shrinks each web photo to the size shown and keeps it cached, so big pictures don't stall scrolling.
    return (
      <>
        {/* On the item's page a tap opens the photo full screen, with Close or a swipe down to come back. */}
        <Pressable role={zoomable ? 'button' : undefined} accessibilityLabel={zoomable ? t('See {item} full screen', { item: item.title }) : undefined} disabled={!zoomable} onPress={() => setZoomed(true)}>
          {whole ? (
            <View style={{ width, height, borderRadius: radius, overflow: 'hidden', backgroundColor: '#2C2C2E' }}>
              <WebImage source={item.image} recyclingKey={`${item.id}-back`} cachePolicy="memory-disk" contentFit="cover" blurRadius={18} aria-hidden style={[StyleSheet.absoluteFill, { opacity: 0.55 }]} />
              <WebImage source={item.image} recyclingKey={item.id} cachePolicy="memory-disk" transition={120} contentFit="contain"
                onError={() => setFailed(item.image)} style={{ width, height }} accessibilityIgnoresInvertColors />
            </View>
          ) : (
            <WebImage source={item.image} recyclingKey={item.id} cachePolicy="memory-disk" transition={120} contentFit="cover"
              onLoad={onShape && (({ source }) => { if (source.width > 0 && source.height > 0) onShape(source.width / source.height); })}
              onError={() => setFailed(item.image)} style={{ width, height, borderRadius: radius, backgroundColor: '#2C2C2E' }} accessibilityIgnoresInvertColors />
          )}
        </Pressable>
        {!!isZoomed && <FullPicture item={item} close={() => setZoomed(false)} />}
      </>
    );
  }
  // No picture yet: the category's color, its icon, and on a big enough tile the item's name and kind.
  const showsName = width >= 80 && height >= 80;
  return (
    <View accessibilityLabel={`${item.title} · ${t(item.category)}`}
      style={{ width, height, borderRadius: radius, overflow: 'hidden', backgroundColor: '#1C1C1E', borderWidth: StyleSheet.hairlineWidth, borderColor: `${tintOf[item.category]}88`,
        alignItems: showsName ? 'flex-start' : 'center', justifyContent: showsName ? 'space-between' : 'center', padding: showsName ? Math.min(14, width * 0.08) : 0 }}>
      <View aria-hidden style={[StyleSheet.absoluteFill, { backgroundColor: tintOf[item.category], opacity: 0.22 }]} />
      <Icon name={categoryIcons[item.category]} size={showsName ? Math.min(28, width * 0.2) : Math.min(width, height) * 0.42} color={ui.label} />
      {!!showsName && (
        <View style={{ gap: 3, alignSelf: 'stretch' }}>
          <T bold size={Math.max(12, Math.min(18, width / 10))} numberOfLines={height > 150 ? 4 : 2}>{item.title}</T>
          <T size={11} tone={ui.second} numberOfLines={1}>{[t(item.category), item.brand || item.language].filter(Boolean).join(' · ')}</T>
        </View>
      )}
    </View>
  );
}

/** A Reviews photo across the whole screen, with its name, and Close to go back. Close sits below the status bar and notch. */
function FullPicture({ item, close }: { item: ReviewItem; close: () => void }) {
  // Swiping down pulls the picture with the finger and fades the screen; far or fast enough, it closes.
  const drop = useSharedValue(0);
  const { height } = useWindowDimensions();
  const swipe = usePanGesture({
    activeOffsetY: 10,
    failOffsetX: [-24, 24],
    onUpdate: (event) => { 'worklet'; drop.value = Math.max(0, event.translationY); },
    onDeactivate: (event) => {
      'worklet';
      if (!event.canceled && (event.translationY > 110 || event.velocityY > 700)) drop.value = withTiming(height, { duration: 170 }, (done) => { if (done) scheduleOnRN(close); });
      else drop.value = withTiming(0, { duration: 160 });
    },
  });
  const moved = useAnimatedStyle(() => ({ transform: [{ translateY: drop.value }] }));
  const shade = useAnimatedStyle(() => ({ opacity: 1 - Math.min(0.7, drop.value / 500) }));
  return (
    <Modal visible transparent animationType="fade" onRequestClose={close} statusBarTranslucent supportedOrientations={['portrait', 'landscape']}>
      {/* A modal is its own window: it needs its own gesture root for the swipe. */}
      <GestureHandlerRootView style={{ flex: 1 }}>
        <Reanimated.View aria-hidden style={[StyleSheet.absoluteFill, { backgroundColor: '#000' }, shade]} />
        {/* Measured inside the full-screen view itself, so the top bar always clears the notch. */}
        <SafeAreaView edges={['top', 'bottom', 'left', 'right']} style={{ flex: 1 }}>
          <View style={[styles.row, { gap: 12, paddingLeft: 16, paddingRight: 12, paddingVertical: 8, minHeight: 56 }]}>
            <T bold size={16} numberOfLines={1} style={{ flex: 1 }}>{item.title}</T>
            <Pressable role="button" accessibilityLabel={t('Close')} accessibilityHint={t('Or swipe down')} onPress={close} hitSlop={12}
              style={({ pressed }) => [styles.center, { width: 44, height: 44, borderRadius: 22, backgroundColor: pressed ? '#636366' : 'rgba(60,60,67,0.85)' }]}>
              <Icon name="close" size={20} color={ui.label} />
            </Pressable>
          </View>
          <GestureDetector gesture={swipe}>
            <Reanimated.View style={[{ flex: 1 }, moved]}>
              <WebImage source={item.image} cachePolicy="memory-disk" contentFit="contain" style={{ flex: 1 }} accessibilityLabel={item.title} accessibilityIgnoresInvertColors />
            </Reanimated.View>
          </GestureDetector>
        </SafeAreaView>
      </GestureHandlerRootView>
    </Modal>
  );
}

/** A tall card with the picture, for swiping through what's trending. */
// Rows and cards redraw only when their own item changes, not each time something loads in the background.
const BigCard = memo(function BigCard({ item, isHot }: { item: ReviewItem; isHot?: boolean }) {
  return (
    <Pressable role="button" accessibilityLabel={item.title} onPress={() => openItem(item)} style={({ pressed }) => ({ width: 168, gap: 8, opacity: pressed ? 0.75 : 1 })}>
      <View>
        <Picture item={item} width={168} height={210} radius={16} />
        {!!isHot && <View style={{ position: 'absolute', top: 10, left: 10, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 10, backgroundColor: ui.red }}><T bold size={11} tone={ui.label}>🔥 {t('Hot today')}</T></View>}
      </View>
      <T bold size={15} numberOfLines={2}>{item.title}</T>
      <DealPrice item={item} size={13} />
      {!!isBuyable(item) && <BuyChip item={item} />}
      {item.ratingCount ? (
        <>
          <View style={[styles.row, { gap: 5 }]}>
            <Stars value={item.avgRating} size={12} />
            <T bold size={13} tone={color.star}>{item.avgRating.toFixed(1)}</T>
          </View>
          <T size={12} tone={ui.second}>{t('{count} ratings', { count: item.ratingCount.toLocaleString(localeOf(app.language)) })}</T>
        </>
      ) : <T size={12} tone={ui.second}>{t('No ratings yet · be first')}</T>}
    </Pressable>
  );
});

const ItemRow = memo(function ItemRow({ item, isLast, showsCategory }: { item: ReviewItem; isLast?: boolean; /** In search and For you, where categories mix. */ showsCategory?: boolean }) {
  const now = useNow(false);
  return (
    <Pressable role="button" onPress={() => openItem(item)} style={({ pressed }) => [styles.row, { gap: 12, paddingLeft: 12, backgroundColor: pressed ? ui.raised : undefined }]}>
      <Picture item={item} width={46} radius={10} />
      <View style={[styles.row, { flex: 1, gap: 8, paddingVertical: 12, paddingRight: 12, borderBottomWidth: isLast ? 0 : StyleSheet.hairlineWidth, borderColor: ui.line }]}>
        <View style={{ flex: 1, gap: 3 }}>
          <T bold size={16}>{item.title}</T>
          <View style={[styles.row, { gap: 5 }]}>
            {item.ratingCount > 0 && <Stars value={item.avgRating} size={12} />}
            <T size={13} tone={ui.second} numberOfLines={1} style={{ flexShrink: 1 }}>{showsCategory ? `${t(item.category)}${item.language && item.category === 'Movies' ? ` · ${t(item.language)}` : item.brand ? ` · ${item.brand}` : ''} · ` : ''}{item.ratingCount ? `${item.avgRating.toFixed(1)} · ` : ''}{t(isUpcoming(item, now) ? 'Coming {date}' : 'Released {date}', { date: dateText(item.releaseDate) })}</T>
          </View>
        </View>
        <Icon name="next" size={15} color={ui.second} />
      </View>
    </Pressable>
  );
});

function ItemView({ item }: { item: ReviewItem }) {
  const [isWriting, setWriting] = useState(false);
  const [posted, setPosted] = useState(false);
  const [openReview, setOpenReview] = useState<string>();
  useEffect(() => { void app.summarizeReviews(item.id); }, [item.id, item.reviewCount]);
  const all = app.reviews.reviews.filter((review) => review.itemId === item.id);
  const flagged = looksFake(all);
  const sorted = sortReviews(all, app.reviewFriends, flagged);
  const most = Math.max(1, ...item.ratingBreakdown);
  const now = useNow(false);
  const design = designPollOf(app.reviews, item.id);
  const screenWidth = useWindowDimensions().width;
  // Not out yet: nobody can review it, but everyone can say how the design looks.
  if (isUpcoming(item, now)) {
    return (
      <>
        <Picture item={item} width={screenWidth - 32} height={220} radius={20} zoomable />
        <ItemName item={item} />
        <T bold size={14} tone={tintOf[item.category]}>{t('Coming {date}', { date: monthText(item.releaseDate) })}{item.brand ? ` · ${item.brand}` : ''}</T>
        {!!item.about && <T selectable size={15} style={{ lineHeight: 21 }}>{item.about}</T>}
        {!!item.update && <T size={14} tone={ui.second} style={{ lineHeight: 20 }}><Text style={{ fontWeight: '700', color: ui.label }}>{t('Latest')}: </Text>{item.update}</T>}
        {!!videoLinkOf(item) && <Pill label="Watch video" icon="play" filled onPress={() => void Linking.openURL(videoLinkOf(item)!)} />}
        {!!item.link && <Pill label="Official page" icon="globe" onPress={() => void Linking.openURL(item.link!)} />}
        {!!design && <PollBox poll={design} />}
        <T size={12} tone={ui.second}>{t('Reviews open once it’s out.')}</T>
      </>
    );
  }
  return (
    <>
      <View style={[styles.row, { gap: 16, alignItems: 'flex-start' }]}>
        <Picture item={item} width={110} height={140} radius={16} zoomable />
        <View style={{ flex: 1, gap: 4 }}>
          <ItemName item={item} />
          <T size={13} tone={ui.second}>{t(item.category)} · {t('Released {date}', { date: dateText(item.releaseDate) })}</T>
          {!!item.about && <T selectable size={14} tone={ui.label} style={{ lineHeight: 20 }}>{item.about}</T>}
          {!!item.update && (
            <View style={[styles.row, { gap: 6, alignItems: 'flex-start' }]}>
              <View style={{ width: 8, height: 8, borderRadius: 4, marginTop: 6, backgroundColor: tintOf[item.category] }} />
              <T size={13} tone={ui.second} style={{ flex: 1, lineHeight: 19 }}><Text style={{ fontWeight: '700', color: ui.label }}>{t('Latest')}: </Text>{item.update}</T>
            </View>
          )}
          <DealPrice item={item} size={16} />
          {!!(item.director || item.star || item.language) && <T size={13} tone={ui.second}>{[item.language, item.director && t('Directed by {name}', { name: item.director }), item.star && t('Starring {name}', { name: item.star })].filter(Boolean).join(' · ')}</T>}
          {!!item.suggestedBy && <T size={13} tone={ui.second}>{t('Suggested by {name}', { name: item.suggestedBy })}</T>}
          {!!(!!item.link && !item.price) && <Pressable role="link" hitSlop={6} onPress={() => void Linking.openURL(item.link!)}><T bold size={14} tone={ui.blue}>{t('Official page')}</T></Pressable>}
        </View>
      </View>
      <View style={[styles.row, { gap: 18, padding: 16, borderRadius: 18, backgroundColor: ui.card }]}>
        <View style={{ alignItems: 'center', gap: 2 }}>
          <Text style={{ fontSize: 52, lineHeight: 58, fontWeight: '800', color: ui.label }}>{item.ratingCount ? item.avgRating.toFixed(1) : '–'}</Text>
          <Stars value={item.avgRating} size={15} />
          <T size={12} tone={ui.second}>{t('{count} ratings', { count: item.ratingCount.toLocaleString(localeOf(app.language)) })}</T>
        </View>
        <View style={{ flex: 1, gap: 5 }}>
          {[5, 4, 3, 2, 1].map((star) => (
            <View key={star} style={[styles.row, { gap: 6 }]}>
              <T size={11} tone={ui.second} style={{ width: 10, textAlign: 'right' }}>{star}</T>
              <View style={{ flex: 1, height: 7, borderRadius: 4, backgroundColor: ui.raised, overflow: 'hidden' }}>
                <View style={{ width: `${Math.round((item.ratingBreakdown[star - 1]! / most) * 100)}%`, height: 7, borderRadius: 4, backgroundColor: color.star }} />
              </View>
            </View>
          ))}
        </View>
      </View>
      <View style={{ gap: 6, padding: 16, borderRadius: 18, backgroundColor: ui.card }}>
        <View style={[styles.row, { gap: 6 }]}><Icon name="sparkle" size={14} color={ui.blue} /><T bold size={13} tone={ui.blue}>{t('AI summary')}</T></View>
        {item.aiSummary ? item.aiSummary.split('\n').map((line) => {
          const [label, ...rest] = line.split(':');
          return rest.length ? <T key={line} size={15}><Text style={{ fontWeight: '700', color: ui.label }}>{label}:</Text>{rest.join(':')}</T> : <T key={line} size={15}>{line}</T>;
        }) : <T size={15} tone={ui.second}>{all.length ? t('Summing up the reviews…') : t('No reviews yet, so there’s nothing to sum up.')}</T>}
        {!!item.isArchived && <T size={12} tone={ui.second}>{t('Reviews for this were deleted after their keep time. The final rating and summary stay.')}</T>}
      </View>
      {!!(videoLinkOf(item) || isBuyable(item) || !item.image) && (
        <View style={[styles.row, { gap: 10, flexWrap: 'wrap' }]}>
          {!!isBuyable(item) && <Pill label={item.price ? 'Get this deal' : buyWhere(item) ? t('Buy at {store}', { store: buyWhere(item)! }) : 'Find where to buy'} icon="tag" filled onPress={() => void Linking.openURL(buyLinkOf(item))} style={{ flexGrow: 1 }} />}
          {!!videoLinkOf(item) && <Pill label="Watch video" icon="play" onPress={() => void Linking.openURL(videoLinkOf(item)!)} style={{ flexGrow: 1 }} />}
          {!item.image && <Pill label="See photos" icon="image" onPress={() => void Linking.openURL(photosLinkOf(item))} style={{ flexGrow: 1 }} />}
        </View>
      )}
      {item.category === 'Movies' && <Showtimes title={item.title} />}
      {!item.isArchived && (
        <View style={[styles.row, { gap: 10 }]}>
          <Pill label="Write a review" icon="compose" filled onPress={() => setWriting(true)} style={{ flex: 1 }} />
        </View>
      )}
      <Pill label={posted ? 'Posted to your Status ✓' : 'Post to Status'} icon="status" disabled={posted} onPress={() => { app.postReviewItem(item.id); setPosted(true); }} />
      {/* Sends it to a friend as a message; booking stays on each business's own page. */}
      <SendTo label="Send to a friend" icon="share" isQuiet message={() => shareText(item)}
        pick={(session) => { void session.perform({ type: 'message', text: shareText(item) }); app.leaveReviews(); app.openChat(session); }} />
      <Section title="Reviews" />
      {!sorted.length && <T size={15} tone={ui.second}>{item.isArchived ? t('Only the final rating is kept now.') : t('Be the first to review it.')}</T>}
      {sorted.map((review) => <ReviewCard key={review.id} review={review} isFriend={app.reviewFriends.has(review.userId)} isFlagged={flagged.has(review.id)} open={() => setOpenReview(review.id)} />)}
      {!!isWriting && <WriteReview item={item} close={() => setWriting(false)} />}
      {!!openReview && <RepliesSheet reviewId={openReview} close={() => setOpenReview(undefined)} />}
    </>
  );
}

/** "Kalki 2898 AD · 4.3★ on Huddle Reviews", with where to buy it when it's for sale. */
const shareText = (item: ReviewItem) =>
  [`${item.title}${item.ratingCount ? ` · ${item.avgRating.toFixed(1)}★` : ''}`, isBuyable(item) ? buyLinkOf(item) : ''].filter(Boolean).join('\n');

function ReviewCard({ review, isFriend, isFlagged, open }: { review: Review; isFriend: boolean; isFlagged: boolean; open: () => void }) {
  const { shown, more } = repliesOf(app.reviews, review.id);
  const isMine = review.userId === app.profile?.id;
  const marked = !!app.profile && !!review.helpfulBy?.includes(app.profile.id);
  const name = isMine ? t('You') : review.userName;
  return (
    <View style={{ gap: 10, padding: 16, borderRadius: 18, backgroundColor: ui.card, opacity: isFlagged ? 0.55 : 1 }}>
      <Pressable role="button" accessibilityHint={t('Opens its replies')} onPress={open} style={{ gap: 8 }}>
        <View style={[styles.row, { gap: 10 }]}>
          <View style={[styles.center, { width: 34, height: 34, borderRadius: 17, backgroundColor: isFriend ? ui.blue : ui.raised }]}><T bold size={14}>{name.slice(0, 1).toUpperCase()}</T></View>
          <View style={{ flex: 1 }}>
            <View style={[styles.row, { gap: 6 }]}>
              <T bold size={15}>{name}</T>
              {!!review.verified && <Badge text="Verified" tone="#32D74B" />}
              {!!isFriend && <Badge text="Friend" tone={ui.blue} />}
              {!!isFlagged && <Badge text="Looks copied" tone={ui.red} />}
            </View>
            <T size={12} tone={ui.second}>{dateText(review.createdAt)}</T>
          </View>
          <Stars value={review.stars} size={13} />
        </View>
        <T size={15} numberOfLines={3} style={{ lineHeight: 21 }}>{review.text}</T>
      </Pressable>
      <View style={[styles.row, { gap: 18 }]}>
        <Pressable role="button" aria-pressed={marked} disabled={isMine} hitSlop={8} onPress={() => void app.markHelpful(review.id)} style={[styles.row, { gap: 5, opacity: isMine ? 0.5 : 1 }]}>
          <Icon name="check" size={15} color={marked ? ui.blue : ui.second} />
          <T bold size={13} tone={marked ? ui.blue : ui.second}>{t('Helpful')} ({review.helpfulCount})</T>
        </Pressable>
        <Pressable role="button" hitSlop={8} onPress={open} style={[styles.row, { gap: 5 }]}>
          <Icon name="chats" size={15} color={ui.second} />
          <T bold size={13} tone={ui.second}>{t('Reply')}</T>
        </Pressable>
      </View>
      {shown.map((reply) => (
        <View key={reply.id} style={{ marginLeft: 4, padding: 10, borderRadius: 12, backgroundColor: ui.raised, gap: 2 }}>
          <T bold size={12} tone={ui.second}>{reply.userId === app.profile?.id ? t('You') : reply.userName} · {dateText(reply.createdAt)}</T>
          <T size={14}>{reply.text}</T>
        </View>
      ))}
      {more > 0 && <Pressable role="button" onPress={open}><T bold size={14} tone={ui.blue}>{more === 1 ? t('1 more reply') : t('{count} more replies', { count: more })}</T></Pressable>}
    </View>
  );
}

const Badge = ({ text, tone }: { text: string; tone: string }) => (
  <View style={{ paddingHorizontal: 6, paddingVertical: 1, borderRadius: 6, backgroundColor: `${tone}33` }}><T bold size={10} tone={tone}>{t(text)}</T></View>
);

/** A review and all its replies. Anyone can reply to the review; replies have no reply button. */
function RepliesSheet({ reviewId, close }: { reviewId: string; close: () => void }) {
  useApp();
  const review = app.reviews.reviews.find((entry) => entry.id === reviewId);
  const [text, setText] = useState('');
  if (!review) return null;
  const { all } = repliesOf(app.reviews, reviewId);
  const send = () => { if (text.trim()) { void app.replyToReview(reviewId, text); setText(''); } };
  return (
    <Sheet title={t('Replies')} close={close}>
      <Stars value={review.stars} size={15} />
      <T size={14}>{review.text}</T>
      <T size={12} tone={color.muted}>{review.userName}</T>
      <ScrollView style={{ maxHeight: 280 }} contentContainerStyle={{ gap: 10, paddingVertical: 6 }}>
        {!all.length && <T size={13} tone={color.muted}>{t('No replies yet.')}</T>}
        {all.map((reply) => (
          <View key={reply.id} style={{ paddingLeft: 10, borderLeftWidth: 2, borderColor: color.lineStrong, gap: 2 }}>
            <T size={14}>{reply.text}</T>
            <T size={11} tone={color.muted}>{reply.userId === app.profile?.id ? t('You') : reply.userName} · {dateText(reply.createdAt)}</T>
          </View>
        ))}
      </ScrollView>
      <View style={[styles.row, { gap: 8 }]}>
        <Field label="Reply to this review" value={text} onChangeText={setText} maxLength={reviewLimits.reply} onSubmitEditing={send} style={{ flex: 1, minWidth: 0, borderRadius: 22 }} />
        <Pressable role="button" accessibilityLabel={t('Send reply')} disabled={!text.trim()} onPress={send}
          style={[styles.center, { width: 44, height: 44, borderRadius: 22, backgroundColor: ui.blue, opacity: text.trim() ? 1 : 0.4 }]}><Icon name="send" size={18} color={ui.label} /></Pressable>
      </View>
    </Sheet>
  );
}

function WriteReview({ item, close }: { item: ReviewItem; close: () => void }) {
  const mine = app.reviews.reviews.find((review) => review.itemId === item.id && review.userId === app.profile?.id);
  const [count, setCount] = useState(mine?.stars ?? 0);
  const [text, setText] = useState(mine?.text ?? '');
  return (
    <Sheet title={mine ? t('Change your review') : t('Write a review')} close={close}>
      <T bold size={15}>{item.title}</T>
      <View role="radiogroup" style={[styles.row, { gap: 6 }]}>
        {[1, 2, 3, 4, 5].map((star) => (
          <Pressable key={star} role="radio" aria-checked={count === star} accessibilityLabel={t('{count} stars', { count: star })} hitSlop={6} onPress={() => setCount(star)}>
            <T size={38} tone={star <= count ? color.star : color.starEmpty}>★</T>
          </Pressable>
        ))}
      </View>
      <Field label="A few words" value={text} onChangeText={setText} maxLength={reviewLimits.text} multiline style={{ minHeight: 90, textAlignVertical: 'top' }} />
      <T size={12} tone={color.faint}>{t('{count} left', { count: reviewLimits.text - text.length })}{app.bookedThroughHuddle(item) ? ` · ${t('Verified: you booked it through Huddle')}` : ''}</T>
      <Pill label="Post review" filled disabled={!count || !text.trim()} onPress={() => { void app.writeReview(item, count, text); close(); }} />
    </Sheet>
  );
}
