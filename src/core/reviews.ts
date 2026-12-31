// Reviews of new movies, cars, phones, tech and products. People rate with stars and a few words, mark reviews Helpful,
// reply to a review (one level only), and vote in each category's poll. New items trend for a while, then move to Older.
// After their keep time, an item's reviews and replies are deleted and only its final rating, count and AI summary stay.
// Everything here is plain data and rules, so a real backend can hold the same data behind ReviewSource.

export const reviewCategories = ['Deals', 'Beauty', 'Footwear', 'Movies', 'Music', 'Cars', 'Phones', 'Tech', 'Products', 'Gifts'] as const;
export type ReviewCategory = (typeof reviewCategories)[number];

const day = 86_400_000;
/** How long after release an item trends: movies for two weeks, everything else about a month. */
export const trendingDays: Record<ReviewCategory, number> = { Deals: 7, Beauty: 45, Footwear: 45, Movies: 30, Music: 21, Cars: 30, Phones: 30, Tech: 30, Products: 30, Gifts: 60 };
/** How long reviews and replies are kept: a year for movies, two for cars, phones and other products. */
export const keepDays: Record<ReviewCategory, number> = { Deals: 365, Beauty: 730, Footwear: 730, Movies: 365, Music: 365, Cars: 730, Phones: 730, Tech: 730, Products: 730, Gifts: 730 };
export const reviewLimits = { text: 280, reply: 200, shownReplies: 2, title: 80, summaryLines: 3 };

export type ReviewItem = {
  id: string; category: ReviewCategory; title: string; /** A picture's address. Without one, the category's icon shows. */ image?: string;
  /** YYYY-MM-DD */ releaseDate: string; avgRating: number; ratingCount: number;
  /** How many gave 1, 2, 3, 4 and 5 stars. */ ratingBreakdown: [number, number, number, number, number];
  reviewCount: number; trendingUntil: number; expiresAt: number;
  /** Up to three lines on what people liked and disliked. */ aiSummary?: string;
  /** How many reviews the summary was made from, so a new review makes it stale. */ summaryOf?: number;
  /** Where to buy it, for products. */ buyLink?: string;
  /** Its reviews were deleted after its keep time. Only the final rating, count and summary stay. */ isArchived?: boolean;
  /** One sentence about it, and its official page, from the web. */ about?: string; link?: string;
  /** A made-up sample, shown only until real items load. */ isSample?: boolean;
  /** Who makes it, such as Honda or Samsung. */ brand?: string;
  /** The latest news about it, such as a price, a recall or the date it goes on sale. */ update?: string;
  /** For a deal: the price now, the usual price, and the store. */ price?: string; wasPrice?: string; store?: string;
  /** Its official video, such as a trailer, on YouTube. */ video?: string;
  /** A movie's language, such as Telugu. */ language?: string;
  /** A movie's director and lead actor. */ director?: string; star?: string;
  /** Its Wikipedia page, for looking up its picture again. */ wikipediaTitle?: string;
  /** The chips it was found under, such as Beauty & makeup or Sephora. */ chips?: string[];
  /** Suggested by someone on Huddle, such as a gift idea. */ suggestedBy?: string;
};
export type Review = {
  id: string; itemId: string; userId: string; userName: string; stars: number; text: string;
  helpfulCount: number; /** Who marked it Helpful, so each person counts once. */ helpfulBy?: string[];
  /** The reviewer booked or bought the item through Huddle. */ verified: boolean; createdAt: number;
};
/** Replies belong to a review, never to another reply. */
export type Reply = { id: string; reviewId: string; userId: string; userName: string; text: string; createdAt: number };
export type ReviewPoll = {
  id: string; category: ReviewCategory; question: string; /** Item ids. */ options: string[];
  votes: number[]; /** Each person's choice, so a vote never counts twice. */ voters: Record<string, number>; endsAt: number; isSample?: boolean;
  /** Everyone's votes from Huddle's server, by option, when it has answered: these are the totals shown. */ everyone?: number[];
  /** For a movie language, such as Telugu. */ language?: string;
  /** Words to pick from, such as how a design looks, in place of items. */ choices?: string[];
  /** The item a design poll is about. */ aboutItem?: string;
};
export type ReviewData = { items: ReviewItem[]; reviews: Review[]; replies: Reply[]; polls: ReviewPoll[] };

const tidy = (value: unknown, length: number) => (typeof value === 'string' ? value.trim().replace(/\s+/g, ' ').slice(0, length) : '');
export const releaseTime = (releaseDate: string) => { const [year, month, date] = releaseDate.split('-').map(Number); return new Date(year!, month! - 1, date!).getTime(); };
export const windowsFor = (category: ReviewCategory, releaseDate: string) => {
  const released = releaseTime(releaseDate);
  return { trendingUntil: released + trendingDays[category] * day, expiresAt: released + keepDays[category] * day };
};

