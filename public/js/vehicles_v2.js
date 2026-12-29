import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { photo } from './photo_tex.js';

// The three trucks (README, "The cars and trucks"). Two tankers burned out: bare metal gone to rust and ash, black
// above the empty windows, the cab's tyres burnt away. The box truck was left standing: chalky paint, rust from the sills
// and wheel arches up, blind windows, flat tyres. Only what is drawn: the collision boxes stay as they are.
//
// Every vertex carries where it sits on its vehicle in metres (aP: x from the middle, y from the ground, z back from the
// front, negative) and which way it faces there (aN), so that dirt and rust know the sills, the arches and the roof.

const KINDS = { paint: 0, tyre: 1, glass: 2, plastic: 3 };
const LOOK = { // [kind, colour, keep the model's own picture, rust, soot]; no part may be called frame, tank, metal...: daylight.js gives such names a metal's shine
  left: { body: ['paint', 0x858b84, 0, 0], beam: ['paint', 0x3a3835, 0, 0.12], bare: ['paint', 0x6e6a64, 0, 0.1], rim: ['paint', 0xb9b2a4, 1, 0.12],
    tyre: ['tyre', 0xa39c92, 1, 0], window: ['glass', 0x1b2022, 0, 0], plastic: ['plastic', 0x2c2b29, 0, 0], lamp: ['plastic', 0x55524a, 0, 0] },
  burnt: { body: ['paint', 0x8a8076, 0, 1], beam: ['paint', 0x5a5048, 0, 1], bare: ['paint', 0x6a625a, 0, 1], rim: ['paint', 0x9a8f84, 1, 1],
    tyre: ['tyre', 0x7a746c, 1, 0], plastic: ['plastic', 0x1a1816, 0, 0.5], lamp: ['plastic', 0x1a1816, 0, 0.5],
    shell: ['paint', 0x7d776e, 0, 1, 0.3], inside: ['plastic', 0x0c0a09, 0, 0], stripe: ['plastic', 0x48231b, 0, 0.5] },
};
const partOf = (o, m) => (/tyre/i.test(m) ? 'tyre' : /rims|hubs/i.test(m) ? 'rim' : /003_Material|005__0|007__0/.test(o) ? 'window'
  : /light|loght|glass/i.test(m) ? 'lamp' : /dark/i.test(m) ? 'plastic' : /metalic/i.test(m) ? 'bare'
  : /grey/i.test(m) || /01[1234]_Material/.test(o) ? 'body' : /trailor/i.test(m) ? 'beam' : 'plastic');

const made = new Map();
function material(state, part, src) {
  const [, color, keep] = LOOK[state][part], key = `${state}_${part}_${keep && src ? src.uuid : ''}`;
  if (!made.has(key)) made.set(key, Object.assign(new THREE.MeshStandardMaterial({ color, roughness: 0.9, metalness: 0,
    map: keep && src ? src.map : null, normalMap: keep && src ? src.normalMap : null, vertexColors: part === 'shell',
    side: part === 'inside' ? THREE.BackSide : /body|shell/.test(part) ? THREE.DoubleSide : THREE.FrontSide }), { name: `veh_${state}_${part}` }));
  return made.get(key);
}
const baked = (n) => new THREE.BufferAttribute(new Float32Array(n * 3), 3);
// The model file keeps its points as small whole numbers: a point moved past their range comes out on the other side of
// the truck (spikes and a loose plate over the cab, until 2026-12-22). So: to ordinary numbers before moving anything.
function floats(g) {
  for (const k of ['position', 'normal']) { const a = g.attributes[k], f = baked(a.count); for (let i = 0; i < a.count; i++) f.setXYZ(i, a.getX(i), a.getY(i), a.getZ(i)); g.setAttribute(k, f); }
  return g;
}
function fixNormals(g) { // a flattened triangle has no normal: it glowed white on Ultra
  const n = g.attributes.normal; for (let i = 0; i < n.count; i++) if (!(n.getX(i) ** 2 + n.getY(i) ** 2 + n.getZ(i) ** 2 > 0.01)) n.setXYZ(i, 0, 1, 0);
}

