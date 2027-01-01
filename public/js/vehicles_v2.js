// The factory's vehicles (README, "The cars and trucks"): two fuel tankers, a container truck, four saloon cars, two forklifts. Junk: none of them will
// drive again. Each still in its own colour under the rust, on flat tyres, with lamps, number plates, seats and glass that breaks (breakables.js). A shot at a tanker sets it on fire
// (tankfire.js). Only what is drawn: the boxes that stop a player stay as they are.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { enamel, glass, paneUv, apart } from './enamel.js';
import { panes, tankers } from './breakables.js';

const COLOURS = { red: 0x8c1a15, blue: 0x1d4c88, white: 0xb9bab4, green: 0x2b5440, silver: 0x8f9497, steel: 0x9fa3a3 };
const kept = new Map(), once = (k, f) => { if (!kept.has(k)) kept.set(k, f()); return kept.get(k); };
let fire = null; const fires = []; // what is built now burns with this tanker: everything on it, down to the lamps, has colours that char with it
const burning = (char, f) => { const was = fire; fire = char || null; if (fire && !fires.includes(fire)) fires.push(fire); const r = f(); fire = was; return r; }, hot = (k) => k + (fire ? '_' + fires.indexOf(fire) : '');
const plain = (name, color, o) => once(hot(name), () => enamel(color, { name: 'veh_' + name, char: fire, ...o }));
const M = {
  black: () => plain('black', 0x161719, { gloss: 0.3, chipped: 0, dirt: 0.5 }), chrome: () => plain('chrome', 0xa9acad, { gloss: 0.8, metal: 1, chipped: 0.4, dirt: 0.55, junk: 0.5 }), beam: () => plain('beam', 0x232629, { gloss: 0.2, chipped: 0.7, dirt: 0.8, junk: 0.85 }),
  lamp: () => plain('lamp', 0xc9ccc8, { gloss: 1, chipped: 0, dirt: 0.25 }), red: () => plain('redlamp', 0x7d0a08, { gloss: 1, chipped: 0, dirt: 0.25 }), amber: () => plain('amber', 0xb4480a, { gloss: 1, chipped: 0, dirt: 0.25 }),
  inside: () => plain('inside', 0x1b1b1c, { gloss: 0.1, chipped: 0, dirt: 0.1 }), seat: () => plain('seat', 0x3b342d, { gloss: 0, chipped: 0, dirt: 0.1 }), plate: () => plain('plate', 0xc4c5bf, { gloss: 0.4, chipped: 0.1, dirt: 0.3 }), mirror: () => plain('mirror', 0xb8c0c6, { gloss: 1, metal: 1, chipped: 0, dirt: 0.1 }),
};
const coat = (colour, char) => once(`coat_${colour}_${char ? kept.size : ''}`, () => enamel(COLOURS[colour], { name: 'veh_coat', gloss: 0.8, dirt: 0.7, chipped: 0.6, junk: 0.8, side: THREE.DoubleSide, char }));

// The model file keeps its points as small whole numbers: to ordinary numbers before moving anything.
function floats(g) { for (const k of ['position', 'normal']) { const a = g.attributes[k], f = new Float32Array(a.count * 3); for (let i = 0; i < a.count; i++) f.set([a.getX(i), a.getY(i), a.getZ(i)], i * 3); g.setAttribute(k, new THREE.BufferAttribute(f, 3)); } return g; }
const box = (w, h, d, x, y, z, rx = 0, ry = 0, rz = 0) => new THREE.BoxGeometry(w, h, d).applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz)).setPosition(x, y, z));
const add = (to, g, m) => { const o = new THREE.Mesh(g, m); o.castShadow = o.receiveShadow = true; to.add(o); return o; };
const pane = (to, g, tough, out = false) => { const o = new THREE.Mesh(g, glass().whole); o.userData.pane = tough; o.userData.out = out; to.add(o); return o; }; // tough: shots until it falls out; out: it is out already

