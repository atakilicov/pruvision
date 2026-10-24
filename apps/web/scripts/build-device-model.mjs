// The web panel's 3D Physical Master, built from the enclosure model (`make web-model`).
//
// OpenSCAD exports the front and back cover in their assembly pose; three.js gives
// them creased normals (rounded edges smooth, real edges sharp) and writes one GLB.
// The display is not taken from the STL: its glass and screen are built in the
// scene from the .scad parameters, which go into physical-master.json next to it.
//
// Reads hardware/enclosure/pruvision_enclosure.scad and never edits it.
// Needs openscad (OPENSCAD=…, default `openscad`) and python3.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { STLLoader } from 'three/addons/loaders/STLLoader.js';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

const WEB = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const ENCLOSURE = resolve(WEB, '../../hardware/enclosure');
const SCAD = join(ENCLOSURE, 'pruvision_enclosure.scad');
const BRAND = resolve(WEB, '../../brand');
const OUT = join(WEB, 'public/models');
const OPENSCAD = process.env.OPENSCAD ?? 'openscad';

/** GC9A01 active area (round-ui-spec.md: 240 px over about 32.4 mm). */
const ACTIVE_DIAMETER = 32.4;
/** Faces meeting at more than this stay a sharp edge; the rounded edges step by 9°. */
const CREASE = THREE.MathUtils.degToRad(40);

function scadParams() {
  const script = [
    'import json, sys',
    `sys.path.insert(0, ${JSON.stringify(join(ENCLOSURE, 'tools'))})`,
    'from scad_params import scad_params',
    'print(json.dumps(scad_params()))',
  ].join('\n');
  return JSON.parse(execFileSync('python3', ['-c', script], { encoding: 'utf8' }));
}

function exportStl(part, dir) {
  const file = join(dir, `${part}.stl`);
  try {
    execFileSync(
      OPENSCAD,
      ['--backend=manifold', '--export-format=binstl', '-o', file, '-D', `part="${part}"`, SCAD],
      { stdio: 'pipe' },
    );
  } catch (error) {
    process.stderr.write(error.stderr ?? '');
    throw error;
  }
  return file;
}

/**
 * STL in millimetres, z = 0 on the wall side → centred on the box, indexed, creased
 * normals. `inset` pulls the sides in: the back cover's rim would otherwise lie
 * exactly on the front cover's wall and flicker through it along the seam.
 */
function coverGeometry(file, { depth, width, height }, inset = 0) {
  const data = readFileSync(file);
  const stl = new STLLoader().parse(data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength));
  stl.deleteAttribute('normal');
  stl.translate(0, 0, -depth / 2);
  stl.scale((width - 2 * inset) / width, (height - 2 * inset) / height, 1);
  return mergeVertices(creasedNormals(mergeVertices(stl, 1e-4), CREASE), 1e-4);
}

/**
 * Vertex normals that are smooth across faces meeting at less than `crease` and
 * split at sharper edges (like three's toCreasedNormals), made robust for CAD
 * meshes: the boolean engine leaves slivers a thousandth of a millimetre high,
 * whose cross-product normals point anywhere and drew dark lines across flat
 * faces. A sliver takes the normal of the face beside its longest edge and adds
 * nothing to its corners; other faces count by their angle at the corner.
 */
