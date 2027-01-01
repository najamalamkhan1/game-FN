// Map v2, phase 6: the factory's outside, worn by the fighting. The factory model (models/district/factory.glb)
// stays: its buildings, interior and the collision fitted to it are unchanged. Visual only, all in its shaders:
//  - clipped where it pokes through the perimeter wall and where its base ledge crosses the west path
//  - its own paving and road are hidden: the v2 ground (with its cracks, oil and broken concrete) runs under it
//  - the plain concrete walls get the real concrete photo, projected in world metres (was one stretched blur)
//  - every wall: grime splashed up the foot, soot plumes from fires and burnt-out windows, rain and rust
//    streaks, clusters of bullet impacts at body height; burnt-out, sooted windows
//  - abandoned: upper floors and roofs fallen in above 9 m (ragged, charred, the burnt inside showing), broken
//    windows with only shards left, damp and moss up the walls; graffiti, creepers and weeds on the facades
import * as THREE from 'three';
import { MAP_BOXES } from '/shared/map.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { noiseLookup } from './noise_tex.js';
import { dice, graffitiAtlas, plantAtlas, vineTexture, planes, tufts } from './metro_decay.js';

// damp and moss: green-grey up from the ground and in runs below ledges
const DAMP = `
  { float u = along(vFW, nW), dm = (1.0 - smoothstep(0.0, 2.2, vFW.y + fn(vFW.xz * 0.8 + u) * 1.0)) * 0.7
      + gRuns * 0.55;                                                                             // (from battle(), which comes first)
    diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.6, 0.7, 0.48), clamp(dm, 0.0, 1.0) * (1.0 - abs(nW.y)));
    diffuseColor.rgb *= 0.72 + 0.28 * fn(vec2(u * 0.18, vFW.y * 0.12) + 9.0); } // decades of dirt, in big patches`;

// shell hits in the walls below the collapse: the face broken off in a ragged patch, the rough core showing, its upper
// lip throwing a shadow, a little smoke round it (painted: the walls stay solid, as their collision is). Each keeps
// clear of the edge of its cell, or it would be cut off along a straight line.
const CRATER = `
  { float u = along(vFW, nW); vec2 cc = floor(vec2(u / 3.5, vFW.y / 3.0));
    if (vFW.y > 0.6 && vFW.y < 8.0 && fh(cc + 13.0) < 0.17 && abs(nW.y) < 0.5) {
      vec2 q = (fract(vec2(u / 3.5, vFW.y / 3.0)) - 0.5) * vec2(3.5, 3.0), e = 1.0 - smoothstep(vec2(1.1, 0.9), vec2(1.7, 1.45), abs(q));
      q -= (vec2(fh(cc + 2.0), fh(cc + 4.0)) - 0.5) * vec2(0.9, 0.6);
      float r = 0.3 + 0.35 * fh(cc + 6.0), wob = (fn(q * 3.1 + cc) - 0.5) * 0.7 + (fn(q * 11.0 + cc) - 0.5) * 0.3, k = length(q) / r + wob;
      float lip = length(q + vec2(0.0, 0.08)) / r + wob;                                        // the same outline, 8 cm lower: the shadow under the upper lip
      float core = fn(q * 17.0) * 0.6 + fn(q * 41.0 + 3.0) * 0.4;
      if (k < 1.0) diffuseColor.rgb = mix(diffuseColor.rgb, vec3(dot(base, vec3(0.3, 0.59, 0.11))), 0.5) * vec3(1.05, 1.0, 0.92) * mix(0.5, 0.95, core) * (0.62 + 0.38 * smoothstep(0.0, 0.45, 1.0 - lip)) * mix(0.8, 1.0, smoothstep(0.0, 0.12, 1.0 - k));  // (a soft shadow: a thin dark line reads as drawn)
      else diffuseColor.rgb *= 1.0 - (0.45 * (1.0 - smoothstep(1.0, 2.4, k)) * (0.5 + 0.5 * core)) * e.x * e.y;
    } }`;

// However much lies on a wall, dirt upon damp upon soot, it is still a wall: soot gives back some light, black paint
// would not.
const FLOOR = `
  diffuseColor.rgb = max(diffuseColor.rgb, mix(vec3(dot(base, vec3(0.3, 0.59, 0.11))), base, 0.35) * vec3(0.24, 0.23, 0.215));`;

// the roller shutters: rusted through, slats dented, one corner torn up with the dark room behind
const SHUTTER = `
  float u = along(vFW, nW), y = vFW.y;
  diffuseColor.rgb = mix(diffuseColor.rgb * 0.75, vec3(0.34, 0.18, 0.08) * (0.55 + 0.7 * fn(vec2(u, y) * 6.0)), smoothstep(0.35, 0.65, fn(vec2(u * 0.9, y * 1.6))) * 0.85);
  diffuseColor.rgb *= 1.0 - 0.45 * step(0.82, fh(vec2(floor(y / 0.12), floor(u / 1.5)))) ;          // dented slats
  diffuseColor.rgb *= 1.0 - 0.4 * smoothstep(0.55, 0.8, fn(vec2(u * 3.0, y * 0.25))) ;              // rust run-off
  float cell = floor(u / 4.0), side = fh(vec2(cell, 3.0)) < 0.5 ? fract(u / 4.0) : 1.0 - fract(u / 4.0);
  float tear = (0.35 + 0.5 * fh(vec2(cell, 7.0))) * (1.0 - side * 1.6) * 2.2 + (fn(vec2(u * 3.0, cell)) - 0.5) * 0.35 - y;
  if (fh(vec2(cell, 9.0)) < 0.75 && tear > 0.0) diffuseColor.rgb = vec3(0.03, 0.028, 0.025);       // torn open: dark inside
  else if (fh(vec2(cell, 9.0)) < 0.75 && tear > -0.12) diffuseColor.rgb = vec3(0.4, 0.27, 0.16) * 0.8; // the curled bright edge
  diffuseColor.rgb *= 1.0 - battle(vFW, nW, 0.0) * 0.8;`;

