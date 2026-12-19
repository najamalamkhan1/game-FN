// Visual effects: tracers, impacts, blood, explosions, smoke clouds, grenades in flight.
import * as THREE from 'three';
import { softDot, smokePuff } from './textures.js';
import { weaponModel } from './weaponModels.js';

export class Effects {
  constructor(scene) {
    this.scene = scene;
    this.items = [];
    this.decals = [];
    this.smokes = new Map();
    this.nades = new Map();
    const canvas=document.createElement('canvas');canvas.width=canvas.height=128;
    const ctx=canvas.getContext('2d');
    ctx.translate(64,64);
    const flame=ctx.createRadialGradient(0,0,1,0,0,62);
    flame.addColorStop(0,'#fffde7');flame.addColorStop(.22,'#ffdf8b');flame.addColorStop(.63,'#ec812646');flame.addColorStop(1,'#b3520000');
    ctx.fillStyle=flame;
    for(let i=0;i<32;i++){
      const angle=i*Math.PI/16,r=i%2?11:27+Math.random()*36;
      ctx.lineTo(Math.cos(angle)*r,Math.sin(angle)*r);
    }
    ctx.fill();this.flashTex=new THREE.CanvasTexture(canvas);
    this.dotTex = softDot('255,220,150');
    this.bloodTex = softDot('170,20,20');
    this.dustTex = softDot('190,180,160');
    this.smokeTex = smokePuff();
    this.tracerMat = new THREE.LineBasicMaterial({ color: 0xffe6a0, transparent: true, opacity: 0.9 });
    this.decalGeo = new THREE.CircleGeometry(.039,9);
    this.decalMat = new THREE.MeshBasicMaterial({ color: 0x1a1a1a, transparent: true, opacity: 0.85, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 });
    this.nadeGeo = new THREE.SphereGeometry(0.09, 10, 8);
    this.nadeMats = { frag: new THREE.MeshStandardMaterial({ color: 0x3d4a2a }), smoke: new THREE.MeshStandardMaterial({ color: 0x8a8f96 }) };
    // One shared explosion light, shown and hidden as needed. A new light per explosion changes the light count,
    // which makes every lit material in the scene compile a new shader (a multi-second freeze on weak GPUs).
    this.boomLight = new THREE.PointLight(0xffa040, 0, 20, 2);
    this.boomLight.visible = false;
    this.boomLeft = 0;
    scene.add(this.boomLight);
  }