function creasedNormals(geometry, crease) {
  const pos = geometry.attributes.position;
  const index = geometry.index.array;
  const faces = index.length / 3;
  const v = (i) => new THREE.Vector3().fromBufferAttribute(pos, i);
  const normal = [];
  const sliver = [];
  const longest = [];
  for (let f = 0; f < faces; f++) {
    const [a, b, c] = [v(index[3 * f]), v(index[3 * f + 1]), v(index[3 * f + 2])];
    const cross = new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(c, a));
    const edges = [a.distanceTo(b), b.distanceTo(c), c.distanceTo(a)];
    const e = edges.indexOf(Math.max(...edges));
    normal.push(cross.clone().normalize());
    sliver.push(cross.length() / edges[e] < 2e-3);
    longest.push([index[3 * f + e], index[3 * f + ((e + 1) % 3)]]);
  }
  // Each sliver borrows from the solid face across its longest edge (a chain of slivers passes it on).
  const byEdge = new Map();
  for (let f = 0; f < faces; f++)
    for (let k = 0; k < 3; k++) {
      const i = index[3 * f + k];
      const j = index[3 * f + ((k + 1) % 3)];
      const key = i < j ? `${i}:${j}` : `${j}:${i}`;
      if (!byEdge.has(key)) byEdge.set(key, []);
      byEdge.get(key).push(f);
    }
  for (let pass = 0; pass < 4; pass++)
    for (let f = 0; f < faces; f++) {
      if (sliver[f] !== true) continue;
      const [i, j] = longest[f];
      const other = byEdge.get(i < j ? `${i}:${j}` : `${j}:${i}`).find((g) => g !== f && sliver[g] !== true);
      if (other !== undefined) {
        normal[f] = normal[other].clone();
        sliver[f] = 'borrowed';
      }
    }

  const around = Array.from({ length: pos.count }, () => []);
  for (let f = 0; f < faces; f++) for (let k = 0; k < 3; k++) around[index[3 * f + k]].push(f);
  const corner = (f, vertex) => {
    const k = [0, 1, 2].find((n) => index[3 * f + n] === vertex);
    const p = v(vertex);
    const a = v(index[3 * f + ((k + 1) % 3)]).sub(p);
    const b = v(index[3 * f + ((k + 2) % 3)]).sub(p);
    return a.angleTo(b);
  };
  const limit = Math.cos(crease);
  const out = new Float32Array(faces * 9);
  const positions = new Float32Array(faces * 9);
  for (let f = 0; f < faces; f++)
    for (let k = 0; k < 3; k++) {
      const vertex = index[3 * f + k];
      const sum = new THREE.Vector3();
      for (const g of around[vertex])
        if (!sliver[g] && normal[g].dot(normal[f]) > limit) sum.addScaledVector(normal[g], corner(g, vertex));
      if (sum.lengthSq() === 0) sum.copy(normal[f]);
      sum.normalize();
      out.set([sum.x, sum.y, sum.z], 9 * f + 3 * k);
      positions.set([pos.getX(vertex), pos.getY(vertex), pos.getZ(vertex)], 9 * f + 3 * k);
    }
  const result = new THREE.BufferGeometry();
  result.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  result.setAttribute('normal', new THREE.BufferAttribute(out, 3));
  return result;
}

/**
 * Ambient occlusion baked into vertex colours. Image-based light reaches every
 * surface, so without it the light gap and the inside of the box would look as
 * white as the face. Both covers are voxelised together; each vertex casts rays
 * over its hemisphere and is as dark as the share of rays that hit the model.
 */
