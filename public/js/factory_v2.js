// Map v2, phase 6: the factory's outside, worn by the fighting. The factory model (models/district/factory.glb)
// stays: its buildings, interior and the collision fitted to it are unchanged. Visual only, all in its shaders:
//  - clipped where it pokes through the perimeter wall and where its base ledge crosses the west path
//  - its own paving and road are hidden: the v2 ground (with its cracks, oil and broken concrete) runs under it
//  - the plain concrete walls get the real concrete photo, projected in world metres (was one stretched blur)
//  - every wall: grime splashed up the foot, soot plumes from fires and burnt-out windows, rain and rust
//    streaks, clusters of bullet impacts at body height; burnt-out, sooted windows
import * as THREE from 'three';

const DAMAGE = /* glsl */ `
varying vec3 vFW;
varying vec3 vFN;
uniform sampler2D triMap;
float fh(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); } // no sin(): exact on every GPU
float fn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(fh(i), fh(i + vec2(1, 0)), f.x), mix(fh(i + vec2(0, 1)), fh(i + vec2(1, 1)), f.x), f.y); }
// a coordinate running along the wall (metres), different for walls facing different ways
float along(vec3 p, vec3 n) { vec2 t = normalize(vec2(-n.z, n.x) + 1e-4); return dot(p.xz, t) + floor(n.x * 2.0 + 0.5) * 37.0 + floor(n.z * 2.0 + 0.5) * 71.0; }
float battle(vec3 p, vec3 n, float shots) {
  float u = along(p, n), y = p.y, d = 0.0;
  // grime splashed up the foot
  if (y < 3.0) d = (1.0 - smoothstep(0.0, 2.4, y + (fn(vec2(u * 1.5, 0.0)) - 0.5) * 1.0)) * (0.4 + 0.3 * fn(vec2(u * 2.0, y * 3.0)));
  // soot plumes: a fire at the foot, or a burnt-out window higher up
  float c = floor(u / 5.0), h = fh(vec2(c, 7.1));
  if (h < 0.72) {
    float cx = (c + 0.3 + 0.4 * fh(vec2(c, 2.3))) * 5.0, y0 = h < 0.2 ? 0.0 : floor(fh(vec2(c, 5.0)) * 3.0) * 3.5 + 1.6, yy = y - y0;
    float w = 1.0 + max(yy, 0.0) * 0.5, dd = abs(u - cx + (fn(vec2(yy * 0.6, c)) - 0.5) * 1.6) / w;
    float body = (1.0 - smoothstep(0.2, 1.0, dd + (fn(vec2(u * 1.2, y * 0.9)) - 0.5) * 0.7)) * smoothstep(-0.5, 0.3, yy) * (1.0 - smoothstep(4.0, 10.0, yy));
    body *= 0.55 + 0.45 * fn(vec2(u * 4.0, y * 0.35));                // streaky, not a cloud
    if (y0 == 0.0) body *= smoothstep(0.0, 1.6, yy) * 0.85;           // a fire at the foot: thin at the ground, not a black blob
    d = max(d, body * (0.75 + 0.15 * fh(vec2(c, 9.0))));
  }
  // blast scorch: a big burnt patch round where a shell hit
  float b = floor(u / 9.0); vec2 bc = vec2((b + 0.3 + 0.4 * fh(vec2(b, 4.4))) * 9.0, 1.2 + 3.0 * fh(vec2(b, 8.8)));
  float bd = length((vec2(u, y) - bc) / vec2(1.0, 0.85)) / (1.4 + 1.2 * fh(vec2(b, 1.9)));
  d = max(d, step(fh(vec2(b, 6.6)), 0.4) * (1.0 - smoothstep(0.35, 1.0, bd + (fn(vec2(u, y) * 1.7) - 0.5) * 0.7)) * 0.8);
  // rain and rust running down
  float s = fn(vec2(u * 5.0, 0.5)) * fn(vec2(u * 1.3, y * 0.12));
  d = max(d, smoothstep(0.35, 0.6, s) * 0.55 * fn(vec2(u * 9.0, y * 0.6)));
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

export function factoryV2(root, westFace) {
  const tri = new THREE.TextureLoader().load('/models/mapv2/factory_concrete.jpg');
  tri.wrapS = tri.wrapT = THREE.RepeatWrapping; tri.colorSpace = THREE.SRGBColorSpace; tri.anisotropy = 8;
  const done = new Map();
  root.traverse((m) => {
    if (!m.isMesh) return;
    const name = m.material.name || '';
    if (/^(Road|Paving)_/.test(name)) { m.visible = false; return; } // the v2 ground runs under the factory
    if (done.has(m.material)) { m.material = done.get(m.material); return; }
    const kind = /Windows/.test(name) ? 'glass'
      : /^Concrete/.test(name) ? 'concrete'
      : /^(Building|Brickwork)/.test(name) ? 'wall'
      : /^(RustyMetal|RoofingIron|GarageDoor|WaterTower|Pipes)/.test(name) ? 'metal' : 'plain';
    const c = m.material.clone();
    c.onBeforeCompile = (sh) => {
      sh.uniforms.triMap = { value: tri };
      sh.vertexShader = sh.vertexShader.replace('void main() {', 'varying vec3 vFW;\nvarying vec3 vFN;\nvoid main() {')
        .replace('#include <project_vertex>', '#include <project_vertex>\n  vFW = (modelMatrix * vec4(transformed, 1.0)).xyz;\n  vFN = normalize(mat3(modelMatrix) * normal);');
      let f = sh.fragmentShader.replace('void main() {', `${DAMAGE}\nvoid main() {
  if (vFW.x < -45.68 || (vFW.x < ${westFace.toFixed(2)} && vFW.y < 0.8 && abs(vFW.z) > 31.0)) discard;`);
      let body = '';
      const n = 'vec3 nW = normalize(vFN);';
      if (kind === 'concrete') body = `${n}
  vec3 an = abs(nW);                                                 // project along the dominant axis (2 fetches)
  vec2 pr = an.y > max(an.x, an.z) ? vFW.xz : (an.x > an.z ? vFW.zy : vFW.xy);
  vec3 tc = mix(texture2D(triMap, pr * 0.3).rgb, texture2D(triMap, pr * 0.083 + 0.37).rgb, 0.3 + 0.4 * fn(pr * 0.19)); // two scales: no rows of 3 m tiles
  float L = dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11));
  tc = mix(vec3(dot(tc, vec3(0.3, 0.59, 0.11))), tc, 0.3);          // the photo is warm; this concrete is grey
  diffuseColor.rgb = tc * (0.35 + 0.75 * L);
  diffuseColor.rgb *= 1.0 - battle(vFW, nW, 1.0);`;
      else if (kind === 'wall') body = `${n}\n  diffuseColor.rgb *= 1.0 - battle(vFW, nW, 1.0);`;
      else if (kind === 'metal') body = `${n}\n  diffuseColor.rgb *= 1.0 - 0.8 * battle(vFW, nW, 0.0);`;
      else if (kind === 'glass') body = `${n}
  float gu = along(vFW, nW), pane = fh(floor(vec2(gu / 1.3, vFW.y / 1.1)));
  diffuseColor.rgb *= pane < 0.3 ? 0.08 : mix(0.25, 0.6, pane);   // some burnt out black, the rest filthy
  diffuseColor.a = max(diffuseColor.a, 0.9);`;
      if (body) f = f.replace('#include <map_fragment>', `#include <map_fragment>\n  {\n  ${body}\n  }`);
      sh.fragmentShader = f;
    };
    c.customProgramCacheKey = () => `factoryv2_${kind}`;
    done.set(m.material, c);
    m.material = c;
  });
}
