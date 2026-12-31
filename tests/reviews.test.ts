import assert from 'node:assert/strict';
import test from 'node:test';
import { addReply, addReview, cleanUp, hotToday, itemsIn, looksFake, pollPercents, repliesOf, sortReviews, summaryFrom, toggleHelpful, voteIn, windowsFor, type Review, type ReviewData } from '../src/core/reviews.ts';
import { LocalReviewSource, sampleReviewData } from '../src/core/reviewSource.ts';

const now = new Date(2026, 11, 25, 12).getTime();
const hour = 3_600_000;
const day = 24 * hour;
const review = (id: string, values: Partial<Review>): Review => ({ id, itemId: 'm-ember', userId: id, userName: id, stars: 4, text: `Review ${id} words here`, helpfulCount: 0, verified: false, createdAt: now, ...values });

test('friends first, then most Helpful, and look-alike reviews go to the bottom', () => {
  const reviews = [
    review('a', { helpfulCount: 9, createdAt: now - 50 * hour }),
    review('friend', { userId: 'demo-alex', helpfulCount: 1, createdAt: now - 60 * hour }),
    review('b', { helpfulCount: 20, createdAt: now - 70 * hour }),
    review('fake1', { helpfulCount: 50, text: 'Best movie ever amazing must watch now', createdAt: now }),
    review('fake2', { helpfulCount: 40, text: 'Best movie ever, amazing! Must watch now', createdAt: now + hour }),
  ];
  assert.deepEqual([...looksFake(reviews)].sort(), ['fake1', 'fake2']);
  assert.deepEqual(sortReviews(reviews, new Set(['demo-alex'])).map((item) => item.id), ['friend', 'b', 'a', 'fake1', 'fake2']);
  // The same words a day apart are not flagged.
  assert.equal(looksFake([reviews[3]!, { ...reviews[4]!, createdAt: now + 2 * day }]).size, 0);
});

test('replies attach to a review only, one level, with the first two shown', () => {
  let data = sampleReviewData(now);
  const target = data.reviews[0]!.id;
  for (const [i, text] of ['one', 'two', 'three'].entries()) data = addReply(data, { id: `x${i}`, reviewId: target, userId: 'me', userName: 'Me', text, createdAt: now + i });
  const before = data.replies.length;
  data = addReply(data, { id: 'nested', reviewId: 'x0', userId: 'me', userName: 'Me', text: 'reply to a reply', createdAt: now });
  assert.equal(data.replies.length, before, 'a reply to a reply is turned away');
  const { shown, more, all } = repliesOf(data, target);
  assert.deepEqual([shown.map((reply) => reply.text), more, all.length], [['one', 'two'], 1, 3]);
});

test('items trend for their window, then move to Older', () => {
  const movie = windowsFor('Movies', '2026-12-20');
  const phone = windowsFor('Phones', '2026-12-20');
  assert.equal((movie.trendingUntil - new Date(2026, 11, 20).getTime()) / day, 30);
  assert.equal((phone.trendingUntil - new Date(2026, 11, 20).getTime()) / day, 30);
  const data = sampleReviewData(now);
  const movies = itemsIn(data, 'Movies', now);
  assert.deepEqual(movies.trending.map((item) => item.id), ['m-ember', 'm-quiet']);
  assert.deepEqual(movies.older.map((item) => item.id), ['m-lanterns']);
  assert.deepEqual(itemsIn(data, 'Movies', now + 31 * day).trending.map((item) => item.id), [], 'five weeks later nothing is in theaters');
  assert.ok(hotToday(data, now).has('m-ember'));
});

test('the cleanup deletes old reviews and replies but keeps the final rating and summary', () => {
  const data = sampleReviewData(now);
  const ember = data.items.find((item) => item.id === 'm-ember')!;
  const nova = data.items.find((item) => item.id === 'p-nova')!;
  const later = cleanUp({ ...data, items: data.items.map((item) => (item.id === 'm-ember' ? { ...item, aiSummary: 'Liked: x\nDisliked: y\nOverall: z' } : item)) }, now + 366 * day);
  const after = later.items.find((item) => item.id === 'm-ember')!;
  assert.equal(later.reviews.some((item) => item.itemId === 'm-ember'), false);
  assert.equal(later.replies.some((reply) => data.reviews.find((item) => item.id === reply.reviewId)?.itemId === 'm-ember'), false);
  assert.deepEqual([after.isArchived, after.avgRating, after.ratingCount, after.aiSummary], [true, ember.avgRating, ember.ratingCount, 'Liked: x\nDisliked: y\nOverall: z']);
  assert.ok(later.reviews.some((item) => item.itemId === nova.id), 'phones keep reviews for two years');
  assert.equal(addReview(later, { id: 'n', itemId: 'm-ember', userId: 'me', userName: 'Me', stars: 5, text: 'late', verified: false, createdAt: now }), later, 'no new reviews once archived');
});

