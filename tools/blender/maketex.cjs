const path = process.argv[2], out = process.argv[3];
const sharp = require(path + '/node_modules/sharp');
let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const N = 1024;
function noiseBuf(base, amp, fn) { // returns raw RGB with per-pixel noise
  const b = Buffer.alloc(N * N * 3);
  for (let i = 0; i < N * N; i++) { const [r, g, bl] = fn ? fn(i % N, (i / N) | 0) : base; const n = (rnd() - 0.5) * amp; b[i*3] = Math.max(0, Math.min(255, r + n)); b[i*3+1] = Math.max(0, Math.min(255, g + n)); b[i*3+2] = Math.max(0, Math.min(255, bl + n)); }
  return b;
}
const save = (buf, name) => sharp(buf, { raw: { width: N, height: N, channels: 3 } }).jpeg({ quality: 82 }).toFile(`${out}/${name}.jpg`);
(async () => {
  // asphalt: dark grey, blotchy, with a few cracks
  const blot = Array.from({ length: 220 }, () => [rnd() * N, rnd() * N, 20 + rnd() * 90, (rnd() - 0.5) * 22]);
  const asphalt = noiseBuf(null, 26, (x, y) => { let v = 62; for (const [bx, by, br, bv] of blot) { const d = Math.hypot(x - bx, y - by); if (d < br) v += bv * (1 - d / br); } return [v, v, v + 2]; });
  await save(asphalt, 'asphalt');
  // pavement slabs: 4x4 grid of grey slabs with dark joints and per-slab tone
  const tone = Array.from({ length: 16 }, () => (rnd() - 0.5) * 30);
  const pave = noiseBuf(null, 18, (x, y) => { const s = N / 4, jx = x % s, jy = y % s, j = jx < 5 || jy < 5; const t = tone[((y / s) | 0) * 4 + ((x / s) | 0)]; return j ? [58, 58, 56] : [138 + t, 136 + t, 130 + t]; });
  await save(pave, 'pavement');
  // brick: 16 courses x 8 bricks per tile
  const bh = N / 32, bw = N / 8; const btone = new Map();
  const brick = noiseBuf(null, 16, (x, y) => { const row = (y / bh) | 0, off = (row % 2) * bw / 2, xx = (x + off) % N, col = (xx / bw) | 0; const key = row * 16 + col; if (!btone.has(key)) btone.set(key, [(rnd() - 0.5) * 40, (rnd() - 0.5) * 16]); const [t, g] = btone.get(key); const mx = (xx % bw) < 4, my = (y % bh) < 3; return (mx || my) ? [150, 140, 128] : [142 + t, 76 + t * 0.6 + g, 58 + t * 0.4]; });
  await save(brick, 'brick');
  // plaster: warm off-white with stains
  const st = Array.from({ length: 140 }, () => [rnd() * N, rnd() * N, 30 + rnd() * 120, -(rnd() * 26)]);
  const plaster = noiseBuf(null, 14, (x, y) => { let v = 196; for (const [bx, by, br, bv] of st) { const d = Math.hypot(x - bx, (y - by) * 0.35); if (d < br) v += bv * (1 - d / br); } return [v, v - 6, v - 16]; });
  await save(plaster, 'plaster');
  console.log('textures ok');
})();
