// First-person arms + weapon packs (CC Attribution, see credits.html).
// Each pack is a rigged pair of arms holding one gun, authored together, with its own
// animations (fire, reload, draw, idle). This is how shooters do first person: the hands
// are animated around the real gun, so they actually hold it.
//
// The packs come from two authors with different conventions:
//  - BarcodeGames (M4, Kriss Vector, Mark 23): named clips laid out on one shared timeline,
//    so every clip has a long empty lead-in; only the [from, to] window below is used.
//  - DJMaesen (sawn-off, sniper, LMG): one "allanims" clip, split by frame ranges (30 fps).
// All packs face +Z, so they are turned 180 degrees to face the camera's -Z.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { handFrame } from './pistol_hold.js';
import { gunFinish } from './gun_finish.js';
import { armsFinish } from './arms_finish.js';
import { OPTICS, fitOptic, loadOptics, middleOf } from './optics.js';

const F = (frame) => frame / 30;

// Positions are of the gun's sight point in camera space (meters, x right, y up, -z ahead).
// hip / hipRot: resting position and turn [pitch, yaw, roll]. ads: aimed position (x, y nudge
// the measured sight onto the screen centre, z is its distance). adsPitch fixes the sight picture.
export const FPS_PACKS = {
  ar: {
    file: 'm4', unit: 1, gun: /^Main_M4/,
    idle: ['Fire', 7.53],
    clips: { fire: ['Fire', 7.53, 8.3], reload: ['Reload', 0.03, 3.63], draw: ['Draw', 8.97, 10.0] },
    hip: [0.14, -0.075, -0.3], hipRot: [0, 0.06, -0.04], ads: [0, 0.0045, -0.15], adsPitch: -0.03,
  },
  smg: {
    file: 'smg', unit: 0.01, gun: /^Object_10$/,
    idle: ['Shoot', 3.37],
    clips: { fire: ['Shoot', 3.37, 3.57], reload: ['Reload', 0.03, 3.33], draw: ['Draw', 4.17, 4.67] },
    hip: [0.14, -0.075, -0.3], hipRot: [0, 0.06, -0.04], ads: [0, 0.005, -0.17], adsPitch: 0,
  },
  pistol: {
    file: 'pistol', unit: 0.01, gun: /^Object_10$/,
    idle: ['Shoot', 3.77],
    clips: { fire: ['Shoot', 3.77, 4.1], reload: ['Reload', 0.03, 3.77], draw: ['Draw', 4.5, 5.33] },
    hip: [0.14, -0.075, -0.3], hipRot: [0, 0.06, -0.04], ads: [0, -0.01, -0.32], adsPitch: 0,
  },
  shotgun: {
    file: 'shotgun', unit: 0.01, gun: /^front_sawnoff/,
    idle: ['allanims', F(0)], align: true,
    clips: { fire: ['allanims', F(0), F(14)], reload: ['allanims', F(15), F(106)], draw: ['allanims', F(207), F(219)] },
    hip: [0.14, -0.075, -0.3], hipRot: [0, 0.06, -0.04], ads: [0, -0.012, -0.36], adsPitch: 0,
  },
  sniper: {
    file: 'sniper', unit: 0.01, gun: /^base_sniper/,
    idle: ['allanims', F(143)], align: true,
    clips: { fire: ['allanims', F(0), F(60)], reload: ['allanims', F(61), F(115)], draw: ['allanims', F(127), F(142)], ambient: ['allanims', F(143), F(165)] },
    hip: [0.15, -0.1, -0.42], hipRot: [0, 0.06, -0.04], ads: [0, 0.02, -0.25], adsPitch: 0,
  },
  lmg: {
    file: 'lmg', unit: 1, gun: /^base_LMG/,
    idle: ['allanims', F(378)],
    clips: { fire: ['allanims', F(0), F(10)], reload: ['allanims', F(11), F(164)], draw: ['allanims', F(331), F(377)], ambient: ['allanims', F(378), F(425)] },
    hip: [0.14, -0.075, -0.3], hipRot: [0, 0.06, -0.04], ads: [0.006, 0.0075, -0.22], adsPitch: 0,
  },
};

const packs = new Map(); // weapon id -> { scene, clips: {name: AnimationClip} }
let ready = false;
let loadPromise = null;

export const fpsArmsReady = () => ready;

export const gunReady = (id) => packs.has(id);

