// What a shot does to things besides a mark: glass breaks, a fuel tanker catches fire, water splashes. Every page works it out for itself from the shots
// the server tells everybody about, so all players see the same. Nobody is hurt by it, and a new match puts everything back.
// The glass does not stop a shot (tools/bake_shots.mjs leaves it out): it flies on into the seats.
import * as THREE from 'three';
import { CELL } from './particles.js';
import { glass } from './enamel.js';
import { flames, smoke, clock, smokeTime } from './smoke.js';
import { groundAt, waterAt } from './puddles.js';
import * as A from './audio.js';

export const panes = [], tankers = []; // vehicles_v2.js and war_machines.js put in what there is
const R = Math.random, rr = (a, b) => a + (b - a) * R(), SHARDS = 360, BURNS = 50; // seconds
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _s = new THREE.Vector3(), ray = new THREE.Raycaster();

export class Breakables {
  constructor(scene, effects) {
    this.fx = effects.fx; this.effects = effects; this.marks = []; this.next = 0; this.live = [];
    // splinters that fall and stay lying
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, -0.35, 0, 0.55, -0.2, 0, -0.05, 0.6, 0], 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1], 3));
    const m = new THREE.MeshLambertMaterial({ color: 0xb9cfcb, emissive: 0x1d2625, side: THREE.DoubleSide, transparent: true, opacity: 0.72 }); m.name = 'splinters';
    this.shards = new THREE.InstancedMesh(g, m, SHARDS); this.shards.count = 0; this.shards.frustumCulled = false; this.shards.name = 'splinters'; scene.add(this.shards);
    // a hole with cracks round it, for a windscreen that still holds
    const S = 256, c = document.createElement('canvas'); c.width = c.height = S; const k = c.getContext('2d'); k.translate(S / 2, S / 2); k.lineCap = 'round';
    const arms = Array.from({ length: 15 }, (_, i) => ({ a: (i + rr(-0.3, 0.3)) / 15 * 6.283, l: rr(60, 124) })), at = (i, r) => { const q = arms[i % 15]; return [Math.cos(q.a + 0.05 * Math.sin(r * 0.07 + i)) * r, Math.sin(q.a + 0.05 * Math.sin(r * 0.07 + i)) * r]; };
    for (let i = 0; i < 15; i++) { k.strokeStyle = 'rgba(232,240,238,.85)'; k.lineWidth = 1.5; k.beginPath(); k.moveTo(...at(i, 6)); for (let r = 14; r < arms[i].l; r += 9) k.lineTo(...at(i, r)); k.stroke(); for (const r of [15, 27, 43, 66]) if (R() < 1.05 - r / 90 && r < arms[i].l && r < arms[(i + 1) % 15].l) { k.lineWidth = 1.1; k.strokeStyle = `rgba(232,240,238,${0.8 - r / 130})`; k.beginPath(); k.moveTo(...at(i, r)); k.lineTo(...at(i + 1, r + rr(-3, 3))); k.stroke(); } }
    const w = k.createRadialGradient(0, 0, 3, 0, 0, 26); w.addColorStop(0, 'rgba(238,244,242,.95)'); w.addColorStop(1, 'rgba(238,244,242,0)'); k.fillStyle = w; k.fillRect(-30, -30, 60, 60); k.fillStyle = '#050606'; k.beginPath(); k.arc(0, 0, 5, 0, 7); k.fill();
    const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 4; const cm = new THREE.MeshLambertMaterial({ map, transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }); cm.name = 'pane_cracks';
    this.cracks = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), cm, 40); this.cracks.count = 0; this.cracks.frustumCulled = false; this.cracks.renderOrder = 3; this.cracks.name = 'pane_cracks'; scene.add(this.cracks); this.crackOf = [];
    // ripples on water
    const rg = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), rm = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, vertexShader: 'varying vec2 vQ; varying float vF; void main() { vQ = uv * 2.0 - 1.0; vF = instanceColor.r; gl_Position = projectionMatrix * viewMatrix * instanceMatrix * vec4(position, 1.0); }', fragmentShader: 'varying vec2 vQ; varying float vF; void main() { float r = length(vQ), w = sin((r - 0.55) * 22.0) * smoothstep(0.35, 0.62, r) * smoothstep(1.0, 0.8, r); gl_FragColor = vec4(w > 0.0 ? vec3(0.78, 0.84, 0.9) : vec3(0.05, 0.06, 0.07), abs(w) * vF * vF * 0.5); }' }); rm.name = 'ripples';
    this.rings = new THREE.InstancedMesh(rg, rm, 36); this.rings.setColorAt(0, COLOUR); this.rings.count = 0; this.rings.frustumCulled = false; this.rings.renderOrder = 2; this.rings.name = 'ripples'; scene.add(this.rings); this.waves = [];
    this.scene = scene; this.fires = [];
    if (tankers.length) { // one draw for all flames and one for the smoke of a tanker, there from the start (size nought), or the first shot would wait for their shaders
      for (const t of tankers) { const { x, z, half, top } = t, f = { t, lit: { value: 0 }, span: { value: new THREE.Vector2(1e9, 1e9) }, at: -1, leaks: [], boom: false };
        const list = [[x, top - 0.25, z - half * 0.5, 1.5, 2.6, 12], [x + 0.1, top - 0.25, z + half * 0.05, 1.7, 3.3, 14], [x - 0.1, top - 0.25, z + half * 0.6, 1.4, 2.5, 11]]; for (const s of [-1, 1]) for (const q of [-0.8, -0.42, 0, 0.42, 0.8]) list.push([x + s * (0.8 + 0.3 * R()), 0.0, z + q * half, 2.0, 1.3 + 0.7 * R(), 15]);
        f.flames = flames(list, f.lit); f.smoke = smoke([[x, top + 0.5, z - half * 0.3, 1.5, 34, 0.97, 30, 11, 1], [x, top + 0.6, z + half * 0.4, 1.6, 38, 0.97, 30, 12, 1]], { fog: [0.56, 0.61, 0.66], span: f.span });
        const gl = new THREE.Mesh(new THREE.PlaneGeometry(13, half * 2 + 9).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, toneMapped: false, blending: THREE.AdditiveBlending, uniforms: { lit: f.lit, time: clock }, vertexShader: 'varying vec2 vQ; void main() { vQ = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: 'uniform float lit, time; varying vec2 vQ; void main() { float r = max(0.0, 1.0 - length(vQ)); gl_FragColor = vec4(vec3(0.5, 0.17, 0.035) * r * r * lit * (0.8 + 0.12 * sin(time * 11.0) + 0.08 * sin(time * 23.0)), 1.0); }' })); gl.position.set(x, 0.035, z); gl.renderOrder = 1; gl.name = 'fire_glow';
        const soot = new THREE.Mesh(new THREE.PlaneGeometry(9, half * 2 + 6).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { char: t.char, lit: f.lit, time: clock }, vertexShader: 'varying vec2 vQ, vP; void main() { vQ = uv * 2.0 - 1.0; vP = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
          fragmentShader: `uniform float char, lit, time; varying vec2 vQ, vP; float h(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); } float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
void main() { float edge = 1.0 - max(abs(vQ.x), abs(vQ.y)) + 0.35 * (n(vP * 0.9) - 0.5) + 0.16 * (n(vP * 3.7) - 0.5), a = smoothstep(0.12, 0.6, edge) * smoothstep(0.0, 0.5, char) * (0.62 + 0.25 * n(vP * 6.0));
  float pool = smoothstep(0.22, 0.6, edge) * lit * (0.75 + 0.25 * sin(time * 9.0 + n(vP * 1.3) * 12.0)), f = 0.6 * n(vP * 2.3 + vec2(time * 0.5, -time * 1.4)) + 0.4 * n(vP * 5.9 - vec2(time * 1.1, time * 2.1)), fl = pool * smoothstep(0.38, 0.8, f); // burning fuel on the ground
  vec3 fireC = mix(vec3(0.75, 0.13, 0.01), vec3(1.0, 0.55, 0.16), smoothstep(0.55, 0.85, f)); gl_FragColor = vec4(mix(vec3(0.02, 0.018, 0.016), fireC, fl), max(a, fl * 0.9)); }` })); soot.position.set(x, 0.03, z); soot.renderOrder = 1; soot.name = 'fire_glow_soot';
        scene.add(f.flames, f.smoke, soot, gl); this.fires.push(f); }
    }
  }

  // a shot from o to e ([x, y, z, what it hit, normal]). True: it ended in water, and that is shown already
  shot(o, e) {
    const from = _a.set(o[0], o[1], o[2]), to = _b.set(e[0], e[1], e[2]), dir = to.clone().sub(from), len = dir.length(); if (len < 0.01) return false; dir.divideScalar(len);
    ray.set(from, dir); ray.far = len + 0.05;
    for (const p of panes) { if (p.gone) continue; const hit = ray.intersectObject(p.mesh, false)[0]; if (hit) this.glass(p, hit, dir); }
    if (e[3] === 0) for (const f of this.fires) { const t = f.t; if (Math.abs(e[0] - t.x) < t.R + 0.14 && Math.abs(e[1] - t.Y) < t.R + 0.3 && Math.abs(e[2] - t.z) < t.half + 0.5) this.ignite(f, e); }
    const sea = waterAt.sea, through = sea !== undefined && dir.y < -0.01 && (e[3] === 2 ? to.y < sea : e[3] === 0 && Math.abs(to.y) < 0.03 && e[4]?.[1] > 0.9 && !groundAt(to.x, to.z)); if (through) { const k = (from.y - sea) / -dir.y; this.splash(from.x + dir.x * k, sea + 0.03, from.z + dir.z * k, 4.5); return true; }
    if (e[3] === 0 && e[4] && e[4][1] > 0.8 && waterAt(e[0], e[1], e[2])) { this.splash(e[0], e[1] + 0.012, e[2], 1.9); return true; }
    return false;
  }
  blast(x, y, z) { // a grenade
    for (const p of panes) { if (p.gone) continue; const c = this.centre(p); if (c.distanceTo(_a.set(x, y, z)) < 5.5) this.shatter(p, c.clone().sub(_a).normalize()); }
    for (const f of this.fires) { const t = f.t, d = Math.hypot(Math.max(0, Math.abs(x - t.x) - t.R), Math.max(0, Math.abs(z - t.z) - t.half)); if (d < 3) this.ignite(f, null); }
  }
  centre(p) { p.mesh.geometry.boundingSphere || p.mesh.geometry.computeBoundingSphere(); return p.centre ||= p.mesh.geometry.boundingSphere.center.clone().applyMatrix4(p.mesh.matrixWorld); }

  glass(p, hit, dir) {
    p.hits++; const d = hit.point.distanceTo(this.listener || hit.point); A.playGlass(p.hits >= p.tough, d);
    const n = hit.face.normal.clone().transformDirection(p.mesh.matrixWorld); if (n.dot(dir) > 0) n.negate(); p.n = n;
    for (let i = 0; i < 9; i++) this.fx.add(hit.point.x, hit.point.y, hit.point.z, { cell: CELL.chip2, size: rr(0.008, 0.02), life: rr(0.3, 0.7), vel: [n.x * rr(0.5, 3) + rr(-1, 1), rr(-0.3, 1.8), n.z * rr(0.5, 3) + rr(-1, 1)], grav: 9.8, spin: rr(-20, 20), color: [0.75, 0.84, 0.82], alpha: 0.95 });
    if (p.hits >= p.tough) return this.shatter(p, dir);
    const i = this.crackOf.length < 40 ? this.crackOf.push(p) - 1 : this.next++ % 40, u = hit.uv || { x: 0.5, y: 0.5 }, s = Math.max(0.1, Math.min(rr(0.55, 0.8), 2 * Math.min(Math.min(u.x, 1 - u.x) * p.wide, Math.min(u.y, 1 - u.y) * p.high))); this.crackOf[i] = p; // never past the edge of the pane
    // laminated: it cracks and holds
    _q.setFromUnitVectors(_s.set(0, 0, 1), n).multiply(new THREE.Quaternion().setFromAxisAngle(_s.set(0, 0, 1), R() * 6.28)); this.cracks.setMatrixAt(i, _m.compose(hit.point.clone().addScaledVector(n, 0.012), _q, _s.set(s, s, s))); this.cracks.count = this.crackOf.length; this.cracks.instanceMatrix.needsUpdate = true;
  }
  shatter(p, dir) {
    p.gone = true; p.mesh.material = glass().broken;
    this.crackOf.forEach((q, i) => { if (q === p) this.cracks.setMatrixAt(i, _m.makeScale(0, 0, 0)); }); this.cracks.instanceMatrix.needsUpdate = true;
    const g = p.mesh.geometry, P = g.attributes.position, I = g.index, n = I ? I.count / 3 : P.count / 3, c = this.centre(p), big = Math.min(70, 26 + g.boundingSphere.radius * p.mesh.matrixWorld.getMaxScaleOnAxis() * 50);
    for (let k = 0; k < big; k++) { const t = Math.floor(R() * n) * 3, ix = (j) => (I ? I.getX(t + j) : t + j); let u = R(), v = R(); if (u + v > 1) { u = 1 - u; v = 1 - v; }
      const a = new THREE.Vector3().fromBufferAttribute(P, ix(0)), at = a.clone().addScaledVector(_s.fromBufferAttribute(P, ix(1)).sub(a), u).addScaledVector(_s.fromBufferAttribute(P, ix(2)).sub(a), v).applyMatrix4(p.mesh.matrixWorld);
      if (k % 2) this.live.push({ i: this.slot(), p: at, v: new THREE.Vector3(dir.x * rr(0, 2.6) + rr(-0.9, 0.9), rr(-0.4, 1.3), dir.z * rr(0, 2.6) + rr(-0.9, 0.9)), r: new THREE.Vector3(R() * 6, R() * 6, R() * 6), w: rr(4, 14), s: rr(0.018, 0.075) });
      else this.fx.add(at.x, at.y, at.z, { cell: R() < 0.5 ? CELL.chip2 : CELL.chip, size: rr(0.008, 0.026), life: rr(0.4, 0.9), vel: [dir.x * rr(0, 2.4) + rr(-1, 1), rr(-0.5, 1.5), dir.z * rr(0, 2.4) + rr(-1, 1)], grav: 9.8, spin: rr(-20, 20), color: [0.72, 0.84, 0.82], alpha: 0.95 }); }
    this.fx.add(c.x, c.y, c.z, { cell: CELL.smoke, size: 0.3, grow: 1.2, life: 0.35, drag: 3, color: [0.6, 0.66, 0.66], alpha: 0.22 }); A.playGlass(true, c.distanceTo(this.listener || c));
  }
  slot() { const i = (this.used = (this.used || 0) + 1) % SHARDS; this.shards.count = Math.min(SHARDS, this.used + 1); this.live = this.live.filter((s) => s.i !== i); return i; }

  splash(x, y, z, k) { // a spout, drops that fall back, two rings that run out
    const f = this.fx, c = [0.55, 0.62, 0.68];
    for (let i = 0; i < 10; i++) f.add(x + rr(-0.03, 0.03), y + 0.04 + i * 0.02 * k, z + rr(-0.03, 0.03), { cell: i % 2 ? CELL.drops : CELL.mist, size: (0.2 - i * 0.01) * k, grow: 0.5 * k, life: rr(0.4, 0.6), vel: [rr(-0.25, 0.25), (0.9 + i * 0.24) * Math.sqrt(k), rr(-0.25, 0.25)], grav: 9.8, color: [0.8, 0.86, 0.9], alpha: 0.85, spin: rr(-1, 1) }); // the spout
    for (let i = 0; i < 9; i++) { const a = i / 9 * 6.28 + R() * 0.5, s = rr(0.7, 1.3) * k; f.add(x + Math.cos(a) * 0.05, y + 0.03, z + Math.sin(a) * 0.05, { cell: CELL.drops, size: rr(0.09, 0.15) * k, grow: 0.3 * k, life: rr(0.3, 0.45), vel: [Math.cos(a) * s, rr(1.2, 2.2) * Math.sqrt(k), Math.sin(a) * s], grav: 9.8, color: [0.74, 0.8, 0.85], alpha: 0.8 }); } // the crown round it
    for (let i = 0; i < 34; i++) { const a = R() * 6.28, s = rr(0.2, 1.1) * k; f.add(x, y + 0.02, z, { cell: CELL.dot, size: rr(0.01, 0.024) * k, len: 0.09, life: rr(0.45, 0.9), vel: [Math.cos(a) * s, rr(1.8, 4.4) * Math.sqrt(k), Math.sin(a) * s], grav: 9.8, color: [0.9, 0.95, 1], alpha: 1 }); }
    f.add(x, y + 0.1, z, { cell: CELL.smoke, size: 0.2 * k, grow: 0.8 * k, life: 0.6, vel: [0, 0.8, 0], drag: 3, color: c, alpha: 0.35 });
    for (const [d, s] of [[0, 1], [0.13, 0.65]]) { if (this.waves.length >= 36) this.waves.shift(); this.waves.push({ x, y, z, t: -d, s: s * k }); } A.playSplash(_a.set(x, y, z).distanceTo(this.listener || _a), k);
  }

  ignite(f, e) {
    if (e) f.leaks.push({ p: [e[0], e[1], e[2]], n: e[4] || [0, 1, 0], until: clock.value + BURNS }); if (f.leaks.length > 8) f.leaks.shift();
    if (f.at >= 0) return; f.at = clock.value; f.span.value.set(clock.value + 0.4, 1e9);
  }
  reset() { for (const p of panes) { p.gone = p.out; p.hits = 0; p.mesh.material = p.out ? glass().broken : glass().whole; } this.crackOf = []; this.cracks.count = 0; this.live = []; this.used = 0; this.shards.count = 0; for (const f of this.fires) { f.at = -1; f.lit.value = 0; f.span.value.set(1e9, 1e9); f.leaks = []; f.boom = false; f.t.char.value = 0; } A.playFire(0); }

  update(dt, eye) {
    this.listener = eye; if (this.fires.length) smokeTime(clock.value + dt);
    if (this.live.length) { this.live = this.live.filter((s) => { s.v.y -= 9.8 * dt; s.p.addScaledVector(s.v, dt); s.r.x += s.w * dt; s.r.z += s.w * 0.7 * dt; const low = s.p.y < 0.012; if (low) { s.p.y = 0.008 + 0.006 * R(); s.r.set(-Math.PI / 2 + rr(-0.12, 0.12), 0, s.r.z); }
      this.shards.setMatrixAt(s.i, _m.compose(s.p, _q.setFromEuler(_e.set(s.r.x, s.r.y, s.r.z)), _s.setScalar(s.s))); return !low; }); this.shards.instanceMatrix.needsUpdate = true; }
    if (this.waves.length || this.rings.count) { this.waves = this.waves.filter((w) => (w.t += dt) < 0.9); let i = 0; for (const w of this.waves) { if (w.t < 0) continue; const r = (0.05 + 0.45 * Math.sqrt(w.t)) * w.s, fade = 1 - w.t / 0.9; this.rings.setMatrixAt(i++, _m.compose(_a.set(w.x, w.y + 0.004, w.z), _q.identity(), _s.set(r, 1, r))); this.rings.setColorAt(i - 1, COLOUR.setScalar(fade)); } this.rings.count = i; this.rings.instanceMatrix.needsUpdate = true; if (this.rings.instanceColor) this.rings.instanceColor.needsUpdate = true; }
    let loud = 0;
    for (const f of this.fires) { if (f.at < 0) continue; const a = clock.value - f.at, t = f.t, sm = (x, y, v) => { const k = Math.max(0, Math.min(1, (v - x) / (y - x))); return k * k * (3 - 2 * k); };
      f.lit.value = sm(0.5, 3.4, a) * (1 - sm(BURNS - 7, BURNS, a)); t.char.value = Math.max(t.char.value, sm(2, 26, a));
      if (!f.boom && a > 2.3) { f.boom = true; this.effects.explosion(t.x, t.top, t.z); for (const p of panes) if (!p.gone) { const c = this.centre(p); if (Math.abs(c.x - t.x) < 2.2 && Math.abs(c.z - t.z) < t.half + 5) this.shatter(p, _s.set(0, 0, 0).clone()); } A.playExplosion(eye ? eye.distanceTo(_a.set(t.x, t.top, t.z)) : 20, 0); } // the vapour in it goes up
      if (a > BURNS - 6 && f.span.value.y > 1e8) f.span.value.y = clock.value + 5; if (a > BURNS + 14) { f.at = -1; f.leaks = []; }
      if (eye && a < BURNS) loud = Math.max(loud, Math.min(1, 0.25 + a) * f.lit.value / (1 + 0.12 * Math.max(0, eye.distanceTo(_a.set(t.x, 1.6, t.z)) - 3)));
      for (const l of f.leaks) if (clock.value < l.until && a < BURNS - 4 && R() < dt * 42) { const [x, y, z] = l.p, n = l.n; // burning fuel squirts from the hole and drips
        this.fx.add(x + n[0] * 0.05, y + n[1] * 0.05, z + n[2] * 0.05, { cell: CELL.fire, size: rr(0.1, 0.2), grow: rr(0.5, 0.9), life: rr(0.25, 0.45), vel: [n[0] * rr(1, 2.2) + rr(-0.2, 0.2), rr(0.2, 1.2), n[2] * rr(1, 2.2) + rr(-0.2, 0.2)], drag: 1.5, grav: -2, add: 0.5, color: [1.5, 0.66, 0.2], alpha: 0.8, spin: rr(-3, 3) });
        this.fx.add(x + n[0] * 0.05, y, z + n[2] * 0.05, { cell: CELL.dot, size: rr(0.02, 0.035), len: 0.09, life: 0.7, vel: [n[0] * rr(1.2, 1.8), rr(-0.2, 0.3), n[2] * rr(1.2, 1.8)], grav: 9.8, add: true, color: [2.2, 0.9, 0.25], alpha: 0.9 }); }
    }
    A.playFire(loud);
  }
}
const COLOUR = new THREE.Color();
