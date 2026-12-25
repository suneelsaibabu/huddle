// Reviews: new movies, cars, phones, tech and products. A category's poll, what's trending and what's older; then an item's
// rating, AI summary, reviews as cards (friends first, then most Helpful), and replies one level deep.
import { useEffect, useState } from 'react';
import { Image, Linking, Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { app, useApp } from '../appModel.ts';
import { localeOf, t } from '../core/language.ts';
import { hotToday, itemsIn, looksFake, pollPercents, repliesOf, reviewCategories, reviewLimits, sortReviews, type Review, type ReviewCategory, type ReviewItem, type ReviewPoll } from '../core/reviews.ts';
import { makeID } from '../core/room.ts';
import type { ChatSession } from '../core/session.ts';
import { Icon, type IconName } from '../ui/icons.tsx';
import { Button, Field, Metal, PlainButton, PrivateBox, RoundButton, T, Title, styles, dismissMode } from '../ui/kit.tsx';
import { color } from '../ui/theme.ts';
import { SendTo } from './SendTo.tsx';
import { Sheet } from './Sheet.tsx';

const iconOf: Record<ReviewCategory, IconName> = { Movies: 'film', Cars: 'car', Phones: 'phone', Tech: 'globe', Products: 'store' };
const stars = (count: number) => '★'.repeat(Math.round(count)) + '☆'.repeat(5 - Math.round(count));
const dateText = (value: string | number) => new Date(typeof value === 'string' ? `${value}T12:00:00` : value).toLocaleDateString(localeOf(app.language), { month: 'short', day: 'numeric', year: 'numeric' });

export function Reviews() {
  useApp();
  const insets = useSafeAreaInsets();
  const [category, setCategory] = useState<ReviewCategory>('Movies');
  const item = app.reviews.items.find((entry) => entry.id === app.reviewItemID);
  return (
    <ScrollView keyboardDismissMode={dismissMode} keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 20, paddingTop: 8, paddingBottom: insets.bottom + 24, gap: 14 }}>
      <View style={[styles.row, { gap: 12 }]}>
        <RoundButton icon="back" label="Back" onPress={() => app.closeReviews()} />
        <Title size={22}>{item ? item.title : t('Reviews')}</Title>
      </View>
      {item ? <ItemView item={item} /> : <List category={category} setCategory={setCategory} />}
    </ScrollView>
  );
}

function List({ category, setCategory }: { category: ReviewCategory; setCategory: (category: ReviewCategory) => void }) {
  const now = Date.now();
  const { trending, older } = itemsIn(app.reviews, category, now);
  const hot = hotToday(app.reviews, now);
  const poll = app.reviews.polls.find((entry) => entry.category === category && entry.endsAt > now);
  return (
    <>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
        {reviewCategories.map((name) => (
          <Pressable key={name} role="tab" aria-selected={name === category} onPress={() => setCategory(name)} style={[styles.chip, styles.row, { gap: 6 }]}>
            {name === category && <Metal finish="silver" />}
            <Icon name={iconOf[name]} size={14} color={name === category ? color.ink : color.soft} />
            <T bold size={13} tone={name === category ? color.ink : color.soft}>{t(name)}</T>
          </Pressable>
        ))}
      </ScrollView>
      {poll && <PollBox poll={poll} />}
      <T bold size={16}>{t('Trending now')}</T>
      {trending.length ? trending.map((item) => <ItemRow key={item.id} item={item} isHot={hot.has(item.id)} />)
        : <T size={13} tone={color.muted}>{t('Nothing new right now.')}</T>}
      {older.length > 0 && <T bold size={16} style={{ marginTop: 6 }}>{t('Older')}</T>}
      {older.map((item) => <ItemRow key={item.id} item={item} />)}
      <T size={12} tone={color.faint}>{t('These reviews are samples kept on this phone for now.')}</T>
    </>
  );
}

function PollBox({ poll }: { poll: ReviewPoll }) {
  const mine = app.profile && poll.voters[app.profile.id];
  const percents = pollPercents(poll);
  return (
    <View style={[styles.box, { gap: 8, padding: 14 }]}>
      <View style={[styles.row, { gap: 6 }]}><Icon name="poll" size={14} color={color.soft} /><T bold size={12} tone={color.soft}>{t('Poll')}</T></View>
      <T bold size={16}>{poll.question}</T>
      {poll.options.map((id, i) => {
        const item = app.reviews.items.find((entry) => entry.id === id);
        return (
          <Pressable key={id} role="radio" aria-checked={mine === i} onPress={() => void app.voteReviewPoll(poll.id, i)}
            style={{ borderRadius: 12, borderWidth: 1, borderColor: mine === i ? color.bright : color.lineStrong, overflow: 'hidden' }}>
            <View style={{ position: 'absolute', top: 0, bottom: 0, left: 0, width: `${percents[i]}%`, backgroundColor: mine === i ? '#4A4D55' : '#2E3036' }} />
            <View style={[styles.row, { padding: 10, gap: 8 }]}>
              <T bold={mine === i} size={14} style={{ flex: 1 }}>{item?.title ?? id}</T>
              <T bold size={13} tone={color.soft}>{percents[i]}%</T>
            </View>
          </Pressable>
        );
      })}
      <T size={12} tone={color.muted}>{t('{count} votes · tap to vote', { count: poll.votes.reduce((sum, count) => sum + count, 0).toLocaleString(localeOf(app.language)) })}</T>
    </View>
  );
}

