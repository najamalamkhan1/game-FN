// Blocky original character + weapon models built from boxes.
import * as THREE from 'three';
import { makeTpGun } from './fpsArms.js';
import { nameTag } from './textures.js';
import { weaponModel } from './weaponModels.js';
import { makeCharacter, poseCharacter, wearHands } from './characterModels.js';
import { applyGunSkin } from './skins.js';

const matCache = new Map();
function mat(color, opts = {}) {
  const key = color + JSON.stringify(opts);
  if (!matCache.has(key)) matCache.set(key, new THREE.MeshStandardMaterial({ color, roughness: 0.7, ...opts }));
  return matCache.get(key);
}
function box(w, h, d, color, x = 0, y = 0, z = 0, opts) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(color, opts));
  m.position.set(x, y, z);
  return m;
}
function cyl(r, len, color, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 12), mat(color, { metalness: 0.4, roughness: 0.4 }));
  m.rotation.x = Math.PI / 2;
  m.position.set(x, y, z);
  return m;
}

// Gun pointing toward -Z, origin at the grip. Returns { group, muzzle: Vector3, real }
// Uses the real model when it has loaded, otherwise a simple block model.
export function makeGun(id) {
  const real = weaponModel(id);
  if (real) return { group: real, muzzle: real.userData.muzzle, real: true };
  const g = new THREE.Group();
  const dark = 0x2b2d30, black = 0x18191b, metal = 0x55585c;
  let muzzleZ = -0.6;
  switch (id) {
    case 'smg':
      g.add(box(0.07, 0.11, 0.34, 0xd9cfb4, 0, 0.02, -0.12));
      g.add(box(0.05, 0.05, 0.12, black, 0, 0.03, -0.34));
      g.add(box(0.045, 0.17, 0.05, black, 0, -0.1, -0.16));
      g.add(box(0.05, 0.12, 0.05, 0xd9cfb4, 0, -0.07, 0.0));
      g.add(box(0.05, 0.05, 0.16, black, 0, 0.02, 0.12));
      g.add(box(0.04, 0.05, 0.08, black, 0, 0.1, -0.12));
      muzzleZ = -0.41; break;
    case 'ar':
      g.add(box(0.06, 0.1, 0.5, dark, 0, 0.02, -0.16));
      g.add(cyl(0.015, 0.28, metal, 0, 0.03, -0.54));
      g.add(box(0.05, 0.16, 0.06, black, 0, -0.1, -0.2));
      g.add(box(0.045, 0.12, 0.05, black, 0, -0.08, 0.02));
      g.add(box(0.05, 0.08, 0.22, dark, 0, 0.0, 0.2));
      g.add(box(0.05, 0.06, 0.1, black, 0, 0.1, -0.12));
      g.add(box(0.03, 0.03, 0.005, 0xff2020, 0, 0.115, -0.16, { emissive: 0xff2020, emissiveIntensity: 2 }));
      muzzleZ = -0.69; break;
    case 'lmg':
      g.add(box(0.09, 0.13, 0.62, 0x3b3f2c, 0, 0.02, -0.18));
      g.add(cyl(0.022, 0.4, metal, 0, 0.03, -0.66));
      g.add(box(0.12, 0.13, 0.13, 0x4a4f36, 0.02, -0.1, -0.16));
      g.add(box(0.05, 0.12, 0.05, black, 0, -0.08, 0.04));
      g.add(box(0.06, 0.09, 0.24, 0x3b3f2c, 0, 0.0, 0.24));
      g.add(box(0.02, 0.16, 0.02, metal, 0.04, -0.08, -0.7));
      g.add(box(0.02, 0.16, 0.02, metal, -0.04, -0.08, -0.7));
      muzzleZ = -0.87; break;
    case 'shotgun':
      g.add(cyl(0.025, 0.7, 0x3a3c40, 0, 0.04, -0.36));
      g.add(cyl(0.022, 0.6, 0x2a2b2e, 0, -0.01, -0.33));
      g.add(box(0.07, 0.06, 0.18, 0x8a5a2b, 0, -0.01, -0.36));
      g.add(box(0.06, 0.1, 0.18, dark, 0, 0.02, -0.02));
      g.add(box(0.05, 0.13, 0.28, 0x8a5a2b, 0, -0.03, 0.2));
      muzzleZ = -0.72; break;
    case 'sniper':
      g.add(box(0.06, 0.1, 0.7, 0x4f5f2f, 0, 0.0, -0.12));
      g.add(cyl(0.018, 0.5, metal, 0, 0.02, -0.7));
      g.add(cyl(0.035, 0.32, black, 0, 0.11, -0.12));
      g.add(box(0.05, 0.12, 0.05, black, 0, -0.08, 0.02));
      g.add(box(0.05, 0.12, 0.26, 0x4f5f2f, 0, -0.02, 0.3));
      g.add(box(0.04, 0.07, 0.06, black, 0, -0.08, -0.12));
      muzzleZ = -0.95; break;
    case 'pistol':
    default:
      g.add(box(0.045, 0.06, 0.2, 0x2a2b2e, 0, 0.03, -0.06));
      g.add(box(0.04, 0.12, 0.05, black, 0, -0.04, 0.02));
      muzzleZ = -0.17; break;
  }
  g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  return { group: g, muzzle: new THREE.Vector3(0, 0.03, muzzleZ) };
}

