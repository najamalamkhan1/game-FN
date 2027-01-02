// Rigged, animated fighters (Mixamo characters + animations, converted to GLB).
// Two animation layers per character, like most shooters:
//   lower body: idle / run in 4 directions / crouch idle + crouch walk in 4 directions / jump
//   upper body: aim / crouch aim / fire / reload
// Death plays on the whole body. Each instance has its own skeleton and AnimationMixer.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';

export const CHARACTER_FILES = { sarge: 'sarge', dash: 'dash', atlas: 'atlas', breach: 'breach', whisper: 'whisper', ranger: 'ranger' };
const ANIMS = ['idle', 'run', 'runBack', 'runLeft', 'runRight', 'crouchIdle', 'crouchFwd', 'crouchBack', 'crouchLeft', 'crouchRight', 'jump', 'death', 'fire', 'reload'];
const HEIGHT = 1.8;
// Standing upright, helmets reached 1.98 m; the box for shots ends at 1.84. So much smaller or bigger, all end near it.
const SIZE = { sarge: 0.975, dash: 0.945, atlas: 0.94, breach: 1.02, whisper: 0.985, ranger: 1.02 };
// The files hold only the bones the movements were made for (tools/mapv2/bones_only.mjs); how tall the body on them was, and where its soles were:
const BODY = { sarge: [1.8157553, -0.0113592], dash: [1.8497345, 0.0004395], atlas: [1.7800215, -0.0010059], breach: [1.793833, -0.0010831], whisper: [1.7873139, -0.0008821], ranger: [1.8, 0] }; // (Ranger's bones have his own body's lengths)
// Lifts each fighter so that the boots stand on the ground, in metres (measured on the lowest corner, standing: hips are lower there than at rest, and boots differ)
const BOOTS = { sarge: 0.068, dash: 0.09, atlas: 0.062, breach: 0.035, whisper: 0.055, ranger: -0.034 };
const UPPER = /(Spine|Neck|Head|Shoulder|Arm|Hand|Thumb|Index|Middle|Ring|Pinky)/;