// Grime, soot, scorch and rain runs hang only on how far along a wall and how high one is, and are the same on every wall facing
// one way. So they are drawn once into a picture, one strip for each of the four ways (62 m x 15.5 m, 3 cm a pixel): worked out for every
// pixel of every frame they were a tenth to a fifth of the frame in front of the factory (README, "The factory's walls, and smooth edges").
const WEAR_FROM = '#define WEAR_FROM(s) (s < 0.5 ? 46.0 : s < 1.5 ? -108.0 : s < 2.5 ? 127.0 : -189.0)'; // along() at the strip's left end
const wear = { value: null };
function wearPicture(renderer) {
  const t = new THREE.WebGLRenderTarget(2048, 2048, { format: THREE.RGFormat, depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, anisotropy: 2 });
  const sh = { uniforms: { triMap: { value: null }, factMask: { value: null }, wearMap: { value: null } }, fragmentShader: `${DAMAGE}
void main() { float s = floor(gl_FragCoord.y / 512.0), u = WEAR_FROM(s) + gl_FragCoord.x / 2048.0 * 62.0, y = (gl_FragCoord.y / 512.0 - s) * 15.5 - 0.5;
  gl_FragColor = vec4(soiled(u, y), runs(u, y), 0.0, 1.0); }` };
  noiseLookup(sh); // the same noise as on the walls
  const mat = new THREE.ShaderMaterial({ ...sh, vertexShader: 'varying float vFTop; varying vec3 vFW, vFN; void main() { vFTop = 0.0; vFW = vFN = position; gl_Position = vec4(position.xy, 0.0, 1.0); }', depthTest: false, depthWrite: false, blending: THREE.NoBlending });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat), scene = new THREE.Scene(), cam = new THREE.Camera(); quad.frustumCulled = false; scene.add(quad);
  const draw = () => { const was = renderer.getRenderTarget(); renderer.setRenderTarget(t); renderer.render(scene, cam); renderer.setRenderTarget(was); };
  draw(); renderer.domElement.addEventListener('webglcontextrestored', draw); // (the graphics driver restarted: the picture is gone)
  wear.value = t.texture;
}

const DAMAGE = /* glsl */ `
${WEAR_FROM}
varying vec3 vFW;
varying vec3 vFN;
uniform sampler2D triMap;
uniform sampler2D factMask;
uniform sampler2D wearMap;
varying float vFTop;
float gCut, gRuns = 0.0;
float fh(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); } // no sin(): exact on every GPU
float fn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(fh(i), fh(i + vec2(1, 0)), f.x), mix(fh(i + vec2(0, 1)), fh(i + vec2(1, 1)), f.x), f.y); }
// a coordinate running along the wall (metres), different for walls facing different ways
float along(vec3 p, vec3 n) { vec2 t = normalize(vec2(-n.z, n.x) + 1e-4); return dot(p.xz, t) + floor(n.x * 2.0 + 0.5) * 37.0 + floor(n.z * 2.0 + 0.5) * 71.0; }
float soiled(float u, float y) {
  float d = 0.0;
  // grime splashed up the foot
  if (y < 3.0) d = (1.0 - smoothstep(0.0, 2.4, y + (fn(vec2(u * 1.5, 0.0)) - 0.5) * 1.0)) * (0.4 + 0.3 * fn(vec2(u * 2.0, y * 3.0)));
  // soot plumes: a fire at the foot, or a burnt-out window higher up
  float c = floor(u / 5.0), h = fh(vec2(c, 7.1));
  if (h < 0.42) {
    float cx = (c + 0.3 + 0.4 * fh(vec2(c, 2.3))) * 5.0, y0 = h < 0.1 ? 0.0 : floor(fh(vec2(c, 5.0)) * 3.0) * 3.5 + 1.6, yy = y - y0;
    float w = 1.0 + max(yy, 0.0) * 0.5, dd = abs(u - cx + (fn(vec2(yy * 0.6, c)) - 0.5) * 1.6) / w;
    float body = (1.0 - smoothstep(0.2, 1.0, dd + (fn(vec2(u * 1.2, y * 0.9)) - 0.5) * 0.7)) * smoothstep(-0.5, 0.3, yy) * (1.0 - smoothstep(4.0, 10.0, yy));
    if (y0 == 0.0) body *= (0.55 + 0.45 * fn(vec2(u * 4.0, y * 0.35))) * smoothstep(0.0, 1.6, yy) * 0.85; // a fire at the foot: streaky and thin at the ground, not a black blob
    body *= 0.45 + 0.75 * fn(vec2(u * 3.1 + yy * 0.4, y * 0.45)) * (0.55 + 0.9 * fn(vec2(u, y) * 7.0));   // thin and thick, washed out in runs by the rain
    d = max(d, min(body, 1.0) * (0.68 + 0.14 * fh(vec2(c, 9.0))));
  }
  // blast scorch: a big burnt patch round where a shell hit
  float b = floor(u / 9.0); vec2 bc = vec2((b + 0.3 + 0.4 * fh(vec2(b, 4.4))) * 9.0, 1.2 + 3.0 * fh(vec2(b, 8.8)));
  float bd = length((vec2(u, y) - bc) / vec2(1.0, 0.85)) / (1.4 + 1.2 * fh(vec2(b, 1.9)));
  if (fh(vec2(b, 6.6)) < 0.25) d = max(d, (1.0 - smoothstep(0.1, 1.05, bd + (fn(vec2(u, y) * 1.7) - 0.5) * 0.7)) * (0.35 + 0.45 * fn(vec2(u, y) * 6.0)));
  // rain and rust running down
  float s = fn(vec2(u * 5.0, 0.5)) * fn(vec2(u * 1.3, y * 0.12));
  d = max(d, smoothstep(0.35, 0.6, s) * 0.55 * fn(vec2(u * 9.0, y * 0.6)));
  return clamp(d, 0.0, 0.94);
}
float runs(float u, float y) { return smoothstep(0.6, 0.8, fn(vec2(u * 2.2, y * 0.15 + 3.0))); }
// Both are read from a picture made once (wearPicture); worked out only for slanting walls and above 15 m.
float battle(vec3 p, vec3 n, float shots) {
  float u = along(p, n), y = p.y, s = abs(n.x) > abs(n.z) ? (n.x > 0.0 ? 0.0 : 1.0) : (n.z > 0.0 ? 2.0 : 3.0);
  vec2 w = texture2D(wearMap, vec2((u - WEAR_FROM(s)) / 62.0, (s + clamp((y + 0.5) / 15.5, 0.004, 0.996)) * 0.25)).rg;
  if (abs(n.y) > 0.8) w = vec2(0.0); else if (y > 15.0 || max(abs(n.x), abs(n.z)) < 0.99) w = vec2(soiled(u, y), runs(u, y));
  float d = w.r; gRuns = w.g;
  // bullet impacts in clusters at body height: a dark hole and a chipped ring
  if (shots > 0.0 && y > 0.4 && y < 2.7) {
    vec2 g = vec2(u, y) / 0.3, gi = floor(g), gf = fract(g) - 0.5 - (vec2(fh(gi), fh(gi + 3.1)) - 0.5) * 0.6;
    float cl = step(0.5, fn(vec2(u * 0.35, 1.7))) * step(0.55, fh(gi + 11.0)), r = length(gf);
    d = max(d, cl * (1.0 - smoothstep(0.06, 0.1, r)) * 0.85);
    d = max(d, cl * (1.0 - smoothstep(0.1, 0.2, r)) * 0.25);
  }
  return clamp(d, 0.0, 0.94) * (1.0 - smoothstep(0.5, 0.8, abs(n.y)));
}
`;

