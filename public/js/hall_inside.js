// The factory hall from inside: lamps that hang from the roof and light what is under them, the sun through the windows of its
// east side, and a floor of poured concrete with joints, oil and tyre marks. Visual only.
import * as THREE from 'three';

const XS = [22.7, 29.3], ZS = [-12, -4, 4, 12], Y = 5.5; // where the lamps hang; two are dead
const DEAD = (x, z) => (x < 26 && z === 4) || (x > 26 && z === -12);
const SUN = new THREE.Vector3(60, 86, 42).normalize();

export function hallInside(scene, roomLight) {
  // The lamps hang on a grid, so the nearest one is found by folding the hall up: no loop. Only for what stands in there: in every shader of
  // the map it made the first start of a match half a minute longer (the graphics driver builds them all then).
  roomLight(/^(hall_|v2_hall|Material|crate_timber|lamp_shade|metal_container|spoil_)/, `if (wR.x > 18.95 && wR.x < 33.05 && abs(wR.z) < 16.9 && wR.y > -0.3 && wR.y < 7.7) {
    vec3 nR = (vec4(normal, 0.0) * viewMatrix).xyz; float side = sign(wR.x - 26.0), cz = floor(wR.z / 8.0) * 8.0 + 4.0; vec3 d = vec3(26.0 + side * 3.3, ${Y.toFixed(1)}, cz) - wR; float q = dot(d, d), k = inversesqrt(q);
    float on = (side < 0.0 && abs(cz - 4.0) < 1.0) || (side > 0.0 && abs(cz + 12.0) < 1.0) ? 0.0 : 1.0; glow = vec3(5.6, 4.9, 3.9) * (0.055 + on * max(0.0, dot(nR, d) * k * 0.85 + 0.15) * smoothstep(0.12, 0.6, d.y * k) / (1.3 + q * 0.28)); }`);
  const g = new THREE.Group(); g.name = 'hall_inside'; scene.add(g); const m4 = new THREE.Matrix4(), at = []; for (const x of XS) for (const z of ZS) at.push([x, z]);
  const put = (geo, mat, list, y) => { const m = new THREE.InstancedMesh(geo, mat, list.length); list.forEach(([x, z], i) => m.setMatrixAt(i, m4.makeTranslation(x, y, z))); m.computeBoundingSphere(); g.add(m); return m; };
  const shade = new THREE.MeshStandardMaterial({ color: 0x3b4340, roughness: 0.7, side: THREE.DoubleSide }); shade.name = 'lamp_shade_iron';
  put(new THREE.CylinderGeometry(0.09, 0.34, 0.3, 20, 1, true), shade, at, Y + 0.12); put(new THREE.CylinderGeometry(0.09, 0.09, 0.2, 12), shade, at, Y + 0.36); put(new THREE.CylinderGeometry(0.012, 0.012, 1.5, 5), shade, at, Y + 1.2);
  const on = at.filter(([x, z]) => !DEAD(x, z)), bulb = new THREE.MeshBasicMaterial({ color: 0xfff0d2, toneMapped: false }); put(new THREE.CylinderGeometry(0.26, 0.26, 0.02, 20), bulb, on, Y + 0.02);
  // dust in the light: cones under the lamps, slanting sheets from the windows. Added light, soft at every edge
  const air = (body) => new THREE.ShaderMaterial({ transparent: true, depthWrite: false, toneMapped: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    vertexShader: 'varying vec2 vUv; varying vec3 vN, vV, vW; void main() { vUv = uv; vec4 w = vec4(position, 1.0);\n#ifdef USE_INSTANCING\n w = instanceMatrix * w;\n#endif\n w = modelMatrix * w; vW = w.xyz; vec4 mv = viewMatrix * w; vV = -mv.xyz; vN = normalMatrix * normal; gl_Position = projectionMatrix * mv; }',
    fragmentShader: `varying vec2 vUv; varying vec3 vN, vV, vW; float n(vec3 p) { return 0.5 + 0.25 * sin(p.x * 1.7 + sin(p.y * 2.1 + p.z)) + 0.25 * sin(p.z * 2.3 - p.y * 1.3 + sin(p.x * 3.1)); } void main() { float a; ${body} gl_FragColor = vec4(vec3(1.0, 0.9, 0.74) * a * (0.6 + 0.6 * n(vW * 1.3)), 1.0); }` });
  put(new THREE.CylinderGeometry(0.3, 2.3, 4.6, 24, 1, true), air('float f = abs(dot(normalize(vN), normalize(vV))); a = 0.05 * pow(vUv.y, 1.6) * smoothstep(0.05, 0.9, f) * smoothstep(0.3, 1.6, length(vV));'), on, Y - 2.3).renderOrder = 3;
  const pos = [], uv = [], nor = [], idx = []; const ray = (y) => (y - 0.02) / SUN.y; // from a window, where its light meets the floor
  for (const z of [-14, -10.5, -7, -3.5, 0, 3.5, 7, 10.5, 14]) { const w = 1.35, y0 = 6.05, y1 = 7.05, x = 32.6; for (const [a, b] of [[[x, y0, z - w], [x, y1, z - w]], [[x, y0, z + w], [x, y1, z + w]], [[x, y1, z - w], [x, y1, z + w]], [[x, y0, z - w], [x, y0, z + w]]]) {
    const down = (p) => { const t = Math.min(ray(p[1]), (p[0] - 19.5) / SUN.x); return [p[0] - SUN.x * t, p[1] - SUN.y * t, p[2] - SUN.z * t]; }, k = pos.length / 3, A = down(a), B = down(b); pos.push(...a, ...b, ...B, ...A); uv.push(0, 1, 1, 1, 1, 0, 0, 0); for (let i = 0; i < 4; i++) nor.push(0, 1, 0); idx.push(k, k + 1, k + 2, k, k + 2, k + 3); } }
  const s = new THREE.BufferGeometry(); s.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); s.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); s.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); s.setIndex(idx);
  const shafts = new THREE.Mesh(s, air('a = 0.045 * (0.25 + 0.75 * vUv.y) * smoothstep(0.0, 0.25, vUv.x) * smoothstep(1.0, 0.75, vUv.x) * smoothstep(0.0, 0.2, vUv.y) * smoothstep(0.3, 2.5, length(vV));')); shafts.renderOrder = 3; shafts.name = 'sun_shafts'; g.add(shafts);
}

