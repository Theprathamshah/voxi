/**
 * Copies the ffmpeg.wasm runtime from node_modules into public/vendor/ffmpeg
 * so it is served from our own origin (no third-party CDN at runtime).
 * Runs automatically before `npm run dev` and `npm run build`.
 *
 *   public/vendor/ffmpeg/ffmpeg/*      <- @ffmpeg/ffmpeg/dist/esm (class + worker)
 *   public/vendor/ffmpeg/core/*        <- @ffmpeg/core/dist/esm   (core JS + WASM)
 */
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const outDir = path.join(root, 'public', 'vendor', 'ffmpeg');

const copies = [
  { from: 'node_modules/@ffmpeg/ffmpeg/dist/esm', to: 'ffmpeg', filter: (f) => f.endsWith('.js') },
  { from: 'node_modules/@ffmpeg/core/dist/esm', to: 'core', filter: (f) => /^ffmpeg-core\.(js|wasm)$/.test(f) },
];

fs.rmSync(outDir, { recursive: true, force: true });

for (const { from, to, filter } of copies) {
  const src = path.join(root, from);
  const dest = path.join(outDir, to);
  if (!fs.existsSync(src)) {
    console.error(`copy-ffmpeg: missing ${from}. Run npm install.`);
    process.exit(1);
  }
  fs.mkdirSync(dest, { recursive: true });
  const files = fs.readdirSync(src).filter(filter);
  for (const file of files) fs.copyFileSync(path.join(src, file), path.join(dest, file));
  console.log(`copy-ffmpeg: ${files.length} file(s) -> public/vendor/ffmpeg/${to}`);
}
