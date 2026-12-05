import sharp from 'sharp';
import path from 'node:path';
import { promises as fs } from 'node:fs';

const ROOT = path.resolve(process.cwd());
const LOGO_PATH = path.join(ROOT, 'public', 'smartbill-logo-1024.png');

const TARGETS = [
  { file: 'smartbill-logo.png', size: 512 },
  { file: 'icon-192.png', size: 192 },
  { file: 'icon-512.png', size: 512 },
  { file: 'favicon-32.png', size: 32 },
  { file: 'apple-touch-icon.png', size: 180 },
];

async function main() {
  const master = await fs.readFile(LOGO_PATH);
  await Promise.all(
    TARGETS.map(async ({ file, size }) => {
      const out = path.join(ROOT, 'public', file);
      await sharp(master)
        .resize(size, size, { fit: 'contain' })
        .png({ compressionLevel: 9 })
        .toFile(out);
      console.log(`✓ wrote ${path.relative(ROOT, out)} (${size}×${size})`);
    }),
  );
  console.log('All icons generated.');
}

main().catch((err) => {
  console.error('Icon generation failed:', err);
  process.exit(1);
});
