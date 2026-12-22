// Usage: node scripts/icons.ts
// Writes public/icons/icon.svg and renders the PNG icons from it with headless Edge (playwright-core), then builds
// the Mac app icon mac/Resources/AppIcon.icns (iconset rendered the same way, packed by iconutil).
import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { type Browser, chromium } from 'playwright-core';

const OUT = 'public/icons';
const MAC_ICNS = 'mac/Resources/AppIcon.icns';
const TEAL = '#0F766E';
// lucide-react 1.87.0 "luggage" (24×24 grid, stroke 2).
const GLYPH = [
  '<path d="M6 20a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2"/>',
  '<path d="M8 18V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v14"/>',
  '<path d="M10 20h4"/>',
  '<circle cx="16" cy="20" r="2"/>',
  '<circle cx="8" cy="20" r="2"/>',
].join('');

interface Variant {
  file: string;
  size: number;
  /** Rounded corners (22%) with a transparent outside; full-bleed squares are masked by the OS. */
  rounded: boolean;
  /** Share of the canvas the 24×24 glyph box takes; the stroke scales with it. */
  glyph: number;
}

function svg(size: number, { rounded, glyph }: Pick<Variant, 'rounded' | 'glyph'>): string {
  const box = 512 * glyph;
  const offset = (512 - box) / 2;
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 512 512">`,
    `<rect width="512" height="512"${rounded ? ' rx="112.64"' : ''} fill="${TEAL}"/>`,
    `<g transform="translate(${offset} ${offset}) scale(${box / 24})" fill="none" stroke="#FFFFFF" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${GLYPH}</g>`,
    '</svg>',
  ].join('\n');
}

const VARIANTS: Variant[] = [
  { file: 'icon-192.png', size: 192, rounded: true, glyph: 0.625 },
  { file: 'icon-512.png', size: 512, rounded: true, glyph: 0.625 },
  // Maskable: the glyph stays well inside the central 60% safe zone.
  { file: 'icon-maskable-512.png', size: 512, rounded: false, glyph: 0.6 },
  { file: 'apple-touch-icon.png', size: 180, rounded: false, glyph: 0.6 },
];

/** macOS icon grid: on a 1024 canvas, a rounded square 824 wide at (100, 100), radius 185, transparent outside. */
function macSvg(size: number): string {
  const box = 824 * 0.56;
  const offset = 100 + (824 - box) / 2;
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 1024 1024">`,
    `<rect x="100" y="100" width="824" height="824" rx="185" fill="${TEAL}"/>`,
    `<g transform="translate(${offset} ${offset}) scale(${box / 24})" fill="none" stroke="#FFFFFF" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${GLYPH}</g>`,
    '</svg>',
  ].join('\n');
}

/** The ten images an .iconset holds: 16, 32, 128, 256 and 512 points, each at 1x and 2x. */
const ICONSET = [16, 32, 128, 256, 512].flatMap((pt) => [
  { file: `icon_${pt}x${pt}.png`, size: pt },
  { file: `icon_${pt}x${pt}@2x.png`, size: pt * 2 },
]);

async function renderPng(browser: Browser, markup: string, size: number, path: string): Promise<void> {
  const page = await browser.newPage({ viewport: { width: size, height: size }, deviceScaleFactor: 1 });
  await page.setContent(`<!doctype html><html><body style="margin:0">${markup}</body></html>`);
  await page.locator('svg').screenshot({ path, omitBackground: true });
  await page.close();
}

await mkdir(OUT, { recursive: true });
await writeFile(`${OUT}/icon.svg`, `${svg(512, { rounded: true, glyph: 0.625 })}\n`);
const browser = await chromium.launch({ channel: 'msedge', headless: true });
const work = await mkdtemp(join(tmpdir(), 'trippack-icon-'));
try {
  for (const v of VARIANTS) {
    await renderPng(browser, svg(v.size, v), v.size, `${OUT}/${v.file}`);
    console.log(`✓ ${OUT}/${v.file}`);
  }
  const iconset = join(work, 'AppIcon.iconset');
  await mkdir(iconset);
  for (const { file, size } of ICONSET) await renderPng(browser, macSvg(size), size, join(iconset, file));
  await mkdir('mac/Resources', { recursive: true });
  execFileSync('iconutil', ['-c', 'icns', iconset, '-o', MAC_ICNS]);
  console.log(`✓ ${MAC_ICNS}`);
} finally {
  await browser.close();
  await rm(work, { recursive: true, force: true });
}
