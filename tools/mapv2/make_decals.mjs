// Decal atlases for the abandoned, fought-over look (map v2). Each atlas is 2x2 variants of 512 px.
//   node tools/mapv2/make_decals.mjs <kit_dir>   -> public/models/mapv2/decals/*.webp
//
// Most of them are MULTIPLY maps (white = no change): the game multiplies the ground or wall under them by
// the texel, so the real photo texture shows through the oil, soot and cracks and they sit in the surface
// instead of on it. spall.webp is the one normal (alpha) decal: broken-out concrete whose hole shows the
// Poly Haven asphalt_02 photo (CC0) from <kit_dir>/_tex.
import sharp from 'sharp';
import { mkdirSync } from 'node:fs';

const KIT = process.argv[2];
if (!KIT) { console.error('usage: node tools/mapv2/make_decals.mjs <kit_dir>'); process.exit(1); }
const OUT = 'public/models/mapv2/decals/', KEEP = { lossless: true, exact: true, effort: 6 }; // exact: colours stay where nothing shows
mkdirSync(OUT, { recursive: true });
const S = 1024, C = S / 2;

let seed = 11;
const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
const hash = (x, y, s) => { let n = (x * 374761393 + y * 668265263 + s * 2147483647) >>> 0; n = Math.imul(n ^ (n >>> 13), 1274126177) >>> 0; return (n & 0xffff) / 0xffff; };
const vnoise = (x, y, s) => {
  const ix = Math.floor(x), iy = Math.floor(y); let fx = x - ix, fy = y - iy;
  fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
  const a = hash(ix, iy, s), b = hash(ix + 1, iy, s), c = hash(ix, iy + 1, s), d = hash(ix + 1, iy + 1, s);
  return a + (b - a) * fx + (c - a + (d - c - b + a) * fx) * fy;
};
const fbm = (x, y, s, o = 5) => { let v = 0, a = 0.5, f = 1, t = 0; for (let i = 0; i < o; i++) { v += a * vnoise(x * f, y * f, s + i * 17); t += a; a *= 0.5; f *= 2.03; } return v / t; };
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const smooth = (e0, e1, v) => { const t = clamp((v - e0) / (e1 - e0)); return t * t * (3 - 2 * t); };

// ---------------------------------------------------------------- multiply atlases
function mulAtlas(cell) {
  const m = new Float32Array(S * S * 3).fill(1);
  for (let v = 0; v < 4; v++) {
    const ox = (v % 2) * C, oy = Math.floor(v / 2) * C;
    const dark = (x, y, k, tint = [1, 1, 1]) => { // multiply pixel by (1 - k*tint)
      x = Math.round(x); y = Math.round(y);
      if (x < 2 || y < 2 || x >= C - 2 || y >= C - 2 || k <= 0) return;
      const i = ((oy + y) * S + ox + x) * 3;
      for (let c = 0; c < 3; c++) m[i + c] *= 1 - clamp(k * tint[c]);
    };
    cell(v, dark);
    // fade to white at the cell border so nothing ever shows a seam
    for (let y = 0; y < C; y++) for (let x = 0; x < C; x++) {
      const e = smooth(0, 24, Math.min(x, y, C - 1 - x, C - 1 - y)), i = ((oy + y) * S + ox + x) * 3;
      for (let c = 0; c < 3; c++) m[i + c] = 1 - (1 - m[i + c]) * e;
    }
  }
  const px = new Uint8ClampedArray(S * S * 3);
  for (let i = 0; i < px.length; i++) px[i] = Math.round(255 * clamp(m[i]));
  return sharp(Buffer.from(px.buffer), { raw: { width: S, height: S, channels: 3 } });
}

