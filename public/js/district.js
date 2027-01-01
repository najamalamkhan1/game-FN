import {Clouds} from './clouds.js';
import {roomLight} from './daylight.js';
import {hallInside,workFloor} from './hall_inside.js';
import {painted,ribs,wear} from './port_wear.js';
import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {MeshoptDecoder} from 'three/addons/libs/meshopt_decoder.module.js';
import {MAP_BOXES} from '/shared/map.js';
import {photo,photoSurfaces,BUILDING_PHOTOS,groundLayers} from './photo_tex.js';
import {lightMaterials,nearestFirst,streetLid} from './perf.js';

import {RGBELoader} from 'three/addons/loaders/RGBELoader.js';
import {lobbyStands,breathe} from './later.js';
import {addEquipment} from './yard.js';
import { brokenStep, stairDecay, stationDecay, entranceWear } from './metro_decay.js';
import { factoryV2, factoryDressing, factoryGapFill } from './factory_v2.js';
import { raiseWall, cityDamage } from './outskirts_v2.js';
import { WALL_EXTRA } from './decay.js';
const base='/models/district/';
// The map: Abandoned Factory (the realistic rebuild, docs/map-v2). The old map was removed on 2026-12-21.
export function district(scene,renderer,sun,meshes,boxGeometry){
  const loader=new THREE.TextureLoader();
  function batch(list,material,tile=1){
    const m=new THREE.Mesh(boxGeometry(list,tile),material);
    m.castShadow=m.receiveShadow=true;scene.add(m);meshes.push(m);return m;
  }
  const parts=new Map();
  function detail(color,x,y,z,w,h,d){
    if(!parts.has(color))parts.set(color,[]);
    parts.get(color).push([x-w/2,y-h/2,z-d/2,x+w/2,y+h/2,z+d/2]);
  }
  const steel=0x414344;
  for(const s of [-1,1]){
    for(let j=0;j<20;j++)if(!(brokenStep(s,j)||(j*3+(s>0?1:2))%4!==0))detail(0x2e251d,6,-4.742+j*.25,s*(22.05+.5*j),3.98,.016,.08); // v2: the nosing strips rusted black, most torn off
    for(const x of [3.9,8.1])for(let j=0;j<5;j++)detail(steel,x,2.82,s*(22.2+2.4*j),.2,.38,.1);
    for(const z of [21.9,32.15])detail(0x832c22,6,2.79,z*s,4.8,.5,.2);
  }
  stairDecay(scene);
  const WORN={[0xae7b27]:'rail'}; // v2: canopy boards, barrier reflectors, steel rusted
  for(const [color,boxes] of parts){
    const mat=new THREE.MeshStandardMaterial({color,roughness:.78});
    if(WORN[color])entranceWear(mat,WORN[color]);
    if(color===0x832c22)painted(mat,0x5d2a23,{rust:.5,run:.9,plates:[2.4,1.2]});if(color===steel)painted(mat,0x4b5150,{rust:.55,run:.7});
    batch(boxes,mat);
  }
  addEquipment(scene);
  hallInside(scene,roomLight);
  const clouds=new Clouds(renderer,'fair');scene.add(clouds.dome);
  { // one mood for the whole map: smoke and dust in the air, a warmer, tired sun, the sky a little washed out
    scene.fog.color.set(0xb7b3a7);scene.fog.near=42;scene.fog.far=150;
    sun.color.set(0xffe6c8);sun.intensity*=1.7;
    scene.traverse(o=>{if(o.isHemisphereLight){o.color.set(0xd6dbe0);o.groundColor.set(0x8a7c68);o.intensity*=1.2;}});
  }
  const files=new GLTFLoader(),gltf={loadAsync:async(u)=>{const g=await files.loadAsync(u);await lobbyStands();await breathe();return g;}};
  files.setMeshoptDecoder(MeshoptDecoder); // the district models ship meshopt-compressed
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
        if(mat.transparent&&/^Water/.test(mat.name)){ // the factory's puddles: a fixed place in the draw order, above the road
          mat.depthWrite=false;mat.polygonOffsetFactor=-3;mat.polygonOffsetUnits=-6;m.renderOrder=.6; // paint, or they swap and blink
        }
        mat.metalness=.08;mat.roughness=.82;
        mat.color.setScalar(name==='factory'?1.28:1.18);
        if(name==='hall'&&mat.name==='Material.001'){ // v2: the sloped roof soffits were cracked rock, now the wall cladding
          const t=loader.load('/models/mapv2/hall_cladding.jpg');t.wrapS=t.wrapT=THREE.RepeatWrapping;t.colorSpace=THREE.SRGBColorSpace;
          t.repeat.set(6,3);t.anisotropy=4;mat.map=t;mat.color.setScalar(.95);
        }
        if(mat.map && !mat.transparent && !mat.emissiveMap){
          m.material=new THREE.MeshLambertMaterial({name:mat.name,map:mat.map,color:mat.color,side:mat.side,
            alphaTest:mat.alphaTest,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-2});
          if(name==='hall'){ // its iron and chains were painted black: a shot at them was not seen
            m.material.onBeforeCompile=(sh)=>{sh.fragmentShader=sh.fragmentShader.replace('#include <map_fragment>',`#include <map_fragment>
  { float l=dot(diffuseColor.rgb,vec3(.3,.59,.11)); diffuseColor.rgb=mix(diffuseColor.rgb,(diffuseColor.rgb+vec3(.02,.016,.012))*1.9+vec3(.035,.028,.022),1.0-smoothstep(.03,.16,l)); }`);};
            m.material.customProgramCacheKey=()=>'hall_lifted';
            if(mat.name==='Material.003'){ // deck, its posts and the block under it: cast concrete, the picture was a brown smear. Its floor lay 4 cm over the hall's
              m.material.map=null;m.material.color.set(0x8f8c84);wear(m.material,{stone:true,run:.7});
              const lift=m.material.onBeforeCompile;m.material.onBeforeCompile=(sh)=>{lift(sh);sh.fragmentShader=sh.fragmentShader.replace('#include <clipping_planes_fragment>',`#include <clipping_planes_fragment>
  if((cameraPosition-(vec4(vViewPosition,0.)*viewMatrix).xyz).y<.06)discard;`);};
              m.material.customProgramCacheKey=()=>'hall_deck';
            }
          }
        }
      }
    });
    scene.add(root);root.updateMatrixWorld(true);
    if(name==='hall')root.traverse(m=>{ // containers, posts and all stood on its own floor, 4 cm up: down to the concrete
      if(!m.isMesh||m.material.name==='Material.003')return;
      const p=m.geometry.attributes.position,v=new THREE.Vector3(),back=m.matrixWorld.clone().invert();let any=false;
      for(let i=0;i<p.count;i++){v.fromBufferAttribute(p,i).applyMatrix4(m.matrixWorld);if(v.y>.015&&v.y<.075){v.y=-.01;v.applyMatrix4(back);p.setXYZ(i,v.x,v.y,v.z);any=true;}}
      if(any)p.needsUpdate=true;
    });
    if(name==='factory')rightWayUp(root);
    if(name==='factory'){const {gapTop}=factoryV2(root,FACTORY_WEST,renderer);factoryGapFill(scene,gapTop);factoryDressing(scene);photoSurfaces(root,BUILDING_PHOTOS);} // v2: clipped where it overlaps, battle-worn outside
    if(name==='metro'){station=root;stationDecay(root);softJoints(root);}else outside.push(root);
    renderer.shadowMap.needsUpdate=true;
  }
  const wrecks=gltf.loadAsync('/models/props/covered_car.glb').then(({scene:car})=>{
    const bounds=new THREE.Box3().setFromObject(car,true);
    const size=bounds.getSize(new THREE.Vector3()),center=bounds.getCenter(new THREE.Vector3());
    car.position.sub(new THREE.Vector3(center.x,bounds.min.y,center.z));
    car.traverse(o=>{if(o.isMesh){o.castShadow=o.receiveShadow=true;o.material.metalness=.18;coverWear(o.material);}});
    for(const [x,y,z,X,Y,Z,type] of MAP_BOXES){
      if(type!=='wreck')continue;
      const holder=new THREE.Group();holder.add(car.clone());
      holder.scale.set((X-x)/size.x,(Y-y)/size.y,(Z-z)/size.z);
      holder.position.set((x+X)/2,0,(z+Z)/2);
      holder.rotation.y=z<0?Math.PI:0;
      {holder.rotation.z=(x>0?1:-1)*.035;holder.rotation.x=.02;holder.position.y=-.03;} // v2: tyres gone flat, settled to one side
      outside.push(holder);scene.add(holder);
    }
    renderer.shadowMap.needsUpdate=true;
  });
  const v2Ground=gltf.loadAsync('/models/mapv2/ground.glb').then(({scene:g})=>{
    g.traverse(o=>{
      if(!o.isMesh)return;
      const flat=o.name.startsWith('ground')||o.name.startsWith('markings');
      o.castShadow=!flat;o.receiveShadow=true;
      const m=o.material;
      for(const t of [m.map,m.normalMap,m.roughnessMap,m.aoMap])if(t)t.anisotropy=8;
      m.side=THREE.FrontSide;
      if(m.name==='v2_brick'){m.color.setRGB(.95,1.02,1.12);m.normalScale.multiplyScalar(1.25);} // the photo is very orange: old, sooty brick
      if(m.name==='v2_slabs')oldSlabs(m); // the paving: twenty years of dirt, moss in the joints, stains
      if(m.name==='v2_slabs')groundLayers(m,{patches:false}); // the pavement: mud and dead leaves along the wall only
      if(m.name==='v2_asphalt')groundLayers(m); // gravel, broken concrete, mud and dead leaves on the yard (photo_tex.js)
      if(m.name==='v2_paint_yellow')m.color.setRGB(.56,.53,.46); // all paint on the ground is a worn white
      if(o.name.startsWith('markings')){
        Object.assign(m,{polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-4});
        o.renderOrder=.5; // transparent overlays on the ground keep one fixed order (paint .5, puddles .6, decals 1+): sorting by distance made them blink
        if(!m.map&&m.color.r>.3){ // road paint: worn away, chipped along cracks, dirt ground in (UVs are world metres)
          const t=loader.load('/models/mapv2/decals/paintwear.webp');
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
    photoSurfaces(g,BUILDING_PHOTOS);g.traverse(o=>{if(o.isMesh&&o.material.name==='v2_hall_floor')workFloor(o.material);}); // real photo surfaces: cracked concrete, rust (photo_tex.js)
    scene.add(g);renderer.shadowMap.needsUpdate=true;
  });
  // v2: the hall's shell (its eight wall boxes), see docs/map-v2
  const v2Hall=gltf.loadAsync('/models/mapv2/hall.glb').then(({scene:h})=>{
    h.traverse(o=>{
      if(!o.isMesh)return;
      o.castShadow=o.receiveShadow=true;
      const m=o.material;
      const sheet={hall_cladding_light:[0x858a84,.42],hall_cladding_dark:[0x525a57,.5],hall_cladding_inside:[0x74776f,.34]}[m.name];
      if(sheet&&!m.userData.sheet){m.userData.sheet=true;m.map=m.normalMap=m.roughnessMap=m.metalnessMap=m.aoMap=null;m.metalness=.1;m.roughness=.8;m.color.set(sheet[0]);ribs(wear(m,{rust:sheet[1],run:.8,plates:[1,3.2]}),.19);}
      if(m.name==='hall_hazard_yellow')m.color.setRGB(.42,.4,.35); // white and black, worn
      for(const t of [m.map,m.normalMap,m.roughnessMap])if(t)t.anisotropy=8;
      m.side=THREE.FrontSide;
    });
    photoSurfaces(h,BUILDING_PHOTOS);
    scene.add(h);renderer.shadowMap.needsUpdate=true;
  });
  // v2: modular-kit city ring outside the wall (see docs/map-v2)
  const v2City=gltf.loadAsync('/models/mapv2/city.glb').then(({scene:c})=>{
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
    photoSurfaces(c,BUILDING_PHOTOS);
    scene.add(c);renderer.shadowMap.needsUpdate=true;
  });
  const ready=Promise.all([v2Ground,v2City,v2Hall,wrecks,lighting,load('factory',-26,.025,0,48),load('hall',26,-.09,8.8,1.6),load('metro',4,-5,40,1)]).then(()=>{lightMaterials(scene);}); // cheaper shading, same look (perf.js)
  nearestFirst(renderer, scene);
  const lid=streetLid();scene.add(lid);
  ready.catch(err=>console.error('District asset failed',err));
  function update(p){
    if(p.y>-.8)clouds.update();
    lid.visible=p.y<-.8;
    const tunnel=p.y<-.8 && Math.abs(p.z)<17;
    for(const root of outside)root.visible=!tunnel;
    if(station)station.visible=p.y<.4 || (Math.abs(p.x-6)<3.2 && Math.abs(p.z)>21 && Math.abs(p.z)<39);
  }
  return {sun,meshes,ready,update};
}

// The model's signs and its shutter hang upside down on their boards ("KEEP CLEAR" read "KEEb CTEVB"): every flat piece of them whose picture
// runs the wrong way up the wall is turned over in its own patch of the picture.
function rightWayUp(root){
  const P=[0,1,2].map(()=>new THREE.Vector3()),e=new THREE.Vector3(),f=new THREE.Vector3(),n=new THREE.Vector3();
  root.traverse(o=>{
    if(!o.isMesh||!/^(Props1|GarageDoor)_/.test(o.material.name)||!o.geometry.attributes.uv)return;
    const g=o.geometry,pos=g.attributes.position,uv=g.attributes.uv,N=pos.count,ix=g.index?g.index.array:Uint32Array.from({length:N},(_,i)=>i);
    const up=Int32Array.from({length:N},(_,i)=>i),find=i=>{while(up[i]!==i)i=up[i]=up[up[i]];return i;};
    for(let t=0;t<ix.length;t+=3){up[find(ix[t])]=find(ix[t+1]);up[find(ix[t+1])]=find(ix[t+2]);}
    const sets=new Map();
    for(let t=0;t<ix.length;t+=3){
      const k=find(ix[t]);if(!sets.has(k))sets.set(k,{dv:0,du:0,flat:true});const s=sets.get(k);
      for(let j=0;j<3;j++)P[j].fromBufferAttribute(pos,ix[t+j]).applyMatrix4(o.matrixWorld);
      n.crossVectors(e.subVectors(P[1],P[0]),f.subVectors(P[2],P[0]));const a=n.length();if(a<1e-9)continue;n.divideScalar(a);if(Math.abs(n.y)>.3){s.flat=false;continue;}
      for(let j=0;j<3;j++){const q=(j+1)%3;e.subVectors(P[q],P[j]);const right=e.x*n.z-e.z*n.x; // along the wall, to the right of who reads it
        s.dv+=(uv.getY(ix[t+q])-uv.getY(ix[t+j]))*e.y;s.du+=(uv.getX(ix[t+q])-uv.getX(ix[t+j]))*right;}
    }
    const wrong=new Map();for(const [k,s] of sets)if(s.flat&&s.dv>0)wrong.set(k,{u0:9,u1:-9,v0:9,v1:-9,turn:s.du<0});
    if(!wrong.size)return;
    for(let i=0;i<N;i++){const w=wrong.get(find(i));if(!w)continue;const u=uv.getX(i),v=uv.getY(i);w.u0=Math.min(w.u0,u);w.u1=Math.max(w.u1,u);w.v0=Math.min(w.v0,v);w.v1=Math.max(w.v1,v);}
    const out=new Float32Array(N*2);for(let i=0;i<N;i++){const w=wrong.get(find(i)),u=uv.getX(i),v=uv.getY(i);out[2*i]=w?.turn?w.u0+w.u1-u:u;out[2*i+1]=w?w.v0+w.v1-v:v;}
    g.setAttribute('uv',new THREE.BufferAttribute(out,2));
  });
}
// Between the platform's tiles one sees the slab below, 3 mm deeper, baked pitch black: 5 mm wide lines that broke into flickering dashes.
// The slab takes its colour from the middle of a tile instead; brokenFloor (metro_decay.js) darkens it again, less the further away.
function softJoints(root){
  const v=new THREE.Vector3();
  root.traverse(o=>{if(!o.isMesh||!/^Platform_floor/.test(o.material.name))return;const g=o.geometry,p=g.attributes.position,u=g.attributes.uv,out=new Float32Array(p.count*2);
    for(let i=0;i<p.count;i++){const below=v.fromBufferAttribute(p,i).applyMatrix4(o.matrixWorld).y<-4.9995;out[2*i]=below?.5:u.getX(i);out[2*i+1]=below?.5:u.getY(i);}
    g.setAttribute('uv',new THREE.BufferAttribute(out,2));});
}

// v2: the cover over the wrecked cars has stood out for years: the fabric bleached and grey, dust and grime
// settled on every upward surface, dead leaves and bird mess on the roof, mud splashed up from the ground
function coverWear(m){
  if(m.userData.coverWear)return; m.userData.coverWear=true;
  m.roughness=1;m.metalness=0;
  m.onBeforeCompile=(sh)=>{
    sh.uniforms.clothMap={value:photo('cotton_jersey').map};
    sh.vertexShader=sh.vertexShader.replace('void main() {','varying vec3 vCW;\nvarying vec3 vCN;\nvarying vec2 vCS;\nvoid main() {')
      .replace('#include <project_vertex>','#include <project_vertex>\n  vCW=(modelMatrix*vec4(transformed,1.0)).xyz;\n  vCN=normalize(mat3(modelMatrix)*objectNormal);vCS=modelMatrix[3].xz;');
    sh.fragmentShader=sh.fragmentShader.replace('void main() {',`varying vec3 vCW;
varying vec3 vCN;
float ch2(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float cn2(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(ch2(i),ch2(i+vec2(1,0)),f.x),mix(ch2(i+vec2(0,1)),ch2(i+vec2(1,1)),f.x),f.y);}
float cf2(vec2 p){return .55*cn2(p)+.3*cn2(p*2.3+5.)+.15*cn2(p*5.1+1.);}
void main() {`).replace('varying vec3 vCN;','varying vec3 vCN;\nvarying vec2 vCS;\nuniform sampler2D clothMap;').replace('#include <map_fragment>',`#include <map_fragment>
  { vec3 n=normalize(vCN),an=abs(n); float l=dot(diffuseColor.rgb,vec3(.3,.59,.11)),up=smoothstep(.15,.85,n.y),low=1.-smoothstep(.0,.6,vCW.y);
    float id=fract(dot(floor(vCS+.5),vec2(.07,.12))); // every car its own cloth: olive, sand, grey-blue, grey
    vec3 dye=id<.25?vec3(.92,1.02,.62):id<.5?vec3(1.3,1.1,.8):id<.75?vec3(.86,.98,1.1):vec3(1.05,1.,.94);
    vec2 q=an.y>max(an.x,an.z)?vCW.xz:an.x>an.z?vCW.zy:vCW.xy; float big=cf2(q*1.1),mid=cf2(q*4.3+2.);
    vec3 cloth=texture2D(clothMap,q*2.6).rgb;
    vec3 c=mix(vec3(l),diffuseColor.rgb,.3)*dye*(1.6+.9*up)+.02;                                       // bleached, most where the sun stands on it
    c*=mix(1.,dot(cloth,vec3(.333))/.43,.8);                                                             // the weave
    c*=.78+.44*big;
    c=mix(c,vec3(.17,.14,.1)*(.7+.6*mid),up*smoothstep(.3,.65,big)*.7);                                  // dust
    c=mix(c,vec3(.075,.05,.028)*(.6+.9*cn2(q*31.)),up*smoothstep(.56,.68,.7*cf2(q*2.2+4.)+.3*cn2(q*19.))*.9); // rotted leaves
    float rim=abs(cf2(q*1.6+9.)-.5); c*=1.-.13*(1.-smoothstep(.0,.05,rim))*up;                            // tide lines of dried puddles
    vec2 g=floor(q*4.),o=vec2(ch2(g),ch2(g+7.3))*.5+.25; float r=length(fract(q*4.)-o)+.12*cn2(q*30.);
    c=mix(c,vec3(.5,.49,.44),up*step(.9,ch2(g+3.1))*(1.-smoothstep(.1,.15,r))*.75);                        // bird mess
    c=mix(c,vec3(.05,.065,.028),(1.-up)*smoothstep(.55,.75,mid)*smoothstep(.1,.7,low)*.6);              // algae in the damp folds
    c=mix(c,vec3(.1,.08,.057),low*(.55+.6*mid));                                                          // mud splashed up
    c*=1.-.45*smoothstep(.5,.85,cn2(vec2((an.x>an.z?vCW.z:vCW.x)*9.,vCW.y*.8)))*(1.-up);                 // rain streaks
    diffuseColor.rgb=c;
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
