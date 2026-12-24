// How the Abandoned Port looks, for maps.js. Phase 1: plain boxes from shared/port.js, to try the routes; models come later.
import * as THREE from 'three';
import { MAP_BOXES, MAP_HALF } from '/shared/port.js';
import * as T from './textures.js';
import { plainSky, plainBoxes } from './plain_map.js';

export const menuView = { round: 52, height: 22, at: [4, 2, 0] };
export const hides = /^(cont_|warehouse|boundary|hull)/;

const LOOK = {
  hull: { map: () => T.metalSheet('#7a4a3a'), tile: 3 },
  deck: { map: () => T.metalSheet('#6b5b50'), tile: 2 },
  step: { map: () => T.metalSheet('#8d8a80'), tile: 1 },
  crane: { map: () => T.metalSheet('#b8912c'), tile: 2 },
  bin: { map: () => T.metalSheet('#3d5a44'), tile: 1.5 },
};

export function buildWorld(scene, renderer) {
  scene.background = new THREE.Color(0xc4d6e2);
  scene.fog = new THREE.Fog(0xc4d6e2, 60, 320);
  const sun = plainSky(scene, renderer);

  const flat = (x0, z0, x1, z1, y, mat) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0, z1 - z0), mat);
    m.rotation.x = -Math.PI / 2; m.position.set((x0 + x1) / 2, y, (z0 + z1) / 2); m.receiveShadow = true; scene.add(m); return m;
  };
  const tex = T.asphalt(); tex.repeat.set(24, 24);
  flat(-MAP_HALF, -MAP_HALF, 40.4, MAP_HALF, 0, new THREE.MeshStandardMaterial({ map: tex, roughness: 0.95 }));
  flat(-600, -600, 40.4, 600, -0.03, new THREE.MeshStandardMaterial({ color: 0x55606a, roughness: 1 }));
  flat(40.4, -600, 640, 600, -1.6, new THREE.MeshStandardMaterial({ color: 0x3c5660, roughness: 0.25, metalness: 0.1 })); // the sea
  const quay = new THREE.Mesh(new THREE.BoxGeometry(0.4, 1.7, 1200), new THREE.MeshStandardMaterial({ color: 0x77766f, roughness: 1 }));
  quay.position.set(40.3, -0.86, 0); scene.add(quay);

  const meshes = plainBoxes(scene, MAP_BOXES.filter((b) => b[6] !== 'fence' && b[6] !== 'drum'), LOOK);
  const drum = new THREE.CylinderGeometry(0.31, 0.31, 0.9, 16), rust = new THREE.MeshStandardMaterial({ color: 0x7a4326, roughness: 0.8 });
  for (const b of MAP_BOXES) {
    const cx = (b[0] + b[3]) / 2, cz = (b[2] + b[5]) / 2;
    if (b[6] === 'drum') { const m = new THREE.Mesh(drum, rust); m.position.set(cx, b[1] + 0.45, cz); m.castShadow = m.receiveShadow = true; scene.add(m); meshes.push(m); }
    if (b[6] === 'fence') {
      const map = T.fence(); map.repeat.set((b[5] - b[2]) / 2.5, 1);
      const m = new THREE.Mesh(new THREE.PlaneGeometry(b[5] - b[2], b[4]), new THREE.MeshStandardMaterial({ map, alphaTest: 0.5, side: THREE.DoubleSide, metalness: 0.6, roughness: 0.5 }));
      m.rotation.y = -Math.PI / 2; m.position.set(cx, b[4] / 2, cz); scene.add(m);
    }
  }
  return { sun, meshes, ready: Promise.resolve(), update() {} };
}
