// Word (.docx) and Excel (.xlsx) files are zip folders of XML. This reads and writes them on the phone,
// with no extra library, so it also works in Expo Go and the web preview.

// UTF-8, written out because not every phone's JavaScript has TextDecoder.

export function utf8Encode(text: string): Uint8Array {
  const out: number[] = [];
  for (const char of text) {
    const code = char.codePointAt(0)!;
    if (code < 0x80) out.push(code);
    else if (code < 0x800) out.push(0xc0 | (code >> 6), 0x80 | (code & 63));
    else if (code < 0x10000) out.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 63), 0x80 | (code & 63));
    else out.push(0xf0 | (code >> 18), 0x80 | ((code >> 12) & 63), 0x80 | ((code >> 6) & 63), 0x80 | (code & 63));
  }
  return Uint8Array.from(out);
}

export function utf8Decode(bytes: Uint8Array): string {
  let text = '';
  let i = bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf ? 3 : 0;
  while (i < bytes.length) {
    const a = bytes[i++];
    let code = a;
    if (a >= 0xf0) code = ((a & 7) << 18) | ((bytes[i++] & 63) << 12) | ((bytes[i++] & 63) << 6) | (bytes[i++] & 63);
    else if (a >= 0xe0) code = ((a & 15) << 12) | ((bytes[i++] & 63) << 6) | (bytes[i++] & 63);
    else if (a >= 0xc0) code = ((a & 31) << 6) | (bytes[i++] & 63);
    else if (a >= 0x80) code = 0xfffd;
    text += String.fromCodePoint(code > 0x10ffff ? 0xfffd : code);
  }
  return text;
}

// Inflate (RFC 1951), the way zip files compress.

type Tree = { counts: Uint16Array; symbols: Uint16Array };
const newTree = (): Tree => ({ counts: new Uint16Array(16), symbols: new Uint16Array(288) });

function buildTree(tree: Tree, lengths: ArrayLike<number>, offset: number, count: number) {
  tree.counts.fill(0);
  for (let i = 0; i < count; i++) tree.counts[lengths[offset + i]]++;
  tree.counts[0] = 0;
  const starts = new Uint16Array(16);
  for (let i = 0, sum = 0; i < 16; i++) { starts[i] = sum; sum += tree.counts[i]; }
  for (let i = 0; i < count; i++) if (lengths[offset + i]) tree.symbols[starts[lengths[offset + i]]++] = i;
}

const lengthBits = [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0];
const lengthBase = [3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195, 227, 258];
const distanceBits = [0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13, 13];
const distanceBase = [1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025, 1537, 2049, 3073, 4097, 6145, 8193, 12289, 16385, 24577];
const codeOrder = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15];

const [fixedLiterals, fixedDistances] = [newTree(), newTree()];
{
  const lengths = new Uint8Array(288);
  lengths.fill(8, 0, 144); lengths.fill(9, 144, 256); lengths.fill(7, 256, 280); lengths.fill(8, 280, 288);
  buildTree(fixedLiterals, lengths, 0, 288);
  buildTree(fixedDistances, new Uint8Array(30).fill(5), 0, 30);
}

/** Unpacks raw deflate data. Throws if the data is broken or bigger than `most` bytes. */
export function inflate(data: Uint8Array, most = 20_000_000): Uint8Array {
  let at = 0, tag = 0, held = 0;
  let out = new Uint8Array(Math.max(1024, data.length * 4));
  let size = 0;
  const bits = (count: number) => {
    while (held < count) {
      if (at >= data.length) throw new Error('The file is cut short.');
      tag |= data[at++] << held; held += 8;
    }
    const value = tag & ((1 << count) - 1);
    tag >>>= count; held -= count;
    return value;
  };
  const symbol = (tree: Tree) => {
    let sum = 0, code = 0, length = 0;
    do {
      code = 2 * code + bits(1);
      if (++length > 15) throw new Error('The file is broken.');
      sum += tree.counts[length];
      code -= tree.counts[length];
    } while (code >= 0);
    return tree.symbols[sum + code];
  };
  const room = (more: number) => {
    if (size + more > most) throw new Error('The file is too big.');
    if (size + more <= out.length) return;
    const bigger = new Uint8Array(Math.max(out.length * 2, size + more));
    bigger.set(out.subarray(0, size)); out = bigger;
  };
  const [literals, distances] = [newTree(), newTree()];

  let isLast = false;
  while (!isLast) {
    isLast = bits(1) === 1;
    const type = bits(2);
    if (type === 0) {
      tag = 0; held = 0; // Stored blocks start on a whole byte.
      if (at + 4 > data.length) throw new Error('The file is cut short.');
      const length = data[at] | (data[at + 1] << 8);
      at += 4;
      if (at + length > data.length) throw new Error('The file is cut short.');
      room(length);
      out.set(data.subarray(at, at + length), size);
      size += length; at += length;
      continue;
    }
    if (type === 3) throw new Error('The file is broken.');
    let [lit, dist] = [fixedLiterals, fixedDistances];
    if (type === 2) {
      const [literalCount, distanceCount, codeCount] = [bits(5) + 257, bits(5) + 1, bits(4) + 4];
      const lengths = new Uint8Array(288 + 32);
      for (let i = 0; i < codeCount; i++) lengths[codeOrder[i]] = bits(3);
      const codes = newTree();
      buildTree(codes, lengths, 0, 19);
      lengths.fill(0, 0, 19);
      for (let i = 0; i < literalCount + distanceCount;) {
        const sym = symbol(codes);
        if (sym < 16) { lengths[i++] = sym; continue; }
        const [value, repeat] = sym === 16 ? [i ? lengths[i - 1] : -1, 3 + bits(2)] : sym === 17 ? [0, 3 + bits(3)] : [0, 11 + bits(7)];
        if (value < 0 || i + repeat > literalCount + distanceCount) throw new Error('The file is broken.');
        lengths.fill(value, i, i + repeat); i += repeat;
      }
      buildTree(literals, lengths, 0, literalCount);
      buildTree(distances, lengths, literalCount, distanceCount);
      [lit, dist] = [literals, distances];
    }
    for (;;) {
      const sym = symbol(lit);
      if (sym === 256) break;
      if (sym < 256) { room(1); out[size++] = sym; continue; }
      const index = sym - 257;
      if (index >= lengthBase.length) throw new Error('The file is broken.');
      const length = lengthBase[index] + bits(lengthBits[index]);
      const code = symbol(dist);
      if (code >= distanceBase.length) throw new Error('The file is broken.');
      const distance = distanceBase[code] + bits(distanceBits[code]);
      if (distance > size) throw new Error('The file is broken.');
      room(length);
      for (let i = 0; i < length; i++, size++) out[size] = out[size - distance];
    }
  }
  return out.slice(0, size);
}

