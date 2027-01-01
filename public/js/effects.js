// Visual effects: bullets, impacts, bullet holes, blood, explosions, smoke clouds, grenades in flight, and what the
// player's own gun throws out (flash, light, smoke, brass). Everything short-lived is one pooled draw (particles.js).
import * as THREE from 'three';
import { MAP } from './maps.js';
import { smokePuff } from './textures.js';
import { weaponModel } from './weaponModels.js';
import { Particles, CELL, fbm } from './particles.js';

const R = Math.random, rr = (a, b) => a + (b - a) * R();
const _v = new THREE.Vector3(), _w = new THREE.Vector3(), _q = new THREE.Quaternion(), _m = new THREE.Matrix4(), _s = new THREE.Vector3(), Z = new THREE.Vector3(0, 0, 1);

// what a bullet hit: the box (for shots) the point lies on tells the material
const METAL = /^(cont_|drum|fallen|pole|rail|bin|truck|wreck|roof|catwalk|furn_iron)/;
export function surfaceAt(x, y, z) {
  const on = (list, m) => list.find((b) => x > b[0] - m && x < b[3] + m && y > b[1] - m && y < b[4] + m && z > b[2] - m && z < b[5] + m);
  const b = on(MAP.shots, .03) || on(MAP.boxes, .03) || on(MAP.boxes, .15); // (things are drawn a little beside the box that stops a player)
  if (b)
    return METAL.test(b[6]) ? 'metal' : b[6] === 'boundary' ? 'brick' : /^(crate|planks|table|furn_wood)/.test(b[6]) ? 'wood' : /^(paving|sand|mound|boundary_earth)/.test(b[6]) ? 'ground' : 'concrete';
  return 'ground';
}

// bullet holes, painted once: [size in metres, picture(x, y) -> [r, g, b, alpha]]
const sm = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const HOLES = {
  concrete: [.17, (x, y) => { // a small dark hole in a pale, broken crater with fine cracks and dust round it
    const r = Math.hypot(x, y), t = Math.atan2(y, x), c = Math.cos(t), s = Math.sin(t);
    const crater = .3 + .3 * fbm(c * 1.6 + 5, s * 1.6 + 5) + .12 * fbm(c * 6, s * 6), hole = .1 + .05 * fbm(c * 3, s * 3 + 9);
    const inHole = sm(hole + .05, hole - .02, r), inCrater = sm(crater, crater - .06, r), crack = sm(.09, .02, Math.abs(((t * 1.27 + fbm(r * 4, 3) * 1.2 + 9) % 1.3) - .5) * r) * sm(.9, .3, r) * .55;
    const light = 112 + 70 * fbm(x * 9 + 3, y * 9) + 34 * (y / Math.max(r, .1)) * -1 * sm(hole, crater, r);
    const l = light * (1 - inHole) + 12 * inHole, a = Math.max(inHole, inCrater * .78, crack, sm(1, .2, r) * .16);
    const d = inCrater > .02 || inHole > .02 ? l : 40; return [d, d * .97, d * .92, a]; }],
  metal: [.055, (x, y) => { // punched through sheet: a small black hole, a thin, uneven edge of bare steel, the paint flaked off and scorched round it
    const r = Math.hypot(x, y), t = Math.atan2(y, x), c = Math.cos(t), s = Math.sin(t), e = .3 + .1 * fbm(c * 3 + 4, s * 3), flake = .5 + .42 * fbm(c * 2.3 + 8, s * 2.3);
    const inHole = sm(e, e - .07, r), rim = sm(e - .03, e + .03, r) * sm(e + .15, e + .06, r) * (.35 + .65 * fbm(c * 5, s * 5 + 2)), bare = sm(flake, flake - .1, r);
    const v = inHole > .5 ? 5 : rim > .2 ? 118 + 60 * fbm(x * 7, y * 7) + 22 * y : 46 + 26 * fbm(x * 8, y * 8); return [v, v * .97, v * .93, Math.max(inHole, rim * .9, bare * .72, sm(1, .35, r) * .3)]; }],
  wood: [.1, (x, y) => { // torn along the grain
    const n = fbm(x * 9, y * 1.4), r = Math.hypot(x, y * .8), split = sm(.16, .04, Math.abs(x + (n - .5) * .3)) * sm(.95, .3, Math.abs(y)) * n * 1.5, inHole = sm(.24, .16, r);
    const pale = sm(.45, .25, r + n * .15); const v = inHole > .4 ? 14 : 60 + 130 * pale; return [v, v * .78, v * .52, Math.max(inHole, split * .8, pale * .75)]; }],
  ground: [.16, (x, y) => { const r = Math.hypot(x, y) + (fbm(x * 4 + 2, y * 4) - .5) * .5; const v = 26 + 40 * sm(.2, .6, r); return [v, v * .92, v * .8, sm(.85, .15, r) * .75]; }],
};
const BRICK = new THREE.Color(.62, .33, .23), WHITE = new THREE.Color(1, 1, 1);
const MAX_HOLES = 70; // of each kind, the oldest goes first

