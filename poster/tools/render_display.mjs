// The round display for the poster, painted by the panel's own drawing code
// (apps/web/src/features/devices/display), which follows the firmware's screens.
// Sample data. Writes poster/assets/display.png and the QR code of the live demo.
import { createServer } from 'node:http';
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const ROOT = resolve(HERE, '..');
const WEB = join(ROOT, 'apps/web');
const need = createRequire(join(WEB, 'package.json'));
const { chromium } = need('@playwright/test');
const ts = need('typescript');
const store = join(ROOT, 'node_modules/.pnpm');
const qrDir = readdirSync(store).find((d) => d.startsWith('qrcode@'));
const QR = createRequire(import.meta.url)(join(store, qrDir, 'node_modules/qrcode'));

const URL_ = 'https://pruvision.kilicov.dev';
const svg = await QR.toString(URL_, { type: 'svg', margin: 0, errorCorrectionLevel: 'M', color: { dark: '#1d1d1f', light: '#ffffff00' } });
writeFileSync(join(HERE, 'assets/qr.svg'), svg);

const SIZE = 1920;
const face = {
  template: 'window',
  ring: { kind: 'progress', tone: 'blue', value: 0.62 },
  top: { icon: 'broadcast', weight: 'bold', tone: 'blue' },
  count: '18/24',
  code: 'MATH1101',
  title: 'Calculus I',
  instructor: 'Dr. Mehmet Kaya',
  windows: { count: 4, current: 3 },
};
const page = `<!doctype html><meta charset="utf-8"><canvas width="${SIZE}" height="${SIZE}"></canvas>
<script type="module">
import { loadDisplayAssets } from '/display/assets';
import { drawFace } from '/display/draw';
await loadDisplayAssets();
const c = document.querySelector('canvas');
drawFace(c.getContext('2d'), ${JSON.stringify(face)}, { motion: false, square: true });
window.png = c.toDataURL('image/png');
</script>`;
const server = createServer((req, res) => {
  const path = new URL(req.url, 'http://x').pathname;
  try {
    let body, type = 'application/octet-stream';
    if (path === '/') [body, type] = [page, 'text/html'];
    else if (path.startsWith('/display/')) {
      const src = readFileSync(join(WEB, 'src/features/devices', `${path}.ts`), 'utf8');
      body = ts.transpileModule(src, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
      type = 'text/javascript';
    } else {
      body = readFileSync(join(WEB, 'public', path));
      if (extname(path) === '.svg') type = 'image/svg+xml';
    }
    res.writeHead(200, { 'content-type': type }).end(body);
  } catch { res.writeHead(404).end(); }
});
await new Promise((d) => server.listen(0, '127.0.0.1', d));
const browser = await chromium.launch({ channel: 'chrome' });
try {
  const tab = await browser.newPage();
  tab.on('pageerror', (e) => console.error(e));
  await tab.goto(`http://127.0.0.1:${server.address().port}/`);
  const data = await (await tab.waitForFunction(() => window.png)).jsonValue();
  writeFileSync(join(HERE, 'assets/display.png'), Buffer.from(data.split(',')[1], 'base64'));
  console.log('wrote assets/display.png, assets/qr.svg');
} finally { await browser.close(); server.close(); }
