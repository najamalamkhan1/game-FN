// What being hit looks like: no drawn circle. A torn, soft smear of blood at the side the shot came from (it turns
// with the view), drops on the edges of sight, and the edges going dark red. The worse the wound the more of it;
// near death it stays, beating slowly. Three pictures painted once; after that only their opacity and turn change.
import { fbm } from './particles.js';
import { later } from './later.js';

const sm = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
function paint(w, h, f, done) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  later(() => { const g = c.getContext('2d'), im = g.createImageData(w, h);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const p = f((i + .5) / w * 2 - 1, (j + .5) / h * 2 - 1), o = (j * w + i) * 4; im.data[o] = p[0]; im.data[o + 1] = p[1]; im.data[o + 2] = p[2]; im.data[o + 3] = 255 * Math.max(0, Math.min(1, p[3])); }
  g.putImageData(im, 0, 0); done?.(); }); return c;
}

export function createHurt(root) {
  const el = (c, cls) => { c.className = cls; c.style.opacity = 0; c.style.visibility = 'hidden'; root.appendChild(c); return { c, o: 0, shown: -1 }; };
  const set = (e, o, more = '') => { o = Math.round(o * 100) / 100; if (o !== e.shown) { e.c.style.opacity = o; if ((o > 0) !== (e.shown > 0)) e.c.style.visibility = o > 0 ? 'visible' : 'hidden'; e.shown = o; } if (o > 0 && more) e.c.style.transform = more; };
  const dark = el(paint(160, 90, (x, y) => { const d = Math.hypot(x * .92, y * .98), n = fbm(x * 3 + 8, y * 2.4); return [70, 3, 2, sm(.62, 1.35, d + (n - .5) * .35) * .9]; }), 'hurt-full');
  // blood on the edges of sight, out of focus: torn blotches that thin out inwards, and fine specks
  const drops = el(paint(480, 270, (x, y) => { const d = Math.pow(Math.pow(Math.abs(x), 3) + Math.pow(Math.abs(y), 3), 1 / 3), X = x * 1.78;
    const big = fbm(X * 3.1 + 11, y * 3.1 + 2), fine = fbm(X * 13 + 5, y * 13), in_ = sm(.62, 1.15, d);
    const a = sm(.7, .82, big * .78 + fine * .2 + in_ * .24) * in_ * .95, s = sm(.78, .84, fbm(X * 24 + 40, y * 24) + in_ * .1) * sm(.55, .9, d) * .7;
    const thick = sm(.8, 1, big + in_ * .15); return [92 - 46 * thick, 5, 4, Math.max(a, s) * .9]; }), 'hurt-full');
  // the side the shot came from: up in the picture, then turned
  const smear = paint(256, 256, (x, y) => { const r = Math.hypot(x, y), t = Math.atan2(x, -y), n = fbm(x * 5 + 3, y * 5), m = fbm(t * 9, r * 2.5 + 4);
    const w = .2 * (1 - Math.pow(Math.abs(t) / .72, 2)), k = w <= 0 ? 0 : sm(w, 0, Math.abs(r - .72 - (n - .5) * .1)); return [74 + 52 * n, 5, 4, k * (.2 + .85 * m) * sm(.72, .3, Math.abs(t)) * .9]; }, () => { for (const m of marks) if (m.c !== smear) m.c.getContext('2d').drawImage(smear, 0, 0); });
  const marks = [0, 1, 2, 3].map((i) => { const c = i ? smear.cloneNode() : smear; return Object.assign(el(c, 'hurt-dir'), { at: null, t: 0, k: 0 }); });
  let pain = 0, wet = 0, next = 0, beat = 0;
  return {
    hit(amount, from) { // amount: health lost; from: [x, z] of the shooter or null
      const k = Math.min(1, .35 + amount / 60);
      pain = Math.min(1, pain + k * .75); wet = Math.min(1, wet + amount / 70);
      if (!from) return;
      const m = marks.find((q) => q.t > 0 && Math.hypot(q.at[0] - from[0], q.at[1] - from[1]) < 3) || marks[next++ % marks.length];
      m.at = from; m.t = 1; m.k = Math.max(.55, k);
    },
    update(dt, hp, x, z, yaw) {
      pain *= Math.exp(-dt * 2.6); wet *= Math.exp(-dt * .55);
      const low = sm(45, 8, hp); beat += dt * (1 + low * .5) * 5.2;
      const pulse = low * (.5 + .2 * Math.pow(Math.max(0, Math.sin(beat)), 6));
      set(dark, pain < .01 && !low ? 0 : Math.min(.95, pain * .8 + pulse));
      set(drops, wet < .03 && !low ? 0 : Math.min(.85, wet * .9 + low * .45));
      for (const m of marks) {
        if (m.t <= 0 && m.shown <= 0) continue;
        m.t = Math.max(0, m.t - dt / 1.5);
        const a = m.at ? yaw + Math.PI - Math.atan2(m.at[0] - x, m.at[1] - z) : 0;
        set(m, m.t * m.t * (3 - 2 * m.t) * m.k, `translate(-50%,-50%) rotate(${a.toFixed(3)}rad) scale(${(1 + (1 - m.t) * .06).toFixed(3)})`);
      }
    },
    clear() { pain = wet = 0; set(dark, 0); set(drops, 0); for (const m of marks) { m.t = 0; set(m, 0); } },
  };
}
