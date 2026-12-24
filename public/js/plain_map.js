// Maps in plain boxes, before they get models (harborWorld.js, portWorld.js): the boxes with a drawn texture per type, sky and sun.
import * as THREE from 'three';
import * as T from './textures.js';

const STYLE = {
  boundary: { map: () => T.concrete('#8c8a83'), tile: 4 },
  barrier: { map: () => T.hazard(), tile: 1.2 },
  crate: { map: () => T.wood(), tile: 2, perBox: true },
  cont_red: { map: () => T.container('#9b3a2e'), tile: 2.6 },
  cont_blue: { map: () => T.container('#2f5f8f'), tile: 2.6 },
  cont_green: { map: () => T.container('#3e7a4a'), tile: 2.6 },
  cont_orange: { map: () => T.container('#c2702a'), tile: 2.6 },
  cont_hollow: { map: () => T.container('#6e6e74'), tile: 2.6 },
  concrete: { map: () => T.concrete('#a3a198'), tile: 2 },
  warehouse: { map: () => T.metalSheet('#8b97a1'), tile: 4 },
  roof: { map: () => T.metalSheet('#5f666c'), tile: 4 },
  catwalk: { map: () => T.metalSheet('#55595d'), tile: 1.5 },
  rail: { map: () => T.hazard(), tile: 1 },
  shelf: { map: () => T.metalSheet('#3f6c8a'), tile: 1.5 },
  house_a: { map: () => T.brick('#8a4b3a'), tile: 3 },
  house_b: { map: () => T.plaster('#d6c7a8'), tile: 3 },
  bunker: { map: () => T.concrete('#7f8277'), tile: 3 },
  pole: { map: () => T.metalSheet('#55595d'), tile: 1 },
};

export function boxGeometry(list, tile, perBox) {
  const pos = [], nor = [], uv = [], idx = [];
  let v = 0;
  for (const b of list) {
    const [x0, y0, z0, x1, y1, z1] = b;
    const faces = [
      // [normal, 4 corners]
      [[1, 0, 0], [[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]]],
      [[-1, 0, 0], [[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]]],
      [[0, 1, 0], [[x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]]],
      [[0, -1, 0], [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]]],
      [[0, 0, 1], [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]]],
      [[0, 0, -1], [[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]]],
    ];
    for (const [n, cs] of faces) {
      for (const c of cs) {
        pos.push(c[0], c[1], c[2]);
        nor.push(n[0], n[1], n[2]);
        let u, w;
        if (perBox) {
          // stretch one texture over each face (crates)
          if (n[0]) { u = (c[2] - z0) / (z1 - z0); w = (c[1] - y0) / (y1 - y0); }
          else if (n[1]) { u = (c[0] - x0) / (x1 - x0); w = (c[2] - z0) / (z1 - z0); }
          else { u = (c[0] - x0) / (x1 - x0); w = (c[1] - y0) / (y1 - y0); }
        } else if (n[0]) { u = c[2] / tile; w = c[1] / tile; }
        else if (n[1]) { u = c[0] / tile; w = c[2] / tile; }
        else { u = c[0] / tile; w = c[1] / tile; }
        uv.push(u, w);
      }
      idx.push(v, v + 1, v + 2, v, v + 2, v + 3);
      v += 4;
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

// sky, clouds and light; returns the sun
export function plainSky(scene, renderer) {
  // the sky as light from all around: without it the gun in hand is black indoors (gun_finish.js)
  const round = new THREE.Scene(), pm = new THREE.PMREMGenerator(renderer);
  round.add(new THREE.Mesh(new THREE.SphereGeometry(10, 32, 16), new THREE.MeshBasicMaterial({ map: T.skyGradient(), side: THREE.BackSide })));
  scene.environment = pm.fromScene(round).texture; scene.environmentIntensity = 0.3; pm.dispose();
  // sky dome with a hazy horizon, a sun and a few clouds
  const sky = new THREE.Mesh(new THREE.SphereGeometry(400, 32, 16), new THREE.MeshBasicMaterial({ map: T.skyGradient(), side: THREE.BackSide, fog: false, depthWrite: false }));
  sky.renderOrder = -10; scene.add(sky);
  const sunDisc = new THREE.Sprite(new THREE.SpriteMaterial({ map: T.softDot('255,246,220'), fog: false, depthWrite: false, transparent: true }));
  sunDisc.position.set(60, 110, 40).normalize().multiplyScalar(390); sunDisc.scale.setScalar(70); scene.add(sunDisc);
  const cloudTex = T.cloud();
  for (let i = 0; i < 26; i++) {
    const a = (i / 26) * Math.PI * 2 + Math.random() * 0.2, r = 250 + Math.random() * 120;
    const c = new THREE.Sprite(new THREE.SpriteMaterial({ map: cloudTex, fog: false, depthWrite: false, transparent: true, opacity: 0.55 + Math.random() * 0.35 }));
    c.position.set(Math.cos(a) * r, 70 + Math.random() * 90, Math.sin(a) * r);
    c.scale.set(140 + Math.random() * 120, 50 + Math.random() * 30, 1);
    scene.add(c);
  }

  const hemi = new THREE.HemisphereLight(0xdcebf8, 0x6a6052, 1.9);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff1dc, 2.8);
  sun.position.set(60, 110, 40);
  sun.castShadow = true;
  sun.shadow.mapSize.set(4096, 4096);
  const sc = sun.shadow.camera;
  sc.left = -90; sc.right = 90; sc.top = 90; sc.bottom = -90; sc.near = 10; sc.far = 260;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.04;
  scene.add(sun);
  scene.add(sun.target);
  return sun;
}

// boxes grouped by type, one mesh per type; own: more types, or other looks for the same ones
export function plainBoxes(scene, boxes, own = {}) {
  const groups = {}, meshes = [];
  for (const b of boxes) (groups[b[6]] ||= []).push(b);
  for (const [type, list] of Object.entries(groups)) {
    const st = own[type] || STYLE[type] || STYLE.concrete;
    const map = st.map();
    map.repeat.set(1, 1);
    const mat = new THREE.MeshStandardMaterial({ map, roughness: type.startsWith('cont') || type === 'warehouse' ? 0.6 : 0.9, metalness: type.startsWith('cont') ? 0.15 : 0 });
    const mesh = new THREE.Mesh(boxGeometry(list, st.tile, st.perBox), mat);
    mesh.castShadow = true; mesh.receiveShadow = true;
    scene.add(mesh);
    meshes.push(mesh);
  }
  return meshes;
}
