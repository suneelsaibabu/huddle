// Builds the web preview into dist-preview/: index.html and app.js, with the font and sample videos inside app.js,
// so the page works from any address without other files.
import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const root = join(import.meta.dirname, '..');
const built = join(root, 'dist');
const out = join(root, 'dist-preview');
rmSync(out, { recursive: true, force: true });
mkdirSync(out);
execFileSync('npx', ['expo', 'export', '--platform', 'web', '--output-dir', built, '--clear'],
  { cwd: root, stdio: 'inherit', env: { ...process.env, EXPO_NO_TELEMETRY: '1' } });

const scripts = join(built, '_expo/static/js/web');
const names = readdirSync(scripts).filter((name) => name.endsWith('.js'));
if (names.length !== 1) throw new Error(`Expected one script, found ${names.length}.`);
let script = readFileSync(join(scripts, names[0]), 'utf8');
const types = { ttf: 'font/ttf', mp4: 'video/mp4' };
const found = { ttf: 0, mp4: 0 };
script = script.replace(/"(\/assets\/[^"?]+\.(ttf|mp4))[^"]*"/g, (_, path, type) => {
  found[type]++;
  return `"data:${types[type]};base64,${readFileSync(join(built, path)).toString('base64')}"`;
});
for (const [type, count] of Object.entries(found)) if (!count) throw new Error(`No ${type} file was found in the script.`);
writeFileSync(join(out, 'app.js'), script);
cpSync(join(root, 'scripts/preview.html'), join(out, 'index.html'));
console.log(`Preview ready in ${out}`);
