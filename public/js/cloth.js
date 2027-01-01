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
float gSkin = 0.0, gPore = 0.0;
float sh3(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
float sn3(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(sh3(i), sh3(i + vec3(1, 0, 0)), f.x), mix(sh3(i + vec3(0, 1, 0)), sh3(i + vec3(1, 1, 0)), f.x), f.y),
    mix(mix(sh3(i + vec3(0, 0, 1)), sh3(i + vec3(1, 0, 1)), f.x), mix(sh3(i + vec3(0, 1, 1)), sh3(i + vec3(1, 1, 1)), f.x), f.y), f.z); }
// a face in the field: blood under it in patches, freckled and sunburnt, pores close by, dirt smeared and sweated in (p: 1 = a fighter's height)
vec3 liveSkin(vec3 c, vec3 p) {
  float px = length(fwidth(p)), close = 1.0 - smoothstep(0.0003, 0.0011, px), b = 0.6 * sn3(p * 46.0) + 0.4 * sn3(p * 120.0), spots = sn3(p * 420.0);
  c *= mix(vec3(0.8, 0.77, 0.75), vec3(1.08, 1.05, 1.03), b); c.gb *= mix(vec2(1.06), vec2(0.93, 0.91), smoothstep(0.5, 0.8, sn3(p * 70.0 + 9.0)));
  c *= 1.0 - 0.2 * smoothstep(0.62, 0.8, spots) * (1.0 - smoothstep(0.0008, 0.0024, px));
  float dirt = smoothstep(0.5, 0.74, 0.62 * sn3(p * 27.0 + 3.0) + 0.38 * sn3(p * vec3(150.0, 90.0, 150.0)));
  c = mix(c, c * vec3(0.42, 0.38, 0.35) + vec3(0.012, 0.009, 0.006), dirt * 0.62);
  if (close > 0.0) { gPore = (0.6 * sn3(p * 1000.0) + 0.4 * sn3(p * 2100.0)) * close; c *= 1.0 - 0.3 * smoothstep(0.5, 0.15, gPore / close) * close; }
  return c; }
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
  c = mix(c, vec3(c.r, mix(c.gb, c.r * vec2(0.63, 0.47), 0.55)) * 0.84 * (0.8 + 0.35 * coarse), skin);                        // sunburnt, uneven skin
  gSkin = skin; if (skin > 0.02) c = mix(c, liveSkin(c, vCamo), skin);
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

// light on skin: bumps of the pores, a little light that goes in and comes out red where it turns away from the sun, sweat
export const SKIN_BUMPS = /* glsl */ `#include <normal_fragment_maps>
  if (gSkin > 0.3) { vec3 dx = dFdx(-vViewPosition), dy = dFdy(-vViewPosition), a = cross(dy, normal), b = cross(normal, dx); float d = dot(dx, a);
    normal = normalize(abs(d) * normal - sign(d) * 0.0006 * (dFdx(gPore) * a + dFdy(gPore) * b)); }`;
export const SKIN_LIGHT = /* glsl */ `#include <lights_fragment_end>
  #if NUM_DIR_LIGHTS > 0
  if (gSkin > 0.3) { vec3 sun = directionalLights[0].direction; float n = dot(normal, sun), lit = dot(reflectedLight.directDiffuse, vec3(0.33)) / max(dot(diffuseColor.rgb, vec3(0.33)), 0.02);
    reflectedLight.directDiffuse += diffuseColor.rgb * vec3(0.5, 0.11, 0.05) * smoothstep(-0.4, 0.05, n) * (1.0 - smoothstep(0.05, 0.5, n)) * gSkin * 0.22;
    reflectedLight.directDiffuse += vec3(0.11, 0.105, 0.1) * pow(max(dot(normal, normalize(sun + normalize(vViewPosition))), 0.0), 22.0) * min(lit, 1.0) * gSkin * (0.5 + gPore); }
  #endif`;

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
        .replace('#include <roughnessmap_fragment>', ROUGH).replace('#include <metalnessmap_fragment>', DULL)
        .replace('#include <normal_fragment_maps>', SKIN_BUMPS).replace('#include <lights_fragment_end>', SKIN_LIGHT);
    };
    m.customProgramCacheKey = () => 'worn_cloth2';
    m.needsUpdate = true;
  });
}
