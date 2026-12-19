// Procedural decal atlases for the abandoned look (map v2): oil stains, crack networks, spalled
// (broken-out) concrete patches. Each atlas is 2x2 variants, RGBA with soft alpha.
//   node tools/mapv2/make_decals.mjs        -> public/models/mapv2/decals/{oil,cracks,spall}.png
import sharp from 'sharp';
import { mkdirSync } from 'node:fs';

const OUT = 'public/models/mapv2/decals/';
mkdirSync(OUT, { recursive: true });
const S = 1024, C = S / 2;

let seed = 1;
const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
const hash = (x, y, s) => { let n = (x * 374761393 + y * 668265263 + s * 2147483647) >>> 0; n = Math.imul(n ^ (n >>> 13), 1274126177) >>> 0; return (n & 0xffff) / 0xffff; };
const vnoise = (x, y, s) => {
  const ix = Math.floor(x), iy = Math.floor(y); let fx = x - ix, fy = y - iy;
  fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
  const a = hash(ix, iy, s), b = hash(ix + 1, iy, s), c = hash(ix, iy + 1, s), d = hash(ix + 1, iy + 1, s);
  return a + (b - a) * fx + (c - a + (d - c - b + a) * fx) * fy;
};
const fbm = (x, y, s, o = 5) => { let v = 0, a = 0.5, f = 1; for (let i = 0; i < o; i++) { v += a * vnoise(x * f, y * f, s + i * 17); a *= 0.5; f *= 2; } return v; };
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const smooth = (e0, e1, v) => { const t = clamp((v - e0) / (e1 - e0)); return t * t * (3 - 2 * t); };

function atlas(cell) {
  const px = new Uint8ClampedArray(S * S * 4);
  for (let v = 0; v < 4; v++) {
    const ox = (v % 2) * C, oy = Math.floor(v / 2) * C;
    const put = (x, y, r, g, b, a) => { // "over" blend into the cell
      x = Math.round(x); y = Math.round(y);
      if (x < 1 || y < 1 || x >= C - 1 || y >= C - 1 || a <= 0) return;
      const i = ((oy + y) * S + ox + x) * 4, A = px[i + 3] / 255, na = a + A * (1 - a);
      for (const [k, c] of [[0, r], [1, g], [2, b]]) px[i + k] = na > 0 ? (c * a + px[i + k] * A * (1 - a)) / na : 0;
      px[i + 3] = na * 255;
    };
    cell(v, put);
  }
  return px;
}
const save = (name, px) => sharp(Buffer.from(px.buffer), { raw: { width: S, height: S, channels: 4 } }).png({ compressionLevel: 9 }).toFile(OUT + name + '.png');

// ---------------------------------------------------------------- oil: dark pools with a darker rim and splashes
const blob = (put, cx, cy, rx, ry, rot, s, colour, alphaMax, rim = 0) => {
  const R = Math.max(rx, ry) * 1.6, c = Math.cos(rot), sn = Math.sin(rot);
  for (let y = cy - R; y < cy + R; y++) for (let x = cx - R; x < cx + R; x++) {
    const dx = x - cx, dy = y - cy, u = (dx * c + dy * sn) / rx, w = (-dx * sn + dy * c) / ry;
    const d = Math.hypot(u, w) + 0.55 * (fbm(x / 60, y / 60, s) - 0.5) + 0.12 * (fbm(x / 14, y / 14, s + 5) - 0.5);
    if (d > 1.05) continue;
    const edge = smooth(1.0, 0.86, d), inner = fbm(x / 35, y / 35, s + 9);
    const [r, g, b] = colour(inner, d);
    put(x, y, r, g, b, alphaMax * edge * (0.82 + 0.18 * inner) + (rim && d > 0.86 && d < 1 ? rim * edge : 0));
  }
};
const oil = atlas((v, put) => {
  const s = 100 + v * 7;
  const colour = (n, d) => [14 + 22 * n + 18 * d, 11 + 16 * n + 12 * d, 9 + 10 * n + 6 * d];
  blob(put, C / 2, C / 2, 150 + 40 * v, 110 + 25 * (3 - v), v * 0.9, s, colour, 0.86, 0.12);
  for (let k = 0; k < 9; k++) { // splashes and drips
    const a = rnd() * Math.PI * 2, r = 150 + rnd() * 70, sz = 8 + rnd() * 26;
    blob(put, C / 2 + Math.cos(a) * r, C / 2 + Math.sin(a) * r, sz, sz * (0.6 + rnd() * 0.5), rnd() * 3, s + k * 3, colour, 0.8);
  }
});

