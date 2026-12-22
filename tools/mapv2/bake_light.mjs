// Daylight map for public/js/daylight.js, worked out from the collision boxes: run again after changing them.
//   node tools/mapv2/bake_light.mjs   -> public/models/mapv2/daylight.png (18 cm a pixel, x to the right, z down)
// red: share of the sky seen from the ground; green: the same from 2.5 m up; blue: sunlit ground within 2 m.
import { writeFileSync } from 'node:fs';
import { deflateSync, crc32 } from 'node:zlib';
import { MAP_BOXES } from '../../shared/map.js';
const N = 512, HALF = 47, CELL = (2 * HALF) / N;

  const h = new Float32Array(N * N), at = (v) => Math.min(N - 1, Math.max(0, Math.round((v + HALF) / CELL - 0.5)));
  let hall = [1e9, 1e9, -1e9, -1e9];
  for (const [x, y, z, X, Y, Z, type] of MAP_BOXES) {
    if (type === 'warehouse') hall = [Math.min(hall[0], x), Math.min(hall[1], z), Math.max(hall[2], X), Math.max(hall[3], Z)];
    if (y > 0.4 || Y < 0.1) continue; // roofs and lintels let the sides through; pavings are flat
    for (let j = at(z); j <= at(Z); j++) for (let i = at(x); i <= at(X); i++) h[j * N + i] = Math.max(h[j * N + i], Y);
  }
  const H = (x, y) => (x < 0 || y < 0 || x >= N || y >= N ? 0 : h[(y | 0) * N + (x | 0)]);
  const steps = [1, 2, 3.2, 5, 7.5, 11, 16, 24, 36, 54], dirs = Array.from({ length: 12 }, (_, k) => [Math.cos((k + 0.5) * Math.PI / 6), Math.sin((k + 0.5) * Math.PI / 6)]);
  const seen = (i, j, y) => { let s = 0; for (const [a, b] of dirs) { let t = 0; for (const d of steps) t = Math.max(t, (H(i + 0.5 + a * d, j + 0.5 + b * d) - y) / (d * CELL)); s += 1 / (1 + t * t); } return s / dirs.length; };
  const out = new Uint8Array(N * N * 4), sun = new Float32Array(N * N), L = Math.hypot(60, 42), sx = 60 / L, sz = 42 / L, rise = 86 / L;
  for (let j = 0, k = 0; j < N; j++) for (let i = 0; i < N; i++, k++) {
    const top = h[k] > 0.3 ? h[k] + 0.02 : 0, a = seen(i, j, top);
    out[k * 4] = a * 255; out[k * 4 + 1] = (top > 2.5 ? a : seen(i, j, Math.max(top, 2.5))) * 255; out[k * 4 + 3] = 255;
    if (!top) { let lit = 1; for (let d = 1; d * CELL * rise < 8 && lit; d += 1.5) if (H(i + 0.5 + sx * d, j + 0.5 + sz * d) > d * CELL * rise) lit = 0; sun[k] = lit; }
  }
  for (let pass = 0; pass < 2; pass++) for (const [a, b] of [[1, N], [N, 1]]) for (let r = 0; r < N; r++) { // spread it 2 m around
    const R = 7, row = new Float32Array(N); let s = 0; for (let i = -R; i < N; i++) { if (i + R < N) s += sun[r * b + (i + R) * a]; if (i - R - 1 >= 0) s -= sun[r * b + (i - R - 1) * a]; if (i >= 0) row[i] = s / (2 * R + 1); }
    for (let i = 0; i < N; i++) sun[r * b + i * a] = row[i];
  }
  for (let k = 0; k < N * N; k++) { out[k * 4 + 2] = sun[k] * 255; const x = (k % N + 0.5) * CELL - HALF, z = ((k / N | 0) + 0.5) * CELL - HALF; if (x > hall[0] && x < hall[2] && z > hall[1] && z < hall[3]) out.set([255, 255, 0], k * 4); } // the hall keeps its own light

const raw = Buffer.alloc(N * (N * 3 + 1)); for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) for (let c = 0; c < 3; c++) raw[j * (N * 3 + 1) + 1 + i * 3 + c] = out[(j * N + i) * 4 + c];
const part = (name, d) => { const x = Buffer.concat([Buffer.from(name), d]), l = Buffer.alloc(4), e = Buffer.alloc(4); l.writeUInt32BE(d.length); e.writeUInt32BE(crc32(x)); return Buffer.concat([l, x, e]); };
const head = Buffer.alloc(13); head.writeUInt32BE(N, 0); head.writeUInt32BE(N, 4); head.set([8, 2, 0, 0, 0], 8);
const file = new URL('../../public/models/mapv2/daylight.png', import.meta.url), png = Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), part('IHDR', head), part('IDAT', deflateSync(raw, { level: 9 })), part('IEND', Buffer.alloc(0))]);
writeFileSync(file, png); console.log('daylight.png', png.length >> 10, 'KB');
