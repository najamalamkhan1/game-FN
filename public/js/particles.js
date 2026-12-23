// Every puff, spark, flash and tracer of a match in one draw call: a pool of quads with one picture sheet painted
// here at start-up (no files). Additive ones (fire, sparks) and see-through ones (smoke, dust) share the pass:
// colours are multiplied by their alpha, and a glowing quad simply writes no alpha.
import * as THREE from 'three';
import { later } from './later.js';

const S = 256, N = 4; // cell size, cells per side
export const CELL = { smoke: 0, smoke2: 1, dust: 2, dot: 3, flash: 4, flash2: 5, flash3: 6, flame: 7, fire: 8, mist: 9, drops: 10, chip: 11, streak: 12, ring: 13, chip2: 14, wisp: 15 };

const known = new Float64Array(1 << 16).fill(-1); // the same few whole numbers come up a hundred thousand times over
const hash = (x, y) => { const k = ((x & 255) << 8) | (y & 255), near = x > -128 && x < 128 && y > -128 && y < 128 && x === (x | 0) && y === (y | 0); if (near && known[k] >= 0) return known[k];
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453, r = s - Math.floor(s); if (near) known[k] = r; return r; };
const vn = (x, y) => { const i = Math.floor(x), j = Math.floor(y); let f = x - i, g = y - j; f = f * f * (3 - 2 * f); g = g * g * (3 - 2 * g);
  const a = hash(i, j), b = hash(i + 1, j), c = hash(i, j + 1), d = hash(i + 1, j + 1); return a + (b - a) * f + (c - a + (a - b - c + d) * f) * g; };
export const fbm = (x, y) => vn(x, y) * .53 + vn(x * 2.1 + 5, y * 2.1) * .27 + vn(x * 4.3, y * 4.3 + 9) * .13 + vn(x * 8.7 + 3, y * 8.7) * .07;
const sm = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const heat = (i) => [255, 255 * sm(-.1, .75, i), 255 * sm(.35, 1.05, i)]; // orange tongues, yellow, a white-hot core

// each cell: (x, y in -1..1) -> [r, g, b (0..255), alpha 0..1]
const puff = (seed, grit) => (x, y) => { const r = Math.hypot(x, y), n = fbm(x * 2.3 + seed, y * 2.3 + seed), a = sm(.0, .55, (1 - r) * 1.25 - (1 - n) * .75), l = 150 + 90 * fbm(x * 2.6 - seed, y * 2.6 - .7) + 45 * -y - (grit ? 90 * vn(x * 26, y * 26 + seed) - 30 : 0); return [l, l, l, a * (grit ? .6 + .4 * vn(x * 18 + seed, y * 18) : .9)]; };
// a muzzle blast from the front: uneven tongues of burning gas, not a star
const blast = (seed) => (x, y) => { const r = Math.hypot(x, y), t = Math.atan2(y, x), c = Math.cos(t), s = Math.sin(t);
  const lobe = Math.pow(vn(c * 2.1 + seed, s * 2.1 + seed), 2.2) * .85 + Math.pow(vn(c * 5 + seed * 3, s * 5), 3) * .35 + .16;
  const i = Math.max(0, 1 - r / lobe) * (.55 + .75 * fbm(x * 5 + seed, y * 5)) + Math.exp(-r * r * 60) * .9; return [...heat(i), Math.min(1, i * 1.5)]; };
