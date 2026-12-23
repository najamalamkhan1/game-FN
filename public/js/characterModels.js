// Rigged, animated fighters (Mixamo characters + animations, converted to GLB).
// Two animation layers per character, like most shooters:
//   lower body: idle / run in 4 directions / crouch idle + crouch walk in 4 directions / jump
//   upper body: aim / crouch aim / fire / reload
// Death plays on the whole body. Each instance has its own skeleton and AnimationMixer.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';

export const CHARACTER_FILES = { sarge: 'sarge', dash: 'dash', atlas: 'atlas', breach: 'breach', whisper: 'whisper' };
const ANIMS = ['idle', 'run', 'runBack', 'runLeft', 'runRight', 'crouchIdle', 'crouchFwd', 'crouchBack', 'crouchLeft', 'crouchRight', 'jump', 'death', 'fire', 'reload'];
const HEIGHT = 1.8;
// The files hold only the bones the movements were made for (tools/mapv2/bones_only.mjs); how tall the body on them was, and where its soles were:
const BODY = { sarge: [1.8157553, -0.0113592], dash: [1.8497345, 0.0004395], atlas: [1.7800215, -0.0010059], breach: [1.793833, -0.0010831], whisper: [1.7873139, -0.0008821] };
const UPPER = /(Spine|Neck|Head|Shoulder|Arm|Hand|Thumb|Index|Middle|Ring|Pinky)/;

import {dress} from './retarget.js';
import {applySkin} from './skins.js';
import {wornOutfit} from './cloth.js';
import {addBands} from './armband.js';
import {curl} from './fingers.js';
import {pistolArms,restArms,holdPistol,holdFore} from './pistol_hold.js';
const skins=new Map();
const outfits={sarge:'hf_sarge',dash:'hf_dash',atlas:'hf_atlas',breach:'hf_breach',whisper:'hf_whisper'}; // original Higgsfield (Meshy) fighters
const templates = new Map(); // fighter -> { scene, scale, offsetY }
const clips = {};
let loadPromise = null, allClips = false;
const arrived = new Set();
export const fighterReady = (id) => arrived.has(id) && charactersReady(); // body, outfit and the first movements are in

// first: the fighter standing in the lobby, asked for before the others; onFirst is called as soon as it can be shown
export function loadCharacters(first = 'sarge', onFirst = () => {}) {
  if (loadPromise) return loadPromise;
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  const own = [], early = (id, job) => { if (id === first) own.push(job); return job; }, order = (list, id) => [...list].sort((a, b) => (id(b) === first) - (id(a) === first));
  const jobs = order(new Set(Object.values(outfits)), (n) => n.slice(3)).map((name) => early(name.slice(3), (async()=>{
    const gltf=await loader.loadAsync('/models/local/'+name+'.glb');
    await wornOutfit(gltf.scene,name.slice(3)).catch((e)=>console.warn('worn look failed',name,e)); // dust, grime, folds (cloth.js)
    skins.set(name,gltf.scene);
  })()));
  for (const [id, file] of order(Object.entries(CHARACTER_FILES), (e) => e[0])) {
    jobs.push(early(id, loader.loadAsync(`/models/characters/${file}.glb`).then((g) => {
      const scene = g.scene;
      scene.updateMatrixWorld(true);
      templates.set(id, { scene, scale: HEIGHT / BODY[id][0], offsetY: -BODY[id][1] });
    }).catch((e) => console.warn('character failed', id, e))));
  }
  for (const a of ANIMS) {
    jobs.push(early(a === 'idle' || a === 'run' ? first : '', loader.loadAsync(`/models/characters/anim_${a}.glb`).then((g) => {
      const clip = g.animations[0];
      if (!clip) return;
      clip.name = a;
      // the game moves the player; keep the hips in place (only death keeps its drop)
      if (a !== 'death') clip.tracks = clip.tracks.filter((t) => !/Hips\.position$/.test(t.name));
      clips[a] = clip;
    }).catch((e) => console.warn('animation failed', a, e))));
  }
  Promise.all(own).then(() => { arrived.add(first); onFirst(); }).catch(() => {});
  loadPromise = Promise.all(jobs).then(() => { allClips = true; for (const id of Object.keys(CHARACTER_FILES)) arrived.add(id); });
  return loadPromise;
}