// Zip folders.

const u16 = (data: Uint8Array, at: number) => data[at] | (data[at + 1] << 8);
const u32 = (data: Uint8Array, at: number) => (data[at] | (data[at + 1] << 8) | (data[at + 2] << 16) | (data[at + 3] << 24)) >>> 0;

/** The files inside a zip, by name. Only the names asked for are unpacked. */
export function readZip(data: Uint8Array, wanted: (name: string) => boolean = () => true): Map<string, Uint8Array> {
  let end = -1;
  for (let i = data.length - 22; i >= Math.max(0, data.length - 65_557); i--) {
    if (u32(data, i) === 0x06054b50) { end = i; break; }
  }
  if (end < 0) throw new Error('This isn’t a Word or Excel file.');
  const files = new Map<string, Uint8Array>();
  let at = u32(data, end + 16);
  for (let count = u16(data, end + 10); count > 0; count--) {
    if (at + 46 > data.length || u32(data, at) !== 0x02014b50) throw new Error('The file is broken.');
    const [method, packed, nameLength, extraLength, commentLength, local] =
      [u16(data, at + 10), u32(data, at + 20), u16(data, at + 28), u16(data, at + 30), u16(data, at + 32), u32(data, at + 42)];
    const name = utf8Decode(data.subarray(at + 46, at + 46 + nameLength));
    at += 46 + nameLength + extraLength + commentLength;
    if (!wanted(name)) continue;
    if (local + 30 > data.length || u32(data, local) !== 0x04034b50) throw new Error('The file is broken.');
    const start = local + 30 + u16(data, local + 26) + u16(data, local + 28);
    const body = data.subarray(start, start + packed);
    if (method === 0) files.set(name, body.slice());
    else if (method === 8) files.set(name, inflate(body));
    else throw new Error('This file is packed in a way Huddle can’t open.');
  }
  return files;
}

const crcTable = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

export function crc32(data: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < data.length; i++) crc = crcTable[(crc ^ data[i]) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

/** Packs files into a zip without compressing them, which Word and Excel open like any other. */
export function writeZip(files: [name: string, data: Uint8Array][]): Uint8Array {
  const parts: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  const header = (size: number) => { const bytes = new Uint8Array(size); return { bytes, view: new DataView(bytes.buffer) }; };
  for (const [name, data] of files) {
    const nameBytes = utf8Encode(name);
    const crc = crc32(data);
    const local = header(30);
    local.view.setUint32(0, 0x04034b50, true);
    local.view.setUint16(4, 20, true);
    local.view.setUint16(6, 0x0800, true); // Names are UTF-8.
    local.view.setUint16(12, 0x21, true); // January 1, 1980.
    local.view.setUint32(14, crc, true);
    local.view.setUint32(18, data.length, true);
    local.view.setUint32(22, data.length, true);
    local.view.setUint16(26, nameBytes.length, true);
    const entry = header(46);
    entry.view.setUint32(0, 0x02014b50, true);
    entry.view.setUint16(4, 20, true);
    entry.view.setUint16(6, 20, true);
    entry.view.setUint16(8, 0x0800, true);
    entry.view.setUint16(14, 0x21, true);
    entry.view.setUint32(16, crc, true);
    entry.view.setUint32(20, data.length, true);
    entry.view.setUint32(24, data.length, true);
    entry.view.setUint16(28, nameBytes.length, true);
    entry.view.setUint32(42, offset, true);
    parts.push(local.bytes, nameBytes, data);
    central.push(entry.bytes, nameBytes);
    offset += 30 + nameBytes.length + data.length;
  }
  const centralSize = central.reduce((sum, part) => sum + part.length, 0);
  const end = header(22);
  end.view.setUint32(0, 0x06054b50, true);
  end.view.setUint16(8, files.length, true);
  end.view.setUint16(10, files.length, true);
  end.view.setUint32(12, centralSize, true);
  end.view.setUint32(16, offset, true);
  const all = [...parts, ...central, end.bytes];
  const out = new Uint8Array(all.reduce((sum, part) => sum + part.length, 0));
  let at = 0;
  for (const part of all) { out.set(part, at); at += part.length; }
  return out;
}