export const TEAM_COLORS = { A: 0x2f6fd6, B: 0xd23a32 };
const FFA_COLORS = [0xd2843a, 0x8f3ad2, 0x3ab0a0, 0xc23a7a, 0x7a9a2a, 0xd2c23a, 0x3a6ad2, 0xb04a2a, 0x5a5a5a, 0x2a9ad2];

export function playerColor(team, id) {
  if (team === 'A' || team === 'B') return TEAM_COLORS[team];
  let h = 0; for (const ch of String(id)) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return FFA_COLORS[h % FFA_COLORS.length];
}

// Outfit per fighter. Team color goes on headgear, armband and shoulder marks only.
export const OUTFITS = {
  dash:    { shirt: 0x3d4a3a, pants: 0x2f3338, boots: 0xd9d6cf, skin: 0xc99872, width: 0.46, legW: 0.19, sleeve: 0x3d4a3a },
  sarge:   { shirt: 0x4e5446, pants: 0x3a3f36, boots: 0x1e1f21, skin: 0xd7a77f, width: 0.52, legW: 0.2, sleeve: 0x4e5446 },
  atlas:   { shirt: 0x2f3133, pants: 0x2a2c2e, boots: 0x18191a, skin: 0x8d5f43, width: 0.62, legW: 0.24, sleeve: 0x2f3133 },
  breach:  { shirt: 0x26292d, pants: 0x34373b, boots: 0x1a1b1d, skin: 0xb98763, width: 0.54, legW: 0.21, sleeve: 0x26292d },
  whisper: { shirt: 0x5b5a3c, pants: 0x4a4a32, boots: 0x2e2a22, skin: 0xe0b48e, width: 0.48, legW: 0.19, sleeve: 0x5b5a3c },
  ranger:  { shirt: 0x6b6549, pants: 0x6b6549, boots: 0x7a6244, skin: 0xd7a77f, width: 0.54, legW: 0.2, sleeve: 0x6b6549 },
};

