// Checks public/js/unseen.js (what is not sent to the graphics card because it cannot be seen). Run it after a change of
// collision, of the factory, the hall or the metro stairs, and for every new map.
//   node tools/mapv2/check_unseen.mjs   -> 1. each SOLID wall looked at squarely from both sides: is it solid as drawn?
//                                          2. the picture with and without the cut from random places for 45 s: does a pixel differ?
//   SEED=5 other places. Ends with exit code 1 if something is wrong. A wall with holes: take it out of SOLID.
import { chromium } from '../../../Industrial-District/test/node_modules/playwright-core/index.mjs';
process.env.FIRELINE_HOST = '127.0.0.1'; process.env.PORT = '39179';
await import('../../server/index.js');
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=d3d11'] });
const p = await browser.newPage({ viewport: { width: 800, height: 450 } });
p.on('pageerror', (e) => console.log('page error', e.message));
await p.route('**/js/main.js', (r) => r.fulfill({ contentType: 'application/javascript', body: `
import * as THREE from 'three'; import { buildWorld } from './world.js'; import { COVER } from './unseen.js'; import { LEVELS } from './perf.js'; import { MAP_BOXES } from '/shared/map.js';
const W = 800, H = 450, scene = new THREE.Scene(), renderer = new THREE.WebGLRenderer(), camera = new THREE.PerspectiveCamera(78, W / H, .14, 510), rt = new THREE.WebGLRenderTarget(W, H), A = new Uint8Array(W * H * 4), B = new Uint8Array(W * H * 4);
renderer.setSize(W, H); renderer.toneMapping = THREE.NeutralToneMapping; renderer.shadowMap.enabled = true; renderer.shadowMap.autoUpdate = false; renderer.localClippingEnabled = true; document.body.replaceChildren(renderer.domElement);
window.__tube = 1; // the failing lamp in the metro held on
for (const l of Object.values(LEVELS)) l.pieces = 1e9; // far crumbs are left out on purpose: not a mistake to find here
const world = buildWorld(scene, renderer), rest = () => new Promise((r) => setTimeout(r));
const shot = (buf, cam) => { renderer.setRenderTarget(rt); renderer.clear(); renderer.render(scene, cam); renderer.readRenderTargetPixels(rt, 0, 0, W, H, buf); renderer.setRenderTarget(null); };
const all = () => { for (const q of world.unseen.sets) { q.o.instanceMatrix.array.set(q.mat); q.o.instanceMatrix.needsUpdate = true; if (q.col) { q.o.instanceColor.array.set(q.col); q.o.instanceColor.needsUpdate = true; } q.o.count = q.n; q.was.fill(1); } };
window.start = async () => { await world.ready; world.update(new THREE.Vector3(0, 1.7, 0)); renderer.shadowMap.needsUpdate = true; shot(A, camera); };
window.walls = async () => { const out = [], off = [], bg = scene.background; scene.background = null; renderer.setClearColor(0, 0); all();
  scene.traverse((o) => { if (o.isMesh && o.visible && [].concat(o.material).every((m) => m.transparent)) { o.visible = false; off.push(o); } });
  for (const c of COVER) { const t = c[3] - c[0] < c[5] - c[2] ? 0 : 2, L = c[5 - t] - c[2 - t], y0 = c[1] + .1, y1 = c[4], D = (c[t + 3] - c[t]) / 2 + .35, mid = [(c[0] + c[3]) / 2, (y0 + y1) / 2, (c[2] + c[5]) / 2]; let holes = 0;
    for (const side of [1, -1]) { const o = new THREE.OrthographicCamera(-L / 2, L / 2, (y1 - y0) / 2, (y0 - y1) / 2, 0, 2 * D); o.position.set(...mid); o.position.setComponent(t, mid[t] + side * D); o.lookAt(...mid); o.updateMatrixWorld(); shot(A, o); for (let i = 3; i < A.length; i += 4) if (!A[i]) holes++; }
    out.push([mid[0].toFixed(1) + ', ' + mid[2].toFixed(1), holes]); await rest(); }
  for (const o of off) o.visible = true; scene.background = bg; return out; };
window.places = async (seed, ms) => { const u = world.unseen, rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, solid = (x, y, z) => MAP_BOXES.some((b) => x > b[0] - .25 && x < b[3] + .25 && y > b[1] - .2 && y < b[4] + .1 && z > b[2] - .25 && z < b[5] + .25), bad = [], end = performance.now() + ms; let n = 0;
  while (performance.now() < end) { let x, y, z; const kind = n % 4;
    if (kind === 1) { x = 4.6 + rnd() * 3.6; z = (rnd() - .5) * 42; y = -3.4; } else if (kind === 3) { const k = 21 + rnd() * 13; x = 4.6 + rnd() * 2.8; z = (rnd() < .5 ? -1 : 1) * k; y = Math.min(0, -5 + (k - 22) * .5) + 1.6; }
    else do { x = (rnd() - .5) * 90; z = (rnd() - .5) * 90; y = rnd() < .5 ? 1.7 : 1 + rnd() * 6.5; } while (solid(x, y, z) || (x > 3 && x < 9 && Math.abs(z) > 20 && Math.abs(z) < 33));
    const yaw = rnd() * 6.283, pitch = (rnd() - .5) * .6; world.update(new THREE.Vector3(x, y, z));
    camera.rotation.set(pitch, yaw + .18, 0, 'YXZ'); camera.position.set(x + .2, y, z); u.hide(camera); u.show(); // first seen from a little to the side, as in play
    camera.rotation.set(pitch, yaw, 0, 'YXZ'); camera.position.set(x, y, z); u.hide(camera); shot(B, camera); shot(B, camera); u.show(); all(); shot(A, camera);
    let d = 0; for (let i = 0; i < A.length; i += 4) if (Math.abs(A[i] - B[i]) + Math.abs(A[i + 1] - B[i + 1]) + Math.abs(A[i + 2] - B[i + 2]) > 24) d++;
    if (d > 3) bad.push(d + ' pixels at ' + [x, y, z, yaw, pitch].map((v) => v.toFixed(2)).join(', ')); n++; await rest(); }
  return { n, bad }; };
window.booted = 1;` }));
await p.goto('http://127.0.0.1:39179/'); await p.waitForFunction(() => window.booted); await p.evaluate(() => window.start());
const walls = await p.evaluate(() => window.walls()), open = walls.filter((w) => w[1]);
console.log(`${walls.length} walls, ${open.length} with holes`); for (const [k, n] of open) console.log(`  [${k}] ${n} open pixels`);
const { n, bad } = await p.evaluate(([s, ms]) => window.places(s, ms), [+process.env.SEED || 7, 45000]);
console.log(`${n} places, ${bad.length} differ`); for (const b of bad) console.log('  ' + b);
await browser.close(); process.exit(open.length || bad.length || !walls.length || !n ? 1 : 0);
