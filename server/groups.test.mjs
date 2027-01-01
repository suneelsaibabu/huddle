import test from 'node:test';
import assert from 'node:assert/strict';
import { makeGroups, mostMembers } from './groups.mjs';

const made = (over = {}) => makeGroups({ judge: async (text) => (text.includes('scam') ? 'breaks' : 'fine'), ...over });

test('a public group is found and joined; members chat, see names only, and the creator is admin', () => {
  const groups = made();
  const { group } = groups.create('ana', { name: 'Dallas runners', kind: 'Sports and fitness', about: 'Easy runs on weekends', city: 'Dallas', myName: 'Ana' });
  assert.equal(group.role, 'admin');
  assert.equal(groups.find('ben', { query: 'runners' }).groups[0].members, 'new', 'small groups show as new, not a count');
  assert.equal(groups.find('ben', { kind: 'Pets' }).groups.length, 0);
  const joined = groups.join('ben', { id: group.id, myName: 'Ben' });
  assert.equal(joined.group.role, 'member');
  groups.send('ben', { id: group.id, text: 'Hi all!' });
  const { messages } = groups.messages('ana', { id: group.id });
  assert.equal(messages[0].name, 'Ben');
  assert.equal(messages[0].isMine, false);
  assert.equal(JSON.stringify(messages).includes('ben'), false, 'never the phone’s id');
  assert.equal(groups.mine('ana').groups[0].unread, 0, 'read once opened');
  groups.send('ben', { id: group.id, text: 'Sunday 7am?', replyTo: messages[0].id });
  assert.equal(groups.mine('ana').groups[0].unread, 1);
  assert.equal(groups.messages('ana', { id: group.id }).messages[1].reply.name, 'Ben');
  assert.deepEqual(groups.send('cal', { id: group.id, text: 'not a member' }), { problem: 'request' });
});

test('a private group is joined only with its invite, and never shows in search', () => {
  const groups = made();
  const { group } = groups.create('ana', { name: 'Our street', kind: 'Neighbors', isPublic: false, myName: 'Ana' });
  assert.equal(groups.find('ben', { query: 'street' }).groups.length, 0);
  assert.deepEqual(groups.join('ben', { id: group.id }), { problem: 'gone' });
  assert.equal(groups.join('ben', { invite: group.invite.toLowerCase(), myName: 'Ben' }).group.isMember, true);
});

test('admins remove members, delete messages and pass on admin; a group always keeps an admin', () => {
  const groups = made();
  const { group } = groups.create('ana', { name: 'Book club', kind: 'Hobbies', myName: 'Ana' });
  groups.join('ben', { id: group.id, myName: 'Ben' });
  groups.join('cal', { id: group.id, myName: 'Cal' });
  const members = groups.members('ana', { id: group.id }).members;
  const ben = members.find((one) => one.name === 'Ben').code;
  assert.deepEqual(groups.admin('cal', { id: group.id, action: 'remove', member: ben }), { problem: 'request' }, 'only admins');
  groups.admin('ana', { id: group.id, action: 'remove', member: ben });
  assert.deepEqual(groups.join('ben', { id: group.id }), { problem: 'removed' }, 'a removed member can’t just join again');
  const sent = groups.send('cal', { id: group.id, text: 'hello' }).messages[0];
  groups.admin('ana', { id: group.id, action: 'delete', message: sent.id });
  assert.equal(groups.messages('cal', { id: group.id }).messages.length, 0);
  groups.leave('ana', { id: group.id });
  assert.equal(groups.messages('cal', { id: group.id }).group.role, 'admin', 'the next member takes over');
  groups.leave('cal', { id: group.id });
  assert.deepEqual(groups.get('cal', { id: group.id }), { problem: 'gone' }, 'an empty group goes');
});