export class Effects {
  constructor(scene) {
    this.scene = scene;
    this.fx = new Particles(scene, 800);
    this.smokes = new Map();
    this.nades = new Map();
    this.smokeTex = smokePuff();
    this.holes = {};
    for (const [k, [size, f]] of Object.entries(HOLES)) {
      const c = document.createElement('canvas'); c.width = c.height = 64;
      const g = c.getContext('2d', { willReadFrequently: true }), im = g.createImageData(64, 64);
      for (let j = 0; j < 64; j++) for (let i = 0; i < 64; i++) { const p = f((i + .5) / 32 - 1, 1 - (j + .5) / 32), o = (j * 64 + i) * 4; im.data[o] = p[0]; im.data[o + 1] = p[1]; im.data[o + 2] = p[2]; im.data[o + 3] = 255 * Math.min(1, p[3]) * sm(1, .9, Math.max(Math.abs(i / 32 - 1), Math.abs(j / 32 - 1))); }
      g.putImageData(im, 0, 0);
      const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace;
      const m = new THREE.InstancedMesh(new THREE.PlaneGeometry(size, size), new THREE.MeshLambertMaterial({ map, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }), MAX_HOLES);
      m.count = 0; m.frustumCulled = false; m.renderOrder = 1; m.name = 'holes_' + k; m.userData.next = 0; if (k === 'concrete') m.setColorAt(0, WHITE); scene.add(m); this.holes[k] = m;
    }
    this.nadeGeo = new THREE.SphereGeometry(0.09, 10, 8);
    this.nadeMats = { frag: new THREE.MeshStandardMaterial({ color: 0x3d4a2a }), smoke: new THREE.MeshStandardMaterial({ color: 0x8a8f96 }) };
    // One light for explosions and other fighters' muzzle flashes. It is either always there (High, Ultra; dark
    // most of the time) or never: showing and hiding a light makes every lit material pick a new shader, a freeze.
    this.light = new THREE.PointLight(0xffa040, 0, 18, 2);
    this.light.visible = false; this.lightT = 0; this.lightMax = 1; this.lightI = 0;
    scene.add(this.light);
  }

  useLight(on) { this.light.visible = on; }
  flashLight(p, intensity, time) {
    if (!this.light.visible || (this.lightT > 0 && this.light.intensity > intensity)) return;
    this.light.position.copy(p); this.lightI = this.light.intensity = intensity; this.lightT = this.lightMax = time;
  }

  // a bullet in flight: a thin glowing streak that covers the way in the time a bullet would, every third one a tracer
  bullet(from, to, tracer = true) {
    const dx = to.x - from.x, dy = to.y - from.y, dz = to.z - from.z, len = Math.hypot(dx, dy, dz);
    if (len < 2) return;
    const v = 340 / len;
    this.fx.add(from.x, from.y, from.z, { cell: CELL.streak, size: tracer ? .034 : .016, len: tracer ? 7 : 3.5, vel: [dx * v, dy * v, dz * v], life: len / 340, bullet: true, add: true, color: tracer ? [3.2, 1.7, .62] : [1.5, 1.2, .85], alpha: tracer ? .95 : .4 });
  }

