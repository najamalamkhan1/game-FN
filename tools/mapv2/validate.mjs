// Map v2 validator: checks a Blender export against the gameplay collision boxes.
//   node tools/mapv2/validate.mjs <raw.glb> [--require type,type,...] [--quiet]
// Run it on the raw Blender export, before gltf-transform (instancing drops the node tags).
// Tags are set in Blender with tools/blender/mapv2_lib.py (see the rules there).
//
// Errors (exit 1):
//   exact    object bounds differ from its boxes by more than fl_tol on any side
//   ghost    object sticks out of its boxes: you would see cover that bullets and players pass through
//   air      collision is much bigger than the object: an invisible wall
//   untagged a mesh with neither fl_box nor fl_decor
//   cover    decor (no collision) big enough to look like cover where players stand
//   missing  a box of a --require type that no object draws
//   index    fl_box names a box that does not exist
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';
import { MAP_BOXES, MAP_HALF, PLATFORM } from '../../shared/map.js';

const args = process.argv.slice(2);
const file = args.find((a) => !a.startsWith('--') && args[args.indexOf(a) - 1] !== '--require');
const require = (args[args.indexOf('--require') + 1] || '').split(',').filter((s) => args.includes('--require') && s);
const quiet = args.includes('--quiet');
if (!file) { console.error('usage: node tools/mapv2/validate.mjs <raw.glb> [--require type,...]'); process.exit(2); }

await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
const doc = await io.read(file);

const empty = () => ({ min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] });
const grow = (a, p) => { for (let k = 0; k < 3; k++) { a.min[k] = Math.min(a.min[k], p[k]); a.max[k] = Math.max(a.max[k], p[k]); } };
const mul = (m, p) => [0, 1, 2].map((k) => m[k] * p[0] + m[4 + k] * p[1] + m[8 + k] * p[2] + m[12 + k]);
const f2 = (n) => (Math.round(n * 100) / 100).toFixed(2);
const fmt = (b) => `[${b.min.map(f2)} .. ${b.max.map(f2)}]`;

// world bounds of one node's own mesh (exact: every vertex through the world matrix)
let instanced = 0;
function meshBounds(node) {
  const mesh = node.getMesh(); if (!mesh) return null;
  if (node.getExtension('EXT_mesh_gpu_instancing')) instanced++;
  const m = node.getWorldMatrix(), b = empty(), el = [];
  for (const prim of mesh.listPrimitives()) {
    const pos = prim.getAttribute('POSITION');
    for (let i = 0; i < pos.getCount(); i++) grow(b, mul(m, pos.getElement(i, el)));
  }
  return b;
}
function subtreeBounds(node) {
  const b = empty(); let any = false;
  const walk = (n) => { const mb = meshBounds(n); if (mb) { grow(b, mb.min); grow(b, mb.max); any = true; } n.listChildren().forEach(walk); };
  walk(node);
  return any ? b : null;
}

const boxB = (i) => ({ min: MAP_BOXES[i].slice(0, 3), max: MAP_BOXES[i].slice(3, 6) });
const errors = [], warnings = [], covered = new Set(), claims = new Map();
const err = (kind, name, msg) => errors.push(`${kind.padEnd(8)} ${name}: ${msg}`);

