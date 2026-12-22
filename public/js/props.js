// Real prop models fitted onto the map's collision boxes (shared/map.js stays the authority
// for collision; only what you see changes). Sources and licences: see credits.html.
//   Poly Haven (CC0): barrels, road barriers, covered car, generator, tyres, tanks, boxes...
//   Sketchfab (CC BY): shipping container, MAN TGX cab, dumpster, forklift, wood pallet
import * as THREE from 'three';
import { addDecay } from './decay.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { MAP_BOXES } from '/shared/map.js';
import { containerPaint } from './daylight.js';

const FILES = ['container', 'truck', 'dumpster', 'forklift', 'pallet', 'concrete_road_barrier', 'Barrel_01', 'barrel_03',
  'portable_generator', 'old_tyre', 'propane_tank', 'power_box_01', 'utility_box_02', 'metal_trash_can', 'fire_hydrant',
  'cement_bag', 'plastic_crate_01', 'street_lamp_01'];

// solid containers are drawn as models; the thin walls of the open "hollow" containers stay boxes
export const isSolidContainer = (b) => b[6].startsWith("cont_") && b[3] - b[0] >= 2 && b[5] - b[2] >= 2 && b[4] - b[1] >= 2;
// open-ended containers: two thin cont_* side walls under a roof slab. Returns the boxes of each set
// and their outline [x0,0,z0,x1,roofTop,z1]; v2 draws them with the container model, doors left out.
export function hollowContainers() {
  const sets = [];
  for (const r of MAP_BOXES) {
    if (r[6] !== 'roof' || Math.abs(r[1] - 2.6) > 0.05) continue;
    const walls = MAP_BOXES.filter((b) => b[6].startsWith('cont_') && b[1] === 0 && !isSolidContainer(b)
      && b[0] >= r[0] - 0.01 && b[3] <= r[3] + 0.01 && b[2] >= r[2] - 0.01 && b[5] <= r[5] + 0.01);
    if (walls.length === 2) sets.push({ boxes: [r, ...walls], type: walls[0][6], outline: [r[0], 0, r[2], r[3], r[4], r[5]] });
  }
  return sets;
}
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
  const tinted = new Map();

  // place a template so its visible box fills [x0..x1]x[y0..y1]x[z0..z1]; long axis follows the box
  function fit(name, x0, y0, z0, x1, y1, z1, { uniform = false, turn = 0, tint } = {}) {
    const t = T[name]; if (!t) return null;
    const o = t.scene.clone(true);
    if (tint !== undefined) o.traverse((m) => {
      if (!m.isMesh) return;
      const key = m.material.uuid + tint; // one material per tint, so the copies can be instanced together
      if (!tinted.has(key)) { const c = m.material.clone(); c.color.multiply(new THREE.Color(tint)); tinted.set(key, c); }
      m.material = tinted.get(key);
    });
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
      const h = fit(k++ % 3 ? 'Barrel_01' : 'barrel_03', x0, y0, z0, x1, y1, z1, { uniform: true, turn: k * 1.7 });
      if (h) h.userData.drum = true;
    } else if (type === 'barrier') {
      along(b, Math.max(1, Math.round(L / 1.55)), (a, by, c, d, ey, f) => fit('concrete_road_barrier', a, by, c, d, ey, f, { turn: (k++ % 2) * Math.PI }));
    } else if (type === 'bin') {
      fit('dumpster', x0, y0, z0, x1, y1, z1);
    } else if (type === 'truck_trailer' && z0 >= 0) {
      along([x0, 1.1, z0, x1, y1, z1], L > 7 ? 2 : 1, (a, by, c, d, ey, f) => fit('container', a + 0.04, by, c + 0.02, d - 0.04, ey, f - 0.02, { tint: 0xe0a46a }));
    } else if (type === 'truck_cab') {
      // the cab faces away from its trailer; its chassis tail runs under the trailer
      const front = z1 > 0 ? (Math.abs(z1) > Math.abs(z0) ? 1 : -1) : (Math.abs(z0) > Math.abs(z1) ? -1 : 1);
      const t = z0 < 0 ? wreckedCab(T) : wreckedCab(T, false); if (!t) continue; // v2: tanker cabs wrecked, the box truck's cab rusted
      const size = t.box.getSize(new THREE.Vector3()), s = (x1 - x0) / size.x;
      const o = t.scene.clone(true), holder = new THREE.Group();
      const c = t.box.getCenter(new THREE.Vector3());
      o.position.set(-c.x, -t.box.min.y, -t.box.max.z); // origin at the front bumper
      holder.add(o); holder.scale.setScalar(s);
      holder.rotation.y = front > 0 ? 0 : Math.PI;
      holder.position.set((x0 + x1) / 2, 0, front > 0 ? z1 : z0);
      if (z0 >= 0) { holder.rotation.z = 0.065; holder.position.y = 0.02; } // flat tyres on one side: leaning over
      root.add(holder);
    }
  }
  if (T.container) { // open containers: the same model without its doors, open at both ends
    const open = T.container.scene.clone(true);
    open.traverse((o) => {
      if (!o.isMesh) return;
      if (/door/i.test(o.name)) o.visible = false;
      else o.geometry = withoutEnds(o.geometry); // the closed back end panel (part of the frame mesh)
    });
    T.container_open = { scene: open, box: visibleBox(open) };
    for (const { type, outline: [a, b, c, d, e, f] } of hollowContainers()) fit('container_open', a, b, c, d, e, f, { tint: TINT[type] });
  }
  for (const [x, z, t] of FORKLIFTS) {
    const h = fit('forklift', x - 1.4, 0, z - 0.75, x + 1.4, 2.4, z + 0.75, { uniform: true, turn: t > 0 ? Math.PI : 0 });
    if (h) { h.userData.wreckPaint = true; h.rotation.x = 0.035 * t; h.position.y -= 0.03; } // v2: abandoned, a tyre gone flat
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
  { addDecay(scene, T, root); lambertAll(root); containerPaint(root); rustDrums(root); rotPallets(root); rustWrecks(root); instanceAll(root); } // v2: oil, cracks, broken concrete, fallen drums
  return root;
}