// The cab: burnt = the front pushed in; left = only a dent, and the tyres flat.
export function wreckedCab(T, crushed = true) {
  const key = crushed ? 'truck_wreck' : 'truck_rusty', state = crushed ? 'burnt' : 'left';
  if (T[key] !== undefined || !T.truck) return T[key];
  const scene = T.truck.scene.clone(true), box = T.truck.box;
  scene.updateMatrixWorld(true);
  const size = box.getSize(new THREE.Vector3()), unit = size.x / 2.5, midX = (box.min.x + box.max.x) / 2; // template units per metre
  const crush = 1.0 * unit, push = crushed ? 0.55 * unit : 0.06 * unit;
  const nz = (a, b, c) => Math.sin(a * 2.7 + b * 1.3) * Math.sin(b * 2.1 - c * 3.3) + 0.5 * Math.sin(a * 6.1 - c * 4.7);
  const v = new THREE.Vector3(), w = new THREE.Vector3(), inv = new THREE.Matrix4(), nm = new THREE.Matrix3(), gone = [];
  scene.traverse((o) => {
    if (!o.isMesh) return;
    const src = [].concat(o.material)[0], part = partOf(o.name, src.name);
    if (crushed && (part === 'tyre' || part === 'window' || /006_dark/.test(o.name))) { gone.push(o); return; } // burnt away: tyres, glass, the small front mirror
    o.geometry = floats(o.geometry.clone());
    const p = o.geometry.attributes.position, aP = baked(p.count), aN = baked(p.count), tyre = part === 'tyre';
    inv.copy(o.matrixWorld).invert();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld);
      const dz = box.max.z - v.z, h = (v.y - box.min.y) / unit;
      if (dz < crush) {
        const k = (1 - dz / crush) ** 1.4, n = 0.65 + 0.35 * nz(v.x / unit, v.y / unit, 0);
        v.z -= push * k * n;
        v.y -= 0.12 * unit * k * Math.max(0, (v.y - box.min.y) / size.y); // hood sags
        v.x += (v.x - midX) * 0.06 * k * nz(0, v.y / unit, v.x / unit);
      }
      if (/^Object_300[12]_/.test(o.name)) v.x -= Math.sign(v.x - midX) * 0.17 * unit; // front wheels in under the cab, which is drawn wider (props.js)
      if (tyre && h < 0.2) { v.y = box.min.y + (0.09 + (h - 0.09) * (h < 0.09 ? 0.1 : 1)) * unit; v.x += Math.sign(v.x - midX) * 0.03 * unit * (1 - h / 0.2); } // flat
      aP.setXYZ(i, (v.x - midX) / unit, (v.y - box.min.y) / unit, (v.z - box.max.z) / unit);
      w.copy(v).applyMatrix4(inv); p.setXYZ(i, w.x, w.y, w.z);
    }
    if (!tyre) o.geometry.computeVertexNormals();
    fixNormals(o.geometry);
    nm.getNormalMatrix(o.matrixWorld);
    for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(o.geometry.attributes.normal, i).applyMatrix3(nm).normalize(); aN.setXYZ(i, v.x, v.y, v.z); }
    o.geometry.setAttribute('aP', aP); o.geometry.setAttribute('aN', aN);
    o.material = material(state, part, src);
  });
  for (const o of gone) o.removeFromParent();
  return T[key] = { scene, box, drop: crushed ? 0.16 : 0.08 }; // on its bare rims; on flat tyres
}

// The rear axle of the truck model (four real wheels), in metres, to stand under a trailer.
function axle(T, state) {
  const { scene, box } = T.truck, unit = box.getSize(new THREE.Vector3()).x / 2.5, out = [], all = new THREE.Box3(), m = new THREE.Matrix4();
  scene.updateMatrixWorld(true);
  const parts = []; scene.traverse((o) => { if (o.isMesh && /^Object_3_/.test(o.name)) { parts.push(o); all.union(new THREE.Box3().setFromObject(o, true)); } });
  const s = 1.09 / unit, c = all.getCenter(new THREE.Vector3());
  for (const o of parts) {
    const g = floats(o.geometry.clone()); g.deleteAttribute('tangent'); g.deleteAttribute('uv1');
    g.applyMatrix4(m.makeScale(s, s, s).multiply(new THREE.Matrix4().makeTranslation(-c.x, -all.min.y, -c.z)).multiply(o.matrixWorld));
    const src = [].concat(o.material)[0], part = partOf(o.name, src.name), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const y = p.getY(i); // the tyres gone flat, the axle down with them
      p.setY(i, Math.max(y - 0.07, 0.004 + y * 0.05)); if (part === 'tyre' && y < 0.2) p.setX(i, p.getX(i) + Math.sign(p.getX(i)) * 0.03 * (1 - y / 0.2)); }
    out.push([g, material(state, part, src)]);
  }
  return out;
}

