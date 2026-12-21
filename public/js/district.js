import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {MeshoptDecoder} from 'three/addons/libs/meshopt_decoder.module.js';
import {MAP_BOXES} from '/shared/map.js';

import {RGBELoader} from 'three/addons/loaders/RGBELoader.js';
import {addEquipment} from './yard.js';
import { brokenStep, stairDecay, stationDecay, entranceWear } from './metro_decay.js';
import { factoryV2, factoryDressing, factoryGapFill } from './factory_v2.js';
import { raiseWall, cityDamage } from './outskirts_v2.js';
import { WALL_EXTRA } from './decay.js';
const base='/models/district/';
// Map v2 (realistic rebuild, docs/map-v2) is the default; ?map=v1 shows the old map. Collision is the same in both.
export const MAP_V2=new URLSearchParams(location.search).get('map')!=='v1';
export const MAP_NAME=MAP_V2?'Abandoned Factory':'Industrial District'; // shown in the menu and the HUD
export function district(scene,renderer,sun,meshes,boxGeometry){
  const loader=new THREE.TextureLoader();
  function tile(file){
    const t=loader.load(base+file+'.jpg');
    t.wrapS=t.wrapT=THREE.RepeatWrapping;t.anisotropy=4;
    return t;
  }
  const map=tile('Diffuse');map.colorSpace=THREE.SRGBColorSpace;
  const pavement=new THREE.MeshStandardMaterial({map,color:0x9a9692,/* tint the beige mock ground towards the factory asphalt so the seams blend */normalMap:tile('nor_gl'),normalScale:new THREE.Vector2(.65,.65),roughnessMap:tile('Rough')});
  function batch(list,material,tile=1){
    const m=new THREE.Mesh(boxGeometry(list,tile),material);
    m.castShadow=m.receiveShadow=true;scene.add(m);meshes.push(m);return m;
  }
  if(!MAP_V2)batch(MAP_BOXES.filter(b=>b[6]==='paving'),pavement,6);
  const parts=new Map();
  function detail(color,x,y,z,w,h,d){
    if(!parts.has(color))parts.set(color,[]);
    parts.get(color).push([x-w/2,y-h/2,z-d/2,x+w/2,y+h/2,z+d/2]);
  }
  const steel=0x414344, yellow=0xc69537;
  for(const b of MAP_BOXES){
    const [x,y,z,X,Y,Z,type]=b;
    if(type.startsWith('cont_') && y===0 && X-x>1 && Z-z>1){
      for(const xx of [x,X])for(const zz of [z,Z])detail(steel,xx,1.33,zz,.11,2.7,.11);
      for(const h of [.08,2.58]){
        for(const xx of [x,X])detail(steel,xx,h,(z+Z)/2,.1,.11,Z-z);
        for(const zz of [z,Z])detail(steel,(x+X)/2,h,zz,X-x,.11,.1);
      }
      for(const k of [.18,.42,.58,.82]){
        if(X-x>Z-z)detail(0x90918a,X+.04,1.32,z+k*(Z-z),.06,2.4,.055);
        else detail(0x90918a,x+k*(X-x),1.32,Z+.04,.055,2.4,.06);
      }
    }
    if(type==='barrier'&&!MAP_V2){ // v2: the concrete barrier model stands on the ground by itself
      detail(0x74716a,(x+X)/2,.14,(z+Z)/2,X-x+.08,.28,Z-z+.35);
      for(const f of [.2,.8])detail(0x363433,x+(X-x)*f,Y+.025,(z+Z)/2,.14,.055,.13);
    }
    if(type==='bin'){
      detail(0x29302e,x+1.32,1.49,z+.75,2.76,.1,1.61);
      for(let i=0;i<9;i++)detail(0x454941,x+.13+i*.295,1.56,z+.75,.06,.06,1.43);
      for(const a of [x+.15,X-.15])detail(0x43443c,a,.7,z-.04,.11,1.38,.09);
      detail(0xa39875,x+.6,1.04,z-.015,.61,.38,.035);
    }
    if(type==='crate'){
      for(const a of [x+.07,X-.07])for(const b of [z-.025,Z+.025])detail(0x574734,a,Y/2,b,.11,Y,.05);
      for(const h of [.08,Y-.08]){
        for(const a of [x-.026,X+.026])detail(0x685440,a,h,(Z+z)/2,.055,.14,Z-z);
        for(const b of [z-.045,Z+.045])detail(0x685440,(X+x)/2,h,b,X-x,.14,.065);
      }
    }
  }
  for(const s of [-1,1]){
    for(let j=0;j<20;j++)if(!(MAP_V2&&(brokenStep(s,j)||(j*3+(s>0?1:2))%4!==0)))detail(MAP_V2?0x2e251d:yellow,6,-4.742+j*.25,s*(22.05+.5*j),3.98,.016,.08); // v2: the nosing strips rusted black, most torn off
    for(const x of [3.9,8.1])for(let j=0;j<5;j++)detail(steel,x,2.82,s*(22.2+2.4*j),.2,.38,.1);
    for(const z of [21.9,32.15])detail(0x832c22,6,2.79,z*s,4.8,.5,.2);
    if(!MAP_V2)for(const z of [18,23,28,33])detail(yellow,13,.009,z*s,.13,.014,2.6);
    if(!MAP_V2)for(let i=-42;i<=42;i+=6){ // v2: wall pilasters and markings are in mapv2/ground.glb
      detail(steel,i,2.65,45.64*s,.24,5.3,.25);
      detail(steel,45.64*s,2.65,i,.25,5.3,.24);
      detail(0xa79c79,i,.008,s*39,3.4,.012,.14);
    }
    if(!MAP_V2){ // v2: the hall's walls, columns and rails are mapv2/hall.glb
      for(const z of [-16,16])detail(steel,26,7.9,z,15,.32,.42);
      for(let z=-16;z<=16;z+=4)detail(steel,26+7.18*s,4,z,.32,8.2,.34);
      for(let j=0;j<3;j++)detail(steel,26+7.17*s,1+j*2.8,0,.16,.2,34);
    }
  }
  // Repeated pallet stacks and timber slats, batched by finish.
  if(!MAP_V2)for(const [x,z] of [[-3,4],[12,6],[16,-18],[20,26],[-10,29],[38,-12],[-32,6],[2,16]]){ // v2: pallet.glb (props.js)
    for(let j=0;j<3;j++){
      for(const dx of [-.54,0,.54])detail(0x69472c,x+dx,.075+j*.16,z,.12,.12,1.08);
      for(let k=0;k<6;k++)detail(0x98734a,x,.14+j*.16,z-.47+.19*k,1.28,.04,.16);
    }
  }
  if(!MAP_V2)for(const b of MAP_BOXES.filter(b=>b[6]==='barrier')){ // v2: no reflector strips (they hung in the air beside the model)
    for(const z of [b[2]-.01,b[5]+.01])for(let x=b[0]+.4;x<b[3];x+=1.1)
      detail(0xae7b27,x,.85,z,.55,.14,.03);
  }
  if(MAP_V2)stairDecay(scene);
  const WORN={[0x832c22]:'cont_red',[0xae7b27]:'rail',[steel]:'pole',[0x574734]:'crate',[0x685440]:'crate'}; // crate battens weathered like the crates // v2: canopy boards, barrier reflectors, steel rusted
  for(const [color,boxes] of parts){
    const mat=new THREE.MeshStandardMaterial({color,roughness:.78});
    if(MAP_V2&&WORN[color])entranceWear(mat,WORN[color]);
    batch(boxes,mat);
  }
  addEquipment(scene);
  if(!MAP_V2)backdrop(scene);
  const sky=loader.load(base+'sky.jpg');
  sky.colorSpace=THREE.SRGBColorSpace;
  scene.add(new THREE.Mesh(new THREE.SphereGeometry(450,48,32),new THREE.MeshBasicMaterial({map:sky,color:MAP_V2?0xd9d5ca:0xffffff,side:THREE.BackSide,fog:false,toneMapped:false,depthWrite:false})));
  if(MAP_V2){ // one mood for the whole map: smoke and dust in the air, a warmer, tired sun, the sky a little washed out
    scene.fog.color.set(0xb7b3a7);scene.fog.near=42;scene.fog.far=150;
    sun.color.set(0xffe4c4);sun.intensity*=.94;
    scene.traverse(o=>{if(o.isHemisphereLight){o.color.set(0xd6dbe0);o.groundColor.set(0x8a7c68);}});
  }
  const gltf=new GLTFLoader();
  gltf.setMeshoptDecoder(MeshoptDecoder); // the district models ship meshopt-compressed
  const lighting=new RGBELoader().loadAsync(base+'yard.hdr').then(tex=>{
    tex.mapping=THREE.EquirectangularReflectionMapping;
    scene.environment=tex;
    scene.environmentIntensity=.55;
  });
  let station;
  const outside=[];
  const FACTORY_WEST=-43.3; // the factory's west face; between it and the perimeter wall runs a path
  async function load(name,x,y,z,scale){
    const {scene:root}=await gltf.loadAsync(base+name+'.glb');
    root.position.set(x,y,z);root.scale.setScalar(scale);
    root.traverse(m=>{
      if(!m.isMesh){if(m.isLine)m.visible=false;return;}
      m.castShadow=m.receiveShadow=name!=='metro';
      if(name==='metro'){
        const src=m.material;
        m.material=new THREE.MeshBasicMaterial({name:src.name,map:src.map,color:src.color,side:THREE.DoubleSide,transparent:src.transparent,opacity:src.opacity});
      }else {
        const mat=m.material;
        if(mat.map)mat.map.anisotropy=4;
        if(name==='factory'||name==='hall'){
          mat.polygonOffset=true;mat.polygonOffsetFactor=-1;mat.polygonOffsetUnits=-2;
        }
        mat.metalness=.08;mat.roughness=.82;
        mat.color.setScalar(name==='factory'?1.28:1.18);
        if(MAP_V2&&name==='hall'&&mat.name==='Material.001'){ // v2: the sloped roof soffits were cracked rock, now the wall cladding
          const t=loader.load('/models/mapv2/hall_cladding.jpg');t.wrapS=t.wrapT=THREE.RepeatWrapping;t.colorSpace=THREE.SRGBColorSpace;
          t.repeat.set(6,3);t.anisotropy=4;mat.map=t;mat.color.setScalar(.95);
        }
        if(mat.map && !mat.transparent && !mat.emissiveMap){
          m.material=new THREE.MeshLambertMaterial({name:mat.name,map:mat.map,color:mat.color,side:mat.side,
            alphaTest:mat.alphaTest,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-2});
        }
      }
    });
    scene.add(root);root.updateMatrixWorld(true);
    if(MAP_V2&&name==='factory'){const {gapTop}=factoryV2(root,FACTORY_WEST);factoryGapFill(scene,gapTop);factoryDressing(scene);} // v2: clipped where it overlaps, battle-worn outside
    if(name==='metro'){station=root;if(MAP_V2)stationDecay(root);}else outside.push(root);
    renderer.shadowMap.needsUpdate=true;
  }
  const wrecks=gltf.loadAsync('/models/props/covered_car.glb').then(({scene:car})=>{
    const bounds=new THREE.Box3().setFromObject(car,true);
    const size=bounds.getSize(new THREE.Vector3()),center=bounds.getCenter(new THREE.Vector3());
    car.position.sub(new THREE.Vector3(center.x,bounds.min.y,center.z));
    car.traverse(o=>{if(o.isMesh){o.castShadow=o.receiveShadow=true;o.material.metalness=.18;if(MAP_V2)coverWear(o.material);}});
    for(const [x,y,z,X,Y,Z,type] of MAP_BOXES){
      if(type!=='wreck')continue;
      const holder=new THREE.Group();holder.add(car.clone());
      holder.scale.set((X-x)/size.x,(Y-y)/size.y,(Z-z)/size.z);
      holder.position.set((x+X)/2,0,(z+Z)/2);
      holder.rotation.y=z<0?Math.PI:0;
      if(MAP_V2){holder.rotation.z=(x>0?1:-1)*.035;holder.rotation.x=.02;holder.position.y=-.03;} // v2: tyres gone flat, settled to one side
      outside.push(holder);scene.add(holder);
    }
    renderer.shadowMap.needsUpdate=true;
  });
  // dev-only preview of the Blender-built street: open the game with ?street and fly to x=140 (see window.__fly)
  const streetTest=new URLSearchParams(location.search).has('street')
    ? gltf.loadAsync('/models/test/street.glb').then(({scene:s})=>{s.position.set(140,0,0);s.traverse(o=>{if(o.isMesh&&o.material.map)o.material.map.anisotropy=8;});scene.add(s);}) : null;
  const v2Ground=MAP_V2 ? gltf.loadAsync('/models/mapv2/ground.glb').then(({scene:g})=>{
    g.traverse(o=>{
      if(!o.isMesh)return;
      const flat=o.name.startsWith('ground')||o.name.startsWith('markings');
      o.castShadow=!flat;o.receiveShadow=true;
      const m=o.material;
      for(const t of [m.map,m.normalMap,m.roughnessMap,m.aoMap])if(t)t.anisotropy=8;
      m.side=THREE.FrontSide;
      if(m.name==='v2_slabs')oldSlabs(m); // the paving: twenty years of dirt, moss in the joints, stains
      if(o.name.startsWith('markings')){
        Object.assign(m,{polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-4});
        if(!m.map&&m.color.r>.3){ // road paint: worn away, chipped along cracks, dirt ground in (UVs are world metres)
          const t=loader.load('/models/mapv2/decals/paintwear.png');
          t.wrapS=t.wrapT=THREE.RepeatWrapping;t.repeat.set(.25,.25);t.colorSpace=THREE.SRGBColorSpace;t.anisotropy=8;
          Object.assign(m,{map:t,transparent:true,depthWrite:false});m.color.lerp(new THREE.Color(.5,.49,.45),.35).multiplyScalar(.7); // faded, dirty
          const pos=o.geometry.attributes.position,uv=new Float32Array(pos.count*2),v=new THREE.Vector3(); // the export drops UVs of untextured parts
          o.updateWorldMatrix(true,false);
          for(let i=0;i<pos.count;i++){v.fromBufferAttribute(pos,i).applyMatrix4(o.matrixWorld);uv[2*i]=v.x;uv[2*i+1]=v.z;}
          o.geometry.setAttribute('uv',new THREE.BufferAttribute(uv,2));
        }
      }
    });
    raiseWall(g,WALL_EXTRA); // drawn taller than its 5 m collision
    scene.add(g);renderer.shadowMap.needsUpdate=true;
  }) : null;
  // v2: the hall's shell (its eight wall boxes), see docs/map-v2
  const v2Hall=MAP_V2 ? gltf.loadAsync('/models/mapv2/hall.glb').then(({scene:h})=>{
    h.traverse(o=>{
      if(!o.isMesh)return;
      o.castShadow=o.receiveShadow=true;
      const m=o.material;
      for(const t of [m.map,m.normalMap,m.roughnessMap])if(t)t.anisotropy=8;
      m.side=THREE.FrontSide;
    });
    scene.add(h);renderer.shadowMap.needsUpdate=true;
  }) : null;
  // v2: modular-kit city ring outside the wall (replaces backdrop(), see docs/map-v2)
  const v2City=MAP_V2 ? gltf.loadAsync('/models/mapv2/city.glb').then(({scene:c})=>{
    // Seen from 50 m and more: cheap Lambert shading (colour map only) and no shadow lookups,
    // which keeps the large screen area the buildings cover from costing more than the yard itself.
    const cheap=new Map();
    c.traverse(o=>{
      if(!o.isMesh)return;
      o.castShadow=!o.name.startsWith('ring_street');o.receiveShadow=false;
      o.material=[].concat(o.material).map(m=>{
        if(!cheap.has(m)){
          const glass=/glass/i.test(m.name);
          if(m.map)m.map.anisotropy=4;
          cheap.set(m,new THREE.MeshLambertMaterial({name:m.name,map:m.map,color:glass?new THREE.Color(0x5a6b78):m.color,vertexColors:m.vertexColors}));
          m.dispose();
        }
        return cheap.get(m);
      });
      if(o.material.length===1)o.material=o.material[0];
    });
    cityDamage(c); // fought over too: collapsed tops, soot, burnt-out windows
    scene.add(c);renderer.shadowMap.needsUpdate=true;
  }) : null;
  const ready=Promise.all([v2Ground,v2City,v2Hall,streetTest,wrecks,lighting,load('factory',-26,.025,0,48),load('hall',26,-.09,8.8,1.6),load('metro',4,-5,40,1)]);
  ready.catch(err=>console.error('District asset failed',err));
  function update(p){
    const tunnel=p.y<-.8 && Math.abs(p.z)<17;
    for(const root of outside)root.visible=!tunnel;
    if(station)station.visible=p.y<.4 || (Math.abs(p.x-6)<3.2 && Math.abs(p.z)>21 && Math.abs(p.z)<39);
  }
  return {sun,meshes,ready,update};
}