export function workFloor(m) { // over the photo: grey, poured in fields of four metres, worn by wheels, soaked with oil
  const before = m.onBeforeCompile, was = m.customProgramCacheKey();
  m.onBeforeCompile = (sh, r) => { before.call(m, sh, r); sh.fragmentShader = sh.fragmentShader.replace('void main() {', `float wfh(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float wfn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(wfh(i), wfh(i + vec2(1, 0)), f.x), mix(wfh(i + vec2(0, 1)), wfh(i + vec2(1, 1)), f.x), f.y); }
void main() {`).replace('#include <color_fragment>', `#include <color_fragment>
  { vec2 p = (cameraPosition - (vec4(vViewPosition, 0.0) * viewMatrix).xyz).xz; float l = dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11)); vec3 c = mix(vec3(l), diffuseColor.rgb, 0.22) * 0.6 + vec3(0.085, 0.082, 0.076) * (0.7 + 0.6 * wfn(p * 0.7));
    vec2 e = abs(fract(p / vec2(3.6, 4.0) + 0.5) - 0.5) * vec2(3.6, 4.0); float j = min(e.x, e.y); c *= (0.9 + 0.2 * wfh(floor(p / vec2(3.6, 4.0) + 0.5))) * (1.0 - 0.65 * (1.0 - smoothstep(0.008, 0.022, j))) * (1.0 - 0.2 * (1.0 - smoothstep(0.02, 0.25, j)));
    float oil = smoothstep(0.66, 0.78, 0.7 * wfn(p * 0.55 + 20.0) + 0.3 * wfn(p * 3.0)); c *= 1.0 - 0.6 * oil;                                                      // old oil
    float w = p.x - 26.0 + 0.5 * sin(p.y * 0.21), t = min(abs(abs(w - 0.9) - 0.75), abs(abs(w + 1.3) - 0.75)); c *= 1.0 - 0.3 * (1.0 - smoothstep(0.06, 0.16, t)) * (0.4 + 0.6 * wfn(vec2(p.x * 9.0, p.y * 0.6))) * step(0.35, wfn(p * 0.35 + 7.0));   // tyres
    diffuseColor.rgb = c; }`); };
  m.customProgramCacheKey = () => was + '_work'; m.needsUpdate = true;
}
