// Twenty years of neglect in the Abandoned Port: mud and grit at the foot of things, holes in the road, weeds, rubble, sheets fallen
// from the roof, scrap. Only to be seen: nothing here is solid, and nothing standing where one can walk is above 0.5 m.
// Every mark has its cause in the map: roof holes (port_shape.js), walls, torn hull, drums, rails.
import * as THREE from 'three';
import { MAP_BOXES, SPAWNS } from '/shared/port.js';
import { intoTheGrain, multiply, potholes } from './ground_marks.js';
import { dice, graffitiAtlas, planes, vineTexture } from './metro_decay.js';
import { roofHoles } from './port_shape.js';
import { wear } from './port_wear.js';

const SPAN = 96, CELL = 32;
let seed = 11;
const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }, range = (a, b) => a + (b - a) * rnd();
const h2 = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
const lumps = (x, y) => { const i = Math.floor(x), j = Math.floor(y), u = (x - i) ** 2 * (3 - 2 * (x - i)), v = (y - j) ** 2 * (3 - 2 * (y - j)); return (h2(i, j) * (1 - u) + h2(i + 1, j) * u) * (1 - v) + (h2(i, j + 1) * (1 - u) + h2(i + 1, j + 1) * u) * v; };

const SOLID = MAP_BOXES.filter((b) => b[1] < 0.4 && b[4] > 0.15 && b[6] !== 'fence');
const blocked = (x, z, r) => SOLID.some((b) => x > b[0] - r && x < b[3] + r && z > b[2] - r && z < b[5] + r);
const hall = (x, z) => x > -46.9 && x < -22.5 && Math.abs(z) < 22.5, hold = (x, z) => x > 30.5 && x < 39 && Math.abs(z) < 21.5;
const inside = (x, z) => x > -46.9 && x < 39.8 && Math.abs(z) < 46.9, open = (x, z) => inside(x, z) && !hall(x, z) && !hold(x, z) && !(x < -22 && Math.abs(z) < 23) && !(x > 30 && Math.abs(z) < 22);
const RAILS = [20.4, 28.2], asphalt = (x, z) => open(x, z) && x < 18.8, quay = (x, z) => open(x, z) && x > 21.8 && x < 38.5 && Math.abs(x - 28.2) > 1.4;
const home = [...SPAWNS.A, ...SPAWNS.B, ...SPAWNS.FFA], clear = (zone) => (x, z) => zone(x, z) && home.every((s) => Math.hypot(s[0] - x, s[1] - z) > 1.8); // nobody starts inside a drum
const pick = (zone, n, r) => { const out = []; for (let k = 0; k < n; k++) for (let t = 0; t < 60; t++) { const x = range(-47, 40), z = range(-47, 47); if (zone(x, z) && !blocked(x, z, r)) { out.push([x, z]); break; } } return out; };
// along the foot of everything standing: fn(x, z, normal x, normal z, box), about every `step` metres, `off` metres away from it
const feet = (step, off, fn) => { for (const b of SOLID) for (const [nx, nz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const [a0, a1] = nx ? [b[2], b[5]] : [b[0], b[3]];
  for (let a = a0 + rnd() * step; a < a1; a += step * range(0.6, 1.4)) { const d = off * rnd() + 0.04, x = nx ? (nx > 0 ? b[3] : b[0]) + nx * d : a, z = nx ? a : (nz > 0 ? b[5] : b[2]) + nz * d; if (inside(x, z) && !blocked(x, z, 0)) fn(x, z, nx, nz, b); } } };

// the picture groundLayers() reads: red how near something stands (there the wind and the rain leave the dirt), green rain through the roof
export function footMap() {
  const N = 256, c = SPAN / N, R = 2.2, near = new Float32Array(N * N), wet = new Float32Array(N * N), at = (v) => (v + 0.5) * c - SPAN / 2, cell = (v) => Math.max(0, Math.min(N - 1, Math.floor((v + SPAN / 2) / c)));
  const round = (x0, z0, x1, z1, r, f) => { for (let j = cell(z0 - r); j <= cell(z1 + r); j++) for (let i = cell(x0 - r); i <= cell(x1 + r); i++) { const x = at(i), z = at(j), d = Math.hypot(Math.max(x0 - x, 0, x - x1), Math.max(z0 - z, 0, z - z1)); if (d < r) f(j * N + i, 1 - d / r); } };
  for (const b of SOLID) if (b[3] - b[0] > 1.2 || b[5] - b[2] > 1.2) round(b[0], b[2], b[3], b[5], R, (k, v) => { near[k] = 1 - (1 - near[k]) * (1 - v * (b[4] > 2 ? 1 : 0.8)); });
  for (const [x0, z0, x1, z1] of roofHoles()) round(x0 + 0.6, z0 + 0.6, x1 - 0.6, z1 - 0.6, 2, (k, v) => { wet[k] = Math.max(wet[k], v); });
  const d = new Uint8Array(N * N * 4); for (let k = 0; k < N * N; k++) { d[k * 4] = near[k] * 255; d[k * 4 + 1] = wet[k] * 255; d[k * 4 + 3] = 255; }
  const t = new THREE.DataTexture(d, N, N); t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; return { map: t, span: SPAN };
}

// drums that have fallen over and leaked: [x, z, yaw] (the models are placed with the other props)
export const DRUMS = [...pick(clear(open), 7, 0.9), ...pick(clear(hall), 3, 0.9), ...pick(clear(hold), 1, 0.9)].map(([x, z]) => [x, z, rnd() * 6.3]);

// ---------- pieces that go into the big merged meshes of port_build.js
const lay = (P, mat, g, x, y, z, rx = 0, ry = 0, rz = 0) => P.put(mat, g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')), new THREE.Vector3(1, 1, 1))), x, z);
function sheetIron(w, l, bend) { // a corrugated sheet, bent and twisted by its fall; lies on y = 0
  const g = new THREE.PlaneGeometry(w, l, Math.round(w / 0.055), 8).rotateX(-Math.PI / 2), p = g.attributes.position, uv = g.attributes.uv, a = range(-0.4, 0.4), q = range(0, 6);
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i), t = z / l; uv.setXY(i, x / 2.4, z / 2.4);
    p.setY(i, 0.03 + 0.018 * Math.sin(x * 57) + bend * Math.max(0, 0.5 * Math.sin((t + a) * 4 + q) + 0.5) * (0.6 + 0.4 * Math.sin(x * 1.7 + q)) + bend * 0.5 * Math.max(0, Math.abs(t) - 0.35) * 4 * (x / w + 0.5)); }
  g.computeVertexNormals(); return g;
}
function plate(r) { // a torn piece of the ship's side
  const n = 7, pts = []; for (let k = 0; k < n; k++) { const t = (k + range(-0.3, 0.3)) / n * 6.283, q = r * range(0.55, 1); pts.push([Math.cos(t) * q, Math.sin(t) * q * 0.7]); }
  const pos = [], nor = [], uv = [], idx = []; let v = 0;
  const poly = (ring, n) => { const at = v; for (const c of ring) { pos.push(...c); nor.push(...n); uv.push(c[0], c[2]); v++; } for (let k = 1; k < ring.length - 1; k++) idx.push(at, at + k, at + k + 1); };
  const top = pts.map(([x, z]) => [x, 0.025 + 0.25 * r * Math.max(0, x / r - 0.4), -z]); poly(top, [0, 1, 0]);
  top.forEach((a, k) => { const b = top[(k + 1) % n], q = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1; poly([[a[0], a[1] - 0.025, a[2]], [b[0], b[1] - 0.025, b[2]], b, a], [-(b[2] - a[2]) / q, 0, (b[0] - a[0]) / q]); });
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); return g;
}
const spalls = []; // [x, y, z, yaw, size]: concrete broken off the yard wall down to its iron
export function debris(P) {
  for (const [x0, z0, x1, z1] of roofHoles()) { // what hung there lies below, or still hangs by one edge
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    for (let k = 0, t = 0; k < 2 && t < 30; t++) { const x = cx + range(-1.6, 1.6), z = cz + range(-1.6, 1.6), s = range(0.55, 0.95); if (!hall(x, z) || blocked(x, z, 0.75 * s)) continue; lay(P, 'roof_iron', sheetIron(0.95, 2.2 * s, range(0.08, 0.2)), x, 0.01 + 0.02 * k, z, 0, rnd() * 6.3); k++; }
    if (rnd() < 0.7) { const l = range(0.7, 1.4), a = range(0.9, 1.35), s = rnd() < 0.5 ? 1 : -1; lay(P, 'roof_iron', sheetIron(range(0.9, 1.6), l, 0.08).translate(0, 0, s * l / 2), cx + range(-0.4, 0.4), 8, s > 0 ? z0 : z1, s * a, 0, range(-0.15, 0.15)); }
  }
  for (let k = -3; k < 3; k++) if (k % 2) { const z = k * 6.6, x = range(-44, -26); P.rope('dark', [[x, 6.8, z], [x + 0.5, 6.1, z + 1.8], [x + 0.2, 5.6, z + 3.4], [x - 0.4, 6.2, z + 5.2], [x, 6.8, z + 6.6]], 0.018); P.rope('dark', [[x + 3, 6.8, z], [x + 3.05, 5.9, z + 0.05], [x + 2.95, 5, z + 0.02]], 0.018); }
  // broken crate boards round racks, crates and pallets
  feet(2.6, 0.7, (x, z, nx, nz, b) => { if (!/^(shelf|crate)$/.test(b[6]) || rnd() < 0.25) return; for (let k = 0, n = 1 + Math.floor(rnd() * 3); k < n; k++) { const l = range(0.35, 1.1), X = x + range(-0.3, 0.3) + nx * 0.35, Z = z + range(-0.3, 0.3) + nz * 0.35; if (!blocked(X, Z, 0.2)) lay(P, 'crate', new THREE.BoxGeometry(l, 0.022, range(0.08, 0.14)), X, 0.013 + 0.022 * k, Z, 0, rnd() * 6.3, range(-0.02, 0.02)); } });
  // the ship's side, torn off at the holes, on the quay and in the hold; ends of its frames
  for (const s of [-1, 1]) for (const [x, z, n] of [[28.9, 7.6, 5], [32.2, 7.5, 3], [33.7, 23.4, 5], [33.6, 19.5, 2]]) for (let k = 0; k < n; k++) { const X = x + range(-1, 1), Z = s * z + range(-1.7, 1.7); if (blocked(X, Z, 0.3) || (X > 29.6 && X < 30.6)) continue; lay(P, 'scrap', plate(range(0.3, 0.75)), X, 0.005 + 0.01 * k, Z, range(-0.05, 0.05), rnd() * 6.3, range(0, 0.06)); }
  for (const [x, z, r, n] of [[-3, 4, 1, 5], [5, 1.8, 1.2, 5], [-10, -1.4, 0.8, 4], [24.3, 3, 1, 3], [-24.6, 12.5, 0.8, 3], [36.5, -30, 1, 4]]) for (let k = 0; k < n; k++) { const a = rnd() * 6.3, l = range(0.3, 0.9), X = x + range(-r, r), Z = z + range(-r, r); if (!blocked(X, Z, 0.2)) P.beam('old_steel', [X - Math.cos(a) * l / 2, 0.03, Z - Math.sin(a) * l / 2], [X + Math.cos(a) * l / 2, 0.03 + 0.06 * rnd(), Z + Math.sin(a) * l / 2], 0.05, 0.05); }
  // mooring ropes, rotting where they were dropped
  for (const [z, d] of [[27, 1], [-35, -1], [41, -1], [-27, -1]]) { const pts = [[39.2, 0.3, z]], X = 37.4, Z = z + d * 2.2; for (let i = 0; i <= 26; i++) { const a = i * 0.72, r = 0.62 - 0.014 * i; pts.push([X + Math.cos(a) * r, 0.035 + 0.0035 * i, Z + Math.sin(a) * r * 0.9]); } P.rope('hemp', pts, 0.034); }
  for (const [z, d] of [[35, 1], [-41, 1]]) P.rope('hemp', [[39.2, 0.3, z], [38.5, 0.04, z + 0.6 * d], [37.4, 0.035, z + 0.4 * d], [36.6, 0.035, z + 1.6 * d], [35.2, 0.035, z + 1.3 * d], [34.8, 0.035, z + 2.7 * d]], 0.034);
  // concrete broken off the yard wall, its iron showing
  for (const s of [-1, 1]) for (let x = -44; x < 38; x += range(5, 10)) { const y = rnd() < 0.55 ? range(0.3, 0.9) : range(1.5, 3.2), w = range(0.8, 1.7); if (Math.abs(((x + 48 - 1.5) % 3 + 3) % 3) < 0.3) x += 0.6; spalls.push([x, y, s * 46.99, s > 0 ? Math.PI : 0, w]);
    for (let k = -1; k <= 1; k++) { P.beam('rib_iron', [x + k * w * 0.17, y - w * 0.26, s * 46.975], [x + k * w * 0.17 + range(-0.03, 0.03), y + w * 0.24, s * 46.97], 0.014); if (k) P.beam('rib_iron', [x - w * 0.25, y + k * w * 0.13, s * 46.975], [x + w * 0.25, y + k * w * 0.13 + range(-0.02, 0.02), s * 46.975], 0.012); } }
}

