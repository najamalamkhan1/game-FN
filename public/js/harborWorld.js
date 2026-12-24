// How the Harbor Yard looks, for maps.js: the first draft of the game, plain boxes from shared/harbor.js. For tests only.
import * as THREE from 'three';
import { MAP_BOXES, MAP_HALF, SKY_COLOR } from '/shared/harbor.js';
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

function boxGeometry(list, tile, perBox) {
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

export const menuView = { round: 60, height: 20, at: [0, 3, 0] };
export const hides = /^(cont_|warehouse|boundary)/;

export function buildWorld(scene) {
  scene.background = new THREE.Color(SKY_COLOR);
  scene.fog = new THREE.Fog(0xc4d6e2, 120, 320);
  // sky dome with a hazy horizon, a sun and a few clouds
  const sky = new THREE.Mesh(new THREE.SphereGeometry(500, 32, 16), new THREE.MeshBasicMaterial({ map: T.skyGradient(), side: THREE.BackSide, fog: false, depthWrite: false }));
  sky.renderOrder = -10; scene.add(sky);
  const sunDisc = new THREE.Sprite(new THREE.SpriteMaterial({ map: T.softDot('255,246,220'), fog: false, depthWrite: false, transparent: true }));
  sunDisc.position.set(60, 110, 40).normalize().multiplyScalar(470); sunDisc.scale.setScalar(70); scene.add(sunDisc);
  const cloudTex = T.cloud();
  for (let i = 0; i < 26; i++) {
    const a = (i / 26) * Math.PI * 2 + Math.random() * 0.2, r = 300 + Math.random() * 200;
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

  // ground
  const gtex = T.asphalt();
  gtex.repeat.set(36, 36);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(MAP_HALF * 2 + 4, MAP_HALF * 2 + 4), new THREE.MeshStandardMaterial({ map: gtex, roughness: 0.95 }));
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);
  // outer ground (beyond walls)
  const outer = new THREE.Mesh(new THREE.PlaneGeometry(1200, 1200), new THREE.MeshStandardMaterial({ color: 0x55606a, roughness: 1 }));
  outer.rotation.x = -Math.PI / 2; outer.position.y = -0.02;
  scene.add(outer);

  // painted lines
  const lineMat = new THREE.MeshBasicMaterial({ color: 0xe8e2c8 });
  const addLine = (x, z, w, d) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), lineMat);
    m.rotation.x = -Math.PI / 2; m.position.set(x, 0.01, z); scene.add(m);
  };
  for (const s of [-1, 1]) { addLine(0, s * 52, 60, 0.25); for (let x = -27; x <= 27; x += 9) addLine(x, s * 66, 0.2, 8); }
  for (let z = -30; z <= 30; z += 6) addLine(36, z, 0.2, 3);
  const yellowMat = new THREE.MeshBasicMaterial({ color: 0xd9b20c });
  for (const [x, z, w, d] of [[-50, 0, 0.3, 30], [0, -26, 50, 0.3], [0, 26, 50, 0.3]]) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), yellowMat);
    m.rotation.x = -Math.PI / 2; m.position.set(x, 0.012, z); scene.add(m);
  }

  // map boxes grouped by type
  const groups = {};
  const meshes = [];
  const meshesFor = (m) => { m.castShadow = true; m.receiveShadow = true; scene.add(m); meshes.push(m); };
  const CUSTOM = new Set(['drum', 'truck_trailer', 'truck_cab']);
  for (const b of MAP_BOXES) if (!CUSTOM.has(b[6])) (groups[b[6]] ||= []).push(b);
  addProps(scene, meshesFor);
  addDecor(scene);
  for (const [type, list] of Object.entries(groups)) {
    const st = STYLE[type] || STYLE.concrete;
    const map = st.map();
    map.repeat.set(1, 1);
    const mat = new THREE.MeshStandardMaterial({ map, roughness: type.startsWith('cont') || type === 'warehouse' ? 0.6 : 0.9, metalness: type.startsWith('cont') ? 0.15 : 0 });
    const mesh = new THREE.Mesh(boxGeometry(list, st.tile, st.perBox), mat);
    mesh.castShadow = true; mesh.receiveShadow = true;
    scene.add(mesh);
    meshes.push(mesh);
  }

  // lamp heads on poles + warm lights inside warehouse
  const lampMat = new THREE.MeshStandardMaterial({ color: 0x333333, emissive: 0xfff3c0, emissiveIntensity: 1.5 });
  for (const b of MAP_BOXES) {
    if (b[6] !== 'pole') continue;
    const head = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.25, 0.6), lampMat);
    head.position.set((b[0] + b[3]) / 2, b[4], (b[2] + b[5]) / 2);
    scene.add(head);
  }
  const inside = new THREE.PointLight(0xffe2b0, 40, 30, 1.6);
  inside.position.set(-48, 6.5, 0); scene.add(inside);

  // distant scenery: cranes and stacks beyond the boundary
  const deco = new THREE.MeshStandardMaterial({ color: 0x7c8794, roughness: 1 });
  const craneMat = new THREE.MeshStandardMaterial({ color: 0xc9a227, roughness: 0.8 });
  const addDeco = (x, y, z, w, h, d, m = deco) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y + h / 2, z); scene.add(o); };
  for (const s of [-1, 1]) {
    addDeco(s * 40, 0, s * 100, 2, 34, 2, craneMat); addDeco(s * 40 + 8, 0, s * 100, 2, 34, 2, craneMat);
    addDeco(s * 40 + 4, 34, s * 100 - 14, 3, 2.5, 50, craneMat);
    for (let i = 0; i < 6; i++) addDeco(-80 + i * 32, 0, s * (95 + (i % 2) * 12), 18, 8 + (i % 3) * 5, 10);
  }
  for (const s of [-1, 1]) for (let i = 0; i < 5; i++) addDeco(s * (100 + (i % 2) * 15), 0, -70 + i * 35, 12, 10 + (i % 3) * 6, 20);

  return { sun, meshes, ready: Promise.resolve(), update() {} };
}