// a node counts as tagged if it or an ancestor carries the tag; the topmost tag wins
const tagOf = (n) => { const e = n.getExtras() || {}; return e.fl_box != null ? 'box' : e.fl_decor ? 'decor' : null; };
const handled = new Set();
let objects = 0, decorCount = 0;
function visit(node) {
  const kind = tagOf(node), name = node.getName() || '(unnamed)';
  if (kind) {
    (function all(n) { handled.add(n); n.listChildren().forEach(all); })(node);
    const vb = subtreeBounds(node);
    if (!vb) { warnings.push(`empty    ${name}: tagged but has no mesh`); return; }
    const e = node.getExtras();
    if (kind === 'decor') { decorCount++; checkDecor(name, vb, e); return; }
    objects++;
    const ids = String(e.fl_box).split(',').map(Number);
    if (ids.some((i) => !Number.isInteger(i) || i < 0 || i >= MAP_BOXES.length)) return err('index', name, `fl_box "${e.fl_box}"`);
    const cb = empty(); for (const i of ids) { const b = boxB(i); grow(cb, b.min); grow(cb, b.max); covered.add(i); claims.set(i, (claims.get(i) || 0) + 1); }
    const tol = e.fl_tol ?? 0.05, fit = e.fl_fit || 'exact', axis = 'xyz';
    if (fit === 'exact') {
      const bad = [];
      for (let k = 0; k < 3; k++) {
        if (Math.abs(vb.min[k] - cb.min[k]) > tol) bad.push(`${axis[k]}min ${f2(vb.min[k] - cb.min[k])}`);
        if (Math.abs(vb.max[k] - cb.max[k]) > tol) bad.push(`${axis[k]}max ${f2(vb.max[k] - cb.max[k])}`);
      }
      if (bad.length) err('exact', name, `${bad.join(', ')} m (visual ${fmt(vb)} vs boxes ${fmt(cb)})`);
    } else if (fit === 'inside') {
      const out = [];
      for (let k = 0; k < 3; k++) {
        if (vb.min[k] < cb.min[k] - tol) out.push(`${axis[k]}min ${f2(cb.min[k] - vb.min[k])}`);
        if (vb.max[k] > cb.max[k] + tol) out.push(`${axis[k]}max ${f2(vb.max[k] - cb.max[k])}`);
      }
      if (out.length) err('ghost', name, `sticks out ${out.join(', ')} m (visual ${fmt(vb)} vs boxes ${fmt(cb)})`);
      const fill = e.fl_fill ?? 0.7, thin = [];
      for (const k of [0, 2]) { const r = (vb.max[k] - vb.min[k]) / (cb.max[k] - cb.min[k]); if (r < fill) thin.push(`${axis[k]} ${Math.round(r * 100)}%`); }
      if (cb.max[1] - vb.max[1] > 0.15) thin.push(`top ${f2(cb.max[1] - vb.max[1])} m short`);
      if (thin.length) err('air', name, `visual fills only ${thin.join(', ')} of its collision`);
    } else if (fit === 'top') {
      // a surface drawn on top of a slab (ground): same footprint, at the slab's top height
      const bad = [];
      for (const k of [0, 2]) {
        if (Math.abs(vb.min[k] - cb.min[k]) > tol) bad.push(`${axis[k]}min ${f2(vb.min[k] - cb.min[k])}`);
        if (Math.abs(vb.max[k] - cb.max[k]) > tol) bad.push(`${axis[k]}max ${f2(vb.max[k] - cb.max[k])}`);
      }
      if (Math.abs(vb.max[1] - cb.max[1]) > 0.02 || vb.min[1] < cb.max[1] - 0.02) bad.push(`height ${f2(vb.min[1])}..${f2(vb.max[1])} vs top ${f2(cb.max[1])}`);
      if (bad.length) err('exact', name, `surface ${bad.join(', ')} (visual ${fmt(vb)} vs boxes ${fmt(cb)})`);
    } else err('index', name, `unknown fl_fit "${fit}"`);
    return;
  }
  if (node.getMesh() && !handled.has(node)) err('untagged', name, `mesh at ${fmt(meshBounds(node))} has no fl_box or fl_decor`);
  node.listChildren().forEach(visit);
}

// Decor must not look like cover: inside the yard, reaching body height above a floor
// (ground 0 or the metro platform), wider than 0.35 m both ways and taller than 0.5 m.
function checkDecor(name, b, e) {
  if (e.fl_ok) return; // a documented exception, e.g. fl_ok="glass, see-through"
  const inYard = b.max[0] > -MAP_HALF && b.min[0] < MAP_HALF && b.max[2] > -MAP_HALF && b.min[2] < MAP_HALF;
  const body = [[0, 1.8], [PLATFORM, PLATFORM + 1.8]].some(([lo, hi]) => b.max[1] > lo + 0.3 && b.min[1] < hi);
  const w = b.max[0] - b.min[0], d = b.max[2] - b.min[2], h = b.max[1] - b.min[1];
  if (inYard && body && w > 0.35 && d > 0.35 && h > 0.5) err('cover', name, `decor ${f2(w)}x${f2(d)}x${f2(h)} m at ${fmt(b)} looks like cover but has no collision`);
}

for (const scene of doc.getRoot().listScenes()) scene.listChildren().forEach(visit);

for (const t of require) {
  const miss = MAP_BOXES.map((b, i) => [b, i]).filter(([b, i]) => b[6] === t && !covered.has(i)).map(([, i]) => i);
  if (miss.length) err('missing', t, `${miss.length} box(es) not drawn: ${miss.slice(0, 12).join(',')}${miss.length > 12 ? ',...' : ''}`);
}
for (const [i, n] of claims) if (n > 1) warnings.push(`double    box ${i} (${MAP_BOXES[i][6]}) is drawn by ${n} objects`);
if (instanced) warnings.push(`instanced ${instanced} node(s) use EXT_mesh_gpu_instancing: validate the raw Blender export instead`);

const byType = {};
for (const i of covered) byType[MAP_BOXES[i][6]] = (byType[MAP_BOXES[i][6]] || 0) + 1;
const total = {}; for (const b of MAP_BOXES) total[b[6]] = (total[b[6]] || 0) + 1;
console.log(`${file}\n  ${objects} tagged objects, ${decorCount} decor, ${covered.size}/${MAP_BOXES.length} boxes drawn`);
if (!quiet) console.log('  drawn by type: ' + Object.keys(byType).sort().map((t) => `${t} ${byType[t]}/${total[t]}`).join(', '));
for (const w of warnings) console.log('  warn  ' + w);
for (const e of errors.slice(0, 60)) console.log('  ERROR ' + e);
if (errors.length > 60) console.log(`  ... ${errors.length - 60} more errors`);
console.log(errors.length ? `FAIL: ${errors.length} error(s)` : 'PASS');
process.exit(errors.length ? 1 : 0);
