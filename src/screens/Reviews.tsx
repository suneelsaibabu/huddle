// Reviews: new movies, cars, phones, tech and products. A category's poll, what's trending and what's older; then an item's
// rating, AI summary, reviews as cards (friends first, then most Helpful), and replies one level deep.
import { useEffect, useState } from 'react';
import { recall, remember } from '../ui/remember.ts';
import { ActivityIndicator, Image, RefreshControl, Linking, PanResponder, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { app, useApp } from '../appModel.ts';
import { localeOf, t } from '../core/language.ts';
import { brandsOf, buyLinkOf, videoLinkOf, buyWhere, isBuyable, photosLinkOf, designPollOf, hotToday, isUpcoming, itemsIn, pollIn, looksFake, pollPercents, repliesOf, reviewCategories, reviewLimits, sortReviews, type Review, type ReviewCategory, type ReviewItem, type ReviewPoll } from '../core/reviews.ts';
import { makeID } from '../core/room.ts';
import type { ChatSession } from '../core/session.ts';
import { Icon, type IconName } from '../ui/icons.tsx';
import { Field, T, styles, dismissMode } from '../ui/kit.tsx';
import { color } from '../ui/theme.ts';
import { useNow } from './useNow.ts';
import { SendTo } from './SendTo.tsx';
import { Sheet } from './Sheet.tsx';

export const categoryIcons: Record<ReviewCategory, IconName> = { Deals: 'tag', Movies: 'film', Music: 'music', Cars: 'car', Phones: 'phone', Tech: 'globe', Products: 'store', Gifts: 'gift' };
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
export const tintOf: Record<ReviewCategory, string> = { Deals: '#FF453A', Movies: '#5E5CE6', Music: '#BF5AF2', Cars: '#30B0C7', Phones: '#FF9F0A', Tech: '#32D74B', Products: '#FF375F', Gifts: '#FF6482' };

function Pill({ label, icon, onPress, filled, disabled, style }: { label: string; icon?: IconName; onPress: () => void; filled?: boolean; disabled?: boolean; style?: object }) {
  return (
    <Pressable role="button" accessibilityLabel={t(label)} disabled={disabled} onPress={onPress}
      style={({ pressed }) => [{ minHeight: 46, borderRadius: 23, paddingHorizontal: 18, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7,
        backgroundColor: filled ? ui.blue : ui.raised, opacity: disabled ? 0.4 : pressed ? 0.7 : 1 }, style]}>
      {icon && <Icon name={icon} size={16} color={filled ? ui.label : ui.blue} />}
      <T bold size={15} tone={filled ? ui.label : ui.blue}>{t(label)}</T>
    </Pressable>
  );
}

export function Reviews() {
  useApp();
  const insets = useSafeAreaInsets();
  const [category, setShown] = useState<ReviewCategory>(app.reviewCategory);
  const setCategory = (next: ReviewCategory) => { setShown(next); app.reviewCategory = next; app.reviewChip = undefined; };
  const item = app.reviews.items.find((entry) => entry.id === app.reviewItemID);
  const back = (label: string) => (
    <Pressable role="button" accessibilityLabel={t('Back')} hitSlop={10} onPress={() => app.closeReviews()} style={[styles.row, { gap: 2, alignSelf: 'flex-start', paddingVertical: 6 }]}>
      <Icon name="back" size={22} color={ui.blue} />
      <T size={17} tone={ui.blue}>{t(label)}</T>
    </Pressable>
  );
  const page = { paddingHorizontal: 16, paddingTop: 4, paddingBottom: insets.bottom + 28, gap: 16 };
  // Pull down to search this category (or chip) again now, and look for missing pictures.
  const [isRefreshing, setRefreshing] = useState(false);
  const refresh = async () => {
    setRefreshing(true);
    try { await Promise.all([app.loadReviewItems(category, app.reviewChip, true), app.findMissingPictures()]); } finally { setRefreshing(false); }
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
        <List key={category} category={category} setCategory={setCategory} />
      </ScrollView>
      {item && (
        <ScrollView key={item.id} keyboardDismissMode={dismissMode} keyboardShouldPersistTaps="handled" style={[StyleSheet.absoluteFill, { backgroundColor: color.black }]} contentContainerStyle={page}>
          {back('Reviews')}
          <ItemView item={item} />
        </ScrollView>
      )}
    </View>
  );
}

function List({ category, setCategory }: { category: ReviewCategory; setCategory: (category: ReviewCategory) => void }) {
  const now = useNow(false);
  const [brand, setShownBrand] = useState<string>();
  const setBrand = (next?: string) => { setShownBrand(next); app.showChip(next); };
  const found = itemsIn(app.reviews, category, now, brand);
  // With nothing brand new, the newest releases take the top spot rather than an empty one.
  const isNewest = !found.trending.length && found.older.length > 0;
  const trending = isNewest ? [...found.older].sort((a, b) => b.releaseDate.localeCompare(a.releaseDate)).slice(0, 6) : found.trending;
  const older = isNewest ? found.older.filter((item) => !trending.includes(item)) : found.older;
  const { upcoming } = found;
  const hot = hotToday(app.reviews, now);
  const poll = brand && category !== 'Movies' ? undefined : pollIn(app.reviews, category, now, category === 'Movies' ? brand : undefined);
  const isSample = [...trending, ...older].every((item) => item.isSample);
  const isLoading = app.isLoadingReviews(category, brand);
  useEffect(() => { void (brand ? app.loadReviewItems(category, brand) : app.loadReviewItems(category)); }, [category, brand]);
  useEffect(() => { void app.loadAllReviewItems(category); }, []);
  const brands = brandsOf[category];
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
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0 }} contentContainerStyle={{ gap: 8 }}>
        {reviewCategories.map((name) => {
          const isOn = name === category;
          return (
            <Pressable key={name} role="tab" aria-selected={isOn} onPress={() => setCategory(name)}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 6, height: 36, paddingHorizontal: 14, borderRadius: 18, backgroundColor: isOn ? tintOf[name] : ui.card }}>
              <Icon name={categoryIcons[name]} size={15} color={isOn ? ui.label : ui.second} />
              <T bold size={14} tone={ui.label}>{t(name)}</T>
            </Pressable>
          );
        })}
      </ScrollView>
      {brands.length > 0 && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0 }} contentContainerStyle={{ gap: 6 }}>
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
      {isLoading && (
        <View style={[styles.row, { gap: 8 }]}>
          <ActivityIndicator color={tintOf[category]} />
          <T size={13} tone={ui.second}>{brand ? t('AI is finding the newest from {brand}…', { brand }) : t('AI is finding the newest releases…')}</T>
        </View>
      )}
      <Section title={category === 'Movies' ? 'Now in theaters' : isNewest ? 'Latest releases' : 'Trending now'} />
      {trending.length ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0, marginHorizontal: -16 }} contentContainerStyle={{ gap: 12, paddingHorizontal: 16 }}>
          {trending.map((item) => <BigCard key={item.id} item={item} isHot={hot.has(item.id)} />)}
        </ScrollView>
      ) : !isLoading && (app.reviewsArePaused ? (
        <View style={{ padding: 14, borderRadius: 14, backgroundColor: ui.card, gap: 4 }}>
          <T bold size={15}>{t('AI has reached today’s limit')}</T>
          <T size={13} tone={ui.second}>{t('New {category} will load when it resets. Everything else still works.', { category: t(category).toLowerCase() })}</T>
          <Pressable role="button" hitSlop={6} onPress={() => void app.loadReviewItems(category, brand, true)}><T bold size={14} tone={ui.blue}>{t('Try again')}</T></Pressable>
        </View>
      ) : (
        <Pressable role="button" onPress={() => void app.loadReviewItems(category, brand, true)}><T size={15} tone={ui.blue}>{t('Search again')}</T></Pressable>
      ))}
      {category === 'Gifts' && <SuggestGift />}
      {poll && <PollBox poll={poll} />}
      {upcoming.length > 0 && <Section title={category === 'Movies' ? 'Coming soon · trailers and buzz' : 'Coming soon'} />}
      {[...upcoming].sort((a, b) => a.releaseDate.localeCompare(b.releaseDate)).map((item) => <ComingSoon key={item.id} item={item} />)}
      {older.length > 0 && <Section title="Older" />}
      {older.length > 0 && (
        <View style={{ borderRadius: 14, backgroundColor: ui.card, overflow: 'hidden' }}>
          {older.map((item, i) => <ItemRow key={item.id} item={item} isLast={i === older.length - 1} />)}
        </View>
      )}
      <T size={12} tone={ui.second}>{isSample ? t(app.aiServer ? 'Finding the newest real ones on the web…' : 'These are made-up samples. Connect Huddle’s server to see real ones with photos.') : t('Found on the web by AI, with photos from Wikipedia or the maker. Ratings and reviews are from people on Huddle.')}</T>
    </View>
  );
}

