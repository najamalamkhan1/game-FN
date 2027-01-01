import * as THREE from 'three';
import { MAP_BOXES, MAP_HALF, SKY_COLOR } from '/shared/map.js';
import * as T from './textures.js';

function surface(name) {
  const t=new THREE.TextureLoader().load('/models/district/'+name+'.webp');
  t.wrapS=t.wrapT=THREE.RepeatWrapping;t.anisotropy=4;t.colorSpace=THREE.SRGBColorSpace;
  return t;
}
const STYLE = {
  bin: {map:()=>surface('worn_corrugated_iron'),tile:2.5},
  boundary: { map: () => T.concrete('#8c8a83'), tile: 4 },
  barrier: { map: () => surface('Diffuse'), tile: 1.2 },
  cont_red: { map: () => surface('rusty_painted_metal'), tile: 2.6 },
  cont_blue: { map: () => surface('worn_corrugated_iron'), tile: 2.6 },
  cont_green: { map: () => surface('worn_corrugated_iron'), tile: 2.6 },
  cont_orange: { map: () => surface('rusty_corrugated_iron'), tile: 2.6 },
  cont_hollow: { map: () => T.container('#6e6e74'), tile: 2.6 },
  concrete: { map: () => T.concrete('#a3a198'), tile: 2 },
  warehouse: { map: () => surface('worn_corrugated_iron'), tile: 4 },
  roof: { map: () => T.metalSheet('#5f666c'), tile: 4 },
  catwalk: { map: () => surface('../mapv2/tex/rust_coarse_01_diff'), tile: 1.5 }, // the containers' floors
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
  sun.shadow.bias = -0.00008;
  sun.shadow.normalBias = 0.02;
  scene.add(sun);
  scene.add(sun.target);

  // map boxes grouped by type
  const groups = {};
  const meshes = [];
  const CUSTOM = new Set(['proxy','wreck','paving','drum', 'truck_trailer', 'truck_cab', 'bin', 'barrier']);
  CUSTOM.add('boundary'); CUSTOM.add('warehouse'); CUSTOM.add('fallen'); CUSTOM.add('crate'); // drawn by mapv2/ground.glb and mapv2/hall.glb
  const modelled = new Set(hollowContainers(MAP_BOXES).flatMap((s) => s.boxes)); // v2: container model (props.js)
  for (const b of MAP_BOXES) if (!CUSTOM.has(b[6]) && !isSolidContainer(b) && !modelled.has(b)) (groups[b[6]] ||= []).push(b);
  const props = addRealProps(scene).then((root) => { lightMaterials(root); const spoil = scene.getObjectByName('decay_spoil'); if (spoil) lightMaterials(spoil); renderer.shadowMap.needsUpdate = true; }).catch((e) => console.error('props failed', e));
  for (const [type, list] of Object.entries(groups)) {
    const st = STYLE[type] || STYLE.concrete;
    const map = st.map();
    map.repeat.set(1, 1);
    const mat = new THREE.MeshStandardMaterial({ map, roughness: type.startsWith('cont') || type === 'warehouse' ? 0.6 : 0.9, metalness: type.startsWith('cont') ? 0.15 : 0 });
    if(type==='catwalk')mat.color.set(0x8f9088);
    if(type==='cont_blue')mat.color.set(0x779ab7);
    if(type==='bin')mat.color.set(0x607665);
    if(type==='cont_green')mat.color.set(0x879587);
    if(type==='cont_red')ribs(painted(mat,0x5d2a23,{rust:.55,run:.9,plates:[2.4,1.2]}),.2,.4);else if(type==='pole')painted(mat,0x4b5150,{rust:.55,run:.7});else entranceWear(mat,type); // v2: stairwell entrances weathered and rusted (metro_decay.js)
    // the station's long side walls end exactly at street level: drawn 5 cm lower, or their tops blink through the asphalt
    const drawn = list.map((b) => (b[4] === 0 && b[1] < -1 && b[5] - b[2] > 10 ? Object.assign([...b], { 4: -0.05 }) : b));
    const mesh = new THREE.Mesh(boxGeometry(drawn, st.tile, st.perBox), mat);
    mesh.castShadow = true; mesh.receiveShadow = true;
    scene.add(mesh);
    meshes.push(mesh);
  }

  const map = district(scene, renderer, sun, meshes, boxGeometry);
  map.ready = Promise.all([map.ready, props]).then(async () => { map.unseen = await unseen(scene); }); // (containers, trucks and drums belong to the map too)
  return map;
}

// ---------------- small decor (no collision): stains, tyres, cones, pallets, fence ----------------
import {district} from './district.js';
import { entranceWear } from './metro_decay.js';
import { painted, ribs } from './port_wear.js';
import {lightMaterials} from './perf.js';
import {unseen} from './unseen.js';
import {addRealProps} from './props.js';
import {isSolidContainer, hollowContainers} from './prop_kit.js';
