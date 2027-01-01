// Shadows of the fighters. The sun's shadow map of the map itself is drawn once and kept; every frame only the little
// squares where fighters stood are put back to that picture and the fighters drawn into it again. Costs well under a
// millisecond, needs no change to any shader, and shows only fighters that are being drawn anyway.
import * as THREE from 'three';

const LAYER = 6, REACH = 1.7; // metres round a fighter's middle
export class LiveShadows {
  constructor(renderer, scene) {
    this.r = renderer; this.light = null; scene.traverse((o) => { if (o.isDirectionalLight && o.castShadow) this.light = o; });
    this.still = null; this.stale = true; this.dirty = [];
    this.scene = new THREE.Scene(); this.scene.matrixWorldAutoUpdate = false;
    // The sides turned away from the sun: they lie behind what is lit, so nobody is speckled by his own shadow, and nothing has to be pushed
    // away from the sun for that. Pushed by the slope (until 2027), on a wide map the shadow began far from the boots: people seemed to float.
    this.scene.overrideMaterial = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.BackSide });
    this.v = new THREE.Vector3();
  }
  // a fighter's meshes: out of the kept picture, into the live one
  adopt(model) { model.traverse((o) => { if (o.isMesh) { o.castShadow = false; if (o.name !== 'armband') o.layers.enable(LAYER); } /* the arm's shadow covers its band */ }); }
  redraw(size) { // the map changed, or another size is wanted
    const s = this.light.shadow;
    if (size && s.mapSize.x !== size) { s.mapSize.set(size, size); s.map?.dispose(); s.map = null; }
    this.r.shadowMap.needsUpdate = true;
  }
  lost() { this.light.shadow.map = this.still = null; this.r.shadowMap.needsUpdate = true; } // the graphics driver restarted: both pictures are gone
  frame(models) {
    const map = this.light?.shadow.map, r = this.r;
    if (!map || r.shadowMap.needsUpdate) { this.stale = true; return; } // it is drawn afresh with this frame; go on from the next
    const gl = r.getContext(), size = map.width, cam = this.light.shadow.camera;
    if (this.still && this.still.width !== size) { this.still.dispose(); this.still = null; }
    if (!this.still) { this.still = new THREE.WebGLRenderTarget(size, size, { format: map.texture.format, type: map.texture.type, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }); r.initRenderTarget(this.still); this.stale = true; }
    const fb = (t) => r.properties.get(t).__webglFramebuffer;
    const copy = (from, to, rects) => {
      r.setRenderTarget(null); r.state.bindFramebuffer(gl.READ_FRAMEBUFFER, fb(from)); r.state.bindFramebuffer(gl.DRAW_FRAMEBUFFER, fb(to));
      gl.disable(gl.SCISSOR_TEST);
      for (const [a, b, c, d] of rects) gl.blitFramebuffer(a, b, c, d, a, b, c, d, gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT, gl.NEAREST);
      r.state.bindFramebuffer(gl.READ_FRAMEBUFFER, null); r.state.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null);
    };
    if (this.stale) { copy(map, this.still, [[0, 0, size, size]]); this.stale = false; this.dirty = []; }
    else if (this.dirty.length) copy(this.still, map, this.dirty);
    this.dirty = [];
    const kids = this.scene.children; kids.length = 0;
    if (!this.cam) { this.cam = new THREE.OrthographicCamera(); this.cam.matrixWorldAutoUpdate = false; }
    this.cam.projectionMatrix.copy(cam.projectionMatrix); this.cam.matrixWorld.copy(cam.matrixWorld); this.cam.matrixWorldInverse.copy(cam.matrixWorldInverse); this.cam.layers.set(LAYER);
    const px = size / (cam.right - cam.left) * REACH;
    for (const m of models) {
      if (!m.visible || m.position.y < -.8) continue;
      m.updateMatrixWorld(true); kids.push(m);
      this.v.copy(m.position); this.v.y += .8; this.v.project(this.cam);
      const x = (this.v.x * .5 + .5) * size, y = (this.v.y * .5 + .5) * size, c = (n) => Math.max(0, Math.min(size, Math.round(n)));
      this.dirty.push([c(x - px), c(y - px), c(x + px), c(y + px)]);
    }
    if (kids.length) { r.setRenderTarget(map); r.render(this.scene, this.cam); r.setRenderTarget(null); kids.length = 0; }
  }
}