// Trending and Older

export const isTrending = (item: ReviewItem, now: number) => !item.isArchived && now < item.trendingUntil && releaseTime(item.releaseDate) <= now + day;

/** A category's items: trending ones newest first, then by most reviews; and older ones by rating. */
/** Revealed or announced, but not out yet. */
export const isUpcoming = (item: ReviewItem, now: number) => !item.isArchived && releaseTime(item.releaseDate) > now + day;

/** Whether an item belongs under a chip: a movie by its language, anything else by its brand, store or the chip it was found under. */
export const isUnder = (item: ReviewItem, chip: string) => {
  const name = chip.toLowerCase();
  // A film's language may come as "Telugu", "Telugu, Hindi" or "Telugu (dubbed)": any of its languages counts.
  if (item.category === 'Movies') return (item.language ?? '').toLowerCase().split(/[^\p{L}]+/u).includes(name);
  return [item.brand, item.store, ...(item.chips ?? [])].some((value) => value?.toLowerCase() === name);
};
// Search and the person's own picks

/** Every word typed must be found in the item: its name, brand, store, people, language, what it is or a chip it's under. */
export function searchItems(data: ReviewData, query: string, most = 40): ReviewItem[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const real = data.items.some((item) => !item.isSample) ? data.items.filter((item) => !item.isSample) : data.items;
  const found = real.filter((item) => {
    const text = [item.title, item.brand, item.store, item.director, item.star, item.language, item.about, item.category, ...(item.chips ?? [])].filter(Boolean).join(' ').toLowerCase();
    return words.every((word) => text.includes(word));
  });
  // Names that start with what was typed come first, then the newest.
  const first = query.trim().toLowerCase();
  return found.sort((a, b) => Number(b.title.toLowerCase().startsWith(first)) - Number(a.title.toLowerCase().startsWith(first)) || b.releaseDate.localeCompare(a.releaseDate)).slice(0, most);
}

/** Categories and chips whose names match what was typed, such as "tel" → Movies · Telugu, to open straight away. */
export function chipsMatching(query: string): { category: ReviewCategory; chip?: string }[] {
  const typed = query.trim().toLowerCase();
  if (typed.length < 2) return [];
  return reviewCategories.flatMap((category) => [
    ...(category.toLowerCase().startsWith(typed) ? [{ category }] : []),
    ...brandsOf[category].filter((chip) => chip.toLowerCase().includes(typed)).map((chip) => ({ category, chip })),
  ]).slice(0, 8);
}

/** What the person wants to see in For you: categories, and within them chips such as Telugu, Sephora or Toyota. */
export type ReviewLikes = { categories: ReviewCategory[]; /** As "Movies:Telugu". */ chips: string[] };
export const noLikes: ReviewLikes = { categories: [], chips: [] };
export const likedChipsIn = (likes: ReviewLikes, category: ReviewCategory) =>
  likes.chips.filter((key) => key.startsWith(`${category}:`)).map((key) => key.slice(category.length + 1));

/** For you: the liked categories, and where chips were picked, only those. Out now, newest first, then what's coming. */
export function forYou(data: ReviewData, likes: ReviewLikes, now: number): { out: ReviewItem[]; upcoming: ReviewItem[] } {
  const real = data.items.filter((item) => !item.isSample && !item.isArchived);
  const picked = real.filter((item) => {
    if (!likes.categories.includes(item.category)) return false;
    const chips = likedChipsIn(likes, item.category);
    return !chips.length || chips.some((chip) => isUnder(item, chip));
  });
  return {
    out: picked.filter((item) => !isUpcoming(item, now)).sort((a, b) => b.releaseDate.localeCompare(a.releaseDate)).slice(0, 40),
    upcoming: picked.filter((item) => isUpcoming(item, now)).sort((a, b) => a.releaseDate.localeCompare(b.releaseDate)).slice(0, 12),
  };
}

export function itemsIn(data: ReviewData, category: ReviewCategory, now: number, brand?: string): { trending: ReviewItem[]; older: ReviewItem[]; upcoming: ReviewItem[] } {
  // For movies the chips are languages; elsewhere, brands.
  const all = data.items.filter((item) => item.category === category && (!brand || isUnder(item, brand)));
  // Once real items are in, the made-up samples step aside.
  const items = all.some((item) => !item.isSample) ? all.filter((item) => !item.isSample) : all;
  return {
    trending: items.filter((item) => isTrending(item, now)).sort((a, b) => b.releaseDate.localeCompare(a.releaseDate) || b.reviewCount - a.reviewCount),
    older: items.filter((item) => !isTrending(item, now) && !isUpcoming(item, now)).sort((a, b) => b.avgRating - a.avgRating || b.ratingCount - a.ratingCount),
    // Soonest first.
    upcoming: items.filter((item) => isUpcoming(item, now)).sort((a, b) => a.releaseDate.localeCompare(b.releaseDate)),
  };
}