// oil: soaked-in stains, darkest at the dried rim, soft and patchy inside, with drips and tyre smears
const OIL = [0.92, 0.95, 1.0]; // a little brown
const stain = (dark, cx, cy, R, s, k, el = 1, rot = 0) => {
  const c = Math.cos(rot), sn = Math.sin(rot), L = R * 1.7 * Math.max(1, el);
  for (let y = cy - L; y < cy + L; y++) for (let x = cx - L; x < cx + L; x++) {
    const dx = x - cx, dy = y - cy, u = (dx * c + dy * sn) / (R * el), w = (-dx * sn + dy * c) / R;
    const wx = fbm(x / 70, y / 70, s) - 0.5, wy = fbm(x / 70, y / 70, s + 3) - 0.5;
    const d = Math.hypot(u + wx * 0.9, w + wy * 0.9) + 0.25 * (fbm(x / 16, y / 16, s + 7) - 0.5);
    if (d > 1.15) continue;
    const body = smooth(1.05, 0.55, d) * (0.55 + 0.45 * fbm(x / 28, y / 28, s + 9));
    const rim = Math.exp(-(((d - 0.97) / 0.07) ** 2)) * 0.5;
    const halo = smooth(1.15, 0.9, d) * 0.12;
    dark(x, y, k * (body + rim) + halo, OIL);
  }
};
const oil = mulAtlas((v, dark) => {
  const s = 100 + v * 13;
  if (v < 3) {
    stain(dark, C / 2, C / 2, 120 + 25 * v, s, 0.78, 1.25, v);
    for (let j = 0; j < 7; j++) { const a = rnd() * 6.3, r = 140 + rnd() * 70; stain(dark, C / 2 + Math.cos(a) * r, C / 2 + Math.sin(a) * r, 8 + rnd() * 22, s + j * 5, 0.7); }
  } else { // smeared through by tyres: two parallel bands
    stain(dark, C / 2, C / 2, 90, s, 0.6);
    for (const off of [-70, 70]) for (let t = 0; t < 380; t++) {
      const y = 60 + t, x = C / 2 + off + 8 * Math.sin(t / 60), k = 0.45 * (1 - t / 380);
      for (let w = -18; w <= 18; w++) dark(x + w, y, k * (0.6 + 0.4 * fbm((x + w) / 5, y / 30, s + 1)) * smooth(18, 10, Math.abs(w)), OIL);
    }
  }
});

// soot: burn marks from fires and blasts: black centre, streaky rays, ash speckle, brown scorched halo
const SOOT = [1, 1, 1];
const soot = mulAtlas((v, dark) => {
  const s = 300 + v * 7, R = 200 - v * 12;
  for (let y = 0; y < C; y++) for (let x = 0; x < C; x++) {
    const dx = x - C / 2, dy = y - C / 2, th = Math.atan2(dy, dx);
    const wx = fbm(x / 90, y / 90, s + 11) - 0.5, wy = fbm(x / 90, y / 90, s + 12) - 0.5;
    const r = Math.hypot(dx + wx * 160, dy + wy * 160) / R * (1 + 0.5 * (fbm(Math.cos(th) * 1.5 + 5, Math.sin(th) * 1.5 + 5, s) - 0.5)) + 0.3 * (fbm(x / 26, y / 26, s + 2) - 0.5);
    if (r > 1.2) continue;
    const rays = Math.pow(fbm(th * 4 + 50, r * 3, s + 4, 3), 3) * smooth(1.1, 0.3, r) * 0.35;
    const core = smooth(1.0, 0.1, r) * (0.55 + 0.45 * fbm(x / 14, y / 14, s + 6));
    const scorch = smooth(1.2, 0.7, r) * 0.18;
    dark(x, y, core * 0.92 + rays + (hash(x, y, s) > 0.985 ? 0.3 : 0), SOOT);
    dark(x, y, scorch, [0.6, 0.8, 1]); // brownish singe at the edge
  }
});

