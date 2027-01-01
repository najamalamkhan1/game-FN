// The sky of every map: clouds with a body, lit through by the sun, that drift and change (until 2027 a photo that stood still).
// Far too dear to work out for every pixel of every frame, so they are painted into a picture of the whole sky, one tile a frame; what
// is seen is always on its way from the last finished picture to the next, about a second of wind apart. That costs the same on every level.
import * as THREE from 'three';
import { graphics } from './perf.js';

const PLAIN = [2560, 1008], FINE = [3584, 1344], SIZE = { low: PLAIN, medium: PLAIN, high: FINE, ultra: FINE }, FIRST = [1024, 384], NX = 8, NY = 12, TILES = NX * NY, N3 = 80;
const QUAD = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
// the whole upper half of the sky: round it in x, from just under the horizon up in y, most of the picture near the horizon
const MAPPING = `const float LOW = -0.03;
vec3 wayOf(vec2 uv) { float e = LOW + (1.5708 - LOW) * pow(uv.y, 1.5), a = uv.x * 6.283185; return vec3(cos(e) * cos(a), sin(e), cos(e) * sin(a)); }
vec2 uvOf(vec3 d) { float e = asin(clamp(d.y, -1.0, 1.0)); return vec2(atan(d.z, d.x) / 6.283185, pow(max(e - LOW, 0.0) / (1.5708 - LOW), 0.66667)); }`;
// one block of noise that repeats in all three directions. r: billows (the clouds' shape), g: small billows (what the wind tears off)
const NOISE = `precision highp float; varying vec2 vUv; uniform float z;
vec3 h3(vec3 p, float n) { p = mod(p, n); vec3 q = fract(p * vec3(0.1031, 0.1030, 0.0973)); q += dot(q, q.yxz + 33.33); return fract((q.xxy + q.yxx) * q.zyx); }
float cells(vec3 p, float n) { p *= n; vec3 i = floor(p), f = fract(p); float d = 1.0; for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) for (int k = -1; k <= 1; k++) { vec3 g = vec3(x, y, k), o = g + h3(i + g, n) - f; d = min(d, dot(o, o)); } return 1.0 - sqrt(d); }
float grad(vec3 p, float n) { p *= n; vec3 i = floor(p), f = fract(p), u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  #define G(a) dot(h3(i + a, n) * 2.0 - 1.0, f - a)
  return mix(mix(mix(G(vec3(0)), G(vec3(1, 0, 0)), u.x), mix(G(vec3(0, 1, 0)), G(vec3(1, 1, 0)), u.x), u.y), mix(mix(G(vec3(0, 0, 1)), G(vec3(1, 0, 1)), u.x), mix(G(vec3(0, 1, 1)), G(vec3(1, 1, 1)), u.x), u.y), u.z); }
void main() { vec3 p = vec3(vUv, z);
  float g = 0.5 + 0.55 * (grad(p, 4.0) + 0.5 * grad(p, 8.0) + 0.25 * grad(p, 16.0) + 0.12 * grad(p, 32.0)), w = 0.625 * cells(p, 4.0) + 0.25 * cells(p, 9.0) + 0.125 * cells(p, 18.0);
  float billow = clamp((g - (w - 1.0)) / (2.0 - w) , 0.0, 1.0); billow = clamp(billow * 0.55 + w * 0.55 - 0.08, 0.0, 1.0);
  float small = 0.625 * cells(p, 7.0) + 0.25 * cells(p, 15.0) + 0.125 * cells(p, 29.0);
  gl_FragColor = vec4(billow, small, clamp(g, 0.0, 1.0), 1.0); }`;
