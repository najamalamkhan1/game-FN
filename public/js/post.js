// Ultra only: the frame is drawn into a high-range picture first, then finished on its way to the screen:
// contact shading in corners and under things, a glow round what is really bright (flashes, fire, lamps), a lens's
// slight falloff to the edges and a little film grain. The other levels draw straight to the screen.
import * as THREE from 'three';
import { graphics } from './perf.js';

const VERT = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const DEPTH = `uniform sampler2D tDepth; uniform vec2 uNF, uTan;
float lin(float d) { return uNF.x * uNF.y / (uNF.y - (uNF.y - uNF.x) * d); }
float zAt(vec2 uv) { return lin(texture2D(tDepth, uv).r); }
vec3 posAt(vec2 uv) { float z = zAt(uv); return vec3((uv * 2.0 - 1.0) * uTan * z, -z); }`;
const AO = `varying vec2 vUv; uniform vec2 uPx; ${DEPTH}
void main() {
  vec3 p = posAt(vUv); float z = -p.z;
  if (z > 45.0) { gl_FragColor = vec4(1.0); return; }
  vec3 a = posAt(vUv + vec2(uPx.x, 0.0)) - p, b = p - posAt(vUv - vec2(uPx.x, 0.0)), c = posAt(vUv + vec2(0.0, uPx.y)) - p, d = p - posAt(vUv - vec2(0.0, uPx.y));
  vec3 n = normalize(cross(abs(a.z) < abs(b.z) ? a : b, abs(c.z) < abs(d.z) ? c : d));
  float r = 0.6, t0 = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) * 6.2832, sum = 0.0;
  vec2 k = min(r / (z * uTan) * 0.5, vec2(0.12));
  for (int i = 0; i < 14; i++) {
    float f = (float(i) + 0.5) / 14.0, t = t0 + float(i) * 2.399963;
    vec3 v = posAt(vUv + vec2(cos(t), sin(t)) * sqrt(f) * k) - p; float vv = dot(v, v);
    sum += max(0.0, dot(v, n) - 0.012 * z * 0.3 - 0.01) / (vv + 0.02) * max(0.0, 1.0 - vv / (r * r * 1.6));
  }
  float ao = 1.0 - 0.5 * (1.0 - exp(-sum * 2.0 * r / 14.0 * 1.6)); // the darkest corner keeps half its light: air and walls throw some into it
  gl_FragColor = vec4(vec3(mix(ao, 1.0, smoothstep(28.0, 45.0, z))), 1.0);
}`;
const BRIGHT = `varying vec2 vUv; uniform sampler2D tSrc; uniform vec2 uPx; void main() { vec3 c = vec3(0.0);
  for (int i = 0; i < 4; i++) c += min(texture2D(tSrc, vUv + uPx * (vec2(float(i & 1), float(i >> 1)) * 2.0 - 1.0)).rgb, vec3(6.0)) * 0.25;
  float l = max(c.r, max(c.g, c.b)); gl_FragColor = vec4(c * smoothstep(1.05, 2.2, l), 1.0); }`;
const BLUR = `varying vec2 vUv; uniform sampler2D tSrc; uniform vec2 uDir; void main() { vec3 c = texture2D(tSrc, vUv).rgb * 0.227;
  c += (texture2D(tSrc, vUv + uDir * 1.385).rgb + texture2D(tSrc, vUv - uDir * 1.385).rgb) * 0.316;
  c += (texture2D(tSrc, vUv + uDir * 3.231).rgb + texture2D(tSrc, vUv - uDir * 3.231).rgb) * 0.0703; gl_FragColor = vec4(c, 1.0); }`;
const FINISH = `varying vec2 vUv; uniform sampler2D tSrc, tAO, tGlow, tWide; uniform vec2 uAoPx; uniform float uTime; ${DEPTH}
void main() {
  vec3 c = texture2D(tSrc, vUv).rgb; float z = zAt(vUv), s = 0.0, w = 0.0;
  for (int j = -1; j <= 2; j++) for (int i = -1; i <= 2; i++) { vec2 u = vUv + (vec2(float(i), float(j)) - 0.5) * uAoPx; float k = 1.0 / (0.02 * z + abs(zAt(u) - z)); s += texture2D(tAO, u).r * k; w += k; }
  // crisper surfaces: what differs from its four neighbours stands out a little more (held in, so no bright rims)
  vec2 e = uAoPx * 0.5; vec3 m = (texture2D(tSrc, vUv + vec2(e.x, 0.0)).rgb + texture2D(tSrc, vUv - vec2(e.x, 0.0)).rgb + texture2D(tSrc, vUv + vec2(0.0, e.y)).rgb + texture2D(tSrc, vUv - vec2(0.0, e.y)).rgb) * 0.25;
  c = max(c + clamp(c - m, -0.35 * m, 0.35 * m) * 0.7, vec3(0.0));
  c *= mix(s / w, 1.0, 0.35 * smoothstep(0.3, 1.0, dot(c, vec3(0.3, 0.59, 0.11)))); // in full sun a third less: it is the sky's light that a corner misses
  c += texture2D(tGlow, vUv).rgb * 0.4 + texture2D(tWide, vUv).rgb * 0.4;
  vec2 q = vUv - 0.5; c *= 1.0 - dot(q, q) * 0.3;
  gl_FragColor = vec4(c, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  gl_FragColor.rgb += (fract(sin(dot(gl_FragCoord.xy + uTime, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) * 0.014;
}`;