/** "Hot today": the items with the most reviews in the last 24 hours, in each category. */
export function hotToday(data: ReviewData, now: number): Set<string> {
  const recent = new Map<string, number>();
  for (const review of data.reviews) if (now - review.createdAt < day) recent.set(review.itemId, (recent.get(review.itemId) ?? 0) + 1);
  const hot = new Set<string>();
  for (const category of reviewCategories) {
    const counts = data.items.filter((item) => item.category === category).map((item) => recent.get(item.id) ?? 0);
    const most = Math.max(0, ...counts);
    if (most) data.items.filter((item) => item.category === category && recent.get(item.id) === most).forEach((item) => hot.add(item.id));
  }
  return hot;
}

// Reviews

const wordsOf = (text: string) => new Set(text.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter((word) => word.length > 2));
const alike = (a: string, b: string) => {
  const [first, second] = [wordsOf(a), wordsOf(b)];
  if (first.size < 3 || second.size < 3) return a.trim().toLowerCase() === b.trim().toLowerCase();
  const shared = [...first].filter((word) => second.has(word)).length;
  return shared / new Set([...first, ...second]).size >= 0.6;
};
/** How close together alike reviews must be to look made up. */
export const fakeWindowMs = 3 * 3_600_000;
/** Reviews of the same item that read almost alike and were posted within a few hours of each other, by different people. */
export function looksFake(reviews: Review[]): Set<string> {
  const flagged = new Set<string>();
  reviews.forEach((review, i) => reviews.slice(i + 1).forEach((other) => {
    if (other.itemId === review.itemId && other.userId !== review.userId && Math.abs(other.createdAt - review.createdAt) <= fakeWindowMs && alike(review.text, other.text)) {
      flagged.add(review.id);
      flagged.add(other.id);
    }
  }));
  return flagged;
}

/** Friends' reviews first, then the most Helpful. Reviews that look fake go to the bottom. */
export function sortReviews(reviews: Review[], friends: Set<string>, flagged = looksFake(reviews)): Review[] {
  return [...reviews].sort((a, b) => Number(flagged.has(a.id)) - Number(flagged.has(b.id))
    || Number(friends.has(b.userId)) - Number(friends.has(a.userId))
    || b.helpfulCount - a.helpfulCount || b.createdAt - a.createdAt);
}

/** Adds a review, or replaces the person's own earlier one, and updates the item's rating. One review per person per item. */
export function addReview(data: ReviewData, review: Omit<Review, 'helpfulCount' | 'helpfulBy'>): ReviewData {
  const item = data.items.find((entry) => entry.id === review.itemId);
  const stars = Math.round(review.stars);
  const text = tidy(review.text, reviewLimits.text);
  if (!item || item.isArchived || !(stars >= 1 && stars <= 5) || !text) return data;
  const before = data.reviews.find((entry) => entry.itemId === item.id && entry.userId === review.userId);
  const breakdown = [...item.ratingBreakdown] as ReviewItem['ratingBreakdown'];
  if (before) breakdown[before.stars - 1] = Math.max(0, breakdown[before.stars - 1]! - 1);
  breakdown[stars - 1]! += 1;
  const ratingCount = breakdown.reduce((sum, count) => sum + count, 0);
  const avgRating = Math.round((breakdown.reduce((sum, count, i) => sum + count * (i + 1), 0) / ratingCount) * 10) / 10;
  const reviews = [...data.reviews.filter((entry) => entry !== before), { ...review, stars, text, helpfulCount: before?.helpfulCount ?? 0, helpfulBy: before?.helpfulBy ?? [] }];
  return {
    ...data, reviews,
    items: data.items.map((entry) => (entry.id === item.id ? { ...entry, ratingBreakdown: breakdown, ratingCount, avgRating, reviewCount: entry.reviewCount + (before ? 0 : 1) } : entry)),
  };
}

/** Marks a review Helpful, or takes the mark back. Nobody marks their own. */
export function toggleHelpful(data: ReviewData, reviewId: string, person: string): ReviewData {
  return {
    ...data,
    reviews: data.reviews.map((review) => {
      if (review.id !== reviewId || review.userId === person) return review;
      const by = review.helpfulBy ?? [];
      const has = by.includes(person);
      return { ...review, helpfulBy: has ? by.filter((id) => id !== person) : [...by, person], helpfulCount: Math.max(0, review.helpfulCount + (has ? -1 : 1)) };
    }),
  };
}

// Replies: one level only

