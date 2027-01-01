// The big things of the Abandoned Port, built onto its collision boxes (shared/port.js says what is solid; here is only what one
// sees): warehouse, wreck, fallen crane, quay, walls, racks, and what stands beyond the walls. World metres, no model files.
// Nothing here sticks out of its box by more than 0.25 m, and no box is drawn see-through: one can shoot through nothing that looks closed.
import * as THREE from 'three';
import { MAP_BOXES } from '/shared/port.js';
import * as T from './textures.js';
import { Pieces } from './pieces.js';
import { entranceWear } from './metro_decay.js';
import { photoDetail } from './photo_tex.js';
import { debris } from './port_decay.js';
import { ROOF, roofSheets } from './port_shape.js';
import { ribs, wear } from './port_wear.js';

const load = (url, repeat = true, colour = true) => { const t = new THREE.TextureLoader().load(url); if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; if (colour) t.colorSpace = THREE.SRGBColorSpace; return t; };
const rnd = (n) => { const s = Math.sin(n * 127.1 + 11.7) * 43758.5453; return s - Math.floor(s); };
const HOLD = [30.35, -21.7, 39.2, 21.7];                // the inside of the wreck
const of = (type) => MAP_BOXES.filter((b) => b[6] === type);

const boards = () => { const t = load('/models/props/crate_wood.webp'); t.repeat.set(1 / 2.4, 1 / 1.2); return t; };
function materials() {
  const std = (o) => new THREE.MeshStandardMaterial({ roughness: 0.85, ...o }), sheet = load('/models/district/worn_corrugated_iron.webp');
  const M = {
    hall_cladding: ribs(wear(std({ color: 0x7f8782 }), { rust: 0.62, run: 0.8, plates: [0.95, 3.4] }), 0.16),
    roof_iron: wear(std({ map: sheet, color: 0x777871, side: THREE.DoubleSide }), { rust: 0.75, run: 0.2 }),
    concrete: wear(std({ color: 0x8d8a82 }), { stone: true, run: 0.75 }),
    old_steel: wear(std({ color: 0x5a605f, metalness: 0.2 }), { rust: 0.85, run: 0.5 }),
    door_iron: wear(std({ color: 0x4d5f63 }), { rust: 0.6, run: 0.9, plates: [1.25, 2.0] }),
    hull_iron: wear(std({ color: 0x2c343c }), { rust: 0.62, run: 1, plates: [4.2, 1.45], low: [1.7, 0x5c2a21], high: [3.95, 0x9c9a90], inner: [...HOLD, 0x4a3a30] }),
    rib_iron: wear(std({ color: 0x4b3b31 }), { rust: 0.9, run: 0.6 }),
    scrap: wear(std({ color: 0x4b3b31 }), { rust: 0.9, run: 0.6 }), // the same lying flat, without steel's shine
    exterior_deck: wear(std({ color: 0x5b3a31 }), { rust: 0.6, run: 0, plates: [5.6, 1.9] }),
    house_iron: wear(std({ color: 0xa5a297 }), { rust: 0.45, run: 1, plates: [2.8, 2.6] }),
    crane_iron: wear(std({ color: 0x6f7466 }), { rust: 0.55, run: 0.9, plates: [2.2, 1.8] }),
    rack_iron: wear(std({ color: 0x3f5a72 }), { rust: 0.6, run: 0.4 }),
    dark: std({ color: 0x14130f, roughness: 1 }),
    port_window: std({ color: 0x23282a, roughness: 0.3 }), shard_edge: std({ color: 0x4d5553, roughness: 0.4 }),
    hemp: std({ color: 0x5d5443, roughness: 1 }),
    pane_light: new THREE.MeshBasicMaterial({ color: 0x8e9a9c }),
    crate: std({ map: boards(), color: 0xb9b0a2 }), crate_pale: std({ map: boards(), color: 0xe0d3bf }), crate_green: std({ map: boards(), color: 0x6f7a62 }), shelf_board: std({ map: boards(), color: 0x857a6c }), back_sheet: ribs(wear(std({ color: 0x5d625c }), { rust: 0.55, run: 0.6 }), 0.12), drum_a: wear(std({ color: 0x3c4f4a }), { rust: 0.6, run: 0.5 }), drum_b: wear(std({ color: 0x5b3a31 }), { rust: 0.55, run: 0.5 }), sacks: photoDetail(std({ color: 0x5b5344, roughness: 1 }), 'cotton_jersey', { scale: 2, amount: 0.7, tint: 0, relief: 0.8 }),
  };
  photoDetail(M.concrete, 'cracked_concrete_wall', { scale: 0.36, amount: 0, tint: 0, relief: 1.2 });
  for (const k of ['hull_iron', 'crane_iron', 'exterior_deck']) photoDetail(M[k], 'rust_coarse_01', { scale: 0.45, amount: 0, tint: 0, relief: 0.9 });
  for (const [k, m] of Object.entries(M)) m.name = k;
  for (const k of ['hall_cladding', 'concrete', 'hull_iron']) M[k].shadowSide = THREE.DoubleSide; // both faces of a wall cast: by its inner one alone the sun shone in along its foot
  return M;
}

