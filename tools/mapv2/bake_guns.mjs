// Makes the finish of the assault rifle, SMG and pistol from their packs' own pictures: colour with worn edges and dust,
// roughness and metal, bumps. Writes public/models/fps/finish/*.webp (README, "The guns").   node tools/mapv2/bake_guns.mjs
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium } from '../../../Industrial-District/test/node_modules/playwright-core/index.mjs';
process.env.FIRELINE_HOST = '127.0.0.1'; process.env.PORT = '39181';
await import('../../server/index.js');

// rough: of the coating; wear: how much steel shows; dust; grey: how far the picture's tint is taken out;
// lift: the picture's brightness; relief: strength of the bumps read from the picture (0: it has a normal map)
const FINISH = {
  M4_D: { rough: 0.46, wear: 0.9, dust: 0.6, grey: 0.4, lift: 1.7, relief: 0 },
  Vector_D: { rough: 0.5, wear: 1, dust: 0.7, grey: 0.6, lift: 1.9, relief: 1.6 },
  Mark23_D: { rough: 0.44, wear: 0.65, dust: 0.3, grey: 0.8, lift: 0.75, relief: 0.8 },
};

// smooth value noise that repeats every `n` cells, 0..1
function noise(n, seed) {
  const g = new Float32Array(n * n); let s = seed * 7919 + 1;
  for (let i = 0; i < g.length; i++) { s = (s * 16807) % 2147483647; g[i] = s / 2147483647; }
  return (u, v) => {
    const x = u * n, y = v * n, i = Math.floor(x), j = Math.floor(y), a = x - i, b = y - j, fa = a * a * (3 - 2 * a), fb = b * b * (3 - 2 * b);
    const at = (p, q) => g[(((q % n) + n) % n) * n + (((p % n) + n) % n)];
    return (at(i, j) * (1 - fa) + at(i + 1, j) * fa) * (1 - fb) + (at(i, j + 1) * (1 - fa) + at(i + 1, j + 1) * fa) * fb;
  };
}
const step = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// mean of the neighbourhood (box, r pixels each way), counting only pixels that belong to the gun
function around(L, on, W, H, r) {
  const pass = (src, dx, dy, n, lines, along) => {
    const out = new Float32Array(src.length);
    for (let l = 0; l < lines; l++) {
      const o = l * dy; let s = 0;
      for (let i = 0; i < Math.min(r, n); i++) s += src[o + i * dx];
      for (let i = 0; i < n; i++) { if (i + r < n) s += src[o + (i + r) * dx]; if (i - r - 1 >= 0) s -= src[o + (i - r - 1) * dx]; out[o + i * dx] = s; }
    }
    return out;
  };
  const blur = (a) => pass(pass(a, 1, W, W, H), W, 1, H, W), s = blur(L.map((v, i) => v * on[i])), n = blur(on);
  return s.map((v, i) => (n[i] > 0.5 ? v / n[i] : 0));
}

