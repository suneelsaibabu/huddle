import { defaultLanguage } from '../src/core/language.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import { findCountries, flagOf, roomsFor, colorOfName, startsGroup, talkRoomOf, talkText, visibleTalk, withTalk, type TalkMessage } from '../src/core/movieTalk.ts';

const message = (n: number, userId: string, text = `m${n}`, sentAt = n * 1000): TalkMessage => ({ n, id: `id${n}`, userId, name: userId, text, sentAt });

test('each language has its own room', () => {
  assert.equal(talkRoomOf('Telugu'), 'movies-telugu');
  assert.equal(talkRoomOf('Hindi'), 'movies-hindi');
});

test('heard messages are added once each, in order, keeping the newest', () => {
  const shown = withTalk([message(2, 'ana')], [message(3, 'ben'), message(1, 'cat'), message(2, 'ana')]);
  assert.deepEqual(shown.map((one) => one.n), [1, 2, 3]);
  assert.deepEqual(withTalk(shown, [message(4, 'dev')], 2).map((one) => one.n), [3, 4]);
});

test('hidden people and reported messages are not shown', () => {
  const all = [message(1, 'ana'), message(2, 'spam'), message(3, 'ben')];
  assert.deepEqual(visibleTalk(all, ['spam'], ['id3']).map((one) => one.userId), ['ana']);
});

test('messages from one person close together share one name', () => {
  const all = [message(1, 'ana', 'a', 0), message(2, 'ana', 'b', 60_000), message(3, 'ana', 'c', 5 * 60_000), message(4, 'ben', 'd', 5 * 60_000)];
  assert.deepEqual(all.map((_, i) => startsGroup(all, i)), [true, false, true, true]);
});

test('a name keeps its color, and only real words are sent', () => {
  assert.equal(colorOfName('ana'), colorOfName('ana'));
  assert.equal(talkText('  hi  '), 'hi');
  assert.equal(talkText('   '), undefined);
  assert.equal(talkText('x'.repeat(501)), undefined);
});

test('@ mentions: suggest people by any part of their name, fill in the tag, and spot when someone names you', async () => {
  const { mentionAt, mentionChoices, withMention, mentions, mentionParts } = await import('../src/core/movieTalk.ts');
  assert.equal(mentionAt('so good @Ra'), 'Ra');
  assert.equal(mentionAt('hi @'), '');
  assert.equal(mentionAt('mail me a@b'), undefined);
  const people = [{ userId: '1', name: 'Ravi Kumar' }, { userId: '2', name: 'Anu' }, { userId: '1', name: 'Ravi Kumar' }, { userId: '9', name: 'Me Myself' }];
  assert.deepEqual(mentionChoices(people, 'ku', '9').map((p) => p.name), ['Ravi Kumar']);
  assert.deepEqual(mentionChoices(people, '', '9').map((p) => p.name), ['Ravi Kumar', 'Anu']);
  assert.equal(withMention('so good @Ra', 'Ravi Kumar'), 'so good @Ravi_Kumar ');
  assert.ok(mentions('hey @ravi_kumar watch it', 'Ravi Kumar'));
  assert.ok(mentions('@Ravi!', 'Ravi Kumar'));
  assert.ok(!mentions('@Ravindra', 'Ravi Kumar'));
  assert.deepEqual(mentionParts('yo @Anu see').map((p) => p.isMention), [false, true, false]);
});

test('typing line and reactions: newer copies of a message win', async () => {
  const { typingLine, withTalk } = await import('../src/core/movieTalk.ts');
  assert.equal(typingLine([]), undefined);
  assert.equal(typingLine([{ userId: 'a', name: 'Ben' }])?.text, '{name} is typing…');
  assert.equal(typingLine([{ userId: 'a', name: 'B' }, { userId: 'b', name: 'C' }, { userId: 'c', name: 'D' }])?.names.count, 3);
  const old = { n: 1, id: 'm', userId: 'u', name: 'U', text: 'hi', sentAt: 1, rev: 1 };
  assert.deepEqual(withTalk([old], [{ ...old, rev: 4, reactions: { '🔥': 2 } }])[0]!.reactions, { '🔥': 2 });
  assert.equal(withTalk([{ ...old, rev: 4 }], [{ ...old, rev: 2, text: 'stale' }])[0]!.text, 'hi');
});

test('holding and sliding over the dots picks the movie under the finger, never past either end', async () => {
  const { itemAt } = await import('../src/core/scrub.ts');
  assert.equal(itemAt(0, 300, 10), 0);
  assert.equal(itemAt(29, 300, 10), 0);
  assert.equal(itemAt(30, 300, 10), 1);
  assert.equal(itemAt(299, 300, 10), 9);
  assert.equal(itemAt(-40, 300, 10), 0);
  assert.equal(itemAt(900, 300, 10), 9);
  assert.equal(itemAt(50, 0, 10), 0);
});