// ---- the truck's cab, in the model's own units. The maker's badges stay off
const BADGE = /(?:8ed_Material|8ed_Metalic|016_Metalic|002_Metalic|001_Yellow)/;
const PART = (o, m) => (/tyre/i.test(m) ? 'tyre' : /rims|hubs/i.test(m) ? 'rim' : /003_Material/.test(o) ? 'window' : /005__0|007__0/.test(o) ? 'mirror' : /white|glass/i.test(m) ? 'lamp' : /red/i.test(m) ? 'red' : /yellow/i.test(m) ? 'amber' : /dark/i.test(m) ? 'black' : /grey/i.test(m) || /01[1234]_Material/.test(o) ? 'body' : /trailor/i.test(m) ? 'beam' : 'black');
const wheel = (src, part) => once(hot(part + src.uuid), () => enamel(part === 'rim' ? 0xc4c6c6 : 0x8d8a86, { name: 'veh_' + part, char: fire, map: src.map, normalMap: src.normalMap, gloss: part === 'rim' ? 0.55 : 0, metal: part === 'rim' ? 0.5 : 0, chipped: part === 'rim' ? 0.6 : 0, junk: part === 'rim' ? 0.85 : 0, dirt: 0.8 }));
export const cab = (T, colour, char) => burning(char, () => cabOf(T, colour, char));
function cabOf(T, colour, char) {
  if (!T.truck) return null;
  const scene = T.truck.scene.clone(true), bounds = T.truck.box, unit = bounds.getSize(new THREE.Vector3()).x / 2.5, mid = (bounds.min.x + bounds.max.x) / 2, v = new THREE.Vector3(), inv = new THREE.Matrix4(), gone = [], windows = [];
  scene.updateMatrixWorld(true);
  scene.traverse((o) => {
    if (!o.isMesh) return; const src = [].concat(o.material)[0], part = PART(o.name, src.name);
    if (BADGE.test(o.name)) { gone.push(o); return; }
    if (/^Object_300[12]_/.test(o.name)) { o.geometry = floats(o.geometry.clone()); inv.copy(o.matrixWorld).invert(); const p = o.geometry.attributes.position; for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld); v.x -= Math.sign(v.x - mid) * 0.17 * unit; v.applyMatrix4(inv); p.setXYZ(i, v.x, v.y, v.z); } } // front wheels in under the cab, which is drawn wider (props.js)
    if (part === 'window') { windows.push(o); return; }
    o.material = part === 'body' ? coat(colour, char) : part === 'tyre' || part === 'rim' ? wheel(src, part) : M[part]();
  });
  for (const o of gone) o.removeFromParent();
  for (const o of windows) { for (const g of apart(floats(o.geometry.clone()))) { g.computeBoundingBox(); const s = g.boundingBox.clone().applyMatrix4(o.matrixWorld).getSize(new THREE.Vector3()).divideScalar(unit); if (Math.max(s.x, s.y, s.z) < 0.3) continue; const q = pane(o.parent, paneUv(g), s.x > 1.2 && s.y > 0.5 ? 3 : 1, colour === 'white' && s.x < 0.5 && windows.out !== true && (windows.out = true)); q.position.copy(o.position); q.quaternion.copy(o.quaternion); q.scale.copy(o.scale); } o.removeFromParent(); }
  // what one sees through the glass: a dashboard, a wheel, two seats, the bunk's curtain. Metres from the front, the middle and the ground
  const room = new THREE.Group(); room.position.set(mid, bounds.min.y, bounds.max.z); room.scale.setScalar(unit); scene.add(room);
  const dark = [box(1.6, 0.06, 1.5, 0, 1.18, -1.0), box(1.6, 0.34, 0.34, 0, 1.52, -0.5, 0.12), box(0.62, 0.16, 0.2, 0.4, 1.74, -0.52, 0.3), new THREE.TorusGeometry(0.21, 0.016, 6, 26).rotateX(-1.05).translate(0.4, 1.82, -0.74), box(0.4, 0.03, 0.02, 0.4, 1.82, -0.74, -1.05), box(0.05, 0.05, 0.36, 0.4, 1.72, -0.62, 0.9), box(1.64, 1.5, 0.04, 0, 2.0, -1.66)], cloth = [];
  for (const x of [-0.42, 0.42]) cloth.push(box(0.5, 0.14, 0.5, x, 1.55, -1.1), box(0.5, 0.68, 0.13, x, 1.95, -1.4, -0.14), box(0.28, 0.2, 0.1, x, 2.38, -1.47, -0.14)); add(room, mergeGeometries(dark), M.inside()); add(room, mergeGeometries(cloth), M.seat());
  return { scene, box: bounds, drop: 0 };
}
// The rear axle of the truck model (four real wheels), in metres, to stand under a trailer.
const axle = (T) => once(hot('axle'), () => {
  const { scene, box: bounds } = T.truck, unit = bounds.getSize(new THREE.Vector3()).x / 2.5, all = new THREE.Box3(), m = new THREE.Matrix4(), parts = []; scene.updateMatrixWorld(true);
  scene.traverse((o) => { if (o.isMesh && /^Object_3_/.test(o.name)) { parts.push(o); all.union(new THREE.Box3().setFromObject(o, true)); } }); const s = 1.09 / unit, c = all.getCenter(new THREE.Vector3());
  return parts.map((o) => { const g = floats(o.geometry.clone()); g.deleteAttribute('tangent'); g.deleteAttribute('uv1'); g.applyMatrix4(m.makeScale(s, s, s).multiply(new THREE.Matrix4().makeTranslation(-c.x, -all.min.y, -c.z)).multiply(o.matrixWorld)); const src = [].concat(o.material)[0]; return [g, wheel(src, PART(o.name, src.name))]; });
});

