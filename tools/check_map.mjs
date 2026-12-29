// Is a map fit to play? Before it is dressed, and after every change of its boxes.   node tools/check_map.mjs <id> [seconds of bots, 20]
// Spawns free and connected, no pockets, both teams the same way, how far one sees, no view from spawn to spawn, bots that get about.
import { MAPS, loadMap } from '../shared/maps.js';
import { navOf } from '../server/nav.js';
import { Room } from '../server/room.js';
import { bodyCollides, raycastMap, hasLineOfSight, makeBody, stepBody } from '../shared/physics.js';
const id = process.argv[2] || 'factory', map = await loadMap(id), nav = navOf(map), B = map.boxes, H = map.half; let bad = 0;
const say = (ok, what, more = '') => { if (!ok) bad++; console.log(ok ? 'ok ' : 'BAD', what, more); };
const len = (p, a) => { if (!p) return Infinity; let d = 0, q = a; for (const r of p) { d += Math.hypot(r[0] - q[0], r[1] - q[1]); q = r; } return d; };
const { A, B: Bs, FFA } = map.spawns, all = [...A, ...Bs, ...FFA];
const stuck = all.filter(([x, z]) => [-.5, .5].some((i) => [-.5, .5].some((j) => bodyCollides(B, x + i, 0, z + j, 1.85))));
say(!stuck.length, `${all.length} spawns free`, JSON.stringify(stuck));
// ground reached on foot from the first spawn
const key = (x, z) => x * 1000 + z, seen = new Set(), open = []; for (let x = -H + .5; x < H; x++) for (let z = -H + .5; z < H; z++) if (nav.isWalkable(x, z)) open.push([x, z]);
const at0 = open.reduce((m, p) => (Math.hypot(p[0] - A[0][0], p[1] - A[0][1]) < Math.hypot(m[0] - A[0][0], m[1] - A[0][1]) ? p : m)), todo = [at0]; seen.add(key(...at0));
while (todo.length) { const [x, z] = todo.pop(); for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (nav.isWalkable(x + a, z + b) && Math.abs(x + a) < H && Math.abs(z + b) < H && !seen.has(key(x + a, z + b))) { seen.add(key(x + a, z + b)); todo.push([x + a, z + b]); } }
const lost = open.filter((p) => !seen.has(key(...p))); console.log('   open ground', open.length, 'm2 of', (2 * H) ** 2, '; not reached by bots', lost.length, JSON.stringify(lost.slice(0, 8)));
const off = all.filter(([x, z]) => !nav.findPath(x, z, ...A[0])); say(!off.length, 'every spawn connected', JSON.stringify(off));
open.splice(0, open.length, ...open.filter((p) => seen.has(key(...p)))); // from here on only ground one can get to
const ways = A.flatMap((a) => Bs.map((b) => len(nav.findPath(...a, ...b), a))).sort((a, b) => a - b); say(ways.at(-1) < Infinity, 'spawn to spawn', `${ways[0].toFixed(0)} to ${ways.at(-1).toFixed(0)} m`);
const mid = open.filter((p, i) => i % 23 === 0), near = (S) => mid.map((m) => Math.min(...S.filter((p, i) => i % 3 === 0).map((s) => len(nav.findPath(...s, ...m), s)))), nA = near(A), nB = near(Bs), sum = (v) => v.reduce((a, b) => a + b, 0) / v.length;
const box = (b, s) => [b[0], b[1], s > 0 ? b[2] : -b[5], b[3], b[4], s > 0 ? b[5] : -b[2]].map((v) => Math.round(v * 1000) || 0).join() + b[6], had = new Set(B.map((b) => box(b, 1)));
console.log('   boxes', B.length, '; without a mirror image on the other side', B.filter((b) => !had.has(box(b, -1))).length);
say(Math.abs(sum(nA) - sum(nB)) < 5, 'both teams have as far to go', `${sum(nA).toFixed(1)} and ${sum(nB).toFixed(1)} m on average`);
let s = 7; const rnd = () => (s = s * 16807 % 2147483647) / 2147483647, L = [];
for (let i = 0; i < 6000; i++) { const p = open[Math.floor(rnd() * open.length)], a = rnd() * 6.2832, h = raycastMap(B, p[0], 1.62, p[1], Math.sin(a), 0, Math.cos(a), 300); L.push([h ? h.t : 300, p, a]); }
L.sort((a, b) => a[0] - b[0]); const far = L.at(-1); console.log(`   one sees ${L[3000][0].toFixed(1)} m (half of all looks), ${L[5400][0].toFixed(1)} m (one in ten), ${L[5940][0].toFixed(1)} m (one in a hundred), at most ${far[0].toFixed(0)} m from ${far[1]} towards ${(far[2] * 57.3).toFixed(0)} deg`);
const view = A.flatMap((a) => Bs.map((b) => [a, b])).filter(([a, b]) => hasLineOfSight(B, a[0], 1.62, a[1], b[0], 1.4, b[1])); say(!view.length, 'no view from spawn to spawn', JSON.stringify(view.slice(0, 4)));
// someone who comes in at the side: how many of a team's spawns does one place see at once?
const most = [A, Bs].map((S) => open.reduce((m, p) => { const n = S.filter((q) => hasLineOfSight(B, p[0], 1.62, p[1], q[0], 1.4, q[1])).length; return n > m[0] ? [n, p] : m; }, [0]));
console.log('   one place sees at most', most.map((m) => `${m[0]} of ${A.length} spawns (from ${m[1]})`).join(', '));
// nobody gets out: people running and jumping about from everywhere
let out = 0, top = 0; for (let k = 0; k < 160; k++) { const p = open[Math.floor(rnd() * open.length)], b = makeBody(p[0], 0, p[1]); let a = rnd() * 7; for (let i = 0; i < 900; i++) { if (i % 45 === 0) a = rnd() * 7; stepBody(b, { mx: Math.sin(a), mz: Math.cos(a), jump: true, speedMult: 1 }, 1 / 60, B); top = Math.max(top, b.onGround ? b.y : 0); } if (Math.abs(b.x) > H || Math.abs(b.z) > H || (map.bots.closed || []).some((c) => c[1] <= -H && c[3] >= H && b.x > c[0] && b.x < c[2])) out++; }
say(!out, 'nobody jumps out', `highest place reached by chance ${top.toFixed(1)} m`);
const T = +(process.argv[3] ?? 20); if (T) { const rooms = ['tdm', 'ffa'].map((mode) => { const r = new Room({ code: mode, map, mode, isPrivate: true, botCount: 9 }); r.addHuman({ id: 'h' + mode, name: 'x', ws: { readyState: 1, send() {} } }); return { r, was: new Map(), still: new Map(), heat: new Map() }; });
  await new Promise((done) => { const iv = setInterval(() => { for (const q of rooms) for (const p of q.r.players.values()) if (p.bot && p.alive) { const o = q.was.get(p.id); q.was.set(p.id, [p.body.x, p.body.z]); if (o && Math.hypot(p.body.x - o[0], p.body.z - o[1]) < .3) q.still.set(p.id, (q.still.get(p.id) || 0) + .5); const c = p.body.x < -22 ? 'warehouse/west' : p.body.x < 18 ? 'yard/middle' : 'quay/east'; q.heat.set(c, (q.heat.get(c) || 0) + 1); } }, 500); setTimeout(() => { clearInterval(iv); done(); }, T * 1000); });
  for (const { r, still, heat } of rooms) { console.log('   bots', r.mode, 'kills', [...r.players.values()].reduce((a, p) => a + p.kills, 0), 'stood still at most', Math.max(0, ...still.values()), 's of', T, JSON.stringify(Object.fromEntries(heat))); r.destroy(); } }
console.log(bad ? `${bad} BAD` : `${MAPS[id].name}: fit to play`); process.exit(bad ? 1 : 0);
