// Does a shot stop where one sees something? node tools/check_shots.mjs [factory|port] [rows, 25]
// 6000 shots from places a player can stand: where the shot ends (raycastMap) against the first thing drawn there. "air": the hit
// shows where nothing is drawn within 5 cm (25 until 2026-12-29, which hid marks beside things); "through": the shot flies through something drawn. By box type and by model.
import { withDrawn } from './drawn.mjs';
const id = process.argv[2] || 'factory';
const r = await withDrawn(id, { plain: true, port: 39182 }, (p) => p.evaluate(() => {
  const { map, physics: F, look, hit, PLAYER, THREE, cells } = window.drawn, B = map.shots || map.boxes, W = map.boxes, H = map.half - 1; let seed = 7; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  // is anything drawn within 5 cm of this point
  const P = new THREE.Vector3(), Q = new THREE.Vector3(), T = new THREE.Triangle();
  const near = (x, y, z) => { P.set(x, y, z); for (let i = Math.floor(x - .05); i <= x + .05; i++) for (let k = Math.floor(z - .05); k <= z + .05; k++) for (const t of cells.get(i * 1000 + k) || []) { T.set(t[0], t[1], t[2]); if (T.closestPointToPoint(P, Q).distanceToSquared(P) < .0025) return true; } return false; };
  const by = {}, thru = {}, spots = {}; let n = 0, air = 0, through = 0;
  while (n < 6000) {
    const x = (rnd() - .5) * 2 * H, z = (rnd() - .5) * 2 * H, y = F.groundUnder(W, x, rnd() < .2 && map.floor < -1 ? -3.5 : rnd() < .2 ? 4 : .3, z); if (F.bodyCollides(W, x, y + .01, z, PLAYER.height - .02) || (y < -.1 && (y > map.floor + .1 || Math.abs(x - 6) > 3))) continue; // (under the street there is only the station)
    for (let k = 0; k < 10; k++) { const a = rnd() * 6.2832, e = (rnd() - .6) * .5, dx = Math.cos(a) * Math.cos(e), dy = Math.sin(e), dz = Math.sin(a) * Math.cos(e), oy = y + PLAYER.eye;
      const h = F.raycastMap(B, x, oy, z, dx, dy, dz, 60), t = h ? h.t : 60, v = look(x, oy, z, dx, dy, dz, t + 8), type = h?.box ? h.box[6] : h ? 'ground' : 'sky'; n++;
      const g = by[type] ||= { shots: 0, air: 0, through: 0 }; g.shots++;
      if (h?.box && !near(x + dx * t, oy + dy * t, z + dz * t)) { g.air++; air++; const b = h.box, s = spots[b.slice(0, 6).map((q) => +q.toFixed(2)).join(' ') + ' ' + type] ||= [0, 0, 0]; s[0]++; s[1] += Math.min(8, v - t); if (s[0] === 1) s[2] = [x + dx * t, oy + dy * t, z + dz * t].map((w) => w.toFixed(1)).join(' '); }
      if (t - v > .25) { g.through++; through++; const o = hit.o, name = (o.name || o.parent?.name || '?') + ' / ' + [].concat(o.material)[0].name, q = thru[name] ||= { n: 0, at: '' }; q.n++; if (rnd() < 1 / q.n) q.at = [x + dx * v, oy + dy * v, z + dz * v].map((w) => w.toFixed(1)).join(' '); } }
  }
  return { n, air, through, by, thru, spots };
}));
const top = (o, f) => Object.entries(o).sort((a, b) => f(b[1]) - f(a[1])).slice(0, +(process.argv[3] ?? 25));
console.log(`${id}: ${r.n} shots, ${(r.air / r.n * 100).toFixed(1)} % end in the air, ${(r.through / r.n * 100).toFixed(1)} % go through something drawn`); console.table(r.by);
console.log('air at:'); for (const [k, v] of top(r.spots, (v) => v[0])) console.log(' ', String(v[0]).padStart(4), k, 'by', (v[1] / v[0]).toFixed(2), 'at', v[2]);
console.log('through:'); for (const [k, v] of top(r.thru, (v) => v.n)) console.log(' ', String(v.n).padStart(4), k, 'at', v.at);
process.exit(0);
