import * as THREE from 'three';
import { MAP_BOXES, MAP_HALF, SKY_COLOR } from '/shared/map.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import * as T from './textures.js';

function surface(name) {
  const t=new THREE.TextureLoader().load('/models/district/'+name+'.jpg');
  t.wrapS=t.wrapT=THREE.RepeatWrapping;t.anisotropy=4;t.colorSpace=THREE.SRGBColorSpace;
  return t;
}
const STYLE = {
  bin: {map:()=>surface('worn_corrugated_iron'),tile:2.5},
  boundary: { map: () => T.concrete('#8c8a83'), tile: 4 },
  barrier: { map: () => surface('Diffuse'), tile: 1.2 },
  crate: { map: () => T.wood(), tile: 2, perBox: true },
  cont_red: { map: () => surface('rusty_painted_metal'), tile: 2.6 },
  cont_blue: { map: () => surface('worn_corrugated_iron'), tile: 2.6 },
  cont_green: { map: () => surface('worn_corrugated_iron'), tile: 2.6 },
  cont_orange: { map: () => surface('rusty_corrugated_iron'), tile: 2.6 },
  cont_hollow: { map: () => T.container('#6e6e74'), tile: 2.6 },
  concrete: { map: () => T.concrete('#a3a198'), tile: 2 },
  warehouse: { map: () => surface('worn_corrugated_iron'), tile: 4 },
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

export function buildWorld(scene, renderer) {
  scene.background = new THREE.Color(SKY_COLOR);
  scene.fog = new THREE.Fog(0xc4d6e2, 54, 160);
  const hemi = new THREE.HemisphereLight(0xdcebf8, 0x978574, 1.12);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff1dc, 2.8);
  sun.position.set(60, 86, 42);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  const sc = sun.shadow.camera;
  sc.left = -65; sc.right = 65; sc.top = 65; sc.bottom = -65; sc.near = 10; sc.far = 260;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.04;
  scene.add(sun);
  scene.add(sun.target);

  // map boxes grouped by type
  const groups = {};
  const meshes = [];
  const meshesFor = (m) => { m.castShadow = true; m.receiveShadow = true; scene.add(m); meshes.push(m); };
  const CUSTOM = new Set(['proxy','wreck','paving','drum', 'truck_trailer', 'truck_cab', 'bin', 'barrier']);
  if (MAP_V2) { CUSTOM.add('boundary'); CUSTOM.add('warehouse'); } // drawn by mapv2/ground.glb and mapv2/hall.glb
  const modelled = new Set(MAP_V2 ? hollowContainers().flatMap((s) => s.boxes) : []); // v2: container model (props.js)
  for (const b of MAP_BOXES) if (!CUSTOM.has(b[6]) && !isSolidContainer(b) && !modelled.has(b)) (groups[b[6]] ||= []).push(b);
  addRealProps(scene).then(() => { renderer.shadowMap.needsUpdate = true; }).catch((e) => console.error('props failed', e));
  const batches=new Map();
  addProps(scene,m=>{
    m.updateMatrix();
    if(!batches.has(m.material))batches.set(m.material,[]);
    batches.get(m.material).push(m.geometry.clone().applyMatrix4(m.matrix));
  });
  for(const [material,parts] of batches)meshesFor(new THREE.Mesh(mergeGeometries(parts),material));
  
  for (const [type, list] of Object.entries(groups)) {
    const st = STYLE[type] || STYLE.concrete;
    const map = st.map();
    map.repeat.set(1, 1);
    const mat = new THREE.MeshStandardMaterial({ map, roughness: type.startsWith('cont') || type === 'warehouse' ? 0.6 : 0.9, metalness: type.startsWith('cont') ? 0.15 : 0 });
    if(type==='cont_blue')mat.color.set(0x779ab7);
    if(type==='bin')mat.color.set(0x607665);
    if(type==='cont_green')mat.color.set(0x879587);
    if(type==='crate')mat.color.set(0xc2b7a8);
    if(MAP_V2)entranceWear(mat,type); // v2: stairwell entrances weathered and rusted (metro_decay.js)
    const mesh = new THREE.Mesh(boxGeometry(list, st.tile, st.perBox), mat);
    mesh.castShadow = true; mesh.receiveShadow = true;
    scene.add(mesh);
    meshes.push(mesh);
  }

  return district(scene, renderer, sun, meshes, boxGeometry);
}