function Picture({ item, size }: { item: ReviewItem; size: number }) {
  return item.image ? <Image source={{ uri: item.image }} style={{ width: size, height: size, borderRadius: 12 }} accessibilityIgnoresInvertColors />
    : <View style={[styles.center, { width: size, height: size, borderRadius: 12, backgroundColor: '#2E3036', borderWidth: 1, borderColor: color.lineStrong }]}><Icon name={iconOf[item.category]} size={size * 0.42} /></View>;
}

function ItemRow({ item, isHot }: { item: ReviewItem; isHot?: boolean }) {
  return (
    <Pressable role="button" onPress={() => { app.openReviews(item.id); void app.summarizeReviews(item.id); }} style={({ pressed }) => [styles.box, styles.row, { gap: 12, opacity: pressed ? 0.75 : 1 }]}>
      <Picture item={item} size={52} />
      <View style={{ flex: 1, gap: 2 }}>
        <View style={[styles.row, { gap: 6 }]}>
          <T bold size={15} style={{ flexShrink: 1 }}>{item.title}</T>
          {isHot && <View style={{ paddingHorizontal: 7, paddingVertical: 2, borderRadius: 8, backgroundColor: '#E5484D' }}><T bold size={10} tone={color.white}>{t('Hot today')}</T></View>}
        </View>
        <T size={12} tone={color.muted}>{t('Released {date}', { date: dateText(item.releaseDate) })}</T>
        <T size={13} tone={color.soft}>{`${stars(item.avgRating)}  ${item.avgRating.toFixed(1)} · ${t('{count} ratings', { count: item.ratingCount.toLocaleString(localeOf(app.language)) })}`}</T>
      </View>
      <Icon name="next" size={16} color={color.faint} />
    </Pressable>
  );
}

function ItemView({ item }: { item: ReviewItem }) {
  const [isWriting, setWriting] = useState(false);
  const [goes, setGoes] = useState(false);
  const [openReview, setOpenReview] = useState<string>();
  useEffect(() => { void app.summarizeReviews(item.id); }, [item.id, item.reviewCount]);
  const all = app.reviews.reviews.filter((review) => review.itemId === item.id);
  const flagged = looksFake(all);
  const sorted = sortReviews(all, app.reviewFriends, flagged);
  const most = Math.max(1, ...item.ratingBreakdown);
  return (
    <>
      <View style={[styles.row, { gap: 14, alignItems: 'flex-start' }]}>
        <Picture item={item} size={96} />
        <View style={{ flex: 1, gap: 2 }}>
          <T size={12} tone={color.muted}>{t(item.category)} · {t('Released {date}', { date: dateText(item.releaseDate) })}</T>
          <Title size={40}>{item.avgRating.toFixed(1)}</Title>
          <T size={14} tone={color.soft}>{stars(item.avgRating)}</T>
          <T size={12} tone={color.muted}>{t('{count} ratings', { count: item.ratingCount.toLocaleString(localeOf(app.language)) })}</T>
        </View>
      </View>
      <View style={{ gap: 4 }}>
        {[5, 4, 3, 2, 1].map((star) => (
          <View key={star} style={[styles.row, { gap: 8 }]}>
            <T size={12} tone={color.muted} style={{ width: 22 }}>{star}★</T>
            <View style={{ flex: 1, height: 10, borderRadius: 5, backgroundColor: '#1C1D21', overflow: 'hidden' }}>
              <View style={{ width: `${Math.round((item.ratingBreakdown[star - 1]! / most) * 100)}%`, height: 10, borderRadius: 5, backgroundColor: color.soft }} />
            </View>
            <T size={12} tone={color.muted} style={{ width: 36, textAlign: 'right' }}>{item.ratingBreakdown[star - 1]}</T>
          </View>
        ))}
      </View>
      <PrivateBox>
        <View style={[styles.row, { gap: 6 }]}><Icon name="sparkle" size={14} color={color.soft} /><T bold size={12} tone={color.soft}>{t('AI summary')}</T></View>
        {item.aiSummary ? item.aiSummary.split('\n').map((line) => <T key={line} size={14}>{line}</T>)
          : <T size={14} tone={color.muted}>{all.length ? t('Summing up the reviews…') : t('No reviews yet, so there’s nothing to sum up.')}</T>}
        {item.isArchived && <T size={12} tone={color.faint}>{t('Reviews for this were deleted after their keep time. The final rating and summary stay.')}</T>}
      </PrivateBox>
      {!item.isArchived && (
        <View style={[styles.row, { gap: 8 }]}>
          <Button label="Go together?" icon="together" finish="graphite" onPress={() => setGoes(!goes)} style={{ flex: 1 }} />
          <Button label="Write a review" icon="compose" onPress={() => setWriting(true)} style={{ flex: 1 }} />
        </View>
      )}
      {goes && <GoTogether item={item} done={() => setGoes(false)} />}
      <T bold size={16}>{t('Reviews')}</T>
      {!sorted.length && <T size={13} tone={color.muted}>{item.isArchived ? t('Only the final rating is kept now.') : t('Be the first to review it.')}</T>}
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
    <View style={[styles.box, { gap: 8, padding: 14 }]}>
      <T size={13} tone={color.soft}>{isMovie ? t('Pick a friend. Huddle asks them in your chat, then AI finds showtimes to book seats together.') : t('Pick a friend to ask in your chat.')}</T>
      <SendTo label="Pick a friend" icon="together" pick={start} message={() => `${item.title} · ${item.avgRating.toFixed(1)}★`} />
      {!isMovie && item.buyLink && <Button small label="Where to buy" icon="globe" finish="graphite" onPress={() => void Linking.openURL(item.buyLink!)} />}
    </View>
  );
}

