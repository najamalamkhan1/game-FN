// Camo skins (shared/skins.js) drawn on the fighters' outfits.
// The outfits are Meshy models with one scattered texture atlas, so camo cannot be painted in UV space: it is
// worked out from the bind-pose position of each point on the body (it moves with the body, no seams), and laid
// over the cloth only: skin and hair keep the model's colour. The cloth keeps its own folds, straps and seams
// (its light and dark), and a real cotton weave photo (Poly Haven, CC0) gives the fabric its grain.
import * as THREE from 'three';
import { CAMOS } from '/shared/skins.js';
import { photo } from './photo_tex.js';
import { WORN_VERT, WORN_FRAG, ROUGH, DULL, SKIN_BUMPS, SKIN_LIGHT } from './cloth.js';
import { gloveOf } from './arms_finish.js';

const PATTERN = { blots: 0, digital: 1, tiger: 2 };
// Gloves are too small for a camo pattern (one patch covers a hand: white, blue or green hands), and real ones are plain:
// one dark, dull colour that goes with the outfit.
const GLOVES = { night: 0x161616, urban: 0x2f3030, digital: 0x2d2d2b, tiger: 0x2a2926, woodland: 0x322d25, desert: 0x655541, arctic: 0x3f4142, rust: 0x2c221b, forest: 0x272724, snow: 0x4c4e4e };
const KIND = { cloth: 0, gun: 1, glove: 2 };
const cache = new Map(); // `${material.uuid}:${skin}` -> material

const GLSL = /* glsl */ `
varying vec3 vCamo;
varying vec3 vCamoN;
uniform vec3 cC0, cC1, cC2, cC3, cGlove;
uniform float cLum;
uniform sampler2D cFab;
uniform vec3 cFabMean;
float ch3(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float cn3(vec3 x) { vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(ch3(i), ch3(i + vec3(1, 0, 0)), f.x), mix(ch3(i + vec3(0, 1, 0)), ch3(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(ch3(i + vec3(0, 0, 1)), ch3(i + vec3(1, 0, 1)), f.x), mix(ch3(i + vec3(0, 1, 1)), ch3(i + vec3(1, 1, 1)), f.x), f.y), f.z); }
float cf3(vec3 p) { return 0.55 * cn3(p) + 0.3 * cn3(p * 2.1 + 3.0) + 0.15 * cn3(p * 4.3 + 7.0); }
float edge(float v, float t) { return smoothstep(t - 0.012, t + 0.012, v); }
vec3 camo(vec3 p) {
#if CAMO_PATTERN == 1
  p = floor(p * 60.0) / 60.0;                                  // printed in blocks
#endif
  vec3 c = cC0;
#if CAMO_PATTERN == 2
  c = mix(c, cC1, edge(cf3(p * 8.0 + 1.0), 0.5));
  float s = sin(p.y * 60.0 + cf3(p * 6.0) * 9.0 + cn3(p * 3.0) * 5.0);    // torn horizontal stripes
  float br = cf3(p * 6.0 + 5.0);
  c = mix(c, cC2, edge(s, 0.2) * edge(br, 0.44));
  c = mix(c, cC3, edge(s, 0.55) * edge(br, 0.4));
#else
  c = mix(c, cC1, edge(cf3(p * 9.0 + 1.0), 0.5));               // patches a hand to a forearm long, then smaller ones over them
  c = mix(c, cC2, edge(cf3(p * 11.0 + 9.0), 0.55));
  c = mix(c, cC3, edge(cf3(p * 13.0 + 17.0), 0.6));
#endif
  return c;
}
`;

const lums = new WeakMap(); // reading a picture back takes long, so once per picture (and in the menu: warmShaders)
function clothLum(tex) {
  const img = tex?.image; if (!img) return 0.2;
  if (!lums.has(tex.source)) lums.set(tex.source, readLum(img)); // (the source: its picture is swapped for its file, picture_files.js)
  return lums.get(tex.source);
}
function readLum(img) { // mean light of the outfit's cloth (not skin), so the camo keeps the same brightness
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0, 64, 64);
  const d = g.getImageData(0, 0, 64, 64).data; let sum = 0, n = 0;
  for (let i = 0; i < d.length; i += 4) {
    const r = d[i] / 255, gg = d[i + 1] / 255, b = d[i + 2] / 255;
    if (r - gg > 0.12 && r - b > 0.12 && r > 0.35) continue; // skin
    sum += 0.3 * Math.pow(r, 2.2) + 0.59 * Math.pow(gg, 2.2) + 0.11 * Math.pow(b, 2.2); n++;
  }
  return n ? sum / n : 0.2;
}