import {WEAPONS} from '/shared/weapons.js';
import {dress} from './retarget.js';
import {applySkin} from './skins.js';
import {wornOutfit} from './cloth.js';
import {addBands} from './armband.js';
import {curl} from './fingers.js';
import {pistolArms,restArms,holdPistol,holdFore,holdLong} from './pistol_hold.js';
const skins=new Map();
const outfits={sarge:'hf_sarge',dash:'hf_dash',atlas:'hf_atlas',breach:'hf_breach',whisper:'hf_whisper',ranger:'hf_ranger'}; // original Higgsfield (Meshy) fighters; Ranger was made in Blender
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
    if (name !== 'hf_ranger') /* (his own pictures have the dirt) */ await wornOutfit(gltf.scene,name.slice(3)).catch((e)=>console.warn('worn look failed',name,e)); // dust, grime, folds (cloth.js)
    skins.set(name,gltf.scene);
  })()));
  for (const [id, file] of order(Object.entries(CHARACTER_FILES), (e) => e[0])) {
    jobs.push(early(id, loader.loadAsync(`/models/characters/${file}.glb`).then((g) => {
      const scene = g.scene;
      scene.updateMatrixWorld(true);
      templates.set(id, { scene, scale: HEIGHT * SIZE[id] / BODY[id][0], offsetY: BOOTS[id] * BODY[id][0] / HEIGHT - BODY[id][1] });
    }).catch((e) => console.warn('character failed', id, e))));
  }
  for (const a of ANIMS) {
    jobs.push(early(a === 'idle' || a === 'run' ? first : '', loader.loadAsync(`/models/characters/anim_${a}.glb`).then((g) => {
      const clip = g.animations[0];
      if (!clip) return;
      clip.name = a;
      const way = clip.tracks.find((t) => /Hips\.position$/.test(t.name))?.values; // how far a pair of steps goes
      if (way) stride[a] = Math.hypot(way.at(-3) - way[0], way.at(-1) - way[2]);
      // the game moves the player: of the hips' way only their height is kept, as a share of how high they are on that skeleton (death keeps all).
      // Without it runners' feet are some 8 cm above the ground, those of crouching fighters 20
      if (a !== 'death') {
        const t = clip.tracks.find((q) => /Hips\.position$/.test(q.name)); clip.tracks = clip.tracks.filter((q) => q !== t);
        let high = 0; g.scene.traverse((o) => { if (!high && baseName(o.name) === 'Hips') high = o.position.y; });
        if (t && a !== 'jump' && high) clip.hips = { times: t.times, high: t.values.filter((_, i) => i % 3 === 1).map((y) => y / high) };
      }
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
const retargeted = new Map(), chests = new Map();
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
    if (clip.hips) {
      const { x, y, z } = findBone(inner, 'Hips').position, t = new THREE.VectorKeyframeTrack(bones.get('Hips') + '.position', clip.hips.times, [...clip.hips.high].flatMap((h) => [x, y * h, z]));
      full.push(t); lower.push(t);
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

// The Iron Commander's shoulder boards: gold with a red edge, laid on the cloth (looked for from just above it: the helmet is over it), and held by the bones
// of his shoulders. Only he has them (main.js): the Iron skin a player earns is the black uniform alone.
const RANK = { gold: new THREE.MeshStandardMaterial({ color: 0x8a6a2e, roughness: 0.6 }), red: new THREE.MeshStandardMaterial({ color: 0x6a1611, roughness: 0.9 }) };
export function rankBoards(root) {
  const c = root.userData.char; if (!c) return root; c.mixer.update(0); root.updateMatrixWorld(true);
  const V = THREE.Vector3, at = (n) => findBone(c.inner, n).getWorldPosition(new V()), neck = at('Neck'), cloth = []; c.inner.traverse((o) => { if (o.isSkinnedMesh) { o.computeBoundingSphere(); cloth.push(o); } });
  const down = new V(0, -1, 0), on = (p, top) => new THREE.Raycaster(p.setY(top), down, 0, 0.6).intersectObjects(cloth, false)[0]?.point;
  for (const s of ['Left', 'Right']) {
    const arm = at(s + 'Arm'), top = arm.y + 0.2, a = on(arm.clone().lerp(neck, -0.1), top), b = on(arm.clone().lerp(neck, 0.22), top); if (!a || !b) continue;
    const g = new THREE.Group(), x = b.clone().sub(a).normalize(), z = x.clone().cross(new V(0, 1, 0)).normalize(), y = z.clone().cross(x); g.name = 'rank';
    for (const [m, w, h, d, up] of [['red', 0.082, 0.008, 0.046, 0], ['gold', 0.074, 0.01, 0.036, 0.002]]) { const q = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), RANK[m]); q.position.y = up; q.castShadow = true; g.add(q); }
    for (const k of [-0.022, 0, 0.022]) { const q = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.004, 6), RANK.red); q.position.set(k, 0.009, 0); g.add(q); }
    g.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z)); g.position.copy(a).add(b).multiplyScalar(0.5);
    const mid = on(g.position.clone(), top); if (mid) g.position.y = Math.max(g.position.y, mid.y); g.position.addScaledVector(y, 0.003); root.parent?.updateMatrixWorld(true); findBone(c.inner, s + 'Shoulder').attach(g);
  }
  return root;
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
    curUpper: 'aim', dead: false, size: t.scale, going: 0, low: false, phase: Math.random(), hip: 0, hipTo: 0, look: 0, tall: 0, chin: 0, side: 0, nod: 0, waist: 0, tilt: 0, armsUp: 1, feet: null, turned: new Map(),
    hips: findBone(inner, 'Hips'), back: ['Spine', 'Spine1', 'Spine2'].map((n) => findBone(inner, n)), neck: findBone(inner, 'Head'), throat: findBone(inner, 'Neck'),
    arms: ['RightArm', 'LeftArm'].map((n) => findBone(inner, n)), collars: ['RightShoulder', 'LeftShoulder'].map((n) => findBone(inner, n)), level: 1,
    legs: ['Left', 'Right'].map((n) => ['UpLeg', 'Leg', 'Foot'].map((m) => findBone(inner, n + m))), baseY: inner.position.y, sink: SINK[fighter] || 0, down: LESS[fighter] ?? DOWN, rise: RISE[fighter] || 0, slide: 0,
    rightHand: findBone(inner, 'RightHand'),
    leftHand: findBone(inner, 'LeftHand'),
    rightKnuckle: findBone(inner, 'RightHandMiddle1') || findBone(inner, 'RightHandIndex1'),
    leftKnuckle: findBone(inner, 'LeftHandMiddle1') || findBone(inner, 'LeftHandIndex1'),
  };
  c.who = fighter; inner.updateMatrixWorld(true); c.faceRest = c.neck && c.neck.getWorldQuaternion(new THREE.Quaternion()); if (c.collars[0] && c.collars[1] && c.throat) { const up = spineUp(c).clone(); c.restSlope = [0, 1].map((i) => slope(c, i, up, sD)); }
  c.pistol = pistolArms((n) => findBone(inner, n));
  root.userData.char = c;
  c.chest = chests.get(fighter);
  if (!c.chest) { // how the chest is turned standing and crouching (for lean())
    c.chest = [[lower.crouchIdle, upper.crouchAim], [lower.idle, upper.aim]].map((pair) => {
      for (const a of pair) setWeight(a, 1); mixer.update(0); root.updateMatrixWorld(true); const q = c.back[2].getWorldQuaternion(new THREE.Quaternion()); for (const a of pair) setWeight(a, 0); return q;
    }).reverse(); if (allClips) chests.set(fighter, c.chest);
  }
  for (const n of MOVES) if (lower[n]) lower[n].timeScale = 0; // (legs() sets their time)
  setWeight(lower.idle, 1); setWeight(upper.aim, 1);
  return root;
}

