// Docs and sheets shared in a chat. Everyone in the chat sees and edits the same version.
// A doc is a list of lines; a sheet is rows of cells. Both are kept as rows, a doc with one cell in each.
// Changes from AI are only a preview on the asker's phone until they tap Save.

export type DocKind = 'doc' | 'sheet';
export type DocContent = { kind: DocKind; title: string; rows: string[][] };
export type SharedDoc = DocContent & {
  id: string; sharedBy: string; version: number; updatedBy: string; updatedAt: number;
  /** The name of the file it came from, if it came from one. */
  fileName?: string;
};

/** One change. `before` is what the person saw, so a change made over someone else's newer one is skipped, not lost. */
export type DocChange =
  | { op: 'set'; row: number; col: number; text: string; before: string }
  | { op: 'insert'; row: number; cells: string[] }
  | { op: 'delete'; row: number; before: string[] };

/** What AI suggests, with a plain summary of it. */
export type DocEdit = { changes: DocChange[]; summary: string };

export const docLimits = { rows: 400, columns: 26, cell: 1000, title: 80, changes: 100 };

const tidyCell = (text: unknown) => (typeof text === 'string' ? text.replace(/\r\n?/g, '\n').slice(0, docLimits.cell) : '');
export const tidyTitle = (title: unknown) => (typeof title === 'string' ? title.replace(/\s+/g, ' ').trim().slice(0, docLimits.title) : '') || 'Untitled';

/** Keeps a doc within the limits every phone agrees on. Nothing if it isn't a doc at all. */
export function tidyContent(content: { kind?: unknown; title?: unknown; rows?: unknown }): DocContent | undefined {
  if ((content.kind !== 'doc' && content.kind !== 'sheet') || !Array.isArray(content.rows)) return undefined;
  const width = content.kind === 'doc' ? 1 : docLimits.columns;
  const rows = content.rows.slice(0, docLimits.rows).map((row) => (Array.isArray(row) ? row.slice(0, width).map(tidyCell) : []));
  if (content.kind === 'doc') for (const row of rows) if (!row.length) row.push('');
  // Empty cells at the ends of rows don't show, so they aren't kept.
  if (content.kind === 'sheet') {
    for (const row of rows) while (row.length && !row[row.length - 1]) row.pop();
    while (rows.length > 1 && !rows[rows.length - 1].length) rows.pop();
  }
  return { kind: content.kind, title: tidyTitle(content.title), rows: rows.length ? rows : [content.kind === 'doc' ? [''] : []] };
}

export const blankDoc = (kind: DocKind, title?: string): DocContent => tidyContent({
  kind, title: title || (kind === 'doc' ? 'New doc' : 'New sheet'),
  rows: kind === 'doc' ? [['']] : [['Item', 'Amount']],
})!;

/** How many columns a sheet shows. */
export const widthOf = (rows: string[][]) => Math.max(1, ...rows.map((row) => row.length));

/** Column letters, as in Excel: 0 is A, 26 is AA. */
export const columnName = (index: number): string => (index >= 26 ? columnName(Math.floor(index / 26) - 1) : '') + String.fromCharCode(65 + (index % 26));
export const cellName = (row: number, col: number) => `${columnName(col)}${row + 1}`;

/** "B2" to its row and column, counted from 0. */
export function cellAt(name: string): { row: number; col: number } | undefined {
  const found = /^([A-Z]{1,2})(\d{1,4})$/i.exec(name.trim());
  if (!found) return undefined;
  const col = [...found[1].toUpperCase()].reduce((sum, letter) => sum * 26 + letter.charCodeAt(0) - 64, 0) - 1;
  const row = Number(found[2]) - 1;
  return row >= 0 && row < docLimits.rows && col < docLimits.columns ? { row, col } : undefined;
}

export type PreviewRow = { cells: string[]; mark: 'same' | 'added' | 'changed'; before?: string[] };
export type Preview = { rows: PreviewRow[]; removed: string[][]; applied: number };