// ---------------- v2: burnt-out fuel tanker (battlefield wreck) ----------------
// Everything stays inside the trailer's collision box [cx±1.25, 0..3.7, z0..z1]; the cab is on the z0 end.
function wreckedTanker(keep, cx, z0, z1, seed) {
  let s = (seed * 977 + 13) >>> 0;
  const rnd = () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const nz = (a, b, c) => Math.sin(a * 3.1 + b * 1.7 + seed) * Math.sin(b * 2.3 - c * 2.9 + 1.3 * seed) + 0.5 * Math.sin(a * 7.3 - c * 5.1 + b * 4.4);
  const len = z1 - z0, cz = (z0 + z1) / 2, R = 1.18, Y = 2.28, dome = 0.5, body = len - 2 * dome;
  const tex = (name, u, v) => { // crops of Poly Haven's metal_trash_can rust texture (CC0)
    const t = new THREE.TextureLoader().load(`/models/props/${name}.jpg`);
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; t.colorSpace = THREE.SRGBColorSpace; t.repeat.set(u, v); return t;
  };
  const rustV = new THREE.MeshStandardMaterial({ map: tex('tanker_rust', 3, 2), roughness: 0.8, metalness: 0.35, vertexColors: true, side: THREE.DoubleSide });
  const rust = new THREE.MeshStandardMaterial({ map: tex('tanker_burnt', 1, 1), roughness: 0.9, metalness: 0.3 });
  const iron = new THREE.MeshStandardMaterial({ map: tex('tanker_burnt', 1, 2), color: 0x9a8a80, roughness: 0.92, metalness: 0.25 });
  const soot = new THREE.MeshStandardMaterial({ color: 0x14110e, roughness: 1, side: THREE.BackSide });
  const rubber = new THREE.MeshStandardMaterial({ color: 0x171615, roughness: 0.97 });
  const paint = new THREE.MeshStandardMaterial({ color: 0x48231b, roughness: 0.95 });
  const put = (g, m, x, y, z, rx = 0, ry = 0, rz = 0) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.rotation.set(rx, ry, rz); keep(o); return o; };
  const bx = (w, h, d, m, x, y, z, rx, ry, rz) => put(new THREE.BoxGeometry(w, h, d), m, x, y, z, rx, ry, rz);
  // burn colour per vertex: black around the blast, brown streaks elsewhere
  const paintBurn = (g, burnAt) => {
    const p = g.attributes.position, col = new Float32Array(p.count * 3), v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      const b = Math.min(1, burnAt(v)), k = (1 - 0.85 * b) * (0.85 + 0.15 * nz(v.x * 2, v.y * 2, v.z * 2));
      col.set([k, k * (1 - 0.1 * b), k * (1 - 0.18 * b)], i * 3);
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  };

  // barrel: dents everywhere, front quarter crushed and blown open (cylinder axis = local y, front = -y)
  const g = new THREE.CylinderGeometry(R, R, body, 64, 24, true);
  const dents = Array.from({ length: 6 }, () => ({ th: rnd() * Math.PI * 2, t: 0.3 + rnd() * 0.65, r: 0.25 + rnd() * 0.35, d: 0.05 + rnd() * 0.11 }));
  const hole = { th: Math.PI * 0.78, t: 0.13, a: 0.95, b: 1.25 }; // centre angle (pi = top), along, half-sizes in m
  const holeDist = (th, t, x, y, z) => {
    const dth = Math.atan2(Math.sin(th - hole.th), Math.cos(th - hole.th)) * R / hole.a, dt = (t - hole.t) * body / hole.b;
    return Math.hypot(dth, dt) - (1 + 0.28 * nz(x * 4, y * 4, z * 4)); // < 0 inside the jagged hole
  };
  const p = g.attributes.position, v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const th = Math.atan2(v.x, v.z), t = (v.y + body / 2) / body;
    let dr = -0.025 * (1 + nz(v.x, v.y, v.z));
    for (const d of dents) {
      const a = Math.atan2(Math.sin(th - d.th), Math.cos(th - d.th)) * R, l = (t - d.t) * body;
      dr -= d.d * Math.exp(-(a * a + l * l) / (d.r * d.r));
    }
    if (t < 0.28) dr -= 0.32 * ((0.28 - t) / 0.28) ** 1.5 * (0.6 + 0.4 * nz(v.x * 3, v.y, v.z * 3)); // crushed nose
    const hd = holeDist(th, t, v.x, v.y, v.z);
    if (hd >= 0 && hd < 0.45) dr += 0.22 * (1 - hd / 0.45) * (0.7 + 0.3 * nz(v.x * 9, v.y * 9, v.z)); // petals peeled outward
    const k = (R + Math.max(-0.4, Math.min(0.06, dr))) / R; // stays inside the 1.25 m half width
    p.setXYZ(i, v.x * k, v.y, v.z * k);
  }
  const keepTris = [], idx = g.index.array;
  for (let t = 0; t < idx.length; t += 3) {
    const c = new THREE.Vector3();
    for (let j = 0; j < 3; j++) c.add(v.fromBufferAttribute(p, idx[t + j]));
    c.multiplyScalar(1 / 3);
    if (holeDist(Math.atan2(c.x, c.z), (c.y + body / 2) / body, c.x, c.y, c.z) < 0) continue;
    keepTris.push(idx[t], idx[t + 1], idx[t + 2]);
  }
  g.setIndex(keepTris); g.computeVertexNormals();
  paintBurn(g, (q) => { const t = (q.y + body / 2) / body; return Math.max(0, 1.3 - 0.75 * Math.max(0, holeDist(Math.atan2(q.x, q.z), t, q.x, q.y, q.z))) + Math.max(0, 0.5 - t) * 0.8; });
  put(g, rustV, cx, Y, cz, Math.PI / 2);
  put(new THREE.CylinderGeometry(R - 0.05, R - 0.05, body * 0.4, 32, 1, true), soot, cx, Y, z0 + dome + body * 0.2, Math.PI / 2); // charred inside

  // end caps: the front one caved in, the rear one dented
  for (const sgn of [-1, 1]) {
    const cap = new THREE.SphereGeometry(R, 48, 12, 0, Math.PI * 2, 0, Math.PI / 2), cp = cap.attributes.position;
    for (let i = 0; i < cp.count; i++) {
      v.fromBufferAttribute(cp, i);
      const rim = Math.hypot(v.x, v.z) / R;
      let y = v.y * dome / R;
      if (sgn < 0) { y = y * 0.35 - 0.12 * (1 - rim) * (1 + nz(v.x * 3, 0, v.z * 3)); const k = 0.73 + 0.06 * nz(v.x * 5, 1, v.z * 5); v.x *= rim > 0.97 ? 0.73 : k; v.z *= rim > 0.97 ? 0.73 : k; }
      else y -= 0.05 * (1 + nz(v.x * 2, 2, v.z * 2));
      cp.setXYZ(i, v.x, y, v.z);
    }
    cap.computeVertexNormals();
    paintBurn(cap, () => (sgn < 0 ? 1 : 0.2));
    put(cap, rustV, cx, Y, cz + sgn * body / 2, sgn * Math.PI / 2);
  }
  for (const q of [0, 0.25, 0.5]) put(new THREE.TorusGeometry(R - 0.005 - (q > 0 ? 0 : 0.03), 0.024, 6, 48), iron, cx, Y, cz + body * q - (q === 0.5 ? 0.01 : 0));
  // manhole lids: one blown off and lying on the walkway
  put(new THREE.CylinderGeometry(0.26, 0.26, 0.1, 20), rust, cx, Y + R, cz + body * 0.3);
  put(new THREE.CylinderGeometry(0.26, 0.26, 0.1, 20), rust, cx, Y + R - 0.02, cz);
  put(new THREE.CylinderGeometry(0.26, 0.26, 0.05, 20), rust, cx + 0.28, Y + R + 0.12, cz - body * 0.05, 0.25, 0, 0.6);
  // walkway: rear part still on, front part hanging off the side
  bx(0.62, 0.05, body * 0.62, iron, cx, Y + R + 0.07, cz + body * 0.19);
  bx(0.62, 0.05, 1.6, iron, cx - 0.62, Y + R - 0.32, z0 + dome + body * 0.3, 0.12, 0, 0.95);
  for (const side of [-1, 1]) {
    bx(0.05, 0.05, body * 0.6, rust, cx + side * 0.45, 3.66, cz + body * 0.2);
    for (const q of [0.15, 0.45]) bx(0.04, 0.3, 0.04, rust, cx + side * 0.45, 3.52, cz + body * q);
    bx(0.05, 0.05, 1.5, rust, cx + side * 0.5, 3.38, cz - body * 0.17, 0.32, 0, side * 0.2); // bent end of the rail
    // faded red stripe, only where the paint survived
    put(new THREE.CylinderGeometry(R + 0.004, R + 0.004, body * 0.42, 40, 1, true, side > 0 ? 1.95 : 4.13, 0.17), paint, cx, Y, cz + body * 0.27, Math.PI / 2);
    // hose lockers: one door torn open
    bx(0.36, 0.5, 1.6, iron, cx + side * 0.95, 1.25, cz + len * 0.08);
    if (side > 0) bx(0.02, 0.46, 1.56, rust, cx + 1.2, 1.12, cz + len * 0.08, 0, 0, -0.9);
    else bx(0.02, 0.46, 1.56, rust, cx - 1.13, 1.25, cz + len * 0.08);
  }
  // rear ladder, bottom rungs missing
  const lz = z1 - 1.1;
  for (const dz of [-0.22, 0.22]) bx(0.045, 2.5, 0.045, rust, cx + 1.2, 2.3, lz + dz);
  for (let i = 2; i < 7; i++) bx(0.035, 0.035, 0.44, rust, cx + 1.2, 1.3 + i * 0.33, lz);

  // chassis, bent rear bumper, landing legs
  bx(1.2, 0.35, len, iron, cx, 0.95, cz);
  bx(2.3, 0.45, 0.1, iron, cx, 0.52, z1 - 0.08, 0.1, 0, 0.14);
  for (const dx of [-0.5, 0.5]) bx(0.14, 0.8, 0.14, iron, cx + dx, 0.45, z0 + 1.6);
  // wheels: flat, shredded or gone
  const flat = new THREE.CylinderGeometry(0.52, 0.52, 0.38, 30); flat.rotateZ(Math.PI / 2);
  const fp = flat.attributes.position;
  for (let i = 0; i < fp.count; i++) { v.fromBufferAttribute(fp, i); if (v.y < -0.2) { v.y = -0.2 - (v.y + 0.2) * 0.35; v.x *= 1.18; } fp.setXYZ(i, v.x, v.y, v.z); }
  flat.computeVertexNormals();
  const rim = new THREE.CylinderGeometry(0.28, 0.28, 0.4, 20); rim.rotateZ(Math.PI / 2);
  let w = 0;
  for (const zz of [z0 + 1.2, z0 + 2.4, z1 - 2.4]) for (const sx of [-1, 1]) {
    const x = cx + sx * 1.0, kind = (w++ + seed) % 3;
    if (kind === 0) { put(rim, rust, x, 0.29, zz, 0, 0, sx * 0.08); bx(0.3, 0.06, 0.5, rubber, x + sx * 0.05, 0.03, zz + 0.55, 0, 0.6, 0); } // tyre gone, rim on the ground
    else { put(flat, rubber, x, 0.41, zz); put(rim, rust, x, 0.41, zz); }
  }
  // torn plates and chunks under the blown nose (all knee-high or flat)
  for (let i = 0; i < 4; i++) bx(0.5 + rnd() * 0.5, 0.025, 0.3 + rnd() * 0.4, rust, cx + (rnd() - 0.5) * 1.8, 0.02 + i * 0.01, z0 + 0.4 + rnd() * 1.4, (rnd() - 0.5) * 0.3, rnd() * 3, (rnd() - 0.5) * 0.3);
}

