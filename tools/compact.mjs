import {NodeIO} from '@gltf-transform/core';
import {ALL_EXTENSIONS} from '@gltf-transform/extensions';
import {simplify,prune,dedup} from '@gltf-transform/functions';
import {MeshoptSimplifier} from 'meshoptimizer';
import fs from 'node:fs';
await MeshoptSimplifier.ready;
const io=new NodeIO().registerExtensions(ALL_EXTENSIONS);
const dir='public/models/district/', backup='../Industrial-District/original-detail/';
fs.mkdirSync(backup,{recursive:true});
for(const id of ['factory','hall','metro']){
 const file=id+'.glb';
 if(!fs.existsSync(backup+file))fs.copyFileSync(dir+file,backup+file);
 const doc=await io.read(backup+file);
 const count=()=>doc.getRoot().listMeshes().flatMap(m=>m.listPrimitives()).reduce((a,p)=>a+p.getIndices().getCount()/3,0);
 const before=count();
 await doc.transform(dedup(),simplify({simplifier:MeshoptSimplifier,ratio:.26,error:.003}),prune());
 console.log(id,before,count());
 await io.write(dir+file,doc);
}
