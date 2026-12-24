import assert from 'node:assert/strict';
import test from 'node:test';
import { deflateRawSync } from 'node:zlib';
import { huddleAssistant } from '../src/core/assistant.ts';
import { alexID, demoHistory } from '../src/core/demoFriend.ts';
import { docPrompt, docSchema } from '../src/core/docAI.ts';
import {
  applyChanges, blankDoc, cellAt, changesFrom, deleteRow, insertRow, phoneEdit, preview, setCell, sizeLabel, tidyContent, type DocContent,
} from '../src/core/docs.ts';
import { contentFromFile, readCSV, toCSV, toDocx, toXlsx, unsupportedFile } from '../src/core/officeFiles.ts';
import { applyEvent, emptyRoom, envelope, findDoc, type Room, type RoomEvent } from '../src/core/room.ts';
import { ChatSession } from '../src/core/session.ts';
import { localTransport } from '../src/core/transport.ts';
import { crc32, inflate, readZip, utf8Decode, utf8Encode, writeZip } from '../src/core/zip.ts';

const send = (room: Room, sender: string, event: RoomEvent, sentAt?: number) => applyEvent(room, envelope(sender, event, sentAt));
const twoFriends = () => [['ana', 'Ana'], ['ben', 'Ben']].reduce((room, [id, name]) => send(room, id, { type: 'joined', name }), emptyRoom);
const trip: DocContent = { kind: 'doc', title: 'Trip plan', rows: [['Fly Friday'], ['Hotel by the beach'], ['Dinner Saturday']] };
const budget: DocContent = { kind: 'sheet', title: 'Budget', rows: [['Item', 'Amount'], ['Rent', '1200'], ['Food', '300']] };

/** A zip whose files are compressed, as Word and Excel save them. */
function deflatedZip(files: [string, string][]): Uint8Array {
  const parts: Buffer[] = [];
  const central: Buffer[] = [];
  let offset = 0;
  for (const [name, text] of files) {
    const data = Buffer.from(text);
    const packed = deflateRawSync(data);
    const nameBytes = Buffer.from(name);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt16LE(8, 8);
    local.writeUInt32LE(crc32(data), 14); local.writeUInt32LE(packed.length, 18); local.writeUInt32LE(data.length, 22); local.writeUInt16LE(nameBytes.length, 26);
    const entry = Buffer.alloc(46);
    entry.writeUInt32LE(0x02014b50, 0); entry.writeUInt16LE(20, 4); entry.writeUInt16LE(20, 6); entry.writeUInt16LE(8, 10);
    entry.writeUInt32LE(crc32(data), 16); entry.writeUInt32LE(packed.length, 20); entry.writeUInt32LE(data.length, 24); entry.writeUInt16LE(nameBytes.length, 28); entry.writeUInt32LE(offset, 42);
    parts.push(local, nameBytes, packed);
    central.push(entry, nameBytes);
    offset += 30 + nameBytes.length + packed.length;
  }
  const size = central.reduce((sum, part) => sum + part.length, 0);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10); end.writeUInt32LE(size, 12); end.writeUInt32LE(offset, 16);
  return new Uint8Array(Buffer.concat([...parts, ...central, end]));
}

test('zip files unpack exactly, in every kind of block, and broken ones are refused', () => {
  const text = `${'Budget for Friday. '.repeat(400)}తెలుగు हिन्दी ¡Hola! 😀`;
  assert.equal(utf8Decode(inflate(deflateRawSync(Buffer.from(text), { level: 9 }))), text);
  const noisy = Buffer.from(Array.from({ length: 70_000 }, (_, index) => (index * 7919) % 13));
  for (const level of [0, 1, 9]) assert.deepEqual(Buffer.from(inflate(deflateRawSync(noisy, { level }))), noisy, `level ${level}`);
  assert.equal(utf8Decode(utf8Encode(text)), text);
  assert.throws(() => inflate(deflateRawSync(noisy).subarray(0, 40)));
  assert.throws(() => inflate(deflateRawSync(noisy), 1000), /too big/);

  const zip = writeZip([['a.txt', utf8Encode('one')], ['folder/b.txt', utf8Encode('two ✓')]]);
  const files = readZip(zip);
  assert.deepEqual([...files.keys()], ['a.txt', 'folder/b.txt']);
  assert.equal(utf8Decode(files.get('folder/b.txt')!), 'two ✓');
  assert.equal(crc32(utf8Encode('123456789')), 0xcbf43926);
  assert.throws(() => readZip(utf8Encode('not a zip at all')), /isn’t a Word or Excel file/);
});

