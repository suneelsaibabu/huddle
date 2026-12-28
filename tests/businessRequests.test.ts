import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AirlineChat } from '../src/core/airline.ts';
import { isFinal } from '../src/core/business.ts';
import { linkWords, mainLinkOf, tidyLink } from '../src/core/pageLinks.ts';

const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));

test('a booking form goes to a person in the chat, who asks if it’s final, and only then confirms it', async () => {
  const chat = new AirlineChat({ language: 'en', changed: () => {}, delay: 5 });
  let confirmed = 0;
  chat.handOffBooking('Booking request HB2345\n2 passengers · Fri\nFrom: Dallas · To: Hyderabad', () => { confirmed++; }, 'en');
  assert.equal(chat.isWithPerson, true);
  assert.match(String((chat.messages.at(-1)!.body as { text: string }).text), /From: Dallas/, 'the person sees every detail');
  await wait(20);
  assert.match((chat.messages.at(-1)!.body as { text: string }).text, /anything you’d like to change, or is this final/);
  assert.equal(chat.messages.at(-1)!.from, 'person');
  chat.ask('Can I add a bag?', 'en');
  await wait(20);
  assert.equal(confirmed, 0, 'a change isn’t a yes');
  chat.ask('No changes, that’s final', 'en');
  await wait(20);
  assert.equal(confirmed, 1);
  assert.match((chat.messages.at(-1)!.body as { text: string }).text, /confirmed it on our side/);
});

test('“final”, “looks good” and “no changes” count as final; a question doesn’t', () => {
  for (const text of ['yes', 'That’s final', 'looks good', 'no changes', 'go ahead and book it']) assert.ok(isFinal(text.replace('’', "'")), text);
  for (const text of ['Can I change the date?', 'What time is it?']) assert.equal(isFinal(text), false, text);
});

test('a business gives its own link for its main page, made a proper https address', () => {
  assert.equal(mainLinkOf.Restaurant, 'menu');
  assert.equal(linkWords[mainLinkOf.Airline].button, 'Book flights');
  assert.equal(tidyLink('thistle.example/menu'), 'https://thistle.example/menu');
  assert.equal(tidyLink('http://shop.example'), 'https://shop.example');
  assert.equal(tidyLink('not a link'), undefined);
  assert.equal(tidyLink('javascript:alert(1)'), undefined);
});