function makeMaps(image, f) {
  const k = Math.max(1, Math.round(1024 / image.width)), W = image.width * k, H = image.height * k; // the pistol's picture is small: its grain needs room
  const canvas = () => { const c = document.createElement('canvas'); c.width = W; c.height = H; return c; };
  const col = canvas(), g = col.getContext('2d', { willReadFrequently: true }); g.imageSmoothingQuality = 'high'; g.drawImage(image, 0, 0, W, H);
  const pic = g.getImageData(0, 0, W, H), d = pic.data, N = W * H, L = new Float32Array(N), on = new Float32Array(N);
  for (let i = 0; i < N; i++) { const r = d[i * 4], q = d[i * 4 + 1], b = d[i * 4 + 2]; L[i] = 0.3 * r + 0.59 * q + 0.11 * b; on[i] = Math.max(r, q, b) > 7 ? 1 : 0; }
  const near = around(L, on, W, H, 5 * k), wide = around(L, on, W, H, 22 * k);
  const patch = noise(9, 3), blot = noise(34, 5), fine = noise(150, 7), scr = noise(256, 11);
  const orm = canvas(), og = orm.getContext('2d'), om = og.createImageData(W, H), o = om.data;
  const hgt = f.relief ? new Float32Array(N) : null;
  for (let y = 0, i = 0; y < H; y++) for (let x = 0; x < W; x++, i++) {
    const u = x / W, v = y / H, p = i * 4, r = d[p], q = d[p + 1], b = d[p + 2], l = L[i];
    const colour = Math.max(r, q, b) - Math.min(r, q, b) > 60 ? 1 : 0;                       // brass, red dots, white dots keep their look
    const n1 = patch(u, v), n2 = blot(u, v), n3 = fine(u, v), grain = scr(u * 3, v * 3);
    const edge = on[i] * step(5, 20, l - near[i]), hollow = on[i] * step(2, 14, wide[i] - l);
    let wear = edge * step(0.25, 0.75, n2 * 0.6 + n3 * 0.4 + n1 * 0.3) * f.wear;
    const scratch = step(0.86, 0.94, noise.line(u, v, n1)) * step(0.5, 0.8, n1) * 0.5 * f.wear;
    wear = Math.min(1, Math.max(wear, scratch * on[i])) * (1 - colour);
    const dust = f.dust * hollow * step(0.3, 0.8, n2) * (1 - wear) * (1 - colour);
    const c = [r, q, b];
    for (let j = 0; j < 3; j++) {
      let z = c[j];
      if (!colour) { z += (l - z) * f.grey; z = z * f.lift * (0.88 + 0.24 * grain); }
      z += ([148, 146, 142][j] - z) * wear * 0.8; z += ([92, 82, 66][j] - z) * dust * 0.45;
      d[p + j] = z;
    }
    const greasy = step(0.55, 0.8, n1 * 0.6 + n2 * 0.4);
    let rough = f.rough + (grain - 0.5) * 0.16 + (n2 - 0.5) * 0.14 - greasy * 0.12; rough += (0.3 - rough) * wear * 0.8; rough += (0.95 - rough) * dust;
    o[p] = 255; o[p + 1] = 255 * Math.min(1, Math.max(0.2, colour ? 0.35 : rough)); o[p + 2] = 255 * (0.12 + 0.8 * wear); o[p + 3] = 255;
    if (hgt) hgt[i] = on[i] ? Math.max(-26, Math.min(26, l - near[i])) * (1 - colour) + (grain - 0.5) * 3 : 0;
  }
  g.putImageData(pic, 0, 0); og.putImageData(om, 0, 0);
  let nor = null;
  if (hgt) {
    nor = canvas(); const ng = nor.getContext('2d'), nm = ng.createImageData(W, H), a = nm.data;
    for (let y = 0, i = 0; y < H; y++) for (let x = 0; x < W; x++, i++) {
      const l = x ? i - 1 : i, r = x < W - 1 ? i + 1 : i, t = y ? i - W : i, b = y < H - 1 ? i + W : i, inside = on[l] && on[r] && on[t] && on[b];
      const nx = inside ? (hgt[l] - hgt[r]) * f.relief * 0.02 : 0, ny = inside ? (hgt[b] - hgt[t]) * f.relief * 0.02 : 0, s = 1 / Math.hypot(nx, ny, 1);
      a[i * 4] = 127.5 + 127.5 * nx * s; a[i * 4 + 1] = 127.5 + 127.5 * ny * s; a[i * 4 + 2] = 127.5 + 127.5 * s; a[i * 4 + 3] = 255;
    }
    ng.putImageData(nm, 0, 0);
  }
  return { col, orm, nor };
}
// thin scratches: a few families of lines, each leaning its own way
noise.line = (u, v, n) => { let m = 0; for (let k = 0; k < 3; k++) { const a = 0.5 + k * 1.1, t = (u * Math.cos(a) + v * Math.sin(a)) * (31 + k * 13) + n * 1.5; m = Math.max(m, 1 - Math.abs((t - Math.floor(t)) * 2 - 1) * 14); } return Math.max(0, m); };


const FILES = { M4_D: 'm4', Vector_D: 'smg', Mark23_D: 'pistol', sniper: 'sniper' };
const out = fileURLToPath(new URL('../../public/models/fps/finish/', import.meta.url)); mkdirSync(out, { recursive: true });
const b = await chromium.launch({ channel: 'chrome', headless: true }), p = await b.newPage();
await p.goto('http://127.0.0.1:39181/credits.html');
for (const [name, file] of Object.entries(FILES)) {
  const maps = await p.evaluate(`(async () => {
    const step = ${step}; const noise = ${noise}; noise.line = ${noise.line}; const around = ${around}; const makeMaps = ${makeMaps};
    // the pack's own picture, straight out of the file
    const buf = await (await fetch('/models/fps/${file}.glb')).arrayBuffer(), v = new DataView(buf), n = v.getUint32(12, true);
    const j = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 20, n))), t = j.textures[j.materials.find((m) => m.name === '${name}').pbrMetallicRoughness.baseColorTexture.index];
    const im = j.images[t.source ?? t.extensions.EXT_texture_webp.source], bv = j.bufferViews[im.bufferView];
    const image = await createImageBitmap(new Blob([new Uint8Array(buf, 28 + n + (bv.byteOffset || 0), bv.byteLength)], { type: im.mimeType }));
    if ('${name}' === 'sniper') { // only its front lens, painted turquoise, becomes dark glass
      const c = document.createElement('canvas'); c.width = image.width; c.height = image.height; const g = c.getContext('2d'); g.drawImage(image, 0, 0);
      const px = g.getImageData(0, 0, c.width, c.height), d = px.data;
      for (let i = 0; i < d.length; i += 4) { const w = step(25, 60, Math.min(d[i + 1], d[i + 2]) - d[i]); d[i] += (12 - d[i]) * w; d[i + 1] += (22 - d[i + 1]) * w; d[i + 2] += (30 - d[i + 2]) * w; }
      g.putImageData(px, 0, 0); return { colour: c.toDataURL('image/webp', 0.9) };
    }
    const { col, orm, nor } = makeMaps(image, ${JSON.stringify(FINISH[name])});
    return { colour: col.toDataURL('image/webp', 0.88), orm: orm.toDataURL('image/webp', 0.85), ...(nor ? { normal: nor.toDataURL('image/webp', 0.88) } : {}) };
  })()`);
  for (const [kind, data] of Object.entries(maps)) { const buf = Buffer.from(data.split(',')[1], 'base64'); writeFileSync(`${out}${name}_${kind}.webp`, buf); console.log(name, kind, Math.round(buf.length / 1024) + ' KB'); }
}
await b.close(); process.exit(0);
