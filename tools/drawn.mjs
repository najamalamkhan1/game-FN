// What a map draws, for the tools that compare it with what stops a player or a shot (check_gaps, bake_shots): opens the map in a Chrome
// without a window, on a server of its own, and puts window.drawn there: every triangle in squares of 1 m, look(), and the map itself.
import { spawn } from 'node:child_process';
import { chromium } from '../../Industrial-District/test/node_modules/playwright-core/index.mjs';

// job(page) gets the page; plain: without leaves, wire mesh and glass (a shot goes through those; marks on a surface lie on it anyway)
export async function withDrawn(id, { plain = false, port = 39180 } = {}, job) {
  const PORT = port + (id === 'port' ? 1 : 0);
  const server = spawn(process.execPath, ['server/index.js'], { env: { ...process.env, PORT, FIRELINE_HOST: '127.0.0.1' }, stdio: ['ignore', 'pipe', 'inherit'] });
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    await new Promise((r) => server.stdout.once('data', r));
    const p = await browser.newPage({ viewport: { width: 640, height: 360 } }); p.on('pageerror', (e) => console.log('page error', e.message));
    await p.goto(`http://127.0.0.1:${PORT}/?nolock=1${id === 'factory' ? '' : '&map=' + id}`);
    await p.waitForFunction(() => window.__game && !document.getElementById('btnPlay').disabled, null, { timeout: 120e3 });
    await p.evaluate(async ({ id, plain }) => {
      const THREE = await import('three'), { loadMap } = await import('/shared/maps.js'), physics = await import('/shared/physics.js'), { PLAYER } = await import('/shared/weapons.js'), map = await loadMap(id);
      const cells = new Map(), H = map.half + 2, M = new THREE.Matrix4(), scene = window.__scene; let tris = 0; scene.updateMatrixWorld(true);
      const put = (t) => { const [a, b, c] = t; for (let x = Math.floor(Math.max(-H, Math.min(a.x, b.x, c.x))); x <= Math.min(H, Math.max(a.x, b.x, c.x)); x++) for (let z = Math.floor(Math.max(-H, Math.min(a.z, b.z, c.z))); z <= Math.min(H, Math.max(a.z, b.z, c.z)); z++) { const k = x * 1000 + z; let l = cells.get(k); if (!l) cells.set(k, l = []); l.push(t); } };
      scene.traverse((o) => {
        if (!o.isMesh || o.isSkinnedMesh || !o.geometry.attributes.position) return;
        const m = [].concat(o.material)[0]; if (m.visible === false || (plain && (m.transparent || m.alphaTest > 0 || m.blending === THREE.MultiplyBlending))) return;
        for (let q = o; q; q = q.parent) if (!q.visible && !q.userData.unseen) return;
        const pos = o.geometry.attributes.position, ix = o.geometry.index, from = o.geometry.drawRange.start, n = Math.min(ix ? ix.count : pos.count, from + o.geometry.drawRange.count);
        for (let i = 0; i < (o.isInstancedMesh ? o.count : 1); i++) {
          if (o.isInstancedMesh) { o.getMatrixAt(i, M); M.premultiply(o.matrixWorld); } else M.copy(o.matrixWorld);
          const P = []; for (let v = 0; v < pos.count; v++) P.push(new THREE.Vector3().fromBufferAttribute(pos, v).applyMatrix4(M));
          for (let f = from; f + 2 < n; f += 3) { const t = [0, 1, 2].map((j) => P[ix ? ix.getX(f + j) : f + j]); if (['x', 'z'].some((q) => t.every((v) => v[q] > H) || t.every((v) => v[q] < -H))) continue; t.o = o; put(t); tris++; }
        }
      });
      // how far it is to the first thing drawn, at most far; hit.o: the mesh
      const ray = new THREE.Ray(), at = new THREE.Vector3(), hit = {};
      const look = (x, y, z, dx, dy, dz, far) => { ray.origin.set(x, y, z); ray.direction.set(dx, dy, dz); let best = far, last; hit.o = null;
        for (let s = 0; s <= best + .5; s += .2) { const k = Math.floor(x + dx * s) * 1000 + Math.floor(z + dz * s); if (k === last) continue; last = k;
          for (const t of cells.get(k) || []) if (ray.intersectTriangle(t[0], t[1], t[2], false, at)) { const d = at.distanceTo(ray.origin); if (d < best) { best = d; hit.o = t.o; } } }
        return best; };
      window.drawn = { THREE, map, physics, PLAYER, cells, tris, look, hit };
    }, { id, plain });
    return await job(p);
  } finally { await browser.close(); server.kill(); }
}