test('poll votes count once per person and can’t be changed', () => {
  const [poll] = sampleReviewData(now).polls;
  let next = voteIn(poll!, 'me', 1, now);
  next = voteIn(next, 'me', 1, now);
  assert.deepEqual(next.votes, [64, 32]);
  next = voteIn(next, 'me', 0, now);
  assert.deepEqual(next.votes, [64, 32], 'a second tap changes nothing');
  assert.equal(next.voters.me, 1);
  next = voteIn(next, 'you', 0, now);
  assert.deepEqual(pollPercents(next), [67, 33]);
  assert.equal(voteIn(next, 'you', 0, next.endsAt), next, 'closed polls take no votes');
});

test('a review updates the rating, Helpful counts once, and the source keeps changes', async () => {
  let kept: ReviewData | undefined;
  const source = new LocalReviewSource(sampleReviewData(now), (data) => { kept = data; }, () => now);
  let data = await source.addReview({ id: 'mine', itemId: 'm-quiet', userId: 'me', userName: 'Me', stars: 5, text: 'Loved it', verified: true, createdAt: now });
  const item = data.items.find((entry) => entry.id === 'm-quiet')!;
  assert.deepEqual([item.ratingCount, item.ratingBreakdown[4], item.reviewCount], [121, 26, 3]);
  data = await source.addReview({ id: 'mine2', itemId: 'm-quiet', userId: 'me', userName: 'Me', stars: 1, text: 'Changed my mind', verified: true, createdAt: now });
  assert.deepEqual([data.items.find((entry) => entry.id === 'm-quiet')!.ratingBreakdown, data.reviews.filter((entry) => entry.userId === 'me').length], [[11, 14, 30, 41, 25], 1]);
  data = await source.toggleHelpful('r0', 'me');
  data = toggleHelpful(data, 'r0', 'demo-alex');
  assert.equal(data.reviews.find((entry) => entry.id === 'r0')!.helpfulCount, 5, 'nobody marks their own');
  assert.equal(kept, (await source.load()));
  assert.equal(summaryFrom('- Liked: a\n- Disliked: b\n- Overall: c'), 'Liked: a\nDisliked: b\nOverall: c');
  assert.equal(summaryFrom('Just one line'), undefined);
});

test('real items from the web start unrated, replace the samples, and get a poll', async () => {
  const { withWebItems, itemsIn, pollIn } = await import('../src/core/reviews.ts');
  const found = [
    { title: 'Phone One', releaseDate: '2026-12-10', image: 'https://upload.wikimedia.org/a.jpg', about: 'New phone.' },
    { title: 'Phone Two', releaseDate: '2026-12-01' },
    { title: 'No date', releaseDate: 'soon' },
  ];
  let data = withWebItems(sampleReviewData(now), 'Phones', found, now);
  const { trending, older } = itemsIn(data, 'Phones', now);
  assert.deepEqual(trending.map((item) => item.title), ['Phone One', 'Phone Two']);
  assert.equal(older.length, 0, 'the made-up phones step aside');
  assert.deepEqual([trending[0]!.ratingCount, trending[0]!.reviewCount, trending[0]!.image], [0, 0, 'https://upload.wikimedia.org/a.jpg']);
  assert.equal(data.reviews.some((item) => item.itemId === trending[0]!.id), false, 'no sample reviews on real products');
  assert.deepEqual(pollIn(data, 'Phones', now)?.options, trending.map((item) => item.id));
  data = addReview(data, { id: 'mine', itemId: trending[0]!.id, userId: 'me', userName: 'Me', stars: 4, text: 'Nice', verified: false, createdAt: now });
  data = withWebItems(data, 'Phones', [{ title: 'Phone One', releaseDate: '2026-12-10', image: 'https://upload.wikimedia.org/b.jpg' }], now);
  const again = data.items.find((item) => item.title === 'Phone One')!;
  assert.deepEqual([again.ratingCount, again.image], [1, 'https://upload.wikimedia.org/b.jpg'], 'loading again keeps ratings');
  assert.equal(itemsIn(data, 'Movies', now).trending[0]!.isSample, true, 'other categories keep samples until theirs load');
});

