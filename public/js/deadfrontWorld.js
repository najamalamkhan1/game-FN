// How Dead Front looks, for maps.js: sky, light and the props on the boxes of shared/deadfront.js. The buildings are built by
// deadfront_build.js, ground and heaps by deadfront_ground.js, tanks, trucks and the helicopter by war_machines.js.
import * as THREE from 'three';
import { RGBELoader } from 'three/addons/loaders/RGBELoader.js';
import { inBush, MAP_BOXES, PLACES, SHOWS } from '/shared/deadfront.js';
import { lightMaterials } from './perf.js';
import { dayMap } from './daylight.js';
import { lobbyStands } from './later.js';
import { along, finishProps, fitter, loadProps, placeBoxes } from './prop_kit.js';
import { beyond, buildBase, sandbags } from './deadfront_build.js';
import { earth, ground, lying } from './deadfront_ground.js';
import { blow, loadNature } from './deadfront_nature.js';
import { helicopter, machines } from './war_machines.js';
import { far } from './pieces.js';

export const menuView = { round: 60, height: 20, at: [0, 3, 0] };
export const hides = /^(cont_|boundary|concrete|bunker)/; // (a house has windows and doors: nobody is left out behind one)
export const lobby = { fov: 46, pitch: -.035, spots: [[0, 5.2, .35], [-1.75, 6.1, .55], [1.8, 6.1, -.2]] }; // the camera of /images/lobby/deadfront.webp (menuShowcase.js)
const HAZE = 0xaeaca4;

// low things that lie about: [x, z, model, turn]; nothing of them is above half a metre
const LOOSE = [[-93.4, 2.6, 'old_tyre', 0], [-91.6, 11.5, 'pallet', 0.3], [-92.4, -14, 'pallet', 1.2], [-91.5, 22, 'pallet', 0.7], [43, -20, 'pallet', 0.4], [46.4, 12.5, 'pallet', 1.1], [74.4, -28, 'pallet', 0.2], [80, 34, 'pallet', 0.9], [51.6, 38.4, 'old_tyre', 0], [52.5, 39, 'old_tyre', 0], [64.6, 36, 'old_tyre', 0], [42, 36, 'old_tyre', 0], [36, 30, 'old_tyre', 0], [-36, 24, 'pallet', 0.4], [5, -26, 'old_tyre', 0], [-30, -26, 'pallet', 0.8], [17, 12, 'pallet', 0.5], [90, 14, 'pallet', 1.4]];
async function props(root) {
  const L = await loadProps(['container', 'concrete_road_barrier', 'Barrel_01', 'wooden_crate_01', 'old_military_crate', 'pallet', 'old_tyre']); await lobbyStands();
  const g = new THREE.Group(), fit = fitter(L, g); g.name = 'realProps'; root.add(g);
  placeBoxes(MAP_BOXES, L, fit, (b) => {
    if (b[6] !== 'crate' || (b[3] - b[0] === 3 && b[0] === -16.5) || Math.abs(b[3] - b[0] - 3.4) < 0.01 && b[0] > 60 && b[2] < 0) return; const [x0, y0, z0, x1, y1, z1] = b, long = Math.max(x1 - x0, z1 - z0), short = Math.min(x1 - x0, z1 - z0); // (the altar and the map table are built)
    along(b, Math.round(long / short), (...q) => fit(y1 - y0 < 1.15 ? 'old_military_crate' : 'wooden_crate_01', ...q)); });
  for (const [x, z, name, a] of LOOSE) { if (name === 'pallet') { const h = fit('pallet', x - 0.64, 0, z - 0.54, x + 0.64, 0.15, z + 0.54, { turn: a }); if (h) h.userData.pallet = true; } else { const h = fit('old_tyre', x - 0.42, 0, z - 0.42, x + 0.42, 0.84, z + 0.42, { uniform: true }); if (h) { h.rotation.x = Math.PI / 2; h.position.y = 0.14; h.position.z -= 0.42; } } }
  finishProps(g, { cell: 32 });
}

export function buildWorld(scene) {
  dayMap('/models/deadfront/daylight.png', 200, true);
  scene.background = new THREE.Color(HAZE); scene.fog = new THREE.Fog(HAZE, 34, 250); // smoke of a front hangs over it: thicker than in the port
  const sky = new THREE.TextureLoader().load('/models/deadfront/overcast.webp'); sky.colorSpace = THREE.SRGBColorSpace;
  const air = new THREE.MeshBasicMaterial({ map: sky, color: 0xefebe2, side: THREE.BackSide, fog: false, toneMapped: false, depthWrite: false }); air.name = 'smoky_sky';
  air.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>\n  { float l = dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11)); diffuseColor.rgb = mix(mix(vec3(l), diffuseColor.rgb, 0.5), vec3(${new THREE.Color(HAZE).toArray().map((v) => v.toFixed(4)).join()}), 1.0 - smoothstep(0.5, 0.6, vMapUv.y)); }`); }; // grey with smoke, into the haze at its foot
  const dome = new THREE.Mesh(new THREE.SphereGeometry(450, 48, 32), air); dome.name = 'sky'; scene.add(dome);
  // the same sun as on the other maps: the gun in hand (gun_finish.js) and daylight.js count on this direction
  scene.add(new THREE.HemisphereLight(0xd6dbe0, 0x8a7c68, 1.34));
  const sun = new THREE.DirectionalLight(0xffe2c0, 4.5); sun.position.set(60, 86, 42); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -104, right: 104, top: 84, bottom: -84, near: 1, far: 260 }); sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.07; scene.add(sun, sun.target);
  const light = new RGBELoader().loadAsync('/models/district/yard.hdr').then((t) => { t.mapping = THREE.EquirectangularReflectionMapping; scene.environment = t; scene.environmentIntensity = 0.55; });

  const root = new THREE.Group(); root.name = 'deadfront'; scene.add(root);
  ground(root); buildBase(root); machines(root); let small = null; const grown = loadNature().then((N) => { sandbags(root, N); const twigs = beyond(root, earth(), N); small = lying(root, N); small.userData.far.push(...twigs); });
  const flyer = helicopter(root, PLACES.helipad); let call = null;
  const ready = Promise.all([light, props(root), grown]).catch((e) => console.error('dead front failed', e)).then(() => { lightMaterials(root); });
  const meshes = []; root.traverse((o) => { if (o.isMesh) meshes.push(o); });
  return { sun, meshes, ready, places: PLACES, bush: { in: inBush, shows: SHOWS }, helicopter: { call(state) { call = state; }, at: flyer.position, get here() { return flyer.group.visible; } }, update(eye) { blow(performance.now() / 1000); if (eye) { if (small) far(small, eye); dome.position.set(eye.x, 0, eye.z); } // (the map is long: seen from one end the sky's far side would lie beyond what the camera draws)
    flyer.fly(call, performance.now() / 1000); } };
}