  impact(point, normal, kind) {
    const [x, y, z] = point, f = this.fx, dim = y < -.8 ? .4 : 1; // the metro is dark
    if (kind === 1) { // a fighter: a fine dark mist and a few drops, no paint balloons
      for (let i = 0; i < 2; i++) f.add(x, y, z, { cell: CELL.mist, size: rr(.1, .16), grow: rr(.7, 1.1), life: rr(.22, .36), vel: [rr(-.5, .5), rr(-.1, .5), rr(-.5, .5)], drag: 3, color: [.16 * dim, .008, .006], alpha: .75, spin: rr(-1, 1) });
      f.add(x, y, z, { cell: CELL.drops, size: .1, grow: 1.5, life: .28, vel: [rr(-.6, .6), .3, rr(-.6, .6)], grav: 3, color: [.13 * dim, .006, .005], alpha: .95 });
      for (let i = 0; i < 4; i++) f.add(x, y, z, { cell: CELL.dot, size: .014, len: .05, life: rr(.25, .45), vel: [rr(-1.8, 1.8), rr(0, 2.2), rr(-1.8, 1.8)], grav: 9.8, color: [.14 * dim, .006, .005], alpha: 1 });
      return;
    }
    const n = normal && normal !== 0 ? normal : [0, 1, 0], kindOf = surfaceAt(x, y, z);
    const out = (s, sp) => [n[0] * s + rr(-sp, sp), n[1] * s + rr(-sp, sp), n[2] * s + rr(-sp, sp)];
    const px = x + n[0] * .03, py = y + n[1] * .03, pz = z + n[2] * .03;
    if (kindOf === 'metal') { // sparks that fly off, bounce light and die fast; hardly any smoke
      f.add(px, py, pz, { cell: CELL.dot, size: .16, life: .05, add: true, color: [3, 1.9, .8], alpha: .9 });
      for (let i = 0, k = 5 + R() * 6; i < k; i++) f.add(px, py, pz, { cell: CELL.streak, size: .008, len: rr(.05, .16), life: rr(.1, .34), vel: out(rr(2, 6), 3.2), grav: 9.8, drag: 1.5, add: true, color: [3.2, rr(1.3, 2.1), .6], alpha: 1 });
      f.add(px, py, pz, { cell: CELL.smoke, size: .06, grow: .5, life: .4, vel: out(.4, .15), drag: 2, color: [.35 * dim, .35 * dim, .35 * dim], alpha: .3 });
    } else {
      const c = { concrete: [.42, .39, .34], brick: [.33, .2, .145], wood: [.3, .22, .14], ground: [.2, .165, .125] }[kindOf].map((v) => v * dim), up = kindOf === 'ground' ? 1.8 : 1;
      f.add(px, py, pz, { cell: CELL.dust, size: .07, grow: 1.9 * up, life: rr(.22, .32), vel: out(2.2 * up, .3), drag: 6, color: c, alpha: .8 }); // the jet the bullet knocks out
      for (let i = 0; i < 2; i++) f.add(px, py, pz, { cell: i ? CELL.smoke : CELL.smoke2, size: rr(.08, .14), grow: rr(.35, .6) * up, life: rr(.6, 1.15), vel: out(.7 * up, .25), drag: 2.6, grav: -.12, color: c, alpha: .42, spin: rr(-.8, .8) }); // what hangs in the air
      for (let i = 0, k = 4 + R() * 4; i < k; i++) f.add(px, py, pz, { cell: kindOf === 'wood' ? CELL.chip2 : CELL.chip, size: rr(.012, .034), life: rr(.35, .7), vel: out(rr(1.5, 4), 1.6), grav: 9.8, drag: .6, spin: rr(-18, 18), color: c.map((v) => v * .75), alpha: 1 });
      if (kindOf === 'concrete' && R() < .35) f.add(px, py, pz, { cell: CELL.dot, size: .07, life: .04, add: true, color: [2.4, 1.6, .8], alpha: .7 });
    }
    if (normal && normal !== 0) {
      const m = this.holes[kindOf === 'brick' ? 'concrete' : kindOf], i = m.userData.next++ % MAX_HOLES, s = rr(.75, 1.2);
      _q.setFromUnitVectors(Z, _w.set(n[0], n[1], n[2]));
      if (kindOf !== 'wood') _q.multiply(new THREE.Quaternion().setFromAxisAngle(Z, R() * 6.28));
      m.setMatrixAt(i, _m.compose(_v.set(x + n[0] * .008, y + n[1] * .008, z + n[2] * .008), _q, _s.set(s, s, s)));
      if (m === this.holes.concrete) { m.setColorAt(i, kindOf === 'brick' ? BRICK : WHITE); m.instanceColor.needsUpdate = true; }
      m.count = Math.min(MAX_HOLES, m.userData.next); m.instanceMatrix.needsUpdate = true;
    }
    return kindOf;
  }

