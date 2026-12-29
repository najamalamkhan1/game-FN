// How far is what one sees from where one stops? node tools/check_gaps.mjs [factory|port] [metres that count as a gap, 0.12]
// A player is stood against every side of every collision box, wherever there is room, and looks at it from four heights: the drawn
// surface must be right there. "air": one stops before something drawn deeper in or not at all; "into": what is drawn sticks out past the box.
// (starts a server of its own and Chrome without a window, as shots.mjs does; about 40 s)
import { spawn } from 'node:child_process';
import { chromium } from '../../Industrial-District/test/node_modules/playwright-core/index.mjs';

const id = process.argv[2] || 'factory', LIMIT = +(process.argv[3] ?? .12), PORT = id === 'port' ? 39178 : 39177;
const server = spawn(process.execPath, ['server/index.js'], { env: { ...process.env, PORT, FIRELINE_HOST: '127.0.0.1' }, stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((r) => server.stdout.once('data', r));
const browser = await chromium.launch({ channel: 'chrome', headless: true });
try {
  const p = await browser.newPage({ viewport: { width: 640, height: 360 } });
  await p.goto(`http://127.0.0.1:${PORT}/?nolock=1${id === 'factory' ? '' : '&map=' + id}`);
  await p.waitForFunction(() => window.__game && !document.getElementById('btnPlay').disabled, null, { timeout: 120e3 });
  const found = await p.evaluate(async ({ id, LIMIT }) => {
    const THREE = await import('three'), { loadMap } = await import('/shared/maps.js'), { bodyCollides, groundUnder } = await import('/shared/physics.js'), { PLAYER } = await import('/shared/weapons.js');
    const map = await loadMap(id), B = map.boxes, R = PLAYER.radius;
    // every triangle that is drawn, in squares of 1 m
    const cells = new Map(), put = (t) => { const [a, b, c] = t; for (let x = Math.floor(Math.min(a.x, b.x, c.x)); x <= Math.max(a.x, b.x, c.x); x++) for (let z = Math.floor(Math.min(a.z, b.z, c.z)); z <= Math.max(a.z, b.z, c.z); z++) { const k = x * 1000 + z; let l = cells.get(k); if (!l) cells.set(k, l = []); l.push(t); } };
    let tris = 0; const H = map.half + 2, M = new THREE.Matrix4(), scene = window.__scene; scene.updateMatrixWorld(true);
    scene.traverse((o) => {
      if (!o.isMesh || o.isSkinnedMesh || !o.geometry.attributes.position || (Array.isArray(o.material) ? o.material[0] : o.material).visible === false) return;
      for (let q = o; q; q = q.parent) if (!q.visible && !q.userData.unseen) return;
      const pos = o.geometry.attributes.position, ix = o.geometry.index, n = Math.min(ix ? ix.count : pos.count, o.geometry.drawRange.start + o.geometry.drawRange.count);
      for (let i = 0; i < (o.isInstancedMesh ? o.count : 1); i++) {
        if (o.isInstancedMesh) { o.getMatrixAt(i, M); M.premultiply(o.matrixWorld); } else M.copy(o.matrixWorld);
        const P = []; for (let v = 0; v < pos.count; v++) P.push(new THREE.Vector3().fromBufferAttribute(pos, v).applyMatrix4(M));
        for (let f = o.geometry.drawRange.start; f + 2 < n; f += 3) { const t = [0, 1, 2].map((j) => P[ix ? ix.getX(f + j) : f + j]); if (t.some((v) => Math.abs(v.x) > H || Math.abs(v.z) > H)) continue; t.o = o; put(t); tris++; }
      }
    });
    const ray = new THREE.Ray(), hit = new THREE.Vector3(), FAR = 1.6;
    const look = (x, y, z, dx, dz) => { ray.origin.set(x, y, z); ray.direction.set(dx, 0, dz); let best = FAR; const seen = new Set();
      for (let s = 0; s <= FAR; s += .4) { const k = Math.floor(x + dx * s) * 1000 + Math.floor(z + dz * s); if (seen.has(k)) continue; seen.add(k); for (const [a, b, c] of cells.get(k) || []) if (ray.intersectTriangle(a, b, c, false, hit)) best = Math.min(best, hit.distanceTo(ray.origin)); }
      return best; };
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
  }, { id, LIMIT });
  const by = {}; for (const s of found.out) { const g = by[s.type] ||= { boxes: 0, looks: 0, air: 0, into: 0 }; g.boxes++; g.looks += s.n; g.air += s.air; g.into += s.into; }
  console.log(`${id}: ${found.tris} triangles`); console.table(by);
  for (const s of found.out.sort((a, b) => b.air + b.into - a.air - a.into).slice(0, +(process.argv[4] ?? 40))) console.log(s.type.padEnd(14), s.box.join(' ').padEnd(44), `air ${s.air}/${s.n}`, `up to ${s.worst.toFixed(2)}`, `into ${s.into}`, `${s.deep.toFixed(2)}`, 'middle', JSON.stringify(s.sides).replace(/"/g, ''), 'at', s.at?.join(' '));
} finally { await browser.close(); server.kill(); }
process.exit(0);
