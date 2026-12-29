// Abandoned Factory (once called Industrial District). Ground elevation 0, station platform -5.
export const MAP_HALF=46, SKY_COLOR=0xb8d4e2, PLATFORM=-5;
export const MAP_BOXES=[];
MAP_BOXES.floor=PLATFORM; // (as loadMap in maps.js does: the tools import this file directly)
function box(x,z,w,d,h,type='proxy',y=0){
  MAP_BOXES.push([x-w/2,y,z-d/2,x+w/2,y+h,z+d/2,type]);
}
for(const s of [-1,1]){
  box(46*s,0,.6,92,5,'boundary');
  box(0,46*s,92,.6,5,'boundary');
}
// Paving leaves two 4 x 10 m stairwells.
box(-21,0,50,92,.45,'paving',-.45);
box(27,0,38,92,.45,'paving',-.45);
box(6,0,4,44,.45,'paving',-.45);
box(6,0,4,44,1.15,'concrete',-1.6);
// The platform and the two open carriage doors are in metro world coordinates.
for (const [start,end] of [[-22,-17.5],[-16.2,18.9],[20.2,22]])
  box(3.86,(start+end)/2,.35,end-start,3.3,'proxy',PLATFORM);
box(1.06,0,.45,44,3.3,'proxy',PLATFORM);
for(const z of [-9.9,8.3])box(2.45,z,3.1,.45,3,'proxy',PLATFORM);
for(const s of [-1,1]){
  // Close the exposed cuts beyond the staircase, including the track bed.
  box(2.1,s*22.12,3.8,.24,5.5,'concrete',-5.6);
  box(9.1,s*22.12,2.2,.24,5.5,'concrete',-5.6);
}
box(2.6,0,3.1,44,.2,'proxy',-2.69);
box(.12,0,.25,44,5,'concrete',PLATFORM);
box(9.85,0,.25,44,5,'concrete',PLATFORM);
box(5,0,10,44,.15,'concrete',-5.32);
for(const [x,z] of [[-14,5],[-35,23],[16,-8],[37,20]])box(x,z,2.24,4.45,1.32,'wreck');

box(9.33,0,.32,44,5,'proxy',PLATFORM);
for(let z=-20;z<=20;z+=5)box(8.75,z,.85,.48,3,'proxy',PLATFORM);
for(const s of [-1,1]){
  box(6,s*39,4,14,.45,'paving',-.45);
  for(let i=0;i<20;i++)box(6,s*(22.25+i*.5),4,.5,(i+1)*.25,'concrete',PLATFORM);
  for(const x of [3.85,8.15]){
    box(x,s*27,.3,10,6,'concrete',PLATFORM);
    box(x,s*27,.16,10,.1,'rail',1);
    for(const z of [22.15,27,31.85])box(x,s*z,.15,.15,2.05,'pole',1);
  }
  box(6,s*22,4,.25,2.55,'concrete',-1.65);
  box(6,s*27,4.9,10.5,.18,'cont_red',3.05);
  box(6,s*22.1,4,.2,.1,'rail',.9);
  // Spawn screens and service roads
  for(const x of [-24,-5,21,38]){
    box(x,s*36,9,2.6,2.65,'cont_blue');
    box(x+5.5,s*35,1.9,1.9,1.85,'crate');
    box(x-3,s*33.6,.62,.62,.9,'drum');
  }
  box(13,s*29,5,.65,1.15,'barrier');
  box(-12,s*31,5,.6,1.05,'barrier');
  box(33,s*26,2.5,10,3.7,'truck_trailer');
  box(33,s*32.5,2.5,3,2.9,'truck_cab');
  box(40,s*15,2.6,10,2.6,'cont_green');
  box(38,s*11,1.3,1.3,1.3,'crate');
  box(38,s*2,6,.7,1.1,'barrier');
  box(20,s*23,6,2.5,2.6,'cont_red');
  box(18,s*21,1.5,1.5,1.5,'crate');
  box(-38,s*33,2.6,9,2.65,'cont_green');
  box(-33,s*37,4,.7,1.1,'barrier');
}
for(const [x,z] of [[12,19],[-18,-31]])box(x,z,2.8,1.5,2.4);
for(const [x,z] of [[15,17],[16.6,17],[15.9,18.4],[-6,-28],[-4.3,-28],[37,4],[38.7,4]])box(x,z,1.42,1.42,1.25);
for(const z of [-19,19])for(const x of [-4,17])box(x,z,.2,1.2,6);
// Imported facade and interior geometry, in game units.
import {WALLS} from './walls.js';
MAP_BOXES.push(...WALLS);
box(-42,12,2.5,9,2.6,'cont_blue');
box(-35,4,3.5,.7,1.1,'barrier');
box(-21,1,1.8,1.8,1.8,'crate');
box(-15,25,2.55,9,2.6,'cont_blue');
// Through hall, access from both ends.
for(const s of [-1,1]){
  box(26+s*6.9,0,.5,34,8,'warehouse');
  box(26+s*4.95,s*16.9,3.5,.45,7.7,'warehouse');
  box(26-s*4.95,s*16.9,3.5,.45,7.7,'warehouse');
  box(26,s*16.9,6.5,.45,3,'warehouse',4.7);
  box(26+s*4,s*4,2.4,3,2,'crate');
}
box(26,0,14,34,.25,'proxy',7.7);