test('models due later go to Coming soon with a design poll, and brands filter', async () => {
  const { withWebItems, itemsIn, designPollOf, voteIn, pollIn } = await import('../src/core/reviews.ts');
  const data = withWebItems(sampleReviewData(now), 'Cars', [
    { title: '2027 Honda CR-V', brand: 'Honda', releaseDate: '2026-12-01' },
    { title: 'Hyundai SUV Concept', brand: 'Hyundai', releaseDate: '2028-03-01', update: 'Shown at the auto show.' },
  ], now);
  const all = itemsIn(data, 'Cars', now);
  assert.deepEqual([all.trending.map((item) => item.title), all.upcoming.map((item) => item.title)], [['2027 Honda CR-V'], ['Hyundai SUV Concept']]);
  assert.deepEqual(itemsIn(data, 'Cars', now, 'hyundai').upcoming.map((item) => item.brand), ['Hyundai']);
  assert.deepEqual(itemsIn(data, 'Cars', now, 'Honda').upcoming, []);
  const design = designPollOf(data, all.upcoming[0]!.id)!;
  assert.equal(design.choices?.length, 4);
  assert.deepEqual(voteIn(design, 'me', 3, now).votes, [0, 0, 0, 1]);
  assert.notEqual(pollIn(data, 'Cars', now)?.id, design.id, 'the category poll is not a design poll');
});

test('deals keep their prices, only YouTube links count as videos, and people suggest gifts', async () => {
  const { withWebItems, itemsIn, suggestGift, isVideo } = await import('../src/core/reviews.ts');
  let data = withWebItems(sampleReviewData(now), 'Deals', [
    { title: 'Noise-cancel headphones', releaseDate: '2026-12-24', price: '$199', wasPrice: '$349', store: 'Best Buy', video: 'https://www.youtube.com/watch?v=abcdef12', link: 'https://www.bestbuy.com/x' },
    { title: 'Robot vacuum', releaseDate: '2026-12-23', price: '$149', video: 'https://evil.example/video' },
  ], now);
  const [deal, other] = itemsIn(data, 'Deals', now).trending;
  assert.deepEqual([deal!.price, deal!.wasPrice, deal!.store, deal!.video], ['$199', '$349', 'Best Buy', 'https://www.youtube.com/watch?v=abcdef12']);
  assert.equal(other!.video, undefined);
  assert.ok(isVideo('https://youtu.be/abcdef12') && !isVideo('https://youtube.com.evil.com/watch?v=abcdef12'));
  data = suggestGift(data, { title: 'Weighted blanket', about: 'For anyone who sleeps badly', by: 'me', byName: 'Ana', link: 'javascript:alert(1)' }, now);
  data = suggestGift(data, { title: 'Weighted blanket', by: 'you', byName: 'Ben' }, now);
  const gifts = itemsIn(data, 'Gifts', now).trending;
  assert.deepEqual([gifts.length, gifts[0]!.suggestedBy, gifts[0]!.link], [1, 'Ana', undefined]);
});

test('everything bought has somewhere to buy it, and categories refresh on their own schedule', async () => {
  const { buyLinkOf, isBuyable, photosLinkOf, refreshSlot, withWebItems, itemsIn } = await import('../src/core/reviews.ts');
  const data = withWebItems(sampleReviewData(now), 'Gifts', [
    { title: 'Weighted blanket', releaseDate: '2026-12-20', buyLink: 'https://www.target.com/p/x', store: 'Target' },
    { title: 'Galaxy Buds', brand: 'Samsung', releaseDate: '2026-12-19' },
  ], now);
  const [found, searched] = itemsIn(data, 'Gifts', now).trending;
  assert.equal(buyLinkOf(found!), 'https://www.target.com/p/x');
  assert.equal(buyLinkOf(searched!), 'https://www.google.com/search?tbm=shop&q=Samsung%20Galaxy%20Buds');
  assert.ok(photosLinkOf(searched!).includes('tbm=isch'));
  assert.ok(isBuyable(found!) && !isBuyable(itemsIn(data, 'Movies', now).trending[0]!));
  const hour = 3_600_000;
  assert.equal(refreshSlot('Deals', 0) === refreshSlot('Deals', 7 * hour), false, 'deals load again after 6 hours');
  assert.equal(refreshSlot('Cars', 0), refreshSlot('Cars', 23 * hour), 'cars once a day');
});