// ---------------- skyline beyond the boundary: textured blocks instead of bare grey boxes ----------------
function facadeTexture(base, rows, cols, seed, brick) {
  const W = 512, H = 1024;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d');
  let r = seed; const rnd = () => (r = (r * 16807) % 2147483647) / 2147483647;
  g.fillStyle = base; g.fillRect(0, 0, W, H);
  // brick or render surface with per-brick colour variation and mortar
  const bw = 16, bh = 8;
  for (let y = 0; y < H / bh; y++) for (let x = -1; x < W / bw; x++) {
    const o = (y % 2) * bw / 2, v = (rnd() - 0.5) * (brick ? 46 : 14);
    g.fillStyle = v > 0 ? `rgba(255,235,210,${v / 255})` : `rgba(0,0,0,${-v / 255})`;
    g.fillRect(x * bw + o + 1, y * bh + 1, bw - 1, bh - 1);
  }
  if (brick) { g.fillStyle = 'rgba(40,32,28,.35)'; for (let y = 0; y < H / bh; y++) g.fillRect(0, y * bh, W, 1); }
  const cw = W / cols, rh = H / rows;
  for (let y = 0; y < rows; y++) {
    g.fillStyle = 'rgba(0,0,0,.22)'; g.fillRect(0, y * rh + rh - 6, W, 5);      // floor band
    g.fillStyle = 'rgba(255,255,255,.10)'; g.fillRect(0, y * rh + rh - 11, W, 2);
    for (let x = 0; x < cols; x++) {
      const wx = x * cw + cw * 0.2, wy = y * rh + rh * 0.16, ww = cw * 0.6, wh = rh * 0.56;
      const lit = rnd() < 0.1, state = rnd();
      const gl = g.createLinearGradient(0, wy, 0, wy + wh);        // sky reflection on the glass
      if (lit) { gl.addColorStop(0, '#e8d6a0'); gl.addColorStop(1, '#b8a070'); }
      else { gl.addColorStop(0, state < 0.5 ? '#5d7684' : '#465a66'); gl.addColorStop(1, '#1d262c'); }
      g.fillStyle = '#d9d3c7'; g.fillRect(wx - 5, wy - 5, ww + 10, wh + 10);   // frame
      g.fillStyle = gl; g.fillRect(wx, wy, ww, wh);
      if (!lit && state > 0.75) { g.fillStyle = 'rgba(200,190,170,.55)'; g.fillRect(wx, wy, ww, wh * (0.3 + rnd() * 0.4)); } // curtain
      g.fillStyle = '#d9d3c7'; g.fillRect(wx + ww / 2 - 2, wy, 4, wh); g.fillRect(wx, wy + wh * 0.45, ww, 3); // mullions
      g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(wx - 8, wy + wh + 5, ww + 16, 6);   // sill + shadow
      g.fillStyle = 'rgba(0,0,0,.18)'; g.fillRect(wx - 5, wy - 5, ww + 10, 4);
    }
  }
  // rain streaks and a dirty base
  for (let i = 0; i < 90; i++) { g.fillStyle = `rgba(20,16,12,${0.04 + rnd() * 0.07})`; g.fillRect(rnd() * W, rnd() * H, 2 + rnd() * 3, 40 + rnd() * 160); }
  const grad = g.createLinearGradient(0, H * 0.75, 0, H); grad.addColorStop(0, 'rgba(30,25,20,0)'); grad.addColorStop(1, 'rgba(30,25,20,.5)');
  g.fillStyle = grad; g.fillRect(0, 0, W, H);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8;
  return t;
}
function backdrop(scene) {
  const palette = [['#8a5a46', 1], ['#a08f7d', 0], ['#7a7f84', 0], ['#7d4c3c', 1], ['#9a9488', 0], ['#6e5a50', 1]];
  const mats = palette.map(([p, br], i) => new THREE.MeshLambertMaterial({ map: facadeTexture(p, 8, 4, 1000 + i * 77, br) }));
  const roofMat = new THREE.MeshLambertMaterial({ color: 0x3e3e40 });
  const capMat = new THREE.MeshLambertMaterial({ color: 0x77716a });
  let k = 0;
  // blocks sit exactly one bay-multiple wide with a 2 m gap, so no faces overlap or fight
  const block = (x, z, w, d, h) => {
    const mat = mats[k++ % mats.length];
    const geo = new THREE.BoxGeometry(w, h, d);
    // one texture tile = 12 m wide x 25.6 m tall (4 bays, 8 floors)
    const uv = geo.attributes.uv, n = geo.attributes.normal;
    for (let i = 0; i < uv.count; i++) {
      const side = Math.abs(n.getX(i)) > 0.5 ? d : w;
      uv.setXY(i, uv.getX(i) * side / 12, uv.getY(i) * h / 25.6);
    }
    const m = new THREE.Mesh(geo, [mat, mat, roofMat, roofMat, mat, mat]);
    m.position.set(x, h / 2 - 0.5, z); scene.add(m);
    const cap = new THREE.Mesh(new THREE.BoxGeometry(w + 0.3, 0.5, d + 0.3), capMat); // cornice
    cap.position.set(x, h - 0.5 + 0.25 + 0.01, z); scene.add(cap);
    if (k % 3 === 0) { // rooftop plant room
      const box = new THREE.Mesh(new THREE.BoxGeometry(w * 0.3, 2.4, d * 0.3), capMat);
      box.position.set(x + w * 0.15, h + 0.95, z - d * 0.1); scene.add(box);
    }
  };
  const hs = [12.8, 19.2, 16, 22.4, 12.8, 25.6, 16];
  for (const s of [-1, 1]) {
    let i = 0;
    for (let x = -42; x <= 42; x += 14) block(x, s * (58 + (i % 3) * 2), 12, 12, hs[(i++ * 3 + (s > 0 ? 2 : 0)) % hs.length]);
  }
  { let i = 0; for (let z = -35; z <= 35; z += 14) block(60 + (i % 3) * 2, z, 12, 12, hs[(i++ * 5 + 1) % hs.length]); } // east side, built once
  // ground beyond the walls, so the yard never looks like it floats
  // only outside the walls: inside, the metro stairwells open below ground level
  const groundMat = new THREE.MeshLambertMaterial({ color: 0x5d5a55 });
  for (const [x, z, w, d] of [[0, 123, 400, 154], [0, -123, 400, 154], [123, 0, 154, 92], [-123, 0, 154, 92]]) {
    const g = new THREE.Mesh(new THREE.PlaneGeometry(w, d), groundMat);
    g.rotation.x = -Math.PI / 2; g.position.set(x, -0.05, z); scene.add(g);
  }
}

