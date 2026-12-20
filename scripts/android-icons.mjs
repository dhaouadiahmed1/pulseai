// Copies the PulseAI icon into the generated Android project's launcher
// icon slots. Run after `npx cap add android` (the android/ folder is
// generated in CI, not committed).
import sharp from 'sharp';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const svg = path.join(root, 'public', 'icon.svg');
const resDir = path.join(root, 'android', 'app', 'src', 'main', 'res');

const densities = [
  ['mipmap-mdpi', 48],
  ['mipmap-hdpi', 72],
  ['mipmap-xhdpi', 96],
  ['mipmap-xxhdpi', 144],
  ['mipmap-xxxhdpi', 192],
];

for (const [folder, size] of densities) {
  const dir = path.join(resDir, folder);
  fs.mkdirSync(dir, { recursive: true });
  for (const name of ['ic_launcher.png', 'ic_launcher_round.png', 'ic_launcher_foreground.png']) {
    await sharp(svg, { density: 300 }).resize(size, size).png().toFile(path.join(dir, name));
  }
  console.log(`icons -> ${folder} (${size}x${size})`);
}
