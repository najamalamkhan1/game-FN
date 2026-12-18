// Compares what you see with what you collide with, at waist height across the map.
//  walk-through: a visible surface with no collision box behind it (you pass through it)
//  invisible:    a collision box with nothing drawn there (an invisible wall)
// Usage: node tools/audit-map.mjs [y=0.9] [step=1]
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';
import { MAP_BOXES } from '../shared/map.js';
import { raycastMap } from '../shared/physics.js';

const Y = +(process.argv[2] ?? 0.9), STEP = +(process.argv[3] ?? 1);
await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });

// same placement as public/js/district.js
const PLACED = [['factory', [-26, 0.025, 0], 48], ['hall', [26, -0.09, 8.8], 1.6]];
const tris = []; // [ax,ay,az,bx,by,bz,cx,cy,cz,name]
const mul = (m, x, y, z) => [m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14]];
for (const [name, [px, py, pz], s] of PLACED) {
  const doc = await io.read(new URL(`../public/models/district/${name}.glb`, import.meta.url).pathname.replace(/^\/(\w:)/, '$1'));
  for (const node of doc.getRoot().listNodes()) {
    const mesh = node.getMesh(); if (!mesh) continue;
    const m = node.getWorldMatrix();
    for (const prim of mesh.listPrimitives()) {
      if (prim.getMode() !== 4) continue;
      const pos = prim.getAttribute('POSITION'), idx = prim.getIndices();
      const P = [];
      const el = [];
      for (let i = 0; i < pos.getCount(); i++) { pos.getElement(i, el); const w = mul(m, el[0], el[1], el[2]); P.push([w[0] * s + px, w[1] * s + py, w[2] * s + pz]); }
      const n = idx ? idx.getCount() : pos.getCount();
      for (let i = 0; i + 2 < n; i += 3) {
        const a = P[idx ? idx.getScalar(i) : i], b = P[idx ? idx.getScalar(i + 1) : i + 1], c = P[idx ? idx.getScalar(i + 2) : i + 2];
        // only triangles that reach waist height matter
        if (Math.max(a[1], b[1], c[1]) < Y - 0.05 || Math.min(a[1], b[1], c[1]) > Y + 0.05) continue;
        tris.push([...a, ...b, ...c, name]);
      }
    }
  }
}
// grid of triangle indices by x/z cell
const G = new Map(), key = (i, j) => i * 10000 + j;
tris.forEach((t, k) => {
  const x0 = Math.floor(Math.min(t[0], t[3], t[6])), x1 = Math.floor(Math.max(t[0], t[3], t[6]));
  const z0 = Math.floor(Math.min(t[2], t[5], t[8])), z1 = Math.floor(Math.max(t[2], t[5], t[8]));
  for (let i = x0; i <= x1; i++) for (let j = z0; j <= z1; j++) { const kk = key(i, j); if (!G.has(kk)) G.set(kk, []); G.get(kk).push(k); }
});
function rayTri(o, d, t) { // Moller-Trumbore, two-sided
  const e1 = [t[3] - t[0], t[4] - t[1], t[5] - t[2]], e2 = [t[6] - t[0], t[7] - t[1], t[8] - t[2]];
  const p = [d[1] * e2[2] - d[2] * e2[1], d[2] * e2[0] - d[0] * e2[2], d[0] * e2[1] - d[1] * e2[0]];
  const det = e1[0] * p[0] + e1[1] * p[1] + e1[2] * p[2]; if (Math.abs(det) < 1e-9) return null;
  const inv = 1 / det, s = [o[0] - t[0], o[1] - t[1], o[2] - t[2]];
  const u = (s[0] * p[0] + s[1] * p[1] + s[2] * p[2]) * inv; if (u < 0 || u > 1) return null;
  const q = [s[1] * e1[2] - s[2] * e1[1], s[2] * e1[0] - s[0] * e1[2], s[0] * e1[1] - s[1] * e1[0]];
  const v = (d[0] * q[0] + d[1] * q[1] + d[2] * q[2]) * inv; if (v < 0 || u + v > 1) return null;
  const tt = (e2[0] * q[0] + e2[1] * q[1] + e2[2] * q[2]) * inv; return tt > 0 ? tt : null;
}
function visualHit(x, z, dx, dz, far) {
  let best = null, who = '';
  const seen = new Set();
  for (let s = 0; s <= far; s += 0.5) {
    const cx = Math.floor(x + dx * s), cz = Math.floor(z + dz * s);
    for (const k of G.get(key(cx, cz)) || []) {
      if (seen.has(k)) continue; seen.add(k);
      const t = rayTri([x, Y, z], [dx, 0, dz], tris[k]);
      if (t !== null && t <= far && (best === null || t < best)) { best = t; who = tris[k][9]; }
    }
  }
  return best === null ? null : { t: best, who };
}
const walk = [], inv = [];
const FAR = STEP;
for (let x = -45.5; x <= 45.5; x += STEP) for (let z = -45.5; z <= 45.5; z += STEP) {
  for (const [dx, dz] of [[1, 0], [0, 1]]) {
    const v = visualHit(x, z, dx, dz, FAR), c = raycastMap(MAP_BOXES, x, Y, z, dx, 0, dz, FAR + 0.6);
    if (v && !c) walk.push([x, z, dx ? 'x' : 'z', v.who]);
  }
}
// collision boxes with no geometry: does any GLB triangle or code-built item occupy it? (only boxes typed 'proxy' are pure collision)
for (const b of MAP_BOXES) {
  if (b[6] !== 'proxy' || b[1] > Y || b[4] < Y) continue;
  const cx = (b[0] + b[3]) / 2, cz = (b[2] + b[5]) / 2, w = b[3] - b[0], d = b[5] - b[2];
  const hasVisual = visualHit(b[0] - 0.3, cz, 1, 0, w + 0.6) || visualHit(cx, b[2] - 0.3, 0, 1, d + 0.6);
  if (!hasVisual) inv.push(b.slice(0, 6).map((n) => +n.toFixed(2)));
}
// cluster walk-through hits into areas
const cells = new Map();
for (const [x, z, , who] of walk) { const k = `${Math.round(x / 4) * 4},${Math.round(z / 4) * 4}`; cells.set(k, (cells.get(k) || { n: 0, who }) ); cells.get(k).n++; }
console.log(`triangles at y=${Y}: ${tris.length}`);
console.log(`walk-through rays: ${walk.length} in ${cells.size} areas (4 m cells)`);
console.log([...cells.entries()].sort((a, b) => b[1].n - a[1].n).slice(0, 40).map(([k, v]) => `${k}:${v.n}:${v.who}`).join('  '));
console.log(`proxy collision boxes at y=${Y} with no visible geometry: ${inv.length}`);
console.log(inv.slice(0, 30).map((b) => JSON.stringify(b)).join('\n'));
