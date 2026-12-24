// Where a player comes (back) into the match.
//
// Until the first kill of a match everyone starts at home: a team in its row (SPAWNS.A / SPAWNS.B of the map), free for all at
// SPAWNS.FFA. Which team gets which row changes from match to match (room.flip), so no team always has the better end of a map.
// After that the place follows the fight. All street-level ground that can be walked to from home is looked at, a place every
// few metres, and the best one is taken where no living enemy can see the newcomer: not near an enemy but not a long walk from
// the fight either, with the team mates, away from where one just died, from live grenades and from places used a moment ago.
import { bodyCollides, hasLineOfSight, raycastMap } from '../shared/physics.js';

const EVERY = 4;      // metres between two places
const NEAR = 18;      // an enemy closer than this is too close, seen or not
const LOOKS = 60;     // so many of the best places are checked for enemies' eyes

const made = new Map(); // map id -> { places, walls }, shared by all rooms on that map
export function prepareSpawns(map, nav) { // with the first room of a map, so that no spawn has to wait for it
  if (made.has(map.id)) return;
  const H = map.half, start = map.spawns.A.find((s) => nav.isWalkable(...s)), n = H * 2, seen = new Uint8Array(n * n), todo = [], places = [];
  const go = (gx, gz) => { if (gx < 0 || gz < 0 || gx >= n || gz >= n || seen[gz * n + gx] || !nav.isWalkable(gx - H + 0.5, gz - H + 0.5)) return; seen[gz * n + gx] = 1; todo.push([gx, gz]); };
  go(Math.floor(start[0] + H), Math.floor(start[1] + H));
  while (todo.length) { const [gx, gz] = todo.pop(); go(gx + 1, gz); go(gx - 1, gz); go(gx, gz + 1); go(gx, gz - 1); }
  for (let cz = 0; cz < n; cz += EVERY) for (let cx = 0; cx < n; cx += EVERY) { // the freest spot of each square
    let best = null, room = 0;
    for (let gz = cz; gz < Math.min(n, cz + EVERY); gz++) for (let gx = cx; gx < Math.min(n, cx + EVERY); gx++) {
      if (!seen[gz * n + gx]) continue;
      const x = gx - H + 0.5, z = gz - H + 0.5;
      let free = 1; for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]]) if (nav.isWalkable(x + a, z + b)) free++;
      if (free > room && ![-0.5, 0.5].some((i) => [-0.5, 0.5].some((j) => bodyCollides(map.boxes, x + i, 0, z + j, 1.85)))) { room = free; best = [x, z]; }
    }
    if (best && room >= 6) places.push(best);
  }
  // what can stand between two people's eyes on the street, the largest first: most looks end at one of those
  const size = (b) => (b[4] - b[1]) * Math.max(b[3] - b[0], b[5] - b[2]);
  made.set(map.id, { places, walls: map.boxes.filter((b) => b[4] > 1.35).sort((a, b) => size(b) - size(a)) });
}

export function sees(map, walls, q, [x, z]) {
  const y = q.body.y + 1.6;
  if (q.body.y < -0.1) return hasLineOfSight(map.boxes, q.body.x, y, q.body.z, x, 1.4, z);
  return !walls.some((b) => between(b, q.body.x, y, q.body.z, x, 1.4, z));
}
// does box b cut the line between two points? (rayBox of physics.js says the same, but makes two lists per box: too slow for so many)
function between(b, ax, ay, az, bx, by, bz) {
  if ((ax < b[0] && bx < b[0]) || (ax > b[3] && bx > b[3]) || (az < b[2] && bz < b[2]) || (az > b[5] && bz > b[5]) || (ay < b[1] && by < b[1]) || (ay > b[4] && by > b[4])) return false;
  let from = 0, to = 1;
  const dx = bx - ax, dy = by - ay, dz = bz - az;
  if (dx) { const p = (b[0] - ax) / dx, q = (b[3] - ax) / dx; from = Math.max(from, Math.min(p, q)); to = Math.min(to, Math.max(p, q)); }
  if (dy) { const p = (b[1] - ay) / dy, q = (b[4] - ay) / dy; from = Math.max(from, Math.min(p, q)); to = Math.min(to, Math.max(p, q)); }
  if (dz) { const p = (b[2] - az) / dz, q = (b[5] - az) / dz; from = Math.max(from, Math.min(p, q)); to = Math.min(to, Math.max(p, q)); }
  return from <= to;
}