function warehouse(P) {
  for (const b of of('warehouse')) {
    const [x0, y0, z0, x1, y1, z1] = b;
    if (y0 > 0) { P.box('hall_cladding', ...b.slice(0, 6), 2.4); continue; }
    P.box('hall_cladding', x0, 1.1, z0, x1, y1, z1, 2.4); P.box('concrete', x0, 0, z0, x1, 1.1, z1);
  }
  for (const s of roofSheets()) P.box('roof_iron', ...s, 2.4);
  P.box('concrete', ROOF.x0 - 0.2, 8.06, -23.1, ROOF.x1 + 0.2, 8.3, -22.8); P.box('concrete', ROOF.x0 - 0.2, 8.06, 22.8, ROOF.x1 + 0.2, 8.3, 23.1);
  // columns, trusses, purlins
  for (let k = -3; k <= 3; k++) {
    const z = k * 6.6;
    for (const x of [-46.88, -22.52]) if (!(x > -30 && Math.abs(z) > 6.7 && Math.abs(z) < 11.3)) for (const [a, b, c, d] of [[-0.12, -0.13, 0.12, -0.1], [-0.12, 0.1, 0.12, 0.13], [-0.02, -0.1, 0.02, 0.1]]) P.box('old_steel', x + a, 0, z + b, x + c, 7.9, z + d);
    P.box('old_steel', -46.9, 7.82, z - 0.08, -22.5, 7.97, z + 0.08); P.box('old_steel', -46.9, 6.75, z - 0.07, -22.5, 6.87, z + 0.07);
    for (let i = 0; i < 10; i++) { const x = -46.8 + i * 2.43; P.beam('old_steel', [x, 6.85, z], [x + 1.215, 7.85, z], 0.07); P.beam('old_steel', [x + 1.215, 7.85, z], [x + 2.43, 6.85, z], 0.07); }
  }
  for (let i = 1; i < 10; i++) { const x = ROOF.x0 + i * 2.5; P.box('old_steel', x - 0.05, 7.9, -22.6, x + 0.05, 8, 22.6); }
  // windows under the eaves: bright from inside, dark from the yard; some panes out
  const pane = (x, z, alongX, out) => {
    for (let i = 0; i < 4; i++) for (let j = 0; j < 2; j++) {
      const a = -1.2 + i * 0.6, y = 5.3 + j * 0.62, r = rnd(x * 3.1 + z * 7.7 + i * 1.3 + j * 5.1);
      const q = (mat, d) => (alongX ? P.box(mat, x + a + 0.03, y + 0.03, z + d - 0.005, x + a + 0.57, y + 0.59, z + d + 0.005) : P.box(mat, x + d - 0.005, y + 0.03, z + a + 0.03, x + d + 0.005, y + 0.59, z + a + 0.57));
      q(r < 0.34 ? 'dark' : 'port_window', out); if (r > 0.12) q('pane_light', -out);
      if (r < 0.34) for (let k = 0; k < 3; k++) { const u = rnd(r * 91 + k), v = rnd(r * 57 + k * 3), s = 0.1 + 0.16 * rnd(r * 33 + k), x1 = a + 0.03 + (k % 2 ? 0 : 0.54 - s) , y1 = y + 0.03 + (k < 2 ? 0 : 0.56 - s) * (0.6 + 0.4 * v); const d = out * 1.03; if (alongX) P.box('port_window', x + x1, y1, z + d - 0.004, x + x1 + s * (0.6 + u), y1 + s, z + d + 0.004); else P.box('port_window', x + d - 0.004, y1, z + x1, x + d + 0.004, y1 + s, z + x1 + s * (0.6 + u)); } // what is left of a pane
    }
    for (const d of [out, -out]) if (alongX) P.box('old_steel', x - 1.27, 5.24, z + d * 0.9 - 0.006, x + 1.27, 6.6, z + d * 0.9 + 0.006); else P.box('old_steel', x + d * 0.9 - 0.006, 5.24, z - 1.27, x + d * 0.9 + 0.006, 6.6, z + 1.27);
  };
  for (const z of [-18, -13.5, -4, 0, 4, 13.5, 18]) pane(-22.2, z, false, 0.24);
  for (const s of [-1, 1]) for (const x of [-45, -35, -31.5, -24.6]) pane(x, s * 22.8, true, s * 0.24);
  // the doors: frames, and the sliding leaves pushed aside on their rails, outside
  for (const s of [-1, 1]) {
    for (const [a, b, h, side] of [[-42, -37, 4, 1], [-28, -25, 2.8, -1]]) {
      const w = b - a, z = s * 23.09, l = side > 0 ? b + 0.05 : a - w - 0.05;
      P.box('door_iron', l, 0.08, z - 0.04, l + w, h + 0.1, z + 0.04); P.box('old_steel', Math.min(a, l), h + 0.1, z - 0.07, Math.max(b, l + w), h + 0.24, z + 0.07);
      for (const x of [a, b]) P.box('old_steel', x - 0.06, 0, s * 22.8 - 0.25, x + 0.06, h, s * 22.8 + 0.25);
      P.box('old_steel', a, h - 0.02, s * 22.8 - 0.25, b, h + 0.1, s * 22.8 + 0.25);
    }
    P.box('old_steel', -22.45, 2.95, s * 9 - 2, -21.95, 3.08, s * 9 + 2);
    P.box('door_iron', -21.95, 0.08, s * 13.05 - 2, -21.87, 3.1, s * 13.05 + 2); P.box('old_steel', -22, 3.1, s * 11 - 4.05, -21.84, 3.24, s * 11 + 4.05);
  }
}

