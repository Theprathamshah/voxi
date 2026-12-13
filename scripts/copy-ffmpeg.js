/**
 * Copies the ffmpeg.wasm runtime into public/vendor/ffmpeg so it is served
 * from our own origin (no third-party CDN at runtime).
 * Runs automatically before `npm run dev` and `npm run build`.
 *
 *   public/vendor/ffmpeg/ffmpeg/*  <- @ffmpeg/ffmpeg/dist/esm (class + worker)
 *   public/vendor/ffmpeg/core/*    <- the core (JS + WASM), one of:
 *     - wasm/ffmpeg-slim/dist/esm  Voxi's slim LGPL build (see wasm/ffmpeg-slim),
 *                                  used whenever it is present; checksums verified
 *     - @ffmpeg/core/dist/esm      the full 32 MB upstream core (fallback)
 *
 * Set FFMPEG_CORE=full to force the upstream core (e.g. to compare builds).
 */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const outDir = path.join(root, 'public', 'vendor', 'ffmpeg');
const slimDir = path.join(root, 'wasm', 'ffmpeg-slim', 'dist');
const CORE_FILES = /^ffmpeg-core\.(js|wasm)$/;

function fail(message) {
  console.error(`copy-ffmpeg: ${message}`);
  process.exit(1);
}

/** Checks the slim build against its SHA256SUMS (written by build.sh). */
function verifySlim() {
  const sums = fs.readFileSync(path.join(slimDir, 'SHA256SUMS'), 'utf8').trim().split('\n');
  for (const line of sums) {
    const [expected, rel] = line.trim().split(/\s+/);
    if (!rel.startsWith('esm/')) continue;
    const actual = crypto.createHash('sha256').update(fs.readFileSync(path.join(slimDir, rel))).digest('hex');
    if (actual !== expected) fail(`checksum mismatch for wasm/ffmpeg-slim/dist/${rel}`);
  }
}

function pickCore() {
  const hasSlim = fs.existsSync(path.join(slimDir, 'esm', 'ffmpeg-core.wasm'));
  if (hasSlim && process.env.FFMPEG_CORE !== 'full') {
    verifySlim();
    return { from: path.join(slimDir, 'esm'), label: 'slim core (wasm/ffmpeg-slim)' };
  }
  // Cloudflare serves at most 25 MiB per static file; the full core is 32 MB.
  if (process.env.WORKERS_CI || process.env.REQUIRE_SLIM_FFMPEG) {
    fail('wasm/ffmpeg-slim/dist is missing. Cloudflare cannot serve the 32 MB full core: commit the slim build (see wasm/ffmpeg-slim/README.md).');
  }
  return { from: path.join(root, 'node_modules/@ffmpeg/core/dist/esm'), label: 'full upstream core (@ffmpeg/core)' };
}

const core = pickCore();
const copies = [
  { from: path.join(root, 'node_modules/@ffmpeg/ffmpeg/dist/esm'), to: 'ffmpeg', filter: (f) => f.endsWith('.js'), label: '@ffmpeg/ffmpeg' },
  { from: core.from, to: 'core', filter: (f) => CORE_FILES.test(f), label: core.label },
];

fs.rmSync(outDir, { recursive: true, force: true });

for (const { from, to, filter, label } of copies) {
  if (!fs.existsSync(from)) fail(`missing ${path.relative(root, from)}. Run npm install.`);
  const dest = path.join(outDir, to);
  fs.mkdirSync(dest, { recursive: true });
  const files = fs.readdirSync(from).filter(filter);
  let bytes = 0;
  for (const file of files) {
    fs.copyFileSync(path.join(from, file), path.join(dest, file));
    bytes += fs.statSync(path.join(from, file)).size;
  }
  console.log(`copy-ffmpeg: ${label}: ${files.length} file(s), ${(bytes / 1048576).toFixed(1)} MB -> public/vendor/ffmpeg/${to}`);
}
