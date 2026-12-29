// Marks on the ground that any map can use (the factory's decay.js, port_decay.js): holes in the road, oil and soot in its grain.
// Oil and soot are MULTIPLY decals (public/models/mapv2/decals): they darken what is under them instead of covering it.
import * as THREE from 'three';
import { photo } from './photo_tex.js';

export const multiply = (map, layer) => new THREE.MeshBasicMaterial({
  map, transparent: true, depthWrite: false, toneMapped: false, fog: false,
  blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.DstColorFactor, blendDst: THREE.ZeroFactor,
  polygonOffset: true, polygonOffsetFactor: -2 - layer, polygonOffsetUnits: -4 - 2 * layer,
});

// A hole in the road with real depth: the picture gives only its outline. The line of sight is followed down to the
// bottom, 5 cm deep a metre of width; where it leaves the outline first one sees the broken edge. The edge throws its
// shadow, and in every third hole outside last night's rain still stands. Sun as in daylight.js.
export function potholes(mat, dry) { // dry: where no rain falls, in GLSL (o: the hole's x and z)
  const stones = photo('concrete_debris');
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.hoMap = { value: stones.map }; sh.uniforms.hoMean = stones.mean;
    sh.vertexShader = sh.vertexShader.replace('void main() {', 'varying vec3 vHoEye, vHoSun, vHoW;\nvarying float vHoRain;\nvoid main() {')
      .replace('#include <project_vertex>', `#include <project_vertex>
  { vec4 w = modelMatrix * instanceMatrix * vec4(transformed, 1.0); vHoW = w.xyz; mat3 im = mat3(instanceMatrix); float ss = dot(im[0], im[0]), dp = 0.05 * sqrt(ss);
    vec3 e = transpose(im) * (cameraPosition - w.xyz), l = transpose(im) * vec3(0.531, 0.761, 0.372);
    vHoEye = vec3(vec2(e.x, -e.z) * (0.5 * dp / ss), e.y); vHoSun = vec3(vec2(l.x, -l.z) * (0.5 * dp / ss), l.y);  // steps in the picture for the hole's whole depth
    vec2 o = instanceMatrix[3].xz; vHoRain = fract(sin(dot(o, vec2(12.9898, 78.233))) * 43758.5453) < 0.36 && !(${dry}) ? 1.0 : 0.0; }`);
    sh.fragmentShader = sh.fragmentShader.replace('void main() {', `uniform sampler2D hoMap; uniform vec3 hoMean; varying vec3 vHoEye, vHoSun, vHoW; varying float vHoRain; float hoWater = 0.0;
float hoIn(vec2 uv, vec2 c) { return texture2D(map, clamp(uv, c + 0.004, c + 0.496)).a; }
void main() {`).replace('#include <map_fragment>', `
  { vec2 c = floor(vMapUv * 2.0) * 0.5, s = -vHoEye.xy / max(vHoEye.z, 0.05), l = vHoSun.xy / vHoSun.z;
    s *= min(1.0, 0.12 / max(length(s), 0.001));
    float a = hoIn(vMapUv, c), mid = hoIn(vMapUv + s * 0.4, c), low = hoIn(vMapUv + s, c);
    float wall = 1.0 - smoothstep(0.4, 0.6, low), top = 1.0 - smoothstep(0.4, 0.6, mid);                      // the edge; its upper part is asphalt
    vec2 at = vMapUv + s * (1.0 - 0.6 * wall);
    float shade = 1.0 - smoothstep(0.35, 0.65, hoIn(at + l * (1.0 - 0.5 * wall), c));
    vec3 ph = texture2D(hoMap, vHoW.xz * 1.7 + s * 6.0).rgb / max(dot(hoMean, vec3(0.3, 0.59, 0.11)), 0.02); float g = dot(ph, vec3(0.3, 0.59, 0.11));
    vec3 bed = mix(vec3(g), ph, 0.15) * (0.25 + 0.75 * g) * vec3(0.17, 0.163, 0.146);
    bed = mix(bed, mix(vec3(0.16, 0.152, 0.14), vec3(0.085), top) * (0.6 + 0.4 * g), wall);
    bed *= 1.0 - 0.6 * shade;
    hoWater = vHoRain * smoothstep(0.55, 0.8, low) * smoothstep(0.75, 0.95, a);
    bed *= 1.0 - 0.62 * hoWater;
    diffuseColor.rgb = mix(vec3(0.1, 0.097, 0.09), bed, smoothstep(0.3, 0.55, a));                           // a crumbled lip
    diffuseColor.a = smoothstep(0.22, 0.42, a); }`)
      .replace('#include <opaque_fragment>', `if (hoWater > 0.0) { vec3 e = normalize(cameraPosition - vHoW); float f = 1.0 - e.y; f *= f * f * f;           // still water: the sky, or near the horizon the walls
    outgoingLight = mix(outgoingLight, mix(vec3(0.12, 0.1, 0.09), vec3(0.42, 0.5, 0.6), smoothstep(0.1, 0.35, e.y)), hoWater * (0.06 + 0.8 * f)); }
#include <opaque_fragment>`);
  };
  mat.customProgramCacheKey = () => 'decay_pothole';
}
// A piece knocked out of a brick wall: the picture gives the outline, frayed along the courses; inside stands the wall's rough
// core, lighter than soot, its upper edge throwing a soft shadow. (The picture's own dark filling looked like a black hole.)
export function knockedOut(mat) {
  const core = photo('concrete_debris');
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.koMap = { value: core.map }; sh.uniforms.koMean = core.mean;
    sh.vertexShader = sh.vertexShader.replace('void main() {', 'varying vec3 vKoW;\nvoid main() {').replace('#include <project_vertex>', '#include <project_vertex>\n  vKoW = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('void main() {', `uniform sampler2D koMap; uniform vec3 koMean; varying vec3 vKoW;
float koIn(vec2 uv, vec2 c) { return texture2D(map, clamp(uv, c + 0.004, c + 0.496)).a; }
void main() {`).replace('#include <map_fragment>', `
  { vec2 c = floor(vMapUv * 2.0) * 0.5, at = vec2(vKoW.x + vKoW.z, vKoW.y);
    vec3 ph = texture2D(koMap, at * 0.9).rgb / max(dot(koMean, vec3(0.3, 0.59, 0.11)), 0.02); float g = dot(ph, vec3(0.3, 0.59, 0.11));
    vec2 fray = vec2(g - 1.0, 0.0) * 0.02; float a = koIn(vMapUv + fray, c), over = koIn(vMapUv + fray + vec2(0.0, 0.035), c), under = koIn(vMapUv + fray - vec2(0.0, 0.02), c);
    vec3 rough = mix(vec3(g), ph, 0.4) * (0.45 + 0.55 * g) * vec3(0.26, 0.2, 0.165);
    rough *= mix(0.42, 1.0, smoothstep(0.2, 0.9, over)) * mix(1.35, 1.0, smoothstep(0.3, 0.8, under));   // shadow under the upper edge, light on the lower one
    diffuseColor.rgb = rough; diffuseColor.a = smoothstep(0.3, 0.5, a); }`);
  };
  mat.customProgramCacheKey = () => 'decay_knocked_out';
}
// Soot and oil lie between the stones, not over them like spray paint: the asphalt's own photo breaks them up.
export let grain;
export function intoTheGrain(mat, kind) {
  if (!grain) { const t = new THREE.TextureLoader().load('/models/mapv2/decals/asphalt_chunk.jpg'); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 2; grain = { value: t }; }
  const soot = kind === 'soot';
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.grMap = grain;
    sh.vertexShader = sh.vertexShader.replace('void main() {', 'varying vec2 vGrW;\nvoid main() {').replace('#include <project_vertex>', '#include <project_vertex>\n  vGrW = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xz;');
    sh.fragmentShader = sh.fragmentShader.replace('void main() {', 'uniform sampler2D grMap; varying vec2 vGrW;\nvoid main() {').replace('#include <map_fragment>', `#include <map_fragment>
  { vec2 g = vec2(vGrW.x, -vGrW.y) / 3.5;                                      // as the asphalt photo lies on the ground
    float a = 1.0 - dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11)), h = texture2D(grMap, g).g / max(texture2D(grMap, g, 5.0).g, 0.02);
    float n = texture2D(grMap, g * 0.23 + 0.4, 2.0).g / max(texture2D(grMap, g * 0.23 + 0.4, 6.0).g, 0.02);
    a = smoothstep(0.12, ${soot ? '1.05' : '0.8'}, a * 1.15 + (1.0 - clamp(h, 0.4, 2.2)) * 0.3 + (1.0 - n) * 0.9) * step(0.004, a) * smoothstep(0.0, 0.2, a);
    diffuseColor.rgb = mix(vec3(1.0), ${soot ? 'vec3(0.3, 0.29, 0.28)' : 'vec3(0.42, 0.4, 0.37)'}, a); }`);
  };
  mat.customProgramCacheKey = () => 'decay_grain_' + kind;
}
