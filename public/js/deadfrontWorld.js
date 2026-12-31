// How Dead Front looks, for maps.js: the first draft of the mission's map, plain boxes from shared/deadfront.js.
import * as THREE from 'three';
import { MAP_BOXES, WIDE, PLACES } from '/shared/deadfront.js';
import * as T from './textures.js';
import { plainSky, plainBoxes } from './plain_map.js';

export const menuView = { round: 60, height: 20, at: [0, 3, 0] };
export const hides = /^(cont_|boundary|concrete|bunker)/; // (a house has windows and doors: nobody is left out behind one)

export function buildWorld(scene, renderer) {
  scene.background = new THREE.Color(0xb9c0c2); scene.fog = new THREE.Fog(0xb9bdb8, 70, 300);
  const sun = plainSky(scene, renderer), c = sun.shadow.camera; c.left = -120; c.right = 120; c.top = 95; c.bottom = -95; c.far = 300; c.updateProjectionMatrix();

  const flat = (x, z, w, d, material, y = 0) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), material); m.rotation.x = -Math.PI / 2; m.position.set(x, y, z); m.receiveShadow = true; scene.add(m); return m; };
  const ground = (texture, color, x, z, w, d, tile, y) => { texture.repeat.set(w / tile, d / tile); return flat(x, z, w, d, new THREE.MeshStandardMaterial({ map: texture, color, roughness: 1 }), y); };
  flat(0, 0, 1200, 1200, new THREE.MeshStandardMaterial({ color: 0x6d6350, roughness: 1 }), -0.04);
  ground(T.plaster('#8d7a58'), 0xb8a888, -37, 0, 126, WIDE * 2, 9, 0);            // field and village: earth
  ground(T.concrete('#8b8a82'), 0xffffff, 63, 0, 74, WIDE * 2, 6, 0);              // the base: slabs
  ground(T.asphalt(), 0xffffff, -8, 0, 68, 8, 5, 0.012);                           // the main street
  // shell holes, drawn only: the ground is flat
  const hole = new THREE.MeshBasicMaterial({ color: 0x2b2117, alphaMap: T.stain(), transparent: true, opacity: 0.7, depthWrite: false });
  let s = 5; const rnd = () => (s = s * 16807 % 2147483647) / 2147483647;
  for (let i = 0; i < 46; i++) { const r = 2 + rnd() * 5; flat(-86 + rnd() * 42, -56 + rnd() * 112, r, r, hole, 0.015 + i * 0.0002).rotation.z = rnd() * 6; }
  // helipad and exit
  const white = new THREE.MeshBasicMaterial({ color: 0xe8e4d6 }), [hx, hz] = PLACES.helipad, ring = new THREE.Mesh(new THREE.RingGeometry(6.4, 7, 48), white); ring.rotation.x = -Math.PI / 2; ring.position.set(hx, 0.02, hz); scene.add(ring);
  for (const x of [-1.6, 1.6]) flat(hx + x, hz, 0.7, 5, white, 0.02); flat(hx, hz, 3, 0.7, white, 0.021);
  const meshes = plainBoxes(scene, MAP_BOXES, {
    sand: { map: () => T.plaster('#b39a6a'), tile: 1.4 }, mound: { map: () => T.plaster('#7d6a48'), tile: 2.5 }, rubble: { map: () => T.concrete('#8f8578', false), tile: 1.1 },
    wreck: { map: () => T.metalSheet('#46423c'), tile: 2 }, truck: { map: () => T.metalSheet('#6b5240'), tile: 2.4 }, planks: { map: () => T.wood(), tile: 2 },
    boundary: { map: () => T.concrete('#77756c'), tile: 4 }, roof: { map: () => T.wood(), tile: 3 },
  });
  return { sun, meshes, ready: Promise.resolve(), update() {} };
}
