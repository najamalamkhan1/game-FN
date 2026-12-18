import * as THREE from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import { MAP_BOXES } from '/shared/map.js';

// Static vehicle, spools and service lines use a single vertex-coloured draw.
export function addEquipment(scene) {
  const parts=[];
  function put(g,c,x,y,z,rx=0,rz=0) {
    g.rotateX(rx);g.rotateZ(rz);g.translate(x,y,z);
    const rgb=new THREE.Color(c),count=g.attributes.position.count;
    const colors=new Float32Array(count*3);
    for(let i=0;i<count;i++)rgb.toArray(colors,3*i);
    g.setAttribute('color',new THREE.BufferAttribute(colors,3));parts.push(g);
  }
  const steel=0x383a39,rubber=0x212120,paint=0xc48728,worn=0x7a7974;
  for(const [a,b,t] of []){ // forklifts are real models now (props.js)
    function block(x,y,z,w,h,d,c=steel){put(new THREE.BoxGeometry(w,h,d),c,a+t*x,y,b+t*z)}
    block(0,.59,0,2.55,.62,1.32,paint);
    block(.92,1,0,.82,.56,1.3,paint);
    block(.25,1,0,.65,.21,.68,rubber);
    block(.53,1.25,0,.17,.7,.68,rubber);
    block(-.5,1.13,0,.22,.56,.8);
    block(.09,2.36,0,1.85,.13,1.32,paint);
    for(const s of [-1,1]){
      block(-1.32,1.32,.49*s,.13,2.54,.11);
      block(-1.2,1.46,.48*s,.07,2.09,.08,worn);
      block(-2,.14,.43*s,1.45,.09,.14);
      block(-1.41,.56,.43*s,.1,.91,.13);
      for(const x of [-.72,.81])block(x,1.54,.56*s,.1,1.61,.1);
      block(-.81,2.25,s*.43,.1,.15,.22,0xe7debf);
      for(const x of [-.84,.93]){
        for(const [r,d,c] of [[.4,.31,rubber],[.24,.33,paint],[.1,.35,steel]])
          put(new THREE.CylinderGeometry(r,r,d,16),c,a+x*t,.4,b+t*s*.61,Math.PI/2);
      }
    }
    block(-1.31,1.02,0,.14,.22,1.18);
    block(.58,2.49,.4,.14,.21,.14,0xd56715);
  }
  for(const [x,z] of [[15,17],[16.6,17],[15.9,18.4],[-6,-28],[-4.3,-28],[37,4],[38.7,4]]){
    for(const y of [.06,1.18])put(new THREE.CylinderGeometry(.74,.74,.11,24),0x886241,x,y,z);
    for(let i=0;i<12;i++)put(new THREE.CylinderGeometry(.59,.59,.083,20),steel,x,.16+i*.087,z);
    put(new THREE.CylinderGeometry(.14,.14,.04,12),rubber,x,1.247,z);
  }
  for(const z of [-19,19]){
    for(const x of [-4,17])for(const dz of [-.52,.52])
      put(new THREE.BoxGeometry(.16,6,.16),steel,x,3,z+dz);
    for(const x of [-4,17])put(new THREE.BoxGeometry(.22,.2,1.65),steel,x,5.85,z);
    for(const dz of [-.34,.34]){
      put(new THREE.CylinderGeometry(.24,.24,28,16),0x875139,6,6.2,z+dz,0,Math.PI/2);
      for(let x=-7;x<20;x+=3)put(new THREE.CylinderGeometry(.28,.28,.09,16),steel,x,6.2,z+dz,0,Math.PI/2);
    }
  }
  const equipment=new THREE.Mesh(mergeGeometries(parts),new THREE.MeshStandardMaterial({vertexColors:true,roughness:.75}));
  equipment.castShadow=equipment.receiveShadow=true;scene.add(equipment);
  // Soft contact shadows anchor the props without per-frame shadow passes.
  const c=document.createElement('canvas');c.width=c.height=128;
  const ctx=c.getContext('2d');ctx.filter='blur(8px)';ctx.fillRect(16,16,96,96);
  const planes=[];
  for(const [x,y,z,X,,Z,type] of MAP_BOXES){
    if(y!==0 || ['proxy','boundary','warehouse'].includes(type))continue;
    planes.push(new THREE.PlaneGeometry((X-x)*1.4+.4,(Z-z)*1.4+.4).rotateX(-Math.PI/2).translate((X+x)/2,.014,(Z+z)/2));
  }
  scene.add(new THREE.Mesh(mergeGeometries(planes),new THREE.MeshBasicMaterial({map:new THREE.CanvasTexture(c),transparent:true,opacity:.48,depthWrite:false})));
}
