// Real prop models fitted onto the map's collision boxes (shared/map.js stays the authority
// for collision; only what you see changes). Sources and licences: see credits.html.
//   Poly Haven (CC0): barrels, road barriers, covered car, generator, tyres, tanks, boxes...
//   Sketchfab (CC BY): shipping container, MAN TGX cab, dumpster, forklift, wood pallet
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { MAP_BOXES } from '/shared/map.js';

const FILES = ['container', 'truck', 'dumpster', 'forklift', 'pallet', 'concrete_road_barrier', 'Barrel_01', 'barrel_03',
  'portable_generator', 'old_tyre', 'propane_tank', 'power_box_01', 'utility_box_02', 'metal_trash_can', 'fire_hydrant',
  'cement_bag', 'plastic_crate_01', 'street_lamp_01'];

// solid containers are drawn as models; the thin walls of the open "hollow" containers stay boxes
export const isSolidContainer = (b) => b[6].startsWith("cont_") && b[3] - b[0] >= 2 && b[5] - b[2] >= 2 && b[4] - b[1] >= 2;
export const PALLET_STACKS = [[-3, 4], [12, 6], [16, -18], [20, 26], [-10, 29], [38, -12], [-32, 6], [2, 16]];
export const FORKLIFTS = [[12, 19, 1], [-18, -31, -1]];
const TINT = { cont_red: 0xd08a78, cont_blue: 0x8fa9d6, cont_green: 0xffffff, cont_orange: 0xe0a46a };