// collapsed tops: in about 60% of 8 m cells the top 2.5 to 8.5 m is gone, never below 9 m (the collision of the
// walls ends at 8 m, so nothing solid is ever left looking open)
const CUT = /* glsl */ `
  gCut = 1e5;
  {
    vec2 bc = floor(vFW.xz / 8.0), bf = abs(fract(vFW.xz / 8.0) - 0.5) * 2.0;
    if (vFTop > 10.0 && fh(bc + 0.37) < 0.6) {
      float dep = (2.5 + 6.0 * fh(bc + 5.1)) * (0.4 + 0.6 * fn(vFW.xz * 0.45)) * (1.0 - 0.85 * smoothstep(0.6, 1.0, max(bf.x, bf.y)));
      gCut = vFTop - min(dep, vFTop - 9.0) - (fn(vFW.xz * 1.9) - 0.5) * 0.7; gCut = floor(gCut / 0.3) * 0.3 + 0.12 * fh(floor(vFW.xz / 0.22)); // courses break off in steps
      gCut +=                                 0.0;                                     // (by the place alone: by the height too, scraps were left hanging in the air)
    }
  }
  if (vFW.x > -14.4 && vFW.x < -5.6 && vFW.z > 9.5 && vFW.z < 20.5) gCut = min(gCut, 10.9 + 0.6 * fn(vFW.xz * 0.5) + 0.12 * fh(floor(vFW.xz / 0.22))); // (this tower's top was nothing but shreds of its inner skins)
  if (vFW.y > gCut || (vFW.y > 9.8 && vFW.x > -28.0 && vFW.x < -25.0 && vFW.z > 6.5 && vFW.z < 9.5) || (vFW.y > 9.9 && vFW.x > -15.2 && vFW.x < -13.4 && vFW.z > 11.5 && vFW.z < 14.0)) discard;`;

// The factory's footprint (its tall collision proxies, grown 12 cm) baked into a 5 cm mask: the model's raised
// kerbs are cut outside it only, so the plinth under the walls stays and the building stands on the ground
const MASK0 = [-46.5, -26.0], MASK_SIZE = [50.0, 58.0], MASK_RES = 0.05, GROW = 0.12;
function footprintMask() {
  const w = Math.round(MASK_SIZE[0] / MASK_RES), h = Math.round(MASK_SIZE[1] / MASK_RES), d = new Uint8Array(w * h);
  for (const [x0, y0, z0, x1, y1, z1, t] of MAP_BOXES) {
    if (t !== 'proxy' || y1 < 5 || y0 > 0.5 || x1 > 3) continue;
    const i0 = Math.max(0, Math.floor((x0 - GROW - MASK0[0]) / MASK_RES)), i1 = Math.min(w - 1, Math.ceil((x1 + GROW - MASK0[0]) / MASK_RES));
    const j0 = Math.max(0, Math.floor((z0 - GROW - MASK0[1]) / MASK_RES)), j1 = Math.min(h - 1, Math.ceil((z1 + GROW - MASK0[1]) / MASK_RES));
    for (let j = j0; j <= j1; j++) d.fill(255, j * w + i0, j * w + i1 + 1);
  }
  const t = new THREE.DataTexture(d, w, h, THREE.RedFormat, THREE.UnsignedByteType);
  t.magFilter = t.minFilter = THREE.NearestFilter; t.needsUpdate = true;
  return t;
}

// Most of the model is never cut. Looking that up for every pixel, and a shader that may throw a pixel away at all, cost as much
// again as the dirt: those triangles get a mesh and a shader without it. `plain`: is nothing cut from this triangle, or charred?
// (the same rules as clip() and CUT, with a margin; a = its three corners, x y z and the top of what stands there)
const hash = (x, y) => { const f = (v) => v - Math.floor(v); let a = f(x * 0.1031), b = f(y * 0.1031), c = a; const d = a * (b + 33.33) + b * (c + 33.33) + c * (a + 33.33); a += d; b += d; c += d; return f((a + b) * c); };
function uncut(a, westFace, kerb) {
  const lo = (k) => Math.min(a[k], a[k + 4], a[k + 8]), hi = (k) => Math.max(a[k], a[k + 4], a[k + 8]), x0 = lo(0), y0 = lo(1), z0 = lo(2), x1 = hi(0), y1 = hi(1), z1 = hi(2);
  if (x0 < -45.6 || (x0 < westFace + 0.05 && y0 < 0.85 && (z0 < -30.9 || z1 > 30.9)) || (x0 < -44.2 && z1 > -26 && z0 < -8.5)) return false;
  if (kerb && y0 < 0.65) return false;
  if (y1 > 8.0 && ((x1 > -15.3 && x0 < -5.5 && z1 > 9.4 && z0 < 20.6) || (x1 > -28.1 && x0 < -24.9 && z1 > 6.4 && z0 < 9.6))) return false; // what CUT takes away by hand
  if (hi(3) <= 9.99 || y1 < 6.1) return true; // never below 9 m, less 0.3 m of raggedness; charred 2.5 m further down
  for (let i = Math.floor((x0 - 0.01) / 8); i <= Math.floor((x1 + 0.01) / 8); i++) for (let j = Math.floor((z0 - 0.01) / 8); j <= Math.floor((z1 + 0.01) / 8); j++) { const h = hash(i + 0.37, j + 0.37); if (h < 0.605 || h > 0.995) return false; }
  return true;
}
function splitUncut(m, westFace, kerb) { // the uncut triangles go to a mesh of their own, returned; null: too few to be worth a draw
  const g = m.geometry, p = g.attributes.position, top = g.attributes.aFTop, I = g.index?.array ?? Uint32Array.from({ length: p.count }, (_, i) => i), v = new THREE.Vector3(), W = new Float32Array(p.count * 4), a = new Float32Array(12), yes = [], no = [];
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld).toArray(W, i * 4); W[i * 4 + 3] = top.getX(i); }
  for (let t = 0; t < I.length; t += 3) { for (let k = 0; k < 3; k++) for (let e = 0; e < 4; e++) a[k * 4 + e] = W[I[t + k] * 4 + e]; (uncut(a, westFace, kerb) ? yes : no).push(I[t], I[t + 1], I[t + 2]); }
  if (yes.length < 600) return null;
  const part = (list) => { const q = new THREE.BufferGeometry(); for (const k in g.attributes) q.setAttribute(k, g.attributes[k]); q.setIndex(list); return q; };
  const s = new THREE.Mesh(part(yes), m.material); s.name = m.name; s.castShadow = m.castShadow; s.receiveShadow = m.receiveShadow; s.renderOrder = m.renderOrder; s.matrix.copy(m.matrix); s.matrix.decompose(s.position, s.quaternion, s.scale); s.visible = m.visible;
  if (no.length) m.geometry = part(no); else m.visible = false;
  m.parent.add(s); return s;
}

