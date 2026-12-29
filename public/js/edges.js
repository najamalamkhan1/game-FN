// Smooth edges. High and Ultra: the frame is drawn into a picture of 4 samples a pixel and copied to the screen. The canvas
// could do it itself, but only with 4 samples, for good: on laptop graphics that is a quarter of a frame. Here a card that is
// too slow for the full resolution gets 2 (graphics.reduced), and changing the level needs no page refresh.
//
// On Low and Medium even 2 samples are too dear. There the edges are found in the finished picture and blended along their own
// direction (FXAA, after Timothy Lottes): one short pass, and the stairs that made these levels look like a cartoon are gone.
import * as THREE from 'three';
import { graphics } from './perf.js';

const SOFT = `uniform sampler2D pic; uniform vec2 px; varying vec2 at;
float l(vec3 c) { return dot(c, vec3(0.299, 0.587, 0.114)); }
void main() {
  vec3 c = texture2D(pic, at).rgb;
  float m = l(c), a = l(texture2D(pic, at + vec2(-0.5, -0.5) * px).rgb), b = l(texture2D(pic, at + vec2(0.5, -0.5) * px).rgb),
    d = l(texture2D(pic, at + vec2(-0.5, 0.5) * px).rgb), e = l(texture2D(pic, at + vec2(0.5, 0.5) * px).rgb);
  float lo = min(m, min(min(a, b), min(d, e))), hi = max(m, max(max(a, b), max(d, e)));
  if (hi - lo > max(0.035, hi * 0.1)) {
    vec2 way = vec2(d + e - a - b, a + d - b - e);
    way = clamp(way / (min(abs(way.x), abs(way.y)) + max((a + b + d + e) * 0.03, 0.008)), -8.0, 8.0) * px;
    vec3 near = 0.5 * (texture2D(pic, at - way / 6.0).rgb + texture2D(pic, at + way / 6.0).rgb);
    vec3 far = 0.5 * near + 0.25 * (texture2D(pic, at - way * 0.5).rgb + texture2D(pic, at + way * 0.5).rgb);
    float f = l(far); c = f < lo || f > hi ? near : far;
  }
  gl_FragColor = vec4(c, 1.0);
}`;

export class Edges {
  constructor(soft = false) {
    this.soft = soft;
    if (soft) {
      this.mat = new THREE.ShaderMaterial({ uniforms: { pic: { value: null }, px: { value: new THREE.Vector2() } }, fragmentShader: SOFT, depthTest: false, depthWrite: false, toneMapped: false,
        vertexShader: 'varying vec2 at; void main() { at = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }' });
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
      const m = new THREE.Mesh(g, this.mat); m.frustumCulled = false; this.page = new THREE.Scene(); this.page.add(m); this.eye = new THREE.Camera();
    }
    this.to = new THREE.WebGLRenderTarget(4, 4, { samples: soft ? 0 : 4, colorSpace: THREE.SRGBColorSpace, resolveDepthBuffer: false });
    this.to.isXRRenderTarget = true; // three.js then draws into it just as to the screen: same shaders, same colours
    this.to.texture.internalFormat = 'RGBA8'; // or its texture would be SRGB8_ALPHA8, which the samples cannot be merged into
  }
  begin(r) { // the picture to draw into
    const { width: w, height: h } = r.domElement, t = this.to, samples = this.soft ? 0 : graphics.reduced ? 2 : 4;
    if (t.samples !== samples) { t.dispose(); t.samples = samples; }
    if (t.width !== w || t.height !== h) t.setSize(w, h);
    return t;
  }
  show(r) { // three.js has already merged the samples
    if (this.soft) {
      const u = this.mat.uniforms; u.pic.value = this.to.texture; u.px.value.set(1 / this.to.width, 1 / this.to.height);
      r.setRenderTarget(null); r.render(this.page, this.eye); return;
    }
    const gl = r.getContext(), { width: w, height: h } = this.to; r.setRenderTarget(null);
    r.state.bindFramebuffer(gl.READ_FRAMEBUFFER, r.properties.get(this.to).__webglFramebuffer); r.state.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null);
    gl.disable(gl.SCISSOR_TEST); gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    r.state.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
  }
  dispose() { this.to.dispose(); if (this.soft) { this.mat.dispose(); this.page.children[0].geometry.dispose(); } }
}