// cracks: long, mostly straight, hairline with a dirty halo; occasional forks; variant 3 is a crazed web
const crackLine = (dark, x, y, base, len, w, s, depth = 0) => {
  for (let i = 0; i < len; i++) {
    const dir = base + (vnoise(i / 25, depth + 3, s) - 0.5) * 0.9 + (vnoise(i / 6, depth + 9, s) - 0.5) * 0.35;
    x += Math.cos(dir); y += Math.sin(dir);
    const ww = w * (0.55 + 0.45 * vnoise(i / 15, 1, s)) * (1 - 0.6 * i / len);
    for (let oy = -6; oy <= 6; oy++) for (let ox = -6; ox <= 6; ox++) {
      const d = Math.hypot(ox, oy);
      dark(x + ox, y + oy, 0.9 * smooth(ww + 0.8, ww - 0.2, d));
      dark(x + ox, y + oy, 0.035 * smooth(6, 1, d), [0.9, 0.95, 1]);
    }
    if (depth < 2 && rnd() < 0.006) crackLine(dark, x, y, dir + (rnd() < 0.5 ? -1 : 1) * (0.4 + rnd() * 0.6), len * (0.2 + rnd() * 0.3), w * 0.7, s + 17, depth + 1);
  }
};
const cracks = mulAtlas((v, dark) => {
  const s = 500 + v * 19;
  if (v < 3) {
    const a = rnd() * 6.3;
    crackLine(dark, C / 2 - Math.cos(a) * 220, C / 2 - Math.sin(a) * 220, a, 440, 1.4, s);
    if (v > 0) crackLine(dark, C / 2, C / 2, a + 1.2 + rnd(), 180, 1.1, s + 50, 1);
  } else {
    for (let k = 0; k < 7; k++) { const a = k * 0.9 + rnd(); crackLine(dark, C / 2, C / 2, a, 150 + rnd() * 90, 1.2, s + k * 7, 1); }
  }
});

// walls (multiply, the cell's top is the top of the decal):
// 0 rain and rust streaks running down, 1 soot rising from a fire at the foot, 2 blast scorch, 3 bullet impacts
const walls = mulAtlas((v, dark) => {
  const s = 700 + v * 23;
  if (v === 0) {
    for (let x = 0; x < C; x++) {
      const col = fbm(x / 7, 0, s), len = C * (0.2 + 0.8 * fbm(x / 30, 3, s + 1));
      for (let y = 0; y < len; y++) dark(x, y, Math.max(0, col - 0.4) * 2.2 * Math.pow(1 - y / len, 0.7) * (0.55 + 0.45 * fbm(x / 4, y / 25, s + 2)) + 0.12 * (1 - y / C), [0.7, 0.88, 1]);
    }
  } else if (v === 1) {
    for (let y = 0; y < C; y++) for (let x = 0; x < C; x++) {
      const h = (C - y) / C, plume = Math.abs(x - C / 2) / (C * (0.18 + 0.32 * h));
      const n = fbm(x / 40, y / 25, s);
      const k = smooth(1.1, 0.2, plume + (n - 0.5) * 0.8) * (1 - h * 0.85) * (0.5 + 0.5 * n);
      dark(x, y, k * 1.7, SOOT);
    }
  } else if (v === 2) {
    for (let y = 0; y < C; y++) for (let x = 0; x < C; x++) {
      const dx = (x - C / 2) / 170, dy = (y - C * 0.62) / 230, th = Math.atan2(dy, dx);
      const r = Math.hypot(dx, dy * (dy < 0 ? 0.7 : 1.3)) + 0.25 * (fbm(x / 25, y / 25, s) - 0.5);
      const rays = Math.pow(fbm(th * 3 + 20, r * 2, s + 3, 3), 3) * smooth(1.1, 0.2, r) * 0.3;
      dark(x, y, smooth(1, 0.1, r) * 1.15 * (0.6 + 0.4 * fbm(x / 12, y / 12, s + 4)) + rays, SOOT);
    }
  } else {
    for (let k = 0; k < 18; k++) {
      const cx = C / 2 + (rnd() + rnd() - 1) * 210, cy = C / 2 + (rnd() + rnd() - 1) * 180, r = 2 + rnd() * 2.5, R = r * (2.5 + rnd() * 2);
      for (let y = cy - R - 4; y < cy + R + 4; y++) for (let x = cx - R - 4; x < cx + R + 4; x++) {
        const th = Math.atan2(y - cy, x - cx), d = Math.hypot(x - cx, y - cy) * (1 + 0.6 * (vnoise(th * 2.5 + k * 7, 0, s) - 0.5)) + 1.5 * (vnoise(x / 1.5, y / 1.5, s + k) - 0.5);
        dark(x, y, d < r ? 0.9 : d < R ? (0.18 + 0.3 * vnoise(x / 2, y / 2, s + 40 + k)) * (1 - (d - r) / (R - r)) : 0, SOOT);
      }
      for (let j = 0; j < 3; j++) { const a = rnd() * 6.3; for (let t = r; t < R * 1.6; t++) dark(cx + Math.cos(a) * t, cy + Math.sin(a) * t, 0.5 * (1 - t / (R * 1.6)), SOOT); }
    }
  }
});