test('Word files open as lines, and come back out as Word files', () => {
  const lines = ['Trip plan', 'Fly Friday\tmorning', '', 'Hotel <booked> & "paid"', 'Café ✓'];
  assert.deepEqual(contentFromFile('Trip plan.docx', toDocx(lines)), { kind: 'doc', title: 'Trip plan', rows: lines.map((line) => [line]) });

  // As Word saves it: compressed, with runs split up, line breaks, and blank paragraphs at the ends.
  const document = `<?xml version="1.0"?><w:document xmlns:w="x"><w:body><w:p/><w:p><w:pPr><w:pStyle w:val="Title"/></w:pPr><w:r><w:t>Pack</w:t></w:r><w:r><w:t xml:space="preserve">ing list</w:t></w:r></w:p>
<w:p><w:r><w:t>Sunscreen</w:t><w:br/><w:t>&amp; hats</w:t></w:r></w:p><w:tbl><w:tr><w:tc><w:p><w:r><w:t>Table cell</w:t></w:r></w:p></w:tc></w:tr></w:tbl><w:p></w:p><w:sectPr/></w:body></w:document>`;
  const doc = contentFromFile('packing.docx', deflatedZip([['[Content_Types].xml', '<Types/>'], ['word/document.xml', document]]));
  assert.deepEqual(doc.rows, [['Packing list'], ['Sunscreen & hats'], ['Table cell']]);
});

test('Excel files open as cells from the first sheet, and come back out as Excel files', () => {
  assert.deepEqual(contentFromFile('Budget.xlsx', toXlsx(budget.rows)), budget);
  const workbook = '<workbook xmlns:r="r"><sheets><sheet name="Money" sheetId="3" r:id="rId7"/><sheet name="Other" sheetId="1" r:id="rId1"/></sheets></workbook>';
  const rels = '<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/><Relationship Target="worksheets/sheet3.xml" Type="t" Id="rId7"/></Relationships>';
  const shared = '<sst><si><t>Item</t></si><si><r><t>Am</t></r><r><t>ount</t></r></si><si><t>Rent &amp; bills</t></si></sst>';
  const sheet = `<worksheet><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c></row>
<row r="2"><c r="A2" t="s"><v>2</v></c><c r="B2"><v>1200.5</v></c><c r="D2" t="inlineStr"><is><t>note</t></is></c></row>
<row r="4"><c r="A4" t="str"><f>A1&amp;"!"</f><v>Item!</v></c><c r="B4" t="b"><v>1</v></c><c r="C4"/></row></sheetData></worksheet>`;
  const content = contentFromFile('Money.xlsx', deflatedZip([['xl/workbook.xml', workbook], ['xl/_rels/workbook.xml.rels', rels], ['xl/sharedStrings.xml', shared],
    ['xl/worksheets/sheet1.xml', '<worksheet><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>wrong sheet</t></is></c></row></sheetData></worksheet>'], ['xl/worksheets/sheet3.xml', sheet]]));
  assert.deepEqual(content.rows, [['Item', 'Amount'], ['Rent & bills', '1200.5', '', 'note'], [], ['Item!', 'TRUE']]);
});

test('CSV and text files open too, and anything else is explained', () => {
  const rows = [['Name', 'Note'], ['Ana', 'Says "hi", then leaves'], ['Ben', 'Two\nlines']];
  assert.deepEqual(readCSV(toCSV(rows)), rows);
  assert.deepEqual(contentFromFile('people.csv', utf8Encode(`\uFEFF${toCSV(rows)}\r\n`)).rows, rows);
  assert.deepEqual(contentFromFile('notes.txt', utf8Encode('one\r\ntwo')).rows, [['one'], ['two']]);
  assert.throws(() => contentFromFile('old.doc', utf8Encode('x')), (error: Error) => error.message === unsupportedFile);
  assert.throws(() => contentFromFile('fake.xlsx', utf8Encode('hello')), /isn’t really/);
});

