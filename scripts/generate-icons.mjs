// Generates the PWA PNG icons from public/icon.svg at build time,
// so the repository itself contains only text files.
import sharp from 'sharp';
import { fileURLToPath } from 'url';
import path from 'path';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const svg = path.join(root, 'public', 'icon.svg');

const targets = [
  ['pwa-192x192.png', 192],
  ['pwa-512x512.png', 512],
  ['pwa-maskable-512x512.png', 512],
  ['apple-touch-icon.png', 180],
];

for (const [name, size] of targets) {
  await sharp(svg, { density: 300 })
    .resize(size, size)
    .png()
    .toFile(path.join(root, 'public', name));
  console.log(`generated public/${name} (${size}x${size})`);
}
