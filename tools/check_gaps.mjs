// How far is what one sees from where one stops? node tools/check_gaps.mjs [factory|port] [metres that count as a gap, 0.12]
// A player is stood against every side of every collision box, wherever there is room, and looks at it from four heights: the drawn
// surface must be right there. "air": one stops before something drawn deeper in or not at all; "into": what is drawn sticks out past the box.
import { withDrawn } from './drawn.mjs';

const id = process.argv[2] || 'factory', LIMIT = +(process.argv[3] ?? .12);
const found = await withDrawn(id, {}, (p) => p.evaluate((LIMIT) => {
    const { map, tris, PLAYER, physics: { bodyCollides, groundUnder } } = window.drawn, B = map.boxes, R = PLAYER.radius, look = (x, y, z, dx, dz) => window.drawn.look(x, y, z, dx, 0, dz, 1.6);
    const out = [];
    B.forEach((b, i) => {
      const s = { i, type: b[6], box: b.slice(0, 6).map((v) => +v.toFixed(2)), n: 0, air: 0, into: 0, worst: 0, deep: 0, at: null, sides: {} };
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const side = s.sides[(dx ? 'x' : 'z') + (dx + dz > 0 ? '-' : '+')] = []; const from = dx ? b[2] : b[0], to = dx ? b[5] : b[3], n = Math.min(24, Math.max(1, Math.round((to - from) / .4)));
        for (let k = 0; k < n; k++) {
          const u = from + (to - from) * (k + .5) / n, x = dx ? (dx > 0 ? b[0] : b[3]) - dx * (R + .005) : u, z = dz ? (dz > 0 ? b[2] : b[5]) - dz * (R + .005) : u;
          if (Math.abs(x) > map.half - R || Math.abs(z) > map.half - R) continue;
          const g = groundUnder(B, x, Math.max(b[1], map.floor) + .3, z); if (bodyCollides(B, x, g + .006, z, PLAYER.height - .012)) continue;
          for (const h of [.35, .8, 1.2, 1.62]) { const y = g + h; if (y < b[1] + .03 || y > b[4] - .03) continue;
            const gap = look(x, y, z, dx, dz) - R; s.n++; side.push(gap); if (gap > LIMIT) s.air++; if (gap < -LIMIT) s.into++; if (gap > s.worst) { s.worst = gap; s.at = [x, y, z, dx, dz].map((v) => +v.toFixed(2)); } s.deep = Math.min(s.deep, gap); } } }
      for (const k in s.sides) { const l = s.sides[k].sort((p, q) => p - q); if (l.length) s.sides[k] = +l[l.length >> 1].toFixed(2); else delete s.sides[k]; }
      if (s.air || s.into) out.push(s);
    });
    return { tris, out };
  }, LIMIT));
const by = {}; for (const s of found.out) { const g = by[s.type] ||= { boxes: 0, looks: 0, air: 0, into: 0 }; g.boxes++; g.looks += s.n; g.air += s.air; g.into += s.into; }
console.log(`${id}: ${found.tris} triangles`); console.table(by);
for (const s of found.out.sort((a, b) => b.air + b.into - a.air - a.into).slice(0, +(process.argv[4] ?? 40))) console.log(s.type.padEnd(14), s.box.join(' ').padEnd(44), `air ${s.air}/${s.n}`, `up to ${s.worst.toFixed(2)}`, `into ${s.into}`, `${s.deep.toFixed(2)}`, 'middle', JSON.stringify(s.sides).replace(/"/g, ''), 'at', s.at?.join(' '));
process.exit(0);
