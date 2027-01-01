// The finish of everything on wheels: lacquer that mirrors the sky, chrome, rubber, and glass. The colour stays the colour; what years in the yard did
// is fine and sharp (stone chips, a film of road dirt low down, dust on top), not big soft clouds of rust: those made the vehicles look out of focus.
import * as THREE from 'three';
import { photo } from './photo_tex.js';

let chipPic; const chips = () => { if (!chipPic) { chipPic = new THREE.TextureLoader().load('/models/props/container_wear.webp'); chipPic.wrapS = chipPic.wrapT = THREE.RepeatWrapping; chipPic.anisotropy = 8; } return { value: chipPic }; };
const WORLD = 'vec3 eV = (vec4(vViewPosition, 0.0) * viewMatrix).xyz, eP = cameraPosition - eV, eN = (vec4(normal, 0.0) * viewMatrix).xyz;';
const NOISE = `float eh(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float en(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(eh(i), eh(i + vec2(1, 0)), f.x), mix(eh(i + vec2(0, 1)), eh(i + vec2(1, 1)), f.x), f.y); }
// what a smooth surface mirrors: the ground, a dark skyline with an uneven edge, the sky with clouds in it
vec3 eSky(vec3 r) { float a = atan(r.z, r.x) * 3.0, line = 0.06 + 0.13 * eh(vec2(floor(a * 2.0), 3.0)); vec3 up = mix(vec3(0.62, 0.66, 0.7), vec3(0.22, 0.31, 0.44), smoothstep(0.0, 0.8, r.y)); up = mix(up, vec3(0.82), 0.6 * smoothstep(0.45, 0.75, en(r.xz / max(r.y + 0.25, 0.2) * 1.4)));
  return mix(r.y < 0.0 ? vec3(0.13, 0.125, 0.12) : vec3(0.1, 0.1, 0.105), up, smoothstep(line - 0.015, line + 0.015, r.y)); }
`;
// gloss 0..1; dirt, chipped 0..1; junk 0..1: left standing for twenty years, the paint chalky, whole patches rusted through (with sharp edges); char: a { value } shared with a fire (0 as it was, 1 burnt black: tankfire.js); inside: what one sees of the back of the sheets
export function enamel(color, { name = 'veh_coat', gloss = 0.8, dirt = 0.5, chipped = 0.35, metal = 0, map = null, normalMap = null, vertexColors = false, char = null, junk = 0, side = THREE.FrontSide } = {}) {
  const m = new THREE.MeshLambertMaterial({ color, map, normalMap, vertexColors, side, shadowSide: THREE.BackSide }), rust = photo('rust_coarse_01'); m.name = name || ''; const none = { value: 0 };
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { chipMap: chips(), rustMap: { value: rust.map }, eK: { value: new THREE.Vector4(gloss, dirt, chipped, metal) }, eChar: char || none, eJunk: { value: junk } });
    sh.vertexShader = sh.vertexShader.replace('#include <shadowmap_vertex>', THREE.ShaderChunk.shadowmap_vertex.replace(/normalShadowBias/g, 'normalShadowBias + 0.06')); // (curved sheet threw a net of shadows on itself)
    sh.fragmentShader = sh.fragmentShader.replace('void main() {', `uniform sampler2D chipMap, rustMap; uniform vec4 eK; uniform float eChar, eJunk; float eShine = 1.0;\n${NOISE}void main() {`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
  { ${WORLD} vec3 g = abs((vec4(nonPerturbedNormal, 0.0) * viewMatrix).xyz); vec2 q = g.y > max(g.x, g.z) ? eP.xz : g.x > g.z ? eP.zy : eP.xy; float up = smoothstep(0.55, 0.95, eN.y), y = eP.y;
    vec3 c = diffuseColor.rgb; float fine = en(q * 140.0), mid = en(q * 11.0), run = en(vec2(q.x * 38.0, q.y * 1.1));
    c *= 0.95 + 0.07 * fine;
    vec3 k = texture2D(chipMap, q * vec2(0.42, 0.5) + 0.13).rgb, rc = texture2D(rustMap, q * 1.9).rgb;                     // chips down to the steel, rust in them and a little of it run down
    float bare = smoothstep(0.42, 0.55, k.r * eK.z * 1.9) * (1.0 - up * 0.4), ran = smoothstep(0.25, 0.9, k.g) * eK.z * 0.55;
    c = mix(c, c * vec3(0.66, 0.5, 0.4), ran); c = mix(c, rc * vec3(0.8, 0.66, 0.58), bare);
    float gone = 0.0; if (eJunk > 0.0) { c = mix(c, vec3(dot(c, vec3(0.3, 0.59, 0.11))) * 1.12 + 0.025, eJunk * (0.28 + 0.3 * up));
      float w = 0.42 * en(q * 1.5 + 4.0) + 0.27 * en(q * 4.3) + 0.17 * en(q * 13.0) + 0.14 * en(q * 47.0) + 0.17 * (1.0 - smoothstep(0.25, 1.1, y)) + 0.07 * up + 0.1 * k.r, at = mix(1.1, 0.6, eJunk);
      gone = smoothstep(at, at + 0.018, w); float halo = smoothstep(at - 0.075, at, w); vec3 deep = rc * mix(vec3(0.62, 0.42, 0.34), vec3(1.15, 0.86, 0.68), en(q * 7.0 + 9.0)) * (0.7 + 0.5 * fine);
      c = mix(c, c * vec3(0.72, 0.52, 0.4), halo * 0.75); c *= 1.0 - 0.35 * smoothstep(at - 0.02, at, w) * (1.0 - gone); c = mix(c, c * vec3(0.6, 0.42, 0.32), eJunk * 0.6 * smoothstep(0.62, 0.86, en(vec2(q.x * 21.0, q.y * 0.7 + 3.0))) * (1.0 - up)); c = mix(c, deep, gone); }
    float film = eK.y * (0.9 * (1.0 - smoothstep(0.12, 0.85, y + (mid - 0.5) * 0.3)) * (0.55 + 0.45 * fine) + 0.22 * smoothstep(0.55, 0.9, run) * (1.0 - up) + up * (0.16 + 0.22 * mid));
    c = mix(c, vec3(0.19, 0.165, 0.13), clamp(film, 0.0, 0.85));
    if (eChar > 0.0) { vec2 bend = q + 0.8 * vec2(en(q * 2.1 + 3.0), en(q * 2.1 + 17.0)); float f = 0.42 * en(bend * 1.3) + 0.27 * en(bend * 3.3 + 5.0) + 0.18 * en(bend * 8.7) + 0.13 * en(q * 31.0); // soot: from the top down, in tongues, the paint browning ahead of it
      float when = 0.5 * (1.0 - smoothstep(0.4, 3.5, y)) + 0.5 * f - 0.14 * en(vec2(q.x * 9.0, q.y * 0.5)), t = eChar * 1.25, b = smoothstep(when, when + 0.1, t), warm = smoothstep(when - 0.16, when, t);
      c = mix(c, c * vec3(0.5, 0.32, 0.2) * (0.7 + 0.6 * fine), warm); vec3 burnt = mix(vec3(0.034, 0.031, 0.029) * (0.7 + 0.6 * mid), mix(vec3(dot(rc, vec3(0.333))), rc, 0.55) * 0.5, smoothstep(0.5, 0.72, 0.5 * en(q * 2.7) + 0.3 * en(q * 9.0) + 0.2 * en(q * 29.0))); c = mix(c, burnt, b); film = max(film, max(b, warm * 0.7)); }
    if (!gl_FrontFacing) { c = vec3(0.022); film = 1.0; }
    eShine = (1.0 - clamp(film * 1.15, 0.0, 1.0)) * (1.0 - bare) * (1.0 - gone) * (1.0 - 0.55 * eJunk); diffuseColor.rgb = c; }`)
      .replace('#include <opaque_fragment>', `{ ${WORLD} vec3 v = normalize(eV), r = reflect(-v, eN); float nv = clamp(dot(v, eN), 0.0, 1.0), f = mix(0.045 + 0.7 * pow(1.0 - nv, 4.0), 0.62 + 0.3 * pow(1.0 - nv, 3.0), eK.w), lit = clamp(dot(reflectedLight.directDiffuse, vec3(0.6)) / max(dot(diffuseColor.rgb, vec3(0.6)), 0.02), 0.0, 1.0);
    vec3 s = eSky(r) * (0.55 + 0.45 * lit); float hot = pow(max(dot(r, vec3(0.531, 0.761, 0.372)), 0.0), 260.0) * 3.5 * lit; outgoingLight = mix(outgoingLight, s * mix(vec3(1.0), diffuseColor.rgb * 1.5, eK.w), f * eK.x * eShine) + vec3(1.0, 0.93, 0.8) * (hot * eK.x * eShine); }
  #include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => 'enamel4'; return m;
}