// v2: the cover over the wrecked cars has stood out for years: the fabric bleached and grey, dust and grime
// settled on every upward surface, dead leaves and bird mess on the roof, mud splashed up from the ground
function coverWear(m){
  if(m.userData.coverWear)return; m.userData.coverWear=true;
  m.roughness=1;m.metalness=0;
  m.onBeforeCompile=(sh)=>{
    sh.vertexShader=sh.vertexShader.replace('void main() {','varying vec3 vCW;\nvarying vec3 vCN;\nvoid main() {')
      .replace('#include <project_vertex>','#include <project_vertex>\n  vCW=(modelMatrix*vec4(transformed,1.0)).xyz;\n  vCN=normalize(mat3(modelMatrix)*objectNormal);');
    sh.fragmentShader=sh.fragmentShader.replace('void main() {',`varying vec3 vCW;
varying vec3 vCN;
float ch2(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float cn2(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(ch2(i),ch2(i+vec2(1,0)),f.x),mix(ch2(i+vec2(0,1)),ch2(i+vec2(1,1)),f.x),f.y);}
float cf2(vec2 p){return .55*cn2(p)+.3*cn2(p*2.3+5.)+.15*cn2(p*5.1+1.);}
void main() {`).replace('#include <map_fragment>',`#include <map_fragment>
  { vec3 n=normalize(vCN); float l=dot(diffuseColor.rgb,vec3(.3,.59,.11));
    diffuseColor.rgb=mix(vec3(l),diffuseColor.rgb,.45)*.95+.03;                          // faded towards grey
    float up=smoothstep(.15,.85,n.y);
    diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.3,.28,.24)*(.75+.4*cf2(vCW.xz*3.)),up*(.3+.35*cf2(vCW.xz*.9)));    // dust
    diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.24,.17,.1),up*smoothstep(.62,.8,cf2(vCW.xz*2.2+4.))*.8);           // dead leaves
    diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.7,.68,.62),up*step(.985,ch2(floor(vCW.xz*14.)))*.7);               // bird mess
    diffuseColor.rgb*=1.-.4*(1.-smoothstep(.0,.55,vCW.y))*(.6+.4*cf2(vCW.xz*6.+vCW.y*3.));                         // mud splashed up
    diffuseColor.rgb*=1.-.3*smoothstep(.55,.85,cf2(vec2(vCW.x+vCW.z,vCW.y*2.)*1.7))*(1.-up);                     // rain streaks
  }`);
  };
  m.customProgramCacheKey=()=>'covered_car_wear';
}