// A semi-trailer's frame: front at z = 0, back at -len. Two rails with cross members, landing legs, side guards, mudguards, mud flaps, lamps and the bar at the back.
const frame = (len) => once(hot('frame' + len), () => {
  const steel = [], flaps = [], red = [], amber = [], plate = [], neck = 2.2, bar = (to, w, h, d, x, y, z, rx = 0, rz = 0) => to.push(box(w, h, d, x, y, z, rx, 0, rz));
  for (const s of [-1, 1]) {
    bar(steel, 0.16, 0.025, len, s * 0.46, 1.085, -len / 2); bar(steel, 0.02, 0.09, neck, s * 0.46, 1.03, -neck / 2);          // rail: low over the truck's tail...
    bar(steel, 0.02, 0.3, len - neck, s * 0.46, 0.93, -(len + neck) / 2); bar(steel, 0.16, 0.025, len - neck, s * 0.46, 0.775, -(len + neck) / 2); // ...then a full I-beam
    bar(steel, 0.12, 0.72, 0.12, s * 0.5, 0.42, -neck - 0.5); bar(steel, 0.3, 0.03, 0.26, s * 0.5, 0.045, -neck - 0.5); bar(steel, 0.05, 0.62, 0.05, s * 0.5, 0.6, -neck - 0.82, 0.75); // landing legs
    for (const y of [0.52, 0.8]) bar(steel, 0.03, 0.11, len - neck - 4.0, s * 1.14, y, -(len + neck) / 2 + 1.05); for (const q of [0.15, 0.85]) bar(steel, 0.05, 0.5, 0.06, s * 1.1, 0.78, -neck - 0.95 - q * (len - neck - 4.0)); // side guards
    for (const q of [0.1, 0.5, 0.9]) bar(amber, 0.02, 0.05, 0.1, s * 1.16, 0.8, -neck - 0.95 - q * (len - neck - 4.0)); bar(steel, 0.56, 0.02, 2.3, s * 0.9, 1.06, -len + 1.75); bar(flaps, 0.54, 0.44, 0.015, s * 0.9, 0.62, -len + 0.52); bar(steel, 0.07, 0.5, 0.07, s * 0.6, 0.8, -len + 0.1);
    bar(flaps, 0.5, 0.16, 0.05, s * 0.86, 0.72, -len + 0.06); bar(red, 0.2, 0.12, 0.03, s * 0.98, 0.72, -len + 0.03); bar(amber, 0.1, 0.12, 0.03, s * 0.8, 0.72, -len + 0.03);
  }
  bar(steel, 2.3, 0.13, 0.09, 0, 0.5, -len + 0.07); bar(plate, 0.52, 0.12, 0.015, 0, 0.72, -len + 0.04); for (let z = -0.4; z > -len; z -= 0.75) bar(steel, 2.3, 0.07, 0.05, 0, 1.06, z);
  return [[mergeGeometries(steel), M.beam()], [mergeGeometries(flaps), M.black()], [mergeGeometries(red), M.red()], [mergeGeometries(amber), M.amber()], [mergeGeometries(plate), M.plate()]];
});
export const trailerFrame = (T, root, x, z0, z1, char) => burning(char, () => trailerOf(T, root, x, z0, z1));
function trailerOf(T, root, x, z0, z1) {
  if (!T.truck) return; const len = z1 - z0, front = Math.abs(z1) > Math.abs(z0) ? 1 : -1, holder = new THREE.Group(); holder.position.set(x, 0, front > 0 ? z1 : z0); holder.rotation.y = front > 0 ? 0 : Math.PI;
  for (const [g, m] of frame(len)) add(holder, g, m); for (const at of [1.15, 2.35]) for (const [g, m] of axle(T)) add(holder, g, m).position.z = -len + at; root.add(holder);
}