function camoMaterial(src, skin, height, kind = 'cloth') {
  const key = `${src.uuid}:${skin}:${kind}:${height.toFixed(4)}`;
  if (cache.has(key)) return cache.get(key);
  const def = CAMOS[skin], mat = src.clone(), fab = photo('cotton_jersey');
  const col = (h) => new THREE.Color(h); // hex as sRGB -> linear working colour
  const uni = {
    cC0: { value: col(def.colors[0]) }, cC1: { value: col(def.colors[1]) }, cC2: { value: col(def.colors[2]) }, cC3: { value: col(def.colors[3]) },
    cLum: { value: clothLum(src.map) }, cFab: { value: fab.map }, cFabMean: fab.mean, cGlove: { value: col(GLOVES[skin] ?? 0x2b2c2d) }, cK: { value: 1 / height },
  };
  mat.defines = { ...(mat.defines || {}), CAMO_PATTERN: PATTERN[def.pattern], CAMO_GUN: KIND[kind] };
  const wear = kind === 'gun' && src.userData.wearMap; if (wear) mat.defines.CAMO_WEAR = 1; // gun_finish.js: where the steel shows
  const worn = kind === 'cloth' && src.userData.worn; if (worn) mat.defines.CAMO_WORN = 1; // cloth.js: dust and grime over the pattern
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uni);
    sh.vertexShader = sh.vertexShader.replace('void main() {', `uniform float cK;\nvarying vec3 vCamo;\nvarying vec3 vCamoN;\n${worn ? WORN_VERT : ''}\nvoid main() {`)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n  vCamo = position * cK; vCamoN = normal;' + (worn ? ' vWorn = worn;' : ''));
    sh.fragmentShader = sh.fragmentShader.replace('void main() {', `${GLSL}${worn ? WORN_FRAG : ''}\nvoid main() {`).replace('#include <roughnessmap_fragment>', worn ? ROUGH : '#include <roughnessmap_fragment>').replace('#include <metalnessmap_fragment>', worn ? DULL : '#include <metalnessmap_fragment>')
      .replace('#include <normal_fragment_maps>', worn ? SKIN_BUMPS : '#include <normal_fragment_maps>').replace('#include <lights_fragment_end>', worn ? SKIN_LIGHT : '#include <lights_fragment_end>')
      .replace('#include <map_fragment>', `#include <map_fragment>
  { vec3 base = diffuseColor.rgb, s = pow(max(base, vec3(0.0)), vec3(1.0 / 2.2));
    float skin = smoothstep(0.08, 0.14, s.r - s.g) * smoothstep(0.08, 0.14, s.r - s.b) * smoothstep(0.3, 0.38, s.r);
    float hair = (1.0 - smoothstep(0.32, 0.42, s.r)) * smoothstep(0.04, 0.08, s.r - s.g) * smoothstep(0.06, 0.1, s.r - s.b);
    float cloth = (1.0 - skin) * (1.0 - hair);
#if CAMO_GUN == 1
    cloth = 0.88;                                                             // a painted wrap over the whole gun
#endif
    float l = dot(base, vec3(0.3, 0.59, 0.11));
    float det = pow(clamp(l / max(cLum, 0.005), 0.3, 1.9), 0.5);           // the cloth's own folds, straps and seams
    vec3 n = normalize(vCamoN), w = pow(abs(n), vec3(4.0)); w /= w.x + w.y + w.z;
    vec3 P = vCamo * 38.0;                                                    // cotton weave, about 5 cm a repeat
    vec3 fb = texture2D(cFab, P.zy).rgb * w.x + texture2D(cFab, P.xz).rgb * w.y + texture2D(cFab, P.xy).rgb * w.z;
    float weave = mix(1.0, dot(fb / max(cFabMean, vec3(0.02)), vec3(0.3, 0.59, 0.11)), 0.35);
#if CAMO_GUN == 1
    weave = 1.0; det = pow(clamp(l / max(cLum, 0.005), 0.25, 2.2), 0.7);     // paint on metal: no weave, the gun's own edges and parts show
#endif
    vec3 cam = camo(vCamo) * det * weave;
#if CAMO_GUN == 1
    cam = mix(vec3(dot(cam, vec3(0.3, 0.59, 0.11))), cam, 0.7) * 0.5;      // paint on a gun: flat, dull, darker than cloth
#endif
#if CAMO_GUN == 2
    cam = cGlove * mix(1.0, det, 0.7) * mix(1.0, weave, 2.2);
#endif
    float worn = smoothstep(0.55, 0.85, cf3(vCamo * 9.0 + 31.0)) * 0.25;   // faded, dirty in places
#if CAMO_GUN == 2
    worn = 0.0;
#endif
#if defined(CAMO_WEAR) && defined(USE_METALNESSMAP)
    worn = max(worn, texture2D(metalnessMap, vMetalnessMapUv).b);            // the paint is rubbed off the edges too
#endif
    cam = mix(cam, base, worn);
    diffuseColor.rgb = mix(base, cam, cloth * (CAMO_GUN == 2 ? 1.0 : 0.94));
#ifdef CAMO_WORN
    diffuseColor.rgb = wornCloth(diffuseColor.rgb, skin, 1.0, clamp(cf3(vCamo * 21.0) * 1.6 - 0.3, 0.0, 1.0));
#endif
  }`); // (gloves: nothing of the green cloth they were)
  };
  mat.customProgramCacheKey = () => `camo_${def.pattern}_${kind}${wear ? '_worn' : ''}${worn ? '_cloth' : ''}`; // the colours are uniforms: skins of one pattern share a shader
  mat.needsUpdate = true;
  cache.set(key, mat);
  return mat;
}