const PAINT = `precision highp float; precision highp sampler3D; varying vec2 vUv; uniform sampler3D noise; uniform float time, cover, low, high, thick; uniform vec3 sun, sunlight, skylight, ground; uniform vec2 wind;
${MAPPING}
float density(vec3 p, bool fine) {
  float h = (p.y - low) / (high - low); if (h < 0.0 || h > 1.0) return 0.0;
  vec3 q = p; q.xz += wind * (time + h * 7.0);                                                        // the tops lean with the wind
  float big = texture(noise, vec3(q.xz / 26000.0, 0.37 + time * 0.0003)).b, mid = texture(noise, vec3(q.xz / 9000.0 + 0.31, 0.71)).b;
  float c = clamp(cover + (big - 0.5) * 1.3 + (mid - 0.5) * 0.9, 0.0, 1.0);                          // where there are clouds, and how much of one
  float tall = mix(0.28, 1.0, smoothstep(0.25, 0.85, c)), body = smoothstep(0.0, 0.07, h) * (1.0 - smoothstep(tall * 0.35, tall, h));
  vec3 up = vec3(0.0, time * 1.1, 0.0);
  float s = texture(noise, (q + up) / 3600.0).r * 0.66 + texture(noise, (q + up) / 1500.0 + 0.4).r * 0.34; s = smoothstep(0.3, 0.86, s);
  float d = s * body - (1.0 - c * 1.05); if (d <= 0.0) return 0.0;
  d = min(d * 2.6, 1.0);
  if (fine) { float t = texture(noise, (q + up * 2.0) / 840.0).g * 0.56 + texture(noise, (q + up * 2.0) / 290.0).g * 0.28 + texture(noise, (q + up * 3.0) / 105.0).g * 0.16; d = clamp((d - mix(t, 1.0 - t, clamp(h * 4.0, 0.0, 1.0)) * 0.7 * (1.0 - d * 0.5)) * 2.1, 0.0, 1.0); }
  return d; }
float hg(float c, float g) { float k = g * g; return (1.0 - k) / pow(1.0 + k - 2.0 * g * c, 1.5) * 0.25; }
void main() {
  vec3 d = wayOf(vUv); gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0); if (d.y < 0.012) return;
  float R = 640000.0, b = R * d.y, t0 = -b + sqrt(b * b + 2.0 * R * low), t1 = -b + sqrt(b * b + 2.0 * R * high); // (a small round world: the clouds go down behind the horizon)
  t1 = min(t1, t0 + 9000.0); if (t0 > 42000.0) return;
  const int STEPS = 64; float dt = (t1 - t0) / float(STEPS), j = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  float seen = 1.0, c = dot(d, sun), phase = mix(hg(c, 0.72), hg(c, -0.18), 0.55) * 2.1 + 0.42; vec3 light = vec3(0.0); float far = 0.0, weight = 0.0;
  for (int i = 0; i < STEPS; i++) {
    float t = t0 + (float(i) + j) * dt; vec3 p = d * t; p.y += t * t / (2.0 * R) * (1.0 - d.y * d.y); float a = density(p, true); if (a < 0.004) continue;
    float deep = 0.0, s = 70.0, at = 0.0; for (int k = 0; k < 5; k++) { at += s; deep += density(p + sun * at, k < 2) * s; s *= 1.75; }   // how much cloud the sun has to come through
    float h = clamp((p.y - low) / (high - low), 0.0, 1.0), x = deep * thick, through = max(exp(-x), exp(-x * 0.22) * 0.34);
    vec3 glow = sunlight * through * phase * (1.0 - 0.55 * exp(-a * 9.0 - h * 2.0)) + skylight * mix(0.42, 1.0, h) + ground * (1.0 - h) * 0.5;
    float gone = exp(-a * thick * dt), got = seen * (1.0 - gone); glow = glow / (1.0 + max(max(glow.r, glow.g) - 0.55, 0.0) * 1.1); light += glow * got; far += t * got; weight += got; seen *= gone; if (seen < 0.015) { seen = 0.0; break; }
  }
  float haze = weight > 0.0 ? exp(-max(far / weight - 3000.0, 0.0) / 15000.0) : 1.0;                  // what is far has air before it: the dome puts the haze's colour there
  gl_FragColor = vec4(light * haze, 1.0 - (1.0 - seen) * haze); }`;
const DOME = `precision highp float; varying vec3 vWay; uniform sampler2D was, next; uniform float between; uniform vec3 top, rim, sun, glowing; uniform float veil; uniform vec2 px;
${MAPPING}
void main() { vec3 d = normalize(vWay); float y = max(d.y, 0.0), c = max(dot(d, sun), 0.0);
  vec3 sky = mix(rim, top, pow(smoothstep(0.0, 0.85, y), 0.62)); sky += glowing * (0.3 * pow(c, 6.0) + 0.5 * pow(c, 60.0)) * (1.0 - veil);
  vec2 uv = uvOf(d); vec4 k = vec4(0.0, 0.0, 0.0, 1.0);
  if (d.y > -0.02) { vec2 o = px * 0.42; for (int i = 0; i < 4; i++) { vec2 q = uv + o * (vec2(float(i & 1), float(i >> 1)) * 2.0 - 1.0) * vec2(1.0, 0.8); k += mix(textureLod(was, q, 0.0), textureLod(next, q, 0.0), between) * 0.25; } k.a -= 1.0; }
  float near = smoothstep(0.0, 0.11, d.y); k = mix(vec4(rim * (1.0 - k.a), k.a), k, near);
  vec3 col = sky * k.a + k.rgb; col += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 400.0;
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}`;

