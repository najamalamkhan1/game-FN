// The guns' finish and the light on the gun in hand (README, "The guns").
//
// The packs of the assault rifle, SMG and pistol came with a picture and hardly anything else: no roughness, no bare
// metal, so they were black cut-outs or blue plastic. tools/mapv2/bake_guns.mjs has made two or three maps from each
// picture (public/models/fps/finish/): where edges are painted lighter the coating is worn to steel, grease and fingers
// leave smoother patches, dust sits in the corners. The other three guns have such maps of their own.
import * as THREE from 'three';
import { raycastMap } from '/shared/physics.js';

// which maps each material gets; the rifle has bumps of its own, the sniper rifle everything but a dark front lens
const FINISH = { M4_D: ['colour', 'orm'], Vector_D: ['colour', 'orm', 'normal'], Mark23_D: ['colour', 'orm', 'normal'], sniper: ['colour'] };
const BASE = '/models/fps/finish/';
const loader = new THREE.TextureLoader();
// called for every material of the packs as they load; done when the maps are there
export async function gunFinish(m) {
  if (/^lens$/i.test(m.name)) { m.color.set(0x10181c); m.metalness = 0.35; m.roughness = 0.06; return; } // coated glass: dark, with the sky in it
  if (m.name === 'arms' && m.map) { // orange finger ends and a loud camouflage: worn leather and faded cloth
    m.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
  { vec3 c = diffuseColor.rgb; float l = dot(c, vec3(0.3, 0.59, 0.11)), o = smoothstep(0.12, 0.45, (c.r - c.b) / max(c.r, 0.01)); diffuseColor.rgb = mix(c, vec3(1.08, 1.0, 0.86) * min(l, 0.16 + 0.35 * l), 0.35 + 0.6 * o); }`); }; m.customProgramCacheKey = () => 'worn_gloves';
  } else if (!(m.name in FINISH) && m.map && !/^(Hand|Glove)_D$/.test(m.name)) { // (those two: arms_finish.js) // the machine gun's ammunition box was taxi yellow: olive, as the army paints them
    m.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
  { vec3 c = diffuseColor.rgb; float y = smoothstep(0.35, 0.6, (min(c.r, c.g * 1.7) - c.b) / max(c.r, 0.01)) * smoothstep(0.1, 0.25, c.r), l = dot(c, vec3(0.3, 0.59, 0.11));
    diffuseColor.rgb = mix(c, vec3(0.115, 0.125, 0.08) * (0.25 + 1.4 * l), y); }`); }; m.customProgramCacheKey = () => 'no_yellow';
  }
  if (!(m.name in FINISH) || !m.map) return;
  const old = m.map, get = async (kind) => {
    const t = await loader.loadAsync(`${BASE}${m.name}_${kind}.webp`);
    t.flipY = old.flipY; t.wrapS = old.wrapS; t.wrapT = old.wrapT; t.channel = old.channel; t.anisotropy = 4; return t;
  };
  try {
    const [col, data, bumps] = await Promise.all(FINISH[m.name].map(get));
    col.colorSpace = THREE.SRGBColorSpace; m.map = col;
    if (data) { m.roughnessMap = m.metalnessMap = data; m.roughness = m.metalness = 1; m.userData.wearMap = true; }
    if (bumps) m.normalMap = bumps;
    m.needsUpdate = true;
  } catch (e) { console.warn('gun finish missing', m.name, e); } // the gun as the pack has it
}

// ---------------- light on the gun in hand ----------------
// The gun is drawn in a little scene of its own whose camera never turns, so sky and sun are turned instead: a
// highlight runs along the barrel as the player looks round. The sun goes out in the shade of the map's walls
// (one ray in a few frames), and the sky dims under a roof (one ray a frame, in turn over the sky).
const SUN = new THREE.Vector3(60, 86, 42).normalize(); // world.js
const UPWARD = Array.from({ length: 16 }, (_, i) => { const y = 0.25 + 0.7 * ((i * 7) % 16) / 15, a = i * 2.4, r = Math.sqrt(1 - y * y); return [Math.cos(a) * r, y, Math.sin(a) * r]; });
export class GunLight {
  constructor(scene, boxes) {
    this.scene = scene; this.boxes = boxes; this.seen = UPWARD.map(() => 1); this.n = 0; this.sunny = 1; this.sunNow = 1; this.sky = 1; this.q = new THREE.Quaternion();
    this.hemi = new THREE.HemisphereLight(0xdfe6ee, 0x8a7c68, 0.5); this.sun = new THREE.DirectionalLight(0xffe6c8, 3);
    scene.add(this.hemi, this.sun);
  }
  update(camera, dt) {
    const p = camera.position, free = (d, far) => !raycastMap(this.boxes, p.x, p.y - 0.15, p.z, d[0], d[1], d[2], far), n = this.n++;
    this.seen[n % 16] = free(UPWARD[n % 16], 40) ? 1 : 0;
    if (n % 4 === 0) this.sunny = free([SUN.x, SUN.y, SUN.z], 90) ? 1 : 0;
    const open = this.seen.reduce((a, b) => a + b, 0) / 16, ease = 1 - Math.exp(-dt * 7);
    this.sunNow += (this.sunny - this.sunNow) * ease; this.sky += (open - this.sky) * ease * 0.5;
    const e = camera.rotation; // (three.js turns the sky by the negative of these angles)
    this.scene.environmentRotation.set(-e.x, -e.y, -e.z, 'YXZ');
    this.scene.environmentIntensity = 0.2 + 0.8 * this.sky;
    this.q.copy(camera.quaternion).invert();
    this.sun.position.copy(SUN).applyQuaternion(this.q); this.sun.intensity = 3 * this.sunNow;
    this.hemi.position.set(0, 1, 0).applyQuaternion(this.q); this.hemi.intensity = 0.2 + 0.4 * this.sky;
  }
}