function racks(P) { // full of crates: nothing to see or shoot through
  for (const [x0, y0, z0, x1, y1, z1] of of('shelf')) {
    const alongX = x1 - x0 > z1 - z0, a0 = alongX ? x0 : z0, a1 = alongX ? x1 : z1, L = a1 - a0, n = Math.round(L / 1.7);
    const box = (m, a, y, d, A, Y, D, ...r) => (alongX ? P.box(m, a, y, z0 + d, A, Y, z0 + D, ...r) : P.box(m, x0 + d, y, a, x0 + D, Y, A, ...r));
    const W = alongX ? z1 - z0 : x1 - x0;
    box('back_sheet', a0 + 0.1, 0.12, W / 2 - 0.03, a1 - 0.1, y1 - 0.02, W / 2 + 0.03); for (const y of [0.16, 1.36]) box('shelf_board', a0 + 0.02, y, 0.05, a1 - 0.02, y + 0.06, W - 0.05); // shelves against a sheet of iron: nothing to see or shoot through
    for (let i = 0; i <= n; i++) { const a = a0 + (L - 0.08) * i / n; for (const d of [0, W - 0.08]) box('rack_iron', a, 0, d, a + 0.08, y1, d + 0.08); }
    for (const y of [0.1, 1.3]) for (const d of [0, W - 0.05]) box('rack_iron', a0, y, d, a1, y + 0.12, d + 0.05);
    for (const [y, top] of [[0.22, 1.27], [1.42, y1]]) for (const face of [0, 1]) for (let a = a0 + 0.14; a < a1 - 0.3;) { // both sides of it: crates of many sizes, drums, sacks, gaps
      const r = rnd(a * 5.3 + y * 9 + x0 + face * 3.7), r2 = rnd(a * 9.1 + y * 3 + z0 + face), w = Math.min(a1 - 0.12 - a, 0.45 + r * 0.6), room = top - y, deep = W / 2 - 0.08, near = (p) => (face ? [W - p[1], W - p[0]] : p), c = a + w / 2, mid = face ? W - deep * 0.5 : deep * 0.5, [X, Z] = alongX ? [c, z0 + mid] : [x0 + mid, c];
      if (r2 < 0.5) { const h = room * (0.45 + 0.5 * rnd(a * 3.3 + y)), d = near([0.03 + 0.1 * rnd(a), deep * (0.75 + 0.25 * r)]); box(r < 0.4 ? 'crate' : r < 0.75 ? 'crate_pale' : 'crate_green', a + 0.02, y, d[0], a + w - 0.03, y + h, d[1], 1, true); if (h < room * 0.55 && w > 0.6) { const e = near([0.1, deep * 0.7]); box('crate_pale', a + 0.1, y + h, e[0], a + w * 0.7, y + h + room * 0.28, e[1], 1, true); } }
      else if (r2 < 0.68 && w > 0.5) { const R = Math.min(w, deep) * 0.46; P.tube(r < 0.5 ? 'drum_a' : 'drum_b', X, y, y + Math.min(room - 0.06, 0.88), Z, R, 18); for (const q of [0.02, 0.3, 0.58, 0.86]) if (q < room - 0.08) P.tube('old_steel', X, y + q * 0.98, y + q * 0.98 + 0.02, Z, R + 0.012, 18); }
      else if (r2 < 0.86) for (let k = 0; k < 3; k++) { const g = new THREE.SphereGeometry(0.5, 10, 7).scale(w * 0.9, 0.2, deep * 0.85); if (!alongX) g.rotateY(Math.PI / 2); P.put('sacks', g.translate(X + 0.03 * Math.sin(k * 3 + a), y + 0.09 + k * 0.165, Z + 0.03 * Math.cos(k * 5 + a)), X, Z); }
      a += w + 0.03 + (rnd(a * 2.2) < 0.3 ? 0.25 : 0); }
  }
}