test('reports: AI hides what breaks the rules; blocking hides someone for you only; limits hold', async () => {
  const groups = made();
  const { group } = groups.create('ana', { name: 'Jobs DFW', kind: 'Jobs and referrals', myName: 'Ana' });
  groups.join('ben', { id: group.id, myName: 'Ben' });
  const scam = groups.send('ben', { id: group.id, text: 'Send $50 for a job, it’s a scam' }).messages.at(-1);
  assert.equal((await groups.report('ana', { id: group.id, message: scam.id })).isHidden, true);
  groups.send('ben', { id: group.id, text: 'Real job at my company' });
  const ben = groups.members('ana', { id: group.id }).members.find((one) => one.name === 'Ben').code;
  groups.choose('ana', { id: group.id, block: ben });
  assert.equal(groups.messages('ana', { id: group.id }).messages.length, 0);
  assert.equal(groups.messages('ben', { id: group.id }).messages.length, 1, 'others still see it');
  for (let i = 0; i < 19; i += 1) groups.send('ben', { id: group.id, text: `m${i}` });
  assert.deepEqual(groups.send('ben', { id: group.id, text: 'too much' }), { problem: 'too-fast' });
  assert.ok(mostMembers === 1000);
});

test('travel groups: trips by day, and a private chat between two members', () => {
  let time = Date.UTC(2027, 0, 10, 12);
  const groups = made({ now: () => time });
  const { group } = groups.create('ana', { name: 'Hyderabad → Dallas', kind: 'Travel companions', myName: 'Ana' });
  groups.join('ben', { id: group.id, myName: 'Ben' });
  assert.deepEqual(groups.postTrip('ben', { id: group.id, day: '2027-01-01', from: 'HYD', to: 'DFW', tag: 'First trip' }), { problem: 'request' }, 'not in the past');
  const { trips } = groups.postTrip('ben', { id: group.id, day: '2027-01-20', from: 'Hyderabad', to: 'Dallas', flight: 'ek 527', text: 'Happy to sit with an elder', tag: 'Happy to help an elder' });
  assert.equal(trips[0].flight, 'EK 527');
  const direct = groups.direct('ana', { id: group.id, member: trips[0].member });
  assert.equal(direct.group.name, 'Ben', 'named for the other person');
  assert.equal(groups.direct('ana', { id: group.id, member: trips[0].member }).group.id, direct.group.id, 'the same chat each time');
  groups.send('ana', { id: direct.group.id, text: 'My mother is on that flight!' });
  assert.equal(groups.mine('ben').groups.find((one) => one.isDirect).unread, 1);
  assert.equal(groups.find('cal', { query: 'private' }).groups.length, 0, 'private chats never show');
  time += 15 * 86_400_000;
  assert.equal(groups.trips('ana', { id: group.id }).trips.length, 0, 'past trips go');
});

test('documents: members share a PDF, the list shows its name, and only members can open it', () => {
  const groups = made();
  const { group } = groups.create('ana', { name: 'Trip to Dallas', kind: 'Travel companions', myName: 'Ana' });
  groups.join('ben', { id: group.id, myName: 'Ben' });
  const data = Buffer.from('%PDF-1.4 flight details').toString('base64');
  const sent = groups.send('ana', { id: group.id, text: '', file: { name: 'EK527 ticket.pdf', data } }).messages.at(-1);
  assert.equal(sent.file.name, 'EK527 ticket.pdf');
  assert.equal(JSON.stringify(sent).includes(data), false, 'the list carries the name, not the file');
  assert.equal(groups.mine('ben').groups[0].last.text, '📄 EK527 ticket.pdf');
  assert.equal(groups.file('ben', { id: group.id, message: sent.id }).data, data);
  assert.deepEqual(groups.file('cal', { id: group.id, message: sent.id }), { problem: 'gone' });
  assert.deepEqual(groups.send('ana', { id: group.id, file: { name: 'run.exe', data } }), { problem: 'request' }, 'no apps or scripts');
  assert.equal(groups.send('ana', { id: group.id, file: { name: 'notes.pages', data } }).messages.at(-1).file.name, 'notes.pages', 'any document');
});

test('message yourself: one chat with only you, the same each time, no one else can see it', async () => {
  const { makeGroups } = await import('./groups.mjs');
  const groups = makeGroups({});
  const first = groups.selfChat('me', 'Sam');
  const again = groups.selfChat('me', 'Sam');
  assert.equal(first.group.id, again.group.id);
  assert.equal(first.group.isSelf, true);
  assert.equal(first.group.members, 1);
  assert.notEqual(groups.selfChat('other', 'Kim').group.id, first.group.id);
  assert.equal(groups.get('other', { id: first.group.id }).problem, 'gone');
});