function bakeOcclusion(geometries, { refine, voxel = 0.4, rays = 96 }) {
  const envelope = new THREE.Box3();
  for (const g of geometries) envelope.union(g.boundingBox ?? (g.computeBoundingBox(), g.boundingBox));
  const bounds = envelope.clone().expandByScalar(2 * voxel);
  const size = bounds.getSize(new THREE.Vector3());
  const [nx, ny, nz] = [size.x, size.y, size.z].map((s) => Math.ceil(s / voxel));
  const solid = new Uint8Array(nx * ny * nz);
  const cell = (x, y, z) => {
    const i = Math.floor((x - bounds.min.x) / voxel);
    const j = Math.floor((y - bounds.min.y) / voxel);
    const k = Math.floor((z - bounds.min.z) / voxel);
    return i < 0 || j < 0 || k < 0 || i >= nx || j >= ny || k >= nz ? -1 : i + nx * (j + ny * k);
  };

  // Surfaces only: points on every triangle at half the voxel size.
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  for (const g of geometries) {
    const pos = g.attributes.position;
    const index = g.index.array;
    for (let t = 0; t < index.length; t += 3) {
      a.fromBufferAttribute(pos, index[t]);
      b.fromBufferAttribute(pos, index[t + 1]);
      c.fromBufferAttribute(pos, index[t + 2]);
      const n = Math.ceil(Math.max(a.distanceTo(b), b.distanceTo(c), c.distanceTo(a)) / (voxel / 2));
      for (let i = 0; i <= n; i++)
        for (let j = 0; j <= n - i; j++) {
          const u = i / n;
          const v = j / n;
          const w = 1 - u - v;
          solid[cell(a.x * w + b.x * u + c.x * v, a.y * w + b.y * u + c.y * v, a.z * w + b.z * u + c.z * v)] = 1;
        }
    }
  }

  // Evenly spread directions (Fibonacci sphere); each vertex uses its hemisphere, cosine-weighted.
  const dirs = Array.from({ length: rays }, (_, i) => {
    const y = 1 - (2 * (i + 0.5)) / rays;
    const r = Math.sqrt(1 - y * y);
    const phi = i * Math.PI * (3 - Math.sqrt(5));
    return new THREE.Vector3(Math.cos(phi) * r, y, Math.sin(phi) * r);
  });
  const step = voxel / 2;
  const reach = size.length();
  const p = new THREE.Vector3();
  /** Share of the hemisphere above the point that sees out of the model (cosine-weighted). */
  const openness = (position, normal) => {
    let open = 0;
    let total = 0;
    for (const d of dirs) {
      const cos = d.dot(normal);
      if (cos <= 0.05) continue;
      total += cos;
      // Leave the point's own surface voxels first.
      p.copy(position).addScaledVector(normal, 1.5 * voxel);
      let hit = false;
      for (let s = 0; s < reach; s += step) {
        const index = cell(p.x, p.y, p.z);
        if (index < 0) break;
        if (solid[index]) {
          hit = true;
          break;
        }
        p.addScaledVector(d, step);
      }
      if (!hit) open += cos;
    }
    return open / total;
  };
  // Light bouncing off white plastic fills half-open corners, so only nearly closed
  // places (the light gap, the inside) go dark: 1 = the base colour.
  const brightness = (position, normal) =>
    0.06 + 0.94 * THREE.MathUtils.smoothstep(openness(position, normal), 0.04, 0.6);

  return geometries.map((g, part) => {
    // CAD triangles are long slivers, and the shade of their corners would smear
    // across a whole face. An edge is halved while the shade along it is not linear:
    // its ends differ, or its middle differs from their mean (a chord between two dark
    // points under the lip crosses open floor). The inside stays coarse, and so do the
    // parts in `refine` = false (the back cover never turns towards the viewer).
    const positions = Array.from(g.attributes.position.array);
    const normals = Array.from(g.attributes.normal.array);
    let triangles = Array.from(g.index.array);
    const ao = [];
    const vec = (array, i) => new THREE.Vector3(array[3 * i], array[3 * i + 1], array[3 * i + 2]);
    const pending = new Map(); // vertex → shade already sampled as an edge middle
    const fill = () => {
      for (let v = ao.length; v < positions.length / 3; v++)
        ao.push(pending.get(v) ?? brightness(vec(positions, v), vec(normals, v)));
    };
    fill();
    const spot = (i) => `${Math.round(positions[3 * i] * 1e3)},${Math.round(positions[3 * i + 1] * 1e3)},${Math.round(positions[3 * i + 2] * 1e3)}`;
    // Seen from outside: the normal does not point away from the nearest side of the box
    // (the walls of the cavity face the centre).
    const outside = (i) => {
      const at = vec(positions, i);
      const sides = [
        [envelope.max.x - at.x, 0, 1],
        [at.x - envelope.min.x, 0, -1],
        [envelope.max.y - at.y, 1, 1],
        [at.y - envelope.min.y, 1, -1],
        [envelope.max.z - at.z, 2, 1],
        [at.z - envelope.min.z, 2, -1],
      ];
      const [, axis, sign] = sides.reduce((best, side) => (side[0] < best[0] ? side : best));
      return normals[3 * i + axis] * sign > -0.3;
    };
    const edgeKey = (i, j) => [spot(i), spot(j)].sort().join('|');
    // The shade at an edge's middle, per side: along a crease the same edge belongs to
    // faces that look different ways (the top face and the seam's hidden rim).
    const middleShade = new Map();
    const middleOf = (i, j) => {
      const n = vec(normals, i).add(vec(normals, j)).normalize();
      const key = `${edgeKey(i, j)}|${Math.round(n.x * 100)},${Math.round(n.y * 100)},${Math.round(n.z * 100)}`;
      if (!middleShade.has(key))
        middleShade.set(key, brightness(vec(positions, i).add(vec(positions, j)).multiplyScalar(0.5), n));
      return middleShade.get(key);
    };
    for (let round = 0; refine[part] && round < 6; round++) {
      // Decided by position, so both sides of a crease split the same edge.
      const marked = new Set();
      for (let t = 0; t < triangles.length; t += 3)
        for (let e = 0; e < 3; e++) {
          const i = triangles[t + e];
          const j = triangles[t + ((e + 1) % 3)];
          const key = edgeKey(i, j);
          if (marked.has(key) || vec(positions, i).distanceTo(vec(positions, j)) < 0.7) continue;
          if (!outside(i) && !outside(j)) continue;
          const mid = middleOf(i, j);
          if (Math.max(ao[i], ao[j], mid) < 0.2) continue;
          if (Math.abs(ao[i] - ao[j]) > 0.08 || Math.abs(mid - (ao[i] + ao[j]) / 2) > 0.05) marked.add(key);
        }
      if (marked.size === 0) break;
      const middles = new Map();
      const middle = (i, j) => {
        const key = i < j ? `${i}:${j}` : `${j}:${i}`;
        if (!middles.has(key)) {
          const n = vec(normals, i).add(vec(normals, j)).normalize();
          const m = vec(positions, i).add(vec(positions, j)).multiplyScalar(0.5);
          const v = positions.length / 3;
          middles.set(key, v);
          // Same normal on both ends: the middle saw the same hemisphere already.
          if (vec(normals, i).dot(vec(normals, j)) > 0.999) pending.set(v, middleOf(i, j));
          positions.push(m.x, m.y, m.z);
          normals.push(n.x, n.y, n.z);
        }
        return middles.get(key);
      };
      const next = [];
      for (let t = 0; t < triangles.length; t += 3) {
        const [a, b, c] = triangles.slice(t, t + 3);
        const ab = marked.has(edgeKey(a, b)) ? middle(a, b) : -1;
        const bc = marked.has(edgeKey(b, c)) ? middle(b, c) : -1;
        const ca = marked.has(edgeKey(c, a)) ? middle(c, a) : -1;
        const split = (ab >= 0) + (bc >= 0) + (ca >= 0);
        if (split === 0) next.push(a, b, c);
        else if (split === 3) next.push(a, ab, ca, ab, b, bc, ca, bc, c, ab, bc, ca);
        else if (split === 1) {
          if (ab >= 0) next.push(a, ab, c, ab, b, c);
          else if (bc >= 0) next.push(a, b, bc, a, bc, c);
          else next.push(a, b, ca, ca, b, c);
        } else if (ab < 0) next.push(a, b, bc, a, bc, ca, ca, bc, c);
        else if (bc < 0) next.push(a, ab, ca, ab, b, ca, ca, b, c);
        else next.push(a, ab, c, ab, b, bc, ab, bc, c);
      }
      triangles = next;
      fill();
    }

    const refined = new THREE.BufferGeometry();
    refined.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    refined.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    refined.setIndex(triangles);
    const smooth = smoothShade(positions, normals, ao);
    const color = new Uint8Array(smooth.length * 3);
    smooth.forEach((shade, v) => color.fill(Math.round(255 * shade), v * 3, v * 3 + 3));
    refined.setAttribute('color', new THREE.BufferAttribute(color, 3, true));
    return refined;
  });
}