function wreck(P) {
  for (const b of of('hull')) P.box('hull_iron', ...b.slice(0, 6));
  for (const [x0, y0, z0, x1, y1, z1] of of('deck')) { P.box('exterior_deck', x0, y1 - 0.05, z0, x1, y1, z1); P.box('rib_iron', x0, y0, z0, x1, y1 - 0.05, z1); }
  // frames of the hull, seen from the hold, and beams under the deck
  for (let z = -21; z <= 21; z += 1.05) {
    const s = Math.abs(z), open = s > 5.95 && s < 9.3;
    P.box('rib_iron', 30.4, open ? 3 : 0, z - 0.04, 30.52, 3, z + 0.04); P.box('rib_iron', 38.98, 0, z - 0.04, 39.1, s < 4 ? 3.2 : 3, z + 0.04);
    if (s > 4.1) P.box('rib_iron', 30.4, 2.86, z - 0.04, 39.1, 3, z + 0.04);
  }
  for (const y of [0.9, 2]) P.box('rib_iron', 39.02, y, -21.6, 39.1, y + 0.1, 21.6);
  // rubbing strakes and the bulwark's rail outside; the coaming of the hatch; bitts on deck
  for (const s of [-1, 1]) { P.box('hull_iron', 29.94, 2.72, Math.min(s * 0, s * 16.2), 30, 2.9, Math.max(0, s * 16.2)); P.box('hull_iron', 29.95, 3.9, Math.min(0, s * 16.2), 30.45, 3.96, Math.max(0, s * 16.2)); }
  P.box('rib_iron', 32, 3.2, -4.08, 37.5, 3.32, -4); P.box('rib_iron', 32, 3.2, 4, 37.5, 3.32, 4.08); P.box('rib_iron', 31.92, 3.2, -4.08, 32, 3.32, 4.08); P.box('rib_iron', 37.5, 3.2, -4.08, 37.58, 3.32, 4.08);
  for (const z of [-19, -7, 7, 19]) for (const d of [0, 0.6]) { P.tube('old_steel', 38.5, 3.2, 3.62, z + d, 0.13); P.tube('old_steel', 38.5, 3.6, 3.66, z + d, 0.17); }
  // torn edges round the holes: bent plate ends, on the outside
  for (const s of [-1, 1]) for (const z of [6, 9.2]) for (let i = 0; i < 9; i++) { const y = 0.1 + i * 0.32, w = 0.05 + 0.1 * rnd(i * 3.3 + z + s), q = s * z + (z === 6 ? s : -s) * w / 2; P.box('rib_iron', 29.93 - 0.05 * rnd(i + z), y, q - w / 2, 30.06, y + 0.2 + 0.1 * rnd(i * 7 + z), q + w / 2); }
  for (const [x0, y0, z0, x1, y1, z1] of of('step')) { P.box('door_iron', x0, y0, z0, x1, y1 - 0.04, z1); P.box('old_steel', x0 - 0.02, y1 - 0.04, z0, x1, y1, z1); }
  // the ship's other half, over the water: deckhouse, bridge, funnel, mast
  P.box('hull_iron', 39.5, -1.7, -22, 47, 3.6, 22); P.box('exterior_deck', 39.5, 3.6, -22, 47, 3.65, 22);
  const frame = (x, y0, z0, y1, z1, d) => { for (const [a, b, c, e] of [[y0 - 0.06, z0 - 0.06, y0, z1 + 0.06], [y1, z0 - 0.06, y1 + 0.06, z1 + 0.06], [y0, z0 - 0.06, y1, z0], [y0, z1, y1, z1 + 0.06]]) P.box('old_steel', x - d, a, b, x + 0.01, c, e); };
  const shards = (x, y0, z0, y1, z1, n) => { for (let i = 0; i < 6; i++) { const low = i % 2, a = z0 + (z1 - z0) * rnd(n + i), w = 0.1 + 0.16 * rnd(n * 3 + i), h = (0.12 + 0.3 * rnd(n * 7 + i)) * (low ? 1 : -1), y = low ? y0 : y1, b = Math.min(z1, a + w), g = new THREE.BufferGeometry(); // what is left of the glass
    g.setAttribute('position', new THREE.Float32BufferAttribute(low ? [x, y, a, x, y, b, x, y + h, a + w * 0.3] : [x, y, b, x, y, a, x, y + h, a + w * 0.3], 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute([-1, 0, 0, -1, 0, 0, -1, 0, 0], 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1], 2)); g.setIndex([0, 1, 2]); P.put('port_window', g, x, a); } };
  const deck = (x0, z, x1, y0, y1) => { P.box('house_iron', x0, y0, -z, x1, y1, z); P.box('old_steel', x0 - 0.35, y1, -z - 0.35, x1 + 0.35, y1 + 0.1, z + 0.35);
    for (let q = -z + 1, i = 0; q < z - 0.6; q += 1.7, i++) { const r = rnd(q * 3 + y0), Y = y1 - 1.6;
      if (i % 5 === 3) { const open = r < 0.5 ? 0.85 : 0; P.box('dark', x0 - 0.02, y0 + 0.12, q - 0.42, x0 + 0.02, y0 + 2.1, q + 0.42); frame(x0, y0 + 0.1, q - 0.45, y0 + 2.14, q + 0.45, 0.07); // a door, hanging open or shut
        const g = new THREE.BoxGeometry(0.05, 1.96, 0.82).translate(0, 0, 0.41).applyMatrix4(new THREE.Matrix4().makeRotationY(-open * 1.9).setPosition(x0 - 0.05, y0 + 1.12, q - 0.41)); P.put('door_iron', g, x0, q); continue; }
      P.box(r < 0.55 ? 'dark' : 'port_window', x0 - 0.02, Y, q - 0.35, x0 + 0.02, Y + 0.8, q + 0.35); frame(x0, Y, q - 0.35, Y + 0.8, q + 0.35, 0.09); if (r < 0.4) shards(x0 - 0.03, Y, q - 0.35, Y + 0.8, q + 0.35, q + y0);
    }
    for (let q = -z - 0.2, i = 0; q < z + 0.2; q += 1.25, i++) { const gone = rnd(q * 1.9 + y1) < 0.3, lean = (rnd(q + y1 * 3) - 0.5) * (gone ? 0.9 : 0.12); // the rail on its roof: bent, pieces missing
      P.beam('old_steel', [x0 - 0.28, y1 + 0.1, q], [x0 - 0.28 + lean, y1 + (gone ? 0.6 : 1.05), q + lean * 0.6], 0.045); if (!gone && q + 1.25 < z + 0.2 && rnd((q + 1.25) * 1.9 + y1) >= 0.3) for (const h of [0.6, 1.02]) P.beam('old_steel', [x0 - 0.28, y1 + h, q], [x0 - 0.28, y1 + h - 0.05 * rnd(q), q + 1.25], 0.035); } };
  deck(39.7, 13, 46.4, 3.65, 6.9); deck(39.9, 11, 46, 7, 9.6); deck(40.4, 9.5, 45, 9.7, 12.3);
  for (let q = -9; q < 9; q += 1.2) { const r = rnd(q); P.box(r < 0.6 ? 'dark' : 'port_window', 40.38, 11, q + 0.08, 40.42, 12, q + 1.1); frame(40.4, 11, q + 0.08, 12, q + 1.1, 0.1); if (r < 0.45) shards(40.37, 11, q + 0.08, 12, q + 1.1, q); }
  P.tube('crane_iron', 43.6, 12.4, 16.6, 5, 1.25, 18, 1.05); P.tube('dark', 43.6, 16.6, 16.9, 5, 1.07, 18);
  P.tube('old_steel', 42, 12.4, 20, -3, 0.16, 8, 0.07); P.beam('old_steel', [42, 17.5, -5.2], [42, 17.5, -0.8], 0.09); P.beam('old_steel', [42, 19, -3], [46.6, 3.7, -15], 0.03); P.beam('old_steel', [42, 19, -3], [46.6, 3.7, 15], 0.03);
  for (const [z, l] of [[-15.6, 1], [15.6, -1]]) { P.box('old_steel', 41, 3.65, z - 0.3, 41.6, 7.5, z + 0.3); P.beam('old_steel', [41.3, 7.3, z], [42.5, 9.6, z - l * 5], 0.22); }
  // rails along the seaward deck
  for (const s of [-1, 1]) for (const y of [4.1, 4.6]) P.beam('old_steel', [46.8, y, s * 13], [46.8, y, s * 22], 0.04);
}

