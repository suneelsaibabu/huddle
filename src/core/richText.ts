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