// ---------------- props drawn with real shapes (their collision is the box in shared/map.js) ----------------
function addProps(scene, keep) {
  const drumColors = ['#2f5d7c', '#8a2f26', '#3f6b3a', '#c48a1c'];
  const drumMats = drumColors.map((c) => new THREE.MeshStandardMaterial({ map: T.drum(c), roughness: 0.55, metalness: 0.35 }));
  const lid = new THREE.MeshStandardMaterial({ color: 0x4a4e52, roughness: 0.5, metalness: 0.5 });
  const drumGeo = new THREE.CylinderGeometry(0.3, 0.3, 0.9, 20, 1, true);
  const lidGeo = new THREE.CircleGeometry(0.3, 20);
  let n = 0;
  const trailerMat = new THREE.MeshStandardMaterial({ map: surface('rusty_corrugated_iron'), roughness: 0.6, metalness: 0.15 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x1e2022, roughness: 0.8, metalness: 0.3 });
  const tire = new THREE.MeshStandardMaterial({ color: 0x141414, roughness: 0.95 });
  const rim = new THREE.MeshStandardMaterial({ color: 0x9a9ea2, roughness: 0.4, metalness: 0.7 });
  const glass = new THREE.MeshStandardMaterial({ color: 0x1c2a33, roughness: 0.08, metalness: 0.9 });
  const chrome = new THREE.MeshStandardMaterial({ color: 0xd0d4d8, roughness: 0.25, metalness: 0.9 });
  const cabMat = new THREE.MeshStandardMaterial({ map: surface('rusty_painted_metal'), roughness: 0.45, metalness: 0.3 });
  const lightMat = new THREE.MeshStandardMaterial({ color: 0xfff2c0, emissive: 0xfff2c0, emissiveIntensity: 0.6 });
  const wheelGeo = new THREE.CylinderGeometry(0.52, 0.52, 0.4, 32); wheelGeo.rotateZ(Math.PI / 2);
  const rimGeo = new THREE.CylinderGeometry(0.28, 0.28, 0.43, 24); rimGeo.rotateZ(Math.PI / 2);
  const box = (w, h, d, m, x, y, z) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); keep(o); return o; };
  if (MAP_V2) { rim.color.setHex(0x3a2a20); rim.roughness = 0.95; rim.metalness = 0.1; tire.color.setHex(0x1b1a19); } // v2: rims rusted dark, rubber perished // v2: rims rusted, rubber perished
  const wheel = (x, z) => { // v2: the tyres on the -x side are flat, sagging on the ground
    const flat = MAP_V2 && x < wheelSide; const w = new THREE.Mesh(wheelGeo, tire); w.position.set(x, flat ? 0.43 : 0.52, z);
    if (flat) w.scale.set(1.08, 0.83, 1); keep(w);
    const r = new THREE.Mesh(rimGeo, rim); r.position.copy(w.position); if (flat) r.position.y += 0.03; keep(r); };
  let wheelSide = 0;
  for (const b of MAP_BOXES) {
    const [x0, y0, z0, x1, y1, z1, t] = b;
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    if (t === 'drum' || t === 'truck_cab') {
      continue; // real models: props.js
    } else if (t === 'drum_old') {
      const m = drumMats[n++ % drumMats.length];
      const d = new THREE.Mesh(drumGeo, m); d.position.set(cx, y0 + 0.45, cz); d.rotation.y = n * 1.7; keep(d);
      const top = new THREE.Mesh(lidGeo, lid); top.rotation.x = -Math.PI / 2; top.position.set(cx, y0 + 0.9, cz); keep(top);
    } else if (t === 'truck_trailer') {
      const len = z1 - z0;
      if(z0<0&&MAP_V2){ wreckedTanker(keep,cx,z0,z1,n++);continue; }
      else if(z0<0){
        const tankMat=trailerMat.clone();tankMat.map=surface('worn_corrugated_iron');
        tankMat.color.setHex(0xb5997d);
        const tank=(radius,length,offset,mat)=>{
          const o=new THREE.Mesh(new THREE.CylinderGeometry(radius,radius,length,32),mat);
          o.rotation.x=Math.PI/2;o.position.set(cx,2.28,cz+offset);keep(o);
        };
        tank(1.18,len,0,tankMat);
        for(const q of [-.46,-.25,0,.25,.46])tank(1.205,.095,len*q,dark);
        for(const side of [-1,1]){
          box(.075,.075,len,chrome,cx+side*.45,3.64,cz);
          for(const q of [-.44,0,.44])box(.07,.55,.07,chrome,cx+side*.45,3.38,cz+len*q);
        }
        box(.7,.18,.68,dark,cx,3.48,cz);
      }                                                  // box container: real model in props.js
      wheelSide = cx;
      box(1.2, 0.35, len, dark, cx, 0.95, cz);                // chassis rails
      for (const zz of [z0 + 1.2, z0 + 2.4, z1 - 2.4]) { wheel(cx - 1.0, zz); wheel(cx + 1.0, zz); }
      box(2.3, 0.5, 0.1, dark, cx, 0.6, z0 + 0.05); box(2.3, 0.5, 0.1, dark, cx, 0.6, z1 - 0.05); // bumpers
    } else if (t === 'truck_cab') {
      const front = z1 > 0 ? (Math.abs(z1) > Math.abs(z0) ? 1 : -1) : (Math.abs(z0) > Math.abs(z1) ? -1 : 1);
      const fz = front > 0 ? z1 : z0, bz = front > 0 ? z0 : z1, len = z1 - z0;
      box(2.4, 1.9, len - 0.3, cabMat, cx, 1.95, cz - front * 0.15); // cabin
      box(2.36, 0.9, len-.04, cabMat, cx, 1.0, cz);                      // lower body / hood
      box(2.15,.78,.05,glass,cx,2.33,fz-front*.285);
      box(.065,.82,.07,dark,cx,2.33,fz-front*.27);
      box(2.46,.09,len-.2,cabMat,cx,2.94,cz-front*.15);
      for(const side of [-1,1]){
        box(.12,.37,.22,dark,cx+side*1.37,2.3,fz-front*.6);
        box(.38,.055,.06,chrome,cx+side*1.23,2.44,fz-front*.6);
        box(.075,.075,.3,chrome,cx+side*1.22,1.76,cz-front*.46);
        box(.31,.1,len*.47,dark,cx+side*1.12,.65,cz);
      }
      for(let i=0;i<6;i++)box(1.5,.052,.08,dark,cx,.87+i*.116,fz+front*.085);      // windshield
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
import {district, MAP_V2} from './district.js';
import { entranceWear } from './metro_decay.js';
import {addRealProps, isSolidContainer, hollowContainers} from './props.js';