function crane(P) {
  const [house, jib, leg] = of('crane');
  { const [x0, y0, z0, x1, y1, z1] = house; // the machinery house, on its side
    P.box('crane_iron', x0, y0, z0, x1, y1, z1);
    for (const y of [0.1, 1.9, 3.7, 5.38]) P.box('crane_iron', x0 - 0.05, y, z0 - 0.05, x1 + 0.05, y + 0.12, z1 + 0.05);
    for (let x = x0; x < x1 + 0.1; x += (x1 - x0) / 4) for (const z of [z0 - 0.045, z1 - 0.005]) P.box('crane_iron', x - 0.05, 0, z, x + 0.05, y1, z + 0.05);
    for (const [z, o] of [[z0, -1], [z1, 1]]) { for (let i = 0; i < 2; i++) { const x = x0 + 1.55 + i * 1.4; P.box(i ? 'dark' : 'port_window', x, 2.25, z + o * 0.02 - 0.01, x + 1.05, 3.4, z + o * 0.02 + 0.01);
        for (const [a, b, c, d] of [[-0.06, 2.19, 1.11, 2.25], [-0.06, 3.4, 1.11, 3.46], [-0.06, 2.25, 0, 3.4], [1.05, 2.25, 1.11, 3.4]]) P.box('old_steel', x + a, b, Math.min(z, z + o * 0.09), x + c, d, Math.max(z, z + o * 0.09)); if (i) for (let k = 1; k < 5; k++) P.beam('old_steel', [x + k * 0.21, 2.25, z + o * 0.06], [x + k * 0.21 + (k === 3 ? 0.16 : 0), 3.4, z + o * (k === 3 ? 0.13 : 0.06)], 0.025); }
      P.box('door_iron', x0 + 3.95, 0.35, Math.min(z, z + o * 0.05), x0 + 4.8, 2.3, Math.max(z, z + o * 0.05)); for (const h of [0.6, 1.95]) P.box('old_steel', x0 + 3.88, h, Math.min(z, z + o * 0.09), x0 + 4.1, h + 0.12, Math.max(z, z + o * 0.09));
      P.rope('dark', [[x0 + 0.4, 5.55, z + o * 0.05], [x0 + 0.6, 4.4, z + o * 0.12], [x0 + 0.45, 3, z + o * 0.1], [x0 + 0.7, 1.4, z + o * 0.14]], 0.02); P.rope('dark', [[x0 + 2.6, 5.55, z + o * 0.05], [x0 + 3.1, 4.9, z + o * 0.12], [x0 + 3.7, 4.7, z + o * 0.12], [x0 + 4.6, 5.5, z + o * 0.05]], 0.02);
      for (let i = 0; i < 6; i++) P.box('old_steel', x0 + 0.2, 4 + i * 0.2, z + o * 0.03 - 0.02, x0 + 1.2, 4.1 + i * 0.2, z + o * 0.03 + 0.02); }
    P.tube('old_steel', (x0 + x1) / 2, y1, y1 + 0.35, 0, 1.7, 24); P.box('old_steel', x0 + 0.6, y1, -0.4, x0 + 1.4, y1 + 1.1, 0.4);
  }
  for (const [[x0, y0, z0, x1, y1, z1], step] of [[jib, 1.5], [leg, 1.2]]) { // box girders: flanges and stiffeners
    P.box('crane_iron', x0, y0, z0, x1, y1, z1);
    for (const y of [0.02, y1 - 0.08]) P.box('crane_iron', x0, y, z0 - 0.07, x1, y + 0.08, z1 + 0.07);
    for (let x = x0 + step / 2; x < x1; x += step) P.box('crane_iron', x - 0.03, 0.1, z0 - 0.055, x + 0.03, y1 - 0.08, z1 + 0.055);
  }
  for (const z of [-0.5, 0.5]) { const g = new THREE.CylinderGeometry(0.75, 0.75, 0.16, 20).rotateX(Math.PI / 2).translate(12.5, 1.25, z * 2.02); P.put('old_steel', g, 12.5, 0); }
  P.rope('dark', [[12.9, 1.8, 0.5], [13.5, 0.4, 0.9], [14.4, 0.03, 1.6], [15.3, 0.03, 0.8], [15.9, 0.03, -0.9], [14.8, 0.03, -2.2], [13.2, 0.03, -2.6]], 0.025);
  P.rope('dark', [[12.9, 1.2, -0.5], [13.6, 0.3, -0.7], [14.6, 0.03, -0.2], [16.6, 0.03, -2.1], [17.5, 0.03, -4.4]], 0.025);
}