// ---------------------------------------------------------------- spall: broken-out concrete showing the asphalt/base beneath
const { data: photo, info } = await sharp(`${KIT}/_tex/asphalt_02_diff.jpg`).resize(512, 512).raw().toBuffer({ resolveWithObject: true });
const spall = new Uint8ClampedArray(S * S * 4);
for (let v = 0; v < 4; v++) {
  const ox = (v % 2) * C, oy = Math.floor(v / 2) * C, s = 900 + v * 31;
  const rx = 150 + 25 * v, ry = 120 + 15 * (3 - v), rot = v * 1.3, c = Math.cos(rot), sn = Math.sin(rot);
  for (let y = 0; y < C; y++) for (let x = 0; x < C; x++) {
    const dx = x - C / 2, dy = y - C / 2, u = (dx * c + dy * sn) / rx, w = (-dx * sn + dy * c) / ry;
    const d = Math.hypot(u, w) + 0.5 * (fbm(x / 55, y / 55, s) - 0.5) + 0.18 * (fbm(x / 10, y / 10, s + 3) - 0.5);
    if (d > 1.12) continue;
    const i = ((oy + y) * S + ox + x) * 4, p = ((y % info.height) * info.width + (x % info.width)) * info.channels;
    let r, g, b, a;
    const lit = (dx * 0.6 - dy * 0.8) / Math.hypot(dx, dy || 1); // edge facing the light (top right) is lit
    if (d < 0.9) { // the hole: rough base course, shadowed under the lit edge, loose chunks
      const shade = (0.62 + 0.25 * smooth(0.9, 0.4, d) - 0.25 * smooth(0.6, 0.9, d) * Math.max(0, lit)) * (0.75 + 0.5 * fbm(x / 14, y / 14, s + 5));
      r = photo[p] * shade; g = photo[p + 1] * shade; b = photo[p + 2] * shade * 0.96;
      const chunk = fbm(x / 6, y / 6, s + 8);
      if (chunk > 0.68) { const k = 1.25 + (chunk - 0.68) * 2; r *= k; g *= k; b *= k * 0.98; } // loose concrete chunks
      else if (chunk < 0.3) { r *= 0.55; g *= 0.55; b *= 0.55; }
      a = 1;
    } else if (d < 0.97) { // the broken lip: bright where the light hits it, dark on the far side
      const k = lit < 0 ? 175 + 40 * fbm(x / 5, y / 5, s) : 40;
      r = k; g = k * 0.97; b = k * 0.93; a = 0.85;
    } else { r = 30; g = 28; b = 25; a = 0.3 * smooth(1.12, 0.97, d); } // dust and chips round it
    spall[i] = r; spall[i + 1] = g; spall[i + 2] = b; spall[i + 3] = 255 * a;
  }
}