function setWeight(a,w){if(a){a.enabled=w>0;a.setEffectiveWeight(w);}}

// Blend smoothly toward the wanted weights in one layer (name -> weight, together 1; none: all fade out)
function blendLayer(layer, want, k) {
  for (const [name, a] of Object.entries(layer)) {
    if (!a) continue;
    const target = want[name] || 0;
    const w = a.getEffectiveWeight();
    if(!target && !w){a.enabled=false;continue;}
    a.enabled=true;
    const nw = w + (target - w) * k;
    a.setEffectiveWeight(nw < 0.001 ? 0 : nw);
  }
}
const NONE = {};

// ---- legs ----
// The clips step in four directions. In between (W+D) the hips turn towards the way they go, up to about 60 degrees, and
// the back turns the same back again, so the chest keeps aiming. The steps go as fast as the ground passes below, and
// all clips are at the same moment of the step. Slower than PACE steps (pairs a second) they get smaller, not slower.
const MOVES = ['run', 'runBack', 'runLeft', 'runRight', 'crouchFwd', 'crouchBack', 'crouchLeft', 'crouchRight'], stride = {}; // metres per pair of steps
const PACE = { run: 1.75, crouch: 1 }, TURN = 0.95; // TURN: standing, the feet stay where they are until the body has turned this far (radians)
// How much of that way the standing foot really covers (measured on the ground); the rest would be sliding.
const GRIP = { runFwd: 0.96, runBack: 0.89, runLeft: 0.78, runRight: 0.88, crouchFwd: 0.91, crouchBack: 0.95, crouchLeft: 0.93, crouchRight: 0.93 };
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
function legs(c, { speed, vf, vr, crouch, air, yaw, fresh, dt }, k) {
  const kind = crouch ? 'crouch' : 'run', rest = crouch ? 'crouchIdle' : 'idle', longOf = (w) => (stride[kind === 'run' && w === 'Fwd' ? 'run' : kind + w] || 2) * c.size;
  if (air && c.lower.jump) { if (!c.air) c.lower.jump.time = 0; c.air = true; c.hipTo = 0; blendLayer(c.lower, { jump: 1 }, k); return; }
  c.air = false; c.low = crouch;
  let share = speed < 0.25 ? 0 : Math.min(1, speed / (PACE[kind] * longOf(c.way || 'Fwd'))), way = c.way || 'Fwd';
  if (share) { // which clip: ahead, back or to a side, each a little beyond its border before it changes
    const to = Math.atan2(vr, vf), off = Math.abs(to), edge = (at, inside) => at + (inside ? 0.12 : -0.12), side = way === 'Left' || way === 'Right';
    way = off < edge(0.98, way === 'Fwd') ? 'Fwd' : off > Math.PI - edge(0.98, way === 'Back') ? 'Back' : side && off > 2.9 ? way : to > 0 ? 'Right' : 'Left';
    c.hipTo = -wrap(to - { Fwd: 0, Back: Math.PI, Left: -Math.PI / 2, Right: Math.PI / 2 }[way]);
    c.way = way; c.feet = null;
    c.phase += dt * Math.min(3.1, speed / (longOf(way) * (GRIP[kind + way] || 1) * Math.max(share, 0.3))); // (faster than that looks like a cartoon)
  } else if (yaw !== undefined) { // standing: small steps once the body has turned too far over the feet
    c.feet ??= yaw + c.hip; let d = wrap(c.feet - yaw);
    if (Math.abs(d) > TURN) { c.stepping = true; d = Math.sign(d) * TURN; }
    if (c.stepping) { d -= Math.sign(d) * Math.min(Math.abs(d), dt * 4.5); share = 0.3; way = d > 0 ? 'Left' : 'Right'; c.phase += dt * 1.8; if (Math.abs(d) < 0.05) c.stepping = false; }
    c.feet = yaw + d; c.hipTo = c.hip = d;
  } else c.hipTo = 0;
  if (fresh) { c.feet = null; c.stepping = false; if (!share) c.hipTo = 0; c.hip = c.hipTo; }
  c.phase %= 1; c.going += ((c.way && share && speed >= 0.25 ? share : 0) - c.going) * k;
  for (const n of MOVES) if (c.lower[n]) c.lower[n].time = c.phase * c.lower[n].getClip().duration;
  const ahead = kind === 'run' && way === 'Fwd', much = ahead ? share + 3 * share * (1 - share) ** 4 : share; // (mixed half and half with standing, the run's steps come out shorter than half)
  blendLayer(c.lower, { [rest]: 1 - much, [ahead ? 'run' : kind + way]: much }, k);
}

