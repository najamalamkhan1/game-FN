// The player's own arms with the assault rifle, SMG and pistol. Their packs have one smooth pink forearm and plain
// green gloves for everybody. Here the forearm wears the sleeve of the fighter who is played (camo skins too; Breach's
// are rolled up, as the model shows), with folds and weave; bare skin gets pores, hair and dirt, and the
// gloves the grain of worn leather. All of it is worked out in the shader: no picture is made or loaded for it but the
// two photos the fighters' cloth uses anyway. (The other three guns' arms have long sleeves and maps of their own.)
import * as THREE from 'three';
import { CAMOS } from '/shared/skins.js';
import { photo } from './photo_tex.js';

// colour of the lower sleeves in the outfits' own pictures (the middle one over the forearm)
const SLEEVE = { sarge: 0x585e47, dash: 0x46483b, atlas: 0x262724, breach: null, whisper: 0x574d3b, ranger: 0x6b6549 };

const NOISE = /* glsl */ `
float ah(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float an(vec3 x) { vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(ah(i), ah(i + vec3(1, 0, 0)), f.x), mix(ah(i + vec3(0, 1, 0)), ah(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(ah(i + vec3(0, 0, 1)), ah(i + vec3(1, 0, 1)), f.x), mix(ah(i + vec3(0, 1, 1)), ah(i + vec3(1, 1, 1)), f.x), f.y), f.z); }
// tilts the normal by a height (metres-like units of the view) read at this pixel and its neighbours
vec3 tilt(vec3 n, float h, float side) {
  vec3 dx = dFdx(-vViewPosition), dy = dFdy(-vViewPosition), a = cross(dy, n), b = cross(n, dx); float d = dot(dx, a) * side;
  return normalize(abs(d) * n - sign(d) * (dFdx(h) * a + dFdy(h) * b)); }
`;
const SKIN = /* glsl */ `
  float aHigh = 0.0, aRough = 0.6;
  { vec3 p = vArm; float along = p.x;
    if (sOn > 0.5 && vMapUv.x < 0.862) {                                       // the forearm: a sleeve
      // folds run round the arm, crowd together towards the glove, and break up along the way
      vec3 k = p + 0.05 * vec3(an(p * 13.0 + 7.0), an(p * 11.0 + 23.0), 0.0); k.x += 0.5 * p.y - 0.35 * p.z;   // bent and slanting, no two alike
      float big = abs(2.0 * an(k * vec3(30.0, 11.0, 11.0)) - 1.0), sml = abs(2.0 * an(k * vec3(74.0, 24.0, 24.0) + 5.0) - 1.0);
      float fold = clamp(pow(big, 0.6) * mix(0.8, 0.6, vCuff) + pow(sml, 0.7) * mix(0.35, 0.55, vCuff), 0.0, 1.0);   // creases between bulges
      vec2 q = vec2(along * 16.0, vMapUv.y * 34.0);
      float thread = dot(texture2D(aFab, q).rgb / max(aFabMean, vec3(0.02)), vec3(0.3, 0.59, 0.11));
      float a = an(p * 13.0 + 1.0), b = an(p * 17.0 + 9.0), c = an(p * 21.0 + 17.0);
      vec3 col = mix(sC0, sC1, smoothstep(0.48, 0.52, a)); col = mix(col, sC2, smoothstep(0.56, 0.6, b)); col = mix(col, sC3, smoothstep(0.62, 0.66, c));
      col = mix(col, vec3(dot(col, vec3(0.3, 0.59, 0.11))) * vec3(1.04, 1.0, 0.92), 0.42) * mix(1.0, thread, 1.7) * mix(0.28, 0.85, fold);   // washed out
      col = mix(col, vec3(0.185, 0.16, 0.128), 0.38 * smoothstep(0.45, 0.8, 0.6 * an(p * 30.0 + 40.0) + 0.4 * an(p * 90.0 + 4.0)) * (0.5 + 0.5 * thread));
      col *= mix(vec3(1.0), vec3(0.42, 0.37, 0.31), vCuff * vCuff * 0.8);        // greasy cuff, shade at the glove
      diffuseColor.rgb = col; aHigh = fold * 0.007 + thread * 0.0007; aRough = 0.93;
    } else {                                                                  // skin: blotchy, tanned, hairs and pores, dirty
      float blot = an(p * 22.0), fine = an(p * vec3(150.0, 260.0, 260.0)), pore = an(p * 420.0);
      vec3 col = diffuseColor.rgb; col = vec3(col.r, mix(col.gb, col.r * vec2(0.54, 0.36), 0.6)) * 0.62;
      col = mix(col, col * vec3(1.05, 0.8, 0.74), smoothstep(0.45, 0.8, blot) * 0.5);
      col *= 0.84 + 0.2 * fine + 0.14 * pore;
      float hair = smoothstep(0.7, 0.86, an(vec3(p.x * 60.0 + p.z * 90.0, p.y * 520.0, p.z * 520.0 - p.x * 90.0))) * step(vMapUv.x, 0.862);
      col = mix(col, vec3(0.05, 0.032, 0.02), hair * 0.4);
      col = mix(col, vec3(0.1, 0.08, 0.06), 0.55 * smoothstep(0.48, 0.78, an(p * 34.0 + 11.0)) + 0.4 * vCuff);
      diffuseColor.rgb = col; aHigh = (fine * 0.6 + pore * 0.4) * 0.0005; aRough = mix(0.5, 0.72, pore);
    } }`;
