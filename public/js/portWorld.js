// How the Abandoned Port looks, for maps.js: sky, light, ground, sea and the props on the boxes of shared/port.js; the big things
// (warehouse, wreck, crane, quay, what stands beyond the walls) are built by port_build.js.
import * as THREE from 'three';
import { RGBELoader } from 'three/addons/loaders/RGBELoader.js';
import { MAP_BOXES } from '/shared/port.js';
import * as T from './textures.js';
import { lightMaterials } from './perf.js';
import { dayMap } from './daylight.js';
import { groundLayers, photo, photoDetail } from './photo_tex.js';
import { lobbyStands } from './later.js';
import { along, finishProps, fitter, loadProps, placeBoxes } from './prop_kit.js';
import { buildPort } from './port_build.js';
import { DRUMS, far, footMap, scatter } from './port_decay.js';
import { sea, wear } from './port_wear.js';

export const menuView = { round: 52, height: 22, at: [4, 2, 0] };
export const lobby = { fov: 46, pitch: -.035, spots: [[0, 5.2, .35], [-1.75, 6.1, .55], [1.8, 6.1, -.2]] }; // where /images/lobby/ was taken and who stands where (menuShowcase.js)
export const hides = /^(cont_|warehouse|boundary|hull)/;

const PROPS = ['container', 'dumpster', 'concrete_road_barrier', 'Barrel_01', 'barrel_03', 'wooden_crate_01', 'old_military_crate', 'pallet', 'old_tyre'];
const HAZE = 0xb4b2aa; // the sky's own colour over the horizon: far things and the sea go into it without an edge

function ground(root) {
  const tex = (name, colour) => { const t = new THREE.TextureLoader().load(`/models/port/${name}.webp`); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; if (colour) t.colorSpace = THREE.SRGBColorSpace; return t; };
  const flat = (x0, z0, x1, z1, tile, mat, y = 0) => { const g = new THREE.PlaneGeometry(x1 - x0, z1 - z0).rotateX(-Math.PI / 2).translate((x0 + x1) / 2, y, (z0 + z1) / 2), p = g.attributes.position, uv = g.attributes.uv;
    for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / tile, p.getZ(i) / tile); const m = new THREE.Mesh(g, mat); m.receiveShadow = true; root.add(m); };
  const foot = footMap();
  const asphalt = new THREE.MeshStandardMaterial({ map: tex('asphalt', true), normalMap: tex('asphalt_nor'), roughness: 0.95 }); asphalt.name = 'v2_asphalt'; groundLayers(asphalt, { edge: 47, joints: false, foot });
  const slabs = new THREE.MeshStandardMaterial({ map: tex('slabs', true), normalMap: tex('slabs_nor'), color: 0xa7a7a2, roughness: 0.95 }); slabs.name = 'v2_slabs'; groundLayers(slabs, { edge: 47, joints: false, foot });
  const floor = new THREE.MeshStandardMaterial({ map: photo('concrete_floor_damaged_01').map, roughness: 0.95 }); floor.color.setRGB(1.5, 1.72, 2.05); floor.name = 'v2_slabs'; groundLayers(photoDetail(floor, 'concrete_floor_damaged_01', { scale: 0.34, amount: 0, relief: 1.1 }), { edge: 60, patches: false, joints: false, foot });
  const iron = wear(new THREE.MeshStandardMaterial({ color: 0x4a3a30, roughness: 0.9 }), { rust: 0.85, run: 0, plates: [2.4, 1.5] }); iron.name = 'hold_iron';
  const outside = new THREE.MeshStandardMaterial({ color: 0x5c5a55, roughness: 1 }); outside.name = 'exterior_ground';
  flat(-47, -47, 19.6, -22.8, 3.5, asphalt); flat(-47, 22.8, 19.6, 47, 3.5, asphalt); flat(-22.2, -22.8, 19.6, 22.8, 3.5, asphalt);
  flat(19.6, -47, 40, -21.8, 4, slabs); flat(19.6, 21.8, 40, 47, 4, slabs); flat(19.6, -21.8, 30.2, 21.8, 4, slabs);
  flat(-47, -22.8, -22.2, 22.8, 1 / 0.34, floor); flat(30.2, -21.8, 39.3, 21.8, 1, iron);
  flat(-420, -420, 40, 420, 1, outside, -0.05);
}