export function loadFpsArms(first = 'ar', onFirst = () => {}) { // first: the gun in the lobby, asked for before the others
  if (loadPromise) return loadPromise;
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  const optics = loadOptics().catch((e) => console.warn('sights failed', e));
  loadPromise = Promise.all(Object.entries(FPS_PACKS).sort((a, b) => (b[0] === first) - (a[0] === first)).map(([id, cfg]) =>
    loader.loadAsync(`/models/fps/${cfg.file}.glb`).then(async (g) => {
      const byName = Object.fromEntries(g.animations.map((c) => [c.name, c]));
      const clips = {};
      for (const [k, [name, a, b]] of Object.entries(cfg.clips)) clips[k] = sampleClip(byName[name], a, b, `${id}:${k}`);
      clips.idle = sampleClip(byName[cfg.idle[0]], cfg.idle[1], cfg.idle[1], `${id}:idle`);
      const maps = new Set();
      g.scene.traverse((o) => {
        if (!o.isMesh) return;
        o.frustumCulled = false; o.castShadow = false; o.receiveShadow = false;
        const fix = (m) => { m.side = THREE.FrontSide; if (m.metalness === 1 && !m.metalnessMap) m.metalness = 0.4; /* the file says pure metal all over (SMG, pistol): nearly black */ if (m.map) m.map.anisotropy = 4; maps.add(m); return m; };
        o.material = Array.isArray(o.material) ? o.material.map(fix) : fix(o.material);
      });
      maps.forEach(armsFinish); await Promise.all([...[...maps].map(gunFinish), optics]);
      packs.set(id, { scene: g.scene, clips }); if (id === first) onFirst();
    }).catch((e) => console.warn('fps pack failed', id, e)),
  )).then(() => { ready = packs.size > 0; });
  return loadPromise;
}

// Cut [a, b] seconds out of a clip by resampling every track at 30 fps, so tracks that are
// static inside the window still hold their pose (AnimationUtils.subclip would drop them).
function sampleClip(clip, a, b, name) {
  const step = 1 / 30;
  const n = Math.max(2, Math.round((b - a) / step) + 1);
  const tracks = [];
  for (const tr of clip.tracks) {
    const interp = tr.createInterpolant();
    const size = tr.getValueSize();
    const times = new Float32Array(n);
    const values = new Float32Array(n * size);
    for (let i = 0; i < n; i++) {
      const t = Math.min(b, a + i * step);
      times[i] = t - a;
      values.set(interp.evaluate(t), i * size);
    }
    const Track = tr.constructor;
    tracks.push(new Track(tr.name, times, values));
  }
  return new THREE.AnimationClip(name, n > 2 || b > a ? (n - 1) * step : step, tracks);
}