// ---- glass. Two materials with one shader: whole, and what is left in the frame after it broke
let panes;
export function glass() {
  if (panes) return panes;
  const S = 256, c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, S, S);
  let s = 5; const r = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; g.fillStyle = '#fff'; // teeth all round the edge
  for (let e = 0; e < 4; e++) { g.save(); g.translate(S / 2, S / 2); g.rotate(e * Math.PI / 2); g.translate(-S / 2, -S / 2); for (let x = -6; x < S;) { const w = 5 + 46 * r() ** 2, h = r() < 0.3 ? 3 : (r() < 0.22 ? 74 : 24) * (0.15 + r()); g.beginPath(); g.moveTo(x, -2); g.lineTo(x + w, -2); g.lineTo(x + w * (0.1 + 0.8 * r()), h); g.fill(); x += w * 0.8; } g.restore(); }
  const teeth = new THREE.CanvasTexture(c), full = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1); full.needsUpdate = true;
  const make = (map, name) => { const m = new THREE.MeshLambertMaterial({ color: 0x1d2624, transparent: true, side: THREE.DoubleSide, depthWrite: false }); m.name = name; m.defines = { USE_UV: '' };
    m.onBeforeCompile = (sh) => { sh.uniforms.paneMap = { value: map }; sh.fragmentShader = sh.fragmentShader.replace('void main() {', `uniform sampler2D paneMap;\n${NOISE}void main() {\n  if (texture2D(paneMap, vUv).r < 0.5) discard;`)
      .replace('#include <opaque_fragment>', `{ ${WORLD} vec3 v = normalize(eV); if (dot(v, eN) < 0.0) eN = -eN; vec3 r = reflect(-v, eN); float nv = clamp(dot(v, eN), 0.0, 1.0), f = 0.07 + 0.85 * pow(1.0 - nv, 3.5), edge = min(min(vUv.x, 1.0 - vUv.x), min(vUv.y, 1.0 - vUv.y));
    float dust = 0.1 + 0.2 * (1.0 - smoothstep(0.0, 0.16, edge + 0.08 * en(vUv * 9.0))) + 0.1 * smoothstep(0.55, 0.9, en(vec2(vUv.x * 60.0, vUv.y * 2.0))); vec3 s = eSky(r);
    vec3 lit = reflectedLight.directDiffuse / max(diffuseColor.rgb, vec3(0.01)) + reflectedLight.indirectDiffuse / max(diffuseColor.rgb, vec3(0.01)); float a = clamp(f + dust + 0.22, 0.0, 1.0);
    outgoingLight = (s * f + vec3(0.2, 0.185, 0.155) * clamp(lit, 0.0, 1.5) * dust + vec3(0.01, 0.016, 0.015) * 0.22 + vec3(1.0, 0.93, 0.8) * pow(max(dot(r, vec3(0.531, 0.761, 0.372)), 0.0), 500.0) * 4.0) / a; diffuseColor.a = a; }
  #include <opaque_fragment>`); };
    m.customProgramCacheKey = () => 'veh_pane1'; return m; };
  return panes = { whole: make(full, 'veh_pane'), broken: make(teeth, 'veh_pane_left') };
}
// picture coordinates over a pane that has none (0..1 along its two longer sides)
export function paneUv(g) {
  g.computeBoundingBox(); const b = g.boundingBox, s = b.getSize(new THREE.Vector3()).toArray(), p = g.attributes.position, axes = [0, 1, 2].sort((i, j) => s[j] - s[i]).slice(0, 2), lo = b.min.toArray(), uv = new Float32Array(p.count * 2), v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) { const a = v.fromBufferAttribute(p, i).toArray(); uv[i * 2] = (a[axes[0]] - lo[axes[0]]) / s[axes[0]]; uv[i * 2 + 1] = (a[axes[1]] - lo[axes[1]]) / s[axes[1]]; } g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); return g;
}
// one mesh that holds several panes: a geometry for each of them
export function apart(g) {
  const p = g.attributes.position, I = g.index ? g.index.array : Uint32Array.from({ length: p.count }, (_, i) => i), at = new Map(), up = [], find = (i) => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; }, id = new Int32Array(p.count);
  for (let i = 0; i < p.count; i++) { const k = [p.getX(i), p.getY(i), p.getZ(i)].map((x) => x.toFixed(3)).join(); if (!at.has(k)) { at.set(k, up.length); up.push(up.length); } id[i] = at.get(k); }
  for (let t = 0; t < I.length; t += 3) { const a = find(id[I[t]]); up[find(id[I[t + 1]])] = a; up[find(id[I[t + 2]])] = find(a); }
  const sets = new Map(); for (let t = 0; t < I.length; t += 3) { const r = find(id[I[t]]); if (!sets.has(r)) sets.set(r, []); sets.get(r).push(I[t], I[t + 1], I[t + 2]); }
  const n = g.attributes.normal, both = []; // (the same window left and right is two panes)
  for (const list of sets.values()) { const mid = list.reduce((a, i) => a + p.getX(i), 0) / list.length, half = [[], []]; let side = 0; for (let t = 0; t < list.length; t += 3) { if (Math.abs(n.getX(list[t])) > 0.6) side += 3; half[(p.getX(list[t]) + p.getX(list[t + 1]) + p.getX(list[t + 2])) / 3 < mid ? 0 : 1].push(list[t], list[t + 1], list[t + 2]); }
    if (side > list.length * 0.8 && half[0].length && half[1].length && n.getX(half[0][0]) * n.getX(half[1][0]) < 0) both.push(...half); else both.push(list); }
  return both.map((list) => { const q = new THREE.BufferGeometry(), P = new Float32Array(list.length * 3), N = new Float32Array(list.length * 3); list.forEach((i, k) => { P.set([p.getX(i), p.getY(i), p.getZ(i)], k * 3); N.set([n.getX(i), n.getY(i), n.getZ(i)], k * 3); }); q.setAttribute('position', new THREE.BufferAttribute(P, 3)); q.setAttribute('normal', new THREE.BufferAttribute(N, 3)); return q; });
}
// the dark under a vehicle, where no light gets in: without it a car in the shade seems to float
let under; export function shade(to, [x0, , z0, x1, , z1], grow = 0.45) {
  if (!under) { const N = 64, d = new Uint8Array(N * N * 4), e = (v) => { const t = Math.min(1, (1 - Math.abs(v)) / 0.34); return t * t * (3 - 2 * t); }; for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) d[(j * N + i) * 4 + 3] = 225 * e((i + 0.5) / N * 2 - 1) * e((j + 0.5) / N * 2 - 1);
    const map = new THREE.DataTexture(d, N, N); map.magFilter = map.minFilter = THREE.LinearFilter; map.needsUpdate = true; under = new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6 }); under.name = 'under_vehicles'; }
  const m = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0 + grow * 2, z1 - z0 + grow * 2).rotateX(-Math.PI / 2), under); m.position.set((x0 + x1) / 2, 0.022, (z0 + z1) / 2); m.renderOrder = 1; m.name = 'under_vehicles'; to.add(m); return m;
}