// All of it is worked out with the turns of the bones alone, from the hips up: no matrices, it is done for everybody each frame.
const Q = () => new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0), RIGHT = new THREE.Vector3(), AHEAD = new THREE.Vector3(), AXIS = new THREE.Vector3();
const face = Q(), base = Q(), at = Q(), chest = Q(), spin = Q(), sway = Q();
// `at` is the turn of the bone's parent in the world; becomes the bone's own. by: list of [axis, angle] in the world's terms
function turnBone(c, bone, ...by) { // (what the animation wrote is put back before its next step)
  let kept = false; spin.copy(at).multiply(bone.quaternion);
  for (const [axis, angle] of by) if (Math.abs(angle) > 0.002) { if (!kept && !c.turned.has(bone)) c.turned.set(bone, bone.quaternion.clone()); kept = true; spin.premultiply(qB.setFromAxisAngle(axis, angle)); }
  if (kept) bone.quaternion.copy(at).invert().multiply(spin);
  at.copy(spin);
}
function onChest(c, bone, ...by) { // a bone some way above the chest
  at.copy(chest); const between = []; for (let b = bone.parent; b && b !== c.back[2]; b = b.parent) between.unshift(b);
  for (const b of between) at.multiply(b.quaternion); turnBone(c, bone, ...by);
}
// The recorded movements hold the rifle hunched: shoulders round, the head pushed forward and down. A trained soldier stands tall
// behind the gun, chin up. How far [the back, the neck] are straightened, standing, running and crouching; the arms give the back's
// part back, so the gun stays level.
// Behind a rifle the head is right of the middle and ahead of it; the box for shots is in the middle (hitboxes in shared/physics.js).
// The whole fighter is drawn this far to the left and back, metres [left, back].
const MIDDLE = { stand: [0.03, 0.06], run: [0.06, 0.09], crouch: [0.04, 0.1], creep: [0.07, 0.14], aside: [0.05, 0] }; // aside: running back or to a side
// The next two: how far back and head are straightened sideways; recorded, the upper back hangs 22 degrees over to the gun's side and the head 40.
// The last two: the small of the back turned forward and to the side over the hips (recorded, standing leans back 6 to 9 degrees); the chest gives half of it back.
const TALL = { stand: [0.04, 0.07, 0.33, 0.04, 0.2, 0.12], run: [0.02, 0.24, 0.33, 0.12], crouch: [0.16, 0.1, 0.2, 0.06] }; // (the cheek on the stock, the eye behind the sight)
const ARMS = [0.35, 1.3];
// The recorded rifle hold lifts the right shoulder to the ear and drops the left one (5 to 9 degrees up, 8 to 12 down). Here both collar bones come back to where
// they are on a body at rest and a little lower, so the neck runs down into the shoulders and the straps show. The arms then reach for the gun from there.
// `c.dropped` is what the right shoulder came down by: the gun stays at the height it had, where the eye and the sight meet (holdLong in pistol_hold.js).
const RELAX = { ranger: 0.05 }, RAISE = { ranger: 0.03 }, // (RAISE: his shoulders are further below his eyes than theirs)
  sU = new THREE.Vector3(), sD = new THREE.Vector3(), sG = new THREE.Vector3(), sS = new THREE.Vector3();
