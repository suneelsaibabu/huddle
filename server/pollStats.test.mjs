import test from 'node:test';
import assert from 'node:assert/strict';
import { fewestInPlace, makePollStats } from './pollStats.mjs';

const poll = { id: 'poll-web-Movies', category: 'Movies', question: 'Which new movie are you seeing first?' };
const shown = ['Jumanji', 'Moana 2'];
const dallas = { country: 'US', region: 'Texas', city: 'Dallas' };

test('a Reviews poll vote counts once, is final, and every phone sees everyone’s totals', () => {
  const stats = makePollStats();
  assert.deepEqual(stats.vote('phone-a', { poll, option: 'Jumanji', shown, place: dallas }), { counts: { Jumanji: 1, 'Moana 2': 0 }, mine: 'jumanji' });
  // A second vote, for the same or another choice, changes nothing.
  assert.deepEqual(stats.vote('phone-a', { poll, option: 'Moana 2', shown, place: dallas }).counts, { Jumanji: 1, 'Moana 2': 0 });
  stats.vote('phone-b', { poll, option: 'moana 2', shown, place: dallas });
  assert.deepEqual(stats.totals('phone-c', { poll, shown }), { counts: { Jumanji: 1, 'Moana 2': 1 } });
  assert.equal(stats.totals('phone-b', { poll, shown }).mine, 'moana 2');
  assert.ok(stats.vote('phone-a', { poll: {}, option: 'x' }).error);
});

test('the owner’s report by place folds small cities into their state and small states into their country', () => {
  const stats = makePollStats();
  for (let i = 0; i < fewestInPlace; i++) stats.vote(`dallas-${i}`, { poll, option: 'Jumanji', shown, place: dallas });
  for (let i = 0; i < 30; i++) stats.vote(`austin-${i}`, { poll, option: 'Jumanji', shown, place: { ...dallas, city: 'Austin' } });
  for (let i = 0; i < 5; i++) stats.vote(`ohio-${i}`, { poll, option: 'Jumanji', shown, place: { country: 'US', region: 'Ohio', city: 'Columbus' } });
  // Help improve Reviews off: the vote counts, but no place is kept.
  stats.vote('private', { poll, option: 'Jumanji', shown, place: dallas, counts: false });
  const [report] = stats.report();
  const [jumanji] = report.options;
  assert.equal(jumanji.votes, fewestInPlace + 36);
  assert.deepEqual(jumanji.places, [
    { country: 'US', state: 'Texas', city: 'Dallas', votes: fewestInPlace },
    { country: 'US', state: 'Texas', city: 'Other cities', votes: 30 },
    { country: 'US', state: 'Other states', city: '', votes: 5 },
  ]);
  const csv = stats.csv();
  assert.match(csv, /^category,question,about,choice,country,state,city,votes\n/);
  assert.match(csv, /Movies,Which new movie are you seeing first\?,,Jumanji,US,Texas,Dallas,50\n/);
  assert.doesNotMatch(csv, /Austin|Columbus|phone|private/);
});
