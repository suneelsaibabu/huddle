// Where reviews come from. Today a sample source kept on this phone; a real backend implements the same ReviewSource.
import { addReply, addReview, cleanUp, pollTitles, toggleHelpful, voteIn, withEveryone, suggestGift, windowsFor, withPictures, withWebItems, type WebItem, type Reply, type Review, type ReviewCategory, type ReviewData, type ReviewItem } from './reviews.ts';

export interface ReviewSource {
  load(): Promise<ReviewData>;
  /** Each change returns the data after it, as the source keeps it. */
  addReview(review: Omit<Review, 'helpfulCount' | 'helpfulBy'>): Promise<ReviewData>;
  addReply(reply: Reply): Promise<ReviewData>;
  toggleHelpful(reviewId: string, person: string): Promise<ReviewData>;
  vote(pollId: string, person: string, option: number): Promise<ReviewData>;
  setSummary(itemId: string, summary: string): Promise<ReviewData>;
  /** Everyone's totals in a poll from Huddle's server, by option title, and this person's vote if the server knows it. */
  setEveryone(pollId: string, counts: Record<string, number>, person?: string, mine?: string): Promise<ReviewData>;
  /** A gift idea from someone on Huddle. */
  suggestGift(gift: { title: string; link?: string; about?: string; by: string; byName: string }, now: number): Promise<ReviewData>;
  /** Real items found on the web for a category. */
  addWebItems(category: ReviewCategory, found: WebItem[], now: number, language?: string, chip?: string): Promise<ReviewData>;
  /** Pictures found later for items that had none. */
  addPictures(pictures: Record<string, string>): Promise<ReviewData>;
  /** The scheduled cleanup: deletes reviews and replies past their keep time. */
  cleanUp(now: number): Promise<ReviewData>;
}

/** Keeps the data in memory and hands every change to `keep`, such as saving it on the phone. */
export class LocalReviewSource implements ReviewSource {
  private data: ReviewData;
  private keep: (data: ReviewData) => void;
  private now: () => number;
  constructor(data: ReviewData, keep: (data: ReviewData) => void = () => {}, now = () => Date.now()) { this.data = data; this.keep = keep; this.now = now; }
  private set(next: ReviewData) { if (next !== this.data) { this.data = next; this.keep(next); } return Promise.resolve(this.data); }
  load() { return Promise.resolve(this.data); }
  addReview(review: Omit<Review, 'helpfulCount' | 'helpfulBy'>) { return this.set(addReview(this.data, review)); }
  addReply(reply: Reply) { return this.set(addReply(this.data, reply)); }
  toggleHelpful(reviewId: string, person: string) { return this.set(toggleHelpful(this.data, reviewId, person)); }
  vote(pollId: string, person: string, option: number) {
    return this.set({ ...this.data, polls: this.data.polls.map((poll) => (poll.id === pollId ? voteIn(poll, person, option, this.now()) : poll)) });
  }
  /** Everyone's totals from the server, by option title, and this person's vote if they voted on another phone. */
  setEveryone(pollId: string, counts: Record<string, number>, person?: string, mine?: string) {
    return this.set({ ...this.data, polls: this.data.polls.map((poll) => (poll.id === pollId ? withEveryone(poll, pollTitles(poll, this.data.items), counts, person, mine) : poll)) });
  }
  setSummary(itemId: string, summary: string) {
    return this.set({ ...this.data, items: this.data.items.map((item) => (item.id === itemId ? { ...item, aiSummary: summary, summaryOf: item.reviewCount } : item)) });
  }
  cleanUp(now: number) { return this.set(cleanUp(this.data, now)); }
  suggestGift(gift: { title: string; link?: string; about?: string; by: string; byName: string }, now: number) { return this.set(suggestGift(this.data, gift, now)); }
  addPictures(pictures: Record<string, string>) { return this.set(withPictures(this.data, pictures)); }
  addWebItems(category: ReviewCategory, found: WebItem[], now: number, language?: string, chip?: string) { return this.set(withWebItems(this.data, category, found, now, language, chip)); }
}

// Sample data, dated from today so some items trend and some are older.