// broken clouds over factory and port, a closed, heavy sky over the front. Colours are what the screen shows (linear): the dome is not tone mapped
const LOOKS = {
  fair: { cover: 0.43, low: 1900, high: 3500, thick: 0.0066, top: [0.17, 0.25, 0.34], rim: [0.5, 0.52, 0.52], sunlight: [0.98, 0.92, 0.82], skylight: [0.24, 0.27, 0.31], ground: [0.1, 0.095, 0.085], glowing: [0.32, 0.27, 0.2], veil: 0, wind: [34, 16] },
  front: { cover: 0.66, low: 1900, high: 2900, thick: 0.0062, top: [0.2, 0.22, 0.24], rim: [0.42, 0.42, 0.4], sunlight: [0.72, 0.67, 0.6], skylight: [0.25, 0.26, 0.27], ground: [0.1, 0.095, 0.09], glowing: [0.1, 0.09, 0.07], veil: 0.6, wind: [40, 18] },
};
export class Clouds {
  constructor(renderer, look, rim) {
    this.r = renderer; const L = { ...LOOKS[look], ...(rim ? { rim } : {}) }, v = (a) => ({ value: new THREE.Vector3(...a) }), sun = { value: new THREE.Vector3(60, 86, 42).normalize() };
    this.cam = new THREE.Camera(); this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); this.quad.frustumCulled = false; this.scene = new THREE.Scene(); this.scene.add(this.quad);
    const pass = (frag, uniforms) => new THREE.ShaderMaterial({ vertexShader: QUAD, fragmentShader: frag, uniforms, depthTest: false, depthWrite: false, toneMapped: false, blending: THREE.NoBlending });
    this.noise = new THREE.WebGL3DRenderTarget(N3, N3, N3, { depthBuffer: false }); Object.assign(this.noise.texture, { wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, wrapR: THREE.RepeatWrapping, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false });
    this.mix = pass(NOISE, { z: { value: 0 } });
    this.paint = pass(PAINT, { noise: { value: this.noise.texture }, time: { value: 0 }, cover: { value: L.cover }, low: { value: L.low }, high: { value: L.high }, thick: { value: L.thick }, sun, sunlight: v(L.sunlight), skylight: v(L.skylight), ground: v(L.ground), wind: { value: new THREE.Vector2(...L.wind) } });
    this.pics = [0, 1, 2].map(() => { const t = new THREE.WebGLRenderTarget(4, 4, { depthBuffer: false, generateMipmaps: false }); t.texture.wrapS = THREE.RepeatWrapping; t.scissorTest = true; return t; });
    this.look = { was: { value: this.pics[0].texture }, next: { value: this.pics[1].texture }, between: { value: 0 }, top: v(L.top), rim: v(L.rim), sun, glowing: v(L.glowing), veil: { value: L.veil }, px: { value: new THREE.Vector2() } };
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(450, 48, 32), new THREE.ShaderMaterial({ vertexShader: 'varying vec3 vWay; void main() { vWay = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: DOME, uniforms: this.look, side: THREE.BackSide, depthWrite: false, toneMapped: false, fog: false }));
    this.dome.name = 'sky'; this.tile = 0; this.born = performance.now() / 1000 - 40 - Math.random() * 1500; this.ready = false;
  }
  now() { return performance.now() / 1000 - this.born; }
  draw(material, target, layer = 0) { const r = this.r, was = r.getRenderTarget(), auto = r.autoClear; r.autoClear = false; this.quad.material = material; r.setRenderTarget(target, layer); r.render(this.scene, this.cam); r.setRenderTarget(was); r.autoClear = auto; }
  tileOf(k, pic) { const W = pic.width, H = pic.height; pic.scissor.set((k % NX) * W / NX, Math.floor(k / NX) * H / NY, W / NX, H / NY); this.draw(this.paint, pic); }
  begin() { // the noise, and two whole pictures a second apart. Also after the graphics driver has started anew
    for (let k = 0; k < N3; k++) { this.mix.uniforms.z.value = (k + 0.5) / N3; this.draw(this.mix, this.noise, k); }
    const [W, H] = this.size = SIZE[graphics.level] || SIZE.medium, gl = this.r.getContext(); this.look.px.value.set(1 / W, 1 / H);
    // These two at a third of the width, and tile by tile: painted whole in one go they kept a weak card busy for over two seconds,
    // and Windows then takes the card away from the page (a black picture). Full size comes with the next one, painted over the first seconds.
    this.fit(this.pics[2], W, H);
    this.took = TILES / 60; const t = this.now(); [0, 1].forEach((i) => { this.fit(this.pics[i], ...FIRST); this.paint.uniforms.time.value = t + (i - 1) * this.took; for (let k = 0; k < TILES; k++) { this.tileOf(k, this.pics[i]); gl.flush(); } });
    this.tile = 0; this.paint.uniforms.time.value = t + this.took; this.since = performance.now(); this.ready = true;
  }
  fit(pic, W, H) { if (pic.width !== W || pic.height !== H) pic.setSize(W, H); pic.viewport.set(0, 0, W, H); }
  update() {
    if (!this.ready || this.size !== (SIZE[graphics.level] || SIZE.medium)) this.begin();
    this.tileOf(this.tile++, this.pics[2]);
    this.look.between.value = this.tile / TILES;
    if (this.tile === TILES) { // done: it is the next one now
      const [a, b, c] = this.pics; this.pics = [b, c, a]; this.look.was.value = b.texture; this.look.next.value = c.texture; this.look.between.value = 0; this.tile = 0; this.fit(a, ...this.size);
      const at = performance.now(), took = Math.min(6, (at - this.since) / 1000); this.since = at; this.paint.uniforms.time.value += took; }
  }
}
