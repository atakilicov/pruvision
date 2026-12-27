// Writes dark.html (index.html + dark.css) and measures its cards for glass.py.
//   node poster/tools/dark.mjs <rects.json>
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const HERE = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const { chromium } = createRequire(join(HERE, '../apps/web/package.json'))('@playwright/test');

// Light copies of the dark artwork
const recolour = (from, to, ...pairs) => {
  let svg = readFileSync(join(HERE, 'assets', from), 'utf8');
  for (const [a, b] of pairs) svg = svg.replaceAll(a, b);
  writeFileSync(join(HERE, 'assets', to), svg);
};
recolour('pruvision-lockup.svg', 'dark/pruvision-lockup.svg', ['currentColor', '#ffffff']);
recolour('isik-cse-logo.svg', 'dark/isik-cse-logo.svg', ['rgb(0%, 0%, 0%)', '#ffffff']);
recolour('logos/nextjs.svg', 'dark/nextjs.svg', ['#000000', '#ffffff']);
recolour('logos/prisma.svg', 'dark/prisma.svg', ['#2D3748', '#ffffff']);
recolour('logos/espressif.svg', 'dark/espressif.svg', ['#666565', '#ffffff']);

let html = readFileSync(join(HERE, 'index.html'), 'utf8')
  .replace('href="style.css">', 'href="style.css">\n<link rel="stylesheet" href="dark.css">')
  .replace('assets/hero.png', 'assets/device.png')
  .replace('assets/panel-device.png', 'assets/panel-device-dark.png');
for (const n of ['pruvision-lockup', 'isik-cse-logo']) html = html.replaceAll(`assets/${n}.svg`, `assets/dark/${n}.svg`);
for (const n of ['nextjs', 'prisma', 'espressif']) html = html.replace(`assets/logos/${n}.svg`, `assets/dark/${n}.svg`);
writeFileSync(join(HERE, 'dark.html'), html);

const b = await chromium.launch({ channel: 'chrome' });
const p = await b.newPage({ viewport: { width: 1588, height: 2246 } });
await p.goto(pathToFileURL(join(HERE, 'dark.html')).href);
const rects = await p.evaluate(() => {
  const mm = 96 / 25.4;
  const of = (e, r) => { const q = e.getBoundingClientRect(); return { x: q.x / mm, y: q.y / mm, w: q.width / mm, h: q.height / mm, r }; };
  const d = of(document.querySelector('.hero img'));   // the device is 60 of the 66 mm in the picture
  const e = (d.w * 3) / 66;
  return { tiles: [...document.querySelectorAll('.tile')].map((t) => of(t, 9)), shadows: [{ x: d.x + e, y: d.y + e, w: d.w - 2 * e, h: d.h - 2 * e, r: d.w * 7.5 / 66 }] };
});
writeFileSync(process.argv[2], JSON.stringify(rects));
await b.close();