  sprite(tex, pos, size, life, opts = {}) {
    const m = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, blending: opts.additive ? THREE.AdditiveBlending : THREE.NormalBlending, opacity: opts.opacity ?? 1 });
    const s = new THREE.Sprite(m);
    s.position.copy(pos); s.scale.setScalar(size);
    this.scene.add(s);
    this.items.push({ obj: s, life, max: life, grow: opts.grow || 0, vel: opts.vel || null, fade: true, baseOpacity: opts.opacity ?? 1 });
    return s;
  }

  smokeShot(point){
    this.sprite(this.smokeTex,point,.09,.32,{grow:.47,opacity:.16,vel:new THREE.Vector3(.03,.33,-.1)});
  }
  tracer(from, to) {
    if(Math.random()>.32)return;
    const dir = to.clone().sub(from);
    const len = dir.length();
    if (len < 0.5) return;
    // draw a short streak that travels along the path
    const g = new THREE.BufferGeometry().setFromPoints([from.clone(), from.clone()]);
    const line = new THREE.Line(g, this.tracerMat.clone());
    this.scene.add(line);
    this.items.push({ obj: line, life: Math.min(0.25, len / 300 + 0.05), max: Math.min(0.25, len / 300 + 0.05), tracer: { from: from.clone(), to: to.clone(), len }, fade: true, baseOpacity: 0.9 });
  }

  impact(point, normal, kind) {
    const p = new THREE.Vector3(point[0], point[1], point[2]);
    if (kind === 1) { // player hit
      for (let i = 0; i < 3; i++) this.sprite(this.bloodTex, p, 0.35 + Math.random() * 0.2, 0.35, { grow: 1.2, opacity: 0.9, vel: new THREE.Vector3((Math.random() - 0.5) * 1.5, Math.random() * 1.2, (Math.random() - 0.5) * 1.5) });
      return;
    }
    this.sprite(this.smokeTex,p,.16,.38,{grow:.65,opacity:.38,vel:new THREE.Vector3(0,.4,0)});
    for(let i=0;i<3;i++)this.sprite(this.dotTex,p,.036,.1+Math.random()*.11,{additive:true,vel:new THREE.Vector3(Math.random()*2-1,Math.random()*2,Math.random()*2-1)});
    this.sprite(this.dotTex, p, 0.18, 0.06, { additive: true });
    if (normal && normal !== 0) {
      const d = new THREE.Mesh(this.decalGeo, this.decalMat);
      const n = new THREE.Vector3(normal[0], normal[1], normal[2]);
      d.position.copy(p).addScaledVector(n, 0.01);
      d.lookAt(p.clone().add(n));
      this.scene.add(d);
      this.decals.push(d);
      if (this.decals.length > 120) { const old = this.decals.shift(); this.scene.remove(old); }
    }
  }

  muzzle(pos) {
    this.sprite(this.flashTex,pos,.25,.045,{additive:true}).material.rotation=Math.random()*6.28;
    this.smokeShot(pos);
  }

  explosion(x, y, z) {
    const p = new THREE.Vector3(x, y + 0.3, z);
    this.sprite(this.dotTex, p, 3, 0.25, { additive: true, grow: 12 });
    for (let i = 0; i < 14; i++) {
      this.sprite(this.dustTex, p.clone().add(new THREE.Vector3((Math.random() - 0.5) * 2, Math.random(), (Math.random() - 0.5) * 2)), 1.5 + Math.random(), 1.2 + Math.random() * 0.6,
        { grow: 3, opacity: 0.75, vel: new THREE.Vector3((Math.random() - 0.5) * 6, Math.random() * 4, (Math.random() - 0.5) * 6) });
    }
    this.boomLight.position.copy(p);
    this.boomLight.intensity = 80;
    this.boomLight.visible = true;
    this.boomLeft = 0.3;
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
    if (this.boomLeft > 0) {
      this.boomLeft -= dt;
      this.boomLight.intensity = 80 * Math.max(0, this.boomLeft / 0.3);
      if (this.boomLeft <= 0) this.boomLight.visible = false;
    }
    for (let i = this.items.length - 1; i >= 0; i--) {
      const it = this.items[i];
      it.life -= dt;
      const k = Math.max(0, it.life / it.max);
      if (it.tracer) {
        const tr = it.tracer;
        const prog = 1 - k;
        const head = tr.from.clone().lerp(tr.to, Math.min(1, prog * 1.15));
        const tail = tr.from.clone().lerp(tr.to, Math.max(0, prog * 1.15 - Math.min(0.5, 6 / tr.len)));
        const pos = it.obj.geometry.attributes.position;
        pos.setXYZ(0, tail.x, tail.y, tail.z); pos.setXYZ(1, head.x, head.y, head.z); pos.needsUpdate = true;
        it.obj.material.opacity = 0.9 * Math.min(1, k * 2);
      } else if (it.light) {
        it.obj.intensity = 80 * k;
      } else {
        if (it.grow) it.obj.scale.multiplyScalar(1 + it.grow * dt);
        if (it.vel) { it.obj.position.addScaledVector(it.vel, dt); it.vel.multiplyScalar(1 - 2 * dt); }
        it.obj.material.opacity = it.baseOpacity * k;
      }
      if (it.life <= 0) {
        this.scene.remove(it.obj);
        if (it.obj.geometry && it.tracer) it.obj.geometry.dispose();
        if (it.obj.material && !it.light) it.obj.material.dispose();
        this.items.splice(i, 1);
      }
    }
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
