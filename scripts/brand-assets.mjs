#!/usr/bin/env node
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import sharp from 'sharp';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const MARK = await readFile(join(ROOT, 'public/brand-mark.svg'));
const DARK = '#07070b';

const DENSITIES = [
  ['mdpi', 48],
  ['hdpi', 72],
  ['xhdpi', 96],
  ['xxhdpi', 144],
  ['xxxhdpi', 192],
];

function background(size, radius, color = DARK) {
  return Buffer.from(
    `<svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" xmlns="http://www.w3.org/2000/svg">` +
      `<rect width="${size}" height="${size}" rx="${radius}" fill="${color}"/>` +
      '</svg>',
  );
}

function circleMask(size) {
  return Buffer.from(
    `<svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" xmlns="http://www.w3.org/2000/svg">` +
      `<circle cx="${size / 2}" cy="${size / 2}" r="${size / 2}" fill="#fff"/>` +
      '</svg>',
  );
}

async function glyph(size) {
  return sharp(MARK).resize(size, size, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer();
}

async function icon(size, { round = false, radius = Math.round(size * 0.22) } = {}) {
  const glyphSize = Math.round(size * 0.66);
  const logo = await glyph(glyphSize);
  let image = await sharp(background(size, round ? size / 2 : radius))
    .composite([{ input: logo, gravity: 'center' }])
    .png()
    .toBuffer();
  if (round) {
    image = await sharp(image)
      .composite([{ input: circleMask(size), blend: 'dest-in' }])
      .png()
      .toBuffer();
  }
  return image;
}

async function foreground(size) {
  const glyphSize = Math.round(size * 0.48);
  return sharp({
    create: { width: size, height: size, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } },
  })
    .composite([{ input: await glyph(glyphSize), gravity: 'center' }])
    .png()
    .toBuffer();
}

async function write(path, buffer) {
  await mkdir(join(ROOT, path, '..'), { recursive: true });
  await writeFile(join(ROOT, path), buffer);
  const { width, height } = await sharp(join(ROOT, path)).metadata();
  console.log(`✓ ${path} (${width}×${height})`);
}

await write('public/brand-logo.png', await icon(1024, { radius: 224 }));

for (const [density, size] of DENSITIES) {
  const base = `android/app/src/main/res/mipmap-${density}`;
  await write(`${base}/ic_launcher.png`, await icon(size));
  await write(`${base}/ic_launcher_round.png`, await icon(size, { round: true }));
  await write(`${base}/ic_launcher_foreground.png`, await foreground(Math.round(size * 2.25)));
}

console.log('Brand assets generated.');
