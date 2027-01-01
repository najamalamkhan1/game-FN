// How daylight falls on the map: containers in real, faded paint; walls and ground lit by the part of the sky they
// can see and by the sunlit ground beside them; a sheen of the sky on every surface, and the sky itself in the windows.
import * as THREE from 'three';

// ---- the camera: a film's curve instead of every colour as bright and as pure as it comes. Blacks sit deeper, highlights roll off and
// lose their colour, all colours are a little tired. Every level draws through it (it stands in for three's CustomToneMapping).
THREE.ShaderChunk.tonemapping_pars_fragment = THREE.ShaderChunk.tonemapping_pars_fragment.replace(/vec3 CustomToneMapping\(\s*vec3 color\s*\)\s*\{[^}]*\}/, `vec3 CustomToneMapping(vec3 color) {
  color *= toneMappingExposure; float l = dot(color, vec3(0.2126, 0.7152, 0.0722));
  color = max(mix(vec3(l), color, 0.9), 0.0);
  vec3 x = color * 0.74, f = (x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14);
  float m = dot(f, vec3(0.2126, 0.7152, 0.0722));
  f = mix(f, vec3(m), 0.45 * smoothstep(0.55, 1.0, m));                     // bright things bleach
  f *= mix(vec3(0.95, 1.0, 1.05), vec3(1.035, 1.0, 0.94), smoothstep(0.05, 0.6, m)); // cool in the shade, warm in the sun
  return clamp(f, 0.0, 1.0); }`);
// the sky's picture is postcard blue: hazier, and pale over the horizon
export function hazySky(m, tone = [0.98, 1, 1.01]) {
  m.onBeforeCompile = (sh) => { sh.vertexShader = sh.vertexShader.replace('void main() {', 'varying float vHigh;\nvoid main() {\n  vHigh = normalize(position).y;');
    sh.fragmentShader = sh.fragmentShader.replace('void main() {', 'varying float vHigh;\nvoid main() {').replace('#include <map_fragment>', `#include <map_fragment>
  { float l = dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11)); vec3 c = mix(vec3(l), diffuseColor.rgb, 0.62) * vec3(0.92, 1.03, 1.02); c = mix(c, vec3(0.6, 0.64, 0.66), 0.24);
    diffuseColor.rgb = mix(vec3(0.62, 0.62, 0.59), c * vec3(${tone.map((v) => v.toFixed(2)).join(', ')}) * 1.06, smoothstep(-0.02, 0.3, vHigh)); }`); };
  m.customProgramCacheKey = () => 'hazy_sky'; return m;
}

// where a point is, and which way it faces, in the world, from what every lit material already passes on
const WORLD = `vec3 wP = cameraPosition - (vec4(vViewPosition, 0.0) * viewMatrix).xyz;`;

