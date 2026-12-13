/**
 * Downloads the DeepFilterNet3 browser runtime into public/vendor/deepfilternet
 * so it is served from our own origin. Runs before `npm run dev` / `build`.
 *
 * Both files are pinned to exact revisions and checked against SHA-256 hashes;
 * the build fails if anything changes. Downloads are cached in .cache/.
 *
 * - Model: official DeepFilterNet3 ONNX model from the upstream repository
 *   (Rikorose/DeepFilterNet, MIT OR Apache-2.0).
 * - WASM: wasm-pack build of upstream libDF (`wasm` feature). Upstream does not
 *   publish one, so this uses a community mirror. It is loaded through our own
 *   sandboxed loader (src/lib/audio/deepfilter/deepfilter.ts), which gives it no
 *   access to the network, DOM or storage. To remove the third-party binary,
 *   build libDF yourself (`wasm-pack build libDF --target web --features wasm`)
 *   and update the URL and hash below.
 */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const cacheDir = path.join(root, '.cache', 'deepfilter');
const outDir = path.join(root, 'public', 'vendor', 'deepfilternet');

const FILES = [
  {
    name: 'DeepFilterNet3_onnx.tar.gz',
    url: 'https://github.com/Rikorose/DeepFilterNet/raw/84d57ec2c08fe08e68a13fb32a58cd7092060a0f/models/DeepFilterNet3_onnx.tar.gz',
    sha256: 'c94d91f70911001c946e0fabb4aa9adc37045f45a03b56008cb0c8244cb63616',
  },
  {
    name: 'df_bg.wasm',
    url: 'https://huggingface.co/Faridzar/dfn3-wasm-mirror/resolve/5795a53a6500711368b3273bb1aebed67766609c/df_bg.wasm',
    sha256: '1d2418787212bf1146b7e41798b2906b155b82ed3e23d762dac6fa9903489340',
  },
];

const sha256 = (buf) => crypto.createHash('sha256').update(buf).digest('hex');

async function getFile({ name, url, sha256: expected }) {
  const cached = path.join(cacheDir, name);
  if (fs.existsSync(cached) && sha256(fs.readFileSync(cached)) === expected) return cached;

  console.log(`fetch-deepfilter: downloading ${name}...`);
  const res = await fetch(url, { redirect: 'follow' });
  if (!res.ok) throw new Error(`download failed for ${name}: HTTP ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  const actual = sha256(buf);
  if (actual !== expected) {
    throw new Error(`checksum mismatch for ${name}: expected ${expected}, got ${actual}`);
  }
  fs.mkdirSync(cacheDir, { recursive: true });
  fs.writeFileSync(cached, buf);
  return cached;
}

async function main() {
  fs.rmSync(outDir, { recursive: true, force: true });
  fs.mkdirSync(outDir, { recursive: true });
  for (const file of FILES) {
    fs.copyFileSync(await getFile(file), path.join(outDir, file.name));
  }
  console.log(`fetch-deepfilter: ${FILES.length} verified file(s) -> public/vendor/deepfilternet`);
}

main().catch((err) => {
  console.error(`fetch-deepfilter: ${err.message}`);
  process.exit(1);
});
