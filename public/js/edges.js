// Smooth edges on High and Ultra: the frame is drawn into a picture of 4 samples a pixel and copied to the screen. The canvas
// could do it itself, but only with 4 samples, for good: on laptop graphics that is a quarter of a frame. Here a card that is
// too slow for the full resolution gets 2 (graphics.reduced), and changing the level needs no page refresh.
import * as THREE from 'three';
import { graphics } from './perf.js';

export class Edges {
  constructor() {
    this.to = new THREE.WebGLRenderTarget(4, 4, { samples: 4, colorSpace: THREE.SRGBColorSpace, resolveDepthBuffer: false });
    this.to.isXRRenderTarget = true; // three.js then draws into it just as to the screen: same shaders, same colours
    this.to.texture.internalFormat = 'RGBA8'; // or its texture would be SRGB8_ALPHA8, which the samples cannot be merged into
  }
  begin(r) { // the picture to draw into
    const { width: w, height: h } = r.domElement, t = this.to, samples = graphics.reduced ? 2 : 4;
    if (t.samples !== samples) { t.dispose(); t.samples = samples; }
    if (t.width !== w || t.height !== h) t.setSize(w, h);
    return t;
  }
  show(r) { // three.js has already merged the samples
    const gl = r.getContext(), { width: w, height: h } = this.to; r.setRenderTarget(null);
    r.state.bindFramebuffer(gl.READ_FRAMEBUFFER, r.properties.get(this.to).__webglFramebuffer); r.state.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null);
    gl.disable(gl.SCISSOR_TEST); gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    r.state.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
  }
  dispose() { this.to.dispose(); }
}