/** Adds a reply to a review. An id that isn't a review, such as another reply, is turned away. */
export function addReply(data: ReviewData, reply: Reply): ReviewData {
  const text = tidy(reply.text, reviewLimits.reply);
  if (!text || !data.reviews.some((review) => review.id === reply.reviewId)) return data;
  return { ...data, replies: [...data.replies, { ...reply, text }] };
}
/** A review's replies, oldest first: the first two to show under the card, and how many more there are. */
export function repliesOf(data: ReviewData, reviewId: string) {
  const all = data.replies.filter((reply) => reply.reviewId === reviewId).sort((a, b) => a.createdAt - b.createdAt);
  return { all, shown: all.slice(0, reviewLimits.shownReplies), more: Math.max(0, all.length - reviewLimits.shownReplies) };
}

// Polls

export function voteIn(poll: ReviewPoll, person: string, option: number, now: number): ReviewPoll {
  if (now >= poll.endsAt || !(option >= 0 && option < (poll.choices ?? poll.options).length)) return poll;
  // A vote is final, as in Instagram polls: once picked, it can't be moved.
  if (poll.voters[person] !== undefined) return poll;
  const votes = [...poll.votes];
  votes[option] = (votes[option] ?? 0) + 1;
  return { ...poll, votes, voters: { ...poll.voters, [person]: option } };
}
/** Each option's share, in whole percents. */
export const pollPercents = (poll: ReviewPoll) => {
  const shared = poll.everyone && poll.everyone.length === poll.votes.length && poll.everyone.some(Boolean) ? poll.everyone : poll.votes;
  const total = shared.reduce((sum, count) => sum + count, 0);
  return shared.map((count) => (total ? Math.round((count / total) * 100) : 0));
};
/** A poll's options by name, the same on every phone: the choice words, or the items' titles. */
export const pollTitles = (poll: ReviewPoll, items: ReviewItem[]) => poll.choices ?? poll.options.map((id) => items.find((item) => item.id === id)?.title ?? id);
/** The poll with everyone's totals from the server, by title, and this person's vote if the server knows it. */
export function withEveryone(poll: ReviewPoll, titles: string[], counts: Record<string, number>, person?: string, mine?: string): ReviewPoll {
  const everyone = titles.map((title) => { const count = counts[title] ?? counts[title.toLowerCase()]; return typeof count === 'number' && count >= 0 ? Math.floor(count) : 0; });
  const picked = mine === undefined ? -1 : titles.findIndex((title) => title.trim().toLowerCase().replace(/\s+/g, ' ') === mine);
  const voters = person && picked >= 0 && poll.voters[person] === undefined ? { ...poll.voters, [person]: picked } : poll.voters;
  return { ...poll, everyone, voters };
}

// Summary

/** What to ask AI for an item's three-line summary, from its reviews. */
export function summaryAsk(item: ReviewItem, reviews: Review[]): string {
  const lines = reviews.slice(0, 40).map((review) => `${review.stars}/5: ${review.text}`).join('\n');
  return `Summarize these reviews of ${item.title} in exactly 3 short lines, with no title or list marks:\n`
    + 'line 1 starts "Liked:", line 2 starts "Disliked:", line 3 starts "Overall:". Use only what the reviews say.\n\n' + lines;
}
/** The summary's lines from AI's answer, or nothing if it isn't three lines. */
export function summaryFrom(answer: string): string | undefined {
  const lines = answer.split('\n').map((line) => line.replace(/^[-*•\d.)\s]+/, '').trim()).filter(Boolean).slice(0, reviewLimits.summaryLines);
  return lines.length === reviewLimits.summaryLines ? lines.join('\n') : undefined;
}
/** Whether new reviews came in since the summary was made. */
export const needsSummary = (item: ReviewItem) => !item.isArchived && item.reviewCount > 0 && item.summaryOf !== item.reviewCount;
export const withSummary = (data: ReviewData, itemId: string, summary: string): ReviewData =>
  ({ ...data, items: data.items.map((item) => (item.id === itemId ? { ...item, aiSummary: summary, summaryOf: item.reviewCount } : item)) });

// Cleanup, run on a schedule

/** Deletes reviews and replies of items past their keep time. The item keeps its final rating, count and summary. */
export function cleanUp(data: ReviewData, now: number): ReviewData {
  const expired = new Set(data.items.filter((item) => now >= item.expiresAt).map((item) => item.id));
  if (!expired.size) return data;
  const reviews = data.reviews.filter((review) => !expired.has(review.itemId));
  const kept = new Set(reviews.map((review) => review.id));
  return {
    items: data.items.map((item) => (expired.has(item.id) ? { ...item, isArchived: true } : item)),
    reviews, replies: data.replies.filter((reply) => kept.has(reply.reviewId)),
    polls: data.polls.filter((poll) => poll.options.some((id) => !expired.has(id))),
  };
}
/** How often the cleanup runs. */
export const cleanUpEveryMs = 6 * 3_600_000;