export function charactersReady() { return templates.size > 0 && clips.idle && clips.run; }

// Mixamo names bones "mixamorig:Hips", "mixamorig1:Hips", "mixamorig9:Hips"... per character.
// Rename tracks to this character's bones and split them into lower / upper body variants.
const baseName = (n) => n.replace(/^mixamorig\d*:?/, '');
const retargeted = new Map();
function clipsFor(fighter, inner) {
  if (retargeted.has(fighter)) return retargeted.get(fighter);
  const bones = new Map();
  // first match wins: the animated Mixamo skeleton comes before any dressed outfit, whose
  // own bones (e.g. Meshy rigs) can carry the very same names
  inner.traverse((o) => { if (o.isBone && !bones.has(baseName(o.name))) bones.set(baseName(o.name), o.name); });
  const out = {};
  for (const [name, clip] of Object.entries(clips)) {
    const full = [], lower = [], upper = [];
    for (const t of clip.tracks) {
      const dot = t.name.lastIndexOf('.');
      const base = baseName(t.name.slice(0, dot));
      const target = bones.get(base);
      if (!target) continue;
      const nt = t.clone();
      nt.name = target + t.name.slice(dot);
      full.push(nt);
      (UPPER.test(base) ? upper : lower).push(nt);
    }
    out[name] = new THREE.AnimationClip(name, clip.duration, full);
    out[name + ':lower'] = new THREE.AnimationClip(name + ':lower', clip.duration, lower);
    out[name + ':upper'] = new THREE.AnimationClip(name + ':upper', clip.duration, upper);
  }
  if (allClips) retargeted.set(fighter, out); // (the lobby's fighter is made while most movements are still on their way)
  return out;
}

function findBone(root, part) {
  let found = null;
  root.traverse((o) => { if (!found && o.isBone && baseName(o.name) === part) found = o; });
  return found;
}

// Returns a Group facing -Z with userData.char, or null if not loaded yet.
export function makeCharacter(fighter,skin='default') {
  const t = templates.get(fighter);
  if (!t || !charactersReady() || !skins.has(outfits[fighter])) return null; // (without its outfit nothing would be seen)
  const inner = SkeletonUtils.clone(t.scene);
  const outfit=skins.get(outfits[fighter]);
  let bands=[],fingers=null;
  const worn=dress(inner,outfit);fingers=worn.userData.fingers;bands=addBands(outfit,worn);if(skin!=='default')applySkin(worn,skin); // camo skin (skins.js)
  inner.scale.setScalar(t.scale);
  inner.position.y = t.offsetY * t.scale;
  inner.rotation.y = Math.PI; // Mixamo faces +Z, the game faces -Z
  const root = new THREE.Group();
  root.add(inner);
  const mixer = new THREE.AnimationMixer(inner);
  const mine = clipsFor(fighter, inner);
  const act = (name, once) => {
    const clip = mine[name];
    if (!clip || !clip.tracks.length) return null;
    const a = mixer.clipAction(clip);
    if (once) { a.setLoop(THREE.LoopOnce, 1); a.clampWhenFinished = true; }
    a.enabled = true; a.setEffectiveWeight(0); a.play();
    return a;
  };
  const lower = {}, upper = {};
  for (const n of ['idle', 'run', 'runBack', 'runLeft', 'runRight', 'crouchIdle', 'crouchFwd', 'crouchBack', 'crouchLeft', 'crouchRight', 'jump']) lower[n] = act(n + ':lower');
  upper.aim = act('idle:upper');
  upper.crouchAim = act('crouchIdle:upper');
  upper.fire = act('fire:upper');
  upper.reload = act('reload:upper');
  const death = act('death', true);
  const c = {
    mixer, lower, upper, death, inner, bands, fingers,
    curLower: 'idle', curUpper: 'aim', dead: false,
    weights: new Map(),
    rightHand: findBone(inner, 'RightHand'),
    leftHand: findBone(inner, 'LeftHand'),
    rightKnuckle: findBone(inner, 'RightHandMiddle1') || findBone(inner, 'RightHandIndex1'),
    leftKnuckle: findBone(inner, 'LeftHandMiddle1') || findBone(inner, 'LeftHandIndex1'),
  };
  c.pistol = pistolArms((n) => findBone(inner, n));
  root.userData.char = c;
  setWeight(lower.idle, 1); setWeight(upper.aim, 1);
  return root;
}

