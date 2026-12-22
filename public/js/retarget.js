import * as T from 'three';
import {clone} from 'three/addons/utils/SkeletonUtils.js';
import {addFingers} from './fingers.js';

// Reuse the Mixamo animation skeleton. Each source joint gets a bind-space
// correction so bent elbows and the different unit systems agree at rest.
export function dress(target,template){
  const src=clone(template),dest=new Map(),source=new Map();
  target.updateMatrixWorld(true);src.updateMatrixWorld(true);
  target.traverse(o=>{
    if(o.isMesh)o.visible=false;
    if(o.isBone)dest.set(o.name.replace(/^mixamorig\d*:?/,''),o);
  });
  const sideNames={Clavicle:'Shoulder',UpperArm:'Arm',Forearm:'ForeArm',Hand:'Hand',Thigh:'UpLeg',Calf:'Leg',Foot:'Foot',Toe0:'ToeBase'};
  const spine={Pelvis:'Hips',Spine:'Spine',Spine1:'Spine1',Spine2:'Spine2',Spine4:'Spine2',Neck1:'Neck',Head1:'Head'};
  // Meshy (Higgsfield) rigs use Mixamo-like names, with the spine numbered top-down
  const meshy={Hips:'Hips',Spine02:'Spine',Spine01:'Spine1',Spine:'Spine2',neck:'Neck',Head:'Head'};
  src.traverse(o=>{
    let name=null;
    const key=o.name.split('Bip01_')[1]?.replace(/_\d+$/,'');
    if(key){
      const [side,part]=key.split('_');
      name=spine[key] || (sideNames[part] && (side==='L'?'Left':'Right')+sideNames[part]);
    }else if(o.isBone){
      name=meshy[o.name] || (/^(Left|Right)(Shoulder|Arm|ForeArm|Hand|UpLeg|Leg|Foot|ToeBase)$/.test(o.name)?o.name:null);
    }
    if(name&&dest.has(name)&&!source.has(name)){o.userData.joint=name;source.set(name,o)}
  });
  if(!source.has('Hips'))throw Error('Missing pelvis');
  const pos=b=>new T.Vector3().setFromMatrixPosition(b.matrixWorld);
  const height=map=>pos(map.get('Head')).distanceTo(pos(map.get('Hips')));
  const scale=height(dest)/height(source);
  const bind=new Map();
  for(const [name,o] of source){
    const d=dest.get(name),a=pos(o),b=pos(d),q=new T.Quaternion();
    const side=name.startsWith('Left')?'Left':'Right';
    const next={Arm:'ForeArm',ForeArm:'Hand',UpLeg:'Leg',Leg:'Foot'}[name.slice(side.length)];
    if(next && source.has(side+next)){
      q.setFromUnitVectors(pos(source.get(side+next)).sub(a).normalize(),pos(dest.get(side+next)).sub(b).normalize());
    }else if(name.endsWith('Hand'))q.copy(bind.get(side+'ForeArm')?.q||q);
    const transform=new T.Matrix4().compose(b,q,new T.Vector3(scale,scale,scale)).multiply(new T.Matrix4().makeTranslation(-a.x,-a.y,-a.z));
    bind.set(name,{d,q,mat:d.matrixWorld.clone().invert().multiply(transform)});
  }
  const bindings=new Map();
  src.traverse(m=>{
    if(!m.isSkinnedMesh)return;
    const sk=m.skeleton,bones=[],inv=[];
    if(bindings.has(sk)){
      m.bind(bindings.get(sk),m.bindMatrix.clone());m.frustumCulled=false;m.material.metalness=.1;return;
    }
    sk.bones.forEach((bone,i)=>{
      let p=bone;
      while(p&&!bind.has(p.userData.joint))p=p.parent;
      const link=bind.get(p?.userData.joint||'Hips');
      bones.push(link.d);
      inv.push(link.mat.clone().multiply(bone.matrixWorld).multiply(sk.boneInverses[i]));
    });
    const at=side=>sk.bones.findIndex(b=>b.userData.joint===side+'Hand');
    src.userData.fingers=addFingers(m,bones,inv,{Left:at('Left'),Right:at('Right')});
    m.bind(new T.Skeleton(bones,inv),m.bindMatrix.clone());
    bindings.set(sk,m.skeleton);m.frustumCulled=false;
    m.material.metalness=.1;
  });
  target.add(src);
  return src;
}