/** The category's poll: a real one once real items are in. */
export const pollIn = (data: ReviewData, category: ReviewCategory, now: number, language?: string) => {
  // A language chip shows that language's poll; with none, the poll for all.
  const open = data.polls.filter((poll) => poll.category === category && poll.endsAt > now && (poll.language ?? '') === (language ?? ''));
  const hasReal = data.items.some((item) => item.category === category && !item.isSample);
  // A sample poll asks about made-up items, so it goes once real ones are in.
  return open.find((poll) => !poll.isSample && !poll.aboutItem) ?? (hasReal ? undefined : open.find((poll) => !poll.aboutItem));
};

export type WebItem = { title: string; releaseDate: string; about?: string; image?: string; link?: string; brand?: string; update?: string; price?: string; wasPrice?: string; store?: string; video?: string; buyLink?: string; language?: string; director?: string; star?: string; wikipediaTitle?: string };
/** Brands to pick from in each category. */
export const brandsOf: Record<ReviewCategory, string[]> = {
  Deals: ['Beauty & makeup', 'Skincare', 'Fashion', 'Handbags', 'Jewelry', 'Sephora', 'Ulta', 'Amazon', 'Best Buy', 'Walmart', 'Target', 'Costco', 'Apple'],
  // Famous makeup, skincare and fragrance brands people follow, then kinds and stores.
  Beauty: ['Kylie Cosmetics', 'Fenty Beauty', 'Rare Beauty', 'Charlotte Tilbury', 'Huda Beauty', 'Dior', 'MAC', 'NARS', 'Glossier', 'Sol de Janeiro', 'The Ordinary', 'Drunk Elephant', 'Laneige', 'Makeup', 'Skincare', 'Fragrance', 'Hair care', 'Sephora', 'Ulta'],
  // Shoes and flip-flops: men's or women's, then kinds, then the brands people follow.
  Footwear: ['Men', 'Women', 'Sneakers', 'Running', 'Flip-flops & slides', 'Sandals', 'Boots', 'Formal', 'Kids', 'Nike', 'Adidas', 'Puma', 'New Balance', 'Skechers', 'Crocs', 'Havaianas'],
  Movies: ['English', 'Telugu', 'Hindi', 'Tamil', 'Malayalam', 'Kannada', 'Korean', 'Spanish', 'Japanese'],
  Music: ['Pop', 'Hip-hop', 'R&B', 'Rock', 'Country', 'K-pop', 'Latin', 'Bollywood'],
  Gifts: ['Birthday', 'For her', 'For him', 'For kids', 'For teens', 'Under $50', 'Tech gifts'],
  Cars: ['Toyota', 'Honda', 'Hyundai', 'Kia', 'Ford', 'Tesla', 'Nissan', 'BMW', 'Mercedes-Benz', 'Chevrolet'],
  Phones: ['Apple', 'Samsung', 'Google', 'OnePlus', 'Motorola', 'Xiaomi', 'Nothing'],
  Tech: ['Apple', 'Samsung', 'Sony', 'Google', 'Microsoft', 'Bose', 'Dell'],
  Products: ['Dyson', 'Ninja', 'Philips', 'Instant Pot', 'iRobot', 'Breville'],
};
/** The choices in a design poll, for things revealed but not out yet. */
/** For a movie not out yet: how much people want to see it. */
export const hypeChoices = ['🔥 Can’t wait', '🎟️ Will watch it', '🤔 Maybe', '👎 Skip it'];
export const designChoices = ['😍 Love it', '👍 Looks good', '😐 Not sure', '👎 Not for me'];
const slug = (title: string) => title.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '').slice(0, 60);
const pollQuestions: Record<ReviewCategory, string> = {
  Movies: 'Which new movie are you seeing first?', Cars: 'Best new car this month?', Phones: 'Which new phone would you buy?',
  Tech: 'Best new gadget this month?', Products: 'Which would you get first?',
  Deals: 'Which deal would you grab?', Beauty: 'Which beauty launch are you trying first?', Footwear: 'Which pair would you get first?', Music: 'Best new album this month?', Gifts: 'Best gift of the year?',
};
/**
 * Adds real items found on the web. They start with no ratings: only people on Huddle rate them. An item already here keeps
 * its ratings and reviews, and gets the newer picture and words. The first real items also get the category's poll.
 */
