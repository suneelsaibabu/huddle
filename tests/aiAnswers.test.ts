import assert from 'node:assert/strict';
import test from 'node:test';
import { AIChat, changeAsk } from '../src/core/aiChat.ts';
import type { Assistant, ChatLine } from '../src/core/assistant.ts';
import { blocksOf, hasShape, isWide, plainLine } from '../src/core/richText.ts';

test('answers read as lists, steps, tables and code', () => {
  const blocks = blocksOf('# Bio data\n**Name:** [Your name]\n- Height\n  - in feet\n1. Fill it\n\n| Field | Value |\n|---|---|\n| Age | 28 |\n```python\nprint(1)\n```');
  assert.deepEqual(blocks.map((block) => block.kind), ['heading', 'text', 'bullet', 'bullet', 'step', 'gap', 'table', 'code']);
  assert.deepEqual(blocks[6], { kind: 'table', rows: [['Field', 'Value'], ['Age', '28']] });
  assert.deepEqual(blocks[7], { kind: 'code', text: 'print(1)', language: 'python' });
  assert.equal((blocks[3] as { depth: number }).depth, 1);
});

test('an answer changes in place, with the question and old answer sent along', async () => {
  const asks: { question: string; history: string[] }[] = [];
  const assistant: Assistant = {
    ask: async (question: string, history: ChatLine[]) => { asks.push({ question, history: history.map((line) => line.text) }); return { kind: 'text', text: asks.length === 1 ? 'Name, age' : '- Name\n- Age' }; },
  } as unknown as Assistant;
  const chat = new AIChat({ assistant: () => assistant, language: 'en', canAsk: () => true, answered: () => {}, doChatCommand: () => '' }, () => {});
  await chat.ask('bio data fields');
  await chat.refine(chat.turns[0]!.id, 'As a list');
  assert.equal(chat.turns.length, 1);
  assert.deepEqual(chat.turns[0]!.answer, { kind: 'text', text: '- Name\n- Age' });
  assert.equal(asks[1]!.question, changeAsk('bio data fields', 'As a list'));
  assert.deepEqual(asks[1]!.history, ['bio data fields', 'Name, age']);
  chat.startEdit(chat.turns[0]!.id);
  assert.equal(chat.draft, 'bio data fields');
  await chat.editQuestion(chat.turns[0]!.id, 'bio data for marriage');
  assert.equal(chat.turns.length, 1);
  assert.equal(chat.turns[0]!.question, 'bio data for marriage');
});

test('pasted or shared code and tables keep their shape, and the chat list shows one plain line', () => {
  assert.ok(hasShape('```js\nlet a = 1\n```') && isWide('| a | b |\n| 1 | 2 |'));
  assert.ok(!hasShape('just a normal message'));
  assert.equal(plainLine('```js\nlet a = 1\n```'), 'Code');
  assert.equal(plainLine('**Name:** Ravi'), 'Name: Ravi');
});

test('an invite gives credit once, after the first booking, and never for one\'s own code', async () => {
  const { startReferral, useCode, rewardFirstBooking, referralCreditCents } = await import('../src/core/referral.ts');
  const ana = startReferral('ana'), ben = startReferral('ben');
  assert.match(ana.code, /^HU[A-Z0-9]{6}$/);
  assert.ok('problem' in useCode(ana, ana.code, false));
  assert.ok('problem' in useCode(ben, ana.code, true));
  const invited = useCode(ben, ana.code.toLowerCase(), false);
  assert.ok(!('problem' in invited));
  if ('problem' in invited) return;
  assert.equal(rewardFirstBooking(invited, 0).creditCents, 0);
  const rewarded = rewardFirstBooking(invited, 1);
  assert.equal(rewarded.creditCents, referralCreditCents);
  assert.equal(rewardFirstBooking(rewarded, 2).creditCents, referralCreditCents);
});

test('an @AI answer is a card everyone in the chat sees, with its question', async () => {
  const { applyEvent, emptyRoom, envelope } = await import('../src/core/room.ts');
  let room = applyEvent(emptyRoom, envelope('ana', { type: 'joined', name: 'Ana' }));
  room = applyEvent(room, envelope('ana', { type: 'sharedAnswer', text: '- Biryani\n- Dosa', question: ' dinner ideas ' }));
  assert.deepEqual(room.messages.at(-1)!.body, { kind: 'sharedAnswer', text: '- Biryani\n- Dosa', question: 'dinner ideas' });
});

test('catch-up and translation asks say exactly what to give back', async () => {
  const { catchUpAsk, translateAsk } = await import('../src/core/aiChat.ts');
  assert.match(catchUpAsk(5), /three short lines/);
  assert.match(translateAsk('ela unnav?', 'English'), /only the translation[\s\S]*ela unnav\?/);
});

