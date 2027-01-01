// Smoke that rises from fires, for as long as the match runs. Every puff works out for itself, on the graphics card, where it is by now:
// nothing is moved or sent by the page, one draw call for all of it.
// fires: [x, y, z, how wide it begins (m), how high it climbs (m), how dark 0..1, puffs, seconds to the top, glow 0..1]
import * as THREE from 'three';

export const clock = { value: 0 }; const ALWAYS = { value: new THREE.Vector2(-1e9, 1e9) }, FULL = { value: 1 };
export const smokeTime = (t) => { clock.value = t; };
// four puffs side by side: how dense (r), and how the light falls on their bulges (g: from the left above, b: from above)
let sheet;
function puffs() {
  if (sheet) return sheet; const S = 128, d = new Uint8Array(S * S * 4 * 4), H = (x, y, s) => { const r = Math.sin(x * 127.1 + y * 311.7 + s * 74.7) * 43758.5453; return r - Math.floor(r); };
  const n = (x, y, s) => { const i = Math.floor(x), j = Math.floor(y); let u = x - i, v = y - j; u *= u * (3 - 2 * u); v *= v * (3 - 2 * v); return (H(i, j, s) * (1 - u) + H(i + 1, j, s) * u) * (1 - v) + (H(i, j + 1, s) * (1 - u) + H(i + 1, j + 1, s) * u) * v; };
  const bulges = (x, y, s, k) => { let best = 9; const X = x * k, Y = y * k, i = Math.floor(X), j = Math.floor(Y); for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) best = Math.min(best, Math.hypot(i + a + H(i + a, j + b, s) - X, j + b + H(i + a, j + b, s + 9) - Y)); return 1 - Math.min(1, best); };
  const low = (x, y, s) => 0.66 * bulges(x + 0.2 * n(x * 2, y * 2, s), y + 0.2 * n(x * 2, y * 2, s + 3), s, 1.35) + 0.34 * bulges(x + 0.1 * n(x * 4, y * 4, s), y, s + 1, 2.7), f = (x, y, s) => low(x, y, s) * 0.9 + 0.07 * bulges(x, y, s + 2, 5.5) + 0.03 * n(x * 11, y * 11, s);
  for (let c = 0; c < 4; c++) for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
    const x = (i + 0.5) / S * 2 - 1, y = (j + 0.5) / S * 2 - 1, r = Math.hypot(x, y), h = f(x + 5, y + 5, c * 11), e = 0.08, round = Math.max(0, 1 - r * r), a = Math.max(0, Math.min(1, (round * 1.35 + (h - 0.55) * 1.3 - 0.28) * 1.15)) * Math.min(1, Math.max(0, (1 - r) * 5));
    const k = low(x + 5, y + 5, c * 11), gx = (low(x + 5 + e, y + 5, c * 11) - k) / e * 0.75 - x * 1.1, gy = (low(x + 5, y + 5 + e, c * 11) - k) / e * 0.75 - y * 1.1, o = (j * S * 4 + c * S + i) * 4;
    d[o] = 255 * a; d[o + 1] = 255 * Math.max(0, Math.min(1, 0.5 + 0.17 * (gx - gy))); d[o + 2] = 255 * Math.max(0, Math.min(1, 0.52 - 0.2 * gy)); d[o + 3] = 255; }
  sheet = new THREE.DataTexture(d, S * 4, S); sheet.magFilter = THREE.LinearFilter; sheet.minFilter = THREE.LinearMipmapLinearFilter; sheet.generateMipmaps = true; sheet.needsUpdate = true; return sheet;
}
export function smoke(fires, { wind = [1, 0.45], fog = [0.42, 0.42, 0.4], far = 250, span = ALWAYS } = {}) { // span: puffs rise between these two moments only
  const q = new THREE.PlaneGeometry(2, 2), g = new THREE.InstancedBufferGeometry(); g.index = q.index; g.setAttribute('position', q.attributes.position);
  const at = [], how = [], more = []; for (const [x, y, z, r, h, dark, n, life, glow] of fires) for (let k = 0; k < n; k++) { const s = Math.random(); at.push(x, y, z, (k + 0.3 * s) / n); how.push(r, h, life, dark); more.push(s * 6.28, Math.random(), glow || 0, Math.floor(s * 3.99)); }
  // (the oldest first would be right for covering each other; with so many alike it is enough that neighbours in age follow each other)
  for (const [k, a] of [['aAt', at], ['aHow', how], ['aMore', more]]) g.setAttribute(k, new THREE.InstancedBufferAttribute(new Float32Array(a), 4)); g.instanceCount = at.length / 4;
  const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, toneMapped: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    uniforms: { time: clock, map: { value: puffs() }, wind: { value: new THREE.Vector2(...wind) }, fogC: { value: new THREE.Vector3(...fog) }, fogAt: { value: far }, span },
    vertexShader: `attribute vec4 aAt, aHow, aMore; uniform float time; uniform vec2 wind, span; varying vec2 vUv; varying vec4 vS; varying vec3 vLit; varying float vFar;
void main() {
  float age = fract(time / aHow.z + aAt.w), turn = floor(time / aHow.z + aAt.w), s = aMore.x + turn * 2.4, up = aHow.y * (1.0 - pow(1.0 - age, 1.18)), lean = pow(age, 1.55);
  float born = time - age * aHow.z; if (born < span.x || born > span.y) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  vec3 p = aAt.xyz + vec3(0.0, up, 0.0); p.xz += wind * aHow.y * 0.62 * lean;                                                          // hot and steep at first, then the wind has it
  float w = aHow.x * (1.0 + 0.5 * aMore.y) + aHow.y * 0.31 * pow(age, 0.8) * (0.7 + 0.7 * aMore.y);
  p.xz += vec2(cos(s), sin(s)) * w * 0.34 + vec2(sin(time * 0.23 + up * 0.13 + aAt.x), cos(time * 0.19 + up * 0.11)) * up * 0.045;        // it winds as it climbs
  vec4 mv = viewMatrix * vec4(p, 1.0); float a = s + (aMore.y - 0.5) * age * 3.2, c = cos(a), q = sin(a); mv.xy += mat2(c, q, -q, c) * position.xy * w; gl_Position = projectionMatrix * mv;
  vUv = vec2((aMore.w + position.x * 0.495 + 0.5) / 4.0, position.y * 0.495 + 0.5); vFar = -mv.z;
  vS = vec4(age, aHow.w, aMore.z * max(0.0, 1.0 - age * 26.0), smoothstep(0.0, 0.018, age) * pow(1.0 - age, 0.8)); vLit = vec3(c, q, 0.0); }`,
    fragmentShader: `uniform sampler2D map; uniform vec3 fogC; uniform float fogAt; varying vec2 vUv; varying vec4 vS; varying vec3 vLit; varying float vFar;
void main() {
  vec4 t = texture2D(map, vUv); float thin = smoothstep(0.0, 1.0, vS.x), a = smoothstep(0.02 + 0.2 * thin, 0.9, t.r) * vS.w * mix(0.96, 0.34, thin) * (1.0 - smoothstep(0.6, 1.0, vS.x) * 0.8); if (a < 0.004) discard;
  float side = (t.g - 0.5) * vLit.x + (t.b - 0.5) * vLit.y * 0.6, top = (t.b - 0.5) * vLit.x - (t.g - 0.5) * vLit.y * 0.5, light = clamp(0.5 + side * 0.9 + top * 1.3, 0.0, 1.0);
  vec3 c = mix(mix(vec3(0.3, 0.295, 0.285), vec3(0.012, 0.0115, 0.011), vS.y), vec3(0.2, 0.198, 0.192), pow(vS.x, 1.1) * 0.8) * (0.22 + 1.9 * light * light);
  c += vec3(0.13, 0.026, 0.003) * vS.z * t.r * (1.0 - 0.7 * light);                                                                                      // lit from below by the fire
  c = mix(c, fogC, 1.0 - exp(-max(vFar - 30.0, 0.0) / fogAt)); gl_FragColor = vec4(c, 1.0);
  #include <colorspace_fragment>
  gl_FragColor = vec4(gl_FragColor.rgb * a, a); }` });
  const mesh = new THREE.Mesh(g, m); mesh.name = 'smoke'; mesh.frustumCulled = false; mesh.renderOrder = 4; return mesh;
}

