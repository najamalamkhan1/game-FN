// Stand-alone preview of the Blender-built test street (tools/blender/build_alley.py).
// Walk with WASD, look by dragging the mouse (or click to lock the pointer), Shift to run.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RGBELoader } from 'three/addons/loaders/RGBELoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.25, 1440 / innerWidth, 900 / innerHeight));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.shadowMap.autoUpdate = false;
renderer.toneMapping = THREE.NeutralToneMapping;
renderer.toneMappingExposure = 1.0;
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(72, innerWidth / innerHeight, 0.1, 400);
camera.rotation.order = 'YXZ';
const view = { x: -27, y: 1.85, z: 2.5, yaw: -Math.PI / 2, pitch: 0.02 };
Object.assign(window, { __scene: scene, __view: view });

const sun = new THREE.DirectionalLight(0xfff1dc, 2.6);
sun.position.set(-38, 55, 22);
sun.target.position.set(0, 0, 0);
sun.castShadow = true;
Object.assign(sun.shadow.camera, { left: -55, right: 55, top: 40, bottom: -40, near: 5, far: 160 });
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.03;
scene.add(sun, sun.target);
scene.add(new THREE.HemisphereLight(0xc9d6e2, 0x4a4540, 0.35));

const pmrem = new THREE.PMREMGenerator(renderer);
const sky = new RGBELoader().loadAsync('/models/test/sky_1k.hdr').then((hdr) => {
  hdr.mapping = THREE.EquirectangularReflectionMapping;
  scene.background = hdr;
  scene.backgroundIntensity = 0.9;
  scene.environment = pmrem.fromEquirectangular(hdr).texture;
  scene.environmentIntensity = 0.75;
});
scene.fog = new THREE.Fog(0xaeb6bb, 45, 170);

const gltf = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const street = gltf.loadAsync('/models/test/alley.glb').then(({ scene: s }) => {
  const maxAniso = renderer.capabilities.getMaxAnisotropy();
  s.traverse((o) => {
    if (!o.isMesh) return;
    o.castShadow = true;
    o.receiveShadow = true;
    for (const m of [].concat(o.material)) {
      for (const k of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap']) if (m[k]) m[k].anisotropy = Math.min(8, maxAniso);
      if (/glass/i.test(m.name)) { m.transparent = false; m.opacity = 1; m.roughness = 0.08; m.metalness = 0.0; m.color.multiplyScalar(0.6); }
      if (/interior/.test(m.name)) o.castShadow = false;
    }
  });
  scene.add(s);
});

Promise.all([sky, street]).then(() => {
  renderer.shadowMap.needsUpdate = true;
  document.getElementById('load').remove();
  window.__ready = Math.round(performance.now());
}).catch((e) => { document.getElementById('load').textContent = 'Failed: ' + e.message; console.error(e); });

// --- controls
const keys = new Set();
addEventListener('keydown', (e) => keys.add(e.code));
addEventListener('keyup', (e) => keys.delete(e.code));
let drag = false;
renderer.domElement.addEventListener('mousedown', () => {
  drag = true;
  try { renderer.domElement.requestPointerLock?.()?.catch?.(() => {}); } catch { /* embedded views refuse pointer lock: drag-to-look still works */ }
});
addEventListener('mouseup', () => { drag = false; });
addEventListener('mousemove', (e) => {
  if (!drag && document.pointerLockElement !== renderer.domElement) return;
  view.yaw -= e.movementX * 0.0025;
  view.pitch = Math.max(-1.4, Math.min(1.4, view.pitch - e.movementY * 0.0025));
});
addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight);
});

const hud = document.getElementById('hud');
const clock = new THREE.Clock();
let frames = 0, acc = 0, fps = 0;
renderer.setAnimationLoop(() => {
  const dt = Math.min(clock.getDelta(), 0.1);
  const speed = (keys.has('ShiftLeft') ? 9 : 4) * dt;
  const fx = -Math.sin(view.yaw), fz = -Math.cos(view.yaw);
  if (keys.has('KeyW')) { view.x += fx * speed; view.z += fz * speed; }
  if (keys.has('KeyS')) { view.x -= fx * speed; view.z -= fz * speed; }
  if (keys.has('KeyA')) { view.x += fz * speed; view.z -= fx * speed; }
  if (keys.has('KeyD')) { view.x -= fz * speed; view.z += fx * speed; }
  if (keys.has('KeyE')) view.y += speed;
  if (keys.has('KeyQ')) view.y = Math.max(0.5, view.y - speed);
  camera.position.set(view.x, view.y, view.z);
  camera.rotation.set(view.pitch, view.yaw, 0);
  renderer.render(scene, camera);
  frames++; acc += dt;
  if (acc > 0.5) {
    fps = Math.round(frames / acc); frames = 0; acc = 0;
    const r = renderer.info.render;
    hud.textContent = `${fps} FPS · ${(r.triangles / 1000).toFixed(0)}k tris · ${r.calls} draws\nWASD walk · drag to look · Shift run · Q/E down/up`;
  }
});
