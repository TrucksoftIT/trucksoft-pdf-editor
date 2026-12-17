// Renders the app icons from the brand mark (src/ui/BrandMark.tsx) with the Playwright already in
// the repo. Run once with `npm run icons` and commit the PNGs; the build does not depend on it.
import { chromium } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { BRAND_DOTS } from '../src/ui/BrandMark';

const BG = '#ffffff';
// `fraction` is how much of the canvas the mark may fill. Maskable icons are cropped to a circle
// or squircle by the OS, so their content stays inside the central 80% safe zone (here 56%).
const ICONS = [
  { file: 'icon-192.png', size: 192, fraction: 0.8 },
  { file: 'icon-512.png', size: 512, fraction: 0.8 },
  { file: 'icon-512-maskable.png', size: 512, fraction: 0.56 },
  { file: 'apple-touch-icon.png', size: 180, fraction: 0.8 }, // iOS rounds the corners itself and wants no transparency
];

const svg = (fraction: number) => {
  const dots = BRAND_DOTS.map((d) => `<circle cx="${d.cx}" cy="${d.cy}" r="${d.r}" fill="${d.fill}"/>`).join('');
  const px = fraction * 100;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 26 26" style="width:${px}%;height:${px}%">${dots}</svg>`;
};

mkdirSync('public/icons', { recursive: true });
const browser = await chromium.launch();
try {
  for (const { file, size, fraction } of ICONS) {
    const page = await browser.newPage({ viewport: { width: size, height: size } });
    await page.setContent(
      `<body style="margin:0;width:${size}px;height:${size}px;background:${BG};display:flex;align-items:center;justify-content:center">${svg(fraction)}</body>`,
    );
    writeFileSync(`public/icons/${file}`, await page.screenshot({ type: 'png' }));
    await page.close();
  }
} finally {
  await browser.close();
}