// ---------------------------------------------------------------- cracks: branching dark lines with chipped edges
const crackPath = (put, x, y, base, len, width, s, depth) => {
  // jagged: short straight runs whose heading jitters round a fixed base direction
  let dir = base, run = 0;
  for (let i = 0; i < len; i++) {
    if (run-- <= 0) { dir = base + (rnd() - 0.5) * 1.1; run = 6 + rnd() * 16; }
    x += Math.cos(dir); y += Math.sin(dir);
    const w = width * (1 - i / len * 0.75);
    for (let oy = -w - 3; oy <= w + 3; oy++) for (let ox = -w - 3; ox <= w + 3; ox++) {
      const d = Math.hypot(ox, oy);
      if (d <= w) put(x + ox, y + oy, 22, 20, 18, 0.92);
      else if (d <= w + 3) put(x + ox, y + oy, 60, 57, 52, 0.12 * (1 - (d - w) / 3)); // chipped, dusty edge
    }
    if (depth < 2 && rnd() < 0.009) crackPath(put, x, y, base + (rnd() < 0.5 ? -1 : 1) * (0.5 + rnd() * 0.7), len * (0.25 + rnd() * 0.35), w * 0.7, s + 31, depth + 1);
  }
};
const cracks = atlas((v, put) => {
  const n = 2 + v % 2;
  for (let k = 0; k < n; k++) {
    const a = rnd() * Math.PI * 2;
    crackPath(put, C / 2 - Math.cos(a) * 110, C / 2 - Math.sin(a) * 110, a, 200 + rnd() * 60, 0.9 + rnd() * 0.7, 300 + v * 13 + k, 0);
  }
});

// ---------------------------------------------------------------- spall: broken-out concrete with exposed aggregate
const spall = atlas((v, put) => {
  const s = 500 + v * 11, cx = C / 2, cy = C / 2, rx = 140 + 30 * v, ry = 120 + 20 * (3 - v), rot = v * 1.3;
  const c = Math.cos(rot), sn = Math.sin(rot);
  for (let y = 0; y < C; y++) for (let x = 0; x < C; x++) {
    const dx = x - cx, dy = y - cy, u = (dx * c + dy * sn) / rx, w = (-dx * sn + dy * c) / ry;
    const d = Math.hypot(u, w) + 0.45 * (fbm(x / 50, y / 50, s) - 0.5) + 0.2 * (fbm(x / 9, y / 9, s + 3) - 0.5);
    if (d > 1.08) continue;
    if (d > 0.96) { put(x, y, 120, 116, 108, 0.35 * smooth(1.08, 0.96, d)); continue; } // chipped light lip
    if (d > 0.9) { put(x, y, 30, 28, 26, 0.85); continue; }                               // shadowed break edge
    const n = fbm(x / 20, y / 20, s + 7), g = hash(x >> 1, y >> 1, s);
    let r = 66 + 40 * n, gg = 63 + 38 * n, b = 58 + 34 * n;
    if (g > 0.93) { r += 50; gg += 48; b += 44; } else if (g < 0.07) { r -= 30; gg -= 30; b -= 28; } // aggregate
    put(x, y, r, gg, b, 0.95);
  }
  for (let k = 0; k < 3; k++) { // cracks running out of the hole
    const a = rnd() * Math.PI * 2;
    crackPath(put, cx + Math.cos(a) * rx * 0.85, cy + Math.sin(a) * ry * 0.85, a, 70 + rnd() * 60, 1.3, s + 40 + k, 2);
  }
});

await Promise.all([save('oil', oil), save('cracks', cracks), save('spall', spall)]);
console.log('decals written to', OUT);