test('no test reviews: saved samples are dropped, real items and reviews stay', async () => {
  const { withoutSamples } = await import('../src/core/reviewSource.ts');
  const { withWebItems, addReview } = await import('../src/core/reviews.ts');
  let data = withWebItems(sampleReviewData(now), 'Phones', [{ title: 'Pixel 11', releaseDate: '2026-12-01' }], now);
  const real = data.items.find((item) => !item.isSample)!;
  data = addReview(data, { id: 'mine-1', itemId: real.id, userId: 'me', userName: 'Me', stars: 4, text: 'Fast and the battery lasts all day.', verified: false, createdAt: now });
  const clean = withoutSamples(data);
  assert.ok(clean.items.length === 1 && clean.items[0]!.id === real.id);
  assert.ok(clean.reviews.every((review) => review.itemId === real.id) && clean.reviews.length === 1);
  assert.ok(clean.polls.every((poll) => !poll.isSample));
  assert.deepEqual(withoutSamples(undefined).items, []);
});

test('cars, movies and phones always have a video to watch', async () => {
  const { videoLinkOf, withWebItems, itemsIn } = await import('../src/core/reviews.ts');
  const data = withWebItems(sampleReviewData(now), 'Cars', [
    { title: '2027 CR-V', brand: 'Honda', releaseDate: '2026-12-01' },
    { title: 'Kia EV3', brand: 'Kia', releaseDate: '2026-12-02', video: 'https://www.youtube.com/watch?v=abcdef12' },
  ], now);
  const cars = itemsIn(data, 'Cars', now).trending;
  const crv = cars.find((car) => car.title === '2027 CR-V')!;
  assert.equal(videoLinkOf(crv), 'https://www.youtube.com/results?search_query=Honda%202027%20CR-V%20review');
  assert.equal(videoLinkOf(cars.find((car) => car.title === 'Kia EV3')!), 'https://www.youtube.com/watch?v=abcdef12');
});

test('movie language chips show that language, with its own poll', async () => {
  const { withWebItems, itemsIn, pollIn } = await import('../src/core/reviews.ts');
  let data = withWebItems({ items: [], reviews: [], replies: [], polls: [] }, 'Movies', [
    { title: 'Pushpa 3', releaseDate: '2026-12-18', language: 'Telugu' },
    { title: 'Devara 2', releaseDate: '2026-12-20', language: 'Telugu' },
  ], now, 'Telugu');
  data = withWebItems(data, 'Movies', [{ title: 'Dune: Part Three', releaseDate: '2026-12-18', language: 'English' }, { title: 'Avengers: Doomsday', releaseDate: '2026-12-18', language: 'English' }], now);
  assert.deepEqual(itemsIn(data, 'Movies', now, 'telugu').trending.map((item) => item.title).sort(), ['Devara 2', 'Pushpa 3']);
  assert.equal(pollIn(data, 'Movies', now, 'Telugu')?.question, 'Which new Telugu movie are you seeing first?');
  assert.equal(pollIn(data, 'Movies', now)?.question, 'Which new movie are you seeing first?');
});

test('a deal found under a chip shows under that chip, whatever its brand', async () => {
  const { withWebItems, itemsIn } = await import('../src/core/reviews.ts');
  const data = withWebItems({ items: [], reviews: [], replies: [], polls: [] }, 'Deals', [
    { title: 'Gloss Bomb', brand: 'Fenty Beauty', store: 'Sephora', price: '$12', releaseDate: '2026-12-25' },
  ], now, undefined, 'Beauty & makeup');
  assert.equal(itemsIn(data, 'Deals', now, 'Beauty & makeup').trending.length, 1);
  assert.equal(itemsIn(data, 'Deals', now, 'Sephora').trending.length, 1, 'by its store too');
  assert.equal(itemsIn(data, 'Deals', now, 'Jewelry').trending.length, 0);
});

