/**
 * Builds public/og-image.png (1200x630) for social link previews from
 * public/logo.webp. Re-run after changing the logo:
 *   node scripts/make-og-image.js
 */
const sharp = require('sharp');
const path = require('path');

const WIDTH = 1200;
const HEIGHT = 630;
const LOGO_SIZE = 540;
const root = path.join(__dirname, '..');

async function main() {
  const logoPath = path.join(root, 'public', 'logo.webp');

  // Match the canvas to the logo's own background colour (top-left pixel).
  const { data } = await sharp(logoPath).extract({ left: 0, top: 0, width: 1, height: 1 }).raw().toBuffer({ resolveWithObject: true });
  const background = { r: data[0], g: data[1], b: data[2] };

  // Fade the logo's square edges into the canvas with a soft radial mask.
  const mask = Buffer.from(`
    <svg width="${LOGO_SIZE}" height="${LOGO_SIZE}" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <radialGradient id="fade" cx="50%" cy="50%" r="50%">
          <stop offset="70%" stop-color="#fff" stop-opacity="1"/>
          <stop offset="100%" stop-color="#fff" stop-opacity="0"/>
        </radialGradient>
      </defs>
      <rect width="100%" height="100%" fill="url(#fade)"/>
    </svg>`);
  const logo = await sharp(logoPath)
    .resize(LOGO_SIZE, LOGO_SIZE)
    .ensureAlpha()
    .composite([{ input: mask, blend: 'dest-in' }])
    .png()
    .toBuffer();

  const text = Buffer.from(`
    <svg width="${WIDTH}" height="${HEIGHT}" xmlns="http://www.w3.org/2000/svg">
      <style>
        .title { font: 800 60px -apple-system, 'Helvetica Neue', Arial, sans-serif; fill: #ecfdf5; }
        .sub   { font: 500 30px -apple-system, 'Helvetica Neue', Arial, sans-serif; fill: #6ee7b7; }
        .note  { font: 400 22px -apple-system, 'Helvetica Neue', Arial, sans-serif; fill: #a1a1aa; }
      </style>
      <text x="610" y="245" class="title">Clean voice from</text>
      <text x="610" y="315" class="title">any video</text>
      <text x="610" y="385" class="sub">AI background noise removal</text>
      <text x="610" y="435" class="note">Runs in your browser. Files never leave your device.</text>
    </svg>`);

  await sharp({ create: { width: WIDTH, height: HEIGHT, channels: 3, background } })
    .composite([
      { input: logo, left: 50, top: Math.round((HEIGHT - LOGO_SIZE) / 2) },
      { input: text, left: 0, top: 0 },
    ])
    .png()
    .toFile(path.join(root, 'public', 'og-image.png'));

  console.log('Wrote public/og-image.png');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
