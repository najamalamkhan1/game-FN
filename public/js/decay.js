// Map v2: the abandoned look on the ground. Oil pools and splashes, crack networks and broken-out
// (spalled) concrete on the hall floor and the yard roads, oil under some drums, and crushed drums
// lying on their side, leaking. Visual only: nothing here has collision, and every fallen drum is under
// 0.5 m tall, so it never looks like cover that isn't there.
import * as THREE from 'three';
import { MAP_BOXES } from '/shared/map.js';

let seed = 7;
const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
const range = (a, b) => a + (b - a) * rnd();

// footprints of everything solid near the ground (ignores paving, the boundary, roofs and the hall walls)
const SOLID = MAP_BOXES.filter((b) => !['paving', 'boundary', 'roof', 'warehouse', 'catwalk'].includes(b[6]) && b[1] < 1.2 && b[4] > 0.05);
const blocked = (x, z, r) => SOLID.some(([x0, , z0, x1, , z1]) => x > x0 - r && x < x1 + r && z > z0 - r && z < z1 + r);
const inHall = (x, z) => x > 19.6 && x < 32.4 && Math.abs(z) < 16.7;
// yard, roads and paving east of the factory; not over the metro stairwells
const inYard = (x, z) => x > -1.5 && x < 43 && Math.abs(z) < 43 && !(x > 2.3 && x < 9.7 && Math.abs(z) > 19.7 && Math.abs(z) < 37.3) && !inHall(x, z);

function pick(zone, n, r, tries = 60) {
  const out = [];
  for (let k = 0; k < n; k++) for (let t = 0; t < tries; t++) {
    const x = range(-2, 44), z = range(-43, 43);
    if (zone(x, z) && !blocked(x, z, r)) { out.push([x, z]); break; }
  }
  return out;
}

export function addDecay(scene, gltfCache, propRoot = scene) {
  const loader = new THREE.TextureLoader();
  const atlas = (name) => {
    const t = loader.load(`/models/mapv2/decals/${name}.png`);
    t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
    return t;
  };
  const layers = { spall: [], cracks: [], oil: [] }; // [x, z, size, rotation, variant]
  const add = (kind, x, z, size) => layers[kind].push([x, z, size, rnd() * Math.PI * 2, Math.floor(rnd() * 4)]);

  // hall floor: thirty years of forklifts, leaks and frost
  for (const [x, z] of pick(inHall, 16, 0.5)) add('spall', x, z, range(1.5, 3));
  for (const [x, z] of pick(inHall, 16, 0.2)) add('cracks', x, z, range(2.5, 4.5));
  for (const [x, z] of pick(inHall, 11, 0.1)) add('oil', x, z, range(1.4, 3.2));
  // the paving over the metro tunnel: broken slabs, oil
  const strip = (x, z) => x > 4.1 && x < 7.9 && Math.abs(z) < 19.5;
  for (const [x, z] of pick(strip, 10, 0.3)) add('spall', x, z, range(1, 1.8));
  for (const [x, z] of pick(strip, 14, 0.1)) add('cracks', x, z, range(2, 3.5));
  for (const [x, z] of pick(strip, 8, 0.1)) add('oil', x, z, range(1.2, 2.4));
  // yard and roads
  for (const [x, z] of pick(inYard, 22, 0.6)) add('spall', x, z, range(0.9, 2));
  for (const [x, z] of pick(inYard, 44, 0.2)) add('cracks', x, z, range(2.5, 5));
  for (const [x, z] of pick(inYard, 26, 0.1)) add('oil', x, z, range(1.2, 3.4));
  // round the wrecked tankers on the truck lane
  for (const [x, z] of pick((x, z) => x > 30 && x < 40 && z < -18 && z > -42, 6, 0)) add('oil', x, z, range(2, 4));
  // under every other drum: it has been leaking
  let d = 0;
  for (const [x0, , z0, x1, , z1, type] of MAP_BOXES) if (type === 'drum' && d++ % 2 === 0)
    add('oil', (x0 + x1) / 2 + range(-0.4, 0.4), (z0 + z1) / 2 + range(-0.4, 0.4), range(1.3, 2.2));

  // fallen drums, crushed and leaking
  const fallen = [...pick(inHall, 5, 0.55), ...pick(inYard, 6, 0.55)];
  for (const [x, z] of fallen) add('oil', x + range(-0.5, 0.5), z + range(-0.5, 0.5), range(1.6, 2.6));

  const geo = (variant) => { // a flat quad showing one cell of the 2x2 atlas
    const g = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    const uv = g.attributes.uv, u0 = (variant % 2) / 2, v0 = 0.5 - Math.floor(variant / 2) / 2;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, u0 + uv.getX(i) / 2, v0 + uv.getY(i) / 2);
    return g;
  };
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
  ['spall', 'cracks', 'oil'].forEach((kind, layer) => {
    const mat = new THREE.MeshLambertMaterial({
      map: atlas(kind), transparent: true, depthWrite: false,
      polygonOffset: true, polygonOffsetFactor: -2 - layer, polygonOffsetUnits: -4 - 2 * layer,
    });
    if (kind === 'oil') { mat.opacity = 0.82; }
    for (let v = 0; v < 4; v++) {
      const items = layers[kind].filter((e) => e[4] === v);
      if (!items.length) continue;
      const mesh = new THREE.InstancedMesh(geo(v), mat, items.length);
      items.forEach(([x, z, s, r], i) => {
        q.setFromAxisAngle(up, r);
        m4.compose(new THREE.Vector3(x, 0.004 + layer * 0.002, z), q, new THREE.Vector3(s, 1, s));
        mesh.setMatrixAt(i, m4);
      });
      mesh.receiveShadow = true; mesh.renderOrder = 1 + layer; mesh.name = `decay_${kind}_${v}`;
      mesh.computeBoundingSphere();
      scene.add(mesh);
    }
  });

  // crushed drums on their side: faded, dirty, rust bleeding through
  const dirt = new Map(), rust = loader.load('/models/props/tanker_burnt.jpg');
  rust.colorSpace = THREE.SRGBColorSpace; rust.wrapS = rust.wrapT = THREE.RepeatWrapping; rust.repeat.set(2, 1);
  const grimy = (m) => {
    if (!dirt.has(m)) {
      const c = m.clone(); // the paint is gone: rust all over, like the wrecked cabs
      c.map = rust; c.color.set(0xa08878); c.roughness = 0.9; c.metalness = 0.25;
      c.roughnessMap = null; c.metalnessMap = null;
      dirt.set(m, c);
    }
    return dirt.get(m);
  };
  const drum = gltfCache?.Barrel_01;
  if (drum) {
    const box = drum.box, size = box.getSize(new THREE.Vector3()), c = box.getCenter(new THREE.Vector3());
    const len = 0.88, dia = 0.47; // squashed: a 0.58 m drum flattened to 0.47
    for (const [x, z] of fallen) {
      const o = drum.scene.clone(true);
      o.position.set(-c.x, -c.y, -c.z);
      const tip = new THREE.Group(); tip.add(o);
      tip.scale.set(dia / size.x, len / size.y, (dia / size.z) * 1.12);
      tip.rotation.z = Math.PI / 2;            // on its side
      const holder = new THREE.Group(); holder.add(tip);
      tip.position.y = dia / 2;
      holder.rotation.y = rnd() * Math.PI * 2;
      holder.position.set(x, 0, z);
      holder.traverse((m) => {
        if (!m.isMesh) return;
        m.castShadow = true; m.receiveShadow = true;
        m.material = grimy(m.material);
      });
      propRoot.add(holder);
    }
  }
}