// ---------- small things by the hundred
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
const rock = (g, amt) => { g = g.toNonIndexed(); const p = g.attributes.position, v = new THREE.Vector3(), seen = new Map();
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); const k = v.toArray().map((a) => a.toFixed(3)).join(); if (!seen.has(k)) seen.set(k, 1 + (rnd() - 0.5) * 2 * amt); v.multiplyScalar(seen.get(k)); p.setXYZ(i, v.x, v.y, v.z); } g.computeVertexNormals(); return g; };
const quarter = (g, v) => { const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, (v % 2) / 2 + uv.getX(i) / 2, 0.5 - Math.floor(v / 2) / 2 + uv.getY(i) / 2); return g; }; // one of the four marks of a decal picture

// Towards the distance from which they are left out, small things shrink to nothing: none is seen to appear.
const THIN = 24, sink = (sh, seen, thins) => { sh.vertexShader = (thins ? 'attribute float early;\n' : '') + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
  float away = distance((modelMatrix * instanceMatrix[3]).xyz, cameraPosition); transformed *= 1.0 - smoothstep(${seen - 12}.0, ${seen}.0, away);${thins ? ` transformed *= 1.0 - early * smoothstep(${THIN - 11}.0, ${THIN}.0, away);` : ''}`); };
export function scatter(root) {
  const G = new THREE.Group(), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), V = (...a) => new THREE.Vector3(...a), files = new THREE.TextureLoader(); G.name = 'port_scatter'; root.add(G);
  const decal = (n) => { const t = files.load(`/models/mapv2/decals/${n}.webp`); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; };
  // items: [x, y, z, [turn x, y, z], [size x, y, z], colour?]; `seen`: small things, one mesh per `cell` metres of ground, drawn no further off than so many metres (far()); none of them casts a shadow: the sun's map has 7 cm a dot
  const sow = (name, geo, mat, items, { order = 0, seen = 0, cell = CELL } = {}) => { const cells = new Map(); for (const i of items) { const k = seen ? `${Math.round(i[0] / cell)}|${Math.round(i[2] / cell)}` : ''; if (!cells.has(k)) cells.set(k, []); cells.get(k).push(i); }
    for (const list of cells.values()) { const m = new THREE.InstancedMesh(geo, mat, list.length); list.forEach(([x, y, z, r, s, c], i) => { m.setMatrixAt(i, m4.compose(V(x, y, z), q.setFromEuler(e.set(...r, 'YXZ')), V(...s))); if (c) m.setColorAt(i, c); }); m.name = name; m.receiveShadow = true; m.renderOrder = order; m.computeBoundingSphere(); if (seen) m.userData.seen = seen; m.userData.full = geo; G.add(m); } };

  // ---------- on the ground: holes, oil, soot
  const marks = { spall: [], oil: [], soot: [] }, mark = (kind, x, z, s) => marks[kind].push([x, z, s, Math.floor(rnd() * 4)]), chunks = [], slabs = [];
  const heap = (x, z, r, n, big = 0.1) => { for (let k = 0; k < n; k++) { const a = rnd() * 6.3, d = r * Math.sqrt(rnd()), X = x + Math.cos(a) * d, Z = z + Math.sin(a) * d; if (inside(X, Z) && !blocked(X, Z, 0.02)) chunks.push([X, Z, range(0.025, big) * (1 - 0.5 * d / r)]); } };
  for (const [x, z] of [...pick(asphalt, 30, 0.7), ...pick(quay, 7, 0.8)]) { const s = range(0.9, 2.3); mark('spall', x, z, s); heap(x, z, s * 0.62, 6, 0.07); for (let k = 0; k < 4; k++) { const a = rnd() * 6.3, r = s * range(0.4, 0.68); slabs.push([x + Math.cos(a) * r, z + Math.sin(a) * r, a]); } }
  for (const [x, z] of pick(hall, 7, 0.6)) { const s = range(1, 2); mark('spall', x, z, s); heap(x, z, s * 0.6, 8, 0.06); }
  for (const [x, z] of [...pick(asphalt, 20, 0.2), ...pick(quay, 7, 0.2), ...pick(hall, 9, 0.2)]) mark('oil', x, z, range(1.4, 3.6));
  for (const [x, z] of DRUMS) if (!hold(x, z)) mark('oil', x + range(-0.4, 0.4), z + range(-0.4, 0.4), range(1.8, 2.8));
  for (const s of [-1, 1]) { mark('soot', 10.4, s * 21.3, 4); mark('oil', 9.4, s * 19.7, 2.4); mark('oil', 24.2, s * 2.3, 2.6); mark('oil', -2.5, s * 3.3, 3.4); mark('soot', -18, s * 25.5, 3.4); }
  for (const [kind, order] of [['spall', 1], ['oil', 2], ['soot', 3]]) { const map = decal(kind), mat = kind === 'spall' ? new THREE.MeshLambertMaterial({ map, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }) : multiply(map, order); mat.name = 'decal_' + kind;
    if (kind === 'spall') potholes(mat, 'o.x < -22.0 && abs(o.y) < 23.0'); else intoTheGrain(mat, kind);
    for (let v = 0; v < 4; v++) sow('port_' + kind, quarter(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), v), mat, marks[kind].filter((i) => i[3] === v).map(([x, z, s]) => [x, 0.007 + order * 0.002, z, [0, rnd() * 6.3, 0], [s, 1, s]]), { order }); }
  { const mat = new THREE.MeshLambertMaterial({ map: decal('spall'), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }); mat.name = 'decal_wall'; mat.color.setRGB(2.9, 2.75, 2.5); // the core of the wall: rough concrete, not road
    for (let v = 0; v < 4; v++) sow('port_wallspall', quarter(new THREE.PlaneGeometry(1, 1), v), mat, spalls.filter((_, i) => i % 4 === v).map(([x, y, z, yaw, s]) => [x, y, z - Math.sign(z) * 0.004, [0, yaw, 0], [s, s, 1]]), { order: 1 });
    for (const [x, , z, , s] of spalls) heap(x, z - Math.sign(z) * 0.5, 0.9, 16, 0.13 * Math.min(1.2, s)); }

  // ---------- the yard wall between its posts (every 3 m): names sprayed on it, creepers hanging over it from outside
  const tags = [], vines = []; dice(77);
  for (const s of [-1, 1]) for (let x = -45; x < 38; x += 3) { const r = rnd(), yaw = s > 0 ? Math.PI : 0, z = s * 46.985; if (spalls.some((p) => p[2] * s > 0 && Math.abs(p[0] - x) < 1.9)) continue;
    if (r < 0.34) { const w = range(1.6, 2.6); tags.push([x, range(1.1, 1.8), z, yaw, w, w * 0.5, Math.floor(rnd() * 8)]); } else if (r < 0.62) { const h = range(1.6, 3.6); vines.push([x + range(-0.6, 0.6), 5.1 - h / 2, s * 46.88, yaw, range(1.2, 2.2), h, 0]); } }
  for (const [x, y, z, yaw, w] of [[-21.985, 2.2, -4.2, Math.PI / 2, 2.8], [-21.985, 2, 3.6, Math.PI / 2, 2.4]]) tags.push([x, y, z, yaw, w, w * 0.5, Math.floor(rnd() * 8)]);
  const spray = new THREE.MeshLambertMaterial({ map: graffitiAtlas(), color: 0xb8b0a6, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6 }), creeper = new THREE.MeshLambertMaterial({ map: vineTexture(), color: 0xd6c6a0, alphaTest: 0.45, side: THREE.DoubleSide }); spray.name = 'spray'; creeper.name = 'creeper';
  planes(G, tags, spray, 4, 2, 'port_graffiti', 4); planes(G, vines, creeper, 1, 1, 'port_vines', 0);

  // ---------- broken stone, clods and flakes of rust
  feet(0.8, 0.6, (x, z, nx, nz, b) => { if (/^(boundary|warehouse|hull|barrier)$/.test(b[6]) && lumps(x * 0.4, z * 0.4) > 0.4) heap(x + nx * 0.2, z + nz * 0.2, 0.6, 7, 0.1); });
  for (const s of [-1, 1]) for (const [x, z] of [[29, 7.6], [33.7, 23.2]]) heap(x, s * z, 1.7, 45, 0.08);
  for (const [x, z] of [[-3, 0], [6, 0], [-10, 0]]) for (const s of [-1, 1]) heap(x, s * 2.6, 2.4, 30, 0.06);
  for (const [x0, z0, x1, z1] of roofHoles()) heap((x0 + x1) / 2, (z0 + z1) / 2, 1.8, 12, 0.05);
  const stone = wear(new THREE.MeshStandardMaterial({ color: 0xa8a49a, roughness: 1 }), { stone: true, run: 0 }), C = (r, g, b) => new THREE.Color(r, g, b); stone.name = 'rubble';
  { const worn = stone.onBeforeCompile, key = stone.customProgramCacheKey(); stone.onBeforeCompile = (sh, r) => { worn.call(stone, sh, r); sink(sh, 38); }; stone.customProgramCacheKey = () => key + '_sink'; }
  const flake = (x, z) => x > 27 && Math.abs(z) < 25 && rnd() < 0.7;
  for (let v = 0; v < 2; v++) sow('port_rubble', rock(v ? new THREE.BoxGeometry(1.5, 1, 1.1) : new THREE.IcosahedronGeometry(1.15, 0), v ? 0.22 : 0.3), stone, chunks.filter((_, i) => i % 2 === v).map(([x, z, s]) => { const k = range(0.6, 1), f = flake(x, z), h = f ? 0.18 : range(0.4, 0.7);
    return [x, s * h * 0.55, z, [range(-0.3, 0.3), rnd() * 6.3, range(-0.3, 0.3)], [s * range(1, 1.7), s * h, s * range(0.8, 1.4)], f ? C(0.62 * k, 0.36 * k, 0.24 * k) : C(k, k * 0.98, k * 0.94)]; }), { seen: 38 });
  { const tex = files.load('/models/mapv2/decals/asphalt_chunk.jpg'); tex.colorSpace = THREE.SRGBColorSpace; tex.wrapS = tex.wrapT = THREE.RepeatWrapping; const top = new THREE.MeshLambertMaterial({ map: tex }); top.name = 'broken_road';
    for (let v = 0; v < 3; v++) { const s = new THREE.Shape(), n = 5 + v; for (let k = 0; k < n; k++) { const t = (k + range(-0.3, 0.3)) / n * 6.283, r = range(0.3, 0.5); s[k ? 'lineTo' : 'moveTo'](Math.cos(t) * r, Math.sin(t) * r); }
      const g = new THREE.ExtrudeGeometry(s, { depth: 0.06, bevelEnabled: false }).rotateX(-Math.PI / 2), uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 0.5 + v * 0.3, uv.getY(i) * 0.5);
      sow('port_slabs', g, top, slabs.filter((_, i) => i % 3 === v).filter(([x, z]) => open(x, z) && !blocked(x, z, 0.1)).map(([x, z, a]) => { const w = range(0.25, 0.6); return [x, 0, z, [range(-0.05, 0.05), -a, range(0, 0.13)], [w, range(0.7, 1.1), w * range(0.7, 1)]]; })); } }

  // ---------- weeds: where dirt has gathered, along kerb and rails, under the holes of the roof
  const weeds = [], weed = (x, z, s, dry = 0.45) => { if (inside(x, z) && !blocked(x, z, 0.02)) weeds.push([x, z, s, rnd() < dry]); }, clump = (x, z, r, n, s, dry) => { for (let k = 0; k < n; k++) { const a = rnd() * 6.3, d = r * rnd(); weed(x + Math.cos(a) * d, z + Math.sin(a) * d, s * range(0.55, 1) * (1 - 0.35 * d / r), dry); } };
  feet(0.3, 0.2, (x, z, nx, nz, b) => { if (!open(x, z) || /^(step|drum|bin)$/.test(b[6])) return; const thick = lumps(x * 0.3 + 5, z * 0.3) + 0.25 * lumps(x * 1.3, z * 1.3); if (thick < (b[4] > 4 ? 0.48 : 0.56)) return; clump(x + nx * 0.06, z + nz * 0.06, 0.16, thick > 0.75 ? 4 : 2, range(0.65, 1.05) * Math.min(1, thick * 1.25)); });
  for (let z = -46.5; z < 46.5; z += 0.22) { for (const x of [...RAILS, 19.6, 39.75]) if (lumps(x * 3 + 1, z * 0.28) > 0.5 && rnd() < 0.8) weed(x + range(-0.09, 0.09) * (x > 39 ? 0.6 : 1), z, range(0.35, 0.8)); }
  for (const [x, z] of pick(asphalt, 40, 0.5)) clump(x, z, range(0.25, 0.8), 9, 0.7, 0.6);
  for (const [x0, z0, x1, z1] of roofHoles()) clump((x0 + x1) / 2, (z0 + z1) / 2, 1.3, 10, 0.7, 0.2);
  const green = [0x4d5a2c, 0x5a6433, 0x444f2a, 0x6a6c3a].map((c) => new THREE.Color(c)), dry = [0x8b7b50, 0x9a8a60, 0x766844].map((c) => new THREE.Color(c)), leaf = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }); leaf.name = 'weeds';
  leaf.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n  normal = nonPerturbedNormal = normalize(vNormal); // both sides of a blade are lit alike'); sink(sh, 42, true); }; leaf.customProgramCacheKey = () => 'port_weeds';
  const kinds = [blades(15, 0.09, 0.43, 0.023, 0.2), blades(18, 0.13, 0.3, 0.022, 0.19), blades(8, 0.03, 0.16, 0.07, 0.21)];
  kinds.forEach((g, v) => sow('port_weeds', g, leaf, weeds.filter((_, i) => [0, 1, 1, 2, 0, 1, 1][i % 7] === v).map(([x, z, s, d]) => { const c = d ? dry : green, k = Math.min(1.05, s * range(0.85, 1.15)); return [x, 0, z, [0, rnd() * 6.3, 0], [k, k, k], c[Math.floor(rnd() * c.length)]]; }), { seen: 42, cell: 16 }));
  G.userData.far = G.children.filter((m) => m.userData.seen); return G;
}
export function far(G, eye) { for (const m of G.userData.far) { const s = m.boundingSphere, d = s.center.distanceTo(eye) - s.radius, { full, seen } = m.userData; m.visible = d < seen; if (full.userData.thin) m.geometry = d > THIN ? full.userData.thin : full; } }