/** `language` is the movie language chip the search was for, so its poll is for that language. */
export function withWebItems(data: ReviewData, category: ReviewCategory, found: WebItem[], now: number, language?: string, chip?: string): ReviewData {
  const items = [...data.items];
  for (const web of found) {
    const title = tidy(web.title, reviewLimits.title);
    if (!title || !/^\d{4}-\d\d-\d\d$/.test(web.releaseDate)) continue;
    const id = `web-${category}-${slug(title)}`;
    const at = items.findIndex((item) => item.id === id);
    // A new photo replaces the old one. With none, a photo from a trusted library (Wikipedia, TMDB, Apple) stays; one from a random page goes, as it may be wrong.
    const before = items[items.findIndex((item) => item.id === `web-${category}-${slug(title)}`)]?.image;
    // Every picture the server gives is checked to be this item, so one already found stays until a newer one comes.
    const fresh = { image: web.image || before, ...(web.about && { about: tidy(web.about, 200) }), ...(web.link && { link: web.link }),
      ...(web.brand && { brand: tidy(web.brand, 40) }), ...(web.update && { update: tidy(web.update, 200) }),
      ...(web.price && { price: tidy(web.price, 20) }), ...(web.wasPrice && { wasPrice: tidy(web.wasPrice, 20) }), ...(web.store && { store: tidy(web.store, 40) }),
      ...(isVideo(web.video) && { video: web.video }), ...(web.buyLink && /^https:\/\/\S+$/.test(web.buyLink) && { buyLink: web.buyLink }), ...(web.language && { language: tidy(web.language, 20) }), ...(web.director && { director: tidy(web.director, 60) }), ...(web.star && { star: tidy(web.star, 60) }), ...(web.wikipediaTitle && { wikipediaTitle: tidy(web.wikipediaTitle, 100) }) };
    const chips = [...new Set([...(at >= 0 ? items[at]!.chips ?? [] : []), ...(chip ? [chip] : [])])];
    if (chips.length) Object.assign(fresh, { chips });
    if (at >= 0) items[at] = { ...items[at]!, ...fresh };
    else items.push({ id, category, title, releaseDate: web.releaseDate, avgRating: 0, ratingCount: 0, ratingBreakdown: [0, 0, 0, 0, 0], reviewCount: 0, ...windowsFor(category, web.releaseDate), ...fresh });
  }
  // A full movie or deal search is the list of what's on now: movies no longer in theaters and deals that ended go, unless someone reviewed them.
  if ((category === 'Movies' || category === 'Deals') && !language && !chip && found.length >= 3) {
    const current = new Set(found.map((web) => `web-${category}-${slug(tidy(web.title, reviewLimits.title))}`));
    const reviewed = new Set(data.reviews.map((review) => review.itemId));
    for (let i = items.length - 1; i >= 0; i--) {
      const item = items[i]!;
      if (item.category === category && item.id.startsWith(`web-${category}-`) && !current.has(item.id) && !reviewed.has(item.id) && !(item.chips?.length) && !isUpcoming(item, now)) items.splice(i, 1);
    }
  }
  // A language's own search, such as Telugu, is the list of that language's films on now: its films no longer playing go too.
  const tongue = category === 'Movies' ? (language ?? chip)?.toLowerCase() : undefined;
  if (tongue && found.length >= 2) {
    const current = new Set(found.map((web) => `web-Movies-${slug(tidy(web.title, reviewLimits.title))}`));
    const reviewed = new Set(data.reviews.map((review) => review.itemId));
    for (let i = items.length - 1; i >= 0; i--) {
      const item = items[i]!;
      if (item.category === 'Movies' && item.language?.toLowerCase() === tongue && item.id.startsWith('web-Movies-') && !current.has(item.id) && !reviewed.has(item.id) && !isUpcoming(item, now)) items.splice(i, 1);
    }
  }
  const real = itemsIn({ ...data, items }, category, now, language).trending.slice(0, 3);
  const pollID = `poll-web-${category}${language ? `-${slug(language)}` : ''}`;
  const question = language ? `Which new ${language} movie are you seeing first?` : pollQuestions[category];
  const polls = real.length >= 2 && !data.polls.some((poll) => poll.id === pollID)
    ? [...data.polls, { id: pollID, category, question, options: real.map((item) => item.id), votes: real.map(() => 0), voters: {}, endsAt: now + 30 * 86_400_000, ...(language && { language }) }]
    : data.polls;
  // Each thing revealed but not out yet gets a poll on how its design looks.
  const designPolls = itemsIn({ ...data, items }, category, now).upcoming.filter((item) => !polls.some((poll) => poll.aboutItem === item.id))
    .map((item) => ({ id: `poll-design-${item.id}`, category, question: category === 'Movies' ? `Excited for ${item.title}?` : `How’s the design of the ${item.title}?`, options: [item.id],
      choices: category === 'Movies' ? hypeChoices : designChoices, votes: (category === 'Movies' ? hypeChoices : designChoices).map(() => 0), voters: {}, endsAt: Math.max(now + 30 * 86_400_000, releaseTime(item.releaseDate)), aboutItem: item.id }));
  return { ...data, items, polls: [...polls, ...designPolls] };
}
/** The design poll for something not out yet. */
export const designPollOf = (data: ReviewData, itemId: string) => data.polls.find((poll) => poll.aboutItem === itemId);