function edges(P) {
  for (const [x0, y0, z0, x1, y1, z1] of of('boundary')) { // precast wall: panels between posts, a coping on top
    P.box('concrete', x0, y0, z0, x1, y1, z1); P.box('concrete', x0 - 0.06, y1, z0 - 0.06, x1 + 0.06, y1 + 0.14, z1 + 0.06);
    const X = x1 - x0 > z1 - z0, a0 = X ? x0 : z0, a1 = X ? x1 : z1;
    for (let a = a0 + 1.5; a < a1; a += 3) { if (!X && Math.abs(a) < 23) continue; if (X) { const z = z0 > 0 ? z0 : z1; P.box('concrete', a - 0.16, 0, z - 0.08, a + 0.16, y1, z + 0.08); } else P.box('concrete', x1 - 0.08, 0, a - 0.16, x1 + 0.08, y1, a + 0.16); }
  }
  for (const [x0, y0, z0, x1, y1, z1] of of('catwalk')) { P.box('door_iron', x0, y0, z0, x1, y1, z1); P.box('old_steel', x1 - 0.02, y0 - 0.1, z0, x1 + 0.04, y1 + 0.02, z1); }
  for (const b of of('pole')) P.box('old_steel', ...b.slice(0, 6));
  // quay: kerb, bitts, the crane's rails; the wall down to the water
  P.box('concrete', 39.9, -2.5, -400, 40.5, 0.02, 400);
  for (const x of [20.4, 28.2]) for (const d of [-0.035, 0.11]) P.box('old_steel', x + d - 0.03, -0.02, -47, x + d + 0.03, 0.012, 47);
  for (const z of [-41, -35, -27, 27, 35, 41]) { P.tube('old_steel', 39.2, 0, 0.36, z, 0.17); P.tube('old_steel', 39.2, 0.34, 0.46, z, 0.25, 12, 0.2); }
  // the fence along the water
  for (const s of [-1, 1]) { for (let z = 22.4; z < 47; z += 2.5) P.tube('old_steel', 40.1, 0, 3.05, s * z, 0.045, 8); for (const y of [0.12, 3]) P.beam('old_steel', [40.1, y, s * 22.2], [40.1, y, s * 47], 0.05); }
}