test('a picture stays when a later search finds none, since the server checks every picture it gives', async () => {
  const { withWebItems, itemsIn } = await import('../src/core/reviews.ts');
  const poster = 'https://upload.wikimedia.org/wikipedia/en/1/1d/Jumanji_Open_World.jpg';
  let data = withWebItems({ items: [], reviews: [], replies: [], polls: [] }, 'Movies', [{ title: 'Jumanji: Open World', releaseDate: '2026-12-20', image: poster }, { title: 'Artificial', releaseDate: '2026-12-20', image: 'https://ads.example.com/mints.jpg' }], now);
  data = withWebItems(data, 'Movies', [{ title: 'Jumanji: Open World', releaseDate: '2026-12-20' }, { title: 'Artificial', releaseDate: '2026-12-20' }], now);
  const byTitle = Object.fromEntries(itemsIn(data, 'Movies', now).trending.map((item) => [item.title, item.image]));
  assert.equal(byTitle['Jumanji: Open World'], poster);
  // A news page's picture, found by the server's check, stays too, rather than vanishing on each refresh.
  assert.equal(byTitle['Artificial'], 'https://ads.example.com/mints.jpg');
});

test('items without a picture are looked up again, and found pictures fill only those', async () => {
  const { withWebItems, missingPictures, withPictures } = await import('../src/core/reviews.ts');
  let data = withWebItems({ items: [], reviews: [], replies: [], polls: [] }, 'Movies', [
    { title: 'Dada', releaseDate: '2026-12-24' },
    { title: 'Dune: Part Three', releaseDate: '2026-12-18', image: 'https://upload.wikimedia.org/a.jpg' },
  ], now);
  const missing = missingPictures(data);
  assert.deepEqual(missing.map((item) => item.title), ['Dada']);
  data = withPictures(data, { [missing[0]!.id]: 'https://upload.wikimedia.org/dada.jpg', nope: 'javascript:alert(1)' });
  assert.deepEqual(missingPictures(data), []);
});

test('every item without a picture gets its turn: the open one and the shown category first, then ones not tried lately', async () => {
  const { withWebItems, missingPictures } = await import('../src/core/reviews.ts');
  let data = withWebItems({ items: [], reviews: [], replies: [], polls: [] }, 'Movies', [{ title: 'Old Film', releaseDate: '2026-11-01' }, { title: 'New Film', releaseDate: '2026-12-20' }], now);
  data = withWebItems(data, 'Beauty', [{ title: 'Glow Serum', brand: 'Acme', releaseDate: '2026-12-01' }], now);
  const ids = Object.fromEntries(data.items.map((item) => [item.title, item.id]));
  const titles = (options?: Parameters<typeof missingPictures>[2], most = 8) => missingPictures(data, most, { now, ...options }).map((item) => item.title);
  assert.deepEqual(titles(), ['New Film', 'Glow Serum', 'Old Film']);
  assert.deepEqual(titles({ first: 'Beauty' }), ['Glow Serum', 'New Film', 'Old Film']);
  assert.deepEqual(titles({ open: ids['Old Film'] }, 1), ['Old Film']);
  // Tried a minute ago, the newest waits, so the older ones are asked next.
  assert.deepEqual(titles({ triedAt: { [ids['New Film']!]: now - 60_000 } }), ['Glow Serum', 'Old Film']);
  assert.deepEqual(titles({ triedAt: { [ids['New Film']!]: now - 31 * 60_000 } }), ['New Film', 'Glow Serum', 'Old Film']);
});

test('a fresh movie search replaces what was in theaters; reviewed movies stay', async () => {
  const { withWebItems, itemsIn, addReview } = await import('../src/core/reviews.ts');
  let data = withWebItems({ items: [], reviews: [], replies: [], polls: [] }, 'Movies', [
    { title: 'They Call Him OG', releaseDate: '2026-12-10' }, { title: 'Old Hit', releaseDate: '2026-12-12' }, { title: 'Dune: Part Three', releaseDate: '2026-12-18' },
  ], now);
  const oldHit = itemsIn(data, 'Movies', now).trending.find((item) => item.title === 'Old Hit')!;
  data = addReview(data, { id: 'r1', itemId: oldHit.id, userId: 'me', userName: 'Me', stars: 4, text: 'Fun to watch with friends on a Friday.', verified: false, createdAt: now });
  data = withWebItems(data, 'Movies', [{ title: 'Dune: Part Three', releaseDate: '2026-12-18' }, { title: 'Dada', releaseDate: '2026-12-24' }, { title: 'Jumanji: Open World', releaseDate: '2026-12-25' }], now);
  const titles = itemsIn(data, 'Movies', now).trending.map((item) => item.title).sort();
  assert.deepEqual(titles, ['Dada', 'Dune: Part Three', 'Jumanji: Open World', 'Old Hit']);
});