// Build a viewmodel for a weapon. Returns null if that pack is not loaded.
export function makeFpsViewmodel(id) {
  const pack = packs.get(id);
  if (!pack) return null;
  const cfg = FPS_PACKS[id];
  const model = SkeletonUtils.clone(pack.scene);
  const inner = new THREE.Group();
  inner.rotation.y = Math.PI;
  inner.scale.setScalar(cfg.unit);
  inner.add(model);
  // pivot: the sight sits at the holder's origin, so aiming rotations turn the gun around its sight
  // align: turns packs whose gun is not authored straight along the view (cfg.align)
  const align = new THREE.Group();
  align.add(inner);
  const pivot = new THREE.Group();
  pivot.add(align);
  const holder = new THREE.Group();
  holder.add(pivot);

  const mixer = new THREE.AnimationMixer(model);
  const actions = {};
  for (const [k, clip] of Object.entries(pack.clips)) {
    const a = mixer.clipAction(clip);
    a.enabled = true;
    if (k === 'idle' || k === 'ambient') { a.setLoop(THREE.LoopRepeat, Infinity); }
    else { a.setLoop(THREE.LoopOnce, 1); a.clampWhenFinished = true; }
    actions[k] = a;
  }
  // measure the gun in its idle pose (holder at the origin), then start the looping base pose
  actions.idle.play(); actions.idle.setEffectiveWeight(1); mixer.update(0);
  holder.updateMatrixWorld(true);
  const gunMesh = findGun(model, cfg.gun), m = measureGun(gunMesh, holder, cfg.align);
  align.quaternion.copy(m.q);
  // the muzzle, and a point behind it, held by whatever moves the barrel: the flash stays on it when the gun jumps
  holder.updateMatrixWorld(true);
  const barrel = barrelOf(gunMesh), tip = barrel.worldToLocal(holder.localToWorld(m.muzzle.clone())), back = barrel.worldToLocal(holder.localToWorld(m.muzzle.clone().add(new THREE.Vector3(0, 0, 0.2))));
  const glass = fitOptic(id, { model, holder, barrel, zero: m.sight }, !pack.fitted); pack.fitted = true; 
  const base = actions.ambient || actions.idle;
  if (base !== actions.idle) actions.idle.stop();
  base.play(); base.setEffectiveWeight(1);

  const moved = new THREE.Vector3(); if (glass) { // from here on the gun turns about the sight one looks through, and that points straight ahead
    mixer.update(0); holder.updateMatrixWorld(true); align.quaternion.premultiply(middleOf(glass, holder).q.invert()); holder.updateMatrixWorld(true); const c = middleOf(glass, holder).at; moved.subVectors(c, m.sight); m.sight.copy(c); }
  pivot.position.copy(m.sight).negate();
  const hip = new THREE.Vector3(...cfg.hip);
  const ads = glass ? new THREE.Vector3(0, 0, -OPTICS[id].eye) : new THREE.Vector3(...cfg.ads); hip.add(moved);
  return {
    fps: true, id, barrel, tip, back, holder, model, mixer, actions, base,
    optic: glass, hip, ads, adsRot: glass ? new THREE.Euler() : new THREE.Euler(cfg.adsPitch || 0, cfg.adsYaw || 0, 0), hipRot: new THREE.Euler(...(cfg.hipRot || [0, 0, 0])),
    muzzle: m.muzzle.clone().sub(m.sight), // muzzle in holder space
    oneShot: null, oneShotT: 0, oneShotDur: 0,
  };
}

// the bone that carries the front of the gun (or the mesh itself when it has none)
function barrelOf(mesh) {
  if (!mesh.isSkinnedMesh) return mesh;
  const { skinIndex: si, skinWeight: sw } = mesh.geometry.attributes, v = new THREE.Vector3();
  let front = Infinity, best = 0;
  for (let i = 0; i < si.count; i += 7) {
    mesh.getVertexPosition(i, v).applyMatrix4(mesh.matrixWorld);
    if (v.z >= front) continue;
    front = v.z; let w = -1; for (let k = 0; k < 4; k++) if (sw.getComponent(i, k) > w) { w = sw.getComponent(i, k); best = si.getComponent(i, k); }
  }
  return mesh.skeleton.bones[best];
}

function findGun(root, re) {
  let g = null;
  root.traverse((o) => { if (!g && o.isMesh && re.test(o.name)) g = o; });
  return g;
}

// main axis of a point cloud (power iteration on the covariance), pointing toward -Z
function mainAxis(pts) {
  const c = new THREE.Vector3();
  for (const p of pts) c.add(p);
  c.divideScalar(pts.length);
  let xx = 0, xy = 0, xz = 0, yy = 0, yz = 0, zz = 0;
  for (const p of pts) {
    const x = p.x - c.x, y = p.y - c.y, z = p.z - c.z;
    xx += x * x; xy += x * y; xz += x * z; yy += y * y; yz += y * z; zz += z * z;
  }
  const d = new THREE.Vector3(0, 0, -1);
  for (let i = 0; i < 40; i++) {
    d.set(xx * d.x + xy * d.y + xz * d.z, xy * d.x + yy * d.y + yz * d.z, xz * d.x + yz * d.y + zz * d.z).normalize();
  }
  if (d.z > 0) d.negate();
  return d;
}