// Dress a fighter's outfit (the Meshy model under the animated skeleton) in a camo skin.
export function applySkin(outfit, skin) {
  if (!outfit || !CAMOS[skin]) return;
  let height = 0;
  outfit.traverse((o) => {
    if (!o.isSkinnedMesh) return;
    if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
    const b = o.geometry.boundingBox; height = Math.max(height, b.max.y - b.min.y);
  });
  if (!height) return;
  outfit.traverse((o) => { if (o.isSkinnedMesh && o.name !== 'armband') o.material = Array.isArray(o.material) ? o.material.map((m) => camoMaterial(m, skin, height)) : camoMaterial(o.material, skin, height); });
}

// Guns (and the first-person arms that come with them): the same camo as the fighter wears, as a painted wrap.
// Lenses, reticles and rounds keep their own look; bare hands keep theirs, gloves get a plain colour (GLOVES).
const KEEP = /lens|reticle|bullet|slug|^hand/i, ARMS = /arm|hand|glove/i;
export function applyGunSkin(root, skin) {
  if (!root || !CAMOS[skin]) return;
  const size = new Map(); // material -> largest part using it, in its own geometry units
  root.traverse((o) => {
    if (!o.isMesh) return;
    if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
    const b = o.geometry.boundingBox, d = Math.max(b.max.x - b.min.x, b.max.y - b.min.y, b.max.z - b.min.z);
    for (const m of [].concat(o.material)) size.set(m, Math.max(size.get(m) || 0, d));
  });
  root.traverse((o) => {
    if (!o.isMesh) return;
    const swap = (m) => {
      const n = m.name || '';
      if (KEEP.test(n) || !size.get(m) || m.userData.camo) return m;
      const c = m.name === 'Glove_D' ? gloveOf(m, GLOVES[skin] ?? 0x2b2c2d) : camoMaterial(m, skin, ARMS.test(n) ? size.get(m) * 2.5 : size.get(m), ARMS.test(n) ? 'glove' : 'gun');
      c.userData.camo = true;
      return c;
    };
    o.material = Array.isArray(o.material) ? o.material.map(swap) : swap(o.material);
  });
}