function setWeight(a,w){if(a){a.enabled=w>0;a.setEffectiveWeight(w);}}

// Blend smoothly toward the wanted action in one layer
function blendLayer(c, layer, want, dt, speed = 10) {
  const k = 1-Math.exp(-dt*speed);
  for (const [name, a] of Object.entries(layer)) {
    if (!a) continue;
    const target = name === want ? 1 : 0;
    const w = a.getEffectiveWeight();
    if(!target && !w){a.enabled=false;continue;}
    a.enabled=true;
    const nw = w + (target - w) * k;
    a.setEffectiveWeight(nw < 0.001 ? 0 : nw);
  }
}

const vA = new THREE.Vector3(), vB = new THREE.Vector3(), vC = new THREE.Vector3(), vK = new THREE.Vector3();
const vD = new THREE.Vector3(), vE = new THREE.Vector3(), qA = new THREE.Quaternion(), qB = new THREE.Quaternion();
const HANDLE = new THREE.Vector3(0, -0.06, 0.03); // pistol-grip position in gun space (meters)

// centre of the palm: halfway between the wrist bone and the middle-finger knuckle
function palm(wrist, knuckle, out) {
  wrist.getWorldPosition(out);
  if (knuckle) { knuckle.getWorldPosition(vK); out.lerp(vK, 0.55); }
  return out;
}

const FIST = [[1.0, 1.2], [1.05, 1.25]]; // right and left hand around the pistol: knuckles, middle joints (radians)
function close(c, right, left) { if (c.fingers) { curl(c.fingers.Right, FIST[0][0] * right, FIST[0][1] * right); curl(c.fingers.Left, FIST[1][0] * left, FIST[1][1] * left); } }