// A semi-trailer's frame: front at z = 0, back at -len. Two rails with cross members, landing legs, side guards, mudguards,
// mud flaps and the bar at the back. What stood here before were three plain boxes and six black cylinders.
function frame(len, state) {
  const steel = [], flaps = [];
  const bar = (list, w, h, d, x, y, z, rx = 0, rz = 0) => list.push(new THREE.BoxGeometry(w, h, d).applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, 0, rz)).setPosition(x, y, z)));
  const neck = 2.2, burnt = state === 'burnt';
  for (const s of [-1, 1]) {
    bar(steel, 0.16, 0.025, len, s * 0.46, 1.085, -len / 2); bar(steel, 0.02, 0.09, neck, s * 0.46, 1.03, -neck / 2);          // rail: low over the truck's tail...
    bar(steel, 0.02, 0.3, len - neck, s * 0.46, 0.93, -(len + neck) / 2); bar(steel, 0.16, 0.025, len - neck, s * 0.46, 0.775, -(len + neck) / 2); // ...then a full I-beam
    bar(steel, 0.12, 0.72, 0.12, s * 0.5, 0.42, -neck - 0.5); bar(steel, 0.3, 0.03, 0.26, s * 0.5, 0.045, -neck - 0.5); bar(steel, 0.05, 0.62, 0.05, s * 0.5, 0.6, -neck - 0.82, 0.75); // landing legs
    if (!(burnt && s > 0)) for (const y of [0.52, 0.8]) bar(steel, 0.03, 0.11, len - neck - 4.0, s * 1.14, y, -(len + neck) / 2 + 1.05, 0, burnt ? 0.1 : 0); // side guards
    for (const q of [0.15, 0.85]) bar(steel, 0.05, 0.5, 0.06, s * 1.1, 0.78, -neck - 0.95 - q * (len - neck - 4.0));
    bar(steel, 0.56, 0.02, 2.3, s * 0.9, 1.06, -len + 1.75); // mudguard
    if (!(burnt && s < 0)) bar(flaps, 0.54, 0.44, 0.015, s * 0.9, 0.62, -len + 0.52, s * 0.05);
    bar(steel, 0.07, 0.5, 0.07, s * 0.6, 0.8, -len + 0.1);
  }
  bar(steel, 2.3, 0.13, 0.09, 0, 0.5, -len + 0.07, 0, burnt ? 0.05 : 0.012);
  for (let z = -0.4; z > -len; z -= 0.75) bar(steel, 2.3, 0.07, 0.05, 0, 1.06, z);
  return [[mergeGeometries(steel), material(state, 'beam')], [mergeGeometries(flaps), material(state, 'plastic')]];
}

const parts = new Map(); // one set of meshes per look and length, so the copies are drawn together
export function trailerFrame(T, root, x, z0, z1, burnt) {
  const len = z1 - z0, front = Math.abs(z1) > Math.abs(z0) ? 1 : -1, state = burnt ? 'burnt' : 'left', key = state + len;
  if (!T.truck) return;
  if (!parts.has(key)) {
    const list = frame(len, state).map(([g, m]) => [g, m, 0]);
    if (!parts.has(state)) parts.set(state, axle(T, state));
    for (const at of [1.15, 2.35]) for (const [g, m] of parts.get(state)) list.push([g, m, -len + at]);
    parts.set(key, list);
  }
  const holder = new THREE.Group(); holder.position.set(x, 0, front > 0 ? z1 : z0); holder.rotation.y = front > 0 ? 0 : Math.PI;
  for (const [g, m, z] of parts.get(key)) {
    if (!g.attributes.aP) { g.setAttribute('aP', g.attributes.position); g.setAttribute('aN', g.attributes.normal); }
    const o = new THREE.Mesh(g, m); o.position.z = z; o.castShadow = o.receiveShadow = true; holder.add(o);
  }
  root.add(holder);
}