test('deals and gift ideas only for things on sale today; coming products stay in their own lists', async () => {
  const { withoutUnreleasedBuys } = await import('../src/core/reviews.ts');
  const now = Date.parse('2026-12-25T12:00:00Z');
  const item = (id: string, category: string, releaseDate: string) => ({ id, category, title: id, releaseDate }) as never;
  const data = { items: [item('a', 'Deals', '2027-09-01'), item('b', 'Gifts', '2027-09-01'), item('c', 'Deals', '2026-12-20'), item('d', 'Products', '2027-12-01')], reviews: [], replies: [], polls: [] };
  assert.deepEqual(withoutUnreleasedBuys(data, now).items.map((one: { id: string }) => one.id), ['c', 'd']);
});

test('search finds items in every category by name, brand, people or language, and opens matching chips', async () => {
  const { withWebItems, searchItems, chipsMatching } = await import('../src/core/reviews.ts');
  let data = withWebItems({ items: [], reviews: [], replies: [], polls: [] }, 'Movies', [{ title: 'Dada', releaseDate: '2026-12-24', language: 'Telugu', star: 'Nani' }, { title: 'Werwulf', releaseDate: '2026-12-25', director: 'Robert Eggers' }], now);
  data = withWebItems(data, 'Cars', [{ title: 'RAV4 Hybrid', brand: 'Toyota', releaseDate: '2026-12-01' }], now);
  assert.deepEqual(searchItems(data, 'nani').map((item) => item.title), ['Dada']);
  assert.deepEqual(searchItems(data, 'telugu dada').map((item) => item.title), ['Dada']);
  assert.deepEqual(searchItems(data, 'toyota').map((item) => item.title), ['RAV4 Hybrid']);
  assert.deepEqual(searchItems(data, 'eggers').map((item) => item.title), ['Werwulf']);
  assert.deepEqual(searchItems(data, '  '), []);
  assert.ok(chipsMatching('tel').some((match) => match.category === 'Movies' && match.chip === 'Telugu'));
  assert.ok(chipsMatching('mov').some((match) => match.category === 'Movies' && !match.chip));
});

test('For you shows only liked categories, and only the picked chips within them', async () => {
  const { withWebItems, forYou } = await import('../src/core/reviews.ts');
  let data = withWebItems({ items: [], reviews: [], replies: [], polls: [] }, 'Movies', [{ title: 'Dada', releaseDate: '2026-12-24', language: 'Telugu' }, { title: 'Werwulf', releaseDate: '2026-12-25', language: 'English' }, { title: 'Spirit', releaseDate: '2027-10-29', language: 'Telugu' }], now);
  data = withWebItems(data, 'Cars', [{ title: 'RAV4 Hybrid', brand: 'Toyota', releaseDate: '2026-12-01' }], now);
  data = withWebItems(data, 'Music', [{ title: 'New album', brand: 'Someone', releaseDate: '2026-12-20' }], now);
  const picked = forYou(data, { categories: ['Movies', 'Cars'], chips: ['Movies:Telugu'] }, now);
  assert.deepEqual(picked.out.map((item) => item.title), ['Dada', 'RAV4 Hybrid']);
  assert.deepEqual(picked.upcoming.map((item) => item.title), ['Spirit']);
  assert.deepEqual(forYou(data, { categories: [], chips: [] }, now).out, []);
});