const RELIEF = 0.6; // more and the bricks look like pillows
export function factoryV2(root, westFace, renderer) {
  wearPicture(renderer);
  let gapTop = 0;
  const mask = footprintMask();
  // what the shaders cut away must not cast a shadow either (the shadow map draws with its own depth material)
  const clip = (kerb) => `
  if (vFW.x < -45.68 || (vFW.x < ${westFace.toFixed(2)} && vFW.y < 0.8 && abs(vFW.z) > 31.0)) discard;
  if (vFW.x < -44.25 && vFW.z > -25.9 && vFW.z < -8.6) discard; // the closed gap by the west wall: the fill replaces it
  float inside = 0.0; // the footprint, grown 12 cm to hold the plinth under the walls
  { vec2 mu = (vFW.xz - vec2(${MASK0[0].toFixed(1)}, ${MASK0[1].toFixed(1)})) / vec2(${MASK_SIZE[0].toFixed(1)}, ${MASK_SIZE[1].toFixed(1)});
    if (mu.x > 0.0 && mu.x < 1.0 && mu.y > 0.0 && mu.y < 1.0) inside = texture2D(factMask, mu).r; }${CUT}${kerb ? '\n  if (vFW.y < 0.6 && inside < 0.5) discard; // its raised kerbs along the roads (no collision); the plinth under the walls stays' : ''}`;
  const depthMats = {};
  const depthFor = (kerb) => depthMats[kerb] ||= (() => {
    const d = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
    d.onBeforeCompile = (sh) => {
      sh.uniforms.factMask = { value: mask };
      sh.vertexShader = sh.vertexShader.replace('void main() {', 'attribute float aFTop;\nvarying float vFTop;\nvarying vec3 vFW;\nvarying vec3 vFN;\nvoid main() {\n  vFTop = aFTop;')
        .replace('#include <project_vertex>', '#include <project_vertex>\n  vFW = (modelMatrix * vec4(transformed, 1.0)).xyz;\n  vFN = normalize(mat3(modelMatrix) * normal);');
      sh.fragmentShader = sh.fragmentShader.replace('void main() {', `${DAMAGE}\nvoid main() {\n${clip(kerb)}`);
    };
    d.customProgramCacheKey = () => 'factory_depth4' + (kerb ? '_k' : '');
    return d;
  })();
  // per vertex: the top of whatever stands in its 1 m cell (its wall, roof or tower)
  const v = new THREE.Vector3(), tops = new Map(), meshes = [];
  root.updateWorldMatrix(true, true);
  root.traverse((m) => {
    if (!m.isMesh) return;
    meshes.push(m);
    if (m.isInstancedMesh) return;
    const p = m.geometry.attributes.position;
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld);
      const k = Math.floor(v.x) * 4096 + Math.floor(v.z); if (!(tops.get(k) >= v.y)) tops.set(k, v.y);
      if (v.x > -44.9 && v.x < -43 && v.z > -25.3 && v.z < -8.6) gapTop = Math.max(gapTop, v.y); // the building beside the gap
    }
  });
  for (const m of meshes) {
    const p = m.geometry.attributes.position, t = new Float32Array(p.count);
    for (let i = 0; i < p.count; i++) {
      if (m.isInstancedMesh) { t[i] = -1; continue; }
      v.fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld);
      const X = Math.floor(v.x), Z = Math.floor(v.z); let top = -99; for (let a = -2; a < 3; a++) for (let b = -2; b < 3; b++) { const q = tops.get((X + a) * 4096 + Z + b); if (q > top) top = q; } t[i] = top; // of all that stands within two metres: by its own square alone, cornices stayed hanging over walls that were gone
    }
    m.geometry.setAttribute('aFTop', new THREE.BufferAttribute(t, 1));
  }
  takeCones(root);
  const tri = new THREE.TextureLoader().load('/models/mapv2/factory_concrete.jpg');
  tri.wrapS = tri.wrapT = THREE.RepeatWrapping; tri.colorSpace = THREE.SRGBColorSpace; tri.anisotropy = 8;
  const done = new Map(), whole = [];
  root.traverse((m) => {
    if (!m.isMesh) return;
    const name = m.material.name || '';
    if (/^(Road|Paving)_/.test(name)) { m.visible = false; return; } // the v2 ground runs under the factory
    m.customDepthMaterial = depthFor((m.material.name || '').startsWith('Concrete02'));
    const known = done.get(m.material);
    if (known) { if (known.whole && !m.isInstancedMesh) whole.push([m, known.whole, name.startsWith('Concrete02')]); m.material = known.cut; return; }
    const kind = /Windows/.test(name) ? 'glass'
      : /^Concrete/.test(name) ? 'concrete'
      : /^Brickwork/.test(name) ? 'foot' : /^Building/.test(name) ? 'wall'
      : /^WireFence/.test(name) ? 'fence'
      : /^GarageDoor/.test(name) ? 'shutter'
      : /^(RustyMetal|RoofingIron|WaterTower|Pipes)/.test(name) ? 'metal'
      : /^Props2_/.test(name) ? 'cones' : /^TrashBags_/.test(name) ? 'bags' : /^Drums_/.test(name) ? 'fdrum'
      : /^Cables_/.test(name) ? 'cables' : /^Wood/.test(name) ? 'wood' : 'plain';
    const c = m.material.clone();
    if (/^(Building\d(_[A-D])?_0_|Brickwork)/.test(name)) { // the model has colour pictures only: relief worked out from them (tools/mapv2/bake_relief.mjs)
      const t = new THREE.TextureLoader().load(`/models/mapv2/relief/${name}.jpg`);
      t.flipY = false; t.wrapS = c.map.wrapS; t.wrapT = c.map.wrapT; t.anisotropy = 2;
      c.normalMap = t; c.normalScale.set(RELIEF, RELIEF);
    }
    const kerb = name.startsWith('Concrete02');
    if (['concrete', 'wall', 'foot', 'shutter', 'metal'].includes(kind)) c.side = THREE.DoubleSide; // where the top fell in, the inside shows
    const dress = (c, clipped) => { c.onBeforeCompile = (sh) => {
      sh.uniforms.triMap = { value: tri }; sh.uniforms.wearMap = wear;
      sh.uniforms.factMask = { value: mask };
      sh.vertexShader = sh.vertexShader.replace('void main() {', 'attribute float aFTop;\nvarying float vFTop;\nvarying vec3 vFW;\nvarying vec3 vFN;\nvoid main() {\n  vFTop = aFTop;')
        .replace('#include <project_vertex>', '#include <project_vertex>\n  vFW = (modelMatrix * vec4(transformed, 1.0)).xyz;\n  vFN = normalize(mat3(modelMatrix) * normal);');
      let f = sh.fragmentShader.replace('void main() {', `${DAMAGE}\nvoid main() {
${clipped ? clip(kerb) : ''}`);
      let body = '';
      const n = 'vec3 nW = normalize(vFN);';
      if (kind === 'concrete') body = `${n}
  vec3 an = abs(nW);                                                 // project along the dominant axis (2 fetches)
  vec2 pr = an.y > max(an.x, an.z) ? vFW.xz : (an.x > an.z ? vFW.zy : vFW.xy);
  vec3 tc = mix(texture2D(triMap, pr * 0.3).rgb, texture2D(triMap, pr * 0.083 + 0.37).rgb, 0.3 + 0.4 * fn(pr * 0.19)); // two scales: no rows of 3 m tiles
  float L = dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11));
  tc = mix(vec3(dot(tc, vec3(0.3, 0.59, 0.11))), tc, 0.3);          // the photo is warm; this concrete is grey
  diffuseColor.rgb = tc * (0.6 + 0.6 * L);                         // bare concrete gives back a quarter of the light, in the shade too
  vec3 base = diffuseColor.rgb;
  diffuseColor.rgb *= 1.0 - battle(vFW, nW, 1.0);${DAMP}${CRATER}${FLOOR}`;
      else if (kind === 'fence') body = `${n} // the cloth behind the wire was pitch black: a faded green one, dusty and wet at the foot
  float l = dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11)); float fold = fn(vec2(along(vFW, nW) * 2.3, vFW.y * 0.35)) * 0.6 + 0.4 * fn(vec2(along(vFW, nW) * 9.0, vFW.y * 1.1));
  diffuseColor.rgb = mix(vec3(0.062, 0.072, 0.058) * (0.55 + 0.9 * fold), diffuseColor.rgb, smoothstep(0.02, 0.09, l)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.1, 0.092, 0.075), (1.0 - smoothstep(0.2, 1.1, vFW.y + fold * 0.5)) * 0.6);`;
      else if (kind === 'wall' || kind === 'foot') body = `${n}\n  ${1 ? (kind === 'foot' ? 'if (vFW.y < 0.5 || (vFW.y < 1.25 && dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11)) < 0.035)) {' : 'if (vFW.y < 0.55 && dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11)) < 0.05) {') + ' vec3 st = texture2D(triMap, vec2(along(vFW, nW), vFW.y) * 0.4).rgb; diffuseColor.rgb = vec3(dot(st, vec3(0.3, 0.59, 0.11))) * vec3(0.42, 0.4, 0.36) * (0.55 + 0.45 * smoothstep(0.0, 0.3, vFW.y)) * (1.0 - 0.5 * smoothstep(0.46, 0.5, vFW.y)); }' : ''}\n  vec3 base = diffuseColor.rgb;\n  diffuseColor.rgb *= 1.0 - battle(vFW, nW, 1.0);${DAMP}${CRATER}${FLOOR}`;
      else if (kind === 'metal') body = `${n}\n  diffuseColor.rgb *= 1.0 - 0.8 * battle(vFW, nW, 0.0);`;
      else if (kind === 'shutter') body = `${n}${SHUTTER}`;
      else if (kind === 'cones') body = `${n}
  if (vFW.y < 1.3) { // the traffic cones (green and white in the atlas): sun-faded orange, the white band filthy
    vec3 c0 = diffuseColor.rgb; float l = dot(c0, vec3(0.3, 0.59, 0.11));
    float green = smoothstep(0.004, 0.03, c0.g - c0.r);                               // green and teal parts
    vec3 orange = vec3(0.5, 0.24, 0.11) * (0.5 + 0.8 * l) * (0.75 + 0.35 * fn(vFW.xz * 9.0 + vFW.y * 7.0));
    orange = mix(orange, vec3(0.3, 0.25, 0.2) * (0.6 + 0.6 * l), 0.25 + 0.3 * fn(vFW.xz * 4.0 + vFW.y * 3.0)); // grime over the plastic
    diffuseColor.rgb = mix(c0, orange, green);
    float white = smoothstep(0.3, 0.5, l) * (1.0 - green);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.3, 0.285, 0.26) * (0.75 + 0.3 * fn(vFW.xz * 13.0 + vFW.y * 21.0)), white);
    diffuseColor.rgb *= mix(0.45, 1.0, smoothstep(0.0, 0.35, vFW.y));              // mud splashed up the base
    diffuseColor.rgb *= 1.0 - 0.35 * smoothstep(0.55, 0.85, fn(vec2(atan(nW.z, nW.x) * 3.0, vFW.y * 9.0) + vFW.xz)); // scuffs
  }`;
      else if (kind === 'bags') body = `${n}
  { // black bin bags left for years: the plastic matt and grey with dust, its baked shine knocked down, split and sagging
    float l = dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11));
    float k = 0.05 + 0.16 * smoothstep(0.0, 0.55, l);                                  // shine compressed
    diffuseColor.rgb = vec3(0.105, 0.11, 0.115) * (k / 0.12);
    float dust = smoothstep(0.1, 0.9, nW.y) * (0.5 + 0.5 * fn(vFW.xz * 5.0));
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.36, 0.34, 0.3), dust * 0.55);      // dust and grime settled on top
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.22, 0.2, 0.17), (1.0 - smoothstep(0.0, 0.25, vFW.y)) * 0.6); // wet dirt at the foot
    diffuseColor.rgb *= 1.0 - 0.6 * smoothstep(0.72, 0.8, fn(vFW.xz * 3.0 + vFW.y * 4.0)) * (1.0 - smoothstep(0.3, 0.8, nW.y)); // torn, rubbish showing
  }`;
      else if (kind === 'fdrum') body = `${n}
  { float l = dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11));
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(l), 0.55) * vec3(0.78, 0.72, 0.6);
    float r = smoothstep(0.42, 0.62, fn(vec2(atan(nW.z, nW.x) * 3.0, vFW.y * 4.0) + vFW.xz * 1.3) + (1.0 - smoothstep(0.0, 0.6, vFW.y)) * 0.3);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.3, 0.16, 0.07) * (0.6 + 0.7 * fn(vFW.xz * 11.0 + vFW.y * 13.0)), r * 0.85);
    diffuseColor.rgb *= mix(0.5, 1.0, smoothstep(0.0, 0.25, vFW.y));
  }`;
      else if (kind === 'wood') body = `${n} // planks: the model's picture has blue and purple blotches; bare wood greyed by the weather
  float l = dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11));
  diffuseColor.rgb = (0.07 + 0.8 * l) * mix(vec3(1.12, 0.98, 0.8), vec3(1.0, 0.99, 0.95), fn(vFW.xz * 0.9 + vFW.y * 1.7));
  diffuseColor.rgb *= mix(0.65, 1.0, smoothstep(0.0, 0.5, vFW.y));`; // damp at the foot
      else if (kind === 'cables') body = `if (inside < 0.5) discard; // the wires spanning the streets came down (see fallenCables); the runs on the walls stay
  diffuseColor.rgb *= 0.6;`;
      else if (kind === 'glass') body = `${n}
  vec2 pc = vec2(along(vFW, nW) / 1.3, vFW.y / 1.1), pf = fract(pc);
  float pane = fh(floor(pc));
  if (pane < 0.45) {                                                // broken: jagged shards left round the frame
    float edge = min(min(pf.x, 1.0 - pf.x), min(pf.y, 1.0 - pf.y));
    if (edge * 7.0 - fn(pc * 6.0 + pane * 31.0) * 1.1 > 0.12) discard;
    diffuseColor.rgb *= 0.3;
  } else diffuseColor.rgb *= pane < 0.62 ? 0.07 : mix(0.25, 0.55, pane); // burnt black, or filthy
  diffuseColor.a = max(diffuseColor.a, 0.9);`;
      if (!['glass', 'cables', 'bags', 'cones', 'fdrum'].includes(kind)) f = f.replace('#include <map_fragment>', `#include <map_fragment>\n  ${clipped ? '' : '// '}if (gCut < 1e4) diffuseColor.rgb *= 1.0 - (1.0 - smoothstep(0.0, 1.6, gCut - vFW.y)) * 0.45 * (0.6 + 0.4 * fn(vec2(vFW.x + vFW.z, vFW.y) * 2.3)); // charred along the break\n  if (!gl_FrontFacing && vFW.y > 8.0) diffuseColor.rgb = vec3(0.05, 0.045, 0.04); // the burnt-out inside, where the tops fell in (lower down some of the model's own faces are the wrong way round: the plinth)`); // (goes in first, so it ends up after the body: the concrete builds its colour anew and would wipe it out)
      if (body) f = f.replace('#include <map_fragment>', `#include <map_fragment>\n  {\n  ${body}\n  }`);
      if (c.side === THREE.DoubleSide) f = f.replace('#include <color_fragment>', `#include <color_fragment>\n  if (!gl_FrontFacing && vFW.y > 8.0${clipped ? ' && gCut < 1e4' : ' && false'}) { float h = vFW.y / 0.075, r = fh(vec2(floor(h), floor((vFW.x + vFW.z) / 0.22 + 0.5 * mod(floor(h), 2.0)))); diffuseColor.rgb = mix(vec3(0.17, 0.085, 0.065), vec3(0.2, 0.18, 0.16), step(0.72, r)) * (0.55 + 0.35 * r + 0.4 * fn(vFW.xz * 1.3 + vFW.y)) * (1.0 - 0.45 * step(0.86, fract(h))); } // the wall seen from behind, where its top is gone: raw courses of brick`).replace('#include <aomap_fragment>', '#include <aomap_fragment>\n  if (!gl_FrontFacing && vFW.y > 8.0) reflectedLight.indirectDiffuse = max(reflectedLight.indirectDiffuse, diffuseColor.rgb * 0.6);');
      sh.fragmentShader = f;
    };
    c.customProgramCacheKey = () => `factoryv2p_${kind}${kerb ? '_k' : ''}${clipped ? '' : '_whole'}`; return c; };
    const w = ['concrete', 'wall', 'foot', 'shutter', 'metal', 'plain'].includes(kind) ? dress(c.clone(), false) : null;
    if (w && !m.isInstancedMesh) whole.push([m, w, kerb]);
    done.set(m.material, { cut: dress(c, true), whole: w });
    m.material = c;
  });
  for (const [m, mat, kerb] of whole) { const s = splitUncut(m, westFace, kerb); if (s) s.material = mat; }
  return { gapTop };
}