  // another fighter's shot: a burst at the muzzle, a tongue of flame along the barrel, a little smoke
  muzzle(p, dir, big = 1) {
    const f = this.fx, d = [dir.x, dir.y, dir.z];
    f.add(p.x, p.y, p.z, { cell: CELL.flash + (R() * 3 | 0), size: rr(.26, .42) * big, life: .045, add: true, color: [2.6, 1.9, 1.2], alpha: 1.2 });
    f.add(p.x + d[0] * .16 * big, p.y + d[1] * .16 * big, p.z + d[2] * .16 * big, { cell: CELL.flame, size: .15 * big, len: rr(.3, .5) * big, axis: d, fixed: true, life: .04, add: true, color: [2.6, 1.7, 1], alpha: 1.2 });
    f.add(p.x, p.y, p.z, { cell: CELL.smoke, size: .08, grow: .7, life: .5, vel: [d[0] * 1.2, d[1] * 1.2 + .25, d[2] * 1.2], drag: 3, color: [.4, .39, .37], alpha: .22 });
    this.flashLight(p, 9 * big, .06);
  }
  // powder smoke in front of the player's own muzzle, left behind as he moves
  gunSmoke(p, dir, big = 1) {
    this.fx.add(p.x, p.y, p.z, { cell: R() < .5 ? CELL.smoke : CELL.smoke2, size: .05 * big, grow: .34 * big, life: rr(.45, .8), vel: [dir.x * 1.6 + rr(-.1, .1), dir.y * 1.6 + .22, dir.z * 1.6 + rr(-.1, .1)], drag: 3.2, color: [.42, .41, .39], alpha: .13, in: .04, spin: rr(-1, 1) });
  }

  explosion(x, y, z) {
    const f = this.fx, g = y < -.8 ? .45 : 1; y += .25;
    f.add(x, y, z, { cell: CELL.dot, size: 5, grow: 14, life: .11, add: true, color: [3, 2.2, 1.3], alpha: 1 });
    for (let i = 0; i < 9; i++) f.add(x + rr(-.4, .4), y + rr(0, .6), z + rr(-.4, .4), { cell: CELL.fire, size: rr(1, 1.7), grow: rr(3, 6), life: rr(.26, .52), vel: [rr(-5, 5), rr(1, 5), rr(-5, 5)], drag: 5, add: .35, color: i < 3 ? [1.5, .5, .15] : [.85, .23, .05], alpha: .8, spin: rr(-3, 3) }); // fire covers what is behind it: nine that only add up would burn out to white
    for (let i = 0; i < 10; i++) f.add(x + rr(-.6, .6), y + rr(0, .8), z + rr(-.6, .6), { cell: R() < .5 ? CELL.smoke : CELL.smoke2, size: rr(.7, 1.2), grow: rr(.9, 1.7), life: rr(1.2, 2.4), vel: [rr(-3, 3), rr(.8, 3.4), rr(-3, 3)], drag: 2.4, grav: -.35, color: [.085 * g, .078 * g, .07 * g], alpha: .75, in: .1, spin: rr(-.6, .6) });
    for (let i = 0; i < 10; i++) { const a = i / 10 * 6.28 + R(), s = rr(5, 9); f.add(x, y - .15, z, { cell: CELL.dust, size: .5, grow: 2.6, life: rr(.5, .9), vel: [Math.cos(a) * s, rr(.2, .9), Math.sin(a) * s], drag: 4.5, color: [.25 * g, .21 * g, .165 * g], alpha: .6 }); }
    for (let i = 0; i < 26; i++) f.add(x, y, z, { cell: CELL.chip, size: rr(.02, .07), life: rr(.6, 1.3), vel: [rr(-9, 9), rr(3, 11), rr(-9, 9)], grav: 14, drag: .5, spin: rr(-14, 14), color: [.12 * g, .11 * g, .1 * g], alpha: 1 });
    for (let i = 0; i < 20; i++) f.add(x, y, z, { cell: CELL.streak, size: .02, len: rr(.2, .6), life: rr(.2, .55), vel: [rr(-14, 14), rr(1, 13), rr(-14, 14)], grav: 9.8, drag: 1.4, add: true, color: [3, 1.5, .5], alpha: 1 });
    this.flashLight(_v.set(x, y + .4, z), 110, .32);
  }

