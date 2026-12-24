import {Room,TICK} from '../server/room.js';
import {MAP_BOXES as boxes,SPAWNS} from '../shared/map.js';
import {loadMap} from '../shared/maps.js';
import {makeBody,stepBody,bodyCollides} from '../shared/physics.js';
import assert from 'node:assert/strict';
for(const z of [-16.85,19.55]){
 const b=makeBody(5,-5,z);for(let j=0;j<25;j++)stepBody(b,{mx:-1,mz:0},1/60,boxes);
 assert(b.x<3.6 && b.x>1.2,b.x);
}
for(const [x,z] of [[1,13],[10,4],[4.5,-8],[11,-16],[-6,2],[-5,26]])assert(!bodyCollides(boxes,x,.08,z,1.8));
let ok=0;
for(const [x,z] of [...SPAWNS.A,...SPAWNS.B]){
 const room=new Room({map:await loadMap('factory'),mode:'tdm'}),p=room.newPlayer({id:1,bot:true});room.players.set(1,p);p.team=z>0?'B':'A';room.spawn(p);p.body=makeBody(x,0,z);p.ai.crossing=true;p.ai.exitSide=-Math.sign(z);
 let low=0;
 for(let j=0;j<30*TICK;j++){
  room.botThink(p,100+j/TICK);low=Math.min(low,p.body.y);
  if(low===-5&&p.body.y===0&&p.body.z*z<0)break;
 }
 room.destroy();
 if(low===-5&&p.body.y===0&&p.body.z*z<0)ok++;else console.log('stuck',x,z,p.body.x,p.body.z,low)
}
console.log('bot routes',ok);assert.equal(ok,20);

// Test entry through both ends and solid side walls of the freight passages.
for(const [x,z,axis] of [[1,13,'z'],[10,4,'x'],[4.5,-8,'z'],[11,-16,'x'],[-6,2,'x'],[-5,26,'z']]){
  for(const sign of [-1,1]){
    const b=makeBody(x,0,z); b[axis]-=sign*5.6;
    for(let j=0;j<117;j++)stepBody(b,{mx:axis==='x'?sign:0,mz:axis==='z'?sign:0},1/60,boxes);
    assert((b[axis]-(axis==='x'?x:z))*sign>5.1,'blocked container '+[x,z,sign]);
  }
  const b=makeBody(x,.08,z);
  for(let j=0;j<35;j++)stepBody(b,{mx:axis==='z'?1:0,mz:axis==='x'?1:0},1/60,boxes);
  assert(Math.hypot(b.x-x,b.z-z)<1.15);
}



// Replay rounded client updates through the authoritative server on both ramps.
for(const sign of [-1,1]){
 const room=new Room({map:await loadMap('factory'),mode:'tdm'});
 try {
  const player=room.newPlayer({id:2,bot:false});
  player.alive=true;
  player.body=makeBody(5.5,0,sign*34);
  const local=makeBody(5.5,0,sign*34);
  room.send=(_,msg)=>assert.notEqual(msg.t,'correct','unexpected correction at '+local.z);
  for(let i=0;i<690;i++){
   stepBody(local,{mx:0,mz:-sign},1/60,boxes);
   if(i%2)room.onState(player,{x:5.5,y:+local.y.toFixed(3),z:+local.z.toFixed(3)});
  }
  assert(player.body.z*sign<-33);
  let rejected=false;
  room.send=(_,msg)=>{rejected=msg.t==='correct'};
  player.body=makeBody(1.7,.08,13);
  room.onState(player,{x:2.18,y:.08,z:13});
  assert(rejected);
 } finally {room.destroy()}
}
console.log('Train doors, freight passages, fixed walls and client/server stair traversal passed');
