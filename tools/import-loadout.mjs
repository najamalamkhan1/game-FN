import {NodeIO} from '@gltf-transform/core';
import {ALL_EXTENSIONS} from '@gltf-transform/extensions';
import {dedup,prune,textureCompress,simplify,weld} from '@gltf-transform/functions';
import {MeshoptSimplifier} from 'meshoptimizer';
import sharp from 'sharp';
import fs from 'node:fs';
await MeshoptSimplifier.ready;
const io=new NodeIO().registerExtensions(ALL_EXTENSIONS);
const dir='../Industrial-District/original-loadout/',dest='public/models/local/';
fs.mkdirSync(dest,{recursive:true});
const files={velikan:'codmw2_',division:'eft_-_black',scout:'eft_-_shturman',mask:'hunk_',ar:'ak_47_',smg:'tpm_',lmg:'m60_',shotgun:'shotgun.',sniper:'sniper.',pistol:'g17_',grenade:'grenade.',wreck:'old_rusty_car_3'};
for(const [id,start] of Object.entries(files)){
 if(process.argv.length>2&&!process.argv.slice(2).includes(id))continue;
 const file=fs.readdirSync(dir).find(n=>n.startsWith(start)&&n.endsWith('.glb'));if(!file)continue;
 const doc=await io.read(dir+file),root=doc.getRoot(),skin=root.listSkins().length;
 const count=()=>root.listMeshes().flatMap(m=>m.listPrimitives()).reduce((a,p)=>a+p.getIndices().getCount()/3,0);
 const ratio=Math.min(1,(skin?23000:id==='wreck'?30000:9000)/count());
 await doc.transform(dedup(),weld(),simplify({simplifier:MeshoptSimplifier,ratio,error:.005}),prune(),textureCompress({encoder:sharp,targetFormat:'webp',resize:skin?[768,768]:[1024,1024],quality:82}));
 await io.write(dest+id+'.glb',doc); console.log(id,count(),fs.statSync(dest+id+'.glb').size);
}