test('docs stay within limits that every phone agrees on', () => {
  assert.equal(tidyContent({ kind: 'slides', rows: [] }), undefined);
  const big = tidyContent({ kind: 'sheet', title: `  ${'x'.repeat(200)} `, rows: Array.from({ length: 900 }, () => Array.from({ length: 40 }, () => 'y'.repeat(2000))) })!;
  assert.equal(big.rows.length, 400);
  assert.equal(big.rows[0].length, 26);
  assert.equal(big.rows[0][0].length, 1000);
  assert.equal(big.title.length, 80);
  assert.deepEqual(tidyContent({ kind: 'doc', title: '', rows: [['a', 'b'], 'junk', []] }), { kind: 'doc', title: 'Untitled', rows: [['a'], [''], ['']] });
  assert.deepEqual(blankDoc('sheet').rows, [['Item', 'Amount']]);
  assert.deepEqual(tidyContent({ kind: 'sheet', rows: [['a', '', ''], [], ['', '']] })!.rows, [['a']], 'empty rows and cells at the end go');
  assert.equal(sizeLabel(budget), '3 rows · 2 columns');
  assert.equal(sizeLabel(trip), '3 lines');
  assert.deepEqual(cellAt('b2'), { row: 1, col: 1 });
  assert.equal(cellAt('ZZ9999'), undefined);
});

test('AI on the phone understands plain requests to change a doc', () => {
  const ask = (content: DocContent, text: string) => {
    const edit = phoneEdit(content, text);
    return edit && { summary: edit.summary, rows: applyChanges(content, edit.changes) };
  };
  assert.deepEqual(ask(trip, "Add a line for Friday's budget"), { summary: 'Adds a line at the end', rows: [...trip.rows, ["Friday's budget"]] });
  assert.deepEqual(ask(trip, 'please change line 2 to "Hotel in town"')?.rows?.[1], ['Hotel in town']);
  assert.deepEqual(ask(trip, 'remove line 1')?.rows, trip.rows.slice(1));
  assert.deepEqual(ask(trip, 'delete the line about dinner')?.rows, trip.rows.slice(0, 2));
  assert.deepEqual(ask(trip, 'add Pack sunscreen at the top')?.rows?.[0], ['Pack sunscreen']);
  assert.deepEqual(ask(trip, 'insert Call mom after line 1')?.rows?.[1], ['Call mom']);
  assert.deepEqual(ask(trip, 'replace Friday with Thursday'), { summary: 'Replaces “Friday” with “Thursday” in 1 place', rows: [['Fly Thursday'], ...trip.rows.slice(1)] });
  assert.deepEqual(ask(blankDoc('doc'), 'add Buy milk')?.rows, [['Buy milk']]);

  assert.deepEqual(ask(budget, 'add a row: Friday lunch, 40')?.rows?.[3], ['Friday lunch', '40']);
  assert.deepEqual(ask(budget, 'set B2 to 1300')?.rows?.[1], ['Rent', '1300']);
  assert.deepEqual(ask(budget, 'put 9 in C5')?.rows, [...budget.rows, [], ['', '', '9']]);
  assert.deepEqual(ask(budget, 'change rent to $1,250'), { summary: 'Sets B2 (Rent) to $1,250', rows: [['Item', 'Amount'], ['Rent', '$1,250'], ['Food', '300']] });
  assert.deepEqual(ask(budget, 'add a total'), { summary: 'Adds a total row', rows: [...budget.rows, ['Total', '1500']] });
  const withTotal = { ...budget, rows: [...budget.rows, ['Total', '1500']] };
  assert.deepEqual(ask(withTotal, 'add a row: Snacks, 25')?.rows?.slice(-2), [['Snacks', '25'], ['Total', '1500']], 'the total stays last');
  assert.deepEqual(ask({ ...withTotal, rows: [...budget.rows, ['Gas', '50'], ['Total', '1500']] }, 'add a total')?.rows?.slice(-1), [['Total', '1550']]);

  for (const text of ['what does this say?', 'remove line 9', 'set Q9999 to 1', 'make it sound friendlier']) assert.equal(phoneEdit(budget, text), undefined, text);
});

