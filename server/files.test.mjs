import test from 'node:test';
import assert from 'node:assert/strict';
import { makeFiles } from './files.mjs';

test('private chat documents: any document up to 3 MB, never apps, opened by id', () => {
  const files = makeFiles();
  const data = Buffer.from('boarding pass').toString('base64');
  const { file } = files.put('ana', { name: 'Boarding pass.pkpass', data });
  assert.match(file.fileID, /^[a-f0-9]{24}$/);
  assert.equal(files.get('ben', { fileID: file.fileID }).data, data);
  assert.deepEqual(files.put('ana', { name: 'tool.exe', data }), { problem: 'request' });
  assert.deepEqual(files.put('ana', { name: 'big.pdf', data: 'A'.repeat(4_100_000) }), { problem: 'too-big' });
  assert.deepEqual(files.get('ben', { fileID: '0'.repeat(24) }), { problem: 'gone' });
});