export async function addRealProps(scene) {
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  const T = {};
  await Promise.all(FILES.map(async (f) => {
    try {
      const g = await loader.loadAsync(`/models/props/${f}.glb`);
      if (f === 'dumpster') g.scene.traverse((o) => { if (/4Y/.test(o.name)) o.visible = false; }); // the file holds two
      if (f === 'metal_trash_can' || f === 'fire_hydrant') { // two variants side by side: keep the first
        const meshes = []; g.scene.traverse((o) => { if (o.isMesh) meshes.push(o); });
        g.scene.updateMatrixWorld(true);
        const xs = meshes.map((m) => new THREE.Box3().setFromObject(m).getCenter(new THREE.Vector3()).x);
        const mid = (Math.min(...xs) + Math.max(...xs)) / 2;
        meshes.forEach((m, i) => { if (xs[i] > mid) m.visible = false; });
      }
      g.scene.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
      T[f] = { scene: g.scene, box: visibleBox(g.scene) };
    } catch (e) { console.warn('prop failed', f, e); }
  }));
  const root = new THREE.Group(); root.name = 'realProps'; scene.add(root);

  // place a template so its visible box fills [x0..x1]x[y0..y1]x[z0..z1]; long axis follows the box
  function fit(name, x0, y0, z0, x1, y1, z1, { uniform = false, turn = 0, tint } = {}) {
    const t = T[name]; if (!t) return null;
    const o = t.scene.clone(true);
    if (tint !== undefined) o.traverse((m) => { if (m.isMesh) { m.material = m.material.clone(); m.material.color.multiply(new THREE.Color(tint)); } });
    const size = t.box.getSize(new THREE.Vector3()), c = t.box.getCenter(new THREE.Vector3());
    const W = x1 - x0, H = y1 - y0, D = z1 - z0;
    const modelLongX = size.x >= size.z, boxLongX = W >= D;
    const rot = (modelLongX === boxLongX ? 0 : Math.PI / 2) + turn;
    const swap = Math.abs(Math.sin(rot)) > 0.5;
    const sx = (swap ? D : W) / size.x, sz = (swap ? W : D) / size.z, sy = H / size.y;
    const s = uniform ? Math.min(sx, sy, sz) : null;
    const holder = new THREE.Group();
    o.position.set(-c.x, -t.box.min.y, -c.z);
    holder.add(o);
    holder.scale.set(s ?? sx, s ?? sy, s ?? sz);
    holder.rotation.y = rot;
    holder.position.set((x0 + x1) / 2, y0, (z0 + z1) / 2);
    root.add(holder);
    return holder;
  }
  const along = (b, n, fn) => { // split a box into n equal parts along its long axis
    const [x0, y0, z0, x1, y1, z1] = b, longX = x1 - x0 >= z1 - z0;
    for (let i = 0; i < n; i++) {
      const a = i / n, e = (i + 1) / n;
      if (longX) fn(x0 + (x1 - x0) * a, y0, z0, x0 + (x1 - x0) * e, y1, z1);
      else fn(x0, y0, z0 + (z1 - z0) * a, x1, y1, z0 + (z1 - z0) * e);
    }
  };

  let k = 0;
  for (const b of MAP_BOXES) {
    const [x0, y0, z0, x1, y1, z1, type] = b;
    const L = Math.max(x1 - x0, z1 - z0);
    if (isSolidContainer(b)) {
      along(b, L > 7 ? 2 : 1, (a, by, c, d, ey, f) => fit('container', a + 0.03, by, c + 0.03, d - 0.03, ey, f - 0.03, { tint: TINT[type], turn: (k++ % 2) * Math.PI }));
    } else if (type === 'drum') {
      fit(k++ % 3 ? 'Barrel_01' : 'barrel_03', x0, y0, z0, x1, y1, z1, { uniform: true, turn: k * 1.7 });
    } else if (type === 'barrier') {
      along(b, Math.max(1, Math.round(L / 1.55)), (a, by, c, d, ey, f) => fit('concrete_road_barrier', a, by, c, d, ey, f, { turn: (k++ % 2) * Math.PI }));
    } else if (type === 'bin') {
      fit('dumpster', x0, y0, z0, x1, y1, z1);
    } else if (type === 'truck_trailer' && z0 >= 0) {
      along([x0, 1.1, z0, x1, y1, z1], L > 7 ? 2 : 1, (a, by, c, d, ey, f) => fit('container', a + 0.04, by, c + 0.02, d - 0.04, ey, f - 0.02, { tint: 0xe0a46a }));
    } else if (type === 'truck_cab') {
      // the cab faces away from its trailer; its chassis tail runs under the trailer
      const front = z1 > 0 ? (Math.abs(z1) > Math.abs(z0) ? 1 : -1) : (Math.abs(z0) > Math.abs(z1) ? -1 : 1);
      const t = T.truck; if (!t) continue;
      const size = t.box.getSize(new THREE.Vector3()), s = (x1 - x0) / size.x;
      const o = t.scene.clone(true), holder = new THREE.Group();
      const c = t.box.getCenter(new THREE.Vector3());
      o.position.set(-c.x, -t.box.min.y, -t.box.max.z); // origin at the front bumper
      holder.add(o); holder.scale.setScalar(s);
      holder.rotation.y = front > 0 ? 0 : Math.PI;
      holder.position.set((x0 + x1) / 2, 0, front > 0 ? z1 : z0);
      root.add(holder);
    }
  }
  for (const [x, z, t] of FORKLIFTS) fit('forklift', x - 1.4, 0, z - 0.75, x + 1.4, 2.4, z + 0.75, { uniform: true, turn: t > 0 ? Math.PI : 0 });
  for (const [x, z] of PALLET_STACKS) for (let j = 0; j < 3; j++) fit('pallet', x - 0.64, j * 0.16, z - 0.54, x + 0.64, j * 0.16 + 0.15, z + 0.54, { turn: j * 0.08 });

  // small set dressing along the boundary walls (no collision: all knee-high or flat on the wall)
  const H = 45.6;
  const wallItems = [
    ['portable_generator', -40, -H, 0.82], ['portable_generator', 30, H, 0.82], ['portable_generator', H, -28, 0.82],
    ['propane_tank', -36, -H, 0.55], ['propane_tank', -35.5, -H, 0.55], ['propane_tank', 24, H, 0.55], ['propane_tank', H, 12, 0.55],
    ['old_tyre', -H, 30, 0.6], ['old_tyre', 14, -H, 0.6], ['old_tyre', 40, H, 0.6],
    ['metal_trash_can', -20, H, 0.91], ['metal_trash_can', 34, -H, 0.91], ['metal_trash_can', H, 32, 0.91],
    ['fire_hydrant', -6, -H, 0.8], ['fire_hydrant', 18, H, 0.8],
    ['cement_bag', -28, H, 0.18], ['cement_bag', -27.4, H, 0.18], ['cement_bag', H, -6, 0.18],
    ['plastic_crate_01', 8, -H, 0.26], ['plastic_crate_01', 8.4, -H, 0.26], ['plastic_crate_01', -H, -36, 0.26],
    ['utility_box_02', -12, H, 1.12], ['utility_box_02', H, 24, 1.12], ['utility_box_02', 26, -H, 1.12],
    ['power_box_01', -30, -H, 0.5, 1.4], ['power_box_01', 10, H, 0.5, 1.4], ['power_box_01', H, -16, 0.5, 1.4],
  ];
  for (const [name, x, z, h, y = 0] of wallItems) {
    const t = T[name]; if (!t) continue;
    const size = t.box.getSize(new THREE.Vector3()), s = h / size.y;
    const o = t.scene.clone(true), holder = new THREE.Group(), c = t.box.getCenter(new THREE.Vector3());
    o.position.set(-c.x, -t.box.min.y, -t.box.min.z); // back against the wall
    holder.add(o); holder.scale.setScalar(s);
    // face away from the nearest wall
    const wx = Math.abs(x) > Math.abs(z);
    holder.rotation.y = wx ? (x > 0 ? -Math.PI / 2 : Math.PI / 2) : (z > 0 ? Math.PI : 0);
    holder.position.set(wx ? Math.sign(x) * (H - 0.05) : x, y, wx ? z : Math.sign(z) * (H - 0.05));
    root.add(holder);
  }
  // street lamps along the long walls
  for (const s of [-1, 1]) for (let i = -36; i <= 36; i += 18) {
    const t = T.street_lamp_01; if (!t) break;
    const o = t.scene.clone(true), holder = new THREE.Group(), c = t.box.getCenter(new THREE.Vector3());
    o.position.set(-c.x, -t.box.min.y, -t.box.min.z); holder.add(o);
    holder.scale.setScalar(6.5 / t.box.getSize(new THREE.Vector3()).y);
    holder.rotation.y = s > 0 ? Math.PI : 0;
    holder.position.set(i, 0, s * (H - 0.1)); root.add(holder);
  }
  return root;
}

function visibleBox(scene) {
  scene.updateMatrixWorld(true);
  const b = new THREE.Box3();
  scene.traverse((o) => { if (o.isMesh && o.visible) { let p = o, vis = true; while (p) { if (!p.visible) vis = false; p = p.parent; } if (vis) b.union(new THREE.Box3().setFromObject(o)); } });
  return b;
}