const sameCells = (a: string[], b: string[]) => a.length === b.length && a.every((cell, index) => cell === b[index]);

/** Applies changes in order, marking what changed. A change that no longer fits what's there is skipped. */
export function preview(content: DocContent, changes: DocChange[]): Preview {
  const isDoc = content.kind === 'doc';
  const rows: PreviewRow[] = content.rows.map((cells) => ({ cells: [...cells], mark: 'same' }));
  const removed: string[][] = [];
  let applied = 0;
  for (const change of changes.slice(0, docLimits.changes)) {
    if (change.op === 'set') {
      // A sheet grows to reach a cell below its last row.
      if (!isDoc && change.before === '' && tidyCell(change.text) && Number.isInteger(change.row) && change.row >= rows.length && change.row < docLimits.rows) {
        while (rows.length <= change.row) rows.push({ cells: [], mark: 'added' });
      }
      const target = rows[change.row];
      const col = isDoc ? 0 : change.col;
      if (!target || !Number.isInteger(col) || col < 0 || col >= docLimits.columns || (target.cells[col] ?? '') !== change.before) continue;
      const text = tidyCell(change.text);
      if (text === (target.cells[col] ?? '')) continue;
      if (target.mark === 'same') { target.mark = 'changed'; target.before = [...target.cells]; }
      while (target.cells.length <= col) target.cells.push('');
      target.cells[col] = text;
      if (!isDoc) while (target.cells.length && !target.cells[target.cells.length - 1]) target.cells.pop();
      applied++;
    } else if (change.op === 'insert') {
      if (rows.length >= docLimits.rows || !Number.isInteger(change.row) || !Array.isArray(change.cells)) continue;
      const cells = change.cells.slice(0, isDoc ? 1 : docLimits.columns).map(tidyCell);
      if (isDoc && !cells.length) cells.push('');
      rows.splice(Math.min(Math.max(0, change.row), rows.length), 0, { cells, mark: 'added' });
      applied++;
    } else if (change.op === 'delete') {
      const target = rows[change.row];
      if (!target || !Array.isArray(change.before) || !sameCells(target.cells, change.before)) continue;
      rows.splice(change.row, 1);
      if (target.mark !== 'added') removed.push(target.before ?? target.cells);
      applied++;
    }
  }
  return { rows, removed, applied };
}

/** The rows after the changes, or nothing if none of them fit. */
export function applyChanges(content: DocContent, changes: DocChange[]): string[][] | undefined {
  const { rows, applied } = preview(content, changes);
  if (!applied) return undefined;
  return rows.length ? rows.map((row) => row.cells) : [content.kind === 'doc' ? [''] : []];
}

// The changes a person makes by hand.

export const setCell = (content: DocContent, row: number, col: number, text: string): Extract<DocChange, { op: 'set' }> =>
  ({ op: 'set', row, col: content.kind === 'doc' ? 0 : col, text, before: content.rows[row]?.[content.kind === 'doc' ? 0 : col] ?? '' });
export const insertRow = (content: DocContent, row: number, cells: string[] = ['']): DocChange =>
  ({ op: 'insert', row: Math.min(Math.max(0, row), content.rows.length), cells });
export const deleteRow = (content: DocContent, row: number): DocChange => ({ op: 'delete', row, before: [...(content.rows[row] ?? [])] });

// AI on the phone: simple, clear requests. Anything else goes to Claude when Huddle's server is set up.

