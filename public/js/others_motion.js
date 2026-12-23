// Where the other fighters are between two messages of the server. Messages come 20 times a second, but not evenly
// (35 to 130 ms apart), so they are placed by the server's own clock and shown a little later than they came.
export const DELAY = 0.12; // seconds; the server judges a shot by the moment the shooter saw (`seen`)
const clock = { off: null };
// at: when it came (own clock), ts: when the server made it. The quickest message tells the difference of the clocks best.
export function heard(at, ts) { const o = at - ts; clock.off = clock.off === null || Math.abs(o - clock.off) > 1 || o < clock.off ? o : clock.off + (o - clock.off) * 0.01; }
export const seen = (at) => (clock.off === null ? 0 : at - clock.off - DELAY); // the server's time that is on the screen now

const vel = (a, b, k) => (b.t > a.t ? (b[k] - a[k]) / (b.t - a.t) : 0);
const far = (a, b) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2 + (a.z - b.z) ** 2 > 9; // a new life elsewhere, not a step
// out: x y z, vx vz, and the two messages it lies between (a, c) with the share k
export function where(buf, rt, out) {
  let i = buf.length - 1; while (i > 0 && buf[i - 1].t > rt) i--;
  const c = buf[i], a = buf[Math.max(0, i - 1)], n = c.t - a.t; out.a = a; out.c = c;
  if (n <= 0 || far(a, c) || rt <= a.t) { const p = rt <= a.t ? a : c; out.k = p === a ? 0 : 1; out.x = p.x; out.y = p.y; out.z = p.z; out.vx = out.vz = 0; return out; }
  const k = (rt - a.t) / n; out.k = Math.min(1, k); out.vx = vel(a, c, 'x'); out.vz = vel(a, c, 'z');
  out.y = a.y + (c.y - a.y) * out.k;
  if (k > 1) { const on = Math.min(rt - c.t, 0.1); out.x = c.x + out.vx * on; out.z = c.z + out.vz * on; return out; } // the next one is late: straight on, not for long
  const p = buf[i - 2], q = buf[i + 1], k2 = k * k, k3 = k2 * k; // a curve through the points instead of corners
  for (const d of ['x', 'z']) {
    const v = vel(a, c, d), va = p && !far(p, a) ? (v + vel(p, a, d)) / 2 : v, vc = q && !far(c, q) ? (v + vel(c, q, d)) / 2 : v;
    out[d] = (2 * k3 - 3 * k2 + 1) * a[d] + (k3 - 2 * k2 + k) * n * va + (3 * k2 - 2 * k3) * c[d] + (k3 - k2) * n * vc;
  }
  return out;
}