/** Only YouTube videos, which open in the YouTube app or site. */
export const isVideo = (link?: string): link is string => !!link && /^https:\/\/(www\.|m\.)?(youtube\.com\/(watch\?v=|shorts\/)|youtu\.be\/)[\w-]{6,}/.test(link);

/** A gift idea someone on Huddle suggests. It shows in Gifts for everyone to rate. */
export function suggestGift(data: ReviewData, gift: { title: string; link?: string; about?: string; by: string; byName: string }, now: number): ReviewData {
  const title = tidy(gift.title, reviewLimits.title);
  if (!title) return data;
  const id = `gift-${slug(title)}`;
  if (data.items.some((item) => item.id === id)) return data;
  const day = new Date(now);
  const releaseDate = `${day.getFullYear()}-${`${day.getMonth() + 1}`.padStart(2, '0')}-${`${day.getDate()}`.padStart(2, '0')}`;
  const link = gift.link && /^https:\/\/\S+$/.test(gift.link) ? gift.link : undefined;
  return { ...data, items: [...data.items, { id, category: 'Gifts', title, releaseDate, avgRating: 0, ratingCount: 0, ratingBreakdown: [0, 0, 0, 0, 0], reviewCount: 0,
    ...windowsFor('Gifts', releaseDate), suggestedBy: tidy(gift.byName, 40), ...(link && { link }), ...(gift.about && { about: tidy(gift.about, 200) }) }] };
}

/** Things people buy, rather than watch, hear or drive off a lot. */
export const isBuyable = (item: ReviewItem) => !['Movies', 'Music', 'Cars'].includes(item.category);
/** The words to search a store for: the brand, unless the name already has it, and the name. */
export const productSearchOf = (item: ReviewItem) =>
  [item.brand && !item.title.toLowerCase().includes(item.brand.toLowerCase()) ? item.brand : '', item.title].filter(Boolean).join(' ');
/** Each big store's own search, so a link that only reaches the store's front page still lands on this product. */
const storeSearches: [RegExp, (query: string) => string][] = [
  [/(^|\.)sephora\./, (q) => `https://www.sephora.com/search?keyword=${q}`],
  [/(^|\.)ulta\.com$/, (q) => `https://www.ulta.com/search?search=${q}`],
  [/(^|\.)amazon\./, (q) => `https://www.amazon.com/s?k=${q}`],
  [/(^|\.)target\.com$/, (q) => `https://www.target.com/s?searchTerm=${q}`],
  [/(^|\.)walmart\.com$/, (q) => `https://www.walmart.com/search?q=${q}`],
  [/(^|\.)bestbuy\.com$/, (q) => `https://www.bestbuy.com/site/searchpage.jsp?st=${q}`],
  [/(^|\.)macys\.com$/, (q) => `https://www.macys.com/shop/featured/${q}`],
  [/(^|\.)nordstrom\.com$/, (q) => `https://www.nordstrom.com/sr?keyword=${q}`],
  [/(^|\.)costco\.com$/, (q) => `https://www.costco.com/CatalogSearch?keyword=${q}`],
  [/(^|\.)homedepot\.com$/, (q) => `https://www.homedepot.com/s/${q}`],
  [/(^|\.)lowes\.com$/, (q) => `https://www.lowes.com/search?searchTerm=${q}`],
  [/(^|\.)kohls\.com$/, (q) => `https://www.kohls.com/search.jsp?search=${q}`],
  [/(^|\.)apple\.com$/, (q) => `https://www.apple.com/us/search/${q}?src=globalnav`],
];
/**
 * Whether a store link goes to this very product, rather than the store's front page, a sale page or a list:
 * a product path such as /dp/ or /p/, or most of the product's name in the address.
 */