const dayMs = 86_400_000;
const dateOf = (time: number) => { const date = new Date(time); return `${date.getFullYear()}-${`${date.getMonth() + 1}`.padStart(2, '0')}-${`${date.getDate()}`.padStart(2, '0')}`; };
type SampleItem = { id: string; category: ReviewCategory; title: string; daysAgo: number; breakdown: ReviewItem['ratingBreakdown']; summary?: string; buyLink?: string };
const sampleItems: SampleItem[] = [
  { id: 'm-ember', category: 'Movies', title: 'Ember Road', daysAgo: 3, breakdown: [4, 6, 18, 52, 70] },
  { id: 'm-quiet', category: 'Movies', title: 'The Quiet Orbit', daysAgo: 9, breakdown: [10, 14, 30, 41, 25] },
  { id: 'm-lanterns', category: 'Movies', title: 'Lanterns of June', daysAgo: 40, breakdown: [3, 5, 20, 60, 88], summary: 'Liked: warm story and the soundtrack.\nDisliked: slow first half.\nOverall: a feel-good pick for families.' },
  { id: 'c-vela', category: 'Cars', title: 'Vela EV Crossover', daysAgo: 12, breakdown: [2, 3, 9, 30, 41] },
  { id: 'c-ridge', category: 'Cars', title: 'Ridgeback Hybrid Truck', daysAgo: 20, breakdown: [5, 6, 12, 20, 15] },
  { id: 'c-arc', category: 'Cars', title: 'Arc Compact Sedan', daysAgo: 120, breakdown: [6, 9, 25, 30, 18], summary: 'Liked: fuel economy and price.\nDisliked: road noise on highways.\nOverall: a sensible daily car.' },
  { id: 'p-nova', category: 'Phones', title: 'Nova 9 Pro', daysAgo: 6, breakdown: [3, 4, 10, 44, 80] },
  { id: 'p-pebble', category: 'Phones', title: 'Pebble Mini 3', daysAgo: 18, breakdown: [6, 8, 20, 25, 14] },
  { id: 'p-flip', category: 'Phones', title: 'Fold Flip 2', daysAgo: 95, breakdown: [12, 10, 18, 30, 22] },
  { id: 't-halo', category: 'Tech', title: 'Halo Noise-Cancel Earbuds', daysAgo: 8, breakdown: [2, 3, 8, 40, 61], buyLink: 'https://www.google.com/search?tbm=shop&q=noise+cancelling+earbuds' },
  { id: 't-slate', category: 'Tech', title: 'Slate 13 Laptop', daysAgo: 70, breakdown: [4, 6, 15, 33, 20], buyLink: 'https://www.google.com/search?tbm=shop&q=13+inch+laptop' },
  { id: 'x-brew', category: 'Products', title: 'Brewline Smart Kettle', daysAgo: 5, breakdown: [1, 2, 6, 19, 30], buyLink: 'https://www.google.com/search?tbm=shop&q=smart+kettle' },
  { id: 'x-loom', category: 'Products', title: 'Loom Weighted Blanket', daysAgo: 60, breakdown: [3, 4, 9, 25, 37], buyLink: 'https://www.google.com/search?tbm=shop&q=weighted+blanket' },
];
type SampleReview = [itemId: string, userId: string, userName: string, stars: number, text: string, helpful: number, verified: boolean, hoursAgo: number];
const sampleReviewRows: SampleReview[] = [
  ['m-ember', 'demo-alex', 'Alex', 5, 'Loved the road-trip scenes and the ending got me. Go see it on a big screen.', 4, true, 5],
  ['m-ember', 'u-rin', 'Rin', 4, 'Great acting, a little long in the middle. The music is beautiful.', 12, true, 10],
  ['m-ember', 'u-sam', 'Sam', 2, 'Pretty to look at but the story drags.', 3, false, 30],
  ['m-ember', 'u-bot1', 'Kay', 5, 'Best movie of the year, amazing amazing must watch now everyone', 0, false, 2],
  ['m-ember', 'u-bot2', 'Jo', 5, 'Best movie of the year amazing must watch now everyone amazing', 0, false, 2.5],
  ['m-quiet', 'u-lee', 'Lee', 3, 'Big ideas, confusing plot. The space scenes are stunning though.', 7, false, 50],
  ['m-quiet', 'demo-maya', 'Maya', 4, 'I liked it more than I expected. Smart and calm.', 2, true, 80],
  ['c-vela', 'u-dev', 'Dev', 5, 'Range is real: 280 miles on the highway. Charging is quick.', 15, true, 40],
  ['c-vela', 'u-ana', 'Ana', 4, 'Comfortable and quiet. The screen menus take getting used to.', 6, false, 100],
  ['c-ridge', 'u-tom', 'Tom', 3, 'Strong towing, but the hybrid saves less fuel than promised.', 9, false, 200],
  ['p-nova', 'u-ivy', 'Ivy', 5, 'Camera is excellent at night and the battery lasts two days.', 22, true, 8],
  ['p-nova', 'u-max', 'Max', 4, 'Fast and smooth. Gets warm when gaming.', 5, false, 20],
  ['p-nova', 'demo-alex', 'Alex', 4, 'Switched last week. Photos look great, charger not in the box.', 3, true, 26],
  ['p-pebble', 'u-zoe', 'Zoe', 3, 'Small and cute, battery is just okay.', 4, false, 150],
  ['t-halo', 'u-ken', 'Ken', 5, 'Noise cancelling is as good as the big brands for half the price.', 11, true, 12],
  ['x-brew', 'u-pia', 'Pia', 4, 'Keeps water at the right heat for tea. App is basic.', 3, false, 14],
];
const sampleReplyRows: [reviewIndex: number, userId: string, userName: string, text: string, hoursAgo: number][] = [
  [1, 'u-sam', 'Sam', 'Agree on the middle part!', 8],
  [1, 'demo-alex', 'Alex', 'The music alone is worth it.', 6],
  [1, 'u-lee', 'Lee', 'Seeing it Friday because of this.', 4],
  [7, 'u-tom', 'Tom', 'What did you get in winter?', 30],
  [10, 'u-max', 'Max', 'Same, the night mode is great.', 5],
];