test('CineChat shows the person\'s country\'s rooms and English first, the rest behind More languages', () => {
  const india = roomsFor('IN');
  assert.deepEqual(india.first, ['Telugu', 'Hindi', 'Tamil', 'Malayalam', 'Kannada', 'English']);
  assert.ok(india.more.includes('Korean') && india.more.includes('Spanish') && !india.more.includes('English'));
  assert.deepEqual(roomsFor('KR').first, ['Korean', 'English']);
  assert.deepEqual(roomsFor('US').first, ['English']);
  assert.deepEqual(roomsFor(undefined).first, ['English']);
  // The United States shows only its own room, English; Telugu, Korean and the rest wait behind More languages.
  assert.deepEqual(roomsFor('US').more, ['Telugu', 'Hindi', 'Tamil', 'Malayalam', 'Kannada', 'Korean', 'Spanish', 'Japanese']);
  assert.equal(roomsFor('IN').first.length + roomsFor('IN').more.length, 9);
});

test('typing a country finds it, by any word of its name or its code', () => {
  assert.deepEqual(findCountries('kor').map((one) => one.id), ['KR']);
  assert.ok(findCountries('ind').some((one) => one.id === 'IN'));
  assert.deepEqual(findCountries('us').map((one) => one.id), ['US']);
  assert.ok(findCountries('united').length >= 3);
  assert.equal(findCountries('zzz').length, 0);
  assert.equal(findCountries('').length > 30, true);
  assert.equal(flagOf('IN'), '🇮🇳');
  assert.deepEqual(roomsFor('AE').first, ['Hindi', 'Malayalam', 'Tamil', 'Telugu', 'English']);
});

test('before the person picks a language, the app follows their phone, then their country', () => {
  assert.equal(defaultLanguage('MX', 'en'), 'es');
  assert.equal(defaultLanguage('IT', 'en'), 'it');
  assert.equal(defaultLanguage('US', 'en'), 'en');
  // India has many languages, so it stays in English until the person picks, unless the phone itself is set to one.
  assert.equal(defaultLanguage('IN', 'en'), 'en');
  assert.equal(defaultLanguage('IN', 'te'), 'te');
  assert.equal(defaultLanguage('US', 'hi'), 'hi');
});

test('a status AI wrote too long is cut at a sentence or a whole word, never mid-word', async () => {
  const { fitStatus } = await import('../src/core/aiChat.ts');
  const long = 'Just taking it slow this weekend, catching up on rest, good food and little moments that make me smile. Hope your weekend is just as easy and kind.';
  assert.equal(fitStatus(long), 'Just taking it slow this weekend, catching up on rest, good food and little moments that make me smile.');
  const noStop = 'word '.repeat(40);
  const cut = fitStatus(noStop);
  assert.ok([...cut].length <= 140 && cut.endsWith('word…'));
  assert.equal(fitStatus('Short and sweet.'), 'Short and sweet.');
});

test('asking AI what I sent a friend finds my own messages, and a doc only when a doc is asked for', async () => {
  const { recallIn } = await import('../src/core/recall.ts');
  const day = new Date(2026, 11, 20, 12).getTime();
  const chats = [{ id: 'c1', name: 'Alex', me: 'me', messages: [
    { sender: 'me', sentAt: day, text: '📄 Doc: Trip plan — Day 1 beach' },
    { sender: 'alex', sentAt: day + 1000, text: 'Looks great!' },
    { sender: 'me', sentAt: day + 2000, text: 'See you at 7' },
  ] }];
  const now = new Date(2026, 11, 26);
  const mine = recallIn('Find what did i send alex', chats, now, 'en');
  assert.ok(mine && mine.lines.every((line) => line.isMe) && mine.lines.length === 2);
  const doc = recallIn('find the doc I sent Alex', chats, now, 'en');
  assert.ok(doc && doc.lines.length === 1 && doc.lines[0]!.text.includes('Trip plan'));
  const theirs = recallIn('what did Alex send me', chats, now, 'en');
  assert.ok(theirs && theirs.lines.every((line) => !line.isMe));
  assert.ok(recallIn('summarize my chat with Alex', chats, now, 'en'));
});

test('tagging a friend with @ asks about that chat, whatever the words', async () => {
  const { recallIn, taggedIn } = await import('../src/core/recall.ts');
  const day = new Date(2026, 11, 25, 12).getTime(); // a Friday
  const chats = [
    { id: 'c1', name: 'Alex', me: 'me', messages: [
      { sender: 'me', sentAt: day, text: '📄 Doc: Trip plan — Day 1 beach', docID: 'd1' },
      { sender: 'alex', sentAt: day + 1000, text: 'Looks great!' },
    ] },
    { id: 'c2', name: 'Maya Rao', me: 'me', messages: [{ sender: 'me', sentAt: day, text: 'Hi Maya' }] },
  ];
  const now = new Date(2026, 11, 26, 9);
  assert.equal(taggedIn('check @alex chat', chats)?.id, 'c1');
  assert.equal(taggedIn('summarize @Maya_Rao', chats)?.id, 'c2');
  assert.equal(taggedIn('check alex chat', chats), undefined);
  const checked = recallIn('check @alex chat', chats, now, 'en', 'c1', true);
  assert.equal(checked?.lines.length, 2);
  const doc = recallIn('what doc did I send @Alex on friday', chats, now, 'en', 'c1', true);
  assert.equal(doc?.lines.length, 1);
  assert.equal(doc?.lines[0]?.docID, 'd1');
});