const GLOVE = /* glsl */ `
  float aHigh = 0.0, aRough = 0.8;
  { vec3 g = texture2D(aFab, vMapUv * 7.0).rgb / max(aFabMean, vec3(0.02)); float grain = dot(g, vec3(0.3, 0.59, 0.11)), dirt = an(vArm * 38.0), wear = an(vArm * 95.0 + 5.0);
    diffuseColor.rgb = mix(diffuseColor.rgb, sC0 * clamp(sqrt(dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11)) / 0.045), 0.45, 1.5), sOn);   // a camo skin's glove
    diffuseColor.rgb *= mix(1.0, grain, 0.9) * (0.72 + 0.5 * wear);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.17, 0.145, 0.115), 0.42 * smoothstep(0.5, 0.8, dirt));
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.03, 0.028, 0.024), 0.5 * smoothstep(0.55, 0.85, an(vArm * 27.0 + 21.0)));
    aHigh = grain * 0.0011; aRough = mix(0.62, 0.95, dirt); }`;

// the packs' materials as they load: a hand's or a glove's (others stay as they are)
export function armsFinish(m) {
  const hand = m.name === 'Hand_D'; if (!hand && m.name !== 'Glove_D') return;
  const p = photo(hand ? 'cotton_jersey' : 'fabric_leather_02'), sleeve = [0, 1, 2, 3].map(() => ({ value: new THREE.Color() })), on = { value: 0 };
  m.userData.sleeve = { colours: sleeve, on };
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { aFab: { value: p.map }, aFabMean: p.mean });
    Object.assign(sh.uniforms, { sC0: sleeve[0], sC1: sleeve[1], sC2: sleeve[2], sC3: sleeve[3], sOn: on });
    sh.vertexShader = sh.vertexShader.replace('void main() {', `${hand ? 'attribute float cuff;' : ''}\nvarying vec3 vArm;\nvarying float vCuff;\nuniform float sOn;\nvoid main() {`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
  vArm = position; vCuff = 0.0;
${hand ? '  if (uv.x < 0.862) { vCuff = cuff; transformed += normal * sOn * 0.011 * (1.0 - vCuff); } // cloth lies over the arm, its end is in the glove' : ''}`);
    sh.fragmentShader = sh.fragmentShader.replace('void main() {', `varying vec3 vArm;\nvarying float vCuff;\nuniform float sOn;\nuniform sampler2D aFab;\nuniform vec3 aFabMean, sC0, sC1, sC2, sC3;\n${NOISE}\nvoid main() {`)
      .replace('#include <map_fragment>', `#include <map_fragment>\n${hand ? SKIN : GLOVE}`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n  roughnessFactor = aRough;')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n  metalnessFactor = 0.0;')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n  normal = tilt(normal, aHigh, faceDirection);');
  };
  m.customProgramCacheKey = () => (hand ? 'arm_skin' : 'arm_glove');
  m.needsUpdate = true;
}

// the glove that goes with a camo skin: the same leather in another colour (skins.js)
export function gloveOf(m, colour) {
  const g = m.clone(); armsFinish(g); g.userData.sleeve.colours[0].value.set(colour); g.userData.sleeve.on.value = 1; return g;
}

// `cuff`: 0 up the arm, 1 at the glove. The forearm is cut open along its picture's edge: both sides of the cut must
// swell the same way and as far, or it gapes.
function closeSeam(geometry) {
  const { position: p, normal: n, uv } = geometry.attributes, cuff = new Float32Array(p.count), smooth = THREE.MathUtils.smoothstep;
  const at = new Map(), v = new THREE.Vector3(), key = (i) => [p.getX(i), p.getY(i), p.getZ(i)].map((x) => Math.round(x * 2e4)).join();
  for (let i = 0; i < p.count; i++) { const k = key(i); if (!at.has(k)) at.set(k, new THREE.Vector3()); const q = at.get(k); q.add(v.fromBufferAttribute(n, i)); q.cuff = Math.max(q.cuff || 0, smooth(uv.getX(i), 0.79, 0.845)); }
  for (let i = 0; i < p.count; i++) { const q = at.get(key(i)); v.copy(q).normalize(); n.setXYZ(i, v.x, v.y, v.z); cuff[i] = q.cuff; }
  n.needsUpdate = true; geometry.setAttribute('cuff', new THREE.BufferAttribute(cuff, 1));
}

// whose sleeve these arms wear: `model` is one viewmodel, `fighter` its owner, `skin` the camo
export function wearSleeve(model, fighter, skin) {
  model.traverse((o) => {
    if (!o.isMesh || !o.material.userData?.sleeve || o.material.name !== 'Hand_D') return;
    if (!o.geometry.userData.closed) { closeSeam(o.geometry); o.geometry.userData.closed = true; }
    const m = o.material, camo = CAMOS[skin]?.colors, plain = SLEEVE[fighter], s = m.userData.sleeve;
    s.on.value = plain === null ? 0 : 1;
    s.colours.forEach((c, i) => c.value.set(camo ? camo[i] : plain ?? 0));
  });
}
