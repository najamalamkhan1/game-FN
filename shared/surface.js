// The surfaces that stop a shot: triangles of what is drawn, made by tools/bake_shots.mjs, so a bullet's mark lies on what one sees.
// pack() writes them as text for a .js file, surface() reads them and finds the first one along a ray. Server and page both use it.
const STEP = 0.002, CELL = 0.5; // metres: how fine corners are kept, and the squares a ray goes through

// verts: [x, y, z, ...] in metres, tris: [a, b, c, ...]
export function pack(verts, tris) {
  const out = [], put = (v) => { v = v < 0 ? -2 * v - 1 : 2 * v; while (v > 127) { out.push(v & 127 | 128); v = Math.floor(v / 128); } out.push(v); }; // small numbers take one byte
  put(verts.length / 3); put(tris.length / 3);
  for (let q = 0; q < 3; q++) { let last = 0; for (let i = q; i < verts.length; i += 3) { const v = Math.round(verts[i] / STEP); put(v - last); last = v; } }
  let last = 0; for (let i = 0; i < tris.length; i += 3) { put(tris[i] - last); put(tris[i + 1] - tris[i]); put(tris[i + 2] - tris[i]); last = tris[i]; }
  let s = ''; for (let i = 0; i < out.length; i += 8192) s += String.fromCharCode(...out.slice(i, i + 8192));
  return btoa(s);
}

export function surface(text) {
  const s = atob(text); let p = 0;
  const get = () => { let v = 0, m = 1, c; do { c = s.charCodeAt(p++); v += (c & 127) * m; m *= 128; } while (c > 127); return v % 2 ? -(v + 1) / 2 : v / 2; };
  const nv = get(), nt = get(), V = new Float32Array(nv * 3), T = new Uint32Array(nt * 3), lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
  for (let q = 0; q < 3; q++) for (let i = 0, v = 0; i < nv; i++) { v += get(); const m = v * STEP; V[i * 3 + q] = m; if (m < lo[q]) lo[q] = m; if (m > hi[q]) hi[q] = m; }
  for (let i = 0, a = 0; i < nt; i++) { a += get(); T[i * 3] = a; T[i * 3 + 1] = a + get(); T[i * 3 + 2] = a + get(); }
  // which triangles touch each cell: `start` where a cell's list begins in `list`
  for (let q = 0; q < 3; q++) lo[q] -= 0.01;
  const n = lo.map((v, q) => Math.floor((hi[q] - v) / CELL) + 1), start = new Uint32Array(n[0] * n[1] * n[2] + 1), r = new Int32Array(6);
  const span = (i) => { for (let q = 0; q < 3; q++) { const a = V[T[i * 3] * 3 + q], b = V[T[i * 3 + 1] * 3 + q], c = V[T[i * 3 + 2] * 3 + q]; r[q] = Math.floor((Math.min(a, b, c) - lo[q] - 1e-4) / CELL); r[q + 3] = Math.floor((Math.max(a, b, c) - lo[q] + 1e-4) / CELL); } };
  const each = (i, f) => { span(i); for (let x = Math.max(0, r[0]); x <= Math.min(n[0] - 1, r[3]); x++) for (let y = Math.max(0, r[1]); y <= Math.min(n[1] - 1, r[4]); y++) for (let z = Math.max(0, r[2]); z <= Math.min(n[2] - 1, r[5]); z++) f((x * n[1] + y) * n[2] + z); };
  for (let i = 0; i < nt; i++) each(i, (c) => start[c + 1]++);
  for (let c = 1; c < start.length; c++) start[c] += start[c - 1];
  const list = new Uint32Array(start[start.length - 1]), at = start.slice(); for (let i = 0; i < nt; i++) each(i, (c) => { list[at[c]++] = i; });

  // the first triangle within `far`, from either side: { t, normal } (normal towards where the shot came from), or null
  function ray(ox, oy, oz, dx, dy, dz, far) {
    const o = [ox, oy, oz], d = [dx, dy, dz]; let from = 0, to = far;
    for (let q = 0; q < 3; q++) { const end = lo[q] + n[q] * CELL; if (Math.abs(d[q]) < 1e-9) { if (o[q] < lo[q] || o[q] >= end) return null; continue; }
      let a = (lo[q] - o[q]) / d[q], b = (end - o[q]) / d[q]; if (a > b) [a, b] = [b, a]; from = Math.max(from, a); to = Math.min(to, b); }
    if (from > to) return null;
    const c = [0, 1, 2].map((q) => Math.min(n[q] - 1, Math.max(0, Math.floor((o[q] + d[q] * from - lo[q]) / CELL)))), go = d.map(Math.sign);
    const step = d.map((v) => (v ? CELL / Math.abs(v) : Infinity)), next = d.map((v, q) => (Math.abs(v) < 1e-9 ? Infinity : (lo[q] + (c[q] + (v > 0 ? 1 : 0)) * CELL - o[q]) / v));
    let best = far, hit = -1;
    for (;;) {
      const cell = (c[0] * n[1] + c[1]) * n[2] + c[2];
      for (let k = start[cell]; k < start[cell + 1]; k++) {
        const i = list[k] * 3, A = T[i] * 3, B = T[i + 1] * 3, C = T[i + 2] * 3, ax = V[A], ay = V[A + 1], az = V[A + 2];
        const ex = V[B] - ax, ey = V[B + 1] - ay, ez = V[B + 2] - az, fx = V[C] - ax, fy = V[C + 1] - ay, fz = V[C + 2] - az;
        const px = dy * fz - dz * fy, py = dz * fx - dx * fz, pz = dx * fy - dy * fx, det = ex * px + ey * py + ez * pz; if (det > -1e-12 && det < 1e-12) continue;
        const sx = ox - ax, sy = oy - ay, sz = oz - az, u = (sx * px + sy * py + sz * pz) / det; if (u < -1e-5 || u > 1.00001) continue;
        const qx = sy * ez - sz * ey, qy = sz * ex - sx * ez, qz = sx * ey - sy * ex, v = (dx * qx + dy * qy + dz * qz) / det; if (v < -1e-5 || u + v > 1.00001) continue;
        const t = (fx * qx + fy * qy + fz * qz) / det; if (t >= 0 && t < best) { best = t; hit = i; }
      }
      const q = next[0] < next[1] ? (next[0] < next[2] ? 0 : 2) : next[1] < next[2] ? 1 : 2;
      if (next[q] > best || next[q] > to) break;
      c[q] += go[q]; next[q] += step[q]; if (c[q] < 0 || c[q] >= n[q]) break;
    }
    if (hit < 0) return null;
    const [A, B, C] = [0, 1, 2].map((k) => T[hit + k] * 3), e = [0, 1, 2].map((q) => V[B + q] - V[A + q]), f = [0, 1, 2].map((q) => V[C + q] - V[A + q]);
    const N = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]], l = Math.hypot(...N) * (N[0] * dx + N[1] * dy + N[2] * dz > 0 ? -1 : 1);
    return { t: best, normal: N.map((v) => +(v / l).toFixed(2)) };
  }
  return { ray, triangles: nt };
}
