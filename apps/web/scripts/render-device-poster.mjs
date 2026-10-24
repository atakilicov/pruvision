// The poster of the 3D Physical Master: what the panel shows while the model loads
// and instead of it when WebGL is missing (`make web-model`, after build-device-model).
//
// Headless Chrome renders the scene with the panel's own scene code
// (src/features/devices/model/scene.ts, compiled here with TypeScript), with the
// screen off and the device at rest. Writes public/models/physical-master.png and
// the screen's place on it into physical-master.json, where the panel draws the
// live display over the poster.
//
//   node scripts/render-device-poster.mjs [--dark] [--pose=x,y] [--out=file.png]
// --dark, --pose and --out are for looking at the scene; the poster is the default.
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import ts from 'typescript';

const WEB = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const THREE_DIR = resolve(dirname(createRequire(join(WEB, 'package.json')).resolve('three')), '..');
const MODELS = join(WEB, 'public/models');
const SIZE = Number(process.argv.find((a) => a.startsWith("--size="))?.slice(7) ?? 1024);

const args = Object.fromEntries(
  process.argv.slice(2).map((arg) => {
    const [key, value] = arg.replace(/^--/, '').split('=');
    return [key, value ?? true];
  }),
);
const pose = args.pose ? args.pose.split(',').map(Number) : null;
const poster = !args.dark && !pose && !args.out;

const TYPES = { '.js': 'text/javascript', '.json': 'application/json', '.glb': 'model/gltf-binary' };

const page = /* html */ `<!doctype html>
<meta charset="utf-8">
<style>html,body{margin:0;background:transparent}canvas{display:block}</style>
<script type="importmap">
{ "imports": { "three": "/three/build/three.module.js", "three/addons/": "/three/examples/jsm/" } }
</script>
<canvas width="${SIZE}" height="${SIZE}" style="width:${SIZE}px;height:${SIZE}px"></canvas>
<script type="module">
  import * as THREE from 'three';
  import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
  import { buildDevice, configureRenderer, placeCamera, SCREEN_DEPTH, studioEnvironment } from '/scene.js';

  const layout = await (await fetch('/models/physical-master.json')).json();
  const canvas = document.querySelector('canvas');
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1);
  renderer.setSize(${SIZE}, ${SIZE}, false);
  configureRenderer(renderer);
  const scene = new THREE.Scene();
  scene.environment = studioEnvironment(renderer);
  scene.environmentIntensity = ${args.dark ? 0.55 : 1};
  const camera = new THREE.PerspectiveCamera();
  placeCamera(camera, layout);
  const gltf = await new GLTFLoader().loadAsync('/models/physical-master.glb');
  const device = buildDevice(gltf.scene, layout);
  ${pose ? `device.pivot.rotation.set(${pose[0]}, ${pose[1]}, 0);` : ''}
  scene.add(device.root);
  scene.updateMatrixWorld(true);
  device.shadow.update(renderer, scene);
  renderer.render(scene, camera);

  // Image positions (0–1) of points on the device at rest.
  const toImage = (x, y, z) => {
    const p = new THREE.Vector3(x, y, z).applyMatrix4(device.pivot.matrixWorld).project(camera);
    return [(p.x + 1) / 2, (1 - p.y) / 2];
  };
  // The screen: its centre, and where its right and its downward radius land
  // (a circle seen at an angle is an ellipse, drawn with an affine matrix).
  const { center, activeDiameter } = layout.display;
  const r = activeDiameter / 2;
  const z = center[2] - SCREEN_DEPTH;
  const [cx, cy] = toImage(center[0], center[1], z);
  const [rx, ry] = toImage(center[0] + r, center[1], z);
  const [dx, dy] = toImage(center[0], center[1] - r, z);
  // The box around the whole device, for slots that the device should fill.
  const { width, height, depth } = layout.box;
  const corners = [];
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1])
    corners.push(toImage((sx * width) / 2, (sy * height) / 2, (sz * depth) / 2));
  const xs = corners.map((c) => c[0]);
  const ys = corners.map((c) => c[1]);
  window.poster = {
    screen: { cx, cy, right: [rx - cx, ry - cy], down: [dx - cx, dy - cy] },
    device: { x: Math.min(...xs), y: Math.min(...ys), width: Math.max(...xs) - Math.min(...xs), height: Math.max(...ys) - Math.min(...ys) },
  };
</script>`;

const server = createServer((request, response) => {
  const path = decodeURIComponent(new URL(request.url, 'http://x').pathname);
  try {
    let body;
    let type = TYPES[extname(path)];
    if (path === '/') {
      body = page;
      type = 'text/html';
    } else if (path === '/scene.js') {
      const source = readFileSync(join(WEB, 'src/features/devices/model/scene.ts'), 'utf8');
      body = ts.transpileModule(source, {
        compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
      }).outputText;
    } else if (path.startsWith('/three/')) {
      body = readFileSync(join(THREE_DIR, normalize(path.slice('/three/'.length))));
    } else if (path.startsWith('/models/')) {
      body = readFileSync(join(MODELS, normalize(path.slice('/models/'.length))));
    } else throw new Error('not found');
    response.writeHead(200, { 'content-type': type ?? 'application/octet-stream' });
    response.end(body);
  } catch {
    response.writeHead(404);
    response.end();
  }
});
await new Promise((done) => server.listen(0, '127.0.0.1', done));

const browser = await chromium.launch({ channel: 'chrome' });
try {
  const tab = await browser.newPage({ viewport: { width: SIZE, height: SIZE } });
  tab.on('pageerror', (error) => console.error(error));
  await tab.goto(`http://127.0.0.1:${server.address().port}/`);
  const { screen, device } = await tab.waitForFunction(() => window.poster).then((handle) => handle.jsonValue());
  const file = args.out ? resolve(args.out) : join(MODELS, 'physical-master.png');
  await tab.locator('canvas').screenshot({ path: file, omitBackground: true });
  console.log(`wrote ${file}`);
  if (poster) {
    const layoutFile = join(MODELS, 'physical-master.json');
    const layout = JSON.parse(readFileSync(layoutFile, 'utf8'));
    const round = (v) => Math.round(v * 10000) / 10000;
    const radius = Math.hypot(...screen.right);
    layout.poster = {
      file: `/models/physical-master.png?v=${createHash('sha256').update(readFileSync(file)).digest('hex').slice(0, 10)}`,
      size: SIZE,
      // Fractions of the image. The screen is a circle of `radius` at (cx, cy), skewed by
      // `matrix` (CSS matrix(a, b, c, d) without translation) into the ellipse it appears as.
      screen: {
        cx: round(screen.cx),
        cy: round(screen.cy),
        radius: round(radius),
        matrix: [...screen.right, ...screen.down].map((v) => round(v / radius)),
      },
      device: Object.fromEntries(Object.entries(device).map(([k, v]) => [k, round(v)])),
    };
    writeFileSync(layoutFile, `${JSON.stringify(layout, null, 2)}\n`);
  }
} finally {
  await browser.close();
  server.close();
}
