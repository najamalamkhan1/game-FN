import * as THREE from 'three';
import { noiseLookup } from './noise_tex.js';

// Frame rate on ordinary laptops (measured on an Intel UHD 620, tools/mapv2/bench.mjs): two thirds of a frame or
// more is shading pixels, not triangles or draw calls. So: cheaper materials, and fewer pixels shaded twice.

// A face turned away from the sun gets none of it, so its shadow (17 reads) need not be looked up.
THREE.ShaderChunk.lights_fragment_begin = THREE.ShaderChunk.lights_fragment_begin.replaceAll(
  '( directLight.visible && receiveShadow ) ? getShadow( directionalShadowMap',
  '( directLight.visible && receiveShadow && dot( geometryNormal, directLight.direction ) > 0.0 ) ? getShadow( directionalShadowMap');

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
export function lightMaterials(root) {
  const done = new Map();
  const swap = (m) => {
    if (!m?.isMeshStandardMaterial || m.isMeshPhysicalMaterial || m.transparent) return m;
    if (!done.has(m)) {
      const l = new THREE.MeshLambertMaterial();
      THREE.Material.prototype.copy.call(l, m);
      for (const k of ['color', 'map', 'normalMap', 'normalMapType', 'normalScale', 'aoMap', 'aoMapIntensity', 'lightMap', 'lightMapIntensity',
        'emissive', 'emissiveMap', 'emissiveIntensity', 'alphaMap', 'flatShading', 'fog']) l[k] = m[k];
      if (!m.metalnessMap) l.color = m.color.clone().multiplyScalar(1 - 0.15 * m.metalness); // bare metal reads a little darker without its reflections
      const patch = m.onBeforeCompile, key = m.customProgramCacheKey();
      l.onBeforeCompile = (sh, r) => {
        patch.call(m, sh, r);
        sh.fragmentShader = sh.fragmentShader.replace('#include <lights_fragment_end>', SKY);
      };
      l.customProgramCacheKey = () => `light_${key}`;
      done.set(m, l);
    }
    return done.get(m);
  };
  root.traverse((o) => { if (o.isMesh) o.material = Array.isArray(o.material) ? o.material.map(swap) : swap(o.material); });
  // sharp-at-an-angle filtering is dear on laptop graphics: the ground keeps 4, the rest 2
  root.traverse((o) => { if (o.isMesh) for (const m of [].concat(o.material)) for (const k of ['map', 'normalMap', 'aoMap', 'emissiveMap'])
    if (m[k]) { const n = /^v2_(asphalt|slabs)$/.test(m.name) && k === 'map' ? 4 : 2; if (m[k].anisotropy > n) { m[k].anisotropy = n; if (m[k].image) m[k].needsUpdate = true; } } });
  // and every dirt, rust and crack shader reads its noise from a texture (noise_tex.js)
  const plain = THREE.Material.prototype.onBeforeCompile;
  root.traverse((o) => {
    if (o.isMesh) for (const m of [].concat(o.material)) {
      if (m.onBeforeCompile === plain || m.userData.noiseTex) continue;
      m.userData.noiseTex = true;
      const patch = m.onBeforeCompile, key = m.customProgramCacheKey();
      m.onBeforeCompile = (sh, r) => { patch.call(m, sh, r); noiseLookup(sh); };
      m.customProgramCacheKey = () => `nz_${key}`;
      m.needsUpdate = true;
    }
  });
}

// Opaque things are drawn nearest first, so what they hide is thrown away before it is shaded (three.js sorts by
// material first). The ground goes after the things standing on it, the sky last of all.
const LATE = new WeakMap();
const late = (m) => {
  if (!LATE.has(m)) LATE.set(m, /^v2_(asphalt|slabs)$/.test(m.name) ? 1 : m.side === THREE.BackSide && !m.depthWrite ? 2 : 0);
  return LATE.get(m);
};
export function nearestFirst(renderer) {
  renderer.setOpaqueSort((a, b) => a.groupOrder - b.groupOrder || a.renderOrder - b.renderOrder
    || late(a.material) - late(b.material) || a.z - b.z || a.id - b.id);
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