/** No test data: only real items and real people's reviews. Anything made up that an older version saved is dropped. */
export function withoutSamples(data: ReviewData | undefined): ReviewData {
  if (!data) return { items: [], reviews: [], replies: [], polls: [] };
  const sampleItems = new Set(data.items.filter((item) => item.isSample).map((item) => item.id));
  const reviews = data.reviews.filter((review) => !sampleItems.has(review.itemId) && !review.id.startsWith('sample-'));
  const kept = new Set(reviews.map((review) => review.id));
  return { ...data, items: data.items.filter((item) => !item.isSample), reviews, replies: data.replies.filter((reply) => kept.has(reply.reviewId)),
    polls: data.polls.filter((poll) => !poll.isSample && !(poll.aboutItem && sampleItems.has(poll.aboutItem))) };
}

/** Made up, for tests only. */
export function sampleReviewData(now = Date.now()): ReviewData {
  const items: ReviewItem[] = sampleItems.map(({ id, category, title, daysAgo, breakdown, summary, buyLink }) => {
    const releaseDate = dateOf(now - daysAgo * dayMs);
    const ratingCount = breakdown.reduce((sum, count) => sum + count, 0);
    return {
      id, category, title, releaseDate, ratingBreakdown: breakdown, ratingCount, reviewCount: sampleReviewRows.filter(([itemId]) => itemId === id).length,
      avgRating: Math.round((breakdown.reduce((sum, count, i) => sum + count * (i + 1), 0) / ratingCount) * 10) / 10,
      ...windowsFor(category, releaseDate), ...(summary && { aiSummary: summary }), ...(buyLink && { buyLink }), isSample: true,
    };
  });
  items.forEach((item) => { if (item.aiSummary) item.summaryOf = item.reviewCount; });
  const reviews: Review[] = sampleReviewRows.map(([itemId, userId, userName, stars, text, helpfulCount, verified, hoursAgo], i) =>
    ({ id: `r${i}`, itemId, userId, userName, stars, text, helpfulCount, helpfulBy: [], verified, createdAt: now - hoursAgo * 3_600_000 }));
  const replies: Reply[] = sampleReplyRows.map(([index, userId, userName, text, hoursAgo], i) => ({ id: `re${i}`, reviewId: `r${index}`, userId, userName, text, createdAt: now - hoursAgo * 3_600_000 }));
  const poll = (id: string, category: ReviewCategory, question: string, options: string[], votes: number[]) => ({ id, category, question, options, votes, voters: {}, endsAt: now + 14 * dayMs, isSample: true });
  return {
    items, reviews, replies,
    polls: [
      poll('poll-movies', 'Movies', 'Which new movie are you seeing first?', ['m-ember', 'm-quiet'], [64, 31]),
      poll('poll-cars', 'Cars', 'Best new car this month?', ['c-vela', 'c-ridge'], [48, 22]),
      poll('poll-phones', 'Phones', 'Which new phone would you buy?', ['p-nova', 'p-pebble'], [71, 19]),
      poll('poll-tech', 'Tech', 'Best new gadget this month?', ['t-halo', 't-slate'], [40, 18]),
      poll('poll-products', 'Products', 'Which would you gift this season?', ['x-brew', 'x-loom'], [26, 33]),
    ],
  };
}
