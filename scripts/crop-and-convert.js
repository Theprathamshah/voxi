const sharp = require('sharp');
const path = require('path');
const fs = require('fs');

const LOGO_SRC = '/Users/prathamshah/.gemini/antigravity/brain/83d6c58c-574a-4e37-b169-8b538bbef05d/voxi_logo_design_1785071013898.jpg';
const FAVICON_SRC = '/Users/prathamshah/.gemini/antigravity/brain/83d6c58c-574a-4e37-b169-8b538bbef05d/voxi_favicon_clean_1785071350315.jpg';

async function processImages() {
  console.log('🔄 Starting image cropping and conversion to WebP...');

  try {
    // 1. Process Logo
    // The logo image from the generator is already solid black at the edges,
    // but let's convert it to WebP format for optimal site performance and size.
    await sharp(LOGO_SRC)
      .webp({ quality: 90 })
      .toFile(path.join(process.cwd(), 'public/logo.webp'));
    console.log('✅ Logo converted to public/logo.webp');

    // 2. Process Favicon / App Icon
    // The favicon from the generator has white corners from the rounded icon mockup.
    // We load it, get metadata to check dimensions, and crop out the outer 10% margin 
    // to remove the rounded corners and white spaces, yielding a solid black square.
    const faviconMetadata = await sharp(FAVICON_SRC).metadata();
    const width = faviconMetadata.width;
    const height = faviconMetadata.height;

    // Crop to the center 80% to chop off the rounded mockup corners
    const cropWidth = Math.round(width * 0.80);
    const cropHeight = Math.round(height * 0.80);
    const cropLeft = Math.round((width - cropWidth) / 2);
    const cropTop = Math.round((height - cropHeight) / 2);

    // Save as WebP in public/favicon.webp and src/app/icon.webp (Next.js static icon route)
    const faviconPipeline = sharp(FAVICON_SRC)
      .extract({ left: cropLeft, top: cropTop, width: cropWidth, height: cropHeight })
      .webp({ quality: 90 });

    await faviconPipeline.clone().toFile(path.join(process.cwd(), 'public/favicon.webp'));
    console.log('✅ Favicon cropped and saved to public/favicon.webp');

    // Next.js App Router natively supports icon.png but generally does not support icon.webp 
    // for automatic link tag generation. Hence we save it as a high-quality PNG.
    await sharp(FAVICON_SRC)
      .extract({ left: cropLeft, top: cropTop, width: cropWidth, height: cropHeight })
      .png({ compressionLevel: 9 })
      .toFile(path.join(process.cwd(), 'src/app/icon.png'));
    console.log('✅ App icon cropped and saved to src/app/icon.png');

    // Clean up old JPG and unsupported WebP versions to keep the project clean
    const filesToRemove = [
      'public/logo.jpg',
      'public/favicon.jpg',
      'src/app/icon.jpg',
      'src/app/icon.webp'
    ];
    filesToRemove.forEach(f => {
      const fullPath = path.join(process.cwd(), f);
      if (fs.existsSync(fullPath)) {
        fs.unlinkSync(fullPath);
        console.log(`🗑️ Removed old file: ${f}`);
      }
    });

  } catch (error) {
    console.error('❌ Error processing images:', error);
  }
}

processImages();