// The burnt-out tank.
// Everything stays inside the trailer's collision box [cx±1.25, 0..3.7, z0..z1]; the cab is on the z0 end.
export function wreckedTanker(root, cx, z0, z1, seed) {
  let s = (seed * 977 + 13) >>> 0;
  const rnd = () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const nz = (a, b, c) => Math.sin(a * 3.1 + b * 1.7 + seed) * Math.sin(b * 2.3 - c * 2.9 + 1.3 * seed) + 0.5 * Math.sin(a * 7.3 - c * 5.1 + b * 4.4);
  const len = z1 - z0, cz = (z0 + z1) / 2, R = 1.18, Y = 2.28, dome = 0.5, body = len - 2 * dome;
  const rustV = material('burnt', 'shell'), rust = material('burnt', 'beam'), iron = material('burnt', 'body'), soot = material('burnt', 'inside'), paint = material('burnt', 'stripe');
  const sets = new Map(), front = Math.abs(z1) > Math.abs(z0) ? 1 : -1, fz = front > 0 ? z1 : z0, M = new THREE.Matrix4(); // one mesh per material; aP is shifted by the seed, so the two tanks do not rust alike
  const put = (g, m, x, y, z, rx = 0, ry = 0, rz = 0) => {
    g = (g.index ? g.toNonIndexed() : g.clone()).applyMatrix4(M.makeRotationFromEuler(new THREE.Euler(rx, ry, rz)).setPosition(x, y, z)); fixNormals(g);
    const p = g.attributes.position, n = g.attributes.normal, aP = baked(p.count), aN = baked(p.count);
    for (let i = 0; i < p.count; i++) { aP.setXYZ(i, (p.getX(i) - cx) * front, p.getY(i), (p.getZ(i) - fz) * front - seed * 7.3); aN.setXYZ(i, n.getX(i) * front, n.getY(i), n.getZ(i) * front); }
    g.setAttribute('aP', aP); g.setAttribute('aN', aN);
    if (m !== rustV) g.deleteAttribute('color');
    if (!sets.has(m)) sets.set(m, []); sets.get(m).push(g);
  };
  const bx = (w, h, d, m, x, y, z, rx, ry, rz) => put(new THREE.BoxGeometry(w, h, d), m, x, y, z, rx, ry, rz);
  // burn colour per vertex: black around the blast, brown streaks elsewhere
  const paintBurn = (g, burnAt) => {
    const p = g.attributes.position, col = new Float32Array(p.count * 3), v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      const b = Math.min(1, burnAt(v)), k = (1 - 0.85 * b) * (0.85 + 0.15 * nz(v.x * 2, v.y * 2, v.z * 2));
      col.set([k, k * (1 - 0.1 * b), k * (1 - 0.18 * b)], i * 3);
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  };

  // barrel: dents everywhere, front quarter crushed and blown open (cylinder axis = local y, front = -y)
  const g = new THREE.CylinderGeometry(R, R, body, 64, 24, true);
  const dents = Array.from({ length: 6 }, () => ({ th: rnd() * Math.PI * 2, t: 0.3 + rnd() * 0.65, r: 0.25 + rnd() * 0.35, d: 0.05 + rnd() * 0.11 }));
  const hole = { th: Math.PI * 0.78, t: 0.13, a: 0.95, b: 1.25 }; // centre angle (pi = top), along, half-sizes in m
  const holeDist = (th, t, x, y, z) => {
    const dth = Math.atan2(Math.sin(th - hole.th), Math.cos(th - hole.th)) * R / hole.a, dt = (t - hole.t) * body / hole.b;
    return Math.hypot(dth, dt) - (1 + 0.28 * nz(x * 4, y * 4, z * 4)); // < 0 inside the jagged hole
  };
  const p = g.attributes.position, v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const th = Math.atan2(v.x, v.z), t = (v.y + body / 2) / body;
    let dr = -0.025 * (1 + nz(v.x, v.y, v.z));
    for (const d of dents) {
      const a = Math.atan2(Math.sin(th - d.th), Math.cos(th - d.th)) * R, l = (t - d.t) * body;
      dr -= d.d * Math.exp(-(a * a + l * l) / (d.r * d.r));
    }
    if (t < 0.28) dr -= 0.32 * ((0.28 - t) / 0.28) ** 1.5 * (0.6 + 0.4 * nz(v.x * 3, v.y, v.z * 3)); // crushed nose
    const hd = holeDist(th, t, v.x, v.y, v.z);
    if (hd >= 0 && hd < 0.45) dr += 0.22 * (1 - hd / 0.45) * (0.7 + 0.3 * nz(v.x * 9, v.y * 9, v.z)); // petals peeled outward
    const k = (R + Math.max(-0.4, Math.min(0.06, dr))) / R; // stays inside the 1.25 m half width
    p.setXYZ(i, v.x * k, v.y, v.z * k);
  }
  const keepTris = [], idx = g.index.array;
  for (let t = 0; t < idx.length; t += 3) {
    const c = new THREE.Vector3();
    for (let j = 0; j < 3; j++) c.add(v.fromBufferAttribute(p, idx[t + j]));
    c.multiplyScalar(1 / 3);
    if (holeDist(Math.atan2(c.x, c.z), (c.y + body / 2) / body, c.x, c.y, c.z) < 0) continue;
    keepTris.push(idx[t], idx[t + 1], idx[t + 2]);
  }
  g.setIndex(keepTris); g.computeVertexNormals();
  paintBurn(g, (q) => { const t = (q.y + body / 2) / body; return Math.max(0, 1.3 - 0.75 * Math.max(0, holeDist(Math.atan2(q.x, q.z), t, q.x, q.y, q.z))) + Math.max(0, 0.5 - t) * 0.8; });
  put(g, rustV, cx, Y, cz, Math.PI / 2);
  put(new THREE.CylinderGeometry(R - 0.05, R - 0.05, body * 0.4, 32, 1, true), soot, cx, Y, z0 + dome + body * 0.2, Math.PI / 2); // charred inside

  // end caps: the front one caved in, the rear one dented
  for (const sgn of [-1, 1]) {
    const cap = new THREE.SphereGeometry(R, 48, 12, 0, Math.PI * 2, 0, Math.PI / 2), cp = cap.attributes.position;
    for (let i = 0; i < cp.count; i++) {
      v.fromBufferAttribute(cp, i);
      const rim = Math.hypot(v.x, v.z) / R;
      let y = v.y * dome / R;
      if (sgn < 0) { y = y * 0.35 - 0.12 * (1 - rim) * (1 + nz(v.x * 3, 0, v.z * 3)); const k = 0.73 + 0.06 * nz(v.x * 5, 1, v.z * 5); v.x *= rim > 0.97 ? 0.73 : k; v.z *= rim > 0.97 ? 0.73 : k; }
      else y -= 0.05 * (1 + nz(v.x * 2, 2, v.z * 2));
      cp.setXYZ(i, v.x, y, v.z);
    }
    cap.computeVertexNormals();
    paintBurn(cap, () => (sgn < 0 ? 1 : 0.2));
    put(cap, rustV, cx, Y, cz + sgn * body / 2, sgn * Math.PI / 2);
  }
  for (const q of [0, 0.25, 0.5]) put(new THREE.TorusGeometry(R - 0.005 - (q > 0 ? 0 : 0.03), 0.024, 6, 48), iron, cx, Y, cz + body * q - (q === 0.5 ? 0.01 : 0));
  // manhole lids: one blown off and lying on the walkway
  put(new THREE.CylinderGeometry(0.26, 0.26, 0.1, 20), rust, cx, Y + R, cz + body * 0.3);
  put(new THREE.CylinderGeometry(0.26, 0.26, 0.1, 20), rust, cx, Y + R - 0.02, cz);
  put(new THREE.CylinderGeometry(0.26, 0.26, 0.05, 20), rust, cx + 0.28, Y + R + 0.12, cz - body * 0.05, 0.25, 0, 0.6);
  // walkway: rear part still on, front part hanging off the side
  bx(0.62, 0.05, body * 0.62, iron, cx, Y + R + 0.07, cz + body * 0.19);
  bx(0.62, 0.05, 1.6, iron, cx - 0.62, Y + R - 0.32, z0 + dome + body * 0.3, 0.12, 0, 0.95);
  for (const side of [-1, 1]) {
    bx(0.05, 0.05, body * 0.6, rust, cx + side * 0.45, 3.66, cz + body * 0.2);
    for (const q of [0.15, 0.45]) bx(0.04, 0.3, 0.04, rust, cx + side * 0.45, 3.52, cz + body * q);
    bx(0.05, 0.05, 1.5, rust, cx + side * 0.5, 3.38, cz - body * 0.17, 0.32, 0, side * 0.2); // bent end of the rail
    // faded red stripe, only where the paint survived
    put(new THREE.CylinderGeometry(R + 0.004, R + 0.004, body * 0.42, 40, 1, true, side > 0 ? 1.95 : 4.13, 0.17), paint, cx, Y, cz + body * 0.27, Math.PI / 2);
    // hose lockers: one door torn open
    bx(0.36, 0.5, 1.6, iron, cx + side * 0.95, 1.25, cz + len * 0.08);
    if (side > 0) bx(0.02, 0.46, 1.56, rust, cx + 1.2, 1.12, cz + len * 0.08, 0, 0, -0.9);
    else bx(0.02, 0.46, 1.56, rust, cx - 1.13, 1.25, cz + len * 0.08);
  }
  // rear ladder, bottom rungs missing
  const lz = z1 - 1.1;
  for (const dz of [-0.22, 0.22]) bx(0.045, 2.5, 0.045, rust, cx + 1.2, 2.3, lz + dz);
  for (let i = 2; i < 7; i++) bx(0.035, 0.035, 0.44, rust, cx + 1.2, 1.3 + i * 0.33, lz);

  // frame and wheels: trailerFrame() in vehicles_v2.js
  // torn plates and chunks under the blown nose (all knee-high or flat)
  for (let i = 0; i < 4; i++) bx(0.5 + rnd() * 0.5, 0.025, 0.3 + rnd() * 0.4, rust, cx + (rnd() - 0.5) * 1.8, 0.02 + i * 0.01, z0 + 0.4 + rnd() * 1.4, (rnd() - 0.5) * 0.3, rnd() * 3, (rnd() - 0.5) * 0.3);
  for (const [m, list] of sets) { const o = new THREE.Mesh(mergeGeometries(list), m); o.castShadow = o.receiveShadow = true; root.add(o); }
}

