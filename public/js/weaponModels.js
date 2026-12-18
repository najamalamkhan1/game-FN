// Loads the real weapon models (public/models/local/*.glb) and normalizes them:
// muzzle points to -Z, +Y up, real-world length in meters, grip near the origin.
// Licenses and authors: see /credits.html
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';

// rotY turns the file's muzzle direction to -Z. len = real length in meters (largest side).
// keepSide: the file holds two copies side by side along that axis; keep the lower one.
// dropParts: name prefixes of extra objects to remove (spare magazines etc).
// gripBack: how far (as a share of the length) the grip sits behind the center.
export const WEAPON_MODELS = {
  smg: { file: 'smg', rotY: -Math.PI / 2, len: 0.45, gripBack: 0.12 },
  ar: { file: 'ar', rotY: Math.PI, len: 0.86, gripBack: 0.15 },
  lmg: { file: 'lmg', rotY: Math.PI / 2, len: 1.1, gripBack: 0.12, keepSide: 'z', dropParts: ['polySurface261_bulletsandcasings', 'polySurface261_links'] },
  shotgun: { file: 'shotgun', rotY: Math.PI / 2, len: 1.0, gripBack: 0.18 },
  sniper: { file: 'sniper', rotY: Math.PI, len: 1.2, gripBack: 0.2 },
  pistol: { file: 'pistol', rotY: Math.PI, len: 0.21, gripBack: 0.1, dropParts: ['mag_full'] },
  grenade: { file: 'grenade', rotY: 0, len: 0.12, gripBack: 0 },
};

const templates = new Map();
let loadPromise = null;

export function loadWeaponModels() {
  if (loadPromise) return loadPromise;
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  // Guns now come from the first-person packs (fpsArms.js) for both the player and the
  // fighters, so only the thrown grenade is downloaded here. The other entries stay as config.
  const LOAD = ['grenade'];
  loadPromise = Promise.all(Object.entries(WEAPON_MODELS).filter(([id]) => LOAD.includes(id)).map(([id, cfg]) => new Promise((resolve) => {
    loader.load(`/models/local/${cfg.file}.glb`, (gltf) => {
      templates.set(id, normalize(gltf.scene, cfg));
      resolve();
    }, undefined, (err) => { console.warn('weapon model failed', id, err); resolve(); });
  })));
  return loadPromise;
}

// Replace skinned meshes with plain meshes in their current pose (weapons need no bones),
// so cloning and scaling behave like any other mesh.
function bakeSkinned(scene) {
  scene.updateMatrixWorld(true);
  const skinned = [];
  scene.traverse((o) => { if (o.isSkinnedMesh) skinned.push(o); });
  for (const sm of skinned) {
    sm.skeleton.update();
    const geo = sm.geometry.clone();
    const pos = geo.attributes.position;
    const v = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i);
      sm.applyBoneTransform(i, v); // skinned position in the mesh's local space
      pos.setXYZ(i, v.x, v.y, v.z);
    }
    geo.deleteAttribute('skinIndex'); geo.deleteAttribute('skinWeight');
    geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, sm.material);
    m.name = sm.name;
    m.position.copy(sm.position); m.quaternion.copy(sm.quaternion); m.scale.copy(sm.scale);
    sm.parent.add(m);
    sm.parent.remove(sm);
  }
  scene.traverse((o) => { if (o.isBone) o.visible = false; });
}

// Keep only triangles whose center lies on the lower half of `ax` (world space).
function keepLowerHalf(scene, ax) {
  scene.updateMatrixWorld(true);
  const all = new THREE.Box3().setFromObject(scene);
  const mid = (all.min[ax] + all.max[ax]) / 2;
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  scene.traverse((o) => {
    if (!o.isMesh) return;
    const g = o.geometry, pos = g.attributes.position;
    const idx = g.index ? g.index.array : null;
    const triCount = idx ? idx.length / 3 : pos.count / 3;
    const keep = [];
    for (let t = 0; t < triCount; t++) {
      const i0 = idx ? idx[t * 3] : t * 3, i1 = idx ? idx[t * 3 + 1] : t * 3 + 1, i2 = idx ? idx[t * 3 + 2] : t * 3 + 2;
      a.fromBufferAttribute(pos, i0).applyMatrix4(o.matrixWorld);
      b.fromBufferAttribute(pos, i1).applyMatrix4(o.matrixWorld);
      c.fromBufferAttribute(pos, i2).applyMatrix4(o.matrixWorld);
      if ((a[ax] + b[ax] + c[ax]) / 3 <= mid) keep.push(i0, i1, i2);
    }
    if (keep.length === 0) { o.visible = false; return; }
    const ng = g.clone();
    ng.setIndex(keep);
    // bounds from the kept vertices only (computeBoundingBox would still include the removed half)
    const box = new THREE.Box3(), v = new THREE.Vector3();
    for (const i of keep) box.expandByPoint(v.fromBufferAttribute(pos, i));
    ng.boundingBox = box;
    ng.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
    o.geometry = ng;
  });
}

