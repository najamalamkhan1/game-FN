// Daylight map of the Abandoned Port, for public/js/daylight.js: run again after changing shared/port.js or port_shape.js.
//   node tools/bake_port_light.mjs   -> public/models/port/daylight.png (x to the right, z down; some seconds)
// red: share of the sky seen from the floor; green: the same from 2.5 m up; blue: sunlit ground within 2 m. Unlike the
// factory's (tools/mapv2/bake_light.mjs) it follows rays, so the warehouse and the hold get their light by doors and holes.
import { writeFileSync } from 'node:fs';
import { deflateSync, crc32 } from 'node:zlib';
import { MAP_BOXES } from '../shared/port.js';
import { roofSheets } from '../public/js/port_shape.js';
const N = 256, HALF = 48, CELL = 2 * HALF / N, D = 40;
const boxes = [...MAP_BOXES.filter((b) => b[6] !== 'fence' && !(b[6] === 'roof' && b[1] > 7)), ...roofSheets()];
const dirs = Array.from({ length: D }, (_, k) => { const r = Math.sqrt((k + 0.5) / D), a = k * 2.399963; return [r * Math.cos(a), Math.sqrt(1 - r * r), r * Math.sin(a)]; }); // more of them from above: as light falls on a floor
const L = Math.hypot(60, 86, 42), SUN = [60 / L, 86 / L, 42 / L];
const flat = (list) => Float64Array.from(list.flatMap((b) => b.slice(0, 6)));
const free = (x, y, z, d, q) => { const a = 1 / d[0], b = 1 / d[1], c = 1 / d[2];
  for (let i = 0; i < q.length; i += 6) { if (q[i + 4] < y) continue;
    let n = (q[i + 1] - y) * b, f = (q[i + 4] - y) * b, s = (q[i] - x) * a, t = (q[i + 3] - x) * a; if (s > t) { const u = s; s = t; t = u; } if (s > n) n = s; if (t < f) f = t; if (f <= n || f < 0.001) continue;
    s = (q[i + 2] - z) * c; t = (q[i + 5] - z) * c; if (s > t) { const u = s; s = t; t = u; } if (s > n) n = s; if (t < f) f = t; if (f > n && f > 0.001) return false; }
  return true; };
const out = Buffer.alloc(N * (N * 3 + 1)), sun = new Float32Array(N * N), sky = new Float32Array(N * N * 2);
for (let j = 0, k = 0; j < N; j++) for (let i = 0; i < N; i++, k++) {
  const x = (i + 0.5) * CELL - HALF + 1e-4, z = (j + 0.5) * CELL - HALF + 1e-4;
  let top = 0; for (const b of boxes) if (b[1] < 0.4 && b[4] > top && x > b[0] && x < b[3] && z > b[2] && z < b[5]) top = b[4];
  const list = flat(boxes.filter((b) => b[4] > top + 0.02 && !(b[1] < 0.4 && x > b[0] && x < b[3] && z > b[2] && z < b[5])));
  [top + 0.02, Math.max(top + 0.02, 2.5)].forEach((y, n) => { let s = 0; for (const d of dirs) s += free(x, y, z, d, list); sky[k * 2 + n] = s / D; });
  if (top < 0.3) sun[k] = free(x, 0.02, z, SUN, list) ? 1 : 0;
}
// Rooms: light is not smeared through a wall, and a wall's own cell takes the light of the room, or its top shines on the floor along it.
const ROOMS = [[-47, -22.6, -22.4, 22.6], [30.4, -21.6, 39.1, 21.6]], where = (v) => (v + 0.5) * CELL - HALF;
const inRoom = (x, z, m) => ROOMS.findIndex((r) => x > r[0] - m && x < r[2] + m && z > r[1] - m && z < r[3] + m) + 1;
const room = Uint8Array.from({ length: N * N }, (_, k) => inRoom(where(k % N), where(k / N | 0), 0));
for (let k = 0; k < N * N; k++) { const x = where(k % N), z = where(k / N | 0), n = room[k] || inRoom(x, z, 0.55); if (!n) continue; const r = ROOMS[n - 1];
  if (room[k] && x > r[0] + 0.3 && x < r[2] - 0.3 && z > r[1] + 0.3 && z < r[3] - 0.3) continue;
  const i = Math.floor((Math.min(r[2] - 0.6, Math.max(r[0] + 0.6, x)) + HALF) / CELL), j = Math.floor((Math.min(r[3] - 0.6, Math.max(r[1] + 0.6, z)) + HALF) / CELL), q = j * N + i;
  const door = boxes.every((b) => !(b[1] < 0.4 && b[4] > 2 && x > b[0] - 0.2 && x < b[3] + 0.2 && z > b[2] - 0.2 && z < b[5] + 0.2)); if (door) continue; // (an open doorway keeps its own)
  sky[k * 2] = sky[q * 2]; sky[k * 2 + 1] = sky[q * 2 + 1]; sun[k] = sun[q]; room[k] = n; }
const spread = (get, set, R) => { for (const [a, b] of [[1, N], [N, 1]]) for (let r = 0; r < N; r++) { const row = [];
  for (let i = 0; i < N; i++) { let s = 0, n = 0; for (let d = -R; d <= R; d++) if (i + d >= 0 && i + d < N && room[r * b + (i + d) * a] === room[r * b + i * a]) { s += get(r * b + (i + d) * a); n++; } row.push(s / n); }
  row.forEach((v, i) => set(r * b + i * a, v)); } };
spread((k) => sun[k], (k, v) => { sun[k] = v; }, 4);
for (const n of [0, 1]) spread((k) => sky[k * 2 + n], (k, v) => { sky[k * 2 + n] = v; }, 1); // the rays' own grain
for (let k = 0; k < N * N; k++) { const o = (k / N | 0) * (N * 3 + 1) + 1 + (k % N) * 3; // never quite 1: that means "keeps its own light" in daylight.js
  const least = [0, 0.2, 0.3][room[k]]; // light thrown about indoors, which the rays do not follow: nobody hides in black
  for (const n of [0, 1]) out[o + n] = Math.min(250, (least + (1 - least) * sky[k * 2 + n]) * 255); out[o + 2] = sun[k] * 255; }
const part = (name, d) => { const x = Buffer.concat([Buffer.from(name), d]), l = Buffer.alloc(4), e = Buffer.alloc(4); l.writeUInt32BE(d.length); e.writeUInt32BE(crc32(x)); return Buffer.concat([l, x, e]); };
const head = Buffer.alloc(13); head.writeUInt32BE(N, 0); head.writeUInt32BE(N, 4); head.set([8, 2, 0, 0, 0], 8);
const png = Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), part('IHDR', head), part('IDAT', deflateSync(out, { level: 9 })), part('IEND', Buffer.alloc(0))]);
writeFileSync(new URL('../public/models/port/daylight.png', import.meta.url), png); console.log('daylight.png', png.length >> 10, 'KB');