// Phase 8 (performance): the props' PBR materials (environment map, roughness, metalness) cost half the frame
// rate, measured in the browser: 24 -> 51 fps at the factory front, 28 -> 55 in the train. They become Lambert,
// keeping colour, normal map, AO and emission; shared materials stay shared, so instancing still groups them.
// what the environment map gave them: soft light from the sky above and the ground below
const SKY_FILL = (sh) => {
  sh.fragmentShader = sh.fragmentShader.replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
  { vec3 nW = inverseTransformDirection(normal, viewMatrix);
    reflectedLight.indirectDiffuse += diffuseColor.rgb * mix(vec3(0.3, 0.28, 0.25), vec3(0.42, 0.45, 0.5), nW.y * 0.5 + 0.5); }`);
};
function lambertAll(root) {
  const done = new Map(), plain = THREE.Material.prototype.onBeforeCompile;
  const swap = (m) => {
    if (!m || !(m.isMeshStandardMaterial) || m.onBeforeCompile !== plain) return m;
    if (!done.has(m)) {
      const l = new THREE.MeshLambertMaterial({
        name: m.name, map: m.map, color: m.color, normalMap: m.normalMap, normalScale: m.normalScale, aoMap: m.aoMap,
        aoMapIntensity: m.aoMapIntensity, emissive: m.emissive, emissiveMap: m.emissiveMap, emissiveIntensity: m.emissiveIntensity,
        side: m.side, alphaTest: m.alphaTest, alphaMap: m.alphaMap, transparent: m.transparent, opacity: m.opacity,
        depthWrite: m.depthWrite, vertexColors: m.vertexColors, polygonOffset: m.polygonOffset,
        polygonOffsetFactor: m.polygonOffsetFactor, polygonOffsetUnits: m.polygonOffsetUnits,
      });
      l.color.multiplyScalar(1 - 0.15 * m.metalness); // metal reads a little darker without its reflections
      l.onBeforeCompile = SKY_FILL; l.customProgramCacheKey = () => 'props_lambert';
      done.set(m, l);
    }
    return done.get(m);
  };
  root.traverse((o) => { if (o.isMesh) o.material = Array.isArray(o.material) ? o.material.map(swap) : swap(o.material); });
}

// v2: nobody left new drums in an abandoned factory. The paint is faded and flaking, rust eats it in patches
// (most at the foot, where the rain stands), runs down from the rim, and the lowest hand's width is caked in dirt.
const RUST_TEX = (() => { let t; return () => t ||= (() => { const r = new THREE.TextureLoader().load('/models/props/tanker_burnt.jpg');
  r.colorSpace = THREE.SRGBColorSpace; r.wrapS = r.wrapT = THREE.RepeatWrapping; r.anisotropy = 4; return r; })(); })();
function rustDrums(root) {
  const done = new Map();
  root.traverse((h) => {
    if (!h.userData.drum) return;
    h.traverse((o) => {
      if (!o.isMesh || Array.isArray(o.material)) return;
      const g = o.geometry; g.computeBoundingBox();
      const key = o.material.uuid + g.uuid;
      if (!done.has(key)) {
        const m = o.material.clone(), y0 = g.boundingBox.min.y, dy = Math.max(1e-4, g.boundingBox.max.y - y0), seed = done.size * 7.31;
        m.onBeforeCompile = (sh) => {
          SKY_FILL(sh);
          sh.uniforms.rustMap = { value: RUST_TEX() };
          sh.vertexShader = sh.vertexShader.replace('void main() {', 'varying vec3 vDL;\nvarying vec3 vDN;\nvoid main() {\n  vDL = position; vDN = normal;');
          sh.fragmentShader = sh.fragmentShader.replace('void main() {', `uniform sampler2D rustMap;
varying vec3 vDL;
varying vec3 vDN;
float dh(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float dn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(dh(i), dh(i + vec2(1, 0)), f.x), mix(dh(i + vec2(0, 1)), dh(i + vec2(1, 1)), f.x), f.y); }
float dfbm(vec2 p) { return 0.5 * dn(p) + 0.25 * dn(p * 2.1) + 0.125 * dn(p * 4.3) + 0.0625 * dn(p * 8.7); }
void main() {`).replace('#include <map_fragment>', `#include <map_fragment>
  { float h = clamp((vDL.y - ${y0.toFixed(4)}) / ${dy.toFixed(4)}, 0.0, 1.0);
    float a = atan(vDL.z, vDL.x) / 6.2832 + 0.5;
    vec2 p = vec2(a * 9.0, h * 4.5) + ${seed.toFixed(2)};
    float lum = dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11));
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(lum), 0.8) * 0.72;               // sun-faded, chalky paint
    float rust = smoothstep(0.44, 0.62, dfbm(p) + (1.0 - h) * 0.28 + (abs(vDN.y) > 0.7 ? 0.18 : 0.0));
    rust = max(rust, 0.6 * smoothstep(0.45, 0.68, dn(p * 5.0 + 9.0)) + 0.18);         // pitted all over: no side is clean
    float runs = smoothstep(0.62, 0.9, dn(vec2(a * 60.0 + ${seed.toFixed(2)}, 0.0))) * smoothstep(0.35, 1.0, h) * (0.6 + 0.4 * dn(vec2(a * 60.0, h * 8.0)));
    vec3 rc = texture2D(rustMap, vec2(a * 3.0, h * 1.5)).rgb * vec3(0.95, 0.74, 0.52);
    diffuseColor.rgb = mix(diffuseColor.rgb, rc, clamp(rust * 0.92 + runs * 0.55, 0.0, 1.0));
    diffuseColor.rgb *= 1.0 - 0.35 * smoothstep(0.55, 0.85, dfbm(p * 3.0 + 4.0));    // grime
    diffuseColor.rgb *= mix(0.42, 1.0, smoothstep(0.02, 0.2, h));                    // caked dirt at the foot
  }`);
        };
        m.customProgramCacheKey = () => 'props_drum_rust' + key;
        done.set(key, m);
      }
      o.material = done.get(key);
    });
  });
}

// v2: a machine left for twenty years: the paint chalky and faded to a dirty mustard, rust eating the lower body,
// the edges and anything that held water, rubber perished grey, grime streaked down from every ledge
function rustWrecks(root) {
  const done = new Map();
  root.traverse((h) => {
    if (!h.userData.wreckPaint) return;
    h.traverse((o) => {
      if (!o.isMesh || Array.isArray(o.material)) return;
      if (!done.has(o.material)) {
        const m = o.material.clone();
        m.onBeforeCompile = (sh) => {
          SKY_FILL(sh);
          sh.uniforms.rustMap = { value: RUST_TEX() };
          sh.vertexShader = sh.vertexShader.replace('void main() {', 'varying vec3 vWL;\nvarying vec3 vWN;\nvoid main() {\n  vWL = position; vWN = normal;');
          sh.fragmentShader = sh.fragmentShader.replace('void main() {', `uniform sampler2D rustMap;