function ReviewCard({ review, isFriend, isFlagged, open }: { review: Review; isFriend: boolean; isFlagged: boolean; open: () => void }) {
  const { shown, more } = repliesOf(app.reviews, review.id);
  const isMine = review.userId === app.profile?.id;
  const marked = !!app.profile && !!review.helpfulBy?.includes(app.profile.id);
  return (
    <View style={[styles.box, { gap: 8, padding: 14, opacity: isFlagged ? 0.6 : 1 }]}>
      <Pressable role="button" accessibilityHint={t('Opens its replies')} onPress={open} style={{ gap: 6 }}>
        <View style={[styles.row, { gap: 8 }]}>
          <T size={14} tone={color.bright}>{stars(review.stars)}</T>
          {review.verified && <Badge text="Verified" />}
          {isFriend && <Badge text="Friend" />}
          {isFlagged && <Badge text="Looks copied" />}
        </View>
        <T size={14} numberOfLines={3}>{review.text}</T>
        <T size={12} tone={color.muted}>{isMine ? t('You') : review.userName} · {dateText(review.createdAt)}</T>
      </Pressable>
      <View style={[styles.row, { gap: 14 }]}>
        <Pressable role="button" aria-pressed={marked} disabled={isMine} onPress={() => void app.markHelpful(review.id)} style={[styles.chip, styles.row, { gap: 6, minHeight: 32, opacity: isMine ? 0.5 : 1 }]}>
          {marked && <Metal finish="silver" />}
          <Icon name="check" size={13} color={marked ? color.ink : color.soft} />
          <T bold size={12} tone={marked ? color.ink : color.soft}>{t('Helpful')} · {review.helpfulCount}</T>
        </Pressable>
        <PlainButton icon="chats" label="Reply" text="Reply" tone={color.soft} onPress={open} />
      </View>
      {shown.map((reply) => (
        <View key={reply.id} style={{ marginLeft: 12, paddingLeft: 10, borderLeftWidth: 2, borderColor: color.lineStrong, gap: 2 }}>
          <T size={13}>{reply.text}</T>
          <T size={11} tone={color.muted}>{reply.userId === app.profile?.id ? t('You') : reply.userName} · {dateText(reply.createdAt)}</T>
        </View>
      ))}
      {more > 0 && <Pressable role="button" onPress={open}><T bold size={13} tone={color.bright}>{more === 1 ? t('1 more reply') : t('{count} more replies', { count: more })}</T></Pressable>}
    </View>
  );
}

const Badge = ({ text }: { text: string }) => (
  <View style={{ paddingHorizontal: 7, paddingVertical: 2, borderRadius: 8, borderWidth: 1, borderColor: color.lineStrong }}><T bold size={10} tone={color.soft}>{t(text)}</T></View>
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
      <T size={14} tone={color.bright}>{stars(review.stars)}</T>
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
        <Field label="Reply to this review" value={text} onChangeText={setText} maxLength={reviewLimits.reply} onSubmitEditing={send} style={{ flex: 1, minWidth: 0 }} />
        <RoundButton icon="send" label="Send reply" finish="silver" disabled={!text.trim()} onPress={send} />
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
            <T size={34} tone={star <= count ? color.bright : color.faint}>{star <= count ? '★' : '☆'}</T>
          </Pressable>
        ))}
      </View>
      <Field label="A few words" value={text} onChangeText={setText} maxLength={reviewLimits.text} multiline style={{ minHeight: 90, textAlignVertical: 'top' }} />
      <T size={12} tone={color.faint}>{t('{count} left', { count: reviewLimits.text - text.length })}{app.bookedThroughHuddle(item) ? ` · ${t('Verified: you booked it through Huddle')}` : ''}</T>
      <Button label="Post review" disabled={!count || !text.trim()} onPress={() => { void app.writeReview(item, count, text); close(); }} />
    </Sheet>
  );
}