/** A small Buy button under a card: the store page, or a shopping search for it. */
export function BuyChip({ item }: { item: ReviewItem }) {
  return (
    <Pressable role="link" accessibilityLabel={t('Buy {item}', { item: item.title })} hitSlop={6} onPress={() => void Linking.openURL(buyLinkOf(item))}
      style={({ pressed }) => [styles.row, { alignSelf: 'flex-start', gap: 5, height: 30, paddingHorizontal: 12, borderRadius: 15, backgroundColor: pressed ? '#0060DF' : ui.blue }]}>
      <Icon name="tag" size={13} color={ui.label} />
      <T bold size={13}>{buyWhere(item) ? t('Buy at {store}', { store: buyWhere(item)! }) : t('Buy')}</T>
    </Pressable>
  );
}

/** Over a tile with no photo yet: a link to see what it looks like. */
function SeePhotos({ item }: { item: ReviewItem }) {
  return (
    <Pressable role="link" accessibilityLabel={t('See photos of {item}', { item: item.title })} onPress={() => void Linking.openURL(photosLinkOf(item))}
      style={{ position: 'absolute', bottom: 10, left: 10, right: 10, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.45)' }}>
      <T bold size={12}>{t('See photos')}</T>
    </Pressable>
  );
}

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
      {isOpen && (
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
          {!item.update && !!item.about && <T size={13} tone={ui.second} numberOfLines={2}>{item.about}</T>}
        </View>
      </Pressable>
      {item.category === 'Movies' && !!videoLinkOf(item) && (
        <View style={{ paddingHorizontal: 12, paddingBottom: poll ? 0 : 12 }}>
          <Pill label="Watch trailer" icon="play" filled onPress={() => void Linking.openURL(videoLinkOf(item)!)} />
        </View>
      )}
      {poll && <View style={{ paddingHorizontal: 12, paddingBottom: 12 }}><PollBox poll={poll} compact /></View>}
    </View>
  );
}
const monthText = (value: string) => new Date(`${value}T12:00:00`).toLocaleDateString(localeOf(app.language), { month: 'short', year: 'numeric' });

const Section = ({ title }: { title: string }) => <Text role="heading" style={{ fontSize: 22, lineHeight: 28, fontWeight: '700', color: ui.label, marginTop: 4 }}>{t(title)}</Text>;
const openItem = (item: ReviewItem) => { app.openReviews(item.id); void app.summarizeReviews(item.id); };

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
              {isMine && <Icon name="check" size={15} color={ui.label} />}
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

export function Picture({ item, width, height = width, radius = 12 }: { item: ReviewItem; width: number; height?: number; radius?: number }) {
  // A photo that won't load shows the category's colored tile, never an empty space.
  const [failed, setFailed] = useState<string>();
  return item.image && failed !== item.image ? <Image source={{ uri: item.image }} onError={() => setFailed(item.image)} style={{ width, height, borderRadius: radius, backgroundColor: '#2C2C2E' }} resizeMode="cover" accessibilityIgnoresInvertColors />
    : <View style={[styles.center, { width, height, borderRadius: radius, backgroundColor: tintOf[item.category] }]}><Icon name={categoryIcons[item.category]} size={Math.min(width, height) * 0.4} color={ui.label} /></View>;
}

/** A tall card with the picture, for swiping through what's trending. */
function BigCard({ item, isHot }: { item: ReviewItem; isHot?: boolean }) {
  return (
    <Pressable role="button" accessibilityLabel={item.title} onPress={() => openItem(item)} style={({ pressed }) => ({ width: 168, gap: 8, opacity: pressed ? 0.75 : 1 })}>
      <View>
        <Picture item={item} width={168} height={210} radius={16} />
        {isHot && <View style={{ position: 'absolute', top: 10, left: 10, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 10, backgroundColor: ui.red }}><T bold size={11} tone={ui.label}>🔥 {t('Hot today')}</T></View>}
        {!item.image && <SeePhotos item={item} />}
      </View>
      <T bold size={15} numberOfLines={2}>{item.title}</T>
      <DealPrice item={item} size={13} />
      {isBuyable(item) && <BuyChip item={item} />}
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
}

function ItemRow({ item, isLast }: { item: ReviewItem; isLast?: boolean }) {
  return (
    <Pressable role="button" onPress={() => openItem(item)} style={({ pressed }) => [styles.row, { gap: 12, paddingLeft: 12, backgroundColor: pressed ? ui.raised : undefined }]}>
      <Picture item={item} width={46} radius={10} />
      <View style={[styles.row, { flex: 1, gap: 8, paddingVertical: 12, paddingRight: 12, borderBottomWidth: isLast ? 0 : StyleSheet.hairlineWidth, borderColor: ui.line }]}>
        <View style={{ flex: 1, gap: 3 }}>
          <T bold size={16}>{item.title}</T>
          <View style={[styles.row, { gap: 5 }]}>
            {item.ratingCount > 0 && <Stars value={item.avgRating} size={12} />}
            <T size={13} tone={ui.second}>{item.ratingCount ? `${item.avgRating.toFixed(1)} · ` : ''}{t('Released {date}', { date: dateText(item.releaseDate) })}</T>
          </View>
        </View>
        <Icon name="next" size={15} color={ui.second} />
      </View>
    </Pressable>
  );
}

function ItemView({ item }: { item: ReviewItem }) {
  const [isWriting, setWriting] = useState(false);
  const [goes, setGoes] = useState(false);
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
        <Picture item={item} width={screenWidth - 32} height={220} radius={20} />
        <Text role="heading" style={{ fontSize: 26, lineHeight: 31, fontWeight: '700', color: ui.label }}>{item.title}</Text>
        <T bold size={14} tone={tintOf[item.category]}>{t('Coming {date}', { date: monthText(item.releaseDate) })}{item.brand ? ` · ${item.brand}` : ''}</T>
        {!!item.about && <T size={15} style={{ lineHeight: 21 }}>{item.about}</T>}
        {!!item.update && <T size={14} tone={ui.second} style={{ lineHeight: 20 }}><Text style={{ fontWeight: '700', color: ui.label }}>{t('Latest')}: </Text>{item.update}</T>}
        {!!videoLinkOf(item) && <Pill label="Watch video" icon="play" filled onPress={() => void Linking.openURL(videoLinkOf(item)!)} />}
        {!!item.link && <Pill label="Official page" icon="globe" onPress={() => void Linking.openURL(item.link!)} />}
        {design && <PollBox poll={design} />}
        <T size={12} tone={ui.second}>{t('Reviews open once it’s out.')}</T>
      </>
    );
  }
  return (
    <>
      <View style={[styles.row, { gap: 16, alignItems: 'flex-start' }]}>
        <Picture item={item} width={110} height={140} radius={16} />
        <View style={{ flex: 1, gap: 4 }}>
          <Text role="heading" style={{ fontSize: 26, lineHeight: 31, fontWeight: '700', color: ui.label }}>{item.title}</Text>
          <T size={13} tone={ui.second}>{t(item.category)} · {t('Released {date}', { date: dateText(item.releaseDate) })}</T>
          {!!item.about && <T size={14} tone={ui.label} style={{ lineHeight: 20 }}>{item.about}</T>}
          {!!item.update && (
            <View style={[styles.row, { gap: 6, alignItems: 'flex-start' }]}>
              <View style={{ width: 8, height: 8, borderRadius: 4, marginTop: 6, backgroundColor: tintOf[item.category] }} />
              <T size={13} tone={ui.second} style={{ flex: 1, lineHeight: 19 }}><Text style={{ fontWeight: '700', color: ui.label }}>{t('Latest')}: </Text>{item.update}</T>
            </View>
          )}
          <DealPrice item={item} size={16} />
          {!!(item.director || item.star || item.language) && <T size={13} tone={ui.second}>{[item.language, item.director && t('Directed by {name}', { name: item.director }), item.star && t('Starring {name}', { name: item.star })].filter(Boolean).join(' · ')}</T>}
          {!!item.suggestedBy && <T size={13} tone={ui.second}>{t('Suggested by {name}', { name: item.suggestedBy })}</T>}
          {!!item.link && !item.price && <Pressable role="link" hitSlop={6} onPress={() => void Linking.openURL(item.link!)}><T bold size={14} tone={ui.blue}>{t('Official page')}</T></Pressable>}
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
        {item.isArchived && <T size={12} tone={ui.second}>{t('Reviews for this were deleted after their keep time. The final rating and summary stay.')}</T>}
      </View>
      {(videoLinkOf(item) || isBuyable(item) || !item.image) && (
        <View style={[styles.row, { gap: 10, flexWrap: 'wrap' }]}>
          {isBuyable(item) && <Pill label={item.price ? 'Get this deal' : buyWhere(item) ? t('Buy at {store}', { store: buyWhere(item)! }) : 'Find where to buy'} icon="tag" filled onPress={() => void Linking.openURL(buyLinkOf(item))} style={{ flexGrow: 1 }} />}
          {!!videoLinkOf(item) && <Pill label="Watch video" icon="play" onPress={() => void Linking.openURL(videoLinkOf(item)!)} style={{ flexGrow: 1 }} />}
          {!item.image && <Pill label="See photos" icon="image" onPress={() => void Linking.openURL(photosLinkOf(item))} style={{ flexGrow: 1 }} />}
        </View>
      )}
      {!item.isArchived && (
        <View style={[styles.row, { gap: 10 }]}>
          <Pill label="Go together?" icon="together" onPress={() => setGoes(!goes)} style={{ flex: 1 }} />
          <Pill label="Write a review" icon="compose" filled onPress={() => setWriting(true)} style={{ flex: 1 }} />
        </View>
      )}
      <Pill label={posted ? 'Posted to your Status ✓' : 'Post to Status'} icon="status" disabled={posted} onPress={() => { app.postReviewItem(item.id); setPosted(true); }} />
      {goes && <GoTogether item={item} done={() => setGoes(false)} />}
      <Section title="Reviews" />
      {!sorted.length && <T size={15} tone={ui.second}>{item.isArchived ? t('Only the final rating is kept now.') : t('Be the first to review it.')}</T>}
      {sorted.map((review) => <ReviewCard key={review.id} review={review} isFriend={app.reviewFriends.has(review.userId)} isFlagged={flagged.has(review.id)} open={() => setOpenReview(review.id)} />)}
      {isWriting && <WriteReview item={item} close={() => setWriting(false)} />}
      {openReview && <RepliesSheet reviewId={openReview} close={() => setOpenReview(undefined)} />}
    </>
  );
}