// state: { speed, vf, vr (local forward/right velocity), crouch, alive, air, reloading, firing, dt }
export function poseCharacter(model, state, gun) {
  const c = model.userData.char;
  const { dt } = state;
  if (!state.alive) {
    if (!c.dead && c.death) {
      c.dead = true;
      c.death.reset(); c.death.setEffectiveWeight(1); c.death.play();
    }
    blendLayer(c, c.lower, null, dt, 14);
    blendLayer(c, c.upper, null, dt, 14);
  } else {
    if (c.dead) { c.dead = false; if (c.death) c.death.setEffectiveWeight(0); }
    // lower body
    let low;
    const moving = state.speed > 0.8;
    if (state.air) low = 'jump';
    else if (state.crouch) {
      if (!moving) low = 'crouchIdle';
      else if (Math.abs(state.vf) >= Math.abs(state.vr)) low = state.vf >= 0 ? 'crouchFwd' : 'crouchBack';
      else low = state.vr >= 0 ? 'crouchRight' : 'crouchLeft';
    } else if (!moving) low = 'idle';
    else if (Math.abs(state.vf) >= Math.abs(state.vr) * 0.8) low = state.vf >= 0 ? 'run' : 'runBack';
    else low = state.vr >= 0 ? 'runRight' : 'runLeft';
    if (!c.lower[low]) low = state.crouch ? 'crouchIdle' : 'idle';
    if(low!==c.curLower){
      const prev=c.lower[c.curLower],next=c.lower[low];
      if(next&&prev&&moving)next.time=(prev.time/prev.getClip().duration%1)*next.getClip().duration;
      c.curLower=low;
    }
    blendLayer(c,c.lower,low,dt,12);
    const rate = state.crouch ? state.speed / 3 : state.speed / 5.5;
    for (const n of ['run', 'runBack', 'runLeft', 'runRight', 'crouchFwd', 'crouchBack', 'crouchLeft', 'crouchRight']) if (c.lower[n]) c.lower[n].timeScale = Math.max(0.6, Math.min(1.5, rate));
    // upper body
    let up = state.crouch ? 'crouchAim' : 'aim';
    if (state.reloading && c.upper.reload) up = 'reload';
    else if (state.firing && c.upper.fire) up = 'fire';
    if (up === 'reload' && c.curUpper !== 'reload') c.upper.reload.reset();
    c.curUpper = up;
    blendLayer(c, c.upper, up, dt, 16);
  }
  if (c.pistol) restArms(c.pistol);
  c.mixer.update(dt);
  if (gun && gun.userData.grip && c.pistol) { holdPistol(model, c.pistol, gun.userData.grip, gun, { alive: state.alive, two: !state.reloading, firing: state.firing, dt }); close(c, 1, c.pistol.left); return; }
  if (c.pistol) c.pistol.on = c.pistol.left = 0;
  // pack guns: right grip in the right palm, turned so the left grip points at the left palm
  if (gun && gun.userData.leftGrip && c.rightHand && c.leftHand) {
    model.updateMatrixWorld(true);
    palm(c.rightHand, c.rightKnuckle, vA);
    palm(c.leftHand, c.leftKnuckle, vB);
    model.worldToLocal(vA); model.worldToLocal(vB);
    const d = vB.sub(vA).normalize();
    const lg = vC.copy(gun.userData.leftGrip).normalize();
    qA.setFromUnitVectors(lg, d);
    // roll around the hand-to-hand line so the gun's top stays as close to up as possible
    const up = vK.set(0, 1, 0).applyQuaternion(qA);
    const pu = up.sub(vD.copy(d).multiplyScalar(up.dot(d)));
    const pw = vE.set(0, 1, 0).sub(vD.copy(d).multiplyScalar(d.y));
    if (pu.lengthSq() > 1e-6 && pw.lengthSq() > 1e-6) {
      pu.normalize(); pw.normalize();
      const ang = Math.atan2(vD.crossVectors(pu, pw).dot(d), pu.dot(pw));
      qB.setFromAxisAngle(d, ang);
      qA.premultiply(qB);
    }
    gun.quaternion.copy(qA);
    gun.position.copy(vA);
    gun.scale.setScalar(1);
    const on = c.pistol ? holdFore(model, c.pistol, gun, state) : 0; c.grip = (c.grip ?? 0) + ((state.alive ? 1 : 0) - (c.grip ?? 0)) * (1 - Math.exp(-dt * 12));
    if (c.fingers) { curl(c.fingers.Right, 0.95 * c.grip, 1.15 * c.grip); curl(c.fingers.Left, 1.0 * on, 1.15 * on); }
    return;
  }
  close(c, 0, 0);
  // gun: its handle in the right palm, the barrel passing through the left palm
  if (gun && c.rightHand && c.leftHand) {
    model.updateMatrixWorld(true);
    palm(c.rightHand, c.rightKnuckle, vA);
    palm(c.leftHand, c.leftKnuckle, vB);
    const dir = vB.clone().sub(vA).normalize();
    vC.copy(vA).sub(dir); // +Z away from the left palm, so the muzzle (-Z) points through it
    gun.position.copy(model.worldToLocal(vA.clone()));
    gun.up.set(0, 1, 0);
    gun.lookAt(vC);
    // the palm holds the handle, which sits below and slightly behind the gun's origin
    const h = gun.userData.handle || HANDLE;
    gun.updateMatrixWorld(true);
    const off = h.clone().applyQuaternion(gun.quaternion).multiply(gun.scale);
    gun.position.sub(off);
  }
}