  // Smoke clouds from snapshots: [id, x, y, z, r, left]
  syncSmokes(list) {
    const seen = new Set();
    for (const [id, x, y, z, r, left] of list) {
      seen.add(id);
      let s = this.smokes.get(id);
      if (!s) {
        s = { group: new THREE.Group(), puffs: [], born: performance.now() / 1000 };
        for (let i = 0; i < 26; i++) {
          const m = new THREE.SpriteMaterial({ map: this.smokeTex, transparent: true, depthWrite: false, opacity: 0, color: 0xd8d8d8 });
          const sp = new THREE.Sprite(m);
          const a = Math.random() * Math.PI * 2, rr = Math.random() * r * 0.75;
          sp.position.set(Math.cos(a) * rr, Math.random() * r * 0.55, Math.sin(a) * rr);
          sp.userData.size = r * (0.7 + Math.random() * 0.6);
          sp.userData.spin = (Math.random() - 0.5) * 0.3;
          s.group.add(sp); s.puffs.push(sp);
        }
        s.group.position.set(x, Math.max(0, y - 0.6), z);
        this.scene.add(s.group);
        this.smokes.set(id, s);
      }
      s.left = left;
    }
    for (const [id, s] of this.smokes) if (!seen.has(id)) { this.scene.remove(s.group); this.smokes.delete(id); }
  }

  // Grenades in flight from snapshots: [id, kind, x, y, z]
  syncNades(list) {
    const seen = new Set();
    for (const [id, kind, x, y, z] of list) {
      seen.add(id);
      let m = this.nades.get(id);
      if (!m) {
        const real = kind === 'frag' ? weaponModel('grenade') : null;
        m = real || new THREE.Mesh(this.nadeGeo, this.nadeMats[kind] || this.nadeMats.frag);
        m.castShadow = true; this.scene.add(m); this.nades.set(id, m); m.position.set(x, y, z);
      }
      m.userData.target = [x, y, z];
    }
    for (const [id, m] of this.nades) if (!seen.has(id)) { this.scene.remove(m); this.nades.delete(id); }
  }

  update(dt) {
    const t = performance.now() / 1000;
    if (this.lightT > 0) { this.lightT -= dt; this.light.intensity = this.lightT > 0 ? this.lightI * (this.lightT / this.lightMax) : 0; }
    this.fx.update(dt);
    for (const s of this.smokes.values()) {
      const age = t - s.born;
      const fadeIn = Math.min(1, age / 1.5), fadeOut = Math.min(1, (s.left ?? 10) / 2.5);
      const op = 0.92 * fadeIn * fadeOut;
      for (const p of s.puffs) {
        p.material.opacity = op;
        const sz = p.userData.size * (0.5 + 0.5 * fadeIn);
        p.scale.set(sz, sz, 1);
        p.material.rotation += p.userData.spin * dt;
      }
    }
    for (const m of this.nades.values()) {
      const tg = m.userData.target;
      m.position.x += (tg[0] - m.position.x) * Math.min(1, dt * 15);
      m.position.y += (tg[1] - m.position.y) * Math.min(1, dt * 15);
      m.position.z += (tg[2] - m.position.z) * Math.min(1, dt * 15);
    }
  }

  // how much the camera is inside a smoke cloud (0..1)
  smokeAt(pos) {
    let v = 0;
    for (const s of this.smokes.values()) {
      const c = s.group.position;
      const d = Math.hypot(pos.x - c.x, pos.y - (c.y + 1.5), pos.z - c.z);
      const r = 5;
      if (d < r) v = Math.max(v, (1 - d / r) * Math.min(1, (s.left ?? 10) / 2.5));
    }
    return v;
  }
}

