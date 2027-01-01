import * as THREE from 'three';
import { noiseLookup } from './noise_tex.js';
import { daylight } from './daylight.js';

// Frame rate on ordinary laptops (measured on an Intel UHD 620, tools/mapv2/bench.mjs): two thirds of a frame or
// more is shading pixels, not triangles or draw calls. So: cheaper materials, and fewer pixels shaded twice.

// A face turned away from the sun gets none of it, so its shadow (17 reads) need not be looked up.
THREE.ShaderChunk.lights_fragment_begin = THREE.ShaderChunk.lights_fragment_begin.replaceAll(
  '( directLight.visible && receiveShadow ) ? getShadow( directionalShadowMap',
  '( directLight.visible && receiveShadow && dot( geometryNormal, directLight.direction ) > 0.0 ) ? getShadow( directionalShadowMap');

// Of the 17 reads of a shadow lookup the four corners and the middle come first. Where all five agree, as nearly
// everywhere (full sun, full shade), the other twelve are left out; along a shadow's edge the picture stays the same.
THREE.ShaderChunk.shadowmap_pars_fragment = THREE.ShaderChunk.shadowmap_pars_fragment.replace('float getShadow(', `float shAt(sampler2D m, vec2 uv, float z) { return step(z, unpackRGBAToDepth(textureLod(m, uv, 0.0))); }
	float getShadow(`).replace(/shadow = \(\s*texture2DCompare[\s\S]*?\) \* \( 1\.0 \/ 17\.0 \);/, `vec2 c = shadowCoord.xy; float z = shadowCoord.z;
			float few = shAt(shadowMap, c + vec2(dx0, dy0), z) + shAt(shadowMap, c + vec2(dx1, dy0), z) + shAt(shadowMap, c, z) + shAt(shadowMap, c + vec2(dx0, dy1), z) + shAt(shadowMap, c + vec2(dx1, dy1), z);
			if (few < 0.5) shadow = 0.0; else if (few < 4.5) shadow = (few
				+ shAt(shadowMap, c + vec2(0.0, dy0), z) + shAt(shadowMap, c + vec2(dx2, dy2), z) + shAt(shadowMap, c + vec2(0.0, dy2), z) + shAt(shadowMap, c + vec2(dx3, dy2), z)
				+ shAt(shadowMap, c + vec2(dx0, 0.0), z) + shAt(shadowMap, c + vec2(dx2, 0.0), z) + shAt(shadowMap, c + vec2(dx3, 0.0), z) + shAt(shadowMap, c + vec2(dx1, 0.0), z)
				+ shAt(shadowMap, c + vec2(dx2, dy3), z) + shAt(shadowMap, c + vec2(0.0, dy3), z) + shAt(shadowMap, c + vec2(dx3, dy3), z) + shAt(shadowMap, c + vec2(0.0, dy1), z)) / 17.0;`);

// What the PBR materials also gave, as a few sums instead of an environment map: the light yard.hdr sends from each
// of six directions (its cosine-weighted average x the scene's environmentIntensity .55), the pale sheen of that
// light on any surface, stronger at a glancing angle, and of the sun. Without the sheen dark, dirty floors turn
// nearly black. The numbers in the last three lines are fitted to pictures of the old look (bench.mjs OLD= SHOTS=).
const SKY = `#include <lights_fragment_end>
  { vec3 nW = inverseTransformDirection(normal, viewMatrix), n2 = nW * nW;
    vec3 sky = n2.x * (nW.x > 0.0 ? vec3(0.464, 0.464, 0.427) : vec3(0.256, 0.27, 0.254))
      + n2.y * (nW.y > 0.0 ? vec3(0.696, 0.734, 0.722) : vec3(0.209, 0.203, 0.167))
      + n2.z * (nW.z > 0.0 ? vec3(0.351, 0.36, 0.33) : vec3(0.347, 0.344, 0.329));
    float g = 1.0 - saturate(dot(normal, geometryViewDir)); g *= g * g;
    reflectedLight.indirectDiffuse += sky * (diffuseColor.rgb * 0.86 + 0.018 + 0.021 * g);
    reflectedLight.directDiffuse += reflectedLight.directDiffuse / max(diffuseColor.rgb, vec3(0.004)) * 0.043; }`;