// ---- lettering and warning signs of the tankers, one sheet
const signs = () => once('signs', () => {
  const c = document.createElement('canvas'); c.width = 2048; c.height = 512; const g = c.getContext('2d'); g.clearRect(0, 0, 2048, 512); g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillStyle = '#f2f0ea'; g.font = '900 210px "Arial Black", Arial, sans-serif'; g.fillText('VESTREL FUEL', 1024, 132, 1960);                                                        // upper half: the owner
  g.fillStyle = '#8c1712'; g.font = '900 150px "Arial Black", Arial, sans-serif'; g.fillText('FLAMMABLE', 560, 388, 1050);                                                                   // lower left
  g.save(); g.translate(1340, 384); g.fillStyle = '#b3160f'; g.rotate(Math.PI / 4); g.fillRect(-84, -84, 168, 168); g.strokeStyle = '#fff'; g.lineWidth = 7; g.strokeRect(-72, -72, 144, 144); g.rotate(-Math.PI / 4); g.fillStyle = '#fff'; g.beginPath(); g.moveTo(0, -74); g.bezierCurveTo(46, -28, 50, 14, 20, 32); g.bezierCurveTo(34, 2, 10, -10, 10, -26); g.bezierCurveTo(-6, -2, -24, 2, -14, 32); g.bezierCurveTo(-56, 12, -40, -26, 0, -74); g.fill(); g.fillRect(-36, 38, 72, 8); g.font = '900 40px Arial'; g.fillText('3', 0, 72); g.restore(); // flammable liquid
  g.fillStyle = '#c2500c'; g.fillRect(1560, 290, 380, 190); g.strokeStyle = '#111'; g.lineWidth = 10; g.strokeRect(1565, 295, 370, 180); g.beginPath(); g.moveTo(1565, 385); g.lineTo(1935, 385); g.stroke(); g.fillStyle = '#111'; g.font = '900 84px Arial'; g.fillText('33', 1750, 342); g.fillText('1203', 1750, 434); // petrol
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
});
const PICK = { name: [0, 0.5, 1, 1], flammable: [0.01, 0, 0.53, 0.5], diamond: [0.59, 0, 0.72, 0.5], number: [0.757, 0.05, 0.952, 0.45] };
const cutTo = (g, [u0, v0, u1, v1]) => { const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, u0 + uv.getX(i) * (u1 - u0), v0 + uv.getY(i) * (v1 - v0)); return g; };

