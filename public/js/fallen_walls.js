// What fell off the factory's buildings, lying at their feet: heaps of broken concrete and brick dust against the wall, with whole and
// broken bricks, lumps, slabs with their bent reinforcing bars, and planks on them, thinning out over the ground. Drawn only: nothing here
// is solid, and nothing is taller than 0.46 m (a heap must not look like cover). Never in front of a door or an opening: a heap needs solid wall behind all of it.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { MAP_BOXES } from '/shared/map.js';

const TOP = 0.46, CELL = 32; // metres: the tallest; one mesh for this much ground, so what is behind the player is not drawn
const NEAR = MAP_BOXES.filter((b) => !['paving', 'boundary', 'roof', 'catwalk'].includes(b[6]) && b[1] < 1.2 && b[4] > 0.05);
const TALL = NEAR.filter((b) => (b[6] === 'proxy' || b[6] === 'warehouse') && b[4] >= 5 && b[1] < 0.5);
const within = (list, x, z) => list.some((b) => x > b[0] && x < b[3] && z > b[2] && z < b[5]);
const stairs = (x, z) => x > 1.8 && x < 10.2 && Math.abs(z) > 19.2 && Math.abs(z) < 37.8; // the metro's way down

export function fallenWalls(scene, loader) {
  let seed = 6151; const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  const range = (a, b) => a + (b - a) * rnd();
  // ---------- where: along the foot of every tall wall that looks onto open ground
  const heaps = [];
  for (const b of TALL) for (const [axis, plane, sgn, a0, a1] of [['x', b[0], -1, b[2], b[5]], ['x', b[3], 1, b[2], b[5]], ['z', b[2], -1, b[0], b[3]], ['z', b[5], 1, b[0], b[3]]])
    for (let a = a0 + range(0, 2); a < a1; a += range(2, 4)) {
      const L = range(1.4, 3.2), D = range(1.1, 2), at = (s, off) => (axis === 'x' ? [plane + sgn * off, a + s] : [a + s, plane + sgn * off]);
      const [x, z] = at(0, 0); if (heaps.some((h) => Math.hypot(h.x - x, h.z - z) < h.L + L + 0.5)) continue;
      let ok = true;
      for (let s = -L; ok && s <= L; s += 0.3) {
        ok = within(TALL, ...at(s, -0.12)) || within(TALL, ...at(s, -0.35));
        for (const off of [0.25, 0.7, D, D + 0.6]) { const [X, Z] = at(s, off); ok &&= Math.abs(X) < 45 && Math.abs(Z) < 45 && !stairs(X, Z) && !within(NEAR, X, Z); }
      }
      if (ok) heaps.push({ x, z, L, D, H: range(0.28, 0.4), at, axis, sgn, o: rnd() * 9 });
    }
  // height of a heap `s` metres along the wall and `off` metres out from it
  const lump = (s, off, o) => Math.sin(s * 2.3 + o) * Math.cos(off * 3.1 + o * 2) * 0.16 + Math.sin(s * 5.9 - off * 4.3 + o) * 0.09 + Math.sin(s * 13 + off * 11 + o) * 0.05;
  const height = (h, s, off) => { const r = Math.hypot(s / h.L, Math.max(0, off) / h.D) / (0.85 + 0.12 * Math.sin(Math.atan2(off, s) * 5 + h.o) + 0.05 * Math.sin(Math.atan2(off, s) * 17 + h.o * 3)); return r < 1 ? Math.min(0.4, h.H * Math.pow(1 - r, 0.62) * (1 + lump(s, off, h.o))) : -0.03; };
  // ---------- everything of one patch of ground goes into two meshes: the heaps, and the pieces on them
  const cells = new Map(), cellOf = (x, z) => { const k = `${Math.round(x / CELL)}|${Math.round(z / CELL)}`; if (!cells.has(k)) cells.set(k, { ground: [], bits: [] }); return cells.get(k); };
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), one = new THREE.Vector3();
  const rough = (g, amt) => { g = g.index ? g.toNonIndexed() : g; const p = g.attributes.position, seen = new Map(); // each corner pushed in or out: broken, not cast
    for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); const k = v.toArray().map((n) => n.toFixed(3)).join(); if (!seen.has(k)) seen.set(k, 1 + (rnd() - 0.5) * 2 * amt); v.multiplyScalar(seen.get(k)); p.setXYZ(i, v.x, v.y, v.z); }
    g.computeVertexNormals(); g.deleteAttribute('uv'); return g; };
  const many = (n, make) => Array.from({ length: n }, make), any = (list) => list[Math.floor(rnd() * list.length)];
  const CHIP = many(4, () => rough(new THREE.IcosahedronGeometry(0.5, 0), 0.25)), BRICK = many(3, () => rough(new THREE.BoxGeometry(0.22, 0.068, 0.105), 0.05)), HALF = many(4, () => rough(new THREE.BoxGeometry(0.12, 0.068, 0.105, 2, 1, 1), 0.2));
  const LUMP = many(5, () => rough(new THREE.IcosahedronGeometry(0.5, 1), 0.25)), SLAB = many(4, () => rough(new THREE.BoxGeometry(1, 0.09, 0.7, 3, 1, 2), 0.13));
  const PLANK = [rough(new THREE.BoxGeometry(1, 0.03, 0.12, 4, 1, 1), 0.04)], BAR = [rough(new THREE.CylinderGeometry(0.007, 0.007, 1, 5, 1).rotateZ(Math.PI / 2), 0)];
  const lay = (cell, geo, x, y, z, turn, size, rgb) => {
    if (Math.hypot(x + 2.5, z + 12.6) < 1.2 && y > 0.06) return; // (its heap is cut away here: a slab hung in the air)
    const g = geo.clone().applyMatrix4(m4.compose(v.set(x, y, z), q.setFromEuler(e.set(...turn, 'YXZ')), one.set(...size))), n = g.attributes.position, c = new Float32Array(n.count * 3);
    g.computeBoundingBox(); const over = g.boundingBox.max.y - TOP; if (over > 0) g.translate(0, -over, 0);
    for (let i = 0; i < n.count; i++) c.set(rgb, i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(c, 3)); cell.bits.push(g);
  };
  const clay = () => { const k = range(0.55, 1.05); return rnd() < 0.25 ? [0.44 * k, 0.4 * k, 0.36 * k] : [0.45 * k, 0.27 * k, 0.2 * k]; }, grey = () => { const k = range(0.5, 0.95); return [0.4 * k, 0.385 * k, 0.355 * k]; }; // a quarter still has mortar on it
  for (const h of heaps) {
    const cell = cellOf(h.x, h.z), A = 22, B = 9, pos = [], idx = [];
    for (let j = 0; j <= B; j++) for (let i = 0; i <= A; i++) { const s = (i / A * 2 - 1) * h.L * 1.04, off = (j / B) ** 1.2 * h.D * 1.04 - 0.02, [x, z] = h.at(s, off); pos.push(x, height(h, s, off), z);
      if (i < A && j < B) { const p = j * (A + 1) + i, flip = (h.axis === 'x') === (h.sgn > 0); idx.push(...(flip ? [p, p + 1, p + A + 1, p + 1, p + A + 2, p + A + 1] : [p, p + A + 1, p + 1, p + 1, p + A + 1, p + A + 2])); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); cell.ground.push(g);
    const area = h.L * h.D, spot = (far) => { for (let t = 0; t < 12; t++) { const s = range(-1, 1) * h.L * far, off = 0.08 + rnd() ** 1.4 * h.D * far, [x, z] = h.at(s, off); if (Math.hypot(s / h.L, off / h.D) < far && !within(NEAR, x, z) && !stairs(x, z)) return [x, Math.max(0, height(h, s, off)), z]; } return null; };
    const put = (n, far, f) => { for (let k = 0; k < n; k++) { const p = spot(far); if (p) f(...p); } }, yaw = () => rnd() * 6.3;
    put(area * 8, 1.2, (x, y, z) => lay(cell, any(BRICK), x, y + 0.02, z, [range(-0.35, 0.35), yaw(), range(-0.35, 0.35)], [1, 1, 1], clay()));
    put(area * 11, 1.25, (x, y, z) => lay(cell, any(HALF), x, y + 0.02, z, [range(-0.6, 0.6), yaw(), range(-0.6, 0.6)], [range(0.6, 1.1), 1, range(0.7, 1)], clay()));
    put(area * 15, 1.3, (x, y, z) => { const s = 0.05 + 0.2 * rnd() ** 2.2; lay(cell, any(s < 0.13 ? CHIP : LUMP), x, y + s * 0.12, z, [rnd(), yaw(), rnd()], [s * range(1, 1.5), s * 0.65, s], grey()); });
    put(1 + area * 0.5, 0.8, (x, y, z) => { const s = range(0.35, 0.8), t = yaw(), tip = range(0.05, 0.4); lay(cell, any(SLAB), x, y + 0.05, z, [range(-0.15, 0.15), t, tip], [s, 1, s], grey());
      for (let k = 0; k < 3; k++) { const l = range(0.25, 0.5), d = s * 0.42 + l / 2, w = (k - 1) * s * 0.2; lay(cell, BAR[0], x + Math.cos(t) * d + Math.sin(t) * w, y + 0.06 + Math.sin(tip) * d, z - Math.sin(t) * d + Math.cos(t) * w, [0, t + range(-0.3, 0.3), tip + range(-0.3, 0.1)], [l, 1, 1], [0.3, 0.16, 0.09]); } });
    put(rnd() < 0.6 ? 2 : 0, 0.9, (x, y, z) => { const l = range(0.8, 1.7); lay(cell, PLANK[0], x, y + 0.07, z, [range(-0.1, 0.1), yaw(), range(-0.12, 0.12)], [l, 1, range(0.8, 1.3)], [0.36, 0.31, 0.25]); });
  }
  // ---------- both wear photos laid on in metres, dark and damp where they meet the ground
  const photo = (url, metres, colour) => {
    const map = loader.load(url); map.colorSpace = THREE.SRGBColorSpace; map.wrapS = map.wrapT = THREE.RepeatWrapping; map.anisotropy = 4;
    const m = new THREE.MeshLambertMaterial({ map, vertexColors: colour });
    m.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader.replace('void main() {', 'varying float vUp;\nvoid main() {').replace('#include <uv_vertex>', `#include <uv_vertex>
  { vec3 an = abs(normal); vUp = position.y; vMapUv = (an.y > max(an.x, an.z) ? position.xz : an.x > an.z ? position.zy : position.xy) / ${metres.toFixed(2)}; }`);
      sh.fragmentShader = sh.fragmentShader.replace('void main() {', 'varying float vUp;\nvoid main() {').replace('#include <map_fragment>', `#include <map_fragment>
  ${colour ? 'diffuseColor.rgb = vec3(dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11))) * 2.2;' : ''}
  diffuseColor.rgb *= mix(0.6, 1.0, smoothstep(-0.01, 0.1, vUp));`);
    };
    m.customProgramCacheKey = () => 'fallen_walls' + (colour ? '_bits' : ''); return m;
  };
  const ground = photo('/models/mapv2/tex/concrete_debris_diff.webp', 1.6, false), bits = photo('/models/mapv2/factory_concrete.jpg', 0.9, true);
  for (const c of cells.values()) for (const [list, mat, name] of [[c.ground, ground, 'fallen_heaps'], [c.bits, bits, 'fallen_bits']]) {
    const m = new THREE.Mesh(mergeGeometries(list), mat); m.name = name; m.castShadow = m.receiveShadow = true; scene.add(m);
  }
}
