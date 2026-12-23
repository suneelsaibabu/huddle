import test from 'node:test';
import assert from 'node:assert/strict';
import { ChatSession } from '../src/core/session.ts';
import { demoHistory } from '../src/core/demoFriend.ts';
import { localTransport } from '../src/core/transport.ts';
import { huddleAssistant } from '../src/core/assistant.ts';
import { AirlineChat } from '../src/core/airline.ts';
import { isNo, isYes } from '../src/core/business.ts';
import { languages, translate } from '../src/core/language.ts';
import { pastIn, recallIn, type RecallChat } from '../src/core/recall.ts';
import { ShopChat, shops } from '../src/core/shops.ts';
import { readable, spokenBody } from '../src/core/spoken.ts';
import { Talk } from '../src/core/talk.ts';

const tick = () => new Promise((done) => setTimeout(done, 5));

/** A talk whose microphone "hears" what the test says, and whose voice waits to be told it's done. */
function rehearse(send: (text: string) => void, news: () => string) {
  let ear: { heard: (text: string) => void; done: (problem?: string) => void } | undefined;
  let finish: (() => void) | undefined;
  const said: string[] = [];
  const log = { overlaps: 0, ended: 0 };
  const talk = new Talk({
    ears: (events) => { ear = events; if (finish) log.overlaps++; return { stop: () => { ear = undefined; events.done(); }, cancel: () => { ear = undefined; } }; },
    mouth: { speak: (text) => { said.push(text); if (ear) log.overlaps++; return new Promise((done) => { finish = () => { finish = undefined; done(); }; }); }, stop: () => finish?.() },
    partner: { send: async (text) => send(text), news }, changed: () => {}, ended: () => { log.ended++; },
  });
  return { talk, said, log, isListening: () => !!ear, spoken: async () => { finish?.(); await tick(); }, say: async (text: string) => { const now = ear!; now.heard(text); ear = undefined; now.done(); await tick(); }, silence: async (problem?: string) => { const now = ear!; ear = undefined; now.done(problem); await tick(); } };
}

test('a whole food order by voice, from "do you have" to the pickup number', async () => {
  const now = new Date(2026, 11, 23, 12);
  const chat = new ShopChat(shops.find((shop) => shop.id === 'drive')!, { language: 'en', changed: () => {}, now: () => now });
  let from = chat.messages.length;
  const news = () => { const words = chat.messages.slice(from).filter((message) => message.from !== 'me').map((message) => spokenBody(chat, message.body, 'en')); from = chat.messages.length; return readable(words.join(' ')); };
  const { talk, said, log, spoken, say } = rehearse((text) => chat.ask(text, 'en'), news);
  talk.start('Hi');
  await spoken();
  const turn = async (text: string) => { await say(text); await spoken(); return said[said.length - 1]; };
  assert.match(await turn('do they have grilled chicken?'), /Which location.*Riverside, 0.8 mi/);
  assert.match(await turn('the nearest one'), /Riverside has Grilled chicken wrap, \$8\. Want me to add it/);
  assert.equal(chat.basket.length, 0, 'asking adds nothing');
  assert.match(await turn('yes please'), /1 Grilled chicken wrap\. That’s \$8\. It goes on your test card\. Shall I place the order\?/);
  assert.match(await turn('and a coffee'), /1 Coffee\. That’s \$10/);
  assert.equal(chat.orders.length, 0);
  assert.match(await turn('yes, place the order'), new RegExp(`pickup number is ${chat.orders[0]?.pickup?.number ?? '\\d+'}`));
  assert.equal(chat.orders[0].item.price, 10);
  await turn('yes');
  assert.equal(chat.orders.length, 1, 'a second yes orders nothing');
  assert.match(await turn('where is my order?'), /ready about 12:12 PM/);
  assert.match(await turn('do you have pizza?'), /can’t find that on the menu/);
  await say('bye');
  assert.deepEqual([log.ended, log.overlaps], [1, 0], 'it never listens to its own voice');
});

test('talking can be interrupted, pauses when it’s quiet, and says what changes on screen', async () => {
  let news = '';
  const { talk, said, isListening, spoken, say, silence } = rehearse(() => { news = 'A long answer.'; }, () => { const text = news; news = ''; return text; });
  talk.start('Hi');
  assert.ok(!isListening());
  talk.tap();
  assert.ok(isListening(), 'a tap interrupts');
  await say('hello');
  assert.deepEqual([talk.state, said[1]], ['speaking', 'A long answer.']);
  await spoken();
  news = 'Your order is ready.';
  talk.notice();
  assert.deepEqual([talk.state, said[2], isListening()], ['speaking', 'Your order is ready.', false]);
  await spoken();
  await silence('nothing heard');
  assert.equal(talk.state, 'listening');
  await silence('nothing heard');
  assert.deepEqual([talk.state, talk.problem, isListening()], ['paused', 'nothing heard', false]);
  talk.tap();
  assert.ok(isListening());
  talk.end();
  assert.ok(!isListening(), 'the microphone goes off');
  await tick();
  assert.ok(!isListening());
});