const slope = (c, i, up, out) => { c.collars[i].getWorldPosition(sS); c.arms[i].getWorldPosition(out).sub(sS); return Math.asin(Math.max(-1, Math.min(1, out.dot(up) / out.length()))); };
const spineUp = (c) => { c.back[1].getWorldPosition(sS); return c.throat.getWorldPosition(sU).sub(sS).normalize(); };
function shoulders(model, c, state) {
  c.level += ((state.alive ? 1 : 0) - c.level) * (state.fresh ? 1 : 1 - Math.exp(-state.dt * 10)); (c.dropped ||= new THREE.Vector3()).set(0, 0, 0);
  if (!c.restSlope || c.level < 0.01 || !c.collars[0] || !c.collars[1]) return;
  model.updateMatrixWorld(true); const up = spineUp(c).clone();
  for (const i of [0, 1]) {
    const now = slope(c, i, up, sD), by = (c.restSlope[i] - (RELAX[c.who] ?? 0.05) - now) * c.level; if (Math.abs(by) < 0.003) continue;
    if (i === 0) c.arms[0].getWorldPosition(c.dropped);
    sG.copy(sD).applyAxisAngle(sS.crossVectors(sD, up).normalize(), by); const arm = c.arms[i].getWorldQuaternion(new THREE.Quaternion());
    swing(c, c.collars[i], sD, sG);
    // the arm keeps the direction it had
    if (!c.turned.has(c.arms[i])) c.turned.set(c.arms[i], c.arms[i].quaternion.clone());
    c.arms[i].quaternion.copy(c.collars[i].getWorldQuaternion(qB).invert().multiply(arm)); c.arms[i].updateWorldMatrix(false, true);
    if (i === 0) { c.dropped.sub(c.arms[0].getWorldPosition(sS)); c.dropped.y += RAISE[c.who] || 0; }
  }
}
// Carrying the gun across the chest, chest and eyes face ahead (the recorded hold stands sideways, one shoulder behind the other, the cheek on the stock).
const carried = (c, state) => (state.firing || state.reloading || !state.alive || !state.carry ? 0 : state.ready ? 1 : c.going > 0.6 && !c.low && c.way === 'Fwd' && !state.ads ? Math.min(1, (c.going - 0.6) * 2.5) : 0);
const turnQ = new THREE.Quaternion(), headQ = new THREE.Quaternion();
function square(model, c, state) {
  c.squared = (c.squared || 0) + (carried(c, state) - (c.squared || 0)) * (state.fresh ? 1 : 1 - Math.exp(-state.dt * (state.firing ? 30 : 10))); if (c.squared < 0.01 || !c.throat) return;
  model.updateMatrixWorld(true); model.getWorldQuaternion(lF); RIGHT.set(1, 0, 0).applyQuaternion(lF); AHEAD.set(0, 0, -1).applyQuaternion(lF);
  c.arms[0].getWorldPosition(sD).sub(c.arms[1].getWorldPosition(sS)); const by = (-0.1 - Math.atan2(sD.dot(AHEAD), sD.dot(RIGHT))) * c.squared; // (one shoulder a little back still)
  c.throat.getWorldQuaternion(headQ);
  if (c.faceRest) { sG.copy(AHEAD).applyQuaternion(lP.copy(lF).multiply(c.faceRest).invert()).applyQuaternion(c.neck.getWorldQuaternion(lQ)); headQ.premultiply(turnQ.setFromAxisAngle(UP, Math.atan2(sG.dot(RIGHT), sG.dot(AHEAD)) * c.squared)); } // and the eyes ahead
  for (const b of [...c.back, c.throat]) {
    if (!c.turned.has(b)) c.turned.set(b, b.quaternion.clone()); b.parent.getWorldQuaternion(lP);
    if (b === c.throat) b.quaternion.copy(lP.invert()).multiply(headQ);
    else { b.getWorldQuaternion(lQ).premultiply(turnQ.setFromAxisAngle(UP, by / 3)); b.quaternion.copy(lP.invert()).multiply(lQ); }
    b.updateMatrixWorld(true);
  }
}
function lean(model, c, state) {
  const { dt, alive, reloading } = state, k = state.fresh ? 1 : 1 - Math.exp(-dt * 12);
  c.hip += ((alive ? c.hipTo : 0) - c.hip) * k;
  c.look += ((alive ? Math.max(-1.2, Math.min(1.2, state.pitch || 0)) : 0) - c.look) * (state.fresh ? 1 : 1 - Math.exp(-dt * 20));
  c.armsUp += ((alive && !reloading ? 1 : 0.3) - c.armsUp) * k;
  const calm = alive ? c.going * c.armsUp * 0.85 : 0, { hips, back } = c;
  // the body goes with the movement: into a sprint, over to the side one runs to, back when one stops; it breathes, and a burst shakes the shoulders
  const quick = state.fresh ? 1 : 1 - Math.exp(-dt * 7), vf = alive && !state.air && !state.slide ? state.vf || 0 : 0, vr = alive && !state.air && !state.slide ? state.vr || 0 : 0; c.age = (c.age || Math.random() * 9) + dt;
  c.into = (c.into || 0) + (Math.max(-0.07, Math.min(0.15, vf * (c.low ? 0.012 : 0.02) + (vf - (c.wasF || 0)) * 0.05)) - (c.into || 0)) * quick; c.over = (c.over || 0) + (Math.max(-0.11, Math.min(0.11, vr * 0.017 + (vr - (c.wasR || 0)) * 0.04)) - (c.over || 0)) * quick; c.wasF = (c.wasF || 0) + (vf - (c.wasF || 0)) * quick; c.wasR = (c.wasR || 0) + (vr - (c.wasR || 0)) * quick;
  c.jolt = (c.jolt || 0) * Math.exp(-dt * 16) + (alive && state.firing ? dt * 9 * (0.5 + 0.5 * Math.sin(c.age * 62)) : 0); const breath = alive ? 0.012 * Math.sin(c.age * 1.7) * (1 - c.going) : 0, lung = alive ? 0.02 * Math.sin(c.phase * 12.566) * c.going : 0;
  const tall = window.__tall ?? TALL;
  const want = !alive ? [0, 0, 0, 0] : c.low ? tall.crouch : c.going > 0.5 ? tall.run : tall.stand;
  const to = c.low ? (c.going > 0.5 ? MIDDLE.creep : MIDDLE.crouch) : c.going > 0.5 ? (c.way === 'Fwd' ? MIDDLE.run : MIDDLE.aside) : MIDDLE.stand;
  if (alive) { const p = c.inner.position; p.x += (-to[0] + 0.065 * (c.squared || 0) - p.x) * k; p.z += (to[1] - p.z) * k; }
  c.tall += (want[0] - c.tall) * k; c.chin += (want[1] - c.chin) * k; c.side += (want[2] * (c.curUpper === 'aim' || c.curUpper === 'crouchAim' ? 1 : 0.5) - c.side) * k; /* firing and reloading hang over less */ c.nod += (want[3] - c.nod) * k; c.waist += ((want[4] || 0) - c.waist) * k; c.tilt += ((want[5] || 0) - c.tilt) * k;
  if (!alive && Math.abs(c.hip) < 0.003 && Math.abs(c.look) < 0.003 && calm < 0.01 && c.chin < 0.003 && c.side < 0.003 && c.waist < 0.003) return;
  const up = c.tall - c.waist / 2, over = c.side - c.tilt / 2; // what the chest is turned by in all: neck and arms take it back
  model.getWorldQuaternion(face); hips.parent.getWorldQuaternion(base); RIGHT.set(1, 0, 0).applyQuaternion(face); AHEAD.set(0, 0, 1).applyQuaternion(face);
  let by = 0;
  if (calm >= 0.01) { // running sways and turns the chest, and the gun with it: held nearly as when standing, or it points past the target
    sway.copy(base).multiply(hips.quaternion); for (const b of back) sway.multiply(b.quaternion); // (the hips' turn is taken back below anyway)
    sway.invert().premultiply(qA.copy(face).multiply(c.chest[c.low ? 1 : 0])); if (sway.w < 0) sway.set(-sway.x, -sway.y, -sway.z, -sway.w);
    by = 2 * Math.acos(Math.min(1, sway.w)); if (by > 0.003) AXIS.set(sway.x, sway.y, sway.z).normalize(); else by = 0;
  }
  at.copy(base); turnBone(c, hips, [UP, c.hip]);
  // looking up and down: mostly the arms, little of the back, so the head stays where it can be hit
  back.forEach((b, i) => turnBone(c, b, [UP, -c.hip / 3], [AXIS, by * calm / 3], [RIGHT, c.look * [0, 0.15, 0.2][i] + c.tall * [0, 0.4, 0.6][i] + c.waist * [-1, 0.2, 0.3][i] - c.into * [0.5, 0.3, 0.2][i] + (i === 2 ? breath + lung * 0.5 + c.jolt * 0.35 : 0)], [AHEAD, -c.over * [0.5, 0.3, 0.2][i] + c.side * [0, 0.4, 0.6][i] + c.tilt * [-1, 0.2, 0.3][i]]));
  chest.copy(at);
  const chin = c.chin * (1 - 0.9 * Math.min(1, Math.max(0, c.look))); // (looking up lifts it already)
  onChest(c, c.throat, [RIGHT, chin], [AHEAD, c.nod * 0.5]);
  onChest(c, c.neck, [RIGHT, c.look * (c.look > 0 ? 0.62 : 0.4) - up + chin * 0.5 + c.into * 0.9], [AHEAD, c.nod * 0.5 + c.over * 0.8]);
  // straightened, the shoulders are level: the left one is lower than it was and the right one higher, so the arms make up for it
  const arms = window.__arms ?? ARMS;
  c.arms.forEach((b, i) => onChest(c, b, [AHEAD, -over], [RIGHT, c.look * 0.65 * c.armsUp - up + c.side * arms[i]]));
}

