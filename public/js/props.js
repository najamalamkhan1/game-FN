// Real prop models fitted onto the map's collision boxes (shared/map.js stays the authority
// for collision; only what you see changes). Sources and licences: see credits.html.
//   Poly Haven (CC0): barrels, road barriers, covered car, generator, tyres, tanks, boxes...
//   Sketchfab (CC BY): shipping container, MAN TGX cab, dumpster, forklift, wood pallet
import * as THREE from 'three';
import { addDecay } from './decay.js';
import { MAP_BOXES } from '/shared/map.js';
import { crate, finishProps, fitter, loadProps, placeBoxes } from './prop_kit.js';
import { lobbyStands } from './later.js';
import { enamel, shade } from './enamel.js';
import { cab, cars, hang, tanker, trailerFrame } from './vehicles_v2.js';

const FILES = ['container', 'timber', 'truck', 'car', 'dumpster', 'forklift', 'pallet', 'concrete_road_barrier', 'Barrel_01', 'barrel_03',
  'portable_generator', 'old_tyre', 'propane_tank', 'power_box_01', 'utility_box_02', 'metal_trash_can', 'fire_hydrant',
  'cement_bag', 'plastic_crate_01', 'street_lamp_01'];

export const PALLET_STACKS = [[-3, 4], [12, 6], [16, -18], [20, 26], [-10, 29], [38, -12], [-32, 6], [2, 16]];
export const FORKLIFTS = [[12, 19, 1], [-18, -31, -1]];
export async function addRealProps(scene) {
  const T = await loadProps(FILES);
  await lobbyStands();
  const root = new THREE.Group(); root.name = 'realProps'; scene.add(root);
  const fit = fitter(T, root); let tanks = 0; const fire = []; // fire: how far each tanker and its cab are burnt (breakables.js)
  placeBoxes(MAP_BOXES, T, fit, (b) => {
    const [x0, y0, z0, x1, y1, z1, type] = b, L = Math.max(x1 - x0, z1 - z0);
    if (type === 'crate') crate(b, fit);
    else if (type === 'truck_trailer') {
      if (z0 < 0) fire[tanks] = { value: 0 };
      trailerFrame(T, root, (x0 + x1) / 2, z0, z1, z0 < 0 ? fire[tanks] : null);
      if (z0 < 0) { tanker(root, (x0 + x1) / 2, z0, z1, tanks, fire[tanks]); tanks++; return; }
      fit(L > 7 ? 'container40' : 'container', x0 + 0.04, 1.1, z0 + 0.02, x1 - 0.04, y1, z1 - 0.02, { tint: 0xe0a46a });
    } else if (type === 'truck_cab') {
      // the cab faces away from its trailer; its chassis tail runs under the trailer
      const front = z1 > 0 ? (Math.abs(z1) > Math.abs(z0) ? 1 : -1) : (Math.abs(z0) > Math.abs(z1) ? -1 : 1);
      const t = z0 < 0 ? cab(T, tanks % 2 ? 'red' : 'blue', fire[tanks - 1]) : cab(T, 'white'); if (!t) return;
      const size = t.box.getSize(new THREE.Vector3()), s = (x1 - x0) / size.x;
      const o = t.scene.clone(true), holder = new THREE.Group();
      const c = t.box.getCenter(new THREE.Vector3());
      o.position.set(-c.x, -t.box.min.y, -t.box.max.z); // origin at the front bumper
      holder.add(o); holder.scale.set(s * 1.16, s, s); // the model's width is that of its front wheels: the cab itself was 28 cm narrower on each side than what stops one
      holder.rotation.y = front > 0 ? 0 : Math.PI;
      holder.position.set((x0 + x1) / 2, -0.05, front > 0 ? z1 : z0); holder.rotation.order = 'YXZ'; holder.rotation.z = z0 < 0 ? -0.022 : 0.028; // flat tyres, one side lower
      root.add(holder);
    }
  });
  for (const [x, z, t] of FORKLIFTS) {
    const h = fit('forklift', x - 1.4, 0, z - 0.75, x + 1.4, 2.4, z + 0.75, { uniform: true, turn: t > 0 ? Math.PI : 0 });
    if (h) { h.scale.x *= 1.35; h.scale.y *= 1.12; } // as wide and high as a real one (1.3 by 2.1 m), and nearly as what stops one
  }
  for (const [x, z] of PALLET_STACKS) for (let j = 0; j < 3; j++) {
    const h = fit('pallet', x - 0.64, j * 0.16, z - 0.54, x + 0.64, j * 0.16 + 0.15, z + 0.54, { turn: j * 0.08 + (j - 1) * 0.17 });
    if (h) { h.userData.pallet = true; if (j === 2) { h.rotation.z = 0.09; h.position.y += 0.04; } } // v2: knocked askew, the top one slipped
  }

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
    if (name === 'old_tyre') { holder.rotation.order = 'YXZ'; holder.rotation.x = -Math.PI / 2; holder.translateY(-h - 0.12); } // lying: standing up, from afar it looked like a bullet hole in the wall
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
  for (const b of MAP_BOXES) if (/^(wreck|truck_)/.test(b[6])) shade(scene, b, b[6] === 'wreck' ? 0.3 : 0.5);
  const lift = new Map(); root.traverse((o) => { if (o.isMesh && o.material.name === 'ForkLift_01') { const m = o.material; if (!lift.has(m)) lift.set(m, enamel(0xb55a3e, { name: 'veh_lift', map: m.map, normalMap: m.normalMap, gloss: 0.5, dirt: 0.8, chipped: 0.7, junk: 0.85 })); o.material = lift.get(m); } });
  if (T.car) cars(root, T.car.scene, MAP_BOXES.filter((b) => b[6] === 'wreck')); scene.userData.panes = hang(root, scene);
  const spoil = addDecay(scene, T, root); finishProps(root); // v2: oil, cracks, broken concrete, fallen drums
  await spoil;
  return root;
}

