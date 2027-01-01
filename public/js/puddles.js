// Is there water where a bullet went into the ground? The puddles are painted by the ground's shader (groundLayers in photo_tex.js); here the same
// sums are done for one place. `wet` holds one entry a ground material: { mat, edge, foot }; the material must have a name.
import * as THREE from 'three';
export const wet = [];
const fr = (x) => x - Math.floor(x), h = (x, y) => { let a = fr(x * 0.1031), b = fr(y * 0.1031), c = a; const d = a * (b + 33.33) + b * (c + 33.33) + c * (a + 33.33); a += d; b += d; c += d; return fr((a + b) * c); };
const n = (x, y) => { const i = Math.floor(x), j = Math.floor(y); let u = x - i, v = y - j; u *= u * (3 - 2 * u); v *= v * (3 - 2 * v); return (h(i, j) * (1 - u) + h(i + 1, j) * u) * (1 - v) + (h(i, j + 1) * (1 - u) + h(i + 1, j + 1) * u) * v; };
const f = (x, y) => 0.5 * n(x, y) + 0.27 * n(x * 2.1 + 3, y * 2.1 + 3) + 0.15 * n(x * 4.3 + 7, y * 4.3 + 7) + 0.08 * n(x * 9.7 + 1, y * 9.7 + 1), ss = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const R = new THREE.Raycaster(), down = new THREE.Vector3(0, -1, 0); let scene = null, floor = null;
export const puddleScene = (s) => { scene = s; };
function findFloor() {
  if (!floor) { const of = new Set(wet.map((w) => w.mat.name)); floor = []; scene.traverse((o) => { if (o.isMesh && !o.isInstancedMesh && of.has(o.material.name)) floor.push(o); }); } // (by name: cheaper copies of the materials took their places, perf.js)
}
// is there any ground at all? Over the harbour's basin there is none, though the server lets a shot end at street level
export function groundAt(x, z) { findFloor(); R.set(new THREE.Vector3(x, 0.5, z), down); R.far = 1; return R.intersectObjects(floor, false).length > 0; }
export function waterAt(x, y, z) {
  if (!scene || Math.abs(y) > 0.12 || !wet.length) return false; findFloor();
  for (const w of wet) { const d = w.edge - Math.max(Math.abs(x), Math.abs(z)); let pool = f(x * 0.085 + 77, z * 0.085 + 77) + 0.1 * (1 - ss(0, 9, d)) > 0.65; // the lowest spots of the yard
    if (!pool && w.foot) { const { image } = w.foot.map, N = image.width, at = (v) => Math.max(0, Math.min(N - 1, Math.floor((v / w.foot.span + 0.5) * N))), g = image.data ? image.data[(at(z) * N + at(x)) * 4 + 1] / 255 : 0; pool = g > 0.1 && g * (0.5 + 0.9 * n(x * 0.8 + 31, z * 0.8 + 31)) > 0.55; } // shell holes, under holes in a roof
    if (!pool) continue; R.set(new THREE.Vector3(x, 0.5, z), down); R.far = 1; if (R.intersectObjects(floor, false)[0]?.object.material.name === w.mat.name) return true; } // (looked for last: it takes 3 ms)
  return false;
}