// ---- down low ----
// Kneeling, knee and hind foot hung in the air, the foot as high as SINK (metres): the whole fighter comes down DOWN, the hind foot the
// rest, and the front foot, which stood well, stays where it was. Sliding, a kneeling fighter glided over the ground: now the front leg goes out ahead, the other is tucked under, the
// back leans away. The head stays near where shots hit it (crouchTop in shared/weapons.js), so the hips come down no further than that.
const SINK = { sarge: 0.042, dash: 0.081, atlas: 0.089, breach: 0.087, whisper: 0.032, ranger: 0.013 }, DOWN = 0.035, LESS = { ranger: -0.055 }, RISE = { ranger: 0.095 }; // (RISE: lying dead, on his pack. LESS: instead of DOWN; his thighs are long, he knelt too deep)
const lA = new THREE.Vector3(), lB = new THREE.Vector3(), lC = new THREE.Vector3(), lT = new THREE.Vector3(), lK = new THREE.Vector3(), lU = new THREE.Vector3(), lN = new THREE.Vector3(), lQ = Q(), lP = Q(), lF = Q();
function swing(c, bone, from, to) { // turns a bone so that what lay along `from` lies along `to` (both in the world)
  if (!c.turned.has(bone)) c.turned.set(bone, bone.quaternion.clone());
  lQ.setFromUnitVectors(from.normalize(), to.normalize()); bone.parent.getWorldQuaternion(lP);
  bone.quaternion.premultiply(lP).premultiply(lQ).premultiply(lP.invert()); bone.updateMatrixWorld(true);
}
function reach(c, [thigh, shin, foot], target, knee, toes) { // the foot to target, the knee towards `knee`, the foot held as it was, its toes up by `toes`
  thigh.getWorldPosition(lA); shin.getWorldPosition(lB); foot.getWorldPosition(lC); foot.getWorldQuaternion(lF);
  const a = lA.distanceTo(lB), b = lB.distanceTo(lC), d = Math.min(lU.subVectors(target, lA).length(), (a + b) * 0.995); lU.normalize();
  const x = (a * a - b * b + d * d) / (2 * d), h = Math.sqrt(Math.max(0, a * a - x * x));
  lN.copy(knee).addScaledVector(lU, -knee.dot(lU)).normalize(); lK.copy(lA).addScaledVector(lU, x).addScaledVector(lN, h);
  swing(c, thigh, lB.sub(lA), lN.subVectors(lK, lA)); foot.getWorldPosition(lC); shin.getWorldPosition(lB); swing(c, shin, lC.sub(lB), lN.copy(lA).addScaledVector(lU, d).sub(lB));
  if (!c.turned.has(foot)) c.turned.set(foot, foot.quaternion.clone());
  if (toes) lF.premultiply(lQ.setFromAxisAngle(RIGHT, toes)); foot.quaternion.copy(foot.parent.getWorldQuaternion(lP).invert()).multiply(lF); foot.updateMatrixWorld(true);
}
const KNEE = new THREE.Vector3(), SIDE = new THREE.Vector3();
function kneel(model, c, state) {
  const k = state.fresh ? 1 : 1 - Math.exp(-state.dt * 14), rest = state.alive ? c.lower.crouchIdle?.getEffectiveWeight() || 0 : 0;
  c.slide += ((state.alive && state.slide ? 1 : 0) - c.slide) * k; const s = c.slide < 0.01 ? 0 : c.slide, still = rest * (1 - s);
  c.inner.position.y = c.baseY - c.down * still - 0.17 * s + (state.alive || !c.death ? 0 : c.rise * Math.min(1, c.death.time / c.death.getClip().duration));
  if (still < 0.02 && !s || !c.legs[0][2] || !c.legs[1][2]) return;
  model.updateMatrixWorld(true); model.getWorldQuaternion(lF); RIGHT.set(1, 0, 0).applyQuaternion(lF); AHEAD.set(0, 0, -1).applyQuaternion(lF);
  const ground = model.getWorldPosition(SIDE).y, [front, under] = c.legs, hip = c.hips.getWorldPosition(vK);
  const bent = ([thigh, shin], ahead, out, up) => { thigh.getWorldPosition(lA); shin.getWorldPosition(KNEE).sub(lA).normalize(); lN.set(0, up, 0).addScaledVector(AHEAD, ahead).addScaledVector(RIGHT, out).normalize(); return KNEE.lerp(lN, s).clone(); };
  front[2].getWorldPosition(lT); lT.y += c.down * still;
  if (s) { lC.copy(hip).addScaledVector(AHEAD, 0.74).addScaledVector(RIGHT, -0.13).setY(ground + 0.13); lT.lerp(lC, s); }
  reach(c, front, lT, bent(front, 1, 0, 0.9), 0.5 * s);
  under[2].getWorldPosition(lT); lT.y -= (c.sink - c.down) * still;
  if (s) { lC.copy(hip).addScaledVector(AHEAD, 0.2).addScaledVector(RIGHT, 0.06).setY(ground + 0.1); lT.lerp(lC, s); }
  reach(c, under, lT, bent(under, 1, 0.9, 0.35), 0);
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

// The hands that hold this gun (fpsArms.js), on this fighter's wrists, in his gloves' colour; the outfit's own stiff ones are cut off.
const GLOVES = { sarge: 0xffffff, dash: 0xb0aca0, atlas: 0x6e6c6a, breach: 0x85827f, whisper: 0xffe6c0, ranger: 0xffffff }, gloves = new Map();
export function wearHands(model, hold) {
  const c = model.userData.char, h = c?.pistol; if (!h) return; for (const m of c.hands || []) m.removeFromParent(); c.hands = [];
  c.inner.traverse((o) => { if (o.isSkinnedMesh && (o.userData.whole || o.geometry.userData.bare)) { o.userData.whole ||= o.geometry; o.geometry = hold ? o.userData.whole.userData.bare : o.userData.whole; } }); if (!hold) return;
  const s = new THREE.Vector3(), who = model.userData.fighter; c.inner.updateWorldMatrix(true, true);
  h.fist = []; h.flat = []; for (const k of ['r', 'l', 'f']) { if (!hold.hands[k]) continue; const a = h[k === 'r' ? 'r' : 'l']; a.hand.getWorldScale(s); for (const [g, mat] of hold.hands[k]) { const key = mat.uuid + who; if (!gloves.has(key)) { const q = new THREE.MeshStandardMaterial({ name: 'worn_glove', map: mat.map, normalMap: mat.normalMap, roughness: 0.88, metalness: 0, vertexColors: !!g.attributes.color }); if (mat.name === 'arms') { q.onBeforeCompile = mat.onBeforeCompile; q.customProgramCacheKey = mat.customProgramCacheKey; } /* plain: seen from metres away */ if (/^Hand/.test(mat.name)) q.color.set(0x7d8c8a); /* bare fingers: the picture is very pink */ else q.color.multiply(new THREE.Color(GLOVES[who] || 0xffffff)); gloves.set(key, q); }
    const m = new THREE.Mesh(g, gloves.get(key)); m.name = 'hand_' + k; m.position.copy(a.palm); m.quaternion.copy(a.frame).invert(); m.scale.setScalar(1 / s.x); a.hand.add(m); c.hands.push(m); if (k === 'f') { h.fist.push(m); m.visible = false; } else if (k === 'l') h.flat.push(m); } }
}

const FIST = [[1.0, 1.2], [1.05, 1.25]]; // right and left hand around the pistol: knuckles, middle joints (radians)
function close(c, right, left) { if (c.fingers) { curl(c.fingers.Right, FIST[0][0] * right, FIST[0][1] * right); curl(c.fingers.Left, FIST[1][0] * left, FIST[1][1] * left); } }

// state: { speed, vf, vr (local forward/right velocity), crouch, alive, air, reloading, firing, dt }
export function poseCharacter(model, state, gun) {
  const c = model.userData.char;
  if (state.reloading && gun?.userData.hold) state = { ...state, reloading: false, loading: true, loadFor: WEAPONS[gun.userData.id]?.reload }; // (the hands do it themselves: pistol_hold.js)
  const { dt } = state;
  if (!state.alive) {
    if (!c.dead && c.death) {
      c.dead = true;
      c.death.reset(); c.death.setEffectiveWeight(1); c.death.play();
    }
    blendLayer(c.lower, NONE, 1 - Math.exp(-dt * 14));
    blendLayer(c.upper, NONE, 1 - Math.exp(-dt * 14));
  } else {
    if (c.dead) { c.dead = false; if (c.death) c.death.setEffectiveWeight(0); }
    legs(c, state.slide ? { ...state, speed: 0, yaw: undefined } : state, state.fresh ? 1 : 1 - Math.exp(-dt * 12));
    // upper body
    let up = state.crouch ? 'crouchAim' : 'aim';
    if (state.reloading && c.upper.reload) up = 'reload';
    else if (state.firing && c.upper.fire) up = 'fire';
    if (up === 'reload' && c.curUpper !== 'reload') c.upper.reload.reset();
    c.curUpper = up;
    blendLayer(c.upper, { [up]: 1 }, state.fresh ? 1 : 1 - Math.exp(-dt * 16));
  }
  if (c.pistol) restArms(c.pistol);
  for (const [bone, q] of c.turned) bone.quaternion.copy(q); c.turned.clear();
  c.mixer.update(dt);
  lean(model, c, state);
  kneel(model, c, state);
  square(model, c, { ...state, carry: !!gun?.userData.hold && !gun.userData.grip });
  shoulders(model, c, state);
  if (gun && gun.userData.grip && c.pistol) { holdPistol(model, c.pistol, gun.userData.grip, gun, { ...state, look: c.look, two: !state.reloading }); close(c, 1, c.pistol.left); return; }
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
    const on = !c.pistol ? 0 : gun.userData.hold ? holdLong(model, c.pistol, gun, { ...state, dropped: c.dropped, look: c.look, run: c.squared || 0 }) : holdFore(model, c.pistol, gun, state); c.grip = (c.grip ?? 0) + ((state.alive ? 1 : 0) - (c.grip ?? 0)) * (1 - Math.exp(-dt * 12));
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
