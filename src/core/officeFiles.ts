// Turns Word, Excel, CSV and text files into a shared doc, and a shared doc back into a file.
// Only the words and cell values come across: fonts, pictures, formulas and other sheets stay behind.
import { columnName, docLimits, tidyContent, type DocContent } from './docs.ts';
import { readZip, utf8Decode, utf8Encode, writeZip } from './zip.ts';

/** The kinds of file a person can send. */
export const fileTypes = [
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'text/csv', 'text/comma-separated-values', 'text/plain', 'text/markdown',
];

export const unsupportedFile = 'Huddle opens Word (.docx), Excel (.xlsx), CSV and text files. Older .doc and .xls files need saving in the newer format first.';

const entities: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
export const unescapeXML = (text: string) => text.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (whole, name: string) => {
  if (name[0] !== '#') return entities[name] ?? whole;
  const code = name[1] === 'x' || name[1] === 'X' ? parseInt(name.slice(2), 16) : parseInt(name.slice(1), 10);
  return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : whole;
});
export const escapeXML = (text: string) =>
  // Characters Word and Excel refuse in XML are dropped.
  text.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const titleFrom = (fileName: string) => fileName.replace(/\.[^.]+$/, '').trim() || 'Untitled';

/** The text of each paragraph in a Word file. */
function readDocx(files: Map<string, Uint8Array>): string[][] {
  const xml = files.get('word/document.xml');
  if (!xml) throw new Error('This Word file has no text Huddle can read.');
  const body = utf8Decode(xml);
  const lines: string[] = [];
  for (const [paragraph] of body.matchAll(/<w:p(?:\s[^>]*)?\/>|<w:p(?:\s[^>]*)?>[\s\S]*?<\/w:p>/g)) {
    let text = '';
    for (const [, run, empty] of paragraph.matchAll(/<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>|<w:(tab|br|cr)\b[^>]*\/>/g)) {
      text += run !== undefined ? unescapeXML(run) : empty === 'tab' ? '\t' : ' ';
    }
    lines.push(text);
  }
  while (lines.length && !lines[lines.length - 1].trim()) lines.pop();
  while (lines.length && !lines[0].trim()) lines.shift();
  return lines.map((line) => [line]);
}

/** Column letters to a number: A is 0, AA is 26. */
const columnIndex = (letters: string) => [...letters.toUpperCase()].reduce((sum, letter) => sum * 26 + letter.charCodeAt(0) - 64, 0) - 1;

/** The values on the first sheet of an Excel file. */
function readXlsx(files: Map<string, Uint8Array>): string[][] {
  const text = (name: string) => { const file = files.get(name); return file ? utf8Decode(file) : ''; };
  const shared = [...text('xl/sharedStrings.xml').matchAll(/<si>([\s\S]*?)<\/si>/g)].map(([, item]) =>
    [...item.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map(([, part]) => unescapeXML(part)).join(''));
  // The first sheet in the workbook, which isn't always sheet1.xml.
  const firstID = /<sheet\b[^>]*\br:id="([^"]+)"/.exec(text('xl/workbook.xml'))?.[1];
  const target = [...text('xl/_rels/workbook.xml.rels').matchAll(/<Relationship\b[^>]*>/g)]
    .map(([tag]) => ({ id: /\bId="([^"]+)"/.exec(tag)?.[1], target: /\bTarget="([^"]+)"/.exec(tag)?.[1] }))
    .find((item) => item.id === firstID)?.target;
  const sheetName = target ? (target.startsWith('/') ? target.slice(1) : `xl/${target.replace(/^\.\//, '')}`) : 'xl/worksheets/sheet1.xml';
  const sheet = text(sheetName) || text('xl/worksheets/sheet1.xml');
  if (!sheet) throw new Error('This Excel file has no sheet Huddle can read.');
  const rows: string[][] = [];
  for (const [, attributes, inner = ''] of sheet.matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
    const place = /\br="([A-Z]+)(\d+)"/.exec(attributes);
    if (!place) continue;
    const [row, column] = [Number(place[2]) - 1, columnIndex(place[1])];
    if (row >= docLimits.rows || column >= docLimits.columns) continue;
    const type = /\bt="(\w+)"/.exec(attributes)?.[1];
    const raw = /<v>([\s\S]*?)<\/v>/.exec(inner)?.[1];
    const value = type === 's' ? shared[Number(raw)] ?? ''
      : type === 'inlineStr' ? [...inner.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map(([, part]) => unescapeXML(part)).join('')
        : type === 'b' ? (raw === '1' ? 'TRUE' : 'FALSE') : unescapeXML(raw ?? '');
    while (rows.length <= row) rows.push([]);
    while (rows[row].length < column) rows[row].push('');
    rows[row][column] = value;
  }
  return rows;
}