// A fuel tanker's barrel. Everything stays inside the trailer's collision box [cx +- 1.25, 0..3.7, z0..z1]; the truck is on the z0 end.
export const tanker = (root, cx, z0, z1, n, char) => burning(char, () => tankerOf(root, cx, z0, z1, n, char));
function tankerOf(root, cx, z0, z1, n, char) {
  const len = z1 - z0, R = 1.17, Y = 2.28, body = len - 0.9, half = body / 2, G = new THREE.Group(); G.position.set(cx, 0, (z0 + z1) / 2); root.add(G);
  const shell = enamel(COLOURS.white, { name: 'veh_coat', gloss: 0.75, dirt: 0.65, chipped: 0.6, junk: 0.78, char }), band = enamel(n % 2 ? COLOURS.blue : COLOURS.red, { name: 'veh_coat', gloss: 0.75, dirt: 0.65, chipped: 0.6, junk: 0.78, char }), iron = enamel(0x6f7476, { name: 'veh_coat', gloss: 0.3, dirt: 0.7, chipped: 0.7, junk: 0.95, char }), tube = (r, l, a = 0, w = 6.2832, seg = 72) => new THREE.CylinderGeometry(r, r, l, seg, 1, true, a, w).rotateX(Math.PI / 2);
  const hull = [tube(R, body)]; for (const s of [-1, 1]) { const q = 14, pts = []; for (let i = 0; i <= q; i++) { const a = i / q * Math.PI / 2; pts.push(new THREE.Vector2(Math.max(0.0001, Math.cos(a) ** 0.7 * R), Math.sin(a) * 0.4)); } const cap = new THREE.LatheGeometry(pts, 64).rotateX(Math.PI / 2); if (s < 0) cap.rotateY(Math.PI); hull.push(cap.translate(0, 0, s * half)); }
  add(G, mergeGeometries(hull).translate(0, Y, 0), shell);
  add(G, mergeGeometries([-1, 1].map((s) => tube(R + 0.004, body - 0.02, (s > 0 ? Math.PI / 2 : -Math.PI / 2) - 0.34, 0.68, 20))).translate(0, Y, 0), band); // the coloured band along both sides
  const rings = [-half, -half * 0.5, 0, half * 0.5, half].map((z) => new THREE.TorusGeometry(R + 0.002, 0.016, 6, 72).translate(0, Y, z)), lids = [], walk = [], rail = [];
  for (const z of [-half * 0.72, 0, half * 0.72]) { lids.push(new THREE.CylinderGeometry(0.3, 0.3, 0.14, 28).translate(0, Y + R + 0.03, z), new THREE.CylinderGeometry(0.25, 0.27, 0.05, 28).translate(0, Y + R + 0.12, z), box(0.5, 0.03, 0.05, 0, Y + R + 0.155, z)); for (let k = 0; k < 6; k++) lids.push(new THREE.CylinderGeometry(0.018, 0.018, 0.05, 6).translate(Math.cos(k * 1.047) * 0.28, Y + R + 0.12, z + Math.sin(k * 1.047) * 0.28)); }
  for (const x of [-0.5, 0.5]) { walk.push(box(0.26, 0.025, body * 0.94, x, Y + 1.075, 0, 0, 0, -x * 0.5)); for (let z = -body * 0.46; z <= body * 0.47; z += body * 0.155) rail.push(box(0.025, 0.34, 0.025, x * 1.18, 3.5, z)); rail.push(box(0.03, 0.03, body * 0.94, x * 1.18, 3.67, 0)); }
  for (const s of [-1, 1]) { walk.push(box(0.34, 0.5, 1.7, s * 0.93, 1.3, len * 0.07)); for (let k = 0; k < 4; k++) walk.push(box(0.12, 0.66, 0.1, s * 0.62, 1.3, -half * 0.8 + k * half * 0.5, 0, 0, s * -0.5)); rail.push(box(0.02, 0.05, 0.16, s * 1.11, 1.38, len * 0.07), box(0.006, 0.44, 0.012, s * 1.102, 1.3, len * 0.07 + 0.4), box(0.006, 0.44, 0.012, s * 1.102, 1.3, len * 0.07 - 0.4)); } // hose lockers, the saddles it lies in
  for (const x of [0.36, 0.84]) rail.push(box(0.035, 2.5, 0.035, x, 2.42, half + 0.43)); for (let k = 0; k < 8; k++) rail.push(box(0.48, 0.03, 0.03, 0.6, 1.3 + k * 0.3, half + 0.43)); // ladder at the back
  for (let k = 0; k < 3; k++) lids.push(new THREE.CylinderGeometry(0.07, 0.07, 0.16, 16).rotateZ(Math.PI / 2).translate(1.08, 0.93, len * 0.07 - 1.3 - k * 0.24), new THREE.CylinderGeometry(0.09, 0.09, 0.04, 16).rotateZ(Math.PI / 2).translate(1.17, 0.93, len * 0.07 - 1.3 - k * 0.24)); // outlets
  add(G, mergeGeometries([...rings, ...walk]), iron); add(G, mergeGeometries(lids), M.chrome()); add(G, mergeGeometries(rail), M.beam());
  const ink = enamel(0xffffff, { name: 'veh_signs', map: signs(), gloss: 0.3, dirt: 0.6, chipped: 0.8, junk: 0.5, char }); Object.assign(ink, { transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }); const list = [];
  for (const s of [-1, 1]) { const on = (l, lo, hi, z, pick) => { const g = new THREE.CylinderGeometry(R + 0.009, R + 0.009, l, 14, 1, true, lo, hi - lo), uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) { const u = uv.getX(i), v = uv.getY(i); uv.setXY(i, 1 - v, u); } g.rotateX(Math.PI / 2); cutTo(g, pick); if (s < 0) g.rotateY(Math.PI); list.push(g.translate(0, Y, z * s)); }, q = Math.PI / 2; on(4.6, q - 0.25, q + 0.25, 0.2, PICK.name); on(2.1, q - 0.78, q - 0.45, half * 0.42, PICK.flammable); on(0.62, q - 0.86, q - 0.36, -half * 0.55, PICK.diamond); }
  for (const [pick, w, h, x, y] of [[PICK.diamond, 0.62, 0.62, -0.35, 2.55], [PICK.number, 0.5, 0.26, -0.35, 1.95]]) list.push(cutTo(new THREE.PlaneGeometry(w, h), pick).translate(x, y, half + 0.415));
  const o = add(G, mergeGeometries(list), ink); o.castShadow = false; o.renderOrder = 1;
  tankers.push({ x: cx, z: (z0 + z1) / 2, half, R, Y, top: Y + R, char });
}