// Fires: tongues that lick upwards, each a sheet that turns to the eye and draws its own flame. [x, y, z, how wide (m), how high (m), tongues]
export function flames(fires, lit = FULL) { // lit: { value }, 0 out .. 1 in full blaze
  const q = new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0), g = new THREE.InstancedBufferGeometry(); g.index = q.index; g.setAttribute('position', q.attributes.position); const at = [], how = [];
  for (const [x, y, z, r, h, n] of fires) for (let k = 0; k < n; k++) { const a = k * 2.4, d = r * 0.5 * Math.sqrt((k + 0.5) / n), s = 1 - 0.55 * (k + 0.5) / n; at.push(x + Math.cos(a) * d, y - (y > 0.3 ? 0.1 + 0.22 * Math.random() : 0), z + Math.sin(a) * d, Math.random() * 50); how.push(r * (0.5 + 0.35 * Math.random()) * (y > 0.3 ? 1 : 0.42), h * s * (0.75 + 0.5 * Math.random()), 0.8 + 0.5 * Math.random(), y > 0.3 ? 0 : 1); } // (the last: on the ground, where it melts into the burning fuel)
  g.setAttribute('aAt', new THREE.InstancedBufferAttribute(new Float32Array(at), 4)); g.setAttribute('aHow', new THREE.InstancedBufferAttribute(new Float32Array(how), 4)); g.instanceCount = at.length / 4;
  const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, toneMapped: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, uniforms: { time: clock, lit },
    vertexShader: `attribute vec4 aAt, aHow; uniform float time, lit; varying vec2 vQ; varying vec3 vS; varying float vG;
void main() { vG = aHow.w; vec3 side = normalize(vec3(viewMatrix[0][0], 0.0, viewMatrix[2][0])); float t = time * aHow.z, h = lit * aHow.y * (0.86 + 0.14 * sin(t * 5.1 + aAt.w)); vec3 p = aAt.xyz + side * position.x * aHow.x * min(1.0, lit * 1.6) + vec3(0.12 * h * position.y * position.y, position.y * h, 0.05 * h * position.y);
  vQ = vec2(position.x * 2.0, position.y); vS = vec3(t, aAt.w, aHow.y / aHow.x); gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0); }`,
    fragmentShader: `varying vec2 vQ; varying vec3 vS; varying float vG; float h(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
void main() { float y = vQ.y; vec2 p = vec2(vQ.x * 1.5 + vS.y, y * vS.z * 1.3 - vS.x * 2.3); float a = n(p * 1.3), b = n(p * 3.1 + 7.0), c = n(p * 6.7 + 3.0), x = vQ.x + (a - 0.5) * 1.5 * y + (b - 0.5) * 0.5 * y;
  float body = 1.0 - abs(x) / (0.16 + 0.62 * pow(1.0 - y, 0.75)), f = body * 0.95 + (b - 0.5) * 0.75 + (c - 0.5) * 0.35 - y * 0.62; f = smoothstep(0.05, 0.75, f) * mix(smoothstep(0.0, 0.1, y - 0.2 * vQ.x * vQ.x - 0.16 * n(vec2(vQ.x * 3.0 + vS.y, vS.x * 0.7))), 1.0, vG) * smoothstep(1.0, 0.72, y); if (f < 0.01) discard;
  vec3 hot = mix(vec3(0.5, 0.045, 0.003), vec3(0.95, 0.24, 0.02), smoothstep(0.05, 0.55, f)); hot = mix(hot, vec3(1.0, 0.52, 0.14), smoothstep(0.55, 1.0, f) * (1.0 - 0.6 * y)); gl_FragColor = vec4(hot, 1.0);
  #include <colorspace_fragment>
  float al = smoothstep(0.0, 0.4, f) * mix(1.0, smoothstep(-0.02, 0.2, y + 0.12 * (b - 0.5)), vG); gl_FragColor = vec4(gl_FragColor.rgb * al * 0.8, al * 0.72); }` });
  const mesh = new THREE.Mesh(g, m); mesh.name = 'flames'; mesh.frustumCulled = false; mesh.renderOrder = 5; return mesh;
}
