// Menu stage: the chosen fighter holding their gun, turning slowly; drag to spin.
// Own small renderer on its own canvas, so it never touches the game scene.
import * as THREE from 'three';
import { makePlayer, setPlayerGun, posePlayer, TEAM_COLORS } from './models.js';
import { FIGHTERS } from '/shared/weapons.js';

export function createShowcase(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1.25;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xdcebf8, 0x4a4238, 2.6));
  const fill = new THREE.DirectionalLight(0xffffff, 1.4); fill.position.set(-2, 1.5, 4); scene.add(fill);
  const key = new THREE.DirectionalLight(0xfff1dc, 3.4); key.position.set(2, 4, 3); scene.add(key);
  const rim = new THREE.DirectionalLight(0xe3b521, 1.6); rim.position.set(-3, 2.5, -2.5); scene.add(rim);
  // a stencil-plate pad under the fighter
  const pad = new THREE.Mesh(new THREE.CircleGeometry(0.95, 48), new THREE.MeshBasicMaterial({ color: 0xe3b521, transparent: true, opacity: 0.18 }));
  pad.rotation.x = -Math.PI / 2; pad.position.y = 0.005; scene.add(pad);
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.93, 0.98, 64), new THREE.MeshBasicMaterial({ color: 0xe3b521, transparent: true, opacity: 0.7 }));
  ring.rotation.x = -Math.PI / 2; ring.position.y = 0.01; scene.add(ring);
  const camera = new THREE.PerspectiveCamera(28, 1, 0.1, 50);
  camera.position.set(0, 1.25, 5.2); camera.lookAt(0, 0.95, 0);

  let model = null, primary = 'ar', skin = 'default', yaw = 0.5, drag = null, active = true, last = performance.now();
  function rebuild() {
    if (model) scene.remove(model);
    model = makePlayer(TEAM_COLORS.A, FIGHTERS[primary].id, skin);
    setPlayerGun(model, primary);
    scene.add(model);
  }
  canvas.addEventListener('pointerdown', (e) => { drag = e.clientX; canvas.setPointerCapture(e.pointerId); });
  canvas.addEventListener('pointermove', (e) => { if (drag !== null) { yaw += (e.clientX - drag) * 0.01; drag = e.clientX; } });
  canvas.addEventListener('pointerup', () => { drag = null; });
  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    if (canvas.width !== Math.round(w * renderer.getPixelRatio()) || canvas.height !== Math.round(h * renderer.getPixelRatio())) {
      renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
    }
  }
  function loop() {
    requestAnimationFrame(loop);
    const t = performance.now(), dt = Math.min(0.05, (t - last) / 1000); last = t;
    if (!active || !model) return;
    resize();
    if (drag === null) yaw += dt * 0.35;
    model.rotation.y = Math.PI + yaw;
    posePlayer(model, { speed: 0, crouch: false, pitch: 0, dt, alive: true });
    renderer.render(scene, camera);
  }
  rebuild(); loop();
  return {
    set(id, sk = 'default') { if (id !== primary || sk !== skin) { primary = id; skin = sk; rebuild(); } },
    refresh: rebuild, // call when better models arrive
    setActive(v) { active = v; },
  };
}