// ---------- beyond the walls: never reached, only seen over them
function beyond(P) {
  const B = (m, ...b) => P.box(m, ...b, 2.6);
  const gantry = (z, x = 24) => { // a ship-to-shore crane, still standing
    for (const a of [x, x + 13]) for (const b of [z - 7, z + 7]) B('far_crane', a - 0.6, 0, b - 0.6, a + 0.6, 27, b + 0.6);
    for (const b of [z - 7, z + 7]) { B('far_crane', x, 26, b - 0.6, x + 13, 27.6, b + 0.6); B('far_crane', x, 9, b - 0.4, x + 13, 10, b + 0.4); P.beam('far_crane', [x, 10, b], [x + 13, 26, b], 0.6); }
    for (const a of [x, x + 13]) B('far_crane', a - 0.5, 24.5, z - 7, a + 0.5, 26, z + 7);
    for (const b of [z - 2, z + 2]) B('far_crane', x - 14, 27.6, b - 0.4, x + 46, 29.2, b + 0.4);
    B('far_crane', x - 6, 29.2, z - 3, x + 3, 32.5, z + 3); P.beam('far_crane', [x + 13, 27, z - 5], [x + 11, 41, z], 0.7); P.beam('far_crane', [x + 13, 27, z + 5], [x + 11, 41, z], 0.7);
    P.beam('far_crane', [x + 11, 41, z], [x + 42, 29.2, z], 0.25); P.beam('far_crane', [x + 11, 41, z], [x + 26, 29.2, z], 0.25); P.beam('far_crane', [x + 11, 41, z], [x - 12, 29.2, z], 0.25);
  };
  gantry(76); gantry(-92); gantry(142); gantry(-160);
  for (const s of [-1, 1]) for (let i = 0; i < 26; i++) { // stacks of containers
    const x = -44 + (i % 13) * 4.6, z = s * (55 + Math.floor(i / 13) * 14), n = 1 + Math.floor(rnd(i * 3.7 + s) * 4); if (n < 2) continue;
    for (let k = 0; k < n; k++) B(`far_box${Math.floor(rnd(i * 7.1 + k * 3.3 + s) * 3)}`, x, k * 2.6, z - 6, x + 2.44, k * 2.6 + 2.58, z + 6);
  }
  for (const [x, z, w, d, h] of [[-78, -30, 34, 40, 11], [-82, 18, 30, 44, 14], [-70, 70, 40, 26, 10], [-66, -78, 44, 24, 12], [-126, 0, 30, 90, 19], [-110, 84, 40, 40, 16], [-112, -92, 44, 40, 22]]) { B('far_hall', x - w / 2, 0, z - d / 2, x + w / 2, h, z + d / 2); const X = x + w / 2, n = Math.round(d / 5), s = d / n; // on the side one sees: windows, sheets gone from the top, bare ribs
    for (let i = 0; i < n; i++) { const a = z - d / 2 + i * s, r = rnd(x + i * 3.7), up = r < 0.35 ? 0 : 1.6 + 1.2 * rnd(i + z); P.beam('far_crane', [X, h - 0.2, a], [X - 1, h + 3, a], 0.22); P.beam('far_crane', [X - 1, h + 3, a], [X - w * 0.4, h + 4.2, a], 0.22);
      if (up) B('far_hall', X - 0.25, h, a, X, h + up, a + s); B('far_dark', X, h - 3.4, a + 0.7, X + 0.08, h - 1.6, a + s - (r > 0.7 ? 2 : 0.7)); if (r > 0.8) B('far_dark', X, 1.5, a + 0.4, X + 0.1, h * 0.55, a + s * 0.8); }
    P.beam('far_crane', [X - 1, h + 3, z - d / 2], [X - 1, h + 3, z + d / 2 - s * 1.5], 0.2); }
  for (let i = 0; i < 6; i++) { const x = -98 + (i % 2) * 11, z = 38 + Math.floor(i / 2) * 11 - 60; P.tube('far_silo', x, 0, 27, z, 5.2, 20); P.tube('far_silo', x, 27, 29, z, 5.2, 20, 1.4); }
  for (const [x, z, h] of [[-92, 52, 48], [-120, -48, 58]]) P.tube('far_silo', x, 0, h, z, 2.4, 14, 1.5);
  // the wreck's bow, broken off and sunk by the head; a ship at anchor
  const lay = (list, x, y, z, ry, rx, rz) => { const m = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(1, 1, 1)); for (const [mat, g] of list) P.put(mat, g.applyMatrix4(m), x, z); };
  const bow = (L, w, h) => { const s = new THREE.Shape([[-w, 0], [w, 0], [w, L * 0.55], [w * 0.55, L * 0.84], [0, L], [-w * 0.55, L * 0.84], [-w, L * 0.55]].map(([a, b]) => new THREE.Vector2(a, b))); return new THREE.ExtrudeGeometry(s, { depth: h, bevelEnabled: false }).rotateX(Math.PI / 2).toNonIndexed(); };
  lay([['far_hull', bow(26, 7, 9)]], 53, 5.5, 30, 0.12, 0.13, -0.16);
  lay([['far_hull', bow(60, 9, 13)], ['far_silo', new THREE.BoxGeometry(14, 14, 12).translate(0, 7, 8)]], 170, 8, -60, 0.9, 0, 0);
  for (const [x, z, w, d, h] of [[330, -120, 60, 220, 16], [345, 90, 50, 190, 24], [320, 260, 60, 160, 13]]) B('far_dark', x - w / 2, -2, z - d / 2, x + w / 2, h, z + d / 2);
}
function farMaterials() {
  const sheet = load('/models/district/worn_corrugated_iron.webp'), M = {}, m = (k, color, o, map) => { M[k] = wear(new THREE.MeshStandardMaterial({ color, map: map || null, roughness: 0.9 }), o); M[k].name = 'exterior_' + k; };
  m('far_crane', 0x7d5a3a, { rust: 0.6, run: 0.6 }); m('far_box0', 0xb06a58, { rust: 0.45, run: 0.7 }, sheet); m('far_box1', 0x7f9099, { rust: 0.5, run: 0.7 }, sheet); m('far_box2', 0x909a86, { rust: 0.5, run: 0.7 }, sheet);
  m('far_hall', 0x9c9f9b, { rust: 0.35, run: 0.8 }, sheet); m('far_silo', 0x9a978d, { stone: true, run: 0.9 }); m('far_dark', 0x4b4a46, { stone: true, run: 0.3 }); m('far_hull', 0x3a3633, { rust: 0.75, run: 1, plates: [5, 1.6] });
  return M;
}

export function buildPort(root) {
  const M = materials(), P = new Pieces(), far = new Pieces();
  warehouse(P); racks(P); wreck(P); crane(P); edges(P); debris(P); P.add(root, M);
  beyond(far); far.add(root, farMaterials(), { shadow: false });
  return M;
}
