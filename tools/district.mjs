// Run from fireline-game with the three downloaded GLBs in ../Industrial-District.
import {NodeIO} from '@gltf-transform/core';
import {ALL_EXTENSIONS} from '@gltf-transform/extensions';
import {transformPrimitive,prune,join,weld,dedup,textureCompress} from '@gltf-transform/functions';
import sharp from 'sharp';
import {Matrix4} from 'three';
const io=new NodeIO().registerExtensions(ALL_EXTENSIONS);
// Clip triangles, interpolating all vertex attributes along the new edges.
function trim(doc,p,planes){
  const attrs=p.listSemantics().map(s=>[s,p.getAttribute(s)]);
  const pos=p.getAttribute('POSITION'),ids=p.getIndices().getArray(),out=[],cache=new Map();
  const point=i=>({i,v:pos.getElement(i,[])});
  const emit=a=>{
    if(a.id===undefined){
      if(a.i!==undefined && cache.has(a.i))return cache.get(a.i);
      a.id=out.length;out.push(a);if(a.i!==undefined)cache.set(a.i,a.id);
    }
    return a.id;
  };
  const indices=[];
  for(let i=0;i<ids.length;i+=3){
    let poly=[point(ids[i]),point(ids[i+1]),point(ids[i+2])];
    for(const [axis,bound,sign] of planes){
      const next=[];
      for(let j=0;j<poly.length;j++){
        const a=poly[j],b=poly[(j+1)%poly.length],u=(a.v[axis]-bound)*sign,v=(b.v[axis]-bound)*sign;
        if(u>=0)next.push(a);
        if(u*v<0){
          const t=u/(u-v);
          next.push({a,b,t,v:a.v.map((x,k)=>x+t*(b.v[k]-x))});
        }
      }
      poly=next;
    }
    for(let j=2;j<poly.length;j++)indices.push(emit(poly[0]),emit(poly[j-1]),emit(poly[j]));
  }
  if(!indices.length){p.dispose();return;}
  for(const [s,attr] of attrs){
    function sample(a){
      if(a.i!==undefined)return attr.getElement(a.i,[]);
      const x=sample(a.a),y=sample(a.b);return x.map((v,k)=>v+a.t*(y[k]-v));
    }
    const dest=attr.clone().setArray(new (attr.getArray().constructor)(out.length*attr.getElementSize()));
    out.forEach((a,i)=>dest.setElement(i,sample(a)));
    p.setAttribute(s,dest);
  }
  p.setIndices(p.getIndices().clone().setArray(new Uint32Array(indices)));
}
for(const [name,file,planes] of [
 ['factory','abandoned_factory',[]],
 ['hall','old_factory_free',[[2,-16,1],[2,5,-1],[0,-4.32,1],[0,4.32,-1]]],
 ['metro','abandoned_metro_station_-_backrooms_subway',[[2,-62,1],[2,-18,-1]]]
]){
 const doc=await io.read('../Industrial-District/'+file+'.glb'),root=doc.getRoot(),scene=root.listScenes()[0];
 const nodes=[];scene.traverse(n=>{if(n.getMesh())nodes.push(n)});
 for(const n of nodes){
   const mat=n.getWorldMatrix(),mesh=n.getMesh();
   for(const p of mesh.listPrimitives()){
     transformPrimitive(p,mat);
     if(planes.length)trim(doc,p,planes);
   }
   scene.addChild(n);n.setMatrix(new Matrix4().elements);
 }
 await doc.transform(prune(),dedup(),join(),weld(),textureCompress({encoder:sharp,targetFormat:'webp',resize:[1024,1024],quality:84}),prune());
 await io.write('public/models/district/'+name+'.glb',doc);
 console.log(name,root.listMeshes().length);
}
