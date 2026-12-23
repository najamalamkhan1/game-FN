import {chromium} from '../Industrial-District/test/node_modules/playwright-core/index.mjs';
process.env.FIRELINE_HOST='127.0.0.1';
process.env.PORT='39175';
await import('./server/index.js');
let browser;
try{
browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-unsafe-swiftshader']});
const p=await browser.newPage({viewport:{width:1280,height:720}});
p.on('pageerror',e=>console.log(e.message));p.on('console',m=>{if(m.type()==='error')console.log(m.text().slice(0,250))});
await p.route('**/js/main.js',route=>route.fulfill({contentType:'application/javascript',body:`
import * as THREE from 'three';
import {buildWorld} from './world.js';
const scene=new THREE.Scene(),renderer=new THREE.WebGLRenderer({antialias:true}),camera=new THREE.PerspectiveCamera(78,16/9,.05,700);
renderer.setSize(1280,720);renderer.toneMapping=THREE.NeutralToneMapping;renderer.shadowMap.type=THREE.PCFSoftShadowMap;renderer.shadowMap.enabled=true;renderer.shadowMap.autoUpdate=false;
document.body.replaceChildren(renderer.domElement);
import {loadCharacters,makeCharacter,poseCharacter} from './characterModels.js';
import {loadWeaponModels} from './weaponModels.js';
import {setPlayerGun} from './models.js';
const actors=[];
const world=buildWorld(scene,renderer);
window.lineup=async()=>{
 await Promise.all([loadCharacters(),loadWeaponModels()]);
 for(const [i,id] of ['division','mask','velikan','scout'].entries()){
 const actor=makeCharacter(['sarge','dash','atlas','breach'][i]);setPlayerGun(actor,'ar');scene.add(actor);actors.push(actor);
 actor.position.set(3+i*1.35,0,40);actor.rotation.y=Math.PI-.32;
 for(let j=0;j<22;j++)poseCharacter(actor,{speed:0,alive:true,dt:1/30},actor.userData.gun);
 }
};
window.shot=async(a,b)=>{await world.ready;camera.position.set(...a);camera.lookAt(...b);world.update(camera.position);world.unseen.hide(camera,renderer.shadowMap.needsUpdate);renderer.render(scene,camera);world.unseen.show();return renderer.info.render};
`}));
await p.goto('http://127.0.0.1:39175/');
for(const [n,a,b] of [['car',[-10,1.5,7],[-14,.7,5]],['tanker',[23,2,-29],[33,1.5,-28]],['gap',[5.3,-3.45,19.3],[8,-3.4,22]],['door',[5.5,-3.4,-16.85],[2,-3.5,-16.85]],['yard',[14,12,37],[-8,2,-6]],['ground',[9.5,1.65,24],[-11,2,0]],['station',[5.5,-3.4,19],[5.5,-3.5,0]],['hall',[26,1.6,18],[26,2,0]],['street',[-13,1.6,3],[-32,3,1]],['steps',[6,1.6,33],[6,-4,22]]]){
 console.log(n,await p.evaluate(([a,b])=>window.shot(a,b),[a,b]));
 await p.screenshot({path:'../Industrial-District/'+n+'.jpg'});
}
await p.evaluate(async()=>{await window.lineup();await window.shot([5,1.05,42.45],[5,.95,40])});
await p.screenshot({path:'../Industrial-District/actors.jpg'});
await browser.close();process.exit(0);
}catch(e){console.error(e);await browser?.close();process.exit(1)}
