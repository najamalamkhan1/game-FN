// The prop models, for every map: loading them, fitting them onto collision boxes, and what the years did to them
// (props.js: the factory's; portWorld.js: the port's). Nothing here knows a map.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { containerPaint } from './daylight.js';
import { vehiclePaint } from './vehicles_v2.js';

// solid containers are drawn as models; the thin walls of the open "hollow" containers stay boxes
export const isSolidContainer = (b) => b[6].startsWith("cont_") && b[3] - b[0] >= 2 && b[5] - b[2] >= 2 && b[4] - b[1] >= 2;
// open-ended containers: two thin cont_* side walls under a roof slab. Returns the boxes of each set
// and their outline [x0,0,z0,x1,roofTop,z1]; v2 draws them with the container model, doors left out.
export function hollowContainers(boxes) {
  const sets = [];
  for (const r of boxes) {
    if (r[6] !== 'roof' || Math.abs(r[1] - 2.6) > 0.05) continue;
    const walls = boxes.filter((b) => b[6].startsWith('cont_') && b[1] === 0 && !isSolidContainer(b)
      && b[0] >= r[0] - 0.01 && b[3] <= r[3] + 0.01 && b[2] >= r[2] - 0.01 && b[5] <= r[5] + 0.01);
    if (walls.length === 2) sets.push({ boxes: [r, ...walls], type: walls[0][6], outline: [r[0], 0, r[2], r[3], r[4], r[5]] });
  }
  return sets;
}
const TINT = { cont_red: 0xd08a78, cont_blue: 0x8fa9d6, cont_green: 0xffffff, cont_orange: 0xe0a46a };