const PAINT = [
  puff(3, false), puff(17, false), puff(29, true),
  (x, y) => { const r = Math.hypot(x, y); return [255, 255, 255, Math.exp(-r * r * 5) * sm(1, .8, r)]; },
  blast(1), blast(7), blast(13),
  (x, y) => { const v = (y + 1) / 2, w = .09 + .42 * Math.pow(v, .6) * (1 - v), d = Math.abs(x + (fbm(x * 2, y * 4) - .5) * .35 * v); const i = Math.max(0, 1 - d / w) * sm(1, .35, v + fbm(x * 6, y * 5 + 4) * .3) * sm(0, .06, v) * 1.25; return [...heat(i), Math.min(1, i * 1.4)]; },
  (x, y) => { const r = Math.hypot(x, y), n = fbm(x * 3 + 41, y * 3), i = Math.max(0, (1 - r) * 1.5 - (1 - n) * .9); return [...heat(i * 1.1), Math.min(1, i * 2.2)]; },
  (x, y) => { const r = Math.hypot(x, y), n = fbm(x * 3.4 + 60, y * 3.4); const a = Math.max(0, (1 - r) * 1.2 - (1 - n) * .8); return [255, 255, 255, Math.min(1, a * 1.5)]; },
  (x, y) => { let a = 0; for (let k = 0; k < 26; k++) { const t = hash(k, 1) * 6.28, r = Math.pow(hash(k, 2), .7) * .85, R = .02 + .07 * hash(k, 3) * (1 - r); a = Math.max(a, sm(R, R * .55, Math.hypot(x - Math.cos(t) * r, y - Math.sin(t) * r))); } return [255, 255, 255, a]; },
  (x, y) => { const t = Math.atan2(y, x), r = Math.hypot(x, y) / (.45 + .4 * vn(Math.cos(t) * 1.7 + 4, Math.sin(t) * 1.7 + 4)); const l = 150 + 80 * vn(x * 5, y * 5) + 40 * y; return [l, l, l, sm(1, .9, r)]; },
  (x, y) => { const v = (y + 1) / 2, i = Math.exp(-x * x * 14) * Math.pow(v, 1.3) * sm(1, .93, v); return [255, 255, 255, i * sm(1, .8, Math.abs(x))]; },
  (x, y) => { const r = Math.hypot(x, y); return [255, 255, 255, Math.exp(-Math.pow((r - .7) * 9, 2)) * (.4 + .6 * fbm(x * 4, y * 4))]; },
  (x, y) => { const d = Math.abs(x + .12 * Math.sin(y * 3)) / (.24 * (1 - y * y) + .01); const l = 170 + 70 * vn(x * 30, y * 3); return [l, l, l, sm(1, .85, d)]; },
  (x, y) => { const d = Math.abs(x + (fbm(3, y * 2 + 3) - .5) * .9) / (.12 + .25 * (y + 1) / 2); return [235, 235, 235, Math.max(0, 1 - d) * sm(1, .5, Math.abs(y)) * fbm(x * 3, y * 3) * 1.3]; },
];
let sheet = null;
function paintSheet() {
  if (sheet) return sheet;
  const c = document.createElement('canvas'); c.width = c.height = S * N;
  const g = c.getContext('2d', { willReadFrequently: true });
  PAINT.forEach((f, k) => later(() => {
    const im = g.createImageData(S / 2, S / 2), d = im.data, h = S / 2; // painted at half size: soft things need no more
    for (let j = 0; j < h; j++) for (let i = 0; i < h; i++) {
      const x = (i + .5) / h * 2 - 1, y = 1 - (j + .5) / h * 2, p = f(x, y), o = (j * h + i) * 4;
      d[o] = p[0]; d[o + 1] = p[1]; d[o + 2] = p[2]; d[o + 3] = 255 * p[3] * sm(1, .94, Math.max(Math.abs(x), Math.abs(y)));
    }
    const t = document.createElement('canvas'); t.width = t.height = h; t.getContext('2d', { willReadFrequently: true }).putImageData(im, 0, 0);
    g.drawImage(t, (k % N) * S, Math.floor(k / N) * S, S, S); if (k === PAINT.length - 1) sheet.needsUpdate = true;
  }));
  sheet = new THREE.CanvasTexture(c); sheet.colorSpace = THREE.SRGBColorSpace; sheet.anisotropy = 1;
  return sheet;
}

const VERT = /* glsl */ `
attribute vec4 aPos, aCol, aMisc; attribute vec3 aAxis;
varying vec2 vUv; varying vec4 vCol; varying float vAdd;
void main() {
  vec4 mv = viewMatrix * vec4(aPos.xyz, 1.0);
  vec2 q = position.xy; float size = aPos.w;
  if (aMisc.w > 0.0) {                                       // along its path: sparks, tracers, flames
    vec3 ax = normalize((viewMatrix * vec4(aAxis, 0.0)).xyz), side = cross(ax, normalize(mv.xyz));
    side /= max(length(side), 0.02);
    mv.xyz += ax * q.y * aMisc.w + side * q.x * max(size, -mv.z * 0.0022);  // never thinner than a pixel or so
  } else { float c = cos(aMisc.x), s = sin(aMisc.x); mv.xy += mat2(c, s, -s, c) * q * size; }
  gl_Position = projectionMatrix * mv;
  vec2 cell = vec2(mod(aMisc.y, 4.0), 3.0 - floor(aMisc.y / 4.0));
  vUv = (cell + q + 0.5) / 4.0; vCol = aCol; vAdd = aMisc.z;
}`;
const FRAG = /* glsl */ `
uniform sampler2D sheet; varying vec2 vUv; varying vec4 vCol; varying float vAdd;
void main() {
  vec4 t = texture2D(sheet, vUv); float a = t.a * min(vCol.a, 1.0);
  if (a < 0.004) discard;
  gl_FragColor = vec4(t.rgb * vCol.rgb, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  gl_FragColor = vec4(gl_FragColor.rgb * a, a * (1.0 - vAdd));
}`;