// ---- the saloon (tools/blender/build_car.py): front towards +x there
export function cars(root, model, boxes) {
  const paints = ['red', 'blue', 'silver', 'green'], parts = {}; model.traverse((o) => { if (o.isMesh) parts[o.name] = o.geometry; });
  const own = { black: 'black', chrome: 'chrome', lamp: 'lamp', red: 'red', amber: 'amber', inside: 'inside', seat: 'seat', plate: 'plate', mirror: 'mirror' }, tint = (k) => once('car_' + k, () => enamel({ black: 0x1b1c1e, chrome: 0xb4b7b8, lamp: 0xcfd2cf, red: 0x860b08, amber: 0xbd4c0a, inside: 0x242426, seat: 0x5a5046, plate: 0xd2d3cd, mirror: 0xb8c0c6, rubber: 0x202021, steel: 0x8f9394 }[k], { name: 'veh_car_' + k, vertexColors: true, gloss: { chrome: 0.9, mirror: 1, lamp: 1, red: 1, amber: 1, steel: 0.5, black: 0.25, plate: 0.3 }[k] || 0, metal: /chrome|mirror|steel/.test(k) ? 1 : 0, chipped: k === 'steel' ? 0.6 : 0, junk: { steel: 0.95, chrome: 0.7 }[k] || 0, dirt: /inside|seat/.test(k) ? 0.25 : 0.8 }));
  boxes.forEach(([x0, , z0, x1, y1, z1], i) => {
    const h = new THREE.Group(), paint = once('saloon' + i, () => enamel(COLOURS[paints[i % 4]], { name: 'veh_coat', gloss: 0.85, dirt: 0.75, chipped: 0.6, junk: [0.82, 0.95, 0.75, 0.9][i % 4], vertexColors: true }));
    h.position.set((x0 + x1) / 2, 0, (z0 + z1) / 2); h.rotation.y = (z0 < 0 ? 1 : -1) * Math.PI / 2; h.scale.set(1, y1 / 1.37, 1.03); h.rotation.order = 'YXZ'; h.rotation.x = [0.03, -0.038, 0.034, -0.03][i % 4]; h.rotation.z = [0.008, -0.01, -0.012, 0.01][i % 4]; h.position.y = -0.045; root.add(h); // on flat tyres, one side lower
    for (const [k, g] of Object.entries(parts)) { if (k.startsWith('glass_')) pane(h, g, /wind|rear/.test(k) ? 3 : 1, [/_lb/, /_rf|_rear/, /_rb/, /_lf|_rb/][i % 4].test(k)); else add(h, g, k === 'paint' ? paint : tint(own[k] || k)); }
  });
}
// every pane comes out of the props (which are joined by kind) into a place of its own, where it can break
export function hang(root, scene) {
  root.updateMatrixWorld(true); const list = []; root.traverse((o) => { if (o.userData.pane) list.push(o); });
  const G = new THREE.Group(); G.name = 'panes'; for (const o of list) { const m = new THREE.Mesh(o.geometry, o.material); m.matrixAutoUpdate = false; m.matrix.copy(o.matrixWorld); m.receiveShadow = true; m.renderOrder = 2; m.name = 'veh_pane'; o.removeFromParent(); G.add(m); const e = new THREE.Box3().setFromObject(m).getSize(new THREE.Vector3()).toArray().sort((a, b) => b - a); panes.push({ wide: e[0], high: e[1], mesh: m, tough: o.userData.pane, hits: 0, out: !!o.userData.out, gone: !!o.userData.out }); if (o.userData.out) m.material = glass().broken; } scene.add(G); G.updateMatrixWorld(true); return G;
}