// v2: the concrete paving slabs, never cleaned in twenty years: the warm tan gone grey and blotchy, moss and black
// dirt packed into the joints, damp dark patches, old oil and tyre marks
function oldSlabs(m){
  const prev=m.onBeforeCompile;
  m.onBeforeCompile=(sh,r)=>{
    if(prev)prev(sh,r);
    sh.vertexShader=sh.vertexShader.replace('void main() {','varying vec3 vSlW;\nvoid main() {').replace('#include <project_vertex>','#include <project_vertex>\n  vSlW=(modelMatrix*vec4(transformed,1.0)).xyz;');
    sh.fragmentShader=sh.fragmentShader.replace('void main() {',`varying vec3 vSlW;
float slh(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float sln(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(slh(i),slh(i+vec2(1,0)),f.x),mix(slh(i+vec2(0,1)),slh(i+vec2(1,1)),f.x),f.y);}
float slf(vec2 p){return .55*sln(p)+.3*sln(p*2.3+5.)+.15*sln(p*5.1+1.);}
void main() {`).replace('#include <map_fragment>',`#include <map_fragment>
  { vec3 c=diffuseColor.rgb; float l=dot(c,vec3(.3,.59,.11));
    c=mix(vec3(l),c,.35)*vec3(.82,.8,.76);                                              // the tan gone grey
    c*=.62+.45*slf(vSlW.xz*.45);                                                         // blotchy, old dirt
    float joint=1.-smoothstep(.0,.6,l/(dot(texture2D(map,vMapUv*.97+.013).rgb,vec3(.3,.59,.11))+.05)); // darker than its neighbourhood: a joint
    c=mix(c,vec3(.1,.12,.06)*(.7+.6*sln(vSlW.xz*9.)),clamp(joint*1.6,0.,1.)*.8);          // moss and black dirt in the joints
    c=mix(c,c*vec3(.55,.6,.45),smoothstep(.55,.8,slf(vSlW.xz*.3+4.))*.7);                 // damp, greenish patches
    c=mix(c,vec3(.06,.055,.05),smoothstep(.66,.85,slf(vSlW.xz*.6+9.))*.55);               // old oil
    diffuseColor.rgb=c; }`);
  };
  const pk=m.customProgramCacheKey?m.customProgramCacheKey():'';
  m.customProgramCacheKey=()=>pk+'_v2slabs_old';
}