test('ticks: sent, then delivered once their app checks, then read once they open the chat', () => {
  let at = 1_000_000;
  const groups = made({ now: () => at });
  const { group } = groups.create('ana', { name: 'Two of us', kind: 'Sports and fitness', about: 'x', myName: 'Ana' });
  groups.join('ben', { id: group.id, myName: 'Ben' });
  const mine = () => groups.messages('ana', { id: group.id }).messages.at(-1);
  groups.send('ana', { id: group.id, text: 'Hi' });
  assert.equal(mine().status, 'sent');
  groups.mine('ben');
  assert.equal(mine().status, 'delivered');
  groups.messages('ben', { id: group.id });
  assert.equal(mine().status, 'read');
  assert.equal(groups.messages('ben', { id: group.id }).messages.at(-1).status, undefined, 'only on your own messages');
  groups.privacy('ben', { hidesReads: true });
  groups.send('ana', { id: group.id, text: 'Again' });
  groups.messages('ben', { id: group.id });
  assert.equal(mine().status, 'delivered', 'read ticks off: delivered only');
});

test('edit, unsend, react and hide for me', () => {
  let at = 1_000_000;
  const groups = made({ now: () => at });
  const { group } = groups.create('ana', { name: 'Edits', kind: 'Sports and fitness', about: 'x', myName: 'Ana' });
  groups.join('ben', { id: group.id, myName: 'Ben' });
  const [message] = groups.send('ana', { id: group.id, text: 'Helo' }).messages.slice(-1);
  assert.equal(groups.change('ben', { id: group.id, message: message.id, action: 'edit', text: 'Not mine' }).problem, 'request');
  const edited = groups.change('ana', { id: group.id, message: message.id, action: 'edit', text: 'Hello' }).messages.at(-1);
  assert.deepEqual([edited.text, edited.isEdited], ['Hello', true]);
  const reacted = groups.change('ben', { id: group.id, message: message.id, action: 'react', emoji: '❤️' }).messages.at(-1);
  assert.deepEqual(reacted.reactions, [{ emoji: '❤️', count: 1, isMine: true }]);
  assert.equal(groups.change('ben', { id: group.id, message: message.id, action: 'react', emoji: '❤️' }).messages.at(-1).reactions, undefined, 'again takes it back');
  assert.equal(groups.change('ben', { id: group.id, message: message.id, action: 'react', emoji: 'abc' }).problem, 'request');
  groups.change('ben', { id: group.id, message: message.id, action: 'hide' });
  assert.equal(groups.messages('ben', { id: group.id }).messages.some((one) => one.id === message.id), false, 'hidden for Ben');
  assert.equal(groups.messages('ana', { id: group.id }).messages.some((one) => one.id === message.id), true, 'still there for Ana');
  const gone = groups.change('ana', { id: group.id, message: message.id, action: 'unsend' }).messages.at(-1);
  assert.deepEqual([gone.isUnsent, gone.text], [true, undefined]);
  at += 2 * 86_400_000;
  const [late] = groups.send('ana', { id: group.id, text: 'old' }).messages.slice(-1);
  at += 2 * 86_400_000;
  assert.equal(groups.change('ana', { id: group.id, message: late.id, action: 'edit', text: 'new' }).problem, 'request', 'edits for 24 hours');
});

test('GIFs from GIPHY only, and forwarded messages say so', () => {
  const groups = made();
  const { group } = groups.create('ana', { name: 'Gifs', kind: 'Sports and fitness', about: 'x', myName: 'Ana' });
  const gif = { url: 'https://media1.giphy.com/media/abc/giphy.gif', width: 200, height: 150 };
  assert.deepEqual(groups.send('ana', { id: group.id, gif }).messages.at(-1).gif, gif);
  assert.equal(groups.send('ana', { id: group.id, gif: { ...gif, url: 'https://evil.example/x.gif' } }).problem, 'request');
  assert.equal(groups.send('ana', { id: group.id, text: 'fwd', isForwarded: true }).messages.at(-1).isForwarded, true);
});