// graffiti low on the facades, creepers hanging from above, weeds at the foot; placed on the faces of the
// factory's tall collision proxies that look onto open ground. Visual only; weeds stay under 0.5 m.
// The model's four traffic cones were low-poly blocks in a flat green: cut them out of its props mesh and keep
// where they stood; factoryDressing puts real ones there (see oldCones).
const CONE_SPOTS = [];
function takeCones(root) {
  root.traverse((m) => {
    if (!m.isMesh || m.isInstancedMesh || !/^Props2_/.test(m.material.name || '') || !m.geometry.index) return;
    const g = m.geometry, p = g.attributes.position, I = g.index.array, n = p.count, v = new THREE.Vector3(), W = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { v.fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld); W[3 * i] = v.x; W[3 * i + 1] = v.y; W[3 * i + 2] = v.z; }
    const weld = new Map(), rep = new Int32Array(n), par = Int32Array.from({ length: n }, (_, i) => i);
    for (let i = 0; i < n; i++) { const k = `${Math.round(W[3 * i] * 200)},${Math.round(W[3 * i + 1] * 200)},${Math.round(W[3 * i + 2] * 200)}`; if (!weld.has(k)) weld.set(k, i); rep[i] = weld.get(k); }
    const f = (x) => { while (par[x] !== x) { par[x] = par[par[x]]; x = par[x]; } return x; };
    for (let t = 0; t < I.length; t += 3) { const a = f(rep[I[t]]); par[f(rep[I[t + 1]])] = a; par[f(rep[I[t + 2]])] = a; }
    const comp = new Map();
    for (let i = 0; i < n; i++) {
      const r = f(rep[i]); let c = comp.get(r);
      if (!c) comp.set(r, c = { mn: [1e9, 1e9, 1e9], mx: [-1e9, -1e9, -1e9] });
      for (let k = 0; k < 3; k++) { c.mn[k] = Math.min(c.mn[k], W[3 * i + k]); c.mx[k] = Math.max(c.mx[k], W[3 * i + k]); }
    }
    const cone = new Set();
    for (const [r, c] of comp) {
      const h = c.mx[1] - c.mn[1], w = c.mx[0] - c.mn[0], d = c.mx[2] - c.mn[2];
      if (c.mn[1] < 0.3 && h > 0.85 && h < 1.15 && w < 0.7 && d < 0.7) { cone.add(r); CONE_SPOTS.push([(c.mn[0] + c.mx[0]) / 2, c.mn[1], (c.mn[2] + c.mx[2]) / 2]); }
    }
    if (!cone.size) return;
    const keep = [];
    for (let t = 0; t < I.length; t += 3) if (!cone.has(f(rep[I[t]]))) keep.push(I[t], I[t + 1], I[t + 2]);
    g.setIndex(keep);
  });
}