// ---------------------------------------------------------------- worn road paint (tileable, 4 m): alpha = paint left
const P = 512, tv = (x, y, s, per) => { // periodic value noise
  const ix = Math.floor(x), iy = Math.floor(y); let fx = x - ix, fy = y - iy;
  fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
  const h = (a, b) => hash(((a % per) + per) % per, ((b % per) + per) % per, s);
  const a = h(ix, iy), b = h(ix + 1, iy), c = h(ix, iy + 1), d = h(ix + 1, iy + 1);
  return a + (b - a) * fx + (c - a + (d - c - b + a) * fx) * fy;
};
const tfbm = (x, y, s, base) => { let v = 0, a = 0.5, t = 0; for (let i = 0, f = base; i < 5; i++, f *= 2) { v += a * tv(x / P * f, y / P * f, s + i * 7, f); t += a; a *= 0.5; } return v / t; };
const wear = new Uint8ClampedArray(P * P * 4);
for (let y = 0; y < P; y++) for (let x = 0; x < P; x++) {
  const n = tfbm(x, y, 1200, 6), chips = tfbm(x, y, 1300, 48), streak = tfbm(x * 0.25, y * 4, 1400, 3);
  // crack lines: thin valleys of a ridged noise, the paint flakes off along them
  const r = Math.abs(tfbm(x, y, 1500, 5) - 0.5), crack = smooth(0.018, 0.004, r);
  let a = smooth(0.4, 0.56, n) * smooth(0.36, 0.52, chips) * (1 - crack) * (0.75 + 0.25 * streak);
  const g = 0.6 + 0.4 * tfbm(x, y, 1600, 12); // dirt ground into what is left
  const i = (y * P + x) * 4;
  wear[i] = wear[i + 1] = 255 * g; wear[i + 2] = 255 * g * 0.95; wear[i + 3] = 255 * clamp(a * 1.15);
}


// thick wall cracks (multiply): a wide dark split with chipped, spalled edges and branches, running roughly
// downwards across the cell (variant 3: a crazed burst round an impact)
const thick = (dark, x, y, base, len, w, s, depth = 0) => {
  for (let i = 0; i < len; i++) {
    const dir = base + (vnoise(i / 30, depth + 3, s) - 0.5) * 1.0 + (vnoise(i / 7, depth + 9, s) - 0.5) * 0.45;
    x += Math.cos(dir); y += Math.sin(dir);
    const ww = w * (0.5 + 0.5 * vnoise(i / 12, 1, s)) * (1 - 0.55 * i / len), chip = ww + 3 + 6 * fbm(x / 6, y / 6, s + 5);
    for (let oy = -14; oy <= 14; oy++) for (let ox = -14; ox <= 14; ox++) {
      const d = Math.hypot(ox, oy);
      dark(x + ox, y + oy, 0.74 * smooth(ww + 0.8, ww - 0.4, d));
      dark(x + ox, y + oy, 0.3 * smooth(chip, chip - 3, d), [0.95, 1, 1]); // spalled edge
    }
    if (depth < 1 && rnd() < 0.004) thick(dark, x, y, dir + (rnd() < 0.5 ? -1 : 1) * (0.5 + rnd() * 0.7), len * (0.2 + rnd() * 0.35), w * 0.6, s + 13, depth + 1);
  }
};
const wallcracks = mulAtlas((v, dark) => {
  const s = 1700 + v * 29;
  if (v < 3) thick(dark, C / 2 + (rnd() - 0.5) * 120, 30, Math.PI / 2 + (rnd() - 0.5) * 0.7, 470, 2.6 + rnd() * 1.8, s);
  else for (let k = 0; k < 6; k++) thick(dark, C / 2, C / 2, k * 1.05 + rnd() * 0.5, 110 + rnd() * 120, 2.4, s + k * 3, 1);
});

await Promise.all([
  oil.webp(KEEP).toFile(OUT + 'oil.webp'), soot.webp(KEEP).toFile(OUT + 'soot.webp'), cracks.webp(KEEP).toFile(OUT + 'cracks.webp'),
  walls.webp(KEEP).toFile(OUT + 'walls.webp'), wallcracks.webp(KEEP).toFile(OUT + 'wallcracks.webp'),
  sharp(Buffer.from(wear.buffer), { raw: { width: P, height: P, channels: 4 } }).webp(KEEP).toFile(OUT + 'paintwear.webp'),
  sharp(Buffer.from(spall.buffer), { raw: { width: S, height: S, channels: 4 } }).webp(KEEP).toFile(OUT + 'spall.webp'),
]);
console.log('decals written to', OUT);