const foesOf = (room, p) => [...room.players.values()].filter((q) => q !== p && q.alive && (room.mode === 'ffa' || q.team !== p.team));
const away = (q, s) => Math.hypot(q.body.x - s[0], q.body.z - s[1], Math.min(0, q.body.y) * 2); // the station is farther than it looks

// the row the team starts from: -1 or 1, the sign of z
export const homeSide = (room, team) => ((team === 'A') !== !!room.flip ? -1 : 1);

function atHome(room, p, foes) {
  const { A, B, FFA } = room.map.spawns, list = room.mode === 'ffa' ? FFA : homeSide(room, p.team) < 0 ? A : B;
  let best = list[0], bestScore = -Infinity;
  for (const s of list) {
    const crowded = [...room.players.values()].some((q) => q !== p && q.alive && away(q, s) < 3); // never on top of anyone
    const score = Math.min(200, ...foes.map((q) => away(q, s))) + Math.random() * 6 - (crowded ? 1000 : 0);
    if (score > bestScore) { bestScore = score; best = s; }
  }
  return best;
}

export function chooseSpawn(room, p, t) {
  const foes = foesOf(room, p);
  if (!room.fought || !foes.length) return atHome(room, p, foes);
  const mates = room.mode === 'ffa' ? [] : [...room.players.values()].filter((q) => q !== p && q.alive && q.team === p.team);
  room.used = (room.used || []).filter((u) => t - u.t < 8);
  const { places, walls } = made.get(room.map.id), rated = [];
  for (const s of places) {
    let score = Math.random() * 8;
    const foe = Math.min(...foes.map((q) => away(q, s)));
    if (foe < NEAR) score -= 200 - foe; else if (foe < 28) score -= (28 - foe) * 2; else if (foe > 45) score -= (foe - 45) * 1.5;
    if (mates.length) { const d = Math.min(...mates.map((q) => away(q, s))); if (d > 20) score -= Math.min(40, d - 20); }
    if ([...room.players.values()].some((q) => q !== p && q.alive && away(q, s) < 3)) score -= 1000;
    if (p.diedAt) { const d = Math.hypot(p.diedAt[0] - s[0], p.diedAt[1] - s[1]); if (d < 25) score -= (25 - d) * 2; }
    for (const u of room.used) if (Math.hypot(u.x - s[0], u.z - s[1]) < 6) score -= u.team === p.team && room.mode === 'tdm' ? 10 : 40;
    for (const n of room.nades) if (n.kind !== 'smoke' && Math.hypot(n.x - s[0], n.z - s[1]) < 10) score -= 300;
    rated.push([score, s]);
  }
  rated.sort((a, b) => b[0] - a[0]);
  let best = null, bestScore = -Infinity;
  for (const [score, s] of rated.slice(0, LOOKS)) {
    if (score <= bestScore) break;
    const left = foes.some((q) => sees(room.map, walls, q, s)) ? score - 120 : score;
    if (left > bestScore) { bestScore = left; best = s; }
  }
  if (!best) return atHome(room, p, foes);
  room.used.push({ x: best[0], z: best[1], t, team: p.team });
  return best;
}

// Look where there is room to go, rather towards the middle of the map, never at a wall.
export function lookFrom(map, [x, z]) {
  let best = 0, bestScore = -1;
  for (let i = 0; i < 16; i++) {
    const yaw = i * Math.PI / 8, dx = -Math.sin(yaw), dz = -Math.cos(yaw), hit = raycastMap(map.boxes, x, 1.4, z, dx, 0, dz, 25);
    const middle = -(dx * x + dz * z) / (Math.hypot(x, z) || 1);
    const score = (hit ? hit.t : 25) * (1 + 0.5 * middle);
    if (score > bestScore) { bestScore = score; best = yaw; }
  }
  return best;
}