export class Post {
  constructor() {
    const half = { type: THREE.HalfFloatType, depthBuffer: false };
    this.main = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4, depthTexture: new THREE.DepthTexture(4, 4, THREE.UnsignedIntType) });
    this.ao = new THREE.WebGLRenderTarget(4, 4, { depthBuffer: false });
    this.g = [0, 1, 2, 3].map(() => new THREE.WebGLRenderTarget(4, 4, half));
    const depth = { tDepth: { value: this.main.depthTexture }, uNF: { value: new THREE.Vector2() }, uTan: { value: new THREE.Vector2() } };
    const mat = (frag, u, tone = false) => new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: frag, uniforms: u, depthTest: false, depthWrite: false, toneMapped: tone, blending: THREE.NoBlending });
    const v2 = () => ({ value: new THREE.Vector2() }), tex = (t) => ({ value: t?.texture ?? null });
    this.mAO = mat(AO, { ...depth, uPx: v2() });
    this.mBright = mat(BRIGHT, { tSrc: tex(this.main), uPx: v2() });
    this.mBlur = mat(BLUR, { tSrc: tex(), uDir: v2() });
    this.mFinish = mat(FINISH, { ...depth, tSrc: tex(this.main), tAO: tex(this.ao), tGlow: tex(this.g[0]), tWide: tex(this.g[2]), uAoPx: v2(), uTime: { value: 0 } }, true);
    this.depth = depth;
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); this.quad.frustumCulled = false;
    this.scene = new THREE.Scene(); this.scene.add(this.quad); this.cam = new THREE.Camera();
  }
  parts() { return [this.mAO, this.mBright, this.mBlur, this.mFinish].map((m) => [this.quad, m, m === this.mFinish ? null : this.main, this.scene]); } // for next_level.js
  size(w, h) {
    const samples = graphics.reduced ? 2 : 4;
    if (this.main.width === w && this.main.height === h && this.main.samples === samples) return;
    if (this.main.samples !== samples) { this.main.dispose(); this.main.samples = samples; }
    const s = (rt, k) => rt.setSize(Math.max(2, w / k | 0), Math.max(2, h / k | 0));
    this.main.setSize(w, h); s(this.ao, 2); s(this.g[0], 4); s(this.g[1], 4); s(this.g[2], 12); s(this.g[3], 12);
  }
  pass(r, mat, to) { this.quad.material = mat; r.setRenderTarget(to); r.render(this.scene, this.cam); }
  blur(r, src, a, b) { const u = this.mBlur.uniforms; // src -> a, blurred both ways
    u.tSrc.value = src.texture; u.uDir.value.set(1 / a.width, 0); this.pass(r, this.mBlur, b); u.tSrc.value = b.texture; u.uDir.value.set(0, 1 / a.height); this.pass(r, this.mBlur, a); }
  render(r, scene, camera, to = null) { // to: where the finished picture goes, null: the screen
    const c = r.domElement; this.size(c.width, c.height);
    const t = Math.tan(camera.fov * Math.PI / 360);
    this.depth.uNF.value.set(camera.near, camera.far); this.depth.uTan.value.set(t * camera.aspect, t);
    this.mAO.uniforms.uPx.value.set(1 / c.width, 1 / c.height); this.mBright.uniforms.uPx.value.set(1 / c.width, 1 / c.height);
    this.mFinish.uniforms.uAoPx.value.set(1 / this.ao.width, 1 / this.ao.height); this.mFinish.uniforms.uTime.value = performance.now() % 997;
    r.setRenderTarget(this.main); r.clear(); r.render(scene, camera);
    this.pass(r, this.mAO, this.ao);
    this.pass(r, this.mBright, this.g[0]); this.blur(r, this.g[0], this.g[0], this.g[1]); // glow close round the light
    this.blur(r, this.g[0], this.g[2], this.g[3]); // and a wide, faint one
    this.pass(r, this.mFinish, to);
  }
  dispose() { for (const t of [this.main, this.ao, ...this.g]) t.dispose(); }
}