// rear-top corner, sight point and muzzle of the gun, in holder space (after the optional
// alignment that turns the barrel straight down -Z)
function measureGun(mesh, holder, doAlign) {
  const inv = new THREE.Matrix4().copy(holder.matrixWorld).invert();
  const pos = mesh.geometry.attributes.position;
  const v = new THREE.Vector3();
  const pts = [];
  const stride = Math.max(1, Math.floor(pos.count / 4000));
  for (let i = 0; i < pos.count; i += stride) {
    mesh.getVertexPosition(i, v); // applies skinning for skinned guns
    v.applyMatrix4(mesh.matrixWorld).applyMatrix4(inv);
    pts.push(v.clone());
  }
  const q = new THREE.Quaternion();
  if (doAlign) {
    q.setFromUnitVectors(mainAxis(pts), new THREE.Vector3(0, 0, -1));
    for (const p of pts) p.applyQuaternion(q);
  }
  const box = new THREE.Box3().setFromPoints(pts);
  const len = box.max.z - box.min.z; // muzzle at min z (the gun points down -Z)
  const cx = (box.min.x + box.max.x) / 2;
  // sight line: highest points over the middle of the gun, centred on their x
  const zFrom = box.max.z - len * 0.85, zTo = box.max.z - len * 0.25;
  let top = -Infinity;
  for (const p of pts) if (p.z > zFrom && p.z < zTo && p.y > top) top = p.y;
  let sx = 0, sn = 0;
  for (const p of pts) if (p.z > zFrom && p.z < zTo && p.y > top - 0.012) { sx += p.x; sn++; }
  const sightX = sn ? sx / sn : cx;
  // barrel: centre of the front 6% of the gun
  let my = 0, mx = 0, mn = 0;
  for (const p of pts) if (p.z < box.min.z + len * 0.06) { my += p.y; mx += p.x; mn++; }
  return {
    q,
    rearTop: new THREE.Vector3(cx, box.max.y, box.max.z),
    sight: new THREE.Vector3(sightX, top, box.max.z - len * 0.35),
    muzzle: new THREE.Vector3(mn ? mx / mn : cx, mn ? my / mn : box.max.y, box.min.z - 0.02),
  };
}

// one-shot animations (fire, reload, draw) play over the idle pose
export function playFps(vm, name, duration) {
  const a = vm.actions[name];
  if (!a) return;
  if (vm.oneShot && vm.oneShot !== a) { vm.oneShot.stop(); vm.shotW = 0; }
  const len = a.getClip().duration;
  a.reset();
  a.timeScale = duration ? len / duration : 1;
  a.play();
  vm.oneShot = a;
  vm.oneShotT = 0;
  vm.oneShotDur = duration || len;
  vm.oneShotName = name;
}

// advance the animations; `adsT` softens the fire animation while aiming
export function updateFps(vm, dt, adsT) {
  if (vm.oneShot) {
    vm.oneShotT += dt;
    if (vm.oneShotT >= vm.oneShotDur) { vm.oneShot.stop(); vm.oneShot = null; vm.shotW = 0; }
  }
  // the weight carries over from one shot to the next: in a burst the hands stay in the firing pose instead of
  // dropping back to rest ten times a second, and at the end they ease out of it
  let shotW = 0;
  if (vm.oneShot) {
    const fire = vm.oneShotName === 'fire', want = (fire ? 1 - adsT * 0.55 : 1) * Math.min(1, (vm.oneShotDur - vm.oneShotT) / 0.12);
    const w = vm.shotW || 0;
    shotW = vm.shotW = want < w ? want : Math.min(want, w + dt / (fire ? 0.02 : 0.05));
  }
  if (vm.oneShot) vm.oneShot.setEffectiveWeight(shotW);
  vm.base.setEffectiveWeight(1 - shotW); const clear = vm.optic?.userData.clear; if (clear) clear.visible = adsT > 0.82;
  vm.mixer.update(dt);
}

// ---------------- third person: the same guns, held where the pack's hands hold them ----------------
// The gun meshes are baked (static, idle pose) into a space whose origin is the right palm,
// barrel along -Z. userData.leftGrip is where the left palm holds it, so a character's two
// palms define where the gun goes and which way it points.
const ARM_MAT = /arm|hand|glove/i;
const R_WRIST = /^(RightHand|RightHand1|R_wrist)_\d+$/, R_KNUCKLE = /^(RightHandMiddle1|RightHandMiddle1_1|R_middle1)_\d+$/;
const L_WRIST = /^(LeftHand|LeftHand1|L_wrist)_\d+$/, L_KNUCKLE = /^(LeftHandMiddle1|LeftHandMiddle1_1|L_middle1)_\d+$/;
const tpTemplates = new Map();

function bonePalm(root, wristRe, knuckleRe, out) {
  let w = null, k = null;
  root.traverse((o) => { if (!w && wristRe.test(o.name)) w = o; if (!k && knuckleRe.test(o.name)) k = o; });
  if (!w) return null;
  w.getWorldPosition(out);
  if (k) out.lerp(k.getWorldPosition(new THREE.Vector3()), 0.55);
  return out;
}

