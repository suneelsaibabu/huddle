// Documents sent in private chats: kept on Huddle's server, so the chat message carries only the file's name, size
// and a long random id. Anyone signed in who has the id (the people in that chat) can open it. Any document, but not
// apps or scripts, at most about 3 MB each, and 50 MB a day from one phone. Files go after 60 days.
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export const mostFileBytes = 3_000_000;
const mostADay = 50_000_000;
const keepDays = 60;
export const notAllowed = /\.(exe|msi|bat|cmd|com|scr|ps1|sh|apk|ipa|app|dmg|pkg|jar|vbs|js)$/i;
const clean = (value, length) => (typeof value === 'string' ? value.replace(/[\u0000-\u001f<>/\\]/g, ' ').trim().slice(0, length) : '');

export function makeFiles({ folder, now = Date.now } = {}) {
  const memory = new Map();
  const sent = new Map();
  if (folder) mkdirSync(folder, { recursive: true });
  const tidy = () => {
    if (!folder) return;
    for (const name of readdirSync(folder)) {
      const path = join(folder, name);
      if (now() - statSync(path).mtimeMs > keepDays * 86_400_000) rmSync(path, { force: true });
    }
  };
  tidy();
  const timer = folder ? setInterval(tidy, 6 * 3_600_000) : undefined;
  timer?.unref?.();
  return {
    /** Keeps a document and answers its id, name and size. */
    put(id, body) {
      const name = clean(body?.name, 120);
      const data = typeof body?.data === 'string' && /^[A-Za-z0-9+/]+={0,2}$/.test(body.data) ? body.data : '';
      const bytes = Math.floor(data.length * 0.75);
      if (!name || !data || notAllowed.test(name)) return { problem: 'request' };
      if (bytes > mostFileBytes) return { problem: 'too-big' };
      const day = new Date(now()).toISOString().slice(0, 10);
      const today = sent.get(id)?.day === day ? sent.get(id) : { day, bytes: 0 };
      if (today.bytes + bytes > mostADay) return { problem: 'too-many' };
      today.bytes += bytes;
      sent.set(id, today);
      const fileID = randomBytes(12).toString('hex');
      const saved = JSON.stringify({ name, data, by: id });
      if (folder) writeFileSync(join(folder, fileID), saved); else memory.set(fileID, saved);
      return { file: { fileID, name, size: bytes } };
    },
    get(_id, body) {
      const fileID = typeof body?.fileID === 'string' && /^[a-f0-9]{24}$/.test(body.fileID) ? body.fileID : '';
      const path = folder && fileID ? join(folder, fileID) : '';
      const saved = !fileID ? undefined : folder ? (existsSync(path) ? readFileSync(path, 'utf8') : undefined) : memory.get(fileID);
      if (!saved) return { problem: 'gone' };
      const { name, data } = JSON.parse(saved);
      return { name, data };
    },
    /** Deletes every file this person sent. */
    forget(id) {
      if (!folder) { for (const [key, one] of memory) if (JSON.parse(one).by === id) memory.delete(key); return; }
      for (const name of readdirSync(folder)) {
        const path = join(folder, name);
        try { if (JSON.parse(readFileSync(path, 'utf8')).by === id) rmSync(path, { force: true }); } catch { /* not a file of ours */ }
      }
    },
  };
}
