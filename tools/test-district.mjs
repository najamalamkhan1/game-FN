import {MAP_BOXES as boxes,SPAWNS} from '../shared/map.js';
import {makeBody,stepBody,bodyCollides,raycastMap} from '../shared/physics.js';
import {navOf} from '../server/nav.js';
import {loadMap} from '../shared/maps.js';
import assert from 'node:assert/strict';
for(const [x,z] of SPAWNS.FFA)for(let i of [-.5,.5])for(let j of [-.5,.5])assert(!bodyCollides(boxes,x+i,0,z+j,1.85),[x,z].join());
for(const s of [1,-1]){
 const b=makeBody(5.45,0,s*34);
 let low=0;
 for(let j=0;j<690;j++){
   stepBody(b,{mx:0,mz:-s},1/60,boxes);
   low=Math.min(low,b.y);
 }
 console.log(b.z,b.y,low);
 assert(low===-5 && b.y===0 && -s*b.z>33);
}
assert(raycastMap(boxes,5.5,-3,0,0,1,0,20).t<3);
const {findPath}=navOf(await loadMap('factory'));
for(let i=0;i<10;i++)assert(findPath(...SPAWNS.A[i],...SPAWNS.B[i])?.length);
console.log('District traversal, spawns, raycast and bot paths passed');