// The pack's hands themselves, closed round this gun: every finger has its own shape and lies where it belongs, which the outfits' one-piece mittens cannot do.
// Each is baked in the frame of its own hand (palm at the origin, turned as handFrame says), so it fits on any fighter's wrist (wearHands in characterModels.js).
const SIDE = { Right: /^(Right|R_|palm_2)/, Left: /^(Left|L_|palm_0)/ }, ARM = /Fore|elbow|_arm/i;
function bakeHand(fv, side, palm, frame) {
  const wrist = new THREE.Vector3(); let w = null; fv.model.traverse((o) => { if (!w && o.isBone && (side === 'Right' ? R_WRIST : L_WRIST).test(o.name)) w = o; }); if (!w || !frame) return null; w.getWorldPosition(wrist);
  const ahead = palm.clone().sub(wrist).normalize(), back = frame.clone().invert(), out = [], v = new THREE.Vector3(), n = new THREE.Vector3(), q = new THREE.Vector3();
  fv.model.traverse((o) => {
    if (!o.isSkinnedMesh || !o.visible || !ARM_MAT.test([].concat(o.material)[0].name || '')) return;
    const { position: P, normal: N, skinIndex: si, skinWeight: sw, uv } = o.geometry.attributes, I = o.geometry.index ? o.geometry.index.array : Uint32Array.from({ length: P.count }, (_, i) => i), keep = new Int8Array(P.count), at = new Float32Array(P.count * 3), no = new Float32Array(P.count * 3), shade = [].concat(o.material)[0].name === 'arms' ? new Float32Array(P.count * 3).fill(1) : null; // the strip of bare wrist behind these gloves, dark as the glove: it showed white at the sleeve
    for (let i = 0; i < P.count; i++) { let b = 0, most = -1; for (let k = 0; k < 4; k++) if (sw.getComponent(i, k) > most) { most = sw.getComponent(i, k); b = si.getComponent(i, k); }
      const name = o.skeleton.bones[b].name; if (!SIDE[side].test(name)) continue; v.fromBufferAttribute(P, i); o.applyBoneTransform(i, v); v.applyMatrix4(o.matrixWorld);
      n.fromBufferAttribute(N, i); q.fromBufferAttribute(P, i).addScaledVector(n, 0.01 / Math.max(1e-6, o.matrixWorld.getMaxScaleOnAxis())); o.applyBoneTransform(i, q); q.applyMatrix4(o.matrixWorld).sub(v).normalize().applyQuaternion(back); no.set(q.toArray(), i * 3);
      if (ARM.test(name) && /^Hand/.test([].concat(o.material)[0].name)) continue; /* the bare arm under the glove: it hung out of the sleeve */ if (ARM.test(name) && q.subVectors(v, wrist).dot(ahead) < -0.05) continue; keep[i] = 1; if (shade && ARM.test(name)) shade.fill(0.06, i * 3, i * 3 + 3); at.set(v.sub(palm).applyQuaternion(back).toArray(), i * 3); }
    const idx = []; for (let t = 0; t < I.length; t += 3) if (keep[I[t]] && keep[I[t + 1]] && keep[I[t + 2]]) idx.push(I[t], I[t + 1], I[t + 2]); if (!idx.length) return;
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(at, 3)); g.setAttribute('normal', new THREE.BufferAttribute(no, 3)); if (uv) g.setAttribute('uv', uv); if (shade) g.setAttribute('color', new THREE.BufferAttribute(shade, 3)); g.setIndex(idx); g.computeBoundingSphere(); out.push([g, [].concat(o.material)[0]]);
  });
  return out.length ? out : null;
}
// how the pack's hand is turned while it holds the gun (see handFrame)
function boneFrame(root, side) {
  const at = (re) => { let b = null; root.traverse((o) => { if (!b && o.isBone && re.test(o.name)) b = o; }); return b && b.getWorldPosition(new THREE.Vector3()); };
  const p = [side === 'Right' ? R_WRIST : L_WRIST, ...[['Middle', 'middle'], ['Index', 'point'], ['Pinky', 'pink']].map(([n, m]) => new RegExp(`^(${side}Hand${n}1(_1)?|${side[0]}_${m}1)_\\d+$`))].map(at);
  return p.every(Boolean) ? handFrame(...p) : null;
}

