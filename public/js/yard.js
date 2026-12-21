import * as THREE from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import { MAP_BOXES } from '/shared/map.js';
import { MAP_V2 } from './district.js';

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
  const SPOOLS=[[15,17],[16.6,17],[15.9,18.4],[-6,-28],[-4.3,-28],[37,4],[38.7,4]];
  if(MAP_V2)oldSpools(scene,SPOOLS);
  else for(const [x,z] of SPOOLS){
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
  if(MAP_V2)return; // v2 has real shadows; these transparent squares fought the road paint (it blinked)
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

// v2: cable drums left in the yard for twenty years. The plywood flanges grey, split and rotten, a piece broken out
// of some; the cable on them perished, rusted armour and cracked black sheath, a loose end unwound onto the ground.
// Same 1.42 x 1.25 m footprint as their collision.
function oldSpools(scene,spots){
  let sd=91;const r=()=>{sd=(sd*1664525+1013904223)>>>0;return sd/4294967296;};
  const wood=[],cable=[],loose=[];
  const flange=(x,y,z,missing,rot)=>{
    const g=new THREE.CylinderGeometry(.71,.71,.085,36,1,false,rot,Math.PI*2-missing);
    if(missing>0){ // close the broken-out wedge with a ragged edge face
      g.translate(0,0,0);
    }
    g.translate(x,y,z);wood.push(g);
  };
  for(const [x,z] of spots){
    const rot=r()*6.3, lean=(r()-.5)*.03;
    flange(x,.043,z,r()<.5?.5+r()*.6:0,rot);
    flange(x,1.2,z,r()<.6?.4+r()*.9:0,rot+2);
    const core=new THREE.CylinderGeometry(.16,.16,1.08,12).translate(x,.62,z);wood.push(core);
    const wound=.3+r()*.27; // how much cable is left on it
    cable.push(new THREE.CylinderGeometry(wound,wound,1.04,28,6).translate(x,.62,z));
    if(r()<.75){ // the free end pulled off and lying in the yard
      const a=r()*6.3,pts=[];const sx=x+Math.cos(a)*wound,sz=z+Math.sin(a)*wound,sy=.3+r()*.6;
      pts.push(new THREE.Vector3(sx,sy,sz));
      let px=x+Math.cos(a)*(.95),pz=z+Math.sin(a)*(.95),h=a+(r()-.5)*.6;
      pts.push(new THREE.Vector3(px,.05,pz));
      for(let k=0;k<4+Math.floor(r()*4);k++){h+=(r()-.5)*1.1;px+=Math.cos(h)*.7;pz+=Math.sin(h)*.7;pts.push(new THREE.Vector3(px,.03,pz));}
      loose.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts),48,.03,6,false));
    }
  }
  const noiseGL=`varying vec3 vSW;
float sh(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float sn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(sh(i),sh(i+vec2(1,0)),f.x),mix(sh(i+vec2(0,1)),sh(i+vec2(1,1)),f.x),f.y);}
float sf(vec2 p){return .55*sn(p)+.3*sn(p*2.3+5.)+.15*sn(p*5.1+1.);}`;
  const patch=(m,key,body)=>{
    m.onBeforeCompile=(sh)=>{
      sh.vertexShader=sh.vertexShader.replace('void main() {','varying vec3 vSW;\nvoid main() {').replace('#include <project_vertex>','#include <project_vertex>\n  vSW=(modelMatrix*vec4(transformed,1.0)).xyz;');
      sh.fragmentShader=sh.fragmentShader.replace('void main() {',noiseGL+'\nvoid main() {').replace('#include <map_fragment>','#include <map_fragment>\n'+body);
    };
    m.customProgramCacheKey=()=>key;
  };
  const woodMat=new THREE.MeshLambertMaterial({color:0xffffff,side:THREE.DoubleSide}); // the broken wedge is open
  patch(woodMat,'spool_wood',`{ // plywood bleached grey, the plies split, black rot from the ground up and where water stood
    float plank=sn(vec2(vSW.x*1.2+vSW.z*.3,vSW.y*30.+vSW.z*40.)); vec2 p=vSW.xz*3.+vSW.y*2.;
    vec3 c=mix(vec3(.34,.32,.28),vec3(.47,.44,.39),sf(p))*(.8+.35*sn(vec2(vSW.x*2.,vSW.z*55.)+vSW.y*9.));
    c=mix(c,vec3(.3,.22,.15),smoothstep(.55,.8,sf(p*.7+3.))*.6);                    // the old brown still in it
    float rot=(1.-smoothstep(.0,.35,vSW.y))*.7+smoothstep(.62,.82,sf(p*1.3+7.))*.8;
    c=mix(c,vec3(.09,.08,.06),clamp(rot,0.,1.)*.8);
    c=mix(c,vec3(.17,.21,.1),smoothstep(.68,.85,sf(p*2.1+2.))*.5);                  // moss
    c*=1.-.6*smoothstep(.9,.97,sn(vec2(atan(vSW.z,vSW.x)*0.,0.)+p*4.)*plank);         // splits
    diffuseColor.rgb=c; }`);
  const cableMat=new THREE.MeshLambertMaterial({color:0xffffff});
  patch(cableMat,'spool_cable',`{ // turns of cable: perished black sheath, cracked through to rusted armour, dust in the grooves
    float turn=.5+.5*sin(vSW.y*150.);
    vec3 c=vec3(.06,.058,.055)*(.75+.5*turn);
    float crack=smoothstep(.55,.75,sf(vec2(atan(vSW.z-floor(vSW.z),vSW.x-floor(vSW.x))*3.,vSW.y*9.)+vSW.xz*4.));
    c=mix(c,vec3(.27,.13,.06)*(.6+.6*sn(vSW.xz*40.+vSW.y*40.)),crack*.85);            // rusted armour showing
    c=mix(c,vec3(.33,.3,.26),(1.-turn)*.35+smoothstep(.75,.9,sf(vSW.xz*6.))*.3);     // dust in the grooves
    diffuseColor.rgb=c; }`);
  const add=(geos,mat,name)=>{const m=new THREE.Mesh(mergeGeometries(geos),mat);m.name=name;m.castShadow=m.receiveShadow=true;scene.add(m);};
  add(wood,woodMat,'v2_spool_wood');add(cable,cableMat,'v2_spool_cable');if(loose.length)add(loose,cableMat,'v2_spool_loose');
}