// the files' models by name: { scene, box }
export async function loadProps(files) {
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  const T = {};
  await Promise.all(files.map(async (f) => {
    try {
      if (f === 'container') { // two lengths of it
        for (const [name, file] of [['container', 'container_20'], ['container40', 'container_40']]) {
          const { scene } = await loader.loadAsync(`/models/props/${file}.glb`);
          scene.traverse((o) => { if (o.isMesh) { o.castShadow = o.receiveShadow = true; o.material.vertexColors = false; o.material.side = THREE.FrontSide; } }); // (the colours say what is where: containerPaint)
          T[name] = { scene, box: visibleBox(scene) };
        }
        return;
      }
      if (f === 'timber') { // crates, three shapes of them, one set of boards (tools/blender/build_crates.py, tools/crate_wood.py)
        const map = new THREE.TextureLoader().load('/models/props/crate_wood.webp'); map.colorSpace = THREE.SRGBColorSpace; map.wrapS = THREE.RepeatWrapping; map.flipY = false; map.anisotropy = 8;
        const mat = new THREE.MeshStandardMaterial({ map, color: 0xe2dacb, roughness: 0.9, vertexColors: true }); mat.name = 'crate_timber';
        for (const name of ['timber_crate', 'timber_low', 'timber_long']) {
          const { scene } = await loader.loadAsync(`/models/props/${name}.glb`);
          scene.traverse((o) => { if (o.isMesh) { o.material = mat; o.castShadow = o.receiveShadow = true; } });
          T[name] = { scene, box: visibleBox(scene) };
        }
        return;
      }
      const g = await loader.loadAsync(`/models/props/${f}.glb`);
      if (f === 'dumpster') g.scene.traverse((o) => { if (/4Y/.test(o.name)) o.visible = false; if (o.isMesh) o.material.color.setRGB(1.75, 1.7, 1.55); }); // the file holds two, all but black
      if (f === 'dumpster') g.scene.rotation.y += 0.24; // and stands askew in it: it sat turned and too small in its box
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
  return T;
}

// what puts a model of T into root: fit(name, box, options)
export function fitter(T, root) {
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
  return fit;
}
// drums lying on their side: [x, z, yaw]; nearly along the box that stops one
export const lyingDrums = (boxes) => boxes.filter((b) => b[6] === 'fallen' && b[3] - b[0] < 1.2).map(([x0, , z0, x1, , z1]) => { const x = (x0 + x1) / 2, z = (z0 + z1) / 2; return [x, z, (x1 - x0 > z1 - z0 ? 0 : Math.PI / 2) + 0.12 * Math.sin(x * 7 + z * 3)]; });
export const along = (b, n, fn) => { // split a box into n equal parts along its long axis
  const [x0, y0, z0, x1, y1, z1] = b, longX = x1 - x0 >= z1 - z0;
  for (let i = 0; i < n; i++) {
    const a = i / n, e = (i + 1) / n;
    if (longX) fn(x0 + (x1 - x0) * a, y0, z0, x0 + (x1 - x0) * e, y1, z1);
    else fn(x0, y0, z0 + (z1 - z0) * a, x1, y1, z0 + (z1 - z0) * e);
  }
};

// a crate's box: one crate, or several side by side; the long low ones have a model of their own
let turned = 0;
export function crate([x0, y0, z0, x1, y1, z1], fit) {
  const W = x1 - x0, D = z1 - z0, long = Math.max(W, D), short = Math.min(W, D), low = (y1 - y0) / short < 0.85, one = low && long / short > 1.6 && long / short < 2.2;
  along([x0, y0, z0, x1, y1, z1], one ? 1 : Math.max(1, Math.round(long / short)), (...q) => fit(one ? 'timber_long' : low ? 'timber_low' : 'timber_crate', ...q, { turn: (turned++ % 2) * Math.PI }));
}

// containers, drums, road barriers and dumpsters of a map's boxes; the others go to other(box)
export function placeBoxes(boxes, T, fit, other = () => {}) {
  let k = 0;
  for (const b of boxes) {
    const [x0, y0, z0, x1, y1, z1, type] = b;
    const L = Math.max(x1 - x0, z1 - z0);
    if (isSolidContainer(b)) {
      fit(L > 7 ? 'container40' : 'container', x0 + 0.01, y0 || 0.006, z0 + 0.01, x1 - 0.01, y1, z1 - 0.01, { tint: TINT[type], turn: (k++ % 2) * Math.PI });
    } else if (type === 'drum') {
      const h = fit(k++ % 3 ? 'Barrel_01' : 'barrel_03', x0, y0, z0, x1, y1, z1, { uniform: true, turn: k * 1.7 });
      if (h) h.userData.drum = true;
    } else if (type === 'barrier') {
      along(b, Math.max(1, Math.round(L / 1.55)), (a, by, c, d, ey, f) => fit('concrete_road_barrier', a, by, c, d, ey, f, { turn: (k++ % 2) * Math.PI }));
    } else if (type === 'bin') {
      fit('dumpster', x0, y0, z0, x1, y1, z1);
    } else other(b);
  }
  // (containers stand 6 mm off the ground: their feet, exactly on it, blinked through the asphalt)
  if (T.container) { // open containers: the same model without its doors and its closed end
    for (const name of ['container', 'container40']) {
      const open = T[name].scene.clone(true), shut = [];
      open.traverse((o) => { if (/^(doors|end)/.test(o.name)) shut.push(o); }); for (const o of shut) o.removeFromParent();
      let both; open.traverse((o) => { if (o.isMesh) { if (!both) { both = o.material.clone(); both.side = both.shadowSide = THREE.DoubleSide; } o.material = both; } }); // one sees and the sun meets both sides of its sheets
      T[name + '_open'] = { scene: open, box: visibleBox(open) };
    }
    for (const { type, outline: [a, b, c, d, e, f] } of hollowContainers(boxes)) fit(Math.max(d - a, f - c) > 7 ? 'container40_open' : 'container_open', a, b || 0.006, c, d, e, f, { tint: TINT[type] });
  }
}

// The generators were taxi yellow: a faded army green. After lambertAll(), which leaves a material with a shader of its own as it is: the
// generator's glass then stayed real glass, and for that three.js drew the whole map a second time.
function noYellow(root) {
  const done = new Set();
  root.traverse((o) => { const m = o.material; if (!o.isMesh || Array.isArray(m) || !/^portable_generator/.test(m.name) || done.has(m)) return; done.add(m); const before = m.onBeforeCompile, was = m.customProgramCacheKey();
    m.onBeforeCompile = (sh, r) => { before.call(m, sh, r); sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\n  { vec3 c = diffuseColor.rgb; float y = smoothstep(0.3, 0.6, (min(c.r, c.g * 1.5) - c.b) / max(c.r, 0.01)) * smoothstep(0.08, 0.2, c.r); diffuseColor.rgb = mix(c, vec3(0.14, 0.165, 0.13) * (0.35 + 1.4 * dot(c, vec3(0.3, 0.59, 0.11))), y); }'); };
    m.customProgramCacheKey = () => was + '_green'; });
}

// cell: metres; heavy models then go together per square of that size, instead of one by one
export function finishProps(root, { cell = 0 } = {}) { lambertAll(root); noYellow(root); containerPaint(root); rustDrums(root); rotPallets(root); rustWrecks(root); vehiclePaint(root, SKY_FILL); instanceAll(root, cell); }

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
    bool lid = abs(vDN.y) > 0.7; vec2 flat2 = vDL.xz / ${dy.toFixed(4)}; float ring = length(flat2);
    vec2 p = (lid ? flat2 * 5.0 : vec2(a * 9.0, h * 4.5)) + ${seed.toFixed(2)}; if (lid) { a = flat2.x * 0.6; h = 0.8 + flat2.y * 0.15; }
    float lum = dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11));
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(lum), 0.8) * 0.72;               // sun-faded, chalky paint
    float rust = smoothstep(0.44, 0.62, dfbm(p) + (1.0 - h) * 0.28 + (abs(vDN.y) > 0.7 ? 0.18 : 0.0));
    rust = max(rust, 0.6 * smoothstep(0.45, 0.68, dn(p * 5.0 + 9.0)) + 0.18);         // pitted all over: no side is clean
    float runs = smoothstep(0.62, 0.9, dn(vec2(a * 60.0 + ${seed.toFixed(2)}, 0.0))) * smoothstep(0.35, 1.0, h) * (0.6 + 0.4 * dn(vec2(a * 60.0, h * 8.0)));
    vec3 rc = texture2D(rustMap, vec2(a * 3.0, h * 1.5)).rgb * vec3(0.95, 0.74, 0.52);
    diffuseColor.rgb = mix(diffuseColor.rgb, rc, clamp(rust * 0.92 + runs * 0.55, 0.0, 1.0));
    diffuseColor.rgb *= 1.0 - 0.35 * smoothstep(0.55, 0.85, dfbm(p * 3.0 + 4.0));    // grime
    diffuseColor.rgb *= mix(0.42, 1.0, smoothstep(0.02, 0.2, h));                    // caked dirt at the foot
    if (lid) { float b = length(flat2 - vec2(0.17, 0.0)); diffuseColor.rgb *= (1.0 - 0.55 * (1.0 - smoothstep(0.006, 0.02, abs(ring - 0.27)))) * (1.0 - 0.6 * (1.0 - smoothstep(0.004, 0.014, abs(b - 0.035)))) * (0.8 + 0.35 * dn(flat2 * 9.0)); }   // rim and bung
  }`);
        };
        m.customProgramCacheKey = () => 'props_drum_rust2' + key;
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
function instanceAll(root, cell) {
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
  const heavy = (list) => (list[0].geometry.index ? list[0].geometry.index.count : list[0].geometry.attributes.position.count) / 3 * list.length > 40000, at = new THREE.Vector3();
  if (cell) for (const [key, list] of [...sets]) if (list.length > 1 && heavy(list)) { sets.delete(key);
    for (const o of list) { at.setFromMatrixPosition(o.matrixWorld); const k = `${key}|${Math.floor(at.x / cell)}|${Math.floor(at.z / cell)}`; if (!sets.has(k)) sets.set(k, []); sets.get(k).push(o); } }
  for (const list of sets.values()) {
    // heavy meshes keep one object per copy, so copies off screen are still culled one by one
    if (list.length < 2 || (!cell && heavy(list))) {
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

function visibleBox(scene) {
  scene.updateMatrixWorld(true);
  const b = new THREE.Box3();
  scene.traverse((o) => { if (o.isMesh && o.visible) { let p = o, vis = true; while (p) { if (!p.visible) vis = false; p = p.parent; } if (vis) b.union(new THREE.Box3().setFromObject(o)); } });
  return b;
}