// Real traffic cones, as left for twenty years: the fluorescent orange faded to a chalky salmon on the sun side,
// the reflective sleeves grey and peeling, the rubber base cracked and caked with mud. Two knocked over, one
// crushed under something heavy. 0.7 m standing; the lying ones are under 0.4 m.
function oldCones(scene) {
  if (!CONE_SPOTS.length) return;
  const prof = [[0.17, 0], [0.165, 0.03], [0.15, 0.06], [0.04, 0.66], [0.032, 0.69], [0.0, 0.695]].map(([r, y]) => new THREE.Vector2(r, y));
  const body = new THREE.LatheGeometry(prof, 28);
  const base = new THREE.BoxGeometry(0.4, 0.035, 0.4).translate(0, 0.0175, 0);
  const bodyMat = new THREE.MeshLambertMaterial({ color: 0xffffff });
  bodyMat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('void main() {', 'varying vec3 vCL;\nvarying vec3 vCWN;\nvoid main() {\n  vCL = position;')
      .replace('#include <project_vertex>', '#include <project_vertex>\n  vCWN = normalize(mat3(modelMatrix) * normal);');
    sh.fragmentShader = sh.fragmentShader.replace('void main() {', `varying vec3 vCL;
varying vec3 vCWN;
float fh(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float fn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(fh(i), fh(i + vec2(1, 0)), f.x), mix(fh(i + vec2(0, 1)), fh(i + vec2(1, 1)), f.x), f.y); }
void main() {`).replace('#include <map_fragment>', `#include <map_fragment>
  { float y = vCL.y, a = atan(vCL.z, vCL.x);
    vec2 p = vec2(a * 2.0, y * 6.0);
    vec3 c = mix(vec3(0.42, 0.15, 0.06), vec3(0.62, 0.3, 0.2), smoothstep(-0.2, 0.9, vCWN.y + 0.3 * fn(p * 1.3))); // faded most where the sun hit
    c *= 0.8 + 0.35 * fn(p * 4.0 + 3.0);
    float band = step(0.36, y) * step(y, 0.46) + step(0.52, y) * step(y, 0.58);
    float peel = smoothstep(0.45, 0.7, fn(p * 3.0 + 9.0));
    c = mix(c, vec3(0.36, 0.35, 0.32) * (0.75 + 0.4 * fn(p * 9.0)), band * (1.0 - peel));      // reflective sleeves gone grey, peeling
    c = mix(c, vec3(0.2, 0.16, 0.12), (1.0 - smoothstep(0.0, 0.22, y)) * 0.75);               // mud splashed up
    c *= 1.0 - 0.45 * smoothstep(0.6, 0.85, fn(vec2(a * 6.0, y * 30.0)));                     // scuffs and scratches
    c *= 1.0 - 0.35 * smoothstep(0.55, 0.8, fn(vec2(a * 3.0, y * 1.5) + 5.0));                // grime run down
    diffuseColor.rgb = c; }`);
  };
  bodyMat.customProgramCacheKey = () => 'factory_old_cone';
  const baseMat = new THREE.MeshLambertMaterial({ color: 0x2b2723 }); // rubber dusty with dried mud
  const bodies = [], bases = [], q = new THREE.Quaternion(), e = new THREE.Euler(), m4 = new THREE.Matrix4();
  CONE_SPOTS.forEach(([x, y, z], i) => {
    let pos = new THREE.Vector3(x, y, z), sc = new THREE.Vector3(1, 1, 1);
    if (i % 4 === 1 || i % 4 === 3) { // knocked over: on its side, resting on the base edge and the tip
      e.set(0, i * 1.7, Math.PI / 2 + 0.27); pos.y = 0.2; pos.z += 1.1; // rolled off the kerb into the road: the base's edge and the tip on the ground
    } else if (i % 4 === 2) { e.set(0.12, i, 0.05); sc.set(1.15, 0.62, 1.0); }             // crushed and splayed
    else e.set(0.04, i * 2.3, -0.03);                                                        // still standing, leaning
    m4.compose(pos, q.setFromEuler(e), sc);
    bodies.push(body.clone().applyMatrix4(m4)); bases.push(base.clone().applyMatrix4(m4));
  });
  const add = (geos, mat, name) => { const m = new THREE.Mesh(mergeGeometries(geos), mat); m.name = name; m.castShadow = m.receiveShadow = true; scene.add(m); };
  add(bodies, bodyMat, 'factory_old_cones'); add(bases, baseMat, 'factory_old_cone_bases');
}

