// The fighters' outfits, worn: what each point of the cloth has been through, worked out from the model's shape.
//   node tools/mapv2/bake_people.mjs            all five (about 20 s)   ->  public/models/local/worn_<name>.bin
// Four bytes per vertex, in the order of the .glb (public/js/cloth.js reads them):
//   0 shade in folds, under pouches, straps and hood   1 dust: boots and shins, knees, seat, elbows
//   2 grime: cuffs, hands, neck, armpits, back         3 worn edges: seams, pouch corners, helmet rim
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';
import { Matrix4, Vector3 } from 'three';
import { writeFileSync } from 'fs';
import { Worker, isMainThread, workerData } from 'worker_threads';
import { fileURLToPath } from 'url';

const DIR = fileURLToPath(new URL('../../public/models/local/', import.meta.url));
const NAMES = ['sarge', 'dash', 'atlas', 'breach', 'whisper'];
const RAYS = 40, REACH = 0.11; // rays per point; how far a thing still shades (shares of the body's height: 20 cm)

const clamp = (x) => Math.min(1, Math.max(0, x)), smooth = (a, b, x) => { x = clamp((x - a) / (b - a)); return x * x * (3 - 2 * x); };
const hash = (x, y, z) => { const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return s - Math.floor(s); };
function noise(x, y, z) {
  const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), u = x - i, v = y - j, w = z - k, f = (t) => t * t * (3 - 2 * t), l = (a, b, t) => a + (b - a) * t;
  const c = (a, b, d) => hash(i + a, j + b, k + d);
  return l(l(l(c(0, 0, 0), c(1, 0, 0), f(u)), l(c(0, 1, 0), c(1, 1, 0), f(u)), f(v)), l(l(c(0, 0, 1), c(1, 0, 1), f(u)), l(c(0, 1, 1), c(1, 1, 1), f(u)), f(v)), f(w));
}
const fbm = (x, y, z, s) => 0.55 * noise(x * s, y * s, z * s) + 0.3 * noise(x * s * 2.1 + 5, y * s * 2.1, z * s * 2.1) + 0.15 * noise(x * s * 4.3 + 9, y * s * 4.3, z * s * 4.3);