// ---------------- props drawn with real shapes (their collision is the box in shared/map.js) ----------------
function addProps(scene, keep) {
  const drumColors = ['#2f5d7c', '#8a2f26', '#3f6b3a', '#c48a1c'];
  const drumMats = drumColors.map((c) => new THREE.MeshStandardMaterial({ map: T.drum(c), roughness: 0.55, metalness: 0.35 }));
  const lid = new THREE.MeshStandardMaterial({ color: 0x4a4e52, roughness: 0.5, metalness: 0.5 });
  const drumGeo = new THREE.CylinderGeometry(0.3, 0.3, 0.9, 20, 1, true);
  const lidGeo = new THREE.CircleGeometry(0.3, 20);
  let n = 0;
  const trailerMat = new THREE.MeshStandardMaterial({ map: T.container('#c2702a'), roughness: 0.6, metalness: 0.15 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x1e2022, roughness: 0.8, metalness: 0.3 });
  const tire = new THREE.MeshStandardMaterial({ color: 0x141414, roughness: 0.95 });
  const rim = new THREE.MeshStandardMaterial({ color: 0x9a9ea2, roughness: 0.4, metalness: 0.7 });
  const glass = new THREE.MeshStandardMaterial({ color: 0x1c2a33, roughness: 0.08, metalness: 0.9 });
  const chrome = new THREE.MeshStandardMaterial({ color: 0xd0d4d8, roughness: 0.25, metalness: 0.9 });
  const cabMat = new THREE.MeshStandardMaterial({ map: T.cabPaint('#b8402f'), roughness: 0.45, metalness: 0.3 });
  const lightMat = new THREE.MeshStandardMaterial({ color: 0xfff2c0, emissive: 0xfff2c0, emissiveIntensity: 0.6 });
  const wheelGeo = new THREE.CylinderGeometry(0.52, 0.52, 0.4, 20); wheelGeo.rotateZ(Math.PI / 2);
  const rimGeo = new THREE.CylinderGeometry(0.28, 0.28, 0.42, 12); rimGeo.rotateZ(Math.PI / 2);
  const box = (w, h, d, m, x, y, z) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); keep(o); return o; };
  const wheel = (x, z) => { const w = new THREE.Mesh(wheelGeo, tire); w.position.set(x, 0.52, z); keep(w); const r = new THREE.Mesh(rimGeo, rim); r.position.copy(w.position); keep(r); };
  for (const b of MAP_BOXES) {
    const [x0, y0, z0, x1, y1, z1, t] = b;
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    if (t === 'drum') {
      const m = drumMats[n++ % drumMats.length];
      const d = new THREE.Mesh(drumGeo, m); d.position.set(cx, y0 + 0.45, cz); d.rotation.y = n * 1.7; keep(d);
      const top = new THREE.Mesh(lidGeo, lid); top.rotation.x = -Math.PI / 2; top.position.set(cx, y0 + 0.9, cz); keep(top);
    } else if (t === 'truck_trailer') {
      const len = z1 - z0;
      box(2.44, 2.6, len, trailerMat, cx, 2.4, cz);           // container
      box(1.2, 0.35, len, dark, cx, 0.95, cz);                // chassis rails
      for (const zz of [z0 + 1.2, z0 + 2.4, z1 - 2.4]) { wheel(cx - 1.0, zz); wheel(cx + 1.0, zz); }
      box(2.3, 0.5, 0.1, dark, cx, 0.6, z0 + 0.05); box(2.3, 0.5, 0.1, dark, cx, 0.6, z1 - 0.05); // bumpers
    } else if (t === 'truck_cab') {
      const front = z1 > 0 ? (Math.abs(z1) > Math.abs(z0) ? 1 : -1) : (Math.abs(z0) > Math.abs(z1) ? -1 : 1);
      const fz = front > 0 ? z1 : z0, bz = front > 0 ? z0 : z1, len = z1 - z0;
      box(2.4, 1.9, len - 0.3, cabMat, cx, 1.95, cz - front * 0.15); // cabin
      box(2.4, 0.9, len, cabMat, cx, 1.0, cz);                      // lower body / hood
      box(2.0, 0.85, 0.06, glass, cx, 2.35, fz - front * 0.32);      // windshield
      for (const s of [-1, 1]) box(0.06, 0.7, 1.0, glass, cx + s * 1.21, 2.35, cz);
      box(2.2, 0.6, 0.05, chrome, cx, 1.0, fz + front * 0.02);       // grille
      for (const s of [-1, 1]) box(0.35, 0.18, 0.05, lightMat, cx + s * 0.85, 1.25, fz + front * 0.03);
      box(2.5, 0.25, 0.25, dark, cx, 0.45, fz + front * 0.08);        // bumper
      for (const s of [-1, 1]) box(0.12, 1.4, 0.12, chrome, cx + s * 1.0, 3.0, bz + front * 0.15); // exhaust stacks
      wheel(cx - 1.0, fz - front * 0.8); wheel(cx + 1.0, fz - front * 0.8);
      wheel(cx - 1.0, bz + front * 0.6); wheel(cx + 1.0, bz + front * 0.6);
    }
  }
}

