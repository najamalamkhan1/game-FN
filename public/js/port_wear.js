// Steel, sheet iron and concrete of the Abandoned Port after twenty years of salt air: one shader, set up per surface.
import * as THREE from 'three';
import { photo } from './photo_tex.js';

// wear(material, {...}): the material's colour (and photo, if it has one) is the paint; over it
//   rust   0..1  how much of the paint is gone          run   0..1  rust and dirt washed down by the rain
//   plates [w,h] welded plates of that size, metres     low   [height, colour]: another paint below that height (a ship's bottom)
//   high   [height, colour]: another paint above it     inner [x0,z0,x1,z1,colour]: faces inside that room were never painted
//   stone  true: concrete; stains are soot and moss, no rust
export function wear(mat, { rust = 0.4, run = 0.6, plates, low, high, inner, stone = false } = {}) {
  const p = photo(stone ? 'cracked_concrete_wall' : 'rust_coarse_01'), v3 = (hex) => { const c = new THREE.Color(hex); return `vec3(${c.r.toFixed(4)}, ${c.g.toFixed(4)}, ${c.b.toFixed(4)})`; }, f = (n) => n.toFixed(3);
  const body = `
  { vec3 wP = cameraPosition - (vec4(vViewPosition, 0.0) * viewMatrix).xyz, nG = inverseTransformDirection(normalize(vNormal), viewMatrix), an = abs(nG);
    float u = an.x > an.z ? wP.z : wP.x, up = smoothstep(0.6, 0.9, an.y); vec2 q = mix(vec2(u, wP.y), wP.xz, up);
    vec3 c = diffuseColor.rgb;
    ${low ? `c = mix(${v3(low[1])}, c, smoothstep(-0.03, 0.03, wP.y - ${f(low[0])} + (wn(q * 3.0) - 0.5) * 0.05));` : ''}
    ${high ? `c = mix(c, ${v3(high[1])}, step(${f(high[0])}, wP.y));` : ''}
    ${inner ? `{ vec2 s = wP.xz + nG.xz * 0.2; if (s.x > ${f(inner[0])} && s.x < ${f(inner[2])} && s.y > ${f(inner[1])} && s.y < ${f(inner[3])} && wP.y < 3.1) c = ${v3(inner[4])}; }` : ''}
    float big = 0.48 * wn(q * vec2(0.42, 0.6) + 3.1) + 0.27 * wn(q * 1.7) + 0.16 * wn(q * vec2(6.1, 4.3)) + 0.09 * wn(q * 15.0);
    vec3 t = texture2D(wearMap, q * ${stone ? '0.36' : '0.45'}).rgb; float l = dot(t, vec3(0.3, 0.59, 0.11)), mean = dot(wearMean, vec3(0.3, 0.59, 0.11)), grit = clamp(l / max(mean, 0.02) - 1.0, -0.8, 1.2);
    float foot = 1.0 - smoothstep(0.0, 0.7, wP.y);
    c = mix(c, vec3(dot(c, vec3(0.3, 0.59, 0.11))) * 1.15, 0.2 + 0.3 * big);                          // bleached
    ${stone ? `c *= mix(vec3(1.0), t / max(wearMean, vec3(0.02)), vec3(0.55)) * (0.72 + 0.5 * big);
    c = mix(c, c * vec3(0.5, 0.52, 0.42), smoothstep(0.42, 0.7, big + foot * 0.25) * 0.75);             // moss and soot`
    : `c *= 0.86 + 0.28 * big + grit * 0.1;
    float seam = 0.0;
    ${plates ? `{ vec2 g = q / vec2(${f(plates[0])}, ${f(plates[1])}); g.x += 0.5 * mod(floor(g.y), 2.0); vec2 e = abs(fract(g) - 0.5) * vec2(${f(plates[0])}, ${f(plates[1])}); vec2 h = vec2(${f(plates[0] / 2)}, ${f(plates[1] / 2)}) - e;
      float d = min(h.x, h.y); seam = 1.0 - smoothstep(0.0, 0.16, d); c *= 0.9 + 0.2 * wh(floor(g) + 7.0); c *= 1.0 - 0.5 * (1.0 - smoothstep(0.006, 0.02, d)); }` : ''}
    float e = big + clamp(grit * 0.17, -0.12, 0.16) + foot * 0.1 + up * 0.08 + seam * 0.09, at = ${f(0.86 - 0.52 * rust)};
    vec3 rc = mix(vec3(l), t, 0.4) * vec3(0.66, 0.55, 0.48) * (0.7 + 0.6 * wn(q * 2.1 + 9.0));
    c = mix(c, c * vec3(0.78, 0.58, 0.45), smoothstep(at - 0.12, at + 0.02, e) * 0.8);                // stained before it breaks through
    c = mix(c, c * 1.35 + 0.02, (smoothstep(at - 0.035, at - 0.012, e) - smoothstep(at - 0.012, at, e)) * 0.35); // the paint's lifted edge
    c = mix(c, rc, smoothstep(at, at + 0.03, e) * 0.94);`}
    float streak = smoothstep(0.52, 0.86, wn(vec2(u * 7.0, wP.y * 0.22 + 4.0))) * (1.0 - up) * (0.4 + 0.6 * big);
    c = mix(c, c * ${stone ? 'vec3(0.42, 0.41, 0.38)' : 'vec3(0.55, 0.38, 0.27)'}, streak * ${f(run)});
    c = mix(c, vec3(0.1, 0.088, 0.07), foot * 0.6 * smoothstep(0.25, 0.65, big + foot * 0.45));         // mud thrown up
    c = mix(c, vec3(0.13, 0.12, 0.1), up * 0.45 * big);                                               // dust on what lies level
    diffuseColor.rgb = c; }`;
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.wearMap = { value: p.map }; sh.uniforms.wearMean = p.mean;
    sh.fragmentShader = sh.fragmentShader.replace('void main() {', `uniform sampler2D wearMap;