/** Reads CSV, with quoted values that can hold commas, quotes and new lines. */
export function readCSV(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [], cell = '', isQuoted = false;
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (isQuoted) {
      if (char === '"' && text[i + 1] === '"') { cell += '"'; i++; } else if (char === '"') isQuoted = false; else cell += char;
    } else if (char === '"' && !cell) isQuoted = true;
    else if (char === ',') { row.push(cell); cell = ''; } else if (char === '\n' || char === '\r') {
      if (char === '\r' && text[i + 1] === '\n') i++;
      row.push(cell); rows.push(row); row = []; cell = '';
    } else cell += char;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

export const toCSV = (rows: string[][]) =>
  rows.map((row) => row.map((cell) => (/[",\n\r]/.test(cell) ? `"${cell.replace(/"/g, '""')}"` : cell)).join(',')).join('\r\n');

const isZip = (bytes: Uint8Array) => bytes[0] === 0x50 && bytes[1] === 0x4b;

/** A file someone picked, as a doc to share. Throws a message for the person if it can't be read. */
export function contentFromFile(fileName: string, bytes: Uint8Array): DocContent {
  const extension = /\.([^.]+)$/.exec(fileName)?.[1]?.toLowerCase() ?? '';
  const title = titleFrom(fileName);
  let content: DocContent | undefined;
  if (extension === 'docx' || extension === 'xlsx') {
    if (!isZip(bytes)) throw new Error('This file is broken or isn’t really a Word or Excel file.');
    const files = readZip(bytes, (name) => /^(word\/document\.xml|xl\/(sharedStrings|workbook)\.xml|xl\/_rels\/workbook\.xml\.rels|xl\/worksheets\/[^/]+\.xml)$/.test(name));
    content = extension === 'docx' ? tidyContent({ kind: 'doc', title, rows: readDocx(files) }) : tidyContent({ kind: 'sheet', title, rows: readXlsx(files) });
  } else if (extension === 'csv') content = tidyContent({ kind: 'sheet', title, rows: readCSV(utf8Decode(bytes)) });
  else if (extension === 'txt' || extension === 'md') content = tidyContent({ kind: 'doc', title, rows: utf8Decode(bytes).split(/\r?\n/).map((line) => [line]) });
  else throw new Error(unsupportedFile);
  if (!content) throw new Error('This file has no text Huddle can read.');
  return content;
}

const contentTypes = (parts: string) => `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>${parts}</Types>`;
const rootRels = (target: string) => `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="${target}"/></Relationships>`;

/** A Word file with one paragraph for each line. */
export function toDocx(lines: string[]): Uint8Array {
  const paragraphs = lines.map((line) => `<w:p>${line ? line.split('\t').map((part, index) => `${index ? '<w:r><w:tab/></w:r>' : ''}<w:r><w:t xml:space="preserve">${escapeXML(part)}</w:t></w:r>`).join('') : ''}</w:p>`).join('');
  const document = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${paragraphs}<w:sectPr/></w:body></w:document>`;
  return writeZip([
    ['[Content_Types].xml', utf8Encode(contentTypes('<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>'))],
    ['_rels/.rels', utf8Encode(rootRels('word/document.xml'))],
    ['word/document.xml', utf8Encode(document)],
  ]);
}

/** An Excel file with one sheet. Numbers stay numbers, so Excel can add them up. */
export function toXlsx(rows: string[][], sheetName = 'Sheet1'): Uint8Array {
  const cells = rows.map((row, r) => `<row r="${r + 1}">${row.map((cell, c) => {
    const at = `${columnName(c)}${r + 1}`;
    if (!cell) return '';
    return /^-?\d+(\.\d+)?$/.test(cell.trim()) ? `<c r="${at}"><v>${cell.trim()}</v></c>` : `<c r="${at}" t="inlineStr"><is><t xml:space="preserve">${escapeXML(cell)}</t></is></c>`;
  }).join('')}</row>`).join('');
  const name = escapeXML(sheetName.replace(/[\\/?*[\]:]/g, ' ').slice(0, 31).trim() || 'Sheet1');
  return writeZip([
    ['[Content_Types].xml', utf8Encode(contentTypes('<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'))],
    ['_rels/.rels', utf8Encode(rootRels('xl/workbook.xml'))],
    ['xl/workbook.xml', utf8Encode(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="${name}" sheetId="1" r:id="rId1"/></sheets></workbook>`)],
    ['xl/_rels/workbook.xml.rels', utf8Encode(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>`)],
    ['xl/worksheets/sheet1.xml', utf8Encode(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${cells}</sheetData></worksheet>`)],
  ]);
}

/** The file to save or open elsewhere, named after the doc. */
export function fileFor(content: DocContent): { name: string; bytes: Uint8Array; mimeType: string } {
  const base = content.title.replace(/[\\/:*?"<>|]/g, ' ').trim() || 'Untitled';
  return content.kind === 'doc'
    ? { name: `${base}.docx`, bytes: toDocx(content.rows.map((row) => row[0] ?? '')), mimeType: fileTypes[0] }
    : { name: `${base}.xlsx`, bytes: toXlsx(content.rows, content.title), mimeType: fileTypes[1] };
}