// ---------------- small decor (no collision): stains, tyres, cones, pallets, fence ----------------
function addDecor(scene) {
  const rnd = (() => { let s = 7; return () => (s = (s * 16807) % 2147483647) / 2147483647; })();
  const stainTex = T.stain();
  const puddle = new THREE.MeshStandardMaterial({ color: 0x2a3036, roughness: 0.05, metalness: 0.6, alphaMap: stainTex, transparent: true, opacity: 0.85, depthWrite: false });
  const oil = new THREE.MeshBasicMaterial({ color: 0x0c0c0c, alphaMap: stainTex, transparent: true, opacity: 0.35, depthWrite: false });
  const flat = new THREE.PlaneGeometry(1, 1);
  const free = (x, z, r) => !MAP_BOXES.some((b) => x > b[0] - r && x < b[3] + r && z > b[2] - r && z < b[5] + r && b[1] < 0.5);
  for (let i = 0; i < 70; i++) {
    const x = (rnd() - 0.5) * 140, z = (rnd() - 0.5) * 140;
    if (!free(x, z, 0.5)) continue;
    const isPuddle = i % 3 === 0;
    const m = new THREE.Mesh(flat, isPuddle ? puddle : oil);
    m.rotation.x = -Math.PI / 2; m.rotation.z = rnd() * 6;
    const s = isPuddle ? 2 + rnd() * 3 : 1 + rnd() * 2;
    m.scale.set(s, s * (0.6 + rnd() * 0.6), 1);
    m.position.set(x, 0.015 + i * 0.0001, z); m.renderOrder = 1;
    scene.add(m);
  }
  // tyre stacks along the boundary walls
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x161616, roughness: 0.9 });
  const torus = new THREE.TorusGeometry(0.38, 0.17, 10, 20); torus.rotateX(Math.PI / 2);
  for (const [x, z] of [[-72, -20], [-72, 22], [72, -34], [72, 10], [-30, -73], [34, 73], [-46, 73], [52, -73]]) {
    const n = 2 + Math.floor(rnd() * 3);
    for (let k = 0; k < n; k++) { const t = new THREE.Mesh(torus, tireMat); t.position.set(x + (rnd() - 0.5) * 0.1, 0.17 + k * 0.33, z); t.castShadow = true; scene.add(t); }
    const t2 = new THREE.Mesh(torus, tireMat); t2.position.set(x + 0.9, 0.17, z + 0.4); t2.castShadow = true; scene.add(t2);
  }
  // traffic cones on the lanes
  const coneMat = new THREE.MeshStandardMaterial({ color: 0xe0561c, roughness: 0.6 });
  const stripe = new THREE.MeshStandardMaterial({ color: 0xf2f2f2, roughness: 0.5 });
  const coneGeo = new THREE.ConeGeometry(0.18, 0.7, 14), stripeGeo = new THREE.CylinderGeometry(0.105, 0.13, 0.12, 14), baseGeo = new THREE.BoxGeometry(0.42, 0.04, 0.42);
  for (const [x, z] of [[33, -20], [33, -16], [33, -12], [-33, 18], [-33, 22], [-10, -45], [12, 45], [-26, 44], [28, -44], [46, 8]]) {
    if (!free(x, z, 0.3)) continue;
    const c = new THREE.Mesh(coneGeo, coneMat); c.position.set(x, 0.39, z); c.castShadow = true; scene.add(c);
    const s = new THREE.Mesh(stripeGeo, stripe); s.position.set(x, 0.42, z); scene.add(s);
    const b = new THREE.Mesh(baseGeo, coneMat); b.position.set(x, 0.02, z); scene.add(b);
  }
  // wooden pallets leaning on walls / lying around
  const palletMat = new THREE.MeshStandardMaterial({ map: T.wood(), roughness: 0.9 });
  for (const [x, z, r] of [[-36, -14, 0.2], [-36, 13, -0.3], [44, -38, 1.2], [44, 26, 0.4], [-65, 44, 0], [67, -44, 0.7]]) {
    if (!free(x, z, 0.6)) continue;
    for (let k = 0; k < 3; k++) {
      const p = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.14, 1.0), palletMat);
      p.position.set(x, 0.07 + k * 0.15, z); p.rotation.y = r + (rnd() - 0.5) * 0.15; p.castShadow = true; p.receiveShadow = true; scene.add(p);
    }
  }
  // chain-link fence with posts on top of the boundary walls
  const fenceTex = T.fence(); fenceTex.repeat.set(60, 1);
  const fenceMat = new THREE.MeshStandardMaterial({ map: fenceTex, alphaTest: 0.5, side: THREE.DoubleSide, metalness: 0.6, roughness: 0.5 });
  const postMat = new THREE.MeshStandardMaterial({ color: 0x6d7276, metalness: 0.6, roughness: 0.5 });
  for (const [x, z, ry] of [[0, -75, 0], [0, 75, 0], [-75, 0, Math.PI / 2], [75, 0, Math.PI / 2]]) {
    const f = new THREE.Mesh(new THREE.PlaneGeometry(150, 2), fenceMat);
    f.position.set(x, 11, z); f.rotation.y = ry; scene.add(f);
    for (let i = -75; i <= 75; i += 5) {
      const p = new THREE.Mesh(new THREE.BoxGeometry(0.08, 2.2, 0.08), postMat);
      if (ry) p.position.set(x, 11, i); else p.position.set(i, 11, z);
      scene.add(p);
    }
  }
}
