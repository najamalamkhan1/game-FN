// How daylight falls on the map: containers in real, faded paint; walls and ground lit by the part of the sky they
// can see and by the sunlit ground beside them; a sheen of the sky on every surface, and the sky itself in the windows.
import * as THREE from 'three';

// where a point is, and which way it faces, in the world, from what every lit material already passes on
const WORLD = `vec3 wP = cameraPosition - (vec4(vViewPosition, 0.0) * viewMatrix).xyz;`;

// ---- containers: the model's texture is dark olive and rust (it gives back 3 % of the light), and the box's colour
// was multiplied into it (1 %, blacker than coal, with blue lettering). Here its rust, dents and lettering are kept
// as masks, over the faded paint of a real container.
const PAINT = { blue: 0x536069, green: 0x666f66, red: 0x774a41, orange: 0x9a6a48 };
export function containerPaint(root) {
  const rust = new THREE.TextureLoader().load('/models/mapv2/tex/rust_coarse_01_diff.webp');
  rust.colorSpace = THREE.SRGBColorSpace; rust.wrapS = rust.wrapT = THREE.RepeatWrapping; rust.anisotropy = 4;
  const done = new Map();
  root.traverse((o) => {
    if (!o.isMesh || !/^(corrugated_sides|frame|front_doors)$/.test(o.material.name)) return;
    if (!done.has(o.material)) {
      const c = o.material.color, m = o.material.clone(), under = o.material.onBeforeCompile;
      const paint = new THREE.Color(PAINT[c.b > c.r * 1.2 ? 'blue' : c.r < c.g * 1.1 ? 'green' : c.g > c.r * 0.4 ? 'orange' : 'red']);
      m.color.set(0xffffff);
      m.onBeforeCompile = (sh, r) => {
        under.call(m, sh, r);
        sh.uniforms.rustMap = { value: rust }; sh.uniforms.paint = { value: paint };
        sh.fragmentShader = sh.fragmentShader.replace('void main() {', `uniform sampler2D rustMap;
uniform vec3 paint;
float ch(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float cn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(ch(i), ch(i + vec2(1, 0)), f.x), mix(ch(i + vec2(0, 1)), ch(i + vec2(1, 1)), f.x), f.y); }
float cf(vec2 p) { return 0.6 * cn(p) + 0.3 * cn(p * 2.3); }
void main() {`).replace('#include <map_fragment>', `#include <map_fragment>
  { ${WORLD}
    vec3 t = diffuseColor.rgb, nG = normalize(cross(dFdx(wP), dFdy(wP))); vec3 an = abs(nG);
    float u = an.x > an.z ? wP.z : wP.x, up = smoothstep(0.6, 0.9, an.y);
    vec2 q = mix(vec2(u, wP.y), wP.xz, up);
    float l = dot(t, vec3(0.3, 0.59, 0.11)), ink = smoothstep(0.16, 0.42, min(t.r, min(t.g, t.b)));
    float old = smoothstep(1.5, 2.8, t.r / max(t.g, 0.004)) * (1.0 - ink);                  // where the model has rust
    float big = cf(q * vec2(0.55, 0.8) + 3.1), foot = 1.0 - smoothstep(0.0, 0.55, wP.y);
    vec3 c = paint * mix(0.85, 1.1, big) * mix(1.0, clamp(l / 0.045, 0.55, 1.35), 0.55);
    c = mix(c, vec3(dot(c, vec3(0.3, 0.59, 0.11))) * 1.25, 0.18 + 0.25 * big); // bleached, chalky
    c = mix(c, vec3(0.52, 0.5, 0.45), ink * 0.8);                // lettering
    vec3 rc = texture2D(rustMap, q * 0.45).rgb; float grit = dot(texture2D(rustMap, q * 0.19 + 0.37).rgb, vec3(0.3, 0.59, 0.11)) - dot(rc, vec3(0.3, 0.59, 0.11)); // the photo's own grain breaks the edges
    float edge = big + clamp(grit * 1.6, -0.12, 0.12) + old * 0.05 + foot * 0.16 + up * 0.1, rs = smoothstep(0.56, 0.64, edge);
    rs = max(rs, 0.75 * old * smoothstep(0.55, 0.85, cn(q * vec2(4.0, 1.1) + 11.0) + clamp(grit * 1.6, -0.12, 0.12)));
    rc = mix(vec3(dot(rc, vec3(0.3, 0.59, 0.11))), rc, 0.5) * vec3(0.92, 0.78, 0.68) * (1.0 + grit);
    c = mix(c, c * vec3(0.8, 0.62, 0.5), smoothstep(0.44, 0.6, edge) * 0.75);                 // stained before it breaks through
    c = mix(c, rc, rs * 0.92);
    float run = smoothstep(0.55, 0.85, cn(vec2(u * 9.0, wP.y * 0.3))) * smoothstep(0.2, 2.4, wP.y) * (1.0 - up);
    c = mix(c, c * vec3(0.62, 0.45, 0.33), run * 0.7);                                        // rust washed down by the rain
    c = mix(c, vec3(0.105, 0.09, 0.07), foot * 0.7 * smoothstep(0.2, 0.6, big + foot * 0.5)); // mud thrown up
    c = mix(c, vec3(0.12, 0.11, 0.09), up * 0.4 * big);                              // dust on the roof
    diffuseColor.rgb = c; }`);
      };
      m.customProgramCacheKey = () => 'container_paint';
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
    reflectedLight.directDiffuse += (mix(vec3(0.62, 0.66, 0.68), vec3(0.2, 0.33, 0.55), saturate(ry * 1.6)) * saturate(ry * 2.8 + 0.7) * (0.3 + 0.7 * f) + vec3(1.6, 1.35, 1.0) * s) * ((0.35 + 0.65 * one) * open);`;
const lit = new WeakSet();
export function daylight(root, others = (m) => [m]) {
  if (!light) { const t = new THREE.TextureLoader().load(picture); t.flipY = false; t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; light = { value: t }; }
  root.traverse((o) => { if (o.isMesh) for (const m of [].concat(o.material).flatMap(others)) {
    if (lit.has(m) || !(m.isMeshLambertMaterial || m.isMeshStandardMaterial)) continue; lit.add(m);
    const patch = m.onBeforeCompile, key = m.customProgramCacheKey(), far = /^(modular_|city_|exterior_)/.test(m.name); // far: the city ring, outside the map
    const g = /^v2_(asphalt|slabs)$/.test(m.name) ? 'ground' : gloss(m), body = g === 'ground' ? GROUND : (far ? FAR : NEAR) + (g === 'pane' ? PANE : m.isMeshStandardMaterial ? '' : SHEEN(g)) + '\n  }';
    m.onBeforeCompile = (sh, r) => {
      patch.call(m, sh, r); sh.uniforms.dayMap = light;
      sh.fragmentShader = sh.fragmentShader.replace('void main() {', 'uniform sampler2D dayMap;\nvoid main() {').replace('#include <aomap_fragment>', '#include <aomap_fragment>\n' + cloudy(body).replaceAll('PER_METRE', (1 / SPAN).toFixed(6)));
    };
    m.customProgramCacheKey = () => `day${g}${far}_` + key; m.needsUpdate = true;
  } });
}