/**
 * Averages the shade over a small patch (0.45 mm) of surface facing the same way.
 * The lip over the light gap is rounded with eight thin stair steps; their risers sit
 * in the gap's shadow and their treads do not, which drew a streaky edge.
 */
function smoothShade(positions, normals, shade, radius = 0.45) {
  const cellOf = (i) =>
    [0, 1, 2].map((k) => Math.floor(positions[3 * i + k] / radius)).join(',');
  const cells = new Map();
  for (let i = 0; i < shade.length; i++) {
    const key = cellOf(i);
    if (!cells.has(key)) cells.set(key, []);
    cells.get(key).push(i);
  }
  return shade.map((own, i) => {
    const [cx, cy, cz] = [0, 1, 2].map((k) => Math.floor(positions[3 * i + k] / radius));
    let sum = own;
    let weight = 1;
    for (let dx = -1; dx <= 1; dx++)
      for (let dy = -1; dy <= 1; dy++)
        for (let dz = -1; dz <= 1; dz++)
          for (const j of cells.get(`${cx + dx},${cy + dy},${cz + dz}`) ?? []) {
            if (j === i) continue;
            const d = Math.hypot(...[0, 1, 2].map((k) => positions[3 * i + k] - positions[3 * j + k]));
            const facing = [0, 1, 2].reduce((s, k) => s + normals[3 * i + k] * normals[3 * j + k], 0);
            if (d >= radius || facing <= 0.3) continue;
            const w = (1 - d / radius) * facing * facing;
            sum += shade[j] * w;
            weight += w;
          }
    return sum / weight;
  });
}