test('only the sender edits their own words, and everyone sees it marked edited', async () => {
  const { applyEvent, emptyRoom, envelope, editableMs } = await import('../src/core/room.ts');
  const at = Date.UTC(2026, 11, 25, 12);
  let room = applyEvent(applyEvent(emptyRoom, envelope('ana', { type: 'joined', name: 'Ana' }, at)), envelope('ben', { type: 'joined', name: 'Ben' }, at));
  room = applyEvent(room, envelope('ana', { type: 'message', text: 'See you at 7' }, at));
  const id = room.messages.at(-1)!.id;
  room = applyEvent(room, envelope('ben', { type: 'editMessage', messageID: id, text: 'hacked' }, at + 1));
  assert.equal((room.messages.at(-1)!.body as { text: string }).text, 'See you at 7');
  room = applyEvent(room, envelope('ana', { type: 'editMessage', messageID: id, text: 'See you at 8' }, at + 2));
  assert.deepEqual([(room.messages.at(-1)!.body as { text: string }).text, room.messages.at(-1)!.editedAt], ['See you at 8', at + 2]);
  room = applyEvent(room, envelope('ana', { type: 'editMessage', messageID: id, text: 'too late' }, at + editableMs + 1));
  assert.equal((room.messages.at(-1)!.body as { text: string }).text, 'See you at 8');
});

test('a message with a table edits cell by cell and comes back as the same table', async () => {
  const { segmentsOf, textOf, blocksOf, columnWidths } = await import('../src/core/richText.ts');
  const text = 'Sales by month:\n| Month | Sales |\n| --- | --- |\n| Jan | 100 |\n| Feb | 120 |\nTotal is 220';
  const parts = segmentsOf(text);
  assert.deepEqual(parts.map((part) => part.kind), ['words', 'table', 'words']);
  const table = parts[1] as { kind: 'table'; rows: string[][] };
  assert.deepEqual(table.rows, [['Month', 'Sales'], ['Jan', '100'], ['Feb', '120']]);
  table.rows[2]![1] = '1|30';
  const again = blocksOf(textOf(parts)).find((block) => block.kind === 'table') as { rows: string[][] };
  assert.deepEqual(again.rows, [['Month', 'Sales'], ['Jan', '100'], ['Feb', '1/30']]);
  const widths = columnWidths([['Full name', 'x'], ['A much longer place of birth', 'y']], 13);
  assert.ok(widths[0]! > widths[1]! && widths.every((width) => width >= 80 && width <= 220));
});

test('asking AI to make a table or report never opens a restaurant chat', async () => {
  const { businessFor } = await import('../src/core/directory.ts');
  for (const ask of ['create a table formate of sales', 'table of sales by month', 'make a sales report table']) assert.equal(businessFor(ask), undefined, ask);
  for (const ask of ['book a table for 4 tonight', 'reserve a table']) assert.equal(businessFor(ask), 'restaurant', ask);
});

test('read receipts turn the ticks blue only once the friend has seen the message', async () => {
  const { isSeen, applyEvent, emptyRoom, envelope } = await import('../src/core/room.ts');
  const at = 1_800_000_000_000;
  let room = applyEvent(applyEvent(emptyRoom, envelope('ana', { type: 'joined', name: 'Ana' }, at)), envelope('ben', { type: 'joined', name: 'Ben' }, at));
  room = applyEvent(room, envelope('ana', { type: 'message', text: 'Lunch?' }, at + 10));
  room = applyEvent(room, envelope('ana', { type: 'message', text: 'At noon' }, at + 20));
  const [first, second] = room.messages;
  assert.deepEqual([isSeen(room, first!), isSeen(room, second!)], [false, false]);
  // Ana reading her own words doesn't count.
  room = applyEvent(room, envelope('ana', { type: 'read', upTo: at + 20 }, at + 21));
  assert.equal(isSeen(room, second!), false);
  room = applyEvent(room, envelope('ben', { type: 'read', upTo: at + 10 }, at + 15));
  assert.deepEqual([isSeen(room, first!), isSeen(room, second!)], [true, false]);
  // Seen never goes back, nor past when the receipt was sent, and makes no message.
  room = applyEvent(room, envelope('ben', { type: 'read', upTo: at + 5 }, at + 30));
  room = applyEvent(room, envelope('ben', { type: 'read', upTo: at + 99_999 }, at + 25));
  assert.equal(room.readUpTo?.ben, at + 25);
  assert.equal(room.messages.length, 2);
  assert.equal(isSeen(room, second!), true);
});

test('the phone\'s word rules only do things; asking about something is left to AI', async () => {
  const { asksAbout } = await import('../src/core/assistant.ts');
  for (const question of ['review of Kalki movie', 'how was the movie', 'is Dhurandhar worth watching', 'pizza recipe', 'uber fare to the airport', 'who won the game']) assert.ok(asksAbout(question), question);
  for (const question of ['movies tonight', 'order pizza', 'get an Uber to the airport', 'find a dentist near me', 'showtimes for Kalki']) assert.ok(!asksAbout(question), question);
});