// Every PBR material of the map becomes Lambert: same colour, normal, AO and light maps, same shader patches (dirt,
// photos, rust, the ground's layers), no environment, roughness or metalness reads. See-through parts (windows, puddles) stay.
const plainOf = new Map(), pbrOf = new Map(); // a PBR material -> its cheap one, and back (Ultra shows the PBR ones)
const cheap = (m) => {
    if (!m?.isMeshStandardMaterial || m.isMeshPhysicalMaterial || m.transparent) return m;
    if (!plainOf.has(m)) {
      const l = new THREE.MeshLambertMaterial();
      THREE.Material.prototype.copy.call(l, m);
      for (const k of ['color', 'map', 'normalMap', 'normalMapType', 'normalScale', 'aoMap', 'aoMapIntensity', 'lightMap', 'lightMapIntensity',
        'emissive', 'emissiveMap', 'emissiveIntensity', 'alphaMap', 'flatShading', 'fog']) l[k] = m[k];
      if (!m.metalnessMap) l.color = m.color.clone().multiplyScalar(1 - 0.15 * m.metalness); // bare metal reads a little darker without its reflections
      if (m.defines) { l.defines = { ...m.defines }; delete l.defines.STANDARD; }
      const patch = m.onBeforeCompile, key = m.customProgramCacheKey();
      l.onBeforeCompile = (sh, r) => {
        patch.call(m, sh, r);
        sh.fragmentShader = sh.fragmentShader.replace('#include <lights_fragment_end>', SKY);
      };
      l.customProgramCacheKey = () => `light_${key}`;
      plainOf.set(m, l); pbrOf.set(l, m);
    }
    return plainOf.get(m);
};
const each = (root, f) => root.traverse((o) => { if (o.isMesh) o.material = Array.isArray(o.material) ? o.material.map(f) : f(o.material); });
// put on the materials of a level: the map's, or a fighter's (High already gives those the PBR ones)
export const dressed = (m, pbr) => (pbr ? pbrOf.get(m) || m : cheap(m));
export function dressFor(root, pbr) { each(root, (m) => dressed(m, pbr)); }
export function lightMaterials(root) {
  each(root, cheap);
  // sharp-at-an-angle filtering is dear on laptop graphics: the ground keeps 4, the rest 2
  root.traverse((o) => { if (o.isMesh) for (const m of [].concat(o.material)) for (const k of ['map', 'normalMap', 'aoMap', 'emissiveMap'])
    if (m[k]) { const n = /^v2_(asphalt|slabs)$/.test(m.name) && k === 'map' ? 4 : /^Platform_floor/.test(m.name) ? 8 : 2; if (m[k].anisotropy > n || (n === 8 && m[k].anisotropy !== 8)) { m[k].anisotropy = n; if (m[k].image) m[k].needsUpdate = true; } } });
  // and every dirt, rust and crack shader reads its noise from a texture (noise_tex.js)
  const plain = THREE.Material.prototype.onBeforeCompile;
  root.traverse((o) => {
    if (o.isMesh) for (const m of [].concat(o.material).flatMap((q) => (pbrOf.has(q) ? [q, pbrOf.get(q)] : [q]))) {
      if (m.onBeforeCompile === plain || m.userData.noiseTex) continue;
      m.userData.noiseTex = true;
      const patch = m.onBeforeCompile, key = m.customProgramCacheKey();
      m.onBeforeCompile = (sh, r) => { patch.call(m, sh, r); noiseLookup(sh); };
      m.customProgramCacheKey = () => `nz_${key}`;
      m.needsUpdate = true;
    }
  });
  daylight(root, (q) => (pbrOf.has(q) ? [q, pbrOf.get(q)] : [q]));
}

// Opaque things are drawn nearest first, so what they hide is thrown away before it is shaded (three.js sorts by
// material first). The ground goes after the things standing on it, then the city, the sky last of all. Each material of the
// city has one fixed place: some of its house fronts lie exactly on each other, and the last one drawn is the one seen
// (sorted by distance a house went from white to black as the player looked down).
const LATE = new WeakMap();
const late = (m) => {
  if (!LATE.has(m)) LATE.set(m, /^v2_(asphalt|slabs)$/.test(m.name) ? 1 : m.side === THREE.BackSide && !m.depthWrite ? 2
    : /^(modular_|city_|exterior_)/.test(m.name) ? 1.9 - m.id * 1e-6 : 0);
  return LATE.get(m);
};
// What lies below the street (the metro and its stairwells) goes after the ground that covers it: before it, a stairwell's
// walls were shaded all the way under the yard and then painted over, 3 to 5 ms of a frame on laptop graphics. Not from inside
// a stairwell, though: there its walls are the nearest thing, and the ground behind them is what must wait (2 ms).
let above = true; // the eye is not below the top of a stairwell's walls, 1 m above the street (crouching in the yard: 1.0)
const BELOW = new WeakMap(), box = new THREE.Box3();
const below = (o) => {
  if (!BELOW.has(o)) {
    let is = false; const g = o.geometry;
    if (o.isMesh && !o.isSkinnedMesh && g?.attributes.position) {
      if (o.isInstancedMesh) { if (!o.boundingBox) o.computeBoundingBox(); box.copy(o.boundingBox); } else { if (!g.boundingBox) g.computeBoundingBox(); box.copy(g.boundingBox); }
      box.applyMatrix4(o.matrixWorld); is = box.min.y < -1 && box.min.y + box.max.y < -1;
    }
    BELOW.set(o, is);
  }
  return BELOW.get(o);
};
const turn = (q) => late(q.material) || (above && below(q.object) ? 1.5 : 0);
// Within one band of distance (each half as far again) things of one material stay together: fewer switches to send.
const band = (z) => Math.floor(-2.5 * Math.log2(Math.max(1.00055 - z, 1e-5))); // z: 0..1 depth of a 0.14..510 camera
export function nearestFirst(renderer, scene) {
  const eye = new THREE.Vector3(); scene.onBeforeRender = (r, s, camera) => { above = eye.setFromMatrixPosition(camera.matrixWorld).y > .95; };
  renderer.setOpaqueSort((a, b) => a.groupOrder - b.groupOrder || a.renderOrder - b.renderOrder
    || turn(a) - turn(b) || band(a.z) - band(b.z) || a.material.id - b.material.id || a.z - b.z || a.id - b.id);
}

