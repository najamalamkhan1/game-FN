import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {MAP_BOXES} from '/shared/map.js';

import {RGBELoader} from 'three/addons/loaders/RGBELoader.js';
import {addEquipment} from './yard.js';
const base='/models/district/';
export function district(scene,renderer,sun,meshes,boxGeometry){
  const loader=new THREE.TextureLoader();
  function tile(file){
    const t=loader.load(base+file+'.jpg');
    t.wrapS=t.wrapT=THREE.RepeatWrapping;t.anisotropy=4;
    return t;
  }
  const map=tile('Diffuse');map.colorSpace=THREE.SRGBColorSpace;
  const pavement=new THREE.MeshStandardMaterial({map,normalMap:tile('nor_gl'),normalScale:new THREE.Vector2(.65,.65),roughnessMap:tile('Rough')});
  function batch(list,material,tile=1){
    const m=new THREE.Mesh(boxGeometry(list,tile),material);
    m.castShadow=m.receiveShadow=true;scene.add(m);meshes.push(m);return m;
  }
  batch(MAP_BOXES.filter(b=>b[6]==='paving'),pavement,6);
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
    if(type==='barrier'){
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
    for(let j=0;j<20;j++)detail(yellow,6,-4.742+j*.25,s*(22.05+.5*j),3.98,.016,.08);
    for(const x of [3.9,8.1])for(let j=0;j<5;j++)detail(steel,x,2.82,s*(22.2+2.4*j),.2,.38,.1);
    for(const z of [21.9,32.15])detail(0x832c22,6,2.79,z*s,4.8,.5,.2);
    for(const z of [18,23,28,33])detail(yellow,13,.009,z*s,.13,.014,2.6);
    for(let i=-42;i<=42;i+=6){
      detail(steel,i,2.65,45.64*s,.24,5.3,.25);
      detail(steel,45.64*s,2.65,i,.25,5.3,.24);
      detail(0xa79c79,i,.008,s*39,3.4,.012,.14);
    }
    for(const z of [-16,16])detail(steel,26,7.9,z,15,.32,.42);
    for(let z=-16;z<=16;z+=4)detail(steel,26+7.18*s,4,z,.32,8.2,.34);
    for(let j=0;j<3;j++)detail(steel,26+7.17*s,1+j*2.8,0,.16,.2,34);
    for(let x=-40;x<45;x+=14){
      detail(0x626266,x,4,s*54,13,10+(x%5),10);
      for(let k=0;k<5;k++)detail(0x272f33,x-5+2*k,6,s*48.95,1.5,2,.1);
    }
  }
  // Repeated pallet stacks and timber slats, batched by finish.
  for(const [x,z] of [[-3,4],[12,6],[16,-18],[20,26],[-10,29],[38,-12],[-32,6],[2,16]]){
    for(let j=0;j<3;j++){
      for(const dx of [-.54,0,.54])detail(0x69472c,x+dx,.075+j*.16,z,.12,.12,1.08);
      for(let k=0;k<6;k++)detail(0x98734a,x,.14+j*.16,z-.47+.19*k,1.28,.04,.16);
    }
  }
  for(const b of MAP_BOXES.filter(b=>b[6]==='barrier')){
    for(const z of [b[2]-.01,b[5]+.01])for(let x=b[0]+.4;x<b[3];x+=1.1)
      detail(0xae7b27,x,.85,z,.55,.14,.03);
  }
  for(const [color,boxes] of parts)batch(boxes,new THREE.MeshStandardMaterial({color,roughness:.78}));
  addEquipment(scene);
  const sky=loader.load(base+'sky.jpg');
  sky.colorSpace=THREE.SRGBColorSpace;
  scene.add(new THREE.Mesh(new THREE.SphereGeometry(450,48,32),new THREE.MeshBasicMaterial({map:sky,side:THREE.BackSide,fog:false,toneMapped:false,depthWrite:false})));
  const gltf=new GLTFLoader();
  const lighting=new RGBELoader().loadAsync(base+'yard.hdr').then(tex=>{
    tex.mapping=THREE.EquirectangularReflectionMapping;
    scene.environment=tex;
    scene.environmentIntensity=.36;
  });
  let station;
  const outside=[];
  async function load(name,x,y,z,scale){
    const {scene:root}=await gltf.loadAsync(base+name+'.glb');
    root.position.set(x,y,z);root.scale.setScalar(scale);
    root.traverse(m=>{
      if(!m.isMesh){if(m.isLine)m.visible=false;return;}
      m.castShadow=m.receiveShadow=name!=='metro';
      if(name==='metro'){
        const src=m.material;
        m.material=new THREE.MeshBasicMaterial({map:src.map,color:src.color,side:THREE.DoubleSide,transparent:src.transparent,opacity:src.opacity});
      }else {
        const mat=m.material;
        if(mat.map)mat.map.anisotropy=4;
        if(name==='factory'||name==='hall'){
          mat.polygonOffset=true;mat.polygonOffsetFactor=-1;mat.polygonOffsetUnits=-2;
        }
        mat.metalness=.08;mat.roughness=.82;
        mat.color.setScalar(name==='factory'?1.28:1.18);
        if(mat.map && !mat.transparent && !mat.emissiveMap){
          m.material=new THREE.MeshLambertMaterial({map:mat.map,color:mat.color,side:mat.side,
            alphaTest:mat.alphaTest,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-2});
        }
      }
    });
    scene.add(root);root.updateMatrixWorld(true);
    if(name==='metro')station=root;else outside.push(root);
    renderer.shadowMap.needsUpdate=true;
  }
  const wrecks=gltf.loadAsync('/models/local/wreck.glb').then(({scene:car})=>{
    const bounds=new THREE.Box3().setFromObject(car,true);
    const size=bounds.getSize(new THREE.Vector3()),center=bounds.getCenter(new THREE.Vector3());
    car.position.sub(new THREE.Vector3(center.x,bounds.min.y,center.z));
    car.traverse(o=>{if(o.isMesh){o.castShadow=o.receiveShadow=true;o.material.metalness=.18;}});
    for(const [x,y,z,X,Y,Z,type] of MAP_BOXES){
      if(type!=='wreck')continue;
      const holder=new THREE.Group();holder.add(car.clone());
      holder.scale.set((X-x)/size.x,(Y-y)/size.y,(Z-z)/size.z);
      holder.position.set((x+X)/2,0,(z+Z)/2);
      holder.rotation.y=z<0?Math.PI:0;
      outside.push(holder);scene.add(holder);
    }
    renderer.shadowMap.needsUpdate=true;
  });
  const ready=Promise.all([wrecks,lighting,load('factory',-26,.025,0,48),load('hall',26,-.09,8.8,1.6),load('metro',4,-5,40,1)]);
  ready.catch(err=>console.error('District asset failed',err));
  function update(p){
    const tunnel=p.y<-.8 && Math.abs(p.z)<17;
    for(const root of outside)root.visible=!tunnel;
    if(station)station.visible=p.y<.4 || (Math.abs(p.x-6)<3.2 && Math.abs(p.z)>21 && Math.abs(p.z)<39);
  }
  return {sun,meshes,ready,update};
}