test('a change made over someone else’s newer one is skipped, not lost', () => {
  const mine = setCell(budget, 1, 1, '1300');
  const theirs = setCell(budget, 1, 1, '1250');
  const after = { ...budget, rows: applyChanges(budget, [theirs])! };
  assert.equal(applyChanges(after, [mine]), undefined);
  // A row that moved because someone added one above it isn't deleted by mistake.
  const shifted = { ...trip, rows: applyChanges(trip, [insertRow(trip, 0, ['New first line'])])! };
  assert.equal(applyChanges(shifted, [deleteRow(trip, 1)]), undefined);
  const shown = preview(budget, [setCell(budget, 2, 1, '350'), insertRow(budget, 3, ['Gas', '50']), deleteRow(budget, 1)]);
  assert.deepEqual(shown.rows.map((row) => [row.mark, ...row.cells]), [['same', 'Item', 'Amount'], ['changed', 'Food', '350'], ['added', 'Gas', '50']]);
  assert.deepEqual(shown.removed, [['Rent', '1200']]);
});

test('what Claude suggests is checked against the doc before anyone sees it', () => {
  const changes = changesFrom(trip, [
    { op: 'insert', row: 3, col: 0, text: '', cells: ['Budget: $400'] },
    { op: 'set', row: 0, col: 4, text: 'Fly Thursday', cells: [] },
    { op: 'delete', row: 42, col: 0, text: '', cells: [] },
    { op: 'delete', row: 1, col: 0, text: '', cells: [] },
  ]);
  assert.equal(changes.length, 3, 'the row that isn’t there is dropped');
  assert.deepEqual(applyChanges(trip, changes), [['Fly Thursday'], ['Dinner Saturday'], ['Budget: $400']]);
  assert.match(docPrompt(budget, 'add a total', 'en'), /B2=1200/);
  assert.deepEqual(Object.keys((docSchema.properties.changes as { items: { properties: object } }).items.properties), ['op', 'row', 'col', 'text', 'cells']);
});

test('a shared doc is the same for both friends, with every edit, and the chat says who changed it', () => {
  let room = send(twoFriends(), 'ana', { type: 'shareDoc', docID: 'doc1', doc: budget, fileName: 'Budget.xlsx' }, 1000);
  assert.deepEqual(room.messages.at(-1)?.body, { kind: 'doc', docID: 'doc1' });
  const shared = findDoc(room, 'doc1')!;
  assert.deepEqual([shared.version, shared.sharedBy, shared.fileName], [1, 'ana', 'Budget.xlsx']);

  room = send(room, 'ben', { type: 'editDoc', docID: 'doc1', changes: [setCell(shared, 1, 1, '1250')] }, 2000);
  room = send(room, 'ben', { type: 'editDoc', docID: 'doc1', changes: [setCell(findDoc(room, 'doc1')!, 2, 1, '320')] }, 3000);
  assert.deepEqual(findDoc(room, 'doc1')!.rows, [['Item', 'Amount'], ['Rent', '1250'], ['Food', '320']]);
  assert.deepEqual([findDoc(room, 'doc1')!.version, findDoc(room, 'doc1')!.updatedBy], [3, 'ben']);
  assert.deepEqual(room.messages.at(-1)?.body, { kind: 'docUpdate', docID: 'doc1', edits: 2 }, 'edits in a row show as one line');
  assert.equal(room.messages.at(-1)?.sentAt, 3000);

  // Ana's change was made on the version before Ben's, so it's skipped and nothing new shows.
  const before = room;
  room = send(room, 'ana', { type: 'editDoc', docID: 'doc1', changes: [setCell(shared, 1, 1, '1100')] });
  assert.equal(room.messages.length, before.messages.length);
  assert.equal(findDoc(room, 'doc1')!.version, 3);

  room = send(room, 'ana', { type: 'editDoc', docID: 'doc1', changes: phoneEdit(findDoc(room, 'doc1')!, 'add a total')!.changes, summary: 'Adds a total row', byAI: true });
  assert.deepEqual(room.messages.at(-1)?.body, { kind: 'docUpdate', docID: 'doc1', edits: 1, summary: 'Adds a total row', byAI: true });
  assert.deepEqual(findDoc(room, 'doc1')!.rows.at(-1), ['Total', '1570']);

  // Strangers, unknown docs, the same ID twice and broken docs change nothing.
  const settled = room;
  for (const [sender, event] of [
    ['eve', { type: 'editDoc', docID: 'doc1', changes: [setCell(budget, 0, 0, 'hacked')] }],
    ['ana', { type: 'editDoc', docID: 'nope', changes: [] }],
    ['ana', { type: 'shareDoc', docID: 'doc1', doc: trip }],
    ['ana', { type: 'shareDoc', docID: 'doc2', doc: { kind: 'video', title: 'x', rows: [] } as unknown as DocContent }],
    ['ana', { type: 'editDoc', docID: 'doc1', changes: Array.from({ length: 101 }, () => setCell(budget, 0, 0, 'x')) }],
  ] as [string, RoomEvent][]) room = send(room, sender, event);
  assert.deepEqual([room.docs, room.messages], [settled.docs, settled.messages]);
});