const F = 25; // numbers per particle
export class Particles {
  constructor(scene, max = 700) {
    this.max = max; this.n = 0; this.d = new Float32Array(max * F);
    const g = new THREE.InstancedBufferGeometry(), q = new THREE.PlaneGeometry(1, 1);
    g.index = q.index; g.setAttribute('position', q.attributes.position);
    this.a = Object.fromEntries([['aPos', 4], ['aCol', 4], ['aMisc', 4], ['aAxis', 3]].map(([k, s]) => { const b = new THREE.InstancedBufferAttribute(new Float32Array(max * s), s); b.setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, b); return [k, b]; }));
    g.instanceCount = 0;
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: { sheet: { value: paintSheet() } }, vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, side: THREE.DoubleSide,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor }));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 5; this.mesh.name = 'particles';
    scene.add(this.mesh);
  }
  // o: cell, size, life, vel [x,y,z], grow (m/s), color [r,g,b] linear, alpha, add (glows), grav, drag, spin, rot, len (streak length, m), in (s to appear), axis
  add(x, y, z, o) {
    if (this.n >= this.max) return -1;
    const d = this.d, i = this.n++ * F, v = o.vel, c = o.color, x2 = o.axis || v;
    d[i] = x; d[i + 1] = y; d[i + 2] = z; d[i + 3] = v ? v[0] : 0; d[i + 4] = v ? v[1] : 0; d[i + 5] = v ? v[2] : 0;
    d[i + 6] = o.size; d[i + 7] = o.grow || 0; d[i + 8] = o.life; d[i + 9] = o.life; d[i + 10] = c ? c[0] : 1; d[i + 11] = c ? c[1] : 1; d[i + 12] = c ? c[2] : 1; d[i + 13] = o.alpha ?? 1;
    d[i + 14] = o.cell; d[i + 15] = +o.add || 0; d[i + 16] = o.grav || 0; d[i + 17] = o.drag || 0; d[i + 18] = o.rot ?? Math.random() * 6.28; d[i + 19] = o.spin || 0; d[i + 20] = o.len || 0; d[i + 21] = o.in || 0;
    d[i + 22] = o.bullet ? 1 : 0; d[i + 23] = o.fixed ? 1 : 0; d[i + 24] = 1;
    const A = this.a.aAxis.array, j = (this.n - 1) * 3; if (x2) { A[j] = x2[0]; A[j + 1] = x2[1]; A[j + 2] = x2[2]; }
    return i;
  }
  update(step) {
    const d = this.d, P = this.a.aPos.array, C = this.a.aCol.array, M = this.a.aMisc.array, A = this.a.aAxis.array;
    for (let k = 0; k < this.n; k++) {
      const i = k * F, dt = d[i + 24] ? (d[i + 22] ? .012 : 0) : step; d[i + 24] = 0; // what is new is drawn once however slow the frame
      d[i + 8] -= dt;
      if (d[i + 8] <= 0) { this.n--; d.copyWithin(i, this.n * F, this.n * F + F); A.copyWithin(k * 3, this.n * 3, this.n * 3 + 3); k--; continue; }
      const dr = Math.max(0, 1 - d[i + 17] * dt);
      d[i + 3] *= dr; d[i + 4] = d[i + 4] * dr - d[i + 16] * dt; d[i + 5] *= dr;
      d[i] += d[i + 3] * dt; d[i + 1] += d[i + 4] * dt; d[i + 2] += d[i + 5] * dt;
      d[i + 6] += d[i + 7] * dt; d[i + 18] += d[i + 19] * dt;
      const left = d[i + 8] / d[i + 9], age = d[i + 9] - d[i + 8], j = k * 4;
      let len = d[i + 20], bx = 0, by = 0, bz = 0;
      if (d[i + 22]) { // a bullet's streak trails behind it and is not longer than the way it has come
        const v = Math.hypot(d[i + 3], d[i + 4], d[i + 5]) || 1; len = Math.max(.05, Math.min(len, v * age)); bx = d[i + 3] / v * len / 2; by = d[i + 4] / v * len / 2; bz = d[i + 5] / v * len / 2;
      } else if (len && !d[i + 23]) { A[k * 3] = d[i + 3]; A[k * 3 + 1] = d[i + 4]; A[k * 3 + 2] = d[i + 5]; }
      P[j] = d[i] - bx; P[j + 1] = d[i + 1] - by; P[j + 2] = d[i + 2] - bz; P[j + 3] = Math.max(0, d[i + 6]);
      C[j] = d[i + 10]; C[j + 1] = d[i + 11]; C[j + 2] = d[i + 12];
      C[j + 3] = d[i + 13] * (d[i + 22] ? 1 : Math.min(1, left * 1.6)) * (d[i + 21] ? Math.min(1, age / d[i + 21]) : 1);
      M[j] = d[i + 18]; M[j + 1] = d[i + 14]; M[j + 2] = d[i + 15]; M[j + 3] = len;
    }
    this.mesh.geometry.instanceCount = this.n; this.mesh.visible = this.n > 0;
    if (this.n) for (const b of Object.values(this.a)) { b.clearUpdateRanges(); b.addUpdateRange(0, this.n * b.itemSize); b.needsUpdate = true; }
  }
}
