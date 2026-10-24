// Receives the BLE spike log from the phones (POST /spike) and appends it to
// apps/mobile/.spike/<date>-<os>-<device>.jsonl. Run next to Metro:
//   node apps/mobile/scripts/spike-collector.mjs
import { appendFileSync, mkdirSync } from 'node:fs';
import { createServer } from 'node:http';
import { networkInterfaces } from 'node:os';

const PORT = 8099;
const dir = new URL('../.spike/', import.meta.url);
mkdirSync(dir, { recursive: true });

const slug = (s) => String(s).replace(/[^A-Za-z0-9]+/g, '-').slice(0, 40);

createServer((req, res) => {
  if (req.method !== 'POST' || req.url !== '/spike') {
    res.writeHead(req.method === 'GET' ? 200 : 404).end('pruvision spike collector\n');
    return;
  }
  let body = '';
  req.on('data', (chunk) => (body += chunk));
  req.on('end', () => {
    try {
      const { device, items } = JSON.parse(body);
      const day = new Date().toISOString().slice(0, 10);
      const file = new URL(`${day}-${slug(device.os)}-${slug(device.name)}.jsonl`, dir);
      const receivedAt = Date.now();
      appendFileSync(file, items.map((item) => JSON.stringify({ receivedAt, device, ...item })).join('\n') + '\n');
      for (const item of items) {
        if (item.kind !== 'observation') console.log(device.os, device.name, item.kind, item.caseId ?? item.layout ?? '');
      }
      res.writeHead(204).end();
    } catch (e) {
      res.writeHead(400).end(String(e));
    }
  });
}).listen(PORT, '0.0.0.0', () => {
  const ips = Object.values(networkInterfaces())
    .flat()
    .filter((i) => i && i.family === 'IPv4' && !i.internal)
    .map((i) => i.address);
  console.log(`Spike collector on ${ips.map((ip) => `http://${ip}:${PORT}/spike`).join(', ')}`);
});