export function factoryDressing(scene) {
  oldCones(scene);
  let seed = 41;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  const range = (a, b) => a + (b - a) * rnd();
  const solid = MAP_BOXES.filter((b) => !['paving', 'boundary', 'roof', 'warehouse', 'catwalk'].includes(b[6]) && b[1] < 1.2 && b[4] > 0.05);
  const blocked = (x, z, r) => solid.some(([x0, , z0, x1, , z1]) => x > x0 - r && x < x1 + r && z > z0 - r && z < z1 + r);
  const open = (x, z) => Math.abs(x) < 45.3 && Math.abs(z) < 45.3 && !blocked(x, z, 0.05);
  const graf = [], vines = [], weeds = [], wires = [];
  let cseed = 977; // the fallen wires draw from their own sequence: the rest keeps its placement
  const crnd = () => { cseed = (cseed * 1664525 + 1013904223) >>> 0; return cseed / 4294967296; };
  const crange = (a, b) => a + (b - a) * crnd();
  for (const [x0, y0, z0, x1, y1, z1, t] of MAP_BOXES) {
    if (t !== 'proxy' || y1 < 5 || y0 > 0.5 || x1 > 3) continue;
    for (const [axis, plane, sgn, a0, a1] of [['x', x0, -1, z0, z1], ['x', x1, 1, z0, z1], ['z', z0, -1, x0, x1], ['z', z1, 1, x0, x1]]) {
      if (a1 - a0 < 1.5) continue;
      const yaw = axis === 'x' ? (sgn > 0 ? Math.PI / 2 : -Math.PI / 2) : (sgn > 0 ? 0 : Math.PI);
      const at = (a, off) => (axis === 'x' ? [plane + sgn * off, a] : [a, plane + sgn * off]);
      // wires that once spanned the street: torn off, hanging from the facade and lying in loops on the ground
      if (y1 >= 6 && a1 - a0 > 3 && crnd() < 0.45) {
        const a = crange(a0 + 1, a1 - 1), [ox, oz] = at(a, 1.2);
        if (open(ox, oz)) {
          const n = 1 + Math.floor(crnd() * 3), h = crange(4.5, Math.min(y1, 9.5)), dir = crnd() < 0.5 ? -1 : 1, reach = crange(0.7, 1.5);
          for (let w = 0; w < n; w++) {
            const sp = (w - (n - 1) / 2) * 0.05, pts = [];
            const P = (al, off, y) => { const [x, z] = at(a + al + sp, off); pts.push(new THREE.Vector3(x, y, z)); };
            P(0, 0.06, h); P(dir * 0.1, reach * 0.25, h * 0.66); P(dir * 0.25, reach * 0.6, h * 0.3); P(dir * 0.45, reach, 0.35); P(dir * 0.7, reach + 0.15, 0.012);
            let al = dir * 0.7, off = reach + 0.15, heading = crange(-0.5, 0.5);
            for (let k = 0, len = 4 + Math.floor(crnd() * 8); k < len; k++) { // lying on the ground, wandering away along the wall
              heading += crange(-0.6, 0.6); heading = Math.max(-1.1, Math.min(1.1, heading));
              const nal = al + dir * 0.8 * Math.cos(heading), noff = Math.max(0.3, off + 0.8 * Math.sin(heading));
              const [x, z] = at(a + nal + sp, noff); if (!open(x, z)) break;
              al = nal; off = noff; P(al, off, 0.012);
            }
            if (pts.length > 5) wires.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, false, 'centripetal'), pts.length * 8, 0.011 + 0.004 * crnd(), 4, false));
          }
        }
      }
      for (let a = a0 + range(0.5, 2); a < a1 - 0.8; a += range(2.5, 5)) {
        const [gx, gz] = at(a, 0.8);
        if (!open(gx, gz)) continue;
        const [px, pz] = at(a, 0.07);
        const r = rnd();
        if (r < 0.4) { const w = Math.min(range(1.4, 3), (a1 - a0) - 0.4); graf.push([px, range(1.1, 1.9), pz, yaw, w, w * 0.5, Math.floor(rnd() * 8)]); }
        else if (r < 0.7 && y1 >= 6) { const h = range(2, 4.5); vines.push([px, Math.min(y1, 8) - h / 2, pz, yaw, range(1, 1.8), h, 0]); }
        const [wx, wz] = at(a + range(-0.6, 0.6), 0.25);
        if (rnd() < 0.7 && open(wx, wz)) weeds.push([wx, 0, wz, range(0.25, 0.5), Math.floor(rnd() * 4)]);
      }
    }
  }
  const g = new THREE.Group(); g.name = 'factory_dressing'; dice(2613834692);
  planes(g, graf, new THREE.MeshLambertMaterial({ map: graffitiAtlas(), color: 0xb8b0a6, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6 }), 4, 2, 'factory_graffiti', 5);
  planes(g, vines, new THREE.MeshLambertMaterial({ map: vineTexture(), alphaTest: 0.45, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8 }), 1, 1, 'factory_vines', 6);
  tufts(g, weeds, new THREE.MeshLambertMaterial({ map: plantAtlas(), alphaTest: 0.4, side: THREE.DoubleSide }), 'factory_weeds');
  if (wires.length) {
    const m = new THREE.Mesh(mergeGeometries(wires), new THREE.MeshLambertMaterial({ color: 0x161514 }));
    m.castShadow = true; m.receiveShadow = true; m.name = 'factory_fallen_wires';
    g.add(m);
  }
  scene.add(g);
  return { graffiti: graf.length, vines: vines.length, weeds: weeds.length };
}