varying vec3 vWL;
varying vec3 vWN;
float wh(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float wn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(wh(i), wh(i + vec2(1, 0)), f.x), mix(wh(i + vec2(0, 1)), wh(i + vec2(1, 1)), f.x), f.y); }
float wf(vec2 p) { return 0.5 * wn(p) + 0.25 * wn(p * 2.1) + 0.125 * wn(p * 4.3) + 0.0625 * wn(p * 8.7); }
void main() {`).replace('#include <map_fragment>', `#include <map_fragment>
  { vec3 n = normalize(vWN); vec3 an = abs(n);
    vec2 p = (an.y > max(an.x, an.z) ? vWL.xz : an.x > an.z ? vWL.zy : vWL.xy) * 3.0;  // box-projected in the model's own space
    vec3 c0 = diffuseColor.rgb; float l = dot(c0, vec3(0.3, 0.59, 0.11));
    float sat = max(c0.r, max(c0.g, c0.b)) - min(c0.r, min(c0.g, c0.b));
    vec3 c = mix(vec3(l), c0, 0.45) * vec3(0.8, 0.72, 0.58) * 0.78;                     // faded, chalky, yellowed
    c = mix(c, c * vec3(0.75, 0.75, 0.78) + 0.04, (1.0 - smoothstep(0.05, 0.2, sat)) * 0.5); // black and grey parts gone dusty grey
    float low = 1.0 - smoothstep(-0.2, 0.5, vWL.y / 1.5);
    float rust = smoothstep(0.5, 0.68, wf(p) + low * 0.3 + (an.y > 0.7 ? 0.12 : 0.0));
    rust = max(rust, 0.55 * smoothstep(0.55, 0.75, wn(p * 6.0 + 3.0)));              // pitting everywhere
    vec3 rc = texture2D(rustMap, p * 0.35).rgb * vec3(0.92, 0.7, 0.5);
    c = mix(c, rc, clamp(rust, 0.0, 1.0) * 0.9);
    c *= 1.0 - 0.45 * smoothstep(0.55, 0.85, wn(vec2(p.x * 4.0, p.y * 0.4))) * (1.0 - an.y); // grime run down from ledges
    c = mix(c, c * 0.5 + vec3(0.07, 0.065, 0.05), an.y > 0.7 ? 0.45 * wf(p * 2.0) : 0.0);    // dust and leaves on top
    diffuseColor.rgb = c;
  }`);
        };
        m.customProgramCacheKey = () => 'props_wreck_paint';
        done.set(o.material, m);
      }
      o.material = done.get(o.material);
    });
  });
}

// v2: pallets left out for years: the wood silver-grey, rotten dark at the ends and the foot, moss in the damp
function rotPallets(root) {
  const done = new Map();
  root.traverse((h) => {
    if (!h.userData.pallet) return;
    h.traverse((o) => {
      if (!o.isMesh || Array.isArray(o.material)) return;
      if (!done.has(o.material)) {
        const m = o.material.clone();
        m.onBeforeCompile = (sh) => {
          SKY_FILL(sh);
          sh.vertexShader = sh.vertexShader.replace('void main() {', 'varying vec3 vPW;\nvoid main() {')
            .replace('#include <project_vertex>', '#include <project_vertex>\n  vPW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
          sh.fragmentShader = sh.fragmentShader.replace('void main() {', `varying vec3 vPW;
float ph(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float pn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(ph(i), ph(i + vec2(1, 0)), f.x), mix(ph(i + vec2(0, 1)), ph(i + vec2(1, 1)), f.x), f.y); }
void main() {`).replace('#include <map_fragment>', `#include <map_fragment>
  { float l = dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11));
    diffuseColor.rgb = mix(vec3(l), diffuseColor.rgb, 0.25) * vec3(0.78, 0.76, 0.72);           // weathered silver-grey
    diffuseColor.rgb *= 0.7 + 0.45 * pn(vPW.xz * vec2(3.0, 40.0)) * pn(vPW.zx * vec2(3.0, 40.0) + 3.0); // grain opened up
    float rot = smoothstep(0.5, 0.8, pn(vPW.xz * 2.3 + vPW.y * 5.0)) + (1.0 - smoothstep(0.0, 0.18, vPW.y)) * 0.6;
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.16, 0.13, 0.1), clamp(rot, 0.0, 1.0) * 0.75); // rotten and black where it stays wet
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.2, 0.25, 0.12), smoothstep(0.62, 0.82, pn(vPW.xz * 1.7 + 9.0)) * 0.6); // moss
  }`);
        };
        m.customProgramCacheKey = () => 'props_pallet_rot';
        done.set(o.material, m);
      }
      o.material = done.get(o.material);
    });
  });
}

// Every copy of a template shares its geometry and material: draw each such pair once as an
// InstancedMesh instead of once per copy (hundreds of draw calls fewer, same picture).
function instanceAll(root) {
  root.updateMatrixWorld(true);
  const sets = new Map();
  root.traverse((o) => {
    if (!o.isMesh || Array.isArray(o.material)) return;
    for (let p = o; p; p = p.parent) if (!p.visible) return;
    const key = o.geometry.uuid + '|' + o.material.uuid;
    if (!sets.has(key)) sets.set(key, []);
    sets.get(key).push(o);
  });
  const inv = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const out = [];
  for (const list of sets.values()) {
    // heavy meshes keep one object per copy, so copies off screen are still culled one by one
    const tris = (list[0].geometry.index ? list[0].geometry.index.count : list[0].geometry.attributes.position.count) / 3;
    if (list.length < 2 || tris * list.length > 40000) {
      for (const o of list) { o.updateWorldMatrix(true, false); o.matrix.multiplyMatrices(inv, o.matrixWorld); o.matrix.decompose(o.position, o.quaternion, o.scale); out.push(o); }
      continue;
    }
    const im = new THREE.InstancedMesh(list[0].geometry, list[0].material, list.length);
    list.forEach((o, i) => im.setMatrixAt(i, new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld)));
    im.castShadow = true; im.receiveShadow = true;
    im.computeBoundingSphere();
    out.push(im);
  }
  root.clear();
  for (const im of out) root.add(im);
}

let rustTex;
const rustMap = () => {
  if (!rustTex) {
    rustTex = new THREE.TextureLoader().load('/models/props/tanker_burnt.jpg');
    rustTex.wrapS = rustTex.wrapT = THREE.RepeatWrapping; rustTex.colorSpace = THREE.SRGBColorSpace; rustTex.anisotropy = 4;
  }
  return rustTex;
};
// v2: the truck cab as a battlefield wreck — paint burnt to rust, lights dead, the front pushed in
function wreckedCab(T, crushed = true) {
  const key = crushed ? 'truck_wreck' : 'truck_rusty';
  if (T[key] !== undefined || !T.truck) return T[key];
  const src = T.truck, scene = src.scene.clone(true), box = src.box;
  scene.updateMatrixWorld(true);
  const size = box.getSize(new THREE.Vector3()), unit = size.x / 2.5; // template units per metre
  const crush = 1.0 * unit, push = crushed ? 0.55 * unit : 0.06 * unit; // rusty: only a dent in the front
  const nz = (a, b, c) => Math.sin(a * 2.7 + b * 1.3) * Math.sin(b * 2.1 - c * 3.3) + 0.5 * Math.sin(a * 6.1 - c * 4.7);
  const mats = new Map(), v = new THREE.Vector3(), inv = new THREE.Matrix4();
  scene.traverse((o) => {
    if (!o.isMesh) return;
    o.geometry = o.geometry.clone();
    const p = o.geometry.attributes.position;
    inv.copy(o.matrixWorld).invert();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld);
      const dz = box.max.z - v.z;
      if (dz < crush) {
        const k = (1 - dz / crush) ** 1.4, n = 0.65 + 0.35 * nz(v.x / unit, v.y / unit, 0);
        v.z -= push * k * n;
        v.y -= 0.12 * unit * k * Math.max(0, (v.y - box.min.y) / size.y); // hood sags
        v.x += (v.x - (box.min.x + box.max.x) / 2) * 0.06 * k * nz(0, v.y / unit, v.x / unit);
        v.applyMatrix4(inv); p.setXYZ(i, v.x, v.y, v.z);
      }
    }
    o.geometry.computeVertexNormals();
    { const n = o.geometry.attributes.normal; for (let i = 0; i < n.count; i++) if (!(n.getX(i) ** 2 + n.getY(i) ** 2 + n.getZ(i) ** 2 > 0.01)) n.setXYZ(i, 0, 1, 0); } // a flattened triangle has no normal: it glowed white on Ultra
    o.material = [].concat(o.material).map((m) => {
      if (!mats.has(m)) {
        const c = m.clone(), light = /light|loght/i.test(m.name), darkPart = /dark/i.test(m.name);
        if (light || darkPart) { c.map = null; c.color.set(light ? 0x1a1814 : 0x1c1a18); }
        else { c.map = rustMap(); c.color.set(/grey|metalic/i.test(m.name) ? 0x8d847c : 0xb59c88); } // the blue paint lived in the map
        c.roughness = 0.88; c.metalness = 0.22; if (light) { c.emissive?.set(0); c.emissiveIntensity = 0; }
        mats.set(m, c);
      }
      return mats.get(m);
    });
    if (o.material.length === 1) o.material = o.material[0];
  });
  T[key] = { scene, box };
  return T[key];
}

// drop large triangles lying in an end plane of the mesh's long axis (an end wall panel); the
// frame's corner posts and rails at the ends are small and stay
function withoutEnds(geo) {
  const g = geo.clone();
  g.computeBoundingBox();
  const bb = g.boundingBox, size = bb.getSize(new THREE.Vector3());
  const axes = ['x', 'y', 'z'];
  const ax = axes.reduce((a, b) => (size[b] > size[a] ? b : a));
  const [u, v] = axes.filter((a) => a !== ax);
  const lo = bb.min[ax], hi = bb.max[ax], eps = 0.03 * (hi - lo);
  const pos = g.attributes.position, src = g.index ? Array.from(g.index.array) : [...Array(pos.count).keys()];
  const P = (i) => new THREE.Vector3().fromBufferAttribute(pos, i);
  const end = (p) => (p[ax] < lo + eps ? -1 : p[ax] > hi - eps ? 1 : 0);
  const span = (ps, a) => Math.max(...ps.map((p) => p[a])) - Math.min(...ps.map((p) => p[a]));
  const keep = [];
  for (let t = 0; t < src.length; t += 3) {
    const ps = [P(src[t]), P(src[t + 1]), P(src[t + 2])], e = ps.map(end);
    if (e[0] !== 0 && e[0] === e[1] && e[1] === e[2] && span(ps, u) > 0.5 * size[u] && span(ps, v) > 0.5 * size[v]) continue;
    keep.push(src[t], src[t + 1], src[t + 2]);
  }
  g.setIndex(keep);
  return g;
}

function visibleBox(scene) {
  scene.updateMatrixWorld(true);
  const b = new THREE.Box3();
  scene.traverse((o) => { if (o.isMesh && o.visible) { let p = o, vis = true; while (p) { if (!p.visible) vis = false; p = p.parent; } if (vis) b.union(new THREE.Box3().setFromObject(o)); } });
  return b;
}
