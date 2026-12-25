// The small part of markdown AI answers use: bullet lists, numbered steps, headings, tables and code.
export type Block =
  | { kind: 'text'; text: string } | { kind: 'heading'; text: string }
  | { kind: 'bullet'; text: string; depth: number } | { kind: 'step'; number: string; text: string }
  | { kind: 'table'; rows: string[][] } | { kind: 'code'; text: string; language?: string } | { kind: 'gap' };

/** An answer's lines, grouped into blocks to show. */
export function blocksOf(text: string): Block[] {
  const blocks: Block[] = [];
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    const fence = line.match(/^\s*```\s*([\w+#.-]*)\s*$/);
    if (fence) {
      const code: string[] = [];
      for (i++; i < lines.length && !/^\s*```\s*$/.test(lines[i]!); i++) code.push(lines[i]!);
      blocks.push({ kind: 'code', text: code.join('\n'), ...(fence[1] && { language: fence[1] }) });
      continue;
    }
    if (/^\s*\|.*\|\s*$/.test(line)) {
      const rows: string[][] = [];
      for (; i < lines.length && /^\s*\|.*\|\s*$/.test(lines[i]!); i++) {
        const cells = lines[i]!.trim().slice(1, -1).split('|').map((cell) => cell.trim());
        if (!cells.every((cell) => /^:?-{2,}:?$/.test(cell))) rows.push(cells);
      }
      i--;
      if (rows.length) blocks.push({ kind: 'table', rows });
      continue;
    }
    const heading = line.match(/^\s*#{1,4}\s+(.+)$/);
    const bullet = line.match(/^(\s*)[-*•]\s+(.+)$/);
    const step = line.match(/^\s*(\d{1,3})[.)]\s+(.+)$/);
    if (heading) blocks.push({ kind: 'heading', text: heading[1]! });
    else if (bullet) blocks.push({ kind: 'bullet', text: bullet[2]!, depth: bullet[1]!.length >= 2 ? 1 : 0 });
    else if (step) blocks.push({ kind: 'step', number: step[1]!, text: step[2]! });
    else if (!line.trim()) { if (blocks.length && blocks.at(-1)!.kind !== 'gap') blocks.push({ kind: 'gap' }); }
    else blocks.push({ kind: 'text', text: line.trim() });
  }
  while (blocks.at(-1)?.kind === 'gap') blocks.pop();
  return blocks;
}


/** Whether a message has a list, steps, a table or code, so it's shown in that shape rather than as one long run of words. */
export const hasShape = (text: string) => blocksOf(text).some((block) => block.kind !== 'text' && block.kind !== 'gap');
/** Whether it has a table or code, which need the bubble's full width. */
export const isWide = (text: string) => blocksOf(text).some((block) => block.kind === 'table' || block.kind === 'code');
/** Long messages start folded, with Show all. */
export const isLong = (text: string) => text.length > 700 || text.split('\n').length > 16;

/** One line for the chat list: code shows as Code, a table as Table, and markdown marks are dropped. */
export function plainLine(text: string): string {
  const first = blocksOf(text).find((block) => block.kind !== 'gap');
  if (!first) return '';
  if (first.kind === 'code') return 'Code';
  if (first.kind === 'table') return 'Table';
  return first.text.replace(/\*\*|`/g, '');
}

/** A message split into tables and the words around them, so each can be edited in its own way. */
export type Segment = { kind: 'words'; text: string } | { kind: 'table'; rows: string[][] };
const isTableLine = (line: string) => /^\s*\|.*\|\s*$/.test(line);
const cellsOf = (line: string) => line.trim().slice(1, -1).split('|').map((cell) => cell.trim());

export function segmentsOf(text: string): Segment[] {
  const segments: Segment[] = [];
  for (const line of text.replace(/\r\n/g, '\n').split('\n')) {
    const last = segments.at(-1);
    if (isTableLine(line)) {
      const cells = cellsOf(line);
      if (cells.every((cell) => /^:?-{2,}:?$/.test(cell))) continue;
      if (last?.kind === 'table') last.rows.push(cells); else segments.push({ kind: 'table', rows: [cells] });
    } else if (last?.kind === 'words') last.text += `\n${line}`;
    else segments.push({ kind: 'words', text: line });
  }
  return segments;
}

/** The message again, from its edited parts. A table gets its header line back. */
export function textOf(segments: Segment[]): string {
  return segments.map((segment) => {
    if (segment.kind === 'words') return segment.text;
    const width = Math.max(...segment.rows.map((row) => row.length));
    const line = (row: string[]) => `| ${Array.from({ length: width }, (_, i) => (row[i] ?? '').replace(/\|/g, '/').replace(/\n/g, ' ').trim()).join(' | ')} |`;
    const [head = [], ...rest] = segment.rows;
    return [line(head), `|${' --- |'.repeat(width)}`, ...rest.map(line)].join('\n');
  }).join('\n').trim();
}

/** Each column's width, from its longest words, so every row lines up. */
export function columnWidths(rows: string[][], size: number, most = 220): number[] {
  const width = Math.max(0, ...rows.map((row) => row.length));
  return Array.from({ length: width }, (_, c) => {
    const longest = Math.max(0, ...rows.map((row) => (row[c] ?? '').replace(/\*\*|`/g, '').length));
    return Math.round(Math.min(most, Math.max(80, longest * size * 0.56 + 20)));
  });
}