test('AI’s changes stay on the asker’s phone until they tap Save, and Alex sees the saved version', async () => {
  const session = new ChatSession({
    id: 'demo', me: 'me', myName: 'Me', isDemo: true, transport: localTransport(demoHistory('me', 'Me')),
    settings: { assistant: () => huddleAssistant, readsChats: true, privateIdeas: true }, changed: () => {}, alexDelay: 5,
  });
  const until = async (check: () => boolean) => {
    for (let i = 0; i < 200; i++) { if (check()) return; await new Promise((resolve) => setTimeout(resolve, 10)); }
    assert.fail('timed out');
  };
  assert.ok(await session.shareDoc(budget, 'Budget.xlsx'));
  const docID = session.openDocID!;
  assert.ok(session.openDoc, 'it opens for the sender');
  // Alex opens it and adds a row.
  await until(() => session.openDoc!.version === 2);
  assert.deepEqual(session.openDoc!.rows.at(-1), ['Snacks (Alex)', '25']);
  assert.equal(session.openDoc!.updatedBy, alexID);

  const messages = session.room.messages.length;
  await session.askDoc(docID, 'add a total');
  assert.equal(session.docAsk?.edit?.summary, 'Adds a total row');
  assert.equal(session.room.messages.length, messages, 'nobody else sees it yet');
  assert.equal(session.openDoc!.version, 2);
  assert.deepEqual(session.docAskFit, { fits: 1, of: 1 });
  assert.ok(await session.saveDocAsk());
  assert.deepEqual(session.openDoc!.rows.at(-1), ['Total', '1525']);
  assert.equal(session.docAsk, undefined);
  await until(() => session.room.messages.at(-1)?.sender === alexID);

  // Without Huddle's server, a hard request explains what the phone can do instead.
  await session.askDoc(docID, 'make it sound friendlier');
  assert.match((session.docAsk as unknown as { problem?: string } | undefined)?.problem ?? '', /simple changes/);

  // With the server, Claude's answer is shown the same way, and an earlier question's late answer is ignored.
  const asked: string[] = [];
  const withServer = new ChatSession({
    id: 'demo', me: 'me', myName: 'Me', isDemo: false, transport: localTransport(demoHistory('me', 'Me')),
    settings: {
      assistant: () => huddleAssistant, readsChats: true, privateIdeas: true,
      editDoc: async (content, ask) => { asked.push(ask); return { summary: 'Makes it friendlier', changes: [setCell(content, 0, 0, 'Hi! Fly Friday')] }; },
    },
    changed: () => {},
  });
  await withServer.shareDoc(trip);
  await withServer.askDoc(withServer.openDocID!, 'make it sound friendlier');
  assert.deepEqual(asked, ['make it sound friendlier']);
  assert.equal(withServer.docAsk?.edit?.summary, 'Makes it friendlier');
  withServer.clearDocAsk();
  assert.equal(withServer.openDoc!.rows[0][0], 'Fly Friday', 'discarding changes nothing');
  session.stop();
  withServer.stop();
});
