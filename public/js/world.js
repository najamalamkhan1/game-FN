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
  if (MAP_V2) CUSTOM.add('boundary'); // drawn by mapv2/ground.glb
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
    const mesh = new THREE.Mesh(boxGeometry(list, st.tile, st.perBox), mat);
    mesh.castShadow = true; mesh.receiveShadow = true;
    scene.add(mesh);
    meshes.push(mesh);
  }

  return district(scene, renderer, sun, meshes, boxGeometry);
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
  const wheel = (x, z) => { const w = new THREE.Mesh(wheelGeo, tire); w.position.set(x, 0.52, z); keep(w); const r = new THREE.Mesh(rimGeo, rim); r.position.copy(w.position); keep(r); };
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
      if(z0<0&&MAP_V2){ // fuel tanker: brushed steel barrel with domed ends, walkway, ladder, hose lockers
        const steel=new THREE.MeshStandardMaterial({color:0x9da2a6,metalness:.55,roughness:.42});
        const R=1.18,y=2.28,dome=.5,body=len-2*dome;
        const barrel=new THREE.Mesh(new THREE.CylinderGeometry(R,R,body,40,1,true),steel);
        barrel.rotation.x=Math.PI/2;barrel.position.set(cx,y,cz);keep(barrel);
        for(const s of [-1,1]){
          const cap=new THREE.Mesh(new THREE.SphereGeometry(R,40,10,0,Math.PI*2,0,Math.PI/2),steel);
          cap.scale.set(1,dome/R,1);cap.rotation.x=s*Math.PI/2;cap.position.set(cx,y,cz+s*body/2);keep(cap);
          const seam=new THREE.Mesh(new THREE.TorusGeometry(R+.005,.025,6,40),dark);seam.position.set(cx,y,cz+s*body/2);keep(seam);
        }
        for(const q of [-.25,0,.25]){const r=new THREE.Mesh(new THREE.TorusGeometry(R+.005,.02,6,40),dark);r.position.set(cx,y,cz+body*q);keep(r);}
        for(const q of [-.3,0,.3]){ // manhole lids
          const lid=new THREE.Mesh(new THREE.CylinderGeometry(.26,.26,.1,20),chrome);lid.position.set(cx,y+R+.02,cz+body*q);keep(lid);
        }
        box(.62,.05,body,dark,cx,y+R+.08,cz); // walkway grating
        for(const side of [-1,1]){
          box(.05,.05,body,chrome,cx+side*.45,3.72,cz);
          for(const q of [-.45,-.15,.15,.45])box(.04,.36,.04,chrome,cx+side*.45,3.54,cz+body*q);
          const stripe=new THREE.Mesh(new THREE.CylinderGeometry(R+.006,R+.006,body,40,1,true,side>0?1.95:4.13,.2),new THREE.MeshStandardMaterial({color:0xc2391f,roughness:.5}));
          stripe.rotation.x=Math.PI/2;stripe.position.set(cx,y,cz);keep(stripe);
          box(.36,.5,1.6,dark,cx+side*.95,1.25,cz+len*.08); // hose lockers between the axles
          box(.02,.46,1.56,chrome,cx+side*1.13,1.25,cz+len*.08);
        }
        const lz=z1-1.1; // side ladder at the rear (the cab is on the -z end of these trailers)
        for(const dz of [-.22,.22])box(.045,2.5,.045,chrome,cx+1.2,2.3,lz+dz);
        for(let i=0;i<7;i++)box(.035,.035,.44,chrome,cx+1.2,1.3+i*.33,lz);
      }else if(z0<0){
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
import {addRealProps, isSolidContainer, hollowContainers} from './props.js';