uniform vec3 wearMean;
float wh(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float wn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(wh(i), wh(i + vec2(1, 0)), f.x), mix(wh(i + vec2(0, 1)), wh(i + vec2(1, 1)), f.x), f.y); }
void main() {`).replace('#include <map_fragment>', `#include <map_fragment>${body}`);
  };
  mat.customProgramCacheKey = () => 'wear_' + JSON.stringify([rust, run, plates, low, high, inner, stone]);
  return mat;
}

// The sea: two trains of ripples, the sky in it, the haze over it. Drawn by its own small shader, no reflection pass.
export function sea(fog, sun) {
  const m = new THREE.ShaderMaterial({
    uniforms: { time: { value: 0 }, haze: { value: fog.color }, near: { value: fog.near }, far: { value: fog.far }, sun: { value: sun.position.clone().normalize() } },
    vertexShader: 'varying vec3 vW; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: `uniform float time, near, far; uniform vec3 haze, sun; varying vec3 vW;
float h(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
vec3 nd(vec2 p) { vec2 i = floor(p), f = fract(p), u = f * f * (3.0 - 2.0 * f), d = 6.0 * f * (1.0 - f); float a = h(i), b = h(i + vec2(1, 0)), c = h(i + vec2(0, 1)), e = h(i + vec2(1, 1));
  return vec3(mix(mix(a, b, u.x), mix(c, e, u.x), u.y), d * vec2(mix(b - a, e - c, u.y), mix(c - a, e - b, u.x))); }  // the noise and its slope
void main() {
  vec3 eye = cameraPosition - vW; float dist = length(eye); eye /= dist; float calm = 1.0 / (1.0 + dist * 0.035);
  vec3 a = nd(vW.xz * vec2(0.5, 0.33) + vec2(time * 0.32, time * 0.1)), b = nd(vW.xz * vec2(1.5, 1.1) + vec2(-time * 0.25, time * 0.42)), c = nd(vW.xz * 0.06);
  vec3 n = normalize(vec3(-(a.y * 0.13 + b.y * 0.12) * calm, 1.0, -(a.z * 0.1 + b.z * 0.12) * calm));
  float nv = max(dot(n, eye), 0.0), f = 0.03 + 0.97 * pow(1.0 - nv, 5.0); vec3 r = reflect(-eye, n);
  vec3 sky = mix(vec3(0.5, 0.5, 0.48), vec3(0.17, 0.25, 0.38), smoothstep(0.0, 0.55, r.y));
  vec3 deep = mix(vec3(0.026, 0.043, 0.042), vec3(0.05, 0.062, 0.052), c.x);                      // harbour water: green-grey, silt in it
  vec3 col = mix(deep, sky, min(f, 0.85)) + vec3(1.0, 0.86, 0.66) * pow(max(dot(r, sun), 0.0), 220.0) * 1.6;
  col *= 0.9 + 0.2 * a.x;
  gl_FragColor = vec4(mix(col, haze, smoothstep(near, far, dist)), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}` });
  return m;
}