// What the player's own gun throws out, in the space of the first-person camera: flash, its light on gun and hands,
// and the empty cases.
const BIG = { smg: .72, ar: 1, lmg: 1.1, shotgun: 1.6, sniper: 1.75, pistol: .62 };
export const blastSize = (w) => BIG[w] || 1;
const CASES = 14;
export class GunFx {
  constructor(scene) {
    this.fx = new Particles(scene, 60);
    this.light = new THREE.PointLight(0xffb060, 0, 2.2, 1.6); scene.add(this.light); // always there: a light that comes and goes means new shaders
    const g = new THREE.CylinderGeometry(.0052, .0058, .036, 8); g.rotateX(Math.PI / 2);
    this.brass = new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial({ color: 0x6e5630, metalness: .55, roughness: .45 }), CASES);
    this.brass.frustumCulled = false; this.brass.count = CASES; this.cases = []; this.next = 0; scene.add(this.brass);
    for (let i = 0; i < CASES; i++) { this.cases.push({ life: 0, p: new THREE.Vector3(), v: new THREE.Vector3(), r: new THREE.Euler(), w: new THREE.Vector3(), s: 1, wait: 0 }); this.brass.setMatrixAt(i, _m.makeScale(0, 0, 0)); }
  }
  // at: the muzzle, dir: where the barrel points, port: the ejection port (all in camera space)
  shot(weapon, at, dir, port, ads) {
    const k = BIG[weapon] || 1, f = this.fx, d = [dir.x, dir.y, dir.z], a = 1 - ads * .45; // aimed, a full blast would hide the target
    const s = .17 * k * rr(.8, 1.25) * a;
    f.add(at.x, at.y, at.z, { cell: CELL.flash + (R() * 3 | 0), size: s, grow: s * 5, life: .042, add: true, color: [2.6, 2, 1.35], alpha: 1.25 });
    if (R() < .7 || k > 1.3) f.add(at.x + d[0] * .1 * k, at.y + d[1] * .1 * k, at.z + d[2] * .1 * k, { cell: CELL.flame, size: .085 * k * a, len: .24 * k * rr(.7, 1.2), axis: d, fixed: true, life: .036, add: true, color: [2.6, 1.7, 1], alpha: 1.1 });
    for (let i = 0; i < 3 * k; i++) f.add(at.x, at.y, at.z, { cell: CELL.streak, size: .0022, len: rr(.02, .06), life: rr(.05, .13), vel: [d[0] * 5 + rr(-1.6, 1.6), d[1] * 5 + rr(-1.2, 1.6), d[2] * 5 + rr(-1, 1)], add: true, color: [3, 1.7, .7], alpha: 1 });
    this.light.position.copy(at).addScaledVector(dir, -.06); this.light.position.y += .05; this.light.intensity = 1.5 * k;
    if (weapon !== 'shotgun') this.eject(port, weapon === 'sniper' ? .62 : .012, weapon, 1 - ads * .45); // the double barrel keeps its shells until it is opened
  }
  eject(p, wait, weapon, k = 1) {
    const c = this.cases[this.next++ % CASES];
    c.wait = wait; c.life = .75; c.p.copy(p); c.v.set(rr(1.1, 1.6), rr(.7, 1.15), rr(-.9, -.4)); // aside, up and a little ahead, not into the eye c.r.set(R() * 6, 1.4, R() * 6); c.w.set(rr(-26, 26), rr(-14, 14), rr(-26, 26));
    c.s = { pistol: .55, smg: .55, sniper: 1.35, lmg: 1.05 }[weapon] || .8; c.s *= k;
  }
  update(dt) {
    this.light.intensity *= Math.exp(-dt * 38); if (this.light.intensity < .01) this.light.intensity = 0;
    this.fx.update(dt);
    let any = false;
    this.cases.forEach((c, i) => {
      if (c.life <= 0) return;
      any = true;
      if (c.wait > 0) { c.wait -= dt; return; }
      c.life -= dt; c.v.y -= 9.8 * dt * .7; c.p.addScaledVector(c.v, dt); c.r.x += c.w.x * dt; c.r.y += c.w.y * dt; c.r.z += c.w.z * dt;
      const s = c.life > 0 ? c.s : 0; this.brass.setMatrixAt(i, _m.compose(c.p, _q.setFromEuler(c.r), _s.set(s, s, s)));
    });
    if (any) this.brass.instanceMatrix.needsUpdate = true;
    this.brass.visible = any;
  }
}