test('voice notes: the sound is kept apart and loads on tap', () => {
  const groups = made();
  const { group } = groups.create('ana', { name: 'Voice', kind: 'Sports and fitness', about: 'x', myName: 'Ana' });
  groups.join('ben', { id: group.id, myName: 'Ben' });
  const audio = 'A'.repeat(400);
  const sent = groups.send('ana', { id: group.id, voice: { audio, seconds: 4.2, bars: [0.1, 0.5, 1] } }).messages.at(-1);
  assert.deepEqual(sent.voice, { seconds: 4, bars: [0.1, 0.5, 1] });
  assert.equal(JSON.stringify(sent).includes(audio), false, 'the sound isn’t in the chat list');
  assert.equal(groups.file('ben', { id: group.id, message: sent.id }).data, audio);
  assert.equal(groups.mine('ben').groups[0].last.text, '🎤 Voice message');
  assert.equal(groups.send('ana', { id: group.id, voice: { audio, seconds: 500, bars: [] } }).problem, 'request', 'too long');
  groups.change('ana', { id: group.id, message: sent.id, action: 'unsend' });
  assert.equal(groups.file('ben', { id: group.id, message: sent.id }).problem, 'gone');
});

test('chat AI reads only what the member can see: since they joined, nothing deleted or hidden', () => {
  let at = 1_000_000;
  const groups = made({ now: () => at });
  const { group } = groups.create('ana', { name: 'Trip', kind: 'Sports and fitness', about: 'x', myName: 'Ana' });
  groups.send('ana', { id: group.id, text: 'before Ben joined' });
  at += 1000;
  groups.join('ben', { id: group.id, myName: 'Ben' });
  at += 1000;
  groups.send('ana', { id: group.id, text: 'Friday 7pm?' });
  const [gone] = groups.send('ana', { id: group.id, text: 'oops' }).messages.slice(-1);
  groups.change('ana', { id: group.id, message: gone.id, action: 'unsend' });
  const [mine] = groups.send('ben', { id: group.id, text: 'hidden for me' }).messages.slice(-1);
  groups.change('ben', { id: group.id, message: mine.id, action: 'hide' });
  groups.send('ben', { id: group.id, text: 'Yes!' });
  assert.deepEqual(groups.linesFor('ben', { id: group.id }).lines.map((line) => [line.from, line.text]), [['Ana', 'Friday 7pm?'], ['You', 'Yes!']]);
  assert.equal(groups.linesFor('ana', { id: group.id }).lines.length, 4, 'Ana was there from the start');
  assert.equal(groups.linesFor('ben', { id: group.id }, { from: at + 1 }).lines.length, 0, 'only the asked time');
  assert.equal(groups.linesFor('cal', { id: group.id }), undefined, 'not a member');
});

