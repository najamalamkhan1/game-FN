// The light down in the metro, one for all that is there: the station (unlit, from its baked picture), the two
// stairwells, and the fighters. No lamp of three.js reaches the station, so it is worked out in the shaders:
//  - daylight comes in at the two mouths (z = +-22, x 4..8) and is gone some 10 m further in
//  - the stairwell gets darker the deeper one goes, so the mouth is not a black hole in a sunlit wall
//  - one tube over the platform, stuttering (flickerTube in metro_decay.js moves tubeI)
//  - the emergency lamps along the ceiling, dim and yellowed, always on: one sees who comes and where one's shot went
//  - and a little everywhere else
import * as THREE from 'three';

export const stationUni = { tubeA: { value: new THREE.Vector3(0, -99, 0) }, tubeB: { value: new THREE.Vector3(0, -98, 0) }, tubeI: { value: 0 } };
export const LAMP = { x: 6.95, y: -2.02, step: 9 }; // five of them, at z = -18 .. 18 (drawn by emergencyLamps in metro_decay.js)
const f = (v) => v.toFixed(2);
export const STATION_GLSL = `
#define LAMP_X ${f(LAMP.x)}
#define LAMP_Y ${f(LAMP.y)}
#define LAMP_STEP ${f(LAMP.step)}
uniform vec3 tubeA; uniform vec3 tubeB; uniform float tubeI;
float wellLight(float y) { return 1.0 - 0.64 * smoothstep(0.0, 1.0, -y * 0.2); }
vec3 stationLight(vec3 p, vec3 n) {
  float dz = 22.0 - abs(p.z);
  if (dz < 0.0) return vec3(wellLight(p.y));
  float s = max(abs(p.x - 6.0) - 2.0, 0.0), e = dz + 0.4;                                 // s: beside the mouth, not in front of it
  float day = 0.42 * e / ((1.0 + 0.03 * dz * dz) * (e + 1.3 * s)) * (0.5 + 0.5 * max(0.45 * n.y + 0.9 * n.z * sign(p.z), 0.0));
  vec3 light = vec3(0.34, 0.345, 0.355) + day * vec3(0.9, 0.98, 1.06);
  float row = clamp(floor(p.z / LAMP_STEP + 0.5), -2.0, 2.0); vec3 l = vec3(LAMP_X, LAMP_Y, row * LAMP_STEP) - p; // the nearest lamp, and the ones on either side of it
  float glow = 0.0; for (int i = -1; i <= 1; i++) { vec3 k = l + vec3(0.0, 0.0, float(i) * LAMP_STEP); if (abs(row + float(i)) > 2.5) continue; float k2 = dot(k, k);
    glow += (0.86 + 0.14 * sin((row + float(i)) * 2.4)) / (1.0 + 0.2 * k2) * (0.45 + 0.55 * max(dot(n, k) * inversesqrt(k2 + 0.001), 0.0)); }
  light += glow * 2.0 * vec3(1.0, 0.93, 0.8);
  if (tubeI < 0.01) return light;                                                          // (dead half of the time)
  vec3 ab = tubeB - tubeA, q = tubeA + ab * clamp(dot(p - tubeA, ab) * 0.53, 0.0, 1.0) - p; float d2 = dot(q, q);   // (0.53: 1 / its length squared)
  float lit = tubeI * 2.3 / (1.0 + 0.3 * d2) * (0.4 + 0.6 * max(dot(n, q) * inversesqrt(d2 + 0.001), 0.0));
  return light + lit * vec3(0.9, 0.95, 1.05); }
`;
const HERE = `vec3 wP = cameraPosition - (vec4(vViewPosition, 0.0) * viewMatrix).xyz;`;

// Things in the stairwell (lit by the sky as if they stood in the open): the sky seen gets smaller with the depth.
export function inWell(mat) {
  const patch = mat.onBeforeCompile, key = mat.customProgramCacheKey === THREE.Material.prototype.customProgramCacheKey ? mat.type : mat.customProgramCacheKey();
  mat.onBeforeCompile = (sh, r) => { patch.call(mat, sh, r);
    sh.fragmentShader = sh.fragmentShader.replace('void main() {', `${STATION_GLSL}void main() {`)
      .replace('#include <aomap_fragment>', `#include <aomap_fragment>\n  { ${HERE} if (wP.y < 0.0) { float w = wellLight(wP.y); reflectedLight.indirectDiffuse *= w * vec3(0.97, 1.0, 1.08); reflectedLight.directDiffuse *= w * vec3(0.93, 0.97, 1.08); } }`);
    Object.assign(sh.uniforms, stationUni); };
  mat.customProgramCacheKey = () => 'well_' + key;
  return mat;
}

// Fighters and the guns they hold: lit by the map's sun and sky, also down there, where they glowed like cut-out paper.
// The gun in the player's own hands shares these materials but has a scene of its own, its camera at 0, 0, 0: left alone
// (GunLight in gun_finish.js lights it).
// A little more than the station itself gets, so nobody is invisible (all graphics levels alike).
export function underground(root) {
  root.traverse((o) => { if (o.isMesh) for (const m of [].concat(o.material)) {
    if (!(m.isMeshLambertMaterial || m.isMeshStandardMaterial)) continue;
    const key = m.customProgramCacheKey(); if (key.includes('under_')) continue; // (also in a cheap copy of a patched one)
    const patch = m.onBeforeCompile;
    m.onBeforeCompile = (sh, r) => { patch.call(m, sh, r); Object.assign(sh.uniforms, stationUni);
      sh.fragmentShader = sh.fragmentShader.replace('void main() {', `${STATION_GLSL}void main() {`).replace('#include <opaque_fragment>', `{ ${HERE}
    if (wP.y < 0.0 && cameraPosition.y != 0.0) { vec3 k = min(stationLight(wP, inverseTransformDirection(normal, viewMatrix)) * 1.1 + 0.19, vec3(1.25));
      if (abs(wP.z) > 22.0) k = vec3(wellLight(wP.y));
      vec3 c = outgoingLight - totalEmissiveRadiance; // (lit by a warm sun that is not there: the warmth is taken out)
      float l = dot(c, vec3(0.3, 0.59, 0.11)); if (abs(wP.z) <= 22.0) k *= 1.15 / (1.0 + 1.3 * l);  // white snow clothes do not shine in the dark
      outgoingLight = mix(vec3(l), c * vec3(0.92, 0.97, 1.16), 0.7);
      outgoingLight = mix(c, outgoingLight, smoothstep(0.0, 2.5, -wP.y)) * k + totalEmissiveRadiance * max(k, vec3(0.5)); } }
#include <opaque_fragment>`); };
    m.customProgramCacheKey = () => 'under_' + key; m.needsUpdate = true;
  } });
}
