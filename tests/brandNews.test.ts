import assert from 'node:assert/strict';
import test from 'node:test';
import { locationsByDistance, longestNews, mostNews, newsFeed, nearbyListings, postNews, sampleListings, samplePoint, wordsFor, type Listing } from '../src/core/listing.ts';
import { minutePack, minutePackPrice } from '../src/core/directory.ts';

const brand = (): Listing => sampleListings(1_000_000).find((listing) => listing.id === 'drive')!;

test('news to followers is kept newest first, tidied, and at most 20', () => {
  let listing: Listing = { ...brand(), news: [] };
  for (let i = 0; i < mostNews + 5; i++) listing = postNews(listing, 'Offer', `  Deal   number ${i} `, i)!;
  assert.equal(listing.news!.length, mostNews);
  assert.equal(listing.news![0]!.text, `Deal number ${mostNews + 4}`);
  assert.equal(postNews(listing, 'News', '   ', 1), undefined);
  assert.equal(postNews(listing, 'News', 'x'.repeat(longestNews + 1), 1), undefined);
});

test('the news feed lists every open business’s news, newest first, with the chat it arrives in', () => {
  const listings = sampleListings(10_000_000);
  const feed = newsFeed(listings);
  assert.ok(feed.length >= 2);
  assert.ok(feed.every(({ chatID }, i) => chatID && (i === 0 || feed[i - 1]!.news.at >= feed[i]!.news.at)));
  const closed = listings.map((listing) => (listing.id === 'drive' ? { ...listing, isClosed: true } : listing));
  assert.ok(!newsFeed(closed).some(({ listing }) => listing.id === 'drive'));
});

test('a business closed for now, or one of its locations, isn’t found until it reopens', () => {
  const listing = brand();
  const open = locationsByDistance(listing, samplePoint).length;
  assert.equal(locationsByDistance({ ...listing, isClosed: true }, samplePoint).length, 0);
  assert.ok(!nearbyListings([{ ...listing, isClosed: true }], samplePoint).length);
  const oneClosed = { ...listing, locations: listing.locations.map((location, i) => (i === 0 ? { ...location, isClosed: true } : location)) };
  assert.equal(locationsByDistance(oneClosed, samplePoint).length, open - 1);
});

test('each kind of business gets the same tools in its own words', () => {
  assert.equal(wordsFor('Restaurant').list, 'Menu');
  assert.equal(wordsFor('Cinema').list, 'Shows');
  assert.equal(wordsFor('Bus company').item, 'trip');
  assert.equal(wordsFor('Other').list, 'Products and services');
});

test('extra call minutes are sold in packs at cost', () => {
  assert.equal(minutePack.minutes, 1000);
  assert.equal(minutePackPrice(), '$10');
});
