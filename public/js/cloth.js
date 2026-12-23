// The fighters' outfits as clothes that have been worn for weeks. The models are clean and evenly lit; this adds the
// shade in folds and under pouches, dust from the boots up and on knees and elbows, grime on cuffs, hands and neck,
// rubbed edges, a cotton weave close by, and skin that is not one even pink. Where all that goes is worked out
// beforehand from the model's shape (tools/mapv2/bake_people.mjs), four bytes per vertex, so it costs next to nothing.
// The camo skins (skins.js) wear the same dirt over their pattern.
import * as THREE from 'three';
import { photo } from './photo_tex.js';

export const WORN_VERT = 'attribute vec4 worn;\nvarying vec4 vWorn;';
export const WORN_FRAG = /* glsl */ `
varying vec4 vWorn;
float isSkin(vec3 s) { return smoothstep(0.08, 0.14, s.r - s.g) * smoothstep(0.08, 0.14, s.r - s.b) * smoothstep(0.3, 0.38, s.r); }
// c: the colour so far, skin: 0..1, thread: the weave here (1 = mean), coarse: the same photo much larger
vec3 wornCloth(vec3 c, float skin, float thread, float coarse) {
  float l = dot(c, vec3(0.3, 0.59, 0.11)), cloth = 1.0 - skin;
  c *= mix(1.0, thread, 1.15 * cloth);
  c = mix(c, vec3(l) * vec3(1.02, 1.0, 0.95), 0.32 * cloth) * mix(1.0, 0.62, smoothstep(0.25, 0.75, l) * cloth);                                   // washed out, white is never white
  c = mix(c, c * 1.5 + 0.02, clamp(vWorn.w * 1.2, 0.0, 1.0) * cloth);                        // rubbed edges
  float grime = clamp(vWorn.z * (0.9 + 0.9 * coarse) - 0.12, 0.0, 1.0);
  c *= mix(vec3(1.0), vec3(0.4, 0.35, 0.29), grime * mix(0.85, 0.6, skin));
  float dust = clamp(vWorn.y * (0.7 + 1.2 * coarse) - 0.05, 0.0, 1.0);
  c = mix(c, vec3(0.185, 0.16, 0.128) * (0.6 + 0.4 * thread), dust * 0.72 * mix(1.0, 0.25, skin));
  c = mix(c, vec3(c.r, mix(c.gb, c.r * vec2(0.56, 0.38), 0.55)) * 0.86 * (0.8 + 0.35 * coarse), skin);                        // sunburnt, uneven skin
  return c * mix(1.0, mix(0.16, 0.5, skin), vWorn.x);                                           // a face stays readable under a helmet
}
`;
// the weave by the side the cloth faces most: one read instead of three, and its joints do not show
export const WEAVE = /* glsl */ `
vec2 sidePlane(vec3 p, vec3 n) { n = abs(n); return n.x > n.y && n.x > n.z ? p.zy : n.y > n.z ? p.xz : p.xy; }
float weaveAt(sampler2D t, vec3 mean, vec2 q) { return dot(texture2D(t, q).rgb / max(mean, vec3(0.02)), vec3(0.3, 0.59, 0.11)); }
`;
export const DULL = /* glsl */ `#include <metalnessmap_fragment>
  metalnessFactor *= 1.0 - clamp(vWorn.y * 2.5, 0.0, 0.95);`; // dust is no metal: without this it vanishes on High and Ultra
export const ROUGH = /* glsl */ `#include <roughnessmap_fragment>
  roughnessFactor = max(roughnessFactor, mix(0.74, 0.96, clamp(vWorn.y * 2.0, 0.0, 1.0)));`; // cloth and dusty gear do not shine

// gives a loaded outfit (before anyone wears it) its worn look; without the file it stays as it was
export async function wornOutfit(scene, name) {
  const res = await fetch(`/models/local/worn_${name}.bin`); if (!res.ok) return;
  const data = new Uint8Array(await res.arrayBuffer());
  scene.traverse((o) => {
    if (!o.isSkinnedMesh || o.geometry.attributes.position.count * 4 !== data.length) return;
    o.geometry.setAttribute('worn', new THREE.BufferAttribute(data, 4, true));
    o.geometry.computeBoundingBox(); const b = o.geometry.boundingBox;
    const m = o.material, fab = photo('cotton_jersey'), uni = { cFab: { value: fab.map }, cFabMean: fab.mean, cK: { value: 1 / (b.max.y - b.min.y) } };
    m.userData.worn = true;
    m.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, uni);
      sh.vertexShader = sh.vertexShader.replace('void main() {', `uniform float cK;\nvarying vec3 vCamo;\nvarying vec3 vCamoN;\n${WORN_VERT}\nvoid main() {`)
        .replace('#include <begin_vertex>', '#include <begin_vertex>\n  vCamo = position * cK; vCamoN = normal; vWorn = worn;');
      sh.fragmentShader = sh.fragmentShader.replace('void main() {', `varying vec3 vCamo;\nvarying vec3 vCamoN;\nuniform sampler2D cFab;\nuniform vec3 cFabMean;\n${WORN_FRAG}\n${WEAVE}\nvoid main() {`)
        .replace('#include <map_fragment>', `#include <map_fragment>
  { vec2 q = sidePlane(vCamo, vCamoN);
    diffuseColor.rgb = wornCloth(diffuseColor.rgb, isSkin(pow(max(diffuseColor.rgb, vec3(0.0)), vec3(1.0 / 2.2))), weaveAt(cFab, cFabMean, q * 38.0), clamp(weaveAt(cFab, cFabMean, q * 3.1) * 2.0 - 1.5, 0.0, 1.0)); }`)
        .replace('#include <roughnessmap_fragment>', ROUGH).replace('#include <metalnessmap_fragment>', DULL);
    };
    m.customProgramCacheKey = () => 'worn_cloth';
    m.needsUpdate = true;
  });
}