export function makePlayer(color, fighter = 'sarge', skin = 'default') {
  // rigged, animated character when it has loaded
  const ch = makeCharacter(fighter, skin);
  if (ch) {
    ch.userData = { ...ch.userData, gunId: null, gun: null, fighter, skin, walk: 0 };
    return ch;
  }
  const o = OUTFITS[fighter] || OUTFITS.sarge;
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const hipY = 0.9, W = o.width, lw = o.legW;
  const legL = new THREE.Group(), legR = new THREE.Group();
  legL.position.set(-W / 4, hipY, 0); legR.position.set(W / 4, hipY, 0);
  for (const leg of [legL, legR]) {
    leg.add(box(lw, 0.82, lw + 0.04, o.pants, 0, -0.41, 0));
    leg.add(box(lw + 0.02, 0.12, 0.32, o.boots, 0, -0.84, -0.04));
    if (fighter === 'breach' || fighter === 'atlas') leg.add(box(lw + 0.03, 0.14, 0.06, 0x18191a, 0, -0.42, -0.13)); // knee pads
  }
  body.add(legL, legR);
  const torso = new THREE.Group();
  torso.position.y = hipY;
  torso.add(box(W, 0.62, 0.3, o.shirt, 0, 0.31, 0));
  const head = new THREE.Group();
  head.position.y = 0.62;
  head.add(box(0.3, 0.3, 0.3, o.skin, 0, 0.17, 0));
  head.add(box(0.2, 0.04, 0.02, 0x15161a, 0, 0.22, -0.155)); // eyes
  switch (fighter) {
    case 'dash': // light: cap + headset, no vest
      head.add(box(0.32, 0.09, 0.32, color, 0, 0.34, 0));
      head.add(box(0.3, 0.03, 0.14, color, 0, 0.3, -0.2));
      head.add(box(0.05, 0.12, 0.12, 0x1a1a1a, -0.17, 0.18, 0)); head.add(box(0.05, 0.12, 0.12, 0x1a1a1a, 0.17, 0.18, 0));
      torso.add(box(W + 0.02, 0.08, 0.32, 0x2a2a2a, 0, 0.05, 0)); // belt
      break;
    case 'atlas': // heavy: full helmet with visor, big plates, shoulder pads
      head.add(box(0.36, 0.36, 0.36, 0x2b2d2f, 0, 0.2, 0));
      head.add(box(0.3, 0.1, 0.02, 0x111317, 0, 0.21, -0.185, { metalness: 0.6, roughness: 0.2 }));
      head.add(box(0.37, 0.05, 0.37, color, 0, 0.36, 0));
      torso.add(box(W + 0.06, 0.46, 0.4, 0x3a3d40, 0, 0.36, 0));
      torso.add(box(0.2, 0.12, 0.3, color, -W / 2 - 0.06, 0.6, 0)); torso.add(box(0.2, 0.12, 0.3, color, W / 2 + 0.06, 0.6, 0));
      for (let i = 0; i < 3; i++) torso.add(box(0.1, 0.12, 0.06, 0x5a5a3a, -0.18 + i * 0.12, 0.16, -0.21)); // ammo pouches
      break;
    case 'breach': // gas mask + beanie, plate carrier with team stripe
      head.add(box(0.31, 0.1, 0.31, 0x222326, 0, 0.33, 0));
      head.add(box(0.24, 0.16, 0.06, 0x1b1c1e, 0, 0.12, -0.17));
      head.add(box(0.07, 0.07, 0.08, 0x3a3b3d, -0.08, 0.07, -0.21)); head.add(box(0.07, 0.07, 0.08, 0x3a3b3d, 0.08, 0.07, -0.21));
      torso.add(box(W + 0.03, 0.38, 0.36, 0x1f2124, 0, 0.36, 0));
      torso.add(box(W + 0.04, 0.06, 0.37, color, 0, 0.5, 0));
      break;
    case 'whisper': // hooded marksman with ghillie strips
      head.add(box(0.36, 0.34, 0.36, o.shirt, 0, 0.2, 0.02));
      head.add(box(0.3, 0.1, 0.06, o.shirt, 0, 0.36, -0.17));
      for (let i = 0; i < 6; i++) torso.add(box(0.05, 0.3 + (i % 3) * 0.08, 0.04, i % 2 ? 0x6b6a40 : 0x4f5030, -W / 2 + 0.05 + i * (W - 0.1) / 5, 0.4, 0.17));
      torso.add(box(W + 0.02, 0.2, 0.32, 0x4a4a32, 0, 0.5, 0));
      break;
    default: // sarge: helmet + vest
      head.add(box(0.34, 0.13, 0.36, color, 0, 0.33, 0.01));
      torso.add(box(W + 0.02, 0.34, 0.34, 0x2e3236, 0, 0.36, 0));
  }
  torso.add(head);
  const arms = new THREE.Group();
  arms.position.set(0, 0.5, 0);
  const aw = fighter === 'atlas' ? 0.15 : 0.13;
  arms.add(box(aw, aw, 0.5, o.sleeve, -W / 2 + 0.04, 0, -0.2));
  arms.add(box(aw, aw, 0.42, o.sleeve, W / 2 - 0.06, -0.02, -0.18));
  arms.add(box(aw + 0.01, 0.06, 0.12, color, -W / 2 + 0.04, 0, -0.02)); // team armband
  arms.add(box(aw + 0.01, 0.06, 0.12, color, W / 2 - 0.06, -0.02, -0.02));
  arms.add(box(0.1, 0.1, 0.1, o.skin, -0.12, 0, -0.46));
  const gunHolder = new THREE.Group();
  gunHolder.position.set(0.05, 0.02, -0.38);
  arms.add(gunHolder);
  torso.add(arms);
  body.add(torso);
  root.traverse((o) => { if (o.isMesh) { o.castShadow = true; } });
  root.userData = { body, legL, legR, torso, head, arms, gunHolder, gunId: null, walk: 0, fighter };
  return root;
}

export function setPlayerGun(model, id) {
  const u = model.userData;
  if (u.gunId === id) return;
  if (u.char) {
    if (u.gun) model.remove(u.gun);
    // the same gun as in first person, placed by the pack's two hand grips; loose model as fallback
    u.gun = makeTpGun(id) || makeGun(id).group;
    if (u.skin && u.skin !== 'default') applyGunSkin(u.gun, u.skin); // the gun in the fighter's camo
    model.add(u.gun); wearHands(model, u.gun.userData.hold);
    u.gunId = id;
    return;
  }
  u.gunHolder.clear();
  const made = makeGun(id);
  made.group.scale.multiplyScalar(made.real ? 1 : 1.1);
  u.gunHolder.add(made.group);
  u.gunId = id;
}

export function posePlayer(model, state) {
  const { speed, crouch, pitch, dt, alive } = state;
  const u = model.userData;
  if (u.char) {
    poseCharacter(model, { vf: speed, vr: 0, air: false, reloading: false, firing: false, ...state }, u.gun);
    return;
  }
  u.walk += dt * Math.min(speed, 8) * 1.6;
  const swing = Math.min(1, speed / 5) * 0.7;
  u.legL.rotation.x = Math.sin(u.walk) * swing;
  u.legR.rotation.x = -Math.sin(u.walk) * swing;
  const cy = crouch ? -0.42 : 0;
  u.body.position.y += (cy - u.body.position.y) * Math.min(1, dt * 12);
  u.legL.scale.y = u.legR.scale.y = 1;
  u.arms.rotation.x = pitch;
  u.head.rotation.x = pitch * 0.6;
  if (!alive) { model.rotation.z = Math.min(Math.PI / 2, model.rotation.z + dt * 6); }
  else model.rotation.z = 0;
}

export function makeNameSprite(text, color) {
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: nameTag(text, color), depthWrite: false, transparent: true }));
  sprite.scale.set(1.6, 0.4, 1);
  sprite.position.y = 2.25;
  sprite.renderOrder = 10;
  return sprite;
}