const unquote = (text: string) => text.trim().replace(/^["“'‘](.*)["”'’]$/s, '$1').replace(/[.!]+$/, '').trim();
const lineWord = '(?:line|row|paragraph|item|bullet|entry|point)';
const number = (text: string) => {
  const cleaned = text.replace(/[$€£₹,\s]/g, '');
  return /^-?\d+(\.\d+)?$/.test(cleaned) ? Number(cleaned) : undefined;
};

/** Splits "Friday, lunch, 40" into cells for a sheet. */
const cellsFrom = (content: DocContent, text: string) =>
  (content.kind === 'doc' ? [text] : text.split(/\s*[,|;\t]\s*/).filter((cell, index, all) => cell || index < all.length - 1));

/** The first row whose text has these words in it. */
function rowWith(content: DocContent, words: string): number {
  const wanted = words.toLowerCase().replace(/^(the|a|an)\s+/, '');
  return content.rows.findIndex((row) => row.some((cell) => cell.toLowerCase().includes(wanted)));
}

/** "Total" with the sum of each column of numbers, under the rows that have them. */
function totalRow(content: DocContent): string[] | undefined {
  const width = widthOf(content.rows);
  const body = content.rows.filter((row) => !/^total\b/i.test(row[0] ?? ''));
  const cells = Array.from({ length: width }, (_, col) => {
    const values = body.map((row) => number(row[col] ?? '')).filter((value) => value !== undefined) as number[];
    if (col === 0 || !values.length) return '';
    const sum = values.reduce((a, b) => a + b, 0);
    return String(Math.round(sum * 100) / 100);
  });
  if (!cells.some(Boolean)) return undefined;
  cells[0] = 'Total';
  return cells;
}

const rowLabel = (content: DocContent, row: number) => `${content.kind === 'doc' ? 'line' : 'row'} ${row + 1}`;

/** What AI on the phone suggests for a plain request, or nothing if it can't tell. */
export function phoneEdit(content: DocContent, ask: string): DocEdit | undefined {
  const text = ask.trim().replace(/^(?:@ai\b[\s,:]*)?(?:(?:hey|hi)\s+ai[\s,:]*)?(?:can you|could you|please|pls)\s+/i, '').replace(/\s+please[.!]?$/i, '').trim();
  const isSheet = content.kind === 'sheet';
  const count = content.rows.length;
  let found: RegExpExecArray | null;

  // Remove line 3 / remove the line about rent.
  if ((found = new RegExp(`^(?:delete|remove|drop|take out)\\s+(?:the\\s+)?${lineWord}\\s+(?:number\\s+)?(\\d+)\\b`, 'i').exec(text))) {
    const row = Number(found[1]) - 1;
    if (row < 0 || row >= count) return undefined;
    return { changes: [deleteRow(content, row)], summary: `Removes ${rowLabel(content, row)}` };
  }
  if ((found = new RegExp(`^(?:delete|remove|drop|take out)\\s+(?:the\\s+)?${lineWord}s?\\s+(?:about|with|that says|saying|mentioning|for)\\s+(.+)$`, 'i').exec(text))) {
    const row = rowWith(content, unquote(found[1]));
    if (row < 0) return undefined;
    return { changes: [deleteRow(content, row)], summary: `Removes ${rowLabel(content, row)}` };
  }

  // Change line 3 to "...".
  if ((found = new RegExp(`^(?:change|update|replace|edit|set|make|rewrite)\\s+(?:the\\s+)?${lineWord}\\s+(?:number\\s+)?(\\d+)\\s+(?:to say|to read|to|with|so it says|say|says|into|as|:)\\s*(.+)$`, 'is').exec(text))) {
    const row = Number(found[1]) - 1;
    if (row < 0 || row >= count) return undefined;
    const cells = cellsFrom(content, unquote(found[2]));
    const width = isSheet ? Math.max(cells.length, content.rows[row].length) : 1;
    const changes = Array.from({ length: width }, (_, col) => setCell(content, row, col, cells[col] ?? ''))
      .filter((change) => change.op === 'set' && change.text !== change.before);
    return changes.length ? { changes, summary: `Changes ${rowLabel(content, row)}` } : undefined;
  }

  // Set B2 to 40 / put 40 in B2 / clear B2.
  if (isSheet) {
    const setAt = (name: string, value: string): DocEdit | undefined => {
      const at = cellAt(name);
      return at && { changes: [setCell(content, at.row, at.col, unquote(value))], summary: `Sets ${cellName(at.row, at.col)} to ${unquote(value)}` };
    };
    if ((found = /^(?:set|change|update|make|put|edit)\s+(?:cell\s+)?([A-Z]{1,2}\d{1,4})\s+(?:to|=|as|:)?\s*(.+)$/is.exec(text))) return setAt(found[1], found[2]);
    if ((found = /^(?:put|write|enter|type)\s+(.+?)\s+(?:in|into)\s+(?:cell\s+)?([A-Z]{1,2}\d{1,4})$/is.exec(text))) return setAt(found[2], found[1]);
    // Change rent to 1200: the row named Rent gets the new number.
    if ((found = /^(?:change|set|update|make)\s+(?:the\s+)?(.+?)\s+(?:to|=)\s+(.+)$/is.exec(text))) {
      const label = unquote(found[1]).toLowerCase();
      const row = content.rows.findIndex((cells) => (cells[0] ?? '').trim().toLowerCase() === label);
      if (row >= 0) {
        const cells = content.rows[row];
        const numbered = cells.map((cell, col) => (col && number(cell) !== undefined ? col : -1)).filter((col) => col > 0);
        const col = numbered.length ? numbered[numbered.length - 1] : Math.max(1, cells.length - 1);
        const value = unquote(found[2]);
        return { changes: [setCell(content, row, col, value)], summary: `Sets ${cellName(row, col)} (${cells[0]}) to ${value}` };
      }
    }
    if ((found = /^(?:clear|empty|erase)\s+(?:cell\s+)?([A-Z]{1,2}\d{1,4})$/i.exec(text))) {
      const at = cellAt(found[1]);
      return at ? { changes: [setCell(content, at.row, at.col, '')], summary: `Clears ${cellName(at.row, at.col)}` } : undefined;
    }
    if (/^(?:add|put|insert|work out|calculate|show)\s+(?:a\s+|the\s+)?(?:totals?|sum)(?:\s+row)?(?:\s+at the (?:bottom|end))?$/i.test(text)) {
      const total = totalRow(content);
      if (!total) return undefined;
      const existing = content.rows.findIndex((row) => /^total\b/i.test(row[0] ?? ''));
      const changes = existing >= 0 ? [deleteRow(content, existing), insertRow(content, count - 1, total)] : [insertRow(content, count, total)];
      return { changes, summary: existing >= 0 ? 'Updates the total row' : 'Adds a total row' };
    }
  }

  // Replace "draft" with "final".
  if ((found = /^(?:replace|change|swap)\s+(?:the\s+word\s+|every\s+|all\s+)?["“'‘]?(.+?)["”'’]?\s+(?:with|to|for)\s+["“'‘]?(.+?)["”'’]?(?:\s+everywhere)?$/is.exec(text))) {
    const [from, to] = [found[1].trim(), found[2].trim()];
    if (!from || /^(?:line|row|paragraph|cell)\b/i.test(from)) return undefined;
    const pattern = new RegExp(from.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi');
    const changes: DocChange[] = [];
    let places = 0;
    content.rows.forEach((row, r) => row.forEach((cell, c) => {
      const hits = cell.match(pattern)?.length ?? 0;
      if (hits) { places += hits; changes.push(setCell(content, r, c, cell.replace(pattern, to))); }
    }));
    if (!changes.length) return undefined;
    return { changes, summary: `Replaces “${from}” with “${to}” in ${places} ${places === 1 ? 'place' : 'places'}` };
  }

  // Add a line for Friday's budget / add a row: Friday, lunch, 40 / add "..." at the top / after line 2.
  if ((found = new RegExp(`^(?:add|insert|append|write|put|include)\\s+(?:(?:a|an|another|one more|new|a new)\\s+)?(?:${lineWord}s?\\s*)?(?:(?:for|saying|that says|which says|with|about|:|-)\\s*)?(.+?)(?:\\s+(?:at the (top|start|beginning|end|bottom)|(after|before|under|above|below) (?:${lineWord}\\s+)?(\\d+)))?$`, 'is').exec(text))) {
    const words = unquote(found[1].replace(/\s+(?:to|in)\s+(?:the|this)\s+(?:doc|document|sheet|list|file)$/i, ''));
    if (!words) return undefined;
    let row = count;
    let where = 'at the end';
    if (found[2] && /top|start|beginning/i.test(found[2])) { row = isSheet && count > 1 ? 1 : 0; where = 'at the top'; }
    if (found[3] && found[4]) {
      const target = Number(found[4]) - 1;
      if (target < 0 || target >= count) return undefined;
      const isAfter = /after|under|below/i.test(found[3]);
      row = isAfter ? target + 1 : target;
      where = `${isAfter ? 'after' : 'before'} ${rowLabel(content, target)}`;
    }
    // A total row stays last.
    if (isSheet && row === count && /^total\b/i.test(content.rows[count - 1]?.[0] ?? '')) row = count - 1;
    // A doc that's still blank gets its first line filled in.
    if (!isSheet && count === 1 && !content.rows[0][0].trim()) return { changes: [setCell(content, 0, 0, words)], summary: 'Adds the first line' };
    return { changes: [insertRow(content, row, cellsFrom(content, words))], summary: `Adds a ${isSheet ? 'row' : 'line'} ${where}` };
  }
  return undefined;
}

export const phoneEditHelp = 'On the phone, AI makes simple changes. Try “add a line for Friday’s budget”, “change line 3 to …”, “remove line 4”, “replace draft with final”, “set B2 to 40” or “add a total”.';

/** What AI on Huddle's server sends back: changes without `before`, which the phone fills in. */
export type ServerOp = { op: 'set' | 'insert' | 'delete'; row: number; col: number; text: string; cells: string[] };

/** Turns the server's changes into checked ones, against the version the person is looking at. */
export function changesFrom(content: DocContent, ops: ServerOp[]): DocChange[] {
  const working: DocContent = { ...content, rows: content.rows.map((row) => [...row]) };
  const changes: DocChange[] = [];
  for (const op of ops.slice(0, docLimits.changes)) {
    const change = op.op === 'set' ? setCell(working, op.row, op.col, String(op.text ?? ''))
      : op.op === 'insert' ? insertRow(working, op.row, Array.isArray(op.cells) && op.cells.length ? op.cells.map(String) : [String(op.text ?? '')])
        : op.op === 'delete' ? deleteRow(working, op.row) : undefined;
    // Each change is checked against the rows as the earlier changes left them.
    const next = change && applyChanges(working, [change]);
    if (!change || !next) continue;
    changes.push(change);
    working.rows = next;
  }
  return changes;
}

/** A short line for the chat, such as "3 lines" or "4 rows". */
export function sizeLabel(content: DocContent): string {
  const count = content.rows.filter((row) => row.some((cell) => cell.trim())).length;
  if (content.kind === 'doc') return `${count} ${count === 1 ? 'line' : 'lines'}`;
  const width = widthOf(content.rows);
  return `${count} ${count === 1 ? 'row' : 'rows'} · ${width} ${width === 1 ? 'column' : 'columns'}`;
}

/** The text of a doc for AI to read, with line numbers or cell names. */
export function docText(content: DocContent): string {
  if (content.kind === 'doc') return content.rows.map((row, index) => `${index + 1}: ${row[0] ?? ''}`).join('\n');
  return content.rows.map((row, r) => row.map((cell, c) => (cell ? `${cellName(r, c)}=${cell}` : '')).filter(Boolean).join(' | ') || `(row ${r + 1} empty)`).join('\n');
}