box(25,-4,1.6,2,1.7,'crate');
// The hall model's storage deck (2026-12-21): drawn at 2.41..2.51 m wall to wall, it had no collision, so a
// player who climbed the crates and jumped up fell through it. From the 2 m crate's open edge a jump lands on it.
box(26,-7.005,13.3,7.55,.1,'proxy',2.41);
// Staggered cover through the yard.
for(const [x,z,w,d,t] of [[1,13,2.6,10,'cont_blue'],[10,4,9,2.6,'cont_blue'],[4.5,-8,2.6,9,'cont_red'],[11,-16,9,2.6,'cont_green'],[-6,2,8,2.6,'cont_green'],[-5,26,2.6,9,'cont_blue']]){
  // Open-ended freight containers with a continuous walkable deck.
  if(d>w){
    for(const side of [-1,1])box(x+side*(w/2-.07),z,.14,d,2.6,t);
  }else{
    for(const side of [-1,1])box(x,z+side*(d/2-.07),w,.14,2.6,t);
  }
  box(x,z,w,d,.13,'roof',2.6);
  box(x,z,w,d,.08,'catwalk');

  box(x+w/2+.95,z+(w>d?2:0),1.6,1.6,1.75,'crate'); // 1.75 (was 1.6): from it a jump clears the deck at 2.73
  for(let j=0;j<3;j++)box(x+(d>w?-2:-1)+j*(d>w?0:.68),z+d/2+.5+(d>w?j*.68:0),.62,.62,.9,'drum');
}
box(10,-6,2.5,9,3.7,'truck_trailer');
box(10,-12,2.5,3,2.9,'truck_cab');
for(const [x,z] of [[-3,-18],[12,14],[4,0],[-14,-2],[-26,6],[16,-1],[-30,31]])box(x,z,4,.6,1.12,'barrier');
for(const [x,z] of [[-28,33],[-10,-29],[36,-16]])box(x,z,2.64,1.5,1.45,'bin');
// Climbing steps (2026-12-21): a jump lifts the feet about 1.18 m, so a 0.9 m crate beside each tall crate
// (1.5-1.85 m) and the tall crate beside its container (2.6 m) make a way up. Containers without a tall crate
// get a pair: a 1.75 m crate against the container and a 0.9 m one beside it.
for(const [x,z] of [[-17.05,-35],[1.95,-35],[27.95,-35],[43.5,-33.55],[18,-19.75],[-17.05,35],[1.95,35],[27.95,35],[43.5,33.55],[18,19.75],
  [-19.6,1],[22,-2],[31.7,4],[4.55,13],[16.75,6],[6.75,-6.7],[17.75,-14],[0.25,4],[-1.45,26]])box(x,z,1,1,.9,'crate');
for(const [x,z,dx,dz] of [[-35.9,-33,1,0],[-35.9,33,1,0],[-39.95,12,1,0],[-12.92,25,1,0],[42.1,-13,1,0],[42.1,13,1,0]]){
  box(x,z,1.6,1.6,1.75,'crate');
  box(x+dx*1.3,z+dz*1.3,1,1,.9,'crate');
}
// The narrow gap between the west wall and the factory block at z -25.3..-8.6 (2026-12-21): closed, the
// building now meets the wall (drawn by factoryGapFill in public/js/factory_v2.js).
box(-44.93,-16.96,1.54,16.64,8);
// Drums lying on their side: solid since 2026-12-29 (they were only drawn, and one walked through them). Drawn by decay.js.
for(const [x,z,w,d] of [[23.46,-12.01,.9,.54],[23.08,2.01,.54,.9],[24.1,-6.97,.54,.9],[27.26,-1.17,.9,.54],[23.66,14.6,.54,.9],[-34.34,-21.74,.9,.54],[-11.66,41.06,.54,.9],
  [-44.83,15.19,.54,.9],[1.82,-40.03,.9,.54],[-7.22,-21.24,.9,.54],[1.77,22.09,.54,.9],[13.31,23.12,.9,.54],[-34.4,-42.53,.9,.54],[-3.4,41.92,.54,.9]])box(x,z,w,d,.47,'fallen');
box(-24,-16.05,1.6,.9,.58,'fallen'); // (one of the factory model's own)
const team=s=>[-36,-29,-22,-14,-7,0,8,16,25,34].map(x=>[x,s*42]);
export const SPAWNS={A:team(-1),B:team(1),FFA:[...team(-1),...team(1),[-37,21],[-27,1],[15,10],[37,-7],[37,7],[14,-25],[-1,23]]};
// For the bots: they walk at street level, so the two stairwells are closed to them; some cross through the station instead,
// from one mouth (z = +-in) to the other along x (server/room.js).
export const BOTS={closed:[[4,-32,8,-22],[4,22,8,32]],side:20,tunnel:{x:5.65,in:33.7,out:33.6,
  train:{x:3.9,aisle:2.7,doors:[-16.85,19.55]}}}; // west of train.x one stands in the parked train, and gets out by the nearer door only
