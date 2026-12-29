// Ground-level navigation grid + A* for bots, one per map. Bots stay on the ground floor.
// map.bots.closed: [x0, z0, x1, z1] areas they keep out of although no box stands there (stairs down).

const CELL = 1;
const INFLATE = 0.45;

const made = new Map(); // map id -> its grid, shared by all rooms on that map
export function navOf(map) { if (!made.has(map.id)) made.set(map.id, makeNav(map)); return made.get(map.id); }

function makeNav(map) {
  const MAP_BOXES = map.boxes, MAP_HALF = map.half, shut = map.bots.closed || [];
  const N = Math.ceil((MAP_HALF * 2) / CELL);
  const blocked = new Uint8Array(N * N);

  for (let gz = 0; gz < N; gz++) {
    for (let gx = 0; gx < N; gx++) {
      const x0 = -MAP_HALF + gx * CELL - INFLATE, x1 = x0 + CELL + INFLATE * 2;
      const z0 = -MAP_HALF + gz * CELL - INFLATE, z1 = z0 + CELL + INFLATE * 2;
      if (shut.some((c) => x1 > c[0] && x0 < c[2] && z1 > c[1] && z0 < c[3])) { blocked[gz * N + gx] = 1; continue; }
      for (const b of MAP_BOXES) {
        if (b[1] > 1.7 || b[4] < 0.48) continue; // overhead, flat, or low enough to step on (a drum lying on its side)
        if (x1 > b[0] && x0 < b[3] && z1 > b[2] && z0 < b[5]) { blocked[gz * N + gx] = 1; break; }
      }
    }
  }

  function toCell(x, z) {
    const gx = Math.max(0, Math.min(N - 1, Math.floor((x + MAP_HALF) / CELL)));
    const gz = Math.max(0, Math.min(N - 1, Math.floor((z + MAP_HALF) / CELL)));
    return [gx, gz];
  }
  function center(gx, gz) {
    return [-MAP_HALF + (gx + 0.5) * CELL, -MAP_HALF + (gz + 0.5) * CELL];
  }
  function isWalkable(x, z) {
    const [gx, gz] = toCell(x, z);
    return !blocked[gz * N + gx];
  }
  function nearestOpen(gx, gz) {
    if (!blocked[gz * N + gx]) return [gx, gz];
    for (let r = 1; r < 6; r++) {
      for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) {
        const x = gx + dx, z = gz + dz;
        if (x >= 0 && z >= 0 && x < N && z < N && !blocked[z * N + x]) return [x, z];
      }
    }
    return null;
  }

  function randomOpenPoint(rng = Math.random, region) {
    for (let i = 0; i < 200; i++) {
      let x, z;
      if (region) { x = region[0] + rng() * (region[2] - region[0]); z = region[1] + rng() * (region[3] - region[1]); }
      else { x = (rng() * 2 - 1) * (MAP_HALF - 4); z = (rng() * 2 - 1) * (MAP_HALF - 4); }
      if (isWalkable(x, z)) return [x, z];
    }
    return [0, 4-MAP_HALF];
  }

  // Binary-heap A* on 8-connected grid. Returns list of [x,z] world waypoints (simplified) or null.
  const gScore = new Float32Array(N * N);
  const came = new Int32Array(N * N);
  const stamp = new Uint32Array(N * N);
  const closed = new Uint32Array(N * N);
  let curStamp = 1;

  function findPath(sx, sz, tx, tz) {
    let s = toCell(sx, sz), t = toCell(tx, tz);
    s = nearestOpen(s[0], s[1]); t = nearestOpen(t[0], t[1]);
    if (!s || !t) return null;
    curStamp++;
    const start = s[1] * N + s[0], goal = t[1] * N + t[0];
    const heap = []; // [f, idx]
    const push = (f, i) => {
      heap.push([f, i]);
      let c = heap.length - 1;
      while (c > 0) { const p = (c - 1) >> 1; if (heap[p][0] <= heap[c][0]) break; [heap[p], heap[c]] = [heap[c], heap[p]]; c = p; }
    };
    const pop = () => {
      const top = heap[0], last = heap.pop();
      if (heap.length) {
        heap[0] = last; let c = 0;
        for (;;) {
          const l = c * 2 + 1, r = l + 1; let m = c;
          if (l < heap.length && heap[l][0] < heap[m][0]) m = l;
          if (r < heap.length && heap[r][0] < heap[m][0]) m = r;
          if (m === c) break; [heap[m], heap[c]] = [heap[c], heap[m]]; c = m;
        }
      }
      return top;
    };
    const h = (i) => { const x = i % N, z = (i / N) | 0; const dx = Math.abs(x - t[0]), dz = Math.abs(z - t[1]); return Math.max(dx, dz) + 0.414 * Math.min(dx, dz); };
    stamp[start] = curStamp; gScore[start] = 0; came[start] = -1;
    push(h(start), start);
    let iter = 0;
    while (heap.length && iter++ < 30000) {
      const [, cur] = pop();
      if (cur === goal) break;
      if (closed[cur] === curStamp) continue;
      closed[cur] = curStamp;
      const cx = cur % N, cz = (cur / N) | 0;
      for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dz) continue;
        const nx = cx + dx, nz = cz + dz;
        if (nx < 0 || nz < 0 || nx >= N || nz >= N) continue;
        const ni = nz * N + nx;
        if (blocked[ni]) continue;
        if (dx && dz && (blocked[cz * N + nx] || blocked[nz * N + cx])) continue; // no corner cutting
        const g = gScore[cur] + (dx && dz ? 1.414 : 1);
        if (stamp[ni] !== curStamp || g < gScore[ni]) {
          stamp[ni] = curStamp; gScore[ni] = g; came[ni] = cur;
          push(g + h(ni), ni);
        }
      }
    }
    if (stamp[goal] !== curStamp) return null;
    const cells = [];
    for (let i = goal; i !== -1; i = came[i]) cells.push(i);
    cells.reverse();
    // keep every cell to avoid cutting through corners, as world points
    const pts = [];
    for (let k = 1; k < cells.length-1; k++) { const i = cells[k]; pts.push(center(i % N, (i / N) | 0)); }
    const last = cells[cells.length - 1];
    pts.push(center(last % N, (last / N) | 0));
    return pts;
  }

  return { findPath, randomOpenPoint, isWalkable };
}
