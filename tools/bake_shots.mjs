// What stops a shot, worked out from what is drawn: run again after a change of the boxes, of props or of how they are fitted.
//   node tools/bake_shots.mjs factory|port   -> shared/shots/<map>.js (check it: node tools/check_shots.mjs <map>)
// A player is stopped by whole boxes (shared/map.js, port.js). For a shot those were too coarse: it ended in the air beside a tank
// or under a trailer. So whatever does not fill its box is cut into small cells, and the cells with something drawn in them become boxes again.
import { mkdirSync, writeFileSync } from 'node:fs';
import { withDrawn } from './drawn.mjs';
import { COARSE, sumOf } from '../shared/maps.js';
const id = process.argv[2] || 'factory';
const r = await withDrawn(id, { plain: true, port: 39186 }, (p) => p.evaluate(async () => {
  const { THREE, map, cells } = window.drawn, { COARSE } = await import('/shared/maps.js'), out = [], count = {};
  const box = new THREE.Box3(), tri = new THREE.Triangle(), lo = new THREE.Vector3(), hi = new THREE.Vector3();
  // the cells of a grid that something drawn passes through; use(i, k): is this column wanted
  function fill(o, n, c, use) {
    const at = (i, j, k) => (i * n[2] + k) * n[1] + j, on = new Uint8Array(n[0] * n[1] * n[2]), seen = new Set();
    for (let x = Math.floor(o[0]); x <= o[0] + n[0] * c[0]; x++) for (let z = Math.floor(o[2]); z <= o[2] + n[2] * c[2]; z++) for (const t of cells.get(x * 1000 + z) || []) {
      if (seen.has(t)) continue; seen.add(t);
      lo.copy(t[0]).min(t[1]).min(t[2]); hi.copy(t[0]).max(t[1]).max(t[2]); tri.set(t[0], t[1], t[2]);
      const a = [lo.x, lo.y, lo.z].map((v, q) => Math.max(0, Math.floor((v - o[q]) / c[q]))), b = [hi.x, hi.y, hi.z].map((v, q) => Math.min(n[q] - 1, Math.floor((v - o[q]) / c[q])));
      for (let i = a[0]; i <= b[0]; i++) for (let k = a[2]; k <= b[2]; k++) { if (use && !use(i, k)) continue; for (let j = a[1]; j <= b[1]; j++) { const q = at(i, j, k); if (on[q]) continue;
        box.min.set(o[0] + i * c[0], o[1] + j * c[1], o[2] + k * c[2]); box.max.set(box.min.x + c[0], box.min.y + c[1], box.min.z + c[2]); if (box.intersectsTriangle(tri)) on[q] = 1; } }
    }
    return [on, at];
  }
  function boxes(on, at, o, n, c, type) { // cells together, the longest rows first
    const N = (v) => +v.toFixed(2);
    for (let j = 0; j < n[1]; j++) for (let i = 0; i < n[0]; i++) for (let k = 0; k < n[2]; k++) { if (!on[at(i, j, k)]) continue;
      const all = (a, b, d, e, f, g) => { for (let x = a; x < b; x++) for (let y = d; y < e; y++) for (let z = f; z < g; z++) if (!on[at(x, y, z)]) return false; return true; };
      let I = i + 1, J = j + 1, K = k + 1; const long = () => { while (I < n[0] && all(I, I + 1, j, J, k, K)) I++; }, deep = () => { while (K < n[2] && all(i, I, j, J, K, K + 1)) K++; };
      while (J < n[1] && all(i, I, J, J + 1, k, K)) J++; long(); deep();
      for (let x = i; x < I; x++) for (let y = j; y < J; y++) for (let z = k; z < K; z++) on[at(x, y, z)] = 0;
      out.push([N(o[0] + i * c[0]), N(o[1] + j * c[1]), N(o[2] + k * c[2]), N(o[0] + I * c[0]), N(o[1] + J * c[1]), N(o[2] + K * c[2]), type]); count[type] = (count[type] || 0) + 1; }
  }
  const coarse = map.boxes.filter(COARSE), walls = coarse.filter((b) => b[6] === 'proxy' && b[1] === 0 && Math.abs(b[0] / .16 - Math.round(b[0] / .16)) < .02 && Math.abs(b[2] / .16 - Math.round(b[2] / .16)) < .02);
  { // the factory's walls, all on one grid (the one of tools/walls.mjs), up to where they end
    const c = [.16, .25, .16], S = Math.ceil(map.half / .16), n = [2 * S, 48, 2 * S], o = [-S * .16, 0, -S * .16], want = new Uint8Array(4 * S * S);
    for (const b of walls) for (let i = Math.round(b[0] / .16) + S - 1; i <= Math.round(b[3] / .16) + S; i++) for (let k = Math.round(b[2] / .16) + S - 1; k <= Math.round(b[5] / .16) + S; k++) if (i >= 0 && k >= 0 && i < 2 * S && k < 2 * S) want[i * 2 * S + k] = 1;
    if (walls.length) { const [on, at] = fill(o, n, c, (i, k) => want[i * 2 * S + k]); boxes(on, at, o, n, c, 'proxy'); }
  }
  for (const b of coarse) { if (walls.includes(b)) continue;
    const size = [0, 1, 2].map((q) => b[q + 3] - b[q]), m = size.map((s) => Math.max(1, Math.round(s / .1))), c = size.map((s, q) => s / m[q]), n = [m[0] + 2, m[1] + 1, m[2] + 2], o = [b[0] - c[0], b[1], b[2] - c[2]]; // one cell more all round
    const [on, at] = fill(o, n, c), air = new Uint8Array(on.length), next = [];
    const go = (i, j, k) => { if (i < 0 || j < 0 || k < 0 || i >= n[0] || j >= n[1] || k >= n[2]) return; const q = at(i, j, k); if (!on[q] && !air[q]) { air[q] = 1; next.push([i, j, k]); } };
    for (let j = 0; j < n[1]; j++) for (let i = 0; i < n[0]; i++) for (let k = 0; k < n[2]; k++) if (!i || !k || i === n[0] - 1 || k === n[2] - 1 || j === n[1] - 1) go(i, j, k);
    while (next.length) { const [i, j, k] = next.pop(); go(i + 1, j, k); go(i - 1, j, k); go(i, j + 1, k); go(i, j - 1, k); go(i, j, k + 1); go(i, j, k - 1); }
    boxes(on.map((_, q) => +!air[q]), at, o, n, c, b[6]); // what no air reaches is inside
  }
  return { out, count, coarse: coarse.length, all: map.boxes.length, sum: null };
}));
const { loadMap } = await import('../shared/maps.js'), sum = sumOf((await loadMap(id)).boxes);
mkdirSync('shared/shots', { recursive: true });
writeFileSync(`shared/shots/${id}.js`, `// Generated by tools/bake_shots.mjs: what stops a shot instead of the boxes COARSE in ../maps.js names\nexport const OF = ${sum}; // the boxes it was made from\nexport const SHOTS = [\n${r.out.map((b) => JSON.stringify(b)).join(',\n')}\n];\n`);
console.log(id, r.coarse, 'of', r.all, 'boxes became', r.out.length, r.count); process.exit(0);