function bakeMesh(mesh, shift) {
  const src = mesh.geometry;
  const pos = src.attributes.position;
  const n = pos.count;
  const g = new THREE.BufferGeometry();
  const P = new Float32Array(n * 3);
  const v = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    mesh.getVertexPosition(i, v); // skinned guns: posed by their bones
    v.applyMatrix4(mesh.matrixWorld).sub(shift);
    P[i * 3] = v.x; P[i * 3 + 1] = v.y; P[i * 3 + 2] = v.z;
  }
  g.setAttribute('position', new THREE.BufferAttribute(P, 3));
  for (const k of ['uv', 'color']) if (src.attributes[k]) g.setAttribute(k, src.attributes[k]);
  if (src.index) g.setIndex(src.index);
  if (src.attributes.normal && !mesh.isSkinnedMesh) {
    const nm = new THREE.Matrix3().getNormalMatrix(mesh.matrixWorld);
    const N = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      v.fromBufferAttribute(src.attributes.normal, i).applyMatrix3(nm).normalize();
      N[i * 3] = v.x; N[i * 3 + 1] = v.y; N[i * 3 + 2] = v.z;
    }
    g.setAttribute('normal', new THREE.BufferAttribute(N, 3));
  } else g.computeVertexNormals();
  g.computeBoundingBox(); g.computeBoundingSphere();
  const m = new THREE.Mesh(g, mesh.material);
  m.castShadow = true; m.name = mesh.name;
  return m;
}