test('only a plain yes says yes, and only to the newest offer', () => {
  for (const text of ['yes', 'Yes please', 'ok go ahead', 'yeah, place it', 'sí', 'అవును', 'हाँ']) assert.ok(isYes(text), text);
  for (const text of ['yes but add fries', 'yesterday', 'no', 'is it ok for kids', 'yes, no onions', 'please']) assert.ok(!isYes(text), text);
  assert.ok(isNo('no thanks') && !isNo('no onions'));
  const chat = new AirlineChat({ language: 'en', changed: () => {}, now: () => new Date(2026, 11, 23, 10) });
  chat.ask('Flights to Dallas Friday', 'en');
  chat.ask('the second one', 'en');
  assert.equal(chat.quotes.length, 1);
  assert.equal(new Date(chat.quotes[0].flight.departsAt).getHours(), 12);
  chat.ask('what about Denver?', 'en');
  chat.ask('yes', 'en');
  assert.equal(chat.bookings.length, 1, 'the offer is no longer the last thing shown');
});

test('past chats are found by friend, day and words', () => {
  const now = new Date(2026, 11, 23, 12);
  const at = (...day: [number, number, number]) => new Date(...day, 18).getTime();
  const chats: RecallChat[] = [
    { id: 'a', name: 'Alex', me: 'me', messages: [{ sender: 'alex', sentAt: at(2025, 11, 23), text: 'Beach house booked' }, { sender: 'alex', sentAt: at(2026, 11, 22), text: 'Bring dessert to the party' }, { sender: 'me', sentAt: at(2026, 11, 22) + 1, text: 'Lemon cake it is' }] },
    { id: 'm', name: 'Maya', me: 'me', messages: [{ sender: 'maya', sentAt: at(2026, 11, 18), text: 'Dinner on Sunday?' }] },
  ];
  const ask = (text: string, openID?: string) => recallIn(text, chats, now, 'en', openID);
  const found = (text: string, openID?: string) => ask(text, openID)?.lines.map((line) => line.text);
  assert.deepEqual(found('What did I talk about with Alex yesterday?'), ['Bring dessert to the party', 'Lemon cake it is']);
  assert.deepEqual(found('what did Alex say on December 23, 2025'), ['Beach house booked']);
  assert.deepEqual(found('what was my conversation with Alex last year'), ['Beach house booked']);
  assert.deepEqual(found('what did we say about the beach?', 'a'), ['Beach house booked']);
  assert.deepEqual(found('who did I talk to on Friday and what did they say'), ['Dinner on Sunday?']);
  assert.match(ask('what did Alex say on December 10')!.text, /no messages with Alex then\. The closest day you talked was Tuesday, December 22, 2026/);
  assert.match(ask('what did Maya say about the hotel?')!.text, /nothing about that/);
  assert.match(ask('What did Alex say yesterday?')!.text, /^With Alex on Tuesday, December 22, 2026:\n• Alex: Bring dessert[^]*• You: Lemon cake it is$/);
  for (const text of ['where’s my chat with Alex?', 'what is the capital of France', 'order dinner', 'tell Alex I said hi', 'did they say it would rain']) assert.equal(ask(text), undefined, text);
  assert.equal(pastIn('on the 5th of March', now)?.from, new Date(2026, 2, 5).getTime());
  assert.equal(pastIn('12/20/2025', now)?.from, new Date(2025, 11, 20).getTime());
  assert.equal(pastIn('3 days ago', now)?.from, new Date(2026, 11, 20).getTime());
  for (const { id } of languages) assert.equal(recallIn(translate(id, 'What did Alex say yesterday?'), chats, now, id)?.lines.length, 2, id);
});

test('answers are read without bullets and doubled stops', () => {
  assert.equal(readable('With Alex on Tuesday:\n• Alex: Can you come?\n• You: Sure\nBye'), 'With Alex on Tuesday: Alex: Can you come? You: Sure. Bye');
});

test('asking about a past chat shows only the asker, and an old chat isn’t unread', async () => {
  const session = new ChatSession({
    id: 'demo', me: 'me', myName: 'Sam', isDemo: false, changed: () => {}, transport: localTransport(demoHistory('me', 'Sam')),
    settings: { assistant: () => huddleAssistant, readsChats: true, privateIdeas: false, recall: async (_question, _language, chatID) => `From ${chatID}` },
  });
  await tick();
  assert.equal(session.unread, 1);
  const count = session.room.messages.length;
  session.setDraft('What did we talk about yesterday?');
  await session.askPrivately();
  assert.deepEqual([session.panel.answer, session.room.messages.length], ['From demo', count]);
  session.stop();
});