test('party games: Most likely keeps votes secret, Two truths scores the lie, Whose song? scores owners', () => {
  let at = 10_000_000;
  const groups = made({ now: () => at });
  const { group } = groups.create('ana', { name: 'Gang', kind: 'Sports and fitness', about: 'x', myName: 'Ana' });
  groups.join('ben', { id: group.id, myName: 'Ben' });
  groups.join('cal', { id: group.id, myName: 'Cal' });
  const id = group.id;
  const hour = 3_600_000;
  // Most likely
  let view = groups.startRound('ana', { id, kind: 'likely', question: 'Who marries first?', closesAt: at + hour });
  const likely = view.rounds[0];
  const ben = likely.choices.find((one) => one.name === 'Ben').code;
  groups.playRound('ana', { id, round: likely.id, vote: ben });
  groups.playRound('cal', { id, round: likely.id, vote: ben });
  view = groups.rounds('ben', { id });
  assert.equal(view.rounds[0].results, undefined, 'hidden until everyone votes or it closes');
  assert.equal(view.rounds[0].voted, 2);
  groups.playRound('ben', { id, round: likely.id, vote: ben });
  const done = groups.rounds('ben', { id }).rounds.find((one) => one.kind === 'likely');
  assert.deepEqual(done.results.map((one) => [one.name, one.votes]), [['Ben', 3]]);
  assert.ok(!JSON.stringify(done).includes('cal'), 'no account ids');
  // Two truths and a lie
  const truths = groups.startRound('ben', { id, kind: 'truths', lines: ['I can swim', 'I met a star', 'I hate tea'], lie: 1, closesAt: at + hour }).rounds.find((one) => one.kind === 'truths');
  assert.equal(truths.lie, 1, 'the writer sees their lie');
  assert.equal(groups.rounds('ana', { id }).rounds.find((one) => one.id === truths.id).lie, undefined, 'others don’t');
  assert.equal(groups.playRound('ben', { id, round: truths.id, guess: 1 }).problem, 'request', 'not your own');
  groups.playRound('ana', { id, round: truths.id, guess: 1 });
  groups.playRound('cal', { id, round: truths.id, guess: 0 });
  // Whose song?
  const song = groups.startRound('cal', { id, kind: 'song', addUntil: at + hour, closesAt: at + 2 * hour }).rounds.find((one) => one.kind === 'song');
  for (const [who, title] of [['ana', 'Song A'], ['ben', 'Song B'], ['cal', 'Song C']]) groups.playRound(who, { id, round: song.id, song: { title } });
  assert.equal(groups.playRound('ana', { id, round: song.id, song: { title: 'x', link: 'javascript:alert(1)' } }).problem, 'request');
  at += hour + 1;
  const guessing = groups.rounds('ana', { id }).rounds.find((one) => one.id === song.id);
  assert.equal(guessing.phase, 'guessing');
  assert.ok(guessing.songs.every((one) => !one.owner), 'owners hidden while guessing');
  const songB = guessing.songs.find((one) => one.title === 'Song B');
  const benCode = guessing.choices.find((one) => one.name === 'Ben').code;
  groups.playRound('ana', { id, round: song.id, song: songB.id, owner: benCode });
  at += hour;
  const board = groups.predictions('ana', { id }).board;
  assert.deepEqual(board.map((row) => [row.name, row.points]), [['Ana', 2]], 'one for the lie, one for the song');
  const over = groups.rounds('ana', { id }).rounds.find((one) => one.id === song.id);
  assert.equal(over.songs.find((one) => one.title === 'Song B').owner.name, 'Ben');
  groups.rounds('ben', { id });
  assert.deepEqual(groups.predictions('ana', { id }).board.map((row) => row.points), [2], 'points given once');
});

test('your own picture: the people you chat with see it, in the chat and the member list, until you remove it', () => {
  const groups = made();
  const { group } = groups.create('ana', { name: 'Trip', kind: 'Travel companions', myName: 'Ana' });
  groups.join('ben', { id: group.id, myName: 'Ben' });
  const ben = groups.members('ana', { id: group.id }).members.find((one) => one.name === 'Ben');
  groups.direct('ana', { id: group.id, member: ben.code });
  assert.deepEqual(groups.setPhoto('ben', { picture: 'not a picture' }), { problem: 'request' });
  assert.deepEqual(groups.setPhoto('ben', { picture: '/9j/abc=' }), { ok: true });
  assert.equal(groups.mine('ana').groups.find((one) => one.isDirect).photo, '/9j/abc=');
  assert.equal(groups.members('ana', { id: group.id }).members.find((one) => one.name === 'Ben').photo, '/9j/abc=');
  groups.setPhoto('ben', { picture: null });
  assert.equal(groups.mine('ana').groups.find((one) => one.isDirect).photo, undefined);
});

test('an open chat asking again gets only "same" until something changes', () => {
  const groups = made();
  const { group } = groups.create('ana', { name: 'Runners', kind: 'Sports and fitness', about: 'Runs', city: 'Dallas', myName: 'Ana' });
  groups.send('ana', { id: group.id, text: 'Hi' });
  const first = groups.messages('ana', { id: group.id });
  assert.ok(first.version && first.messages.length);
  assert.deepEqual(groups.messages('ana', { id: group.id, known: first.version }), { same: true, version: first.version });
  groups.send('ana', { id: group.id, text: 'Again' });
  const next = groups.messages('ana', { id: group.id, known: first.version });
  assert.notEqual(next.version, first.version);
  assert.equal(next.messages.at(-1).text, 'Again');
});
