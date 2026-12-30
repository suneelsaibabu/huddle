// Reads a short video on the server: how long it really is, and three still frames from it (near the start, middle and
// end), so AI can check a CineChat clip before anyone sees it. Uses ffmpeg; without it, clips can't be checked, so
// they aren't sent. The video is written to a temporary folder and deleted right after.
import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const run = (command, args) => new Promise((done, fail) => {
  execFile(command, args, { timeout: 20_000, maxBuffer: 4_000_000 }, (error, stdout) => (error ? fail(error) : done(stdout)));
});

/** `{ seconds, frames }`, the frames as base64 JPEGs, or undefined when ffmpeg isn't here or the file isn't a video. */
export async function videoFrames(data, format) {
  const folder = await mkdtemp(join(tmpdir(), 'huddle-clip-'));
  try {
    const video = join(folder, `clip.${format === 'mov' ? 'mov' : 'mp4'}`);
    await writeFile(video, Buffer.from(data, 'base64'));
    const seconds = Number(String(await run('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', video])).trim());
    if (!(seconds > 0)) return undefined;
    const frames = [];
    for (const [i, at] of [0.1, 0.5, 0.9].entries()) {
      const still = join(folder, `frame${i}.jpg`);
      await run('ffmpeg', ['-v', 'error', '-ss', String(seconds * at), '-i', video, '-frames:v', '1', '-vf', 'scale=512:-2', '-q:v', '5', '-y', still]);
      frames.push((await readFile(still)).toString('base64'));
    }
    return { seconds, frames };
  } catch {
    return undefined;
  } finally {
    await rm(folder, { recursive: true, force: true }).catch(() => {});
  }
}
