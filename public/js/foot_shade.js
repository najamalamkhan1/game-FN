// The soft dark under a fighter's boots, where the light of the sky does not get in. Without it people seem to float: the sun's shadow has
// 5 to 10 cm a dot on the wide maps, too coarse for a leg, and in the metro and the rooms there is none. One mesh for everybody.
import * as THREE from 'three';

const MOST = 20, EACH = 3, FAR = 45, LEFT = -2.53; // how many fighters; two feet and the body; metres; the way the sun's shadows fall on every map (radians)
const V = new THREE.Vector3(), S = new THREE.Vector3(), Q = new THREE.Quaternion(), M = new THREE.Matrix4(), UP = new THREE.Vector3(0, 1, 0), ALONG = [Math.cos(LEFT), Math.sin(LEFT)];
export class FootShade {
  constructor(scene) {
    const g = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2); this.dark = new THREE.InstancedBufferAttribute(new Float32Array(MOST * EACH), 1); this.dark.setUsage(THREE.DynamicDrawUsage); g.setAttribute('dark', this.dark);
    const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4, toneMapped: false, fog: false,
      vertexShader: 'attribute float dark; varying vec2 vAt; varying float vDark; void main() { vAt = uv * 2.0 - 1.0; vDark = dark; gl_Position = projectionMatrix * viewMatrix * instanceMatrix * vec4(position, 1.0); }',
      fragmentShader: 'varying vec2 vAt; varying float vDark; void main() { float k = max(0.0, 1.0 - dot(vAt, vAt)); gl_FragColor = vec4(0.0, 0.0, 0.0, vDark * k * k); }' });
    this.mesh = new THREE.InstancedMesh(g, m, MOST * EACH); this.mesh.name = 'foot_shade'; this.mesh.frustumCulled = false; this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.mesh.count = 0; this.mesh.renderOrder = 1; scene.add(this.mesh);
  }
  put(x, y, z, long, wide, dark) { // longer the way the sun's shadow falls, so that one goes over into the other
    if (dark < 0.02 || this.n >= MOST * EACH) return; M.compose(V.set(x + ALONG[0] * long * 0.18, y + 0.012, z + ALONG[1] * long * 0.18), Q.setFromAxisAngle(UP, -LEFT), S.set(long, 1, wide)); this.mesh.setMatrixAt(this.n, M); this.dark.array[this.n++] = dark;
  }
  // after the fighters are posed: [{ model, up: in the air, or dead }], and where it is seen from
  frame(list, eye) {
    this.n = 0;
    for (const { model: m, up } of list) {
      if (!m.visible || up) continue; const p = m.position, near = 1 - p.distanceTo(eye) / FAR; if (near <= 0) continue;
      const far = Math.min(1, near * 2.5), feet = m.userData.feet ||= ['LeftFoot', 'RightFoot'].map((n) => { let b = null; m.traverse((o) => { if (!b && o.isBone && o.name.endsWith(n)) b = o; }); return b; });
      for (const f of feet) { if (!f) continue; const e = f.matrixWorld.elements; this.put(e[12], p.y, e[14], 0.62, 0.34, 0.72 * far * Math.max(0, 1 - Math.max(0, e[13] - p.y - 0.13) / 0.22)); }
      this.put(p.x, p.y, p.z, 1.35, 0.95, 0.34 * far);
    }
    this.mesh.count = this.n; if (this.n) { this.mesh.instanceMatrix.needsUpdate = this.dark.needsUpdate = true; }
  }
}