// GLTFExporter writes binary glTF through FileReader, which Node does not have.
globalThis.FileReader ??= class {
  readAsArrayBuffer(blob) {
    blob.arrayBuffer().then((buffer) => {
      this.result = buffer;
      this.onloadend?.();
    });
  }
};

async function main() {
  const p = scadParams();
  const work = mkdtempSync(join(tmpdir(), 'pv-device-model-'));
  try {
    const parts = ['front', 'back'];
    const geometries = bakeOcclusion(
      parts.map((part) => coverGeometry(exportStl(part, work), p, part === 'back' ? 0.08 : 0)),
      { refine: [true, false] },
    );
    const scene = new THREE.Scene();
    const plastic = new THREE.MeshStandardMaterial({ name: 'plastic', vertexColors: true, roughness: 0.6 });
    parts.forEach((part, i) => {
      // 16-bit normals (KHR_mesh_quantization) keep the GLB under 1 MB.
      const normal = geometries[i].attributes.normal;
      const packed = new Int16Array(normal.count * 3);
      for (let k = 0; k < packed.length; k++) packed[k] = Math.round(normal.array[k] * 32767);
      geometries[i].setAttribute('normal', new THREE.BufferAttribute(packed, 3, true));
      const mesh = new THREE.Mesh(geometries[i], plastic);
      mesh.name = part;
      scene.add(mesh);
      console.log(`${part}: ${geometries[i].index.count / 3} triangles, ${geometries[i].attributes.position.count} vertices`);
    });
    const glb = Buffer.from(await new GLTFExporter().parseAsync(scene, { binary: true }));
    writeFileSync(join(OUT, 'physical-master.glb'), glb);

    // The glass sits against the inside of the front plate, seen through the window.
    const layoutFile = join(OUT, 'physical-master.json');
    const previous = existsSync(layoutFile) ? JSON.parse(readFileSync(layoutFile, 'utf8')) : {};
    const layout = {
      units: 'mm',
      source: 'hardware/enclosure/pruvision_enclosure.scad (make web-model)',
      model: `/models/physical-master.glb?v=${createHash('sha256').update(glb).digest('hex').slice(0, 10)}`,
      box: { width: p.width, height: p.height, depth: p.depth, cornerRadius: p.corner_r },
      display: {
        center: [p.display_x, p.display_y, p.depth / 2 - p.front_t],
        windowDiameter: p.window_d,
        activeDiameter: ACTIVE_DIAMETER,
        glassDiameter: p.glass_d,
        frontZ: p.depth / 2,
      },
      // Written by render-device-poster.mjs.
      ...(previous.poster && { poster: previous.poster }),
    };
    writeFileSync(layoutFile, `${JSON.stringify(layout, null, 2)}\n`);
    console.log(`physical-master.glb: ${(glb.length / 1024).toFixed(0)} KB`);

    // The starting screen (01) draws the brand like the firmware does (main/pv_brand.c).
    mkdirSync(join(OUT, 'brand'), { recursive: true });
    for (const name of ['pruvision-mark.svg', 'pruvision-wordmark.svg'])
      copyFileSync(join(BRAND, name), join(OUT, 'brand', name));
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

await main();
