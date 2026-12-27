// Finds clipped or overflowing text on the poster, small print and page size. node poster/tools/check.mjs
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const HERE = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const { chromium } = createRequire(join(HERE, '../apps/web/package.json'))('@playwright/test');
const b = await chromium.launch({ channel: 'chrome' });
const p = await b.newPage({ viewport: { width: 1588, height: 2246 } });
await p.goto(pathToFileURL(join(HERE, 'index.html')).href);
await p.evaluate(() => document.fonts.ready);
console.log((await p.evaluate(() => {
  const mm = 96 / 25.4, out = [];
  for (const tile of document.querySelectorAll('.tile, footer')) {
    const t = tile.getBoundingClientRect();
    const pad = parseFloat(getComputedStyle(tile).paddingBottom);
    let low = 0;
    for (const e of tile.querySelectorAll('h1,h2,h3,h4,p,li,span,b,dd,dt,figcaption')) {
      if (e.closest('.device')) continue;
      const range = document.createRange(); range.selectNodeContents(e);
      const r = range.getBoundingClientRect(); if (!r.width) continue;
      low = Math.max(low, r.bottom);
      if (r.right > t.right - 4 * mm || r.bottom > t.bottom - 3 * mm) out.push(`CLIP ${tile.className}: ${e.textContent.trim().slice(0, 40)}`);
      const pt = parseFloat(getComputedStyle(e).fontSize) * 0.75;
      if (pt < 14) out.push(`small ${pt}pt: ${e.textContent.trim().slice(0, 40)}`);
    }
    out.push(`${tile.className || tile.tagName}: ${(t.width / mm).toFixed(0)}×${(t.height / mm).toFixed(0)} mm, free below text ${((t.bottom - pad - low) / mm).toFixed(1)} mm`);
  }
  const f = document.querySelector('footer').getBoundingClientRect();
  out.push(`footer ends at ${(f.bottom / mm).toFixed(1)} of 594 mm`);
  for (const i of document.images) if (!i.naturalWidth) out.push(`BROKEN ${i.src}`);
  return out;
})).join('\n'));
await b.close();