// The gap between the west wall and the factory block (z -25.3..-8.6) is closed: a block of the factory's
// concrete from the wall to the building, as tall as the building, sooted and damp like it. Collision: the
// matching box in shared/map.js.
export function factoryGapFill(scene, top) {
  const h = Math.max(8.2, top), x0 = -45.69, x1 = -44.2, z0 = -25.28, z1 = -8.64;
  const tex = new THREE.TextureLoader().load('/models/mapv2/factory_concrete.jpg');
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  const mat = new THREE.MeshLambertMaterial({ map: tex, color: 0xdcdad5 });
  mat.onBeforeCompile = (sh) => { sh.uniforms.wearMap = wear;
    sh.vertexShader = sh.vertexShader.replace('void main() {', 'varying vec3 vFW;\nvarying vec3 vFN;\nvoid main() {')
      .replace('#include <uv_vertex>', '#include <uv_vertex>\n  { vec3 wp = (modelMatrix * vec4(position, 1.0)).xyz, an = abs(normal);\n    vMapUv = (an.y > 0.5 ? wp.xz : an.x > an.z ? wp.zy : wp.xy) * 0.3; }')
      .replace('#include <project_vertex>', '#include <project_vertex>\n  vFW = (modelMatrix * vec4(transformed, 1.0)).xyz;\n  vFN = normalize(mat3(modelMatrix) * normal);');
    sh.fragmentShader = sh.fragmentShader.replace('void main() {', `${DAMAGE}\nvoid main() {`)
      .replace('#include <map_fragment>', `#include <map_fragment>
  { vec3 nW = normalize(vFN);
    diffuseColor.rgb = mix(vec3(dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11))), diffuseColor.rgb, 0.3);
    vec3 base = diffuseColor.rgb;
    diffuseColor.rgb *= 1.0 - battle(vFW, nW, 1.0);${DAMP}${FLOOR}
  }`);
  };
  mat.customProgramCacheKey = () => 'factory_gapfill';
  const m = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, h, z1 - z0), mat);
  m.position.set((x0 + x1) / 2, h / 2, (z0 + z1) / 2);
  m.castShadow = m.receiveShadow = true; m.name = 'factory_gapfill';
  scene.add(m);
}