export function isProductPage(link: string, item: ReviewItem) {
  let url: URL;
  try { url = new URL(link); } catch { return false; }
  const path = decodeURIComponent(url.pathname + url.search).toLowerCase();
  if (/\/(dp|gp\/product|ip|p|pd|product|products|prod)\/[^/]+/.test(path)) return true;
  const want = item.title.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((word) => word.length > 2);
  return want.length > 0 && want.filter((word) => path.includes(word)).length / want.length >= 0.6;
}
/** Where to buy it: the store's page for this product; else the same store's search for it; else a shopping search for it. */
export function buyLinkOf(item: ReviewItem) {
  const query = encodeURIComponent(productSearchOf(item));
  if (item.buyLink && isProductPage(item.buyLink, item)) return item.buyLink;
  let host = '';
  try { host = item.buyLink ? new URL(item.buyLink).hostname.toLowerCase() : ''; } catch { /* Not a link: a shopping search. */ }
  const store = storeSearches.find(([pattern]) => pattern.test(host));
  return store ? store[1](query) : `https://www.google.com/search?tbm=shop&q=${query}`;
}
/** Where a store page leads, in words, such as "Best Buy". */
/** A store's name without extra words a shop adds, like "Amazon (Fierce for Men Eau de…" → "Amazon". */
export const shortStore = (store?: string) => store?.replace(/\s*[(\[].*$/, '').replace(/\s*[-–|:].*$/, '').trim() || store;
export const buyWhere = (item: ReviewItem) => (item.buyLink ? shortStore(item.store) : undefined);
/** "Buy at Target" when the store's name is short; just "Buy" when it's long, since the store shows by the price. */
export const buyLabel = (store?: string) => { const short = shortStore(store); return short && short.length <= 12 ? { key: 'Buy at {store}', store: short } : { key: 'Buy', store: '' }; };

/** How often each category is looked up again: deals change fastest. */
export const refreshHours: Record<ReviewCategory, number> = { Deals: 6, Beauty: 12, Footwear: 12, Movies: 12, Music: 12, Cars: 24, Phones: 24, Tech: 24, Products: 24, Gifts: 24 };
/** Which look-up window a time is in, so a category loads once per window. */
export const refreshSlot = (category: ReviewCategory, now: number) => Math.floor(now / (refreshHours[category] * 3_600_000));
/** A shopping search for its pictures, for something with no photo yet. */
export const photosLinkOf = (item: ReviewItem) => `https://www.google.com/search?tbm=isch&q=${encodeURIComponent([item.brand && !item.title.toLowerCase().includes(item.brand.toLowerCase()) ? item.brand : '', item.title].filter(Boolean).join(' '))}`;

/** Its video: the one AI found, or else a YouTube search for it, for things people like to watch first. */
export const videoLinkOf = (item: ReviewItem) => item.video
  ?? (['Cars', 'Movies', 'Phones', 'Tech', 'Music', 'Beauty', 'Footwear'].includes(item.category)
    ? `https://www.youtube.com/results?search_query=${encodeURIComponent([item.brand && !item.title.toLowerCase().includes(item.brand.toLowerCase()) ? item.brand : '', item.title, ({ Cars: 'review', Movies: 'trailer', Music: 'official video', Beauty: 'review swatches', Footwear: 'review on feet' } as Partial<Record<ReviewCategory, string>>)[item.category] ?? 'review'].filter(Boolean).join(' '))}`
    : undefined);

/** Picture libraries that name exactly what a picture is of. */
export const isTrustedPicture = (link?: string) => !!link && /^https:\/\/((upload|thumb)\.wikimedia\.org|image\.tmdb\.org|resizing\.flixster\.com|[a-z0-9-]+\.mzstatic\.com)\//.test(link);

/**
 * Items still with no picture, to look up again: the one open and the category on screen first, then the newest.
 * One tried in the last half hour waits, so every item gets its turn instead of the same few each time.
 */
export const missingPictures = (data: ReviewData, most = 8, { first, open, triedAt = {}, now = Date.now() }: { first?: ReviewCategory; open?: string; triedAt?: Record<string, number>; now?: number } = {}) =>
  data.items.filter((item) => !item.image && !item.isSample && !item.isArchived && !item.suggestedBy && (item.id === open || now - (triedAt[item.id] ?? 0) > 30 * 60_000))
    .sort((a, b) => Number(b.id === open) - Number(a.id === open) || Number(b.category === first) - Number(a.category === first) || b.releaseDate.localeCompare(a.releaseDate))
    .slice(0, most);
/** Puts found pictures on their items. Only https pictures. */
export function withPictures(data: ReviewData, pictures: Record<string, string>): ReviewData {
  const found = Object.entries(pictures).filter(([, link]) => /^https:\/\/\S+$/.test(link));
  if (!found.length) return data;
  const byId = new Map(found);
  return { ...data, items: data.items.map((item) => (byId.has(item.id) && !item.image ? { ...item, image: byId.get(item.id)! } : item)) };
}

/** Deals and gift ideas are for things on sale today: one that's only rumored or not out yet is dropped, unless someone reviewed it. */
export const withoutUnreleasedBuys = (data: ReviewData, now: number): ReviewData => {
  const today = new Date(now).toISOString().slice(0, 10);
  return { ...data, items: data.items.filter((item) => (item.category !== 'Deals' && item.category !== 'Gifts') || item.releaseDate <= today
    || data.reviews.some((review) => review.itemId === item.id)) };
};

/** Keeps only pictures from libraries that name exactly what they show; the rest are looked up again with checks. */
export const withoutUncheckedPictures = (data: ReviewData): ReviewData => ({
  ...data, items: data.items.map((item) => (item.image && !isTrustedPicture(item.image) ? { ...item, image: undefined } : item)),
});