test('a language search clears that language\'s films no longer playing, and older films never show as in theaters', async () => {
  const { withWebItems, itemsIn } = await import('../src/core/reviews.ts');
  let data = withWebItems({ items: [], reviews: [], replies: [], polls: [] }, 'Movies', [{ title: 'OG', releaseDate: '2025-09-25', language: 'Telugu' }, { title: 'Werwulf', releaseDate: '2026-12-25', language: 'English' }], now, 'Telugu');
  data = withWebItems(data, 'Movies', [{ title: 'Dada', releaseDate: '2026-12-24', language: 'Telugu' }, { title: 'King 100', releaseDate: '2026-12-24', language: 'Telugu' }], now, 'Telugu');
  assert.deepEqual(data.items.map((item) => item.title).sort(), ['Dada', 'King 100', 'Werwulf']);
  assert.ok(!itemsIn(data, 'Movies', now, 'Telugu').trending.some((item) => item.title === 'OG'));
});

test('buy links land on the product: its own page, else the same store searched for it, else a shopping search', async () => {
  const { buyLinkOf, isProductPage } = await import('../src/core/reviews.ts');
  const item = (buyLink?: string) => ({ id: 'x', category: 'Beauty', title: 'Hella Thicc Waterproof Mascara', brand: 'Fenty Beauty', releaseDate: '2026-12-01', buyLink }) as never;
  // A product page stays as it is.
  assert.equal(buyLinkOf(item('https://www.sephora.com/product/fenty-beauty-hella-thicc-volumizing-mascara-P123')), 'https://www.sephora.com/product/fenty-beauty-hella-thicc-volumizing-mascara-P123');
  assert.ok(isProductPage('https://www.amazon.com/dp/B0ABC', item()));
  // A store's front page or sale page becomes that store's search for the product.
  assert.equal(buyLinkOf(item('https://www.sephora.com/sale')), 'https://www.sephora.com/search?keyword=Fenty%20Beauty%20Hella%20Thicc%20Waterproof%20Mascara');
  assert.equal(buyLinkOf(item('https://www.ulta.com/')), 'https://www.ulta.com/search?search=Fenty%20Beauty%20Hella%20Thicc%20Waterproof%20Mascara');
  // A store it doesn't know, or none, becomes a shopping search.
  assert.equal(buyLinkOf(item('https://shop.example.com/holiday')), 'https://www.google.com/search?tbm=shop&q=Fenty%20Beauty%20Hella%20Thicc%20Waterproof%20Mascara');
  assert.equal(buyLinkOf(item()), 'https://www.google.com/search?tbm=shop&q=Fenty%20Beauty%20Hella%20Thicc%20Waterproof%20Mascara');
});

test('a movie language chip shows only that language’s movies; all languages shows every one', async () => {
  const { withWebItems, itemsIn } = await import('../src/core/reviews.ts');
  const data = withWebItems({ items: [], reviews: [], replies: [], polls: [] }, 'Movies', [
    { title: 'Devara 2', releaseDate: '2026-12-20', language: 'Telugu' },
    { title: 'War 3', releaseDate: '2026-12-19', language: 'Hindi' },
    { title: 'Avatar 4', releaseDate: '2026-12-18', language: 'English' },
    { title: 'Pushpa 3', releaseDate: '2026-12-17', language: 'Telugu, Hindi' },
  ], now);
  const titles = (language?: string) => { const { trending, older, upcoming } = itemsIn(data, 'Movies', now, language); return [...trending, ...older, ...upcoming].map((item) => item.title).sort(); };
  assert.deepEqual(titles('Telugu'), ['Devara 2', 'Pushpa 3']);
  assert.deepEqual(titles('English'), ['Avatar 4']);
  assert.deepEqual(titles('Hindi'), ['Pushpa 3', 'War 3']);
  assert.equal(titles().length, 4);
});

test('a poll shows everyone’s totals from the server, and a vote made on another phone locks it here too', async () => {
  const { withEveryone, pollPercents: percents } = await import('../src/core/reviews.ts');
  const poll = { id: 'p', category: 'Movies' as const, question: 'Q', options: ['a', 'b'], votes: [1, 0], voters: {}, endsAt: now + 1000 };
  const next = withEveryone(poll, ['Jumanji', 'Moana 2'], { Jumanji: 30, 'Moana 2': 10 }, 'me', 'moana 2');
  assert.deepEqual(next.everyone, [30, 10]);
  assert.deepEqual(percents(next), [75, 25]);
  assert.equal(next.voters.me, 1);
  assert.deepEqual(percents(withEveryone(poll, ['Jumanji', 'Moana 2'], {})), [100, 0], 'with no totals yet, this phone’s own count shows');
});