// wood that has stood in the open for twenty years is grey, not orange
function grey(m) {
  m.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
  { float l = dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11)); diffuseColor.rgb = mix(vec3(l), diffuseColor.rgb, 0.3) * vec3(1.12, 1.05, 0.95); }`); };
  m.customProgramCacheKey = () => 'grey_wood';
}

async function props(root) {
  const L = await loadProps(PROPS); await lobbyStands();
  L.dumpster?.scene.traverse((o) => { if (o.isMesh) o.material.color.setRGB(2.6, 3, 2.7); }); // the file's own is all but black
  for (const n of ['wooden_crate_01', 'old_military_crate']) L[n]?.scene.traverse((o) => { if (o.isMesh) grey(o.material); });
  const g = new THREE.Group(), fit = fitter(L, g); g.name = 'realProps'; root.add(g);
  placeBoxes(MAP_BOXES, L, fit, (b) => {
    if (b[6] !== 'crate') return; const [x0, y0, z0, x1, y1, z1] = b, long = Math.max(x1 - x0, z1 - z0), short = Math.min(x1 - x0, z1 - z0);
    along(b, Math.round(long / short), (...q) => fit(y1 - y0 < 1.05 ? 'old_military_crate' : 'wooden_crate_01', ...q));
  });
  // lying about, knee-high at most
  for (const [x, z, n, a] of [[-26.5, 3.5, 3, 0.3], [-40, 19.6, 2, 1.2], [-34.5, -20.5, 3, 0.1], [-17, -6.5, 2, 0.8], [17, 24.5, 3, 0.2], [-24, -29, 2, 1.1], [24.5, -36, 3, 0.5], [-8.5, 24, 1, 0.9], [2.5, -4.5, 1, 0.4]]) for (let j = 0; j < n; j++) {
    const h = fit('pallet', x - 0.64, j * 0.16, z - 0.54, x + 0.64, j * 0.16 + 0.15, z + 0.54, { turn: a + (j - 1) * 0.16 }); if (h) h.userData.pallet = true; }
  for (const [x, z] of [[29.4, -12.5], [29.35, 3.2], [29.4, 13.4], [38.6, 30.5], [38.7, -38], [-21.3, 21.6], [18.2, -17.5]]) { const h = fit('old_tyre', x - 0.35, 0, z - 0.35, x + 0.35, 0.7, z + 0.35, { uniform: true }); if (h) { h.rotation.x = Math.PI / 2; h.position.y = 0.12; h.position.z -= 0.35; } }
  for (const [x, z, a] of DRUMS) { const h = fit('Barrel_01', x - 0.235, 0, z - 0.27, x + 0.235, 0.88, z + 0.27); if (h) { h.rotation.set(0, a, Math.PI / 2, 'YXZ'); h.position.y = 0.23; h.userData.drum = true; } } // on its side, squashed: under half a metre
  finishProps(g, { cell: 24 });
}

export function buildWorld(scene, renderer) {
  dayMap('/models/port/daylight.png', 96);
  scene.background = new THREE.Color(HAZE); scene.fog = new THREE.Fog(HAZE, 45, 290);
  const files = new THREE.TextureLoader(), sky = files.load('/models/district/sky.jpg'); sky.colorSpace = THREE.SRGBColorSpace;
  scene.add(new THREE.Mesh(new THREE.SphereGeometry(450, 48, 32), new THREE.MeshBasicMaterial({ map: sky, color: 0xf6f3ec, side: THREE.BackSide, fog: false, toneMapped: false, depthWrite: false })));
  // the factory's sun and sky light: the gun in hand (gun_finish.js) and daylight.js count on this direction
  scene.add(new THREE.HemisphereLight(0xd6dbe0, 0x8a7c68, 1.34));
  const sun = new THREE.DirectionalLight(0xffe6c8, 4.76); sun.position.set(60, 86, 42); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -68, right: 68, top: 60, bottom: -60, near: 10, far: 260 }); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.04; scene.add(sun, sun.target);
  const light = new RGBELoader().loadAsync('/models/district/yard.hdr').then((t) => { t.mapping = THREE.EquirectangularReflectionMapping; scene.environment = t; scene.environmentIntensity = 0.55; });

  const root = new THREE.Group(); root.name = 'port'; scene.add(root);
  ground(root); buildPort(root); const small = scatter(root);
  const water = new THREE.Mesh(new THREE.PlaneGeometry(460, 900).rotateX(-Math.PI / 2).translate(270, -1.7, 0), sea(scene.fog, sun)); water.name = 'sea'; scene.add(water);
  for (const s of [-1, 1]) { const map = T.fence(); map.repeat.set(26, 3); // the wire is as solid as its box: shots stop there as before
    const m = new THREE.Mesh(new THREE.PlaneGeometry(24.8, 2.9), new THREE.MeshStandardMaterial({ map, alphaTest: 0.5, side: THREE.DoubleSide, color: 0x8a7d70, roughness: 0.8 })); m.material.name = 'fence_wire'; m.rotation.y = -Math.PI / 2; m.position.set(40.1, 1.5, s * 34.6); root.add(m); }

  const ready = Promise.all([light, props(root)]).catch((e) => console.error('port failed', e)).then(() => { lightMaterials(root); renderer.shadowMap.needsUpdate = true; });
  const meshes = []; root.traverse((o) => { if (o.isMesh) meshes.push(o); });
  return { sun, meshes, ready, update(eye) { if (eye) far(small, eye); water.material.uniforms.time.value = performance.now() / 1000 % 1000; } };
}