/** Starts a poll with a friend, then booking seats for a movie or the buy link for anything else. */
function GoTogether({ item, done }: { item: ReviewItem; done: () => void }) {
  const isMovie = item.category === 'Movies';
  const start = (session: ChatSession) => {
    const question = isMovie ? t('Friday: {title}?', { title: item.title }) : t('Get {title} together?', { title: item.title });
    const options = isMovie ? [t('Yes, Friday'), t('Another day'), t('Not for me')] : [t('Yes'), t('Maybe later'), t('Not for me')];
    void session.perform({ type: 'openPoll', poll: { id: makeID(), question, options, closesAt: Date.now() + 2 * 86_400_000 } });
    app.leaveReviews();
    app.openChat(session, true);
    done();
    // For a movie, AI then finds real showtimes privately in that chat, each with Book together.
    if (isMovie) { session.setAsking(true); session.setDraft(t('{title} showtimes near me this Friday', { title: item.title })); void session.submitDraft(); }
  };
  return (
    <View style={{ gap: 10, padding: 16, borderRadius: 18, backgroundColor: ui.card }}>
      <T size={14} tone={ui.second}>{isMovie ? t('Pick a friend. Huddle asks them in your chat, then AI finds showtimes to book seats together.') : t('Pick a friend to ask in your chat.')}</T>
      <SendTo label="Pick a friend" icon="together" pick={start} message={() => `${item.title} · ${item.avgRating.toFixed(1)}★`} />
      {isBuyable(item) && <Pill label="Where to buy" icon="globe" onPress={() => void Linking.openURL(buyLinkOf(item))} />}
    </View>
  );
}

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
              {review.verified && <Badge text="Verified" tone="#32D74B" />}
              {isFriend && <Badge text="Friend" tone={ui.blue} />}
              {isFlagged && <Badge text="Looks copied" tone={ui.red} />}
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