// ---- containers (tools/blender/build_containers.py): paint that has chalked in the sun, rust where it was knocked and where the folds bend,
// carried down by the rain, dirt thrown up at the foot (tools/container_wear.py draws where), lettering. No two have quite the same.
const PAINT = { blue: 0x33475a, green: 0x414f46, red: 0x63342b, orange: 0x7d7a71 };
const ROW = { blue: 0, green: 1, red: 2, orange: 3 };
export function containerPaint(root) {
  const load = (f, colour) => { const t = new THREE.TextureLoader().load(f); if (colour) t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; return { value: t }; };
  const done = new Map(); let pics;
  root.traverse((o) => {
    if (!o.isMesh || o.material.name !== 'metal_container') return;
    if (!done.has(o.material)) {
      pics ||= { rustMap: load('/models/mapv2/tex/rust_coarse_01_diff.webp', true), wearMap: load('/models/props/container_wear.webp'), inkMap: load('/models/props/container_ink.webp') };
      const c = o.material.color, m = o.material.clone(), under = o.material.onBeforeCompile;
      const kind = c.b > c.r * 1.2 ? 'blue' : c.r < c.g * 1.1 ? 'green' : c.g > c.r * 0.4 ? 'orange' : 'red';
      m.color.set(0xffffff);
      m.onBeforeCompile = (sh, r) => {
        under.call(m, sh, r);
        Object.assign(sh.uniforms, pics, { paint: { value: new THREE.Color(PAINT[kind]) }, inkRow: { value: ROW[kind] } });
        sh.vertexShader = sh.vertexShader.replace('void main() {', `attribute vec2 uv1;
attribute vec4 color;
varying vec4 vWear;
varying vec3 vPart;
varying vec2 vOne;
void main() {`).replace('#include <shadowmap_vertex>', THREE.ShaderChunk.shadowmap_vertex.replace(/normalShadowBias/g, 'normalShadowBias + 0.09')) // (its folds are finer than the shadow map: their shadows on one another came out as waves)
          .replace('#include <uv_vertex>', `#include <uv_vertex>
  { vWear = vec4(uv.x, 1.0 - uv.y, uv1.x, 1.0 - uv1.y); vPart = color.rgb;
    #ifdef USE_INSTANCING
      vec3 at = (modelMatrix * instanceMatrix)[3].xyz;
    #else
      vec3 at = modelMatrix[3].xyz;
    #endif
    vOne = fract(sin(vec2(dot(floor(at * 3.0), vec3(12.9898, 78.233, 37.719)), dot(floor(at * 3.0), vec3(39.346, 11.135, 83.155)))) * 43758.5453); }`);
        sh.fragmentShader = sh.fragmentShader.replace('void main() {', `uniform sampler2D rustMap, wearMap, inkMap;
uniform vec3 paint;
uniform float inkRow;
varying vec4 vWear;
varying vec3 vPart;
varying vec2 vOne;
void main() {`).replace('#include <map_fragment>', `#include <map_fragment>
  { vec2 q = vec2(vWear.x + floor(vOne.x * 22.0) / 22.0, vWear.y);                          // moved on by whole folds, so the bends still fit
    vec3 w = texture2D(wearMap, q).rgb, far = texture2D(wearMap, q * vec2(0.37, 0.5) + vOne).rgb;
    vec3 photo = texture2D(rustMap, q * vec2(4.1, 1.8)).rgb; float grain = dot(photo, vec3(0.3, 0.59, 0.11));
    float worn = mix(0.55, 1.25, vOne.y), lum = dot(paint, vec3(0.3, 0.59, 0.11));
    vec3 c = paint * (0.9 + 0.2 * vOne.x);
    c = mix(c, vec3(lum) * 1.15 + 0.015, 0.2 + 0.3 * far.b * smoothstep(0.1, 0.9, vWear.y));     // chalky where the sun gets at it
    float ink = texture2D(inkMap, vec2(vWear.z, 1.0 - (inkRow + 1.0 - vWear.w) * 0.25)).r * (gl_FrontFacing ? 1.0 : 0.0);
    c = mix(c, vec3(0.5, 0.49, 0.46), ink * 0.82 * (1.0 - 0.5 * far.b));
    c *= mix(1.0, 0.5 + 0.35 * grain, saturate(w.b * 1.1 - 0.12) * 0.8) ;                           // dirt
    c = mix(c, vec3(0.16, 0.135, 0.105), saturate(w.b - 0.62) * 1.1);
    c = mix(c, vec3(0.19, 0.095, 0.045) * (0.7 + 0.9 * grain), saturate(w.g * 1.05 * worn));        // what the rain washed down
    vec3 rc = mix(vec3(0.085, 0.042, 0.026), vec3(0.3, 0.155, 0.08), saturate(grain * 2.4)) ;
    c = mix(c, rc, saturate(w.r * (0.6 + 0.7 * worn)));
    c = mix(c, mix(vec3(0.24, 0.235, 0.225), rc, saturate(far.g * 2.5 + w.b * 0.6)), vPart.g * 0.75); // bare steel: bars and corners
    c *= mix(vPart.r, 0.8, smoothstep(0.05, 0.2, fwidth(vWear.x) * 22.0));                            // (folds too fine to see blur, they do not flicker)
    diffuseColor.rgb = c; }`).replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
  { vec3 nW = (vec4(normal, 0.0) * viewMatrix).xyz, a = abs(nW), flat_ = a.x > max(a.y, a.z) ? vec3(sign(nW.x), 0.0, 0.0) : a.z > a.y ? vec3(0.0, 0.0, sign(nW.z)) : vec3(0.0, sign(nW.y), 0.0);
    normal = normalize(mix(normal, (viewMatrix * vec4(flat_, 0.0)).xyz, smoothstep(0.05, 0.2, fwidth(vWear.x) * 22.0))); }`);
      };
      m.customProgramCacheKey = () => 'container_paint4';
      done.set(o.material, m);
    }
    o.material = done.get(o.material);
  });
}

// ---- light: tools/mapv2/bake_light.mjs has worked out, for every 18 cm of the map, how much sky is seen from the
// ground (r) and from 2.5 m up (g), and how much sunlit ground lies around (b). One texture read a pixel.
// Another map has a picture of its own: call dayMap(address, metres across) before the first daylight().
let picture = '/models/mapv2/daylight.png', SPAN = 94, GREY = false; // metres across the picture; an overcast sky, not a blue one
export const dayMap = (address, metres, grey = false) => { picture = address; SPAN = metres; GREY = grey; };
const cloudy = (body) => (GREY ? body.replaceAll('vec3(1.38, 1.54, 1.8)', 'vec3(1.5, 1.54, 1.58)').replaceAll('vec3(0.4, 0.49, 0.6)', 'vec3(0.43, 0.445, 0.445)') : body);
let light;
const gloss = (m) => (/glass|window/i.test(m.name) ? 'pane' : /corrugated|frame|front_doors|metal|iron|steel|barrel|drum|cladding|garage|pipe|tank/i.test(m.name) ? 0.8 : 0.45);
// All in world space and mostly single numbers: this runs for every pixel of the map (Intel UHD 620: README, "Daylight").
// The ground covers most of the screen and is level: only what it needs.
const GROUND = `{ vec3 toEye = (vec4(vViewPosition, 0.0) * viewMatrix).xyz;
    vec3 d = texture2D(dayMap, (cameraPosition.xz - toEye.xz) * PER_METRE + 0.5).rgb;
    if (d.r < 0.999 || d.b > 0.001) reflectedLight.indirectDiffuse *= mix(vec3(0.5), vec3(1.38, 1.54, 1.8), d.r); // the shade is lit by a blue sky
    float f = 1.0 - saturate(toEye.y * inversesqrt(dot(toEye, toEye))); f *= f * f;
    reflectedLight.directDiffuse += vec3(0.5, 0.54, 0.58) * (f * 0.13 * d.r * min(1.0, diffuseColor.g * 6.0));
    reflectedLight.indirectDiffuse *= clamp(1.0 + 1.3 * dot(normal - nonPerturbedNormal, (viewMatrix * vec4(0.82, 0.0, 0.57, 0.0)).xyz), 0.4, 1.7); // stones and cracks show in the shade too
    if (gWet > 0.0) { float ry = toEye.y * inversesqrt(dot(toEye, toEye)), g = 1.0 - ry; g *= g * g * g;                     // wet ground mirrors the sky; low over the horizon stand the walls
      vec3 up = mix(vec3(0.1, 0.085, 0.075), vec3(0.4, 0.49, 0.6), smoothstep(0.08, 0.32, ry)) * (0.35 + 0.65 * d.r);
      reflectedLight.directDiffuse = mix(reflectedLight.directDiffuse, up, gWet * (0.04 + 0.8 * g)); reflectedLight.indirectDiffuse *= 1.0 - gWet * 0.8 * g; } }`;
const FAR = `{ vec3 toEye = (vec4(vViewPosition, 0.0) * viewMatrix).xyz, wN = (vec4(normal, 0.0) * viewMatrix).xyz;
    const float see = 1.0, open = 1.0;
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11))) * vec3(1.06, 1.0, 0.93), 0.45);   // (for the sheen)
    { vec3 g = vec3(dot(reflectedLight.directDiffuse, vec3(0.3, 0.59, 0.11))); reflectedLight.directDiffuse = mix(reflectedLight.directDiffuse, g * vec3(1.06, 1.0, 0.93), 0.45);
      g = vec3(dot(reflectedLight.indirectDiffuse, vec3(0.3, 0.59, 0.11))); reflectedLight.indirectDiffuse = mix(reflectedLight.indirectDiffuse, g, 0.45) + vec3(0.012, 0.015, 0.019); } // years of dust on it, and the air between
    reflectedLight.indirectDiffuse *= vec3(1.38, 1.54, 1.8);`;
const NEAR = `{ vec3 toEye = (vec4(vViewPosition, 0.0) * viewMatrix).xyz, wN = (vec4(normal, 0.0) * viewMatrix).xyz, wP = cameraPosition - toEye;
    vec3 d = texture2D(dayMap, (wP.xz + wN.xz * 0.35) * PER_METRE + 0.5).rgb;
    float up = max(wN.y, 0.0), side = 1.0 - up, see = mix(mix(d.r, d.g, saturate(wP.y * 0.4)), 1.0, saturate(wP.y * 0.133 - 0.333));
    see = min(1.0, see * (1.0 + 0.9 * side)) * (1.0 - 0.28 * side * saturate(1.0 - 2.0 * wP.y));  // a wall itself hides half of the sky; dark where it meets the ground
    float open = wP.y < -0.2 || (d.r > 0.999 && d.b < 0.001) ? 0.0 : 1.0;                       // the stairs and the hall keep their own light
    reflectedLight.indirectDiffuse += diffuseColor.rgb * vec3(0.72, 0.68, 0.59) * (d.b * side * saturate(1.0 - wP.y * 0.143) * open * 0.72); // sun thrown back by the ground
    reflectedLight.indirectDiffuse *= mix(vec3(1.0), mix(vec3(0.5), vec3(1.38, 1.54, 1.8), see), open);
    reflectedLight.indirectDiffuse *= mix(1.0, clamp(1.0 + 1.1 * dot(normal - nonPerturbedNormal, viewMatrix[1].xyz), 0.35, 1.7), open); // bumps show in the shade too: what looks up sees more sky`;
const EYE = `
    vec3 eye = toEye * inversesqrt(dot(toEye, toEye)); float nv = dot(wN, eye), f = 1.0 - saturate(nv), ry = 2.0 * nv * wN.y - eye.y; f *= f * f;`;
const SHEEN = (g) => EYE + `
    float s = saturate(2.0 * nv * dot(wN, vec3(0.531, 0.761, 0.372)) - dot(eye, vec3(0.531, 0.761, 0.372))); s *= s; s *= s; s *= s;
    vec3 sky = vec3(0.6 - 0.34 * ry, 0.62 - 0.24 * ry, 0.62 - 0.06 * ry) * saturate(ry * 2.0 + 0.6);
    reflectedLight.directDiffuse += (sky * ((0.035 + 0.4 * f) * see) + vec3(0.34, 0.29, 0.22) * (s * min(reflectedLight.directDiffuse.g / max(diffuseColor.g, 0.02), 1.2)))
      * (${g.toFixed(2)} * open * (0.45 + 1.4 * min(diffuseColor.g, 0.4)));                    // dirt is dull, paint and smooth stone shine`;
const PANE = EYE + `
    float one = fract(sin(dot(floor((cameraPosition - toEye) * vec3(0.8, 0.6, 0.8)), vec3(12.9898, 78.233, 37.719))) * 43758.5453); // no two panes hang quite alike
    ry += (one - 0.5) * 0.4; float s = saturate(2.0 * nv * dot(wN, vec3(0.531, 0.761, 0.372)) - dot(eye, vec3(0.531, 0.761, 0.372)) + (one - 0.5) * 0.1); s *= s; s *= s; s *= s; s *= s; s *= s;
    reflectedLight.directDiffuse += (mix(vec3(0.46, 0.48, 0.48), vec3(0.17, 0.22, 0.27), saturate(ry * 1.6)) * saturate(ry * 2.8 + 0.7) * (0.3 + 0.7 * f) + vec3(1.6, 1.35, 1.0) * s) * ((0.35 + 0.65 * one) * open);`;
// lamps of a room, added to what is inside it (by the materials' names): GLSL with wR (where) and glow (to fill). Before the first daylight()
let rooms = '', inRoom = null; export const roomLight = (names, glsl) => { inRoom = names; rooms = `\n  { vec3 wR = cameraPosition - (vec4(vViewPosition, 0.0) * viewMatrix).xyz, glow = vec3(0.0); ${glsl} reflectedLight.indirectDiffuse += diffuseColor.rgb * glow; }`; };
const lit = new WeakSet();
export function daylight(root, others = (m) => [m]) {
  if (!light) { const t = new THREE.TextureLoader().load(picture); t.flipY = false; t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; light = { value: t }; }
  root.traverse((o) => { if (o.isMesh) for (const m of [].concat(o.material).flatMap(others)) {
    if (lit.has(m) || !(m.isMeshLambertMaterial || m.isMeshStandardMaterial)) continue; lit.add(m);
    const patch = m.onBeforeCompile, key = m.customProgramCacheKey(), far = /^(modular_|city_|exterior_)/.test(m.name); // far: the city ring, outside the map
    const here = inRoom?.test(m.name), g = /^v2_(asphalt|slabs)$/.test(m.name) ? 'ground' : gloss(m), body = g === 'ground' ? GROUND : (far ? FAR : NEAR) + (g === 'pane' ? PANE : m.isMeshStandardMaterial ? '' : SHEEN(g)) + '\n  }';
    m.onBeforeCompile = (sh, r) => {
      patch.call(m, sh, r); sh.uniforms.dayMap = light;
      sh.fragmentShader = sh.fragmentShader.replace('void main() {', 'uniform sampler2D dayMap;\nvoid main() {').replace('#include <aomap_fragment>', '#include <aomap_fragment>\n' + cloudy(body + (here ? rooms : '')).replaceAll('PER_METRE', (1 / SPAN).toFixed(6)));
    };
    m.customProgramCacheKey = () => `day${g}${far}${here ? 'r' : ''}_` + key; m.needsUpdate = true;
  } });
}