// The graphics levels of the Settings screen. scale: share of the usual resolution; floor: how far the adaptive
// resolution may go down; pieces: a crumb of rubble is drawn up to this many times its own radius away.
// sharp: anisotropy of the map's textures; shadow: size of the sun's shadow map; light: explosions and muzzle flashes
// light up the map; pbr: real reflections on 1 = fighters, 2 = the map too; smooth: edge smoothing
// (edges.js; 'soft': found in the finished picture, for next to nothing); post: contact shading, glow, lens (post.js). No level hides anything one could
// be shot from, or shows a fighter another level does not.
// Ultra may go down to Medium's resolution, and then smooths edges with 2 samples instead of 4 (post.js): on a slow card
// that is a third of its frame time; a fast one never gets there.
export const LEVELS = {
  low: { scale: 0.85, floor: 0.66, pieces: 110, sharp: 2, shadow: 2048, light: false, pbr: 0, smooth: 'soft', post: false },
  medium: { scale: 1, floor: 0.84, pieces: 200, sharp: 2, shadow: 2048, light: false, pbr: 0, smooth: 'soft', post: false },
  high: { scale: 1.34, floor: 0.7, pieces: 350, sharp: 8, shadow: 4096, light: true, pbr: 1, smooth: true, post: false },
  ultra: { scale: 1.34, floor: 0.75, pieces: 700, sharp: 16, shadow: 4096, light: true, pbr: 2, smooth: true, post: true },
};
export const graphics = { level: 'medium' };

// A card that is slower than the screen gets a queue of frames, and now and then the browser stops for all of it: 70 to 120 ms.
// So no frame is begun while the third one back is unfinished. (BEHIND, ms: on a fast screen three frames are over sooner than the
// card can say so. An answer that never comes, STUCK, holds nothing up.) README, "Long frames on High"
const AHEAD = 3, BEHIND = 40, STUCK = 500;
export function frameQueue(gl) {
  let queue = []; gl.canvas.addEventListener('webglcontextlost', () => { queue = []; });
  return {
    full() {
      while (queue.length && (gl.getSyncParameter(queue[0].sync, gl.SYNC_STATUS) === gl.SIGNALED || performance.now() - queue[0].at > STUCK)) gl.deleteSync(queue.shift().sync);
      return queue.length >= AHEAD && performance.now() - queue[0].at > BEHIND;
    },
    sent() { const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); if (sync) queue.push({ sync, at: performance.now() }); gl.flush(); },
  };
}

// textures sharper at an angle: a setting of the texture on the card. (three.js would send every picture again for it.)
export function sharpen(root, n, renderer) {
  const seen = new Set(), gl = renderer.getContext(), ext = gl.getExtension('EXT_texture_filter_anisotropic'), most = renderer.capabilities.getMaxAnisotropy();
  root.traverse((o) => { if (o.isMesh) for (const m of [].concat(o.material)) for (const k of ['map', 'normalMap', 'aoMap', 'roughnessMap']) {
    const t = m[k]; if (!t || seen.has(t) || !t.image) continue;
    seen.add(t); t.userData.low ??= t.anisotropy; const want = n > 2 ? n : t.userData.low;
    if (t.anisotropy === want) continue; t.anisotropy = want;
    const on = renderer.properties.get(t).__webglTexture; if (on && ext) { renderer.state.bindTexture(gl.TEXTURE_2D, on); gl.texParameterf(gl.TEXTURE_2D, ext.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(want, most)); }
  } });
}

// Underground, an unseen lid at street level hides the whole yard from the graphics card before any of it is
// shaded; it is open over the two stairwells (x 4..8, |z| 21..32.5). Shown only while the camera is below it.
export function streetLid() {
  const lid = new THREE.Group(); lid.name = 'street_lid'; lid.visible = false;
  const mat = new THREE.MeshBasicMaterial({ colorWrite: false, side: THREE.DoubleSide });
  for (const [x, z, X, Z] of [[-60, -60, 60, -32.5], [-60, 32.5, 60, 60], [-60, -32.5, 4, 32.5], [8, -32.5, 60, 32.5], [4, -21, 8, 21]]) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(X - x, Z - z).rotateX(-Math.PI / 2), mat);
    m.position.set((x + X) / 2, -0.06, (z + Z) / 2); m.renderOrder = -10; lid.add(m);
  }
  return lid;
}