async function bake(name) {
  await MeshoptDecoder.ready;
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
  const root = (await io.read(DIR + `hf_${name}.glb`)).getRoot(), node = root.listNodes().find((n) => n.getMesh() && n.getSkin()), prim = node.getMesh().listPrimitives()[0];
  const pa = prim.getAttribute('POSITION'), na = prim.getAttribute('NORMAL'), ia = prim.getIndices(), n = pa.getCount(), e = [];
  let lo = Infinity, hi = -Infinity; for (let i = 0; i < n; i++) { const y = pa.getElement(i, e)[1]; lo = Math.min(lo, y); hi = Math.max(hi, y); }
  const H = hi - lo, P = new Float32Array(n * 3), N = new Float32Array(n * 3); // height 0..1, feet at 0
  for (let i = 0; i < n; i++) { pa.getElement(i, e); P[i * 3] = e[0] / H; P[i * 3 + 1] = (e[1] - lo) / H; P[i * 3 + 2] = e[2] / H; na.getElement(i, e); const l = Math.hypot(...e) || 1; for (let k = 0; k < 3; k++) N[i * 3 + k] = e[k] / l; }
  // joints of the skeleton in the same space
  const J = {}, skin = node.getSkin(), ibm = skin.getInverseBindMatrices(); skin.listJoints().forEach((j, i) => { const v = new Vector3().applyMatrix4(new Matrix4().fromArray(ibm.getElement(i, [])).invert()); J[j.getName()] = [v.x / H, (v.y - lo) / H, v.z / H]; });
  // points at one place (cut apart for the picture) are one point here
  const id = new Map(), of = new Int32Array(n), first = []; for (let i = 0; i < n; i++) { const k = [0, 1, 2].map((a) => Math.round(P[i * 3 + a] * 20000)).join(); if (!id.has(k)) { id.set(k, first.length); first.push(i); } of[i] = id.get(k); }
  const m = first.length, C = new Float32Array(m * 3), M = new Float32Array(m * 3); for (let i = 0; i < n; i++) for (let a = 0; a < 3; a++) { M[of[i] * 3 + a] += N[i * 3 + a]; C[of[i] * 3 + a] = P[i * 3 + a]; }
  for (let i = 0; i < m; i++) { const l = Math.hypot(M[i * 3], M[i * 3 + 1], M[i * 3 + 2]) || 1; for (let a = 0; a < 3; a++) M[i * 3 + a] /= l; }
  // triangles in a grid
  const T = [], cell = REACH / 3, grid = new Map(), key = (x, y, z) => (x + 200) * 160000 + (y + 200) * 400 + z + 200, near = Array.from({ length: m }, () => new Set());
  for (let t = 0; t < ia.getCount(); t += 3) {
    const v = [0, 1, 2].map((k) => of[ia.getScalar(t + k)]); if (v[0] === v[1] || v[1] === v[2] || v[0] === v[2]) continue; const no = T.push(v) - 1;
    v.forEach((a, k) => { near[a].add(v[(k + 1) % 3]); near[a].add(v[(k + 2) % 3]); });
    const b = [0, 1, 2].map((a) => { const q = v.map((i) => C[i * 3 + a]); return [Math.floor(Math.min(...q) / cell), Math.floor(Math.max(...q) / cell)]; });
    for (let x = b[0][0]; x <= b[0][1]; x++) for (let y = b[1][0]; y <= b[1][1]; y++) for (let z = b[2][0]; z <= b[2][1]; z++) { const k = key(x, y, z); if (!grid.has(k)) grid.set(k, []); grid.get(k).push(no); }
  }
  const hit = (o, d) => { // nearest triangle within REACH, or 1 (none); 0 = touching
    let best = REACH; const seen = new Set();
    for (let s = 0; s <= REACH; s += cell * 0.5) {
      const k = key(Math.floor((o[0] + d[0] * s) / cell), Math.floor((o[1] + d[1] * s) / cell), Math.floor((o[2] + d[2] * s) / cell)); if (seen.has(k)) continue; seen.add(k);
      for (const no of grid.get(k) || []) {
        const [a, b, c] = T[no], ax = C[a * 3], ay = C[a * 3 + 1], az = C[a * 3 + 2], ux = C[b * 3] - ax, uy = C[b * 3 + 1] - ay, uz = C[b * 3 + 2] - az, vx = C[c * 3] - ax, vy = C[c * 3 + 1] - ay, vz = C[c * 3 + 2] - az;
        const px = d[1] * vz - d[2] * vy, py = d[2] * vx - d[0] * vz, pz = d[0] * vy - d[1] * vx, det = ux * px + uy * py + uz * pz; if (Math.abs(det) < 1e-12) continue;
        const sx = o[0] - ax, sy = o[1] - ay, sz = o[2] - az, u = (sx * px + sy * py + sz * pz) / det; if (u < 0 || u > 1) continue;
        const qx = sy * uz - sz * uy, qy = sz * ux - sx * uz, qz = sx * uy - sy * ux, v = (d[0] * qx + d[1] * qy + d[2] * qz) / det; if (v < 0 || u + v > 1) continue;
        const t = (vx * qx + vy * qy + vz * qz) / det; if (t > 1e-4 && t < best) best = t;
      }
      if (best < s) break;
    }
    return best / REACH;
  };
  const dirs = Array.from({ length: RAYS }, (_, i) => { const z = Math.sqrt(1 - (i + 0.5) / RAYS), r = Math.sqrt(1 - z * z), a = i * 2.39996; return [r * Math.cos(a), r * Math.sin(a), z]; });
  let shade = new Float32Array(m), edge = new Float32Array(m);
  for (let i = 0; i < m; i++) {
    const nx = M[i * 3], ny = M[i * 3 + 1], nz = M[i * 3 + 2], o = [C[i * 3] + nx * 0.0015, C[i * 3 + 1] + ny * 0.0015, C[i * 3 + 2] + nz * 0.0015];
    const a = Math.abs(ny) < 0.9 ? [0, 1, 0] : [1, 0, 0]; let tx = a[1] * nz - a[2] * ny, ty = a[2] * nx - a[0] * nz, tz = a[0] * ny - a[1] * nx; const l = Math.hypot(tx, ty, tz); tx /= l; ty /= l; tz /= l;
    const bx = ny * tz - nz * ty, by = nz * tx - nx * tz, bz = nx * ty - ny * tx; let sum = 0;
    for (const [p, q, r] of dirs) { const h = hit(o, [tx * p + bx * q + nx * r, ty * p + by * q + ny * r, tz * p + bz * q + nz * r]); sum += (1 - h) ** 0.7; }
    shade[i] = sum / RAYS;
    let c = 0, w = 0; for (const j of near[i]) { const dx = C[j * 3] - C[i * 3], dy = C[j * 3 + 1] - C[i * 3 + 1], dz = C[j * 3 + 2] - C[i * 3 + 2], q = Math.hypot(dx, dy, dz); if (q > 1e-6) { c -= (dx * nx + dy * ny + dz * nz) / q; w++; } }
    edge[i] = w ? c / w : 0; // above 0: sticks out
  }
  for (let pass = 0; pass < 2; pass++) for (const [k, amount] of [[shade, 0.5], [edge, 0.3]]) { const old = k.slice(); for (let i = 0; i < m; i++) { let s = 0; for (const j of near[i]) s += old[j]; if (near[i].size) k[i] = old[i] * (1 - amount) + (s / near[i].size) * amount; } }

  const by = (p, j, r) => { const q = J[j]; return q ? 1 - smooth(r * 0.35, r, Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2])) : 0; };
  const out = new Uint8Array(n * 4), mean = [0, 0, 0, 0];
  for (let i = 0; i < n; i++) {
    const g = of[i], p = [C[g * 3], C[g * 3 + 1], C[g * 3 + 2]], nm = [M[g * 3], M[g * 3 + 1], M[g * 3 + 2]], both = (part, r) => Math.max(by(p, 'Left' + part, r), by(p, 'Right' + part, r));
    const big = fbm(...p, 14), small = fbm(p[0] + 3, p[1] + 7, p[2], 42), patch = smooth(0.32, 0.68, big * 0.6 + small * 0.4);
    const knee = both('Leg', 0.075) * smooth(-0.1, 0.5, nm[2]), elbow = both('ForeArm', 0.06) * smooth(0.2, -0.4, nm[2]), seat = by(p, 'Hips', 0.13) * smooth(-0.1, -0.6, nm[2]) * smooth(0.56, 0.5, p[1]);
    const up = smooth(0.35, 0.9, nm[1]); // dust settles on what faces up
    const dust = smooth(0.34, 0.0, p[1] + (big - 0.5) * 0.16) ** 1.4 * (0.22 + 0.78 * smooth(0.36, 0.62, small * 0.65 + big * 0.35)) + knee * (0.35 + 0.5 * patch) + elbow * (0.25 + 0.5 * patch) + seat * 0.5 * patch + up * 0.3 * patch + 0.16 * smooth(0.5, 0.75, big);
    const hand = both('Hand', 0.07), neck = by(p, 'neck', 0.085), pit = both('Arm', 0.08) * smooth(0.1, -0.5, nm[1]), back = by(p, 'Spine', 0.13) * smooth(-0.2, -0.7, nm[2]);
    const grime = hand * (0.4 + 0.5 * patch) + neck * 0.5 * (0.5 + 0.5 * patch) + pit * 0.7 + back * 0.4 * patch + knee * 0.35 * small + 0.3 * smooth(0.52, 0.72, small) + 0.25 * shade[g];
    [clamp((shade[g] - 0.1) * 1.5), clamp(dust), clamp(grime), clamp((edge[g] - 0.12) * 3) * (0.5 + 0.5 * patch)].forEach((v, k) => { out[i * 4 + k] = Math.round(v * 255); mean[k] += v / n; });
  }
  writeFileSync(DIR + `worn_${name}.bin`, out);
  console.log(name, n, 'points', m, 'places', T.length, 'triangles; mean', mean.map((v) => v.toFixed(2)).join(' '), Object.keys(J).length, 'joints');
}

if (!isMainThread) await bake(workerData); // two at a time: leaves the machine half its cores
else { const left = [...NAMES], next = () => { const k = left.shift(); if (k) new Worker(new URL(import.meta.url), { workerData: k }).on('exit', next).on('error', (e) => { console.error(k, e); process.exitCode = 1; }); }; next(); next(); }
