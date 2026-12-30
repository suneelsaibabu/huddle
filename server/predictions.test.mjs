import test from 'node:test';
import assert from 'node:assert/strict';
import { makeGroups } from './groups.mjs';

const hour = 3_600_000;
const setUp = () => {
  const clock = { now: Date.UTC(2026, 11, 30, 12) };
  const groups = makeGroups({ now: () => clock.now });
  const { group } = groups.create('ana', { name: 'Friends', kind: 'Other', isPublic: false, myName: 'Ana' });
  const invite = groups.get('ana', { id: group.id }).group.invite;
  groups.join('ben', { invite, myName: 'Ben' });
  groups.join('cal', { invite, myName: 'Cal' });
  return { groups, id: group.id, clock };
};

test('guesses stay hidden until the answer, then right guesses score on the weekly board', () => {
  const { groups, id, clock } = setUp();
  const asked = groups.askPrediction('ben', { id, question: 'Who comes late?', options: ['Ana', 'Cal', 'Ana'], closesAt: clock.now + hour });
  const question = asked.questions[0];
  assert.deepEqual(question.options, ['Ana', 'Cal'], 'repeats dropped');
  assert.match(groups.messages('ana', { id }).messages.at(-1).text, /Who comes late/, 'a line in the chat');
  groups.guess('ana', { id, question: question.id, option: 1 });
  groups.guess('cal', { id, question: question.id, option: 0 });
  const seen = groups.predictions('ben', { id }).questions[0];
  assert.equal(seen.guessed, 2);
  assert.equal(seen.picks, undefined, 'nobody sees guesses before the answer');
  assert.equal(JSON.stringify(seen).includes('"myGuess"'), false);
  assert.deepEqual(groups.answerPrediction('cal', { id, question: question.id, option: 1 }), { problem: 'request' }, 'only the writer or an admin');
  const answered = groups.answerPrediction('ben', { id, question: question.id, option: 1 });
  assert.deepEqual(answered.questions[0].picks, [['Cal'], ['Ana']]);
  assert.deepEqual(answered.board.map((row) => [row.name, row.points]), [['Ana', 1]]);
  assert.deepEqual(groups.guess('cal', { id, question: question.id, option: 1 }), { problem: 'request' }, 'no guessing after the answer');
  // Next week, last week's top is the crown and the board starts again.
  clock.now += 7 * 24 * hour;
  const next = groups.predictions('cal', { id });
  assert.deepEqual(next.board, []);
  assert.deepEqual(next.lastCrown, { name: 'Ana', points: 1, isMe: false });
});

test('guessing closes on time; admins remove questions or turn games off', () => {
  const { groups, id, clock } = setUp();
  const { questions: [one] } = groups.askPrediction('ben', { id, question: 'Rain tomorrow?', options: ['Yes', 'No'], closesAt: clock.now + hour });
  clock.now += 2 * hour;
  assert.deepEqual(groups.guess('cal', { id, question: one.id, option: 0 }), { problem: 'request' });
  assert.deepEqual(groups.removePrediction('cal', { id, question: one.id }), { problem: 'request' }, 'not the writer, not an admin');
  assert.equal(groups.removePrediction('ana', { id, question: one.id }).questions.length, 0, 'the admin can');
  assert.deepEqual(groups.setGames('ben', { id, isOff: true }), { problem: 'request' });
  assert.equal(groups.setGames('ana', { id, isOff: true }).gamesOff, true);
  assert.deepEqual(groups.askPrediction('ben', { id, question: 'Q?', options: ['A', 'B'], closesAt: clock.now + hour }), { problem: 'games-off' });
  assert.deepEqual(groups.askPrediction('ben', { id, question: 'Q?', options: ['A'], closesAt: clock.now + hour }), { problem: 'games-off' });
  groups.setGames('ana', { id, isOff: false });
  assert.deepEqual(groups.askPrediction('ben', { id, question: 'Q?', options: ['A'], closesAt: clock.now + hour }), { problem: 'request' }, 'two answers at least');
  assert.deepEqual(groups.predictions('zed', { id }), { problem: 'gone' }, 'members only');
});