// what comes off while reloading: the magazine, or the barrels tip open. And what the packs leave undone, since nobody sees it from behind the gun:
// fingers that stop short of what they hold (how far each joint closes further), a hand that lies too far ahead for a fighter's arm (metres back, up)
const MAG = { ar: /^Mag1_/, smg: /^Object_12$/, lmg: /^mag_LMG/, pistol: /^Object_11$/, sniper: /^mag_sniper/ }, TIP = /^(front_sawnoff|slug|ejector)/;
const CLOSE = { smg: { Left: [0.25, 0.35, 0.2] }, sniper: { Left: [0.5, 0.75, 0.5] }, pistol: { Left: [0.45, 0.5, 0.35] } }, BACK = { sniper: [0.11, 0], smg: [0, 0.022], lmg: [0.03, 0] };
function closeFingers(root, side, by) {
  const at = (re) => { let b = null; root.traverse((o) => { if (!b && o.isBone && re.test(o.name)) b = o; }); return b; }, name = (f, n, k) => at(new RegExp(`^(${side}Hand${f}${k}(_1)?|${side[0]}_${n}${k})_\\d+$`)), F = [['Index', 'point'], ['Middle', 'middle'], ['Ring', 'ring'], ['Pinky', 'pink']];
  root.updateMatrixWorld(true); const a = name(...F[0], 1), b = name(...F[3], 1); if (!a || !b) return; const axis = a.getWorldPosition(new THREE.Vector3()).sub(b.getWorldPosition(new THREE.Vector3())).normalize().multiplyScalar(side === 'Right' ? 1 : -1), q = new THREE.Quaternion(), p = new THREE.Quaternion();
  for (const f of F) for (let k = 1; k <= 3; k++) { const bone = name(...f, k); if (!bone) continue; bone.parent.getWorldQuaternion(p); q.setFromAxisAngle(axis, by[k - 1]); bone.quaternion.premultiply(p.clone().invert().multiply(q).multiply(p)); bone.updateMatrixWorld(true); }
}
function buildTpTemplate(id) {
  const fv = makeFpsViewmodel(id);
  if (!fv) return null;
  fv.holder.updateMatrixWorld(true);
  for (const [side, by] of Object.entries(CLOSE[id] || {})) closeFingers(fv.model, side, by);
  const R = bonePalm(fv.model, R_WRIST, R_KNUCKLE, new THREE.Vector3());
  const L = bonePalm(fv.model, L_WRIST, L_KNUCKLE, new THREE.Vector3());
  if (!R || !L) return null;
  const group = new THREE.Group();
  fv.model.traverse((o) => {
    if (!o.isMesh || !o.visible) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    if (mats.some((m) => ARM_MAT.test(m.name || ''))) return;
    group.add(bakeMesh(o, R));
  });
  // the sight's many small parts become one piece, without its inner glass: others see it from afar
  { const own = group.children.filter((m) => /^optic/.test([].concat(m.material)[0].name || '')), solid = own.filter((m) => !/glass|coat|clear/.test(m.material.name)); for (const m of own) group.remove(m);
    if (solid.length) { const tint = { optic_body: 1, optic_rubber: 0.5, optic_dark: 0.15, optic_steel: 3, optic_fiber: 4 }; for (const m of solid) { const c = m.geometry.attributes.color, k = tint[m.material.name] ?? 1, out = new Float32Array(m.geometry.attributes.position.count * 3); for (let i = 0; i < out.length / 3; i++) for (let q = 0; q < 3; q++) out[i * 3 + q] = (c ? c.getComponent(i, q) : 1) * k; m.geometry.setAttribute('color', new THREE.BufferAttribute(out, 3)); m.geometry.deleteAttribute('uv'); }
      const one = new THREE.Mesh(mergeGeometries(solid.map((m) => m.geometry)), solid.find((m) => m.material.name === 'optic_body').material); one.geometry.computeBoundingBox(); one.geometry.computeBoundingSphere(); group.add(one); const lens = own.find((m) => /coat/.test(m.material.name)); if (lens) { lens.castShadow = false; group.add(lens); } } }
  // the spare magazine for the reload waits behind the gun: in first person nobody sees it, on others it hung in the air
  const size = new THREE.Vector3(), room = (m) => m.geometry.boundingBox.getSize(size).length();
  const body = group.children.reduce((a, m) => (room(m) > room(a) ? m : a)).geometry.boundingBox.clone().expandByScalar(0.03);
  for (const m of [...group.children]) if (!body.intersectsBox(m.geometry.boundingBox)) group.remove(m);
  { const b = new THREE.Box3(); for (const m of group.children) if (!/^optic/.test([].concat(m.material)[0].name || '')) b.union(m.geometry.boundingBox); let y = 0, n = 0; // where the stock ends, seen from the right palm
    for (const m of group.children) { const P = m.geometry.attributes.position; for (let i = 0; i < P.count; i += 3) if (P.getZ(i) > b.max.z - 0.03) { y += P.getY(i); n++; } } group.userData.butt = new THREE.Vector3(0, n ? y / n : 0, b.max.z); }
  const box = (re) => { const b = new THREE.Box3(); for (const m of group.children) if (re?.test(m.name)) b.union(m.geometry.boundingBox); return b.isEmpty() ? null : b; }, mb = box(MAG[id]), tb = id === 'shotgun' && box(TIP);
  if (mb) group.userData.mag = { re: MAG[id], at: new THREE.Vector3((mb.min.x + mb.max.x) / 2, mb.min.y + 0.035, (mb.min.z + mb.max.z) / 2) }; if (tb) group.userData.tip = { re: TIP, shells: box(/^slug/).getCenter(new THREE.Vector3()), hinge: new THREE.Vector3(0, tb.min.y + 0.015, tb.max.z) };
  group.userData.leftGrip = L.clone().sub(R); if (BACK[id]) { group.userData.leftGrip.z += BACK[id][0]; group.userData.leftGrip.y += BACK[id][1]; }
  group.userData.muzzle = fv.muzzle.clone().sub(R);
  { const right = boneFrame(fv.model, 'Right'), left = boneFrame(fv.model, 'Left'), hr = bakeHand(fv, 'Right', R, right), hl = bakeHand(fv, 'Left', L, left); if (hr && hl) { group.userData.hold = { right, left, hands: { r: hr, l: hl } }; if (id === 'shotgun') { closeFingers(fv.model, 'Left', [0.75, 0.85, 0.5]); group.userData.hold.hands.f = bakeHand(fv, 'Left', L, left); } } } // f: the left hand closed round two shells
  if (group.userData.leftGrip.length() < 0.15) { // both hands in one place: a pistol, held by pistol_hold.js
    const right = boneFrame(fv.model, 'Right'), left = boneFrame(fv.model, 'Left');
    if (right && left) group.userData.grip = { right, left, leftAt: group.userData.leftGrip };
  }
  return group;
}

// a static copy of the pack's gun for characters (null until the packs are loaded)
export function makeTpGun(id) {
  if (!packs.has(id)) return null;
  if (!tpTemplates.has(id)) tpTemplates.set(id, buildTpTemplate(id));
  const t = tpTemplates.get(id);
  if (!t) return null;
  const g = t.clone();
  g.userData = { leftGrip: t.userData.leftGrip, muzzle: t.userData.muzzle, grip: t.userData.grip, hold: t.userData.hold, butt: t.userData.butt, mag: t.userData.mag, tip: t.userData.tip, id, tp: true };
  return g;
}
