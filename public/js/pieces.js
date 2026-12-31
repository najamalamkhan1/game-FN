// Tools for building a map's look out of code (port_build.js, port_decay.js, deadfront_*.js): pieces merged by material and place,
// and small things sown by the hundred (grass, stones). Nothing here knows a map.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { boxGeometry } from './plain_map.js';

// collects pieces per material and per 32 m of ground, so what is out of view is not drawn
export class Pieces {
  constructor() { this.parts = new Map(); }
  put(mat, g, x, z) { const k = `${mat}|${Math.round(x / 32)}|${Math.round(z / 32)}`; if (!this.parts.has(k)) this.parts.set(k, []); this.parts.get(k).push(g); }
  box(mat, x0, y0, z0, x1, y1, z1, tile = 2.5, each = false) { this.put(mat, boxGeometry([[x0, y0, z0, x1, y1, z1]], tile, each), (x0 + x1) / 2, (z0 + z1) / 2); }
  beam(mat, a, b, w, h = w) { // a bar from a to b
    const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), L = A.distanceTo(B), g = new THREE.BoxGeometry(w, h, L), m = new THREE.Matrix4().lookAt(A, B, Math.abs(B.y - A.y) > 0.99 * L ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0));
    m.setPosition((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2); this.put(mat, g.applyMatrix4(m), (a[0] + b[0]) / 2, (a[2] + b[2]) / 2);
  }
  tube(mat, x, y0, y1, z, r, n = 12, top = r) { this.put(mat, new THREE.CylinderGeometry(top, r, y1 - y0, n).translate(x, (y0 + y1) / 2, z), x, z); }
  rope(mat, pts, r) { this.put(mat, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p))), pts.length * 8, r, 6), pts[0][0], pts[0][2]); }
  add(root, M, { shadow = true } = {}) { for (const [k, list] of this.parts) { const name = k.split('|')[0], m = new THREE.Mesh(list.length > 1 ? mergeGeometries(list) : list[0], M[name]); m.name = k; m.castShadow = shadow && name !== 'pane_light'; m.receiveShadow = shadow; root.add(m); } }
}

// what grows and what lies about, with the map's own dice (rnd: 0..1)
export function growing(rnd) {
  const range = (a, b) => a + (b - a) * rnd();
  function blades(n, spread, tall, wide, droop) { // a tuft: every blade three triangles, lit as the ground is; every other one goes early with distance (`early`)
    const pos = [], nor = [], col = [], early = [], idx = [];
    for (let k = 0; k < n; k++) {
      const a = rnd() * 6.283, r = spread * Math.sqrt(rnd()), h = tall * range(0.45, 1), l = droop * range(0.3, 1), w = wide * range(0.6, 1), x = Math.cos(a) * r, z = Math.sin(a) * r, b = a + range(-0.9, 0.9), dx = Math.cos(b), dz = Math.sin(b), sx = -dz * w / 2, sz = dx * w / 2;
      const m = [x + dx * l * 0.35, h * 0.62, z + dz * l * 0.35], t = [x + dx * l, h * (1 - 0.35 * l / tall * 0.6), z + dz * l], A = [x - sx, 0, z - sz], B = [x + sx, 0, z + sz], C = [m[0] - sx * 0.8, m[1], m[2] - sz * 0.8], D = [m[0] + sx * 0.8, m[1], m[2] + sz * 0.8], q = range(0.75, 1.1);
      const o = pos.length / 3, soon = k >= n / 2 ? 1 : 0; idx.push(o, o + 1, o + 3, o, o + 3, o + 2, o + 2, o + 3, o + 4); for (const v of [A, B, C, D, t]) { early.push(soon); const e = Math.hypot(dx * 0.35, 0.94, dz * 0.35), g = v === t ? 1.15 * q : v === C || v === D ? 0.85 * q : 0.32; pos.push(...v); nor.push(dx * 0.35 / e, 0.94 / e, dz * 0.35 / e); col.push(g, g, g); }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setAttribute('early', new THREE.Float32BufferAttribute(early, 1)); g.setIndex(idx);
    // the same without the blades that are gone by then, for far()
    const thin = g.userData.thin = new THREE.BufferGeometry(); for (const [k, a] of Object.entries(g.attributes)) thin.setAttribute(k, a); thin.setIndex(idx.slice(0, Math.ceil(n / 2) * 9)); return g;
  }
  const rock = (g, amt) => { g = g.index ? g.toNonIndexed() : g; const p = g.attributes.position, v = new THREE.Vector3(), seen = new Map();
    for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); const k = v.toArray().map((a) => a.toFixed(3)).join(); if (!seen.has(k)) seen.set(k, 1 + (rnd() - 0.5) * 2 * amt); v.multiplyScalar(seen.get(k)); p.setXYZ(i, v.x, v.y, v.z); } g.computeVertexNormals(); return g; };
  return { blades, rock };
}
export const quarter = (g, v) => { const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, (v % 2) / 2 + uv.getX(i) / 2, 0.5 - Math.floor(v / 2) / 2 + uv.getY(i) / 2); return g; }; // one of the four marks of a decal picture


// Towards the distance from which they are left out, small things shrink to nothing: none is seen to appear.
const THIN = 24;
export const sink = (sh, seen, thins) => { sh.vertexShader = (thins ? 'attribute float early;\n' : '') + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
  float away = distance((modelMatrix * instanceMatrix[3]).xyz, cameraPosition); transformed *= 1.0 - smoothstep(${seen - 12}.0, ${seen}.0, away);${thins ? ` transformed *= 1.0 - early * smoothstep(${THIN - 11}.0, ${THIN}.0, away);` : ''}`); };
export function sower(G, CELL = 32) {
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), V = (...a) => new THREE.Vector3(...a);
  return (name, geo, mat, items, { order = 0, seen = 0, cell = CELL } = {}) => { const cells = new Map(); for (const i of items) { const k = seen ? `${Math.round(i[0] / cell)}|${Math.round(i[2] / cell)}` : ''; if (!cells.has(k)) cells.set(k, []); cells.get(k).push(i); }
    for (const list of cells.values()) { const m = new THREE.InstancedMesh(geo, mat, list.length); list.forEach(([x, y, z, r, s, c], i) => { m.setMatrixAt(i, m4.compose(V(x, y, z), q.setFromEuler(e.set(...r, 'YXZ')), V(...s))); if (c) m.setColorAt(i, c); }); m.name = name; m.receiveShadow = true; m.renderOrder = order; m.computeBoundingSphere(); if (seen) m.userData.seen = seen; m.userData.full = geo; G.add(m); } };
}
export function far(G, eye) { for (const m of G.userData.far) { const s = m.boundingSphere, d = s.center.distanceTo(eye) - s.radius, { full, seen } = m.userData; m.visible = d < seen; if (full.userData.thin) m.geometry = d > THIN ? full.userData.thin : full; } }