// Height (in model space, meters) of the top of the gun over its middle-rear section,
// where the sight or rail sits. Used to line the sight up with the screen center when aiming.
function measureSightHeight(root, L, cfg) {
  root.updateMatrixWorld(true);
  const v = new THREE.Vector3();
  let minZ = Infinity, maxZ = -Infinity;
  const pts = [];
  root.traverse((o) => {
    if (!o.isMesh || !o.visible) return;
    const pos = o.geometry.attributes.position;
    const idx = o.geometry.index;
    const used = idx ? new Set(idx.array) : null; // ignore vertices of removed triangles
    const step = Math.max(1, Math.floor(pos.count / 6000));
    for (let i = 0; i < pos.count; i += step) {
      if (used && !used.has(i)) continue;
      o.getVertexPosition(i, v); // includes skinning for rigged meshes
      v.applyMatrix4(o.matrixWorld);
      pts.push(v.y, v.z, v.x);
      if (v.z < minZ) minZ = v.z;
      if (v.z > maxZ) maxZ = v.z;
    }
  });
  const len = maxZ - minZ || L;
  // muzzle is at minZ; the sight region runs from 35% to 80% of the length (pistol: rear half)
  const a = minZ + len * (cfg.file === 'pistol' ? 0.5 : 0.35), b = minZ + len * (cfg.file === 'pistol' ? 1.0 : 0.8);
  let top = -Infinity;
  for (let i = 0; i < pts.length; i += 3) if (pts[i + 1] >= a && pts[i + 1] <= b && pts[i] > top) top = pts[i];
  if (!Number.isFinite(top)) return { y: 0.05, x: 0 };
  // sideways position of the sight: average x of the points within 1.5 cm of the top
  let sx = 0, n = 0;
  for (let i = 0; i < pts.length; i += 3) if (pts[i + 1] >= a && pts[i + 1] <= b && pts[i] > top - 0.015) { sx += pts[i + 2]; n++; }
  return { y: top, x: n ? sx / n : 0 };
}

function normalize(scene, cfg) {
  scene.updateMatrixWorld(true);
  // remove extra objects
  if (cfg.dropParts) {
    const dead = [];
    scene.traverse((o) => { if (o.isMesh && cfg.dropParts.some((p) => (o.name || '').startsWith(p) || (o.parent?.name || '').startsWith(p))) dead.push(o); });
    dead.forEach((o) => o.parent.remove(o));
  }
  if (cfg.keepSide) keepLowerHalf(scene, cfg.keepSide);
  scene.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = true;
      o.receiveShadow = false;
      if(o.material){o.material.side=THREE.FrontSide;o.material.metalness=.28;o.material.roughness=.62;}
    }
  });
  const spin = new THREE.Group();
  spin.rotation.y = cfg.rotY;
  spin.add(scene);
  const holder = new THREE.Group();
  holder.add(spin);
  holder.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(holder, true);
  const size = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());
  const s = cfg.len / Math.max(size.x, size.y, size.z);
  spin.position.sub(center); // center at origin
  const out = new THREE.Group();
  holder.scale.setScalar(s);
  out.add(holder);
  // move so the grip (behind the center, a bit below) sits at the origin
  // centered gun spans z in [-L/2, L/2] with the muzzle at -L/2; the grip is gripBack*L behind the center
  const L = Math.max(size.x, size.y, size.z) * s;
  holder.position.set(0, 0.02, -cfg.gripBack * L);
  out.userData.muzzle = new THREE.Vector3(0, 0.03, -L / 2 - cfg.gripBack * L);
  out.userData.length = L;
  const sight = measureSightHeight(out, L, cfg);
  out.userData.sightY = sight.y;
  out.userData.sightX = sight.x;
  return out;
}

// Returns a fresh copy of the normalized model, or null if it is not loaded.
export function weaponModel(id) {
  const t = templates.get(id);
  if (!t) return null;
  // SkeletonUtils.clone keeps rigged meshes bound to their own copied bones
  const c = SkeletonUtils.clone(t);
  c.userData = { ...t.userData, muzzle: t.userData.muzzle.clone() };
  return c;
}

export function weaponModelsReady() { return templates.size > 0; }