// Paint, rust, soot, dust: after the props have become Lambert and before the copies are joined (props.js).
export function vehiclePaint(root, skyFill) {
  const done = new Set(), rust = photo('rust_coarse_01');
  root.traverse((o) => {
    const m = o.material;
    if (!o.isMesh || !/^veh_/.test(m.name || '') || done.has(m)) return;
    done.add(m);
    const [, state, part] = m.name.split('_'), [kind, , , wear, soot = 1] = LOOK[state][part];
    m.onBeforeCompile = (sh) => {
      skyFill(sh);
      sh.uniforms.rustMap = { value: rust.map };
      sh.uniforms.uV = { value: new THREE.Vector4(KINDS[kind], state === 'burnt' ? 1 : 0, wear, soot) };
      sh.vertexShader = sh.vertexShader.replace('void main() {', `attribute vec3 aP;
attribute vec3 aN;
varying vec3 vVP;
varying vec3 vVN;
varying vec2 vVS;
void main() {
  vVP = aP; vVN = aN;
  #ifdef USE_INSTANCING
    vVS = fract(instanceMatrix[3].xz * 0.137) * 40.0;   // no two wrecks alike
  #else
    vVS = fract(modelMatrix[3].xz * 0.137) * 40.0;
  #endif`);
      sh.fragmentShader = sh.fragmentShader.replace('void main() {', `uniform sampler2D rustMap;
uniform vec4 uV;       // kind, burnt, how far the rust has got, soot
varying vec3 vVP;
varying vec3 vVN;
varying vec2 vVS;
float gVH = 0.0;       // height of the surface: paint stands above the rust
float vh(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(vh(i), vh(i + vec2(1, 0)), f.x), mix(vh(i + vec2(0, 1)), vh(i + vec2(1, 1)), f.x), f.y); }
void main() {`).replace('#include <map_fragment>', `#include <map_fragment>
  { vec3 n = normalize(vVN), an = abs(cross(dFdx(vVP), dFdy(vVP))); an /= max(length(an), 1e-9); // the true face: crushed corners have stray normals
    vec2 p = an.y > max(an.x, an.z) ? vVP.xz : an.x > an.z ? vVP.zy : vVP.xy;
    bool flatTop = an.y > max(an.x, an.z);
    if (uV.w < 0.5 && an.z < 0.75) { p = vec2(vVP.z, atan(vVP.x, vVP.y - 2.28) * 1.18); flatTop = false; } // the tank: wrapped round it, the seam underneath
    vec2 q = p + vVS;
    float y = vVP.y, top = smoothstep(0.55, 0.9, n.y);
    float big = 0.6 * vn(q * 1.3) + 0.4 * vn(q * 3.1 + 7.0), mid = 0.6 * vn(q * 6.3) + 0.4 * vn(q * 15.0 + 3.0), fine = vn(q * 48.0);
    vec3 c = diffuseColor.rgb, dirt = vec3(0.115, 0.092, 0.066);
    if (uV.x < 0.5) {
      vec3 rp = texture2D(rustMap, q * 0.7).rgb; rp = mix(vec3(dot(rp, vec3(0.3, 0.59, 0.11))), rp, 0.6);
      if (uV.y > 0.5) {                                                                       // burnt: no paint left
        float ash = smoothstep(0.55, 0.61, big * 0.5 + mid * 0.38 + fine * 0.12);
        vec3 iron = rp * mix(vec3(0.62, 0.54, 0.5), vec3(1.25, 1.0, 0.84), smoothstep(0.2, 0.8, vn(q * 2.3 + 11.0)));  // from dark brown to fresh orange
        c = mix(iron, c * (0.55 + 0.7 * mid) , ash * 0.62);                                    // scale burnt white and grey
        c *= 0.72 + 0.5 * fine * mid + 0.2;
        float soot = smoothstep(1.2, 2.2, y + (big - 0.5) * 1.8) * (0.6 + 0.4 * mid);       // smoke climbed out of the windows
        soot = max(soot, smoothstep(0.62, 0.8, vn(q * 0.9 + 21.0)) * 0.8) * uV.w;
        if (!flatTop) soot = max(soot, 0.5 * smoothstep(0.62, 0.9, vn(vec2(q.x * 9.0, q.y * 0.7))) * big);        // rain has washed it down in runs
        c = mix(c, vec3(0.017, 0.015, 0.014), soot * 0.86);
        gVH = ash * 0.6 + mid * 0.5;
      } else {
        float arch = min(length(vec2(vVP.z + 1.3, y - 0.45)), length(vec2(vVP.z + 4.2, y - 0.45)));
        float want = 0.2 * (1.0 - smoothstep(0.35, 0.95, y)) + 0.16 * (1.0 - smoothstep(0.55, 0.85, arch)) + 0.1 * top + uV.z;
        float r = big * 0.6 + mid * 0.33 + fine * 0.07 + want;
        float eaten = smoothstep(0.66, 0.69, r), halo = smoothstep(0.52, 0.67, r);
        eaten = max(eaten, step(0.8, vn(q * 26.0)) * smoothstep(0.48, 0.6, r));                 // chips round the edge of it
        c *= 0.86 + 0.26 * big;
        c = mix(c, vec3(dot(c, vec3(0.3, 0.59, 0.11))) * 1.02, 0.35 + 0.4 * top);               // the sun has chalked it
        if (!flatTop) c = mix(c, vec3(0.16, 0.075, 0.035), 0.62 * smoothstep(0.6, 0.86, vn(vec2(q.x * 11.0, q.y * 0.8))) * smoothstep(0.35, 0.6, vn(vec2(q.x * 2.1, q.y * 0.9 + 5.0)))); // rust water run down
        c = mix(c, dirt * 1.3, 0.14 + 0.4 * smoothstep(0.4, 0.75, big) * (0.5 + mid));                // twenty years of grime
        c = mix(c, vec3(0.16, 0.08, 0.045), halo * 0.6);
        c = mix(c, rp * (0.75 + 0.7 * mid), eaten);
        gVH = 1.0 - eaten + 0.25 * mid * eaten;
      }
      c = mix(c, dirt * (0.7 + 0.6 * mid), max(top * smoothstep(0.25, 0.6, big) * 0.75, 0.7 * (1.0 - smoothstep(0.1, 0.75, y + (mid - 0.5) * 0.5)))); // dust above, mud below
    } else if (uV.x < 1.5) {                                                                  // perished rubber
      float l = dot(c, vec3(0.333));
      c = vec3(l) * vec3(1.05, 1.0, 0.94) * (0.8 + 0.5 * mid);
      c = mix(c, dirt, 0.25 + 0.55 * (1.0 - smoothstep(0.05, 0.42, y + (mid - 0.5) * 0.25)) * (0.5 + big));
      c *= 1.0 - 0.6 * smoothstep(0.75, 0.9, vn(vec2(atan(vVP.y - 0.45, fract(vVP.z)) * 14.0, length(vVP.yz) * 9.0) + vVS));
    } else if (uV.x < 2.5) {                                                                  // glass blind with dust, streaked by rain, one screen cracked
      float dust = 0.5 + 0.38 * mid - 0.35 * smoothstep(0.55, 0.85, vn(vec2(q.x * 13.0, q.y * 0.9)));
      dust = max(dust, 0.92 * (1.0 - smoothstep(1.8, 2.0, y + (mid - 0.5) * 0.12)));
      c = mix(c, vec3(0.17, 0.155, 0.13), dust * 0.8);
      vec2 k = vVP.xy - vec2(0.42, 2.28); float d = length(k), a = atan(k.y, k.x) + 0.25 * vn(k * 9.0);
      float ray = abs(fract(a * 1.75) - 0.5) * d, ring = abs(fract(d * 7.0 + 0.5 * vn(vec2(a * 3.0, 1.0))) - 0.5);
      if (n.z > 0.5) c = mix(c, vec3(0.42, 0.43, 0.42), max((1.0 - smoothstep(0.003, 0.009, ray)) * (1.0 - smoothstep(0.35, 0.8, d)), (1.0 - smoothstep(0.02, 0.05, ring)) * (1.0 - smoothstep(0.12, 0.26, d))) * 0.75);
    } else {                                                                                  // plastic gone grey
      c = mix(c, c * 0.6 + 0.045, (1.0 - uV.y) * (0.4 + 0.6 * big));
      c = mix(c, texture2D(rustMap, q * 0.7).rgb * 0.8, uV.z * smoothstep(0.4, 0.62, big));
      c = mix(c, dirt * (0.7 + 0.6 * mid), max(top * 0.6, 0.65 * (1.0 - smoothstep(0.15, 0.7, y + (mid - 0.5) * 0.4))));
    }
    #ifdef DOUBLE_SIDED
    if (!gl_FrontFacing) c = vec3(0.012, 0.011, 0.01) + 0.02 * mid;                              // the dark inside, seen through the windows
    #endif
    diffuseColor.rgb = c;
  }`).replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
  if (uV.x < 0.5 && vViewPosition.z < 14.0) { // flaking paint has an edge that catches the light
    vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition), r1 = cross(sy, normal), r2 = cross(normal, sx); float det = dot(sx, r1);
    vec3 g = sign(det) * (dFdx(gVH) * r1 + dFdy(gVH) * r2) * (0.0035 * (1.0 - smoothstep(6.0, 14.0, vViewPosition.z)));
    normal = normalize(abs(det) * normal - g); }`);
    };
    m.customProgramCacheKey = () => 'props_vehicle_' + state;
    m.needsUpdate = true;
  });
}
