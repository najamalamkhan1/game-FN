import * as THREE from 'three';

// Real photo surfaces (Poly Haven, CC0, public/models/mapv2/tex/) laid over the map's own materials in world space.
// The models keep their own colour and baked light; the photo adds what code noise cannot: real grain, chips,
// stains and grime. Triplanar, so it needs no UVs and has no seams on boxes, walls, floors and steps.
//
// photoDetail(mat, 'dirty_tiles', { scale, amount, axis })
//   scale  - photo repeats per metre (1k photos cover about 1-2 m, so 0.5..1)
//   amount - 0..1, how much of the photo's light and dark it adds
//   tint   - 0..1, how much of the photo's own colour comes through (0 keeps the model's colour)
//   only   - 'up' for floors and treads only, 'side' for walls only, '' for every face

const loader = new THREE.TextureLoader();
const cache = new Map();

// mean colour of a photo, so laying it over a surface brightens as much as it darkens
function meanOf(tex, out) {
  const img = tex.image, c = document.createElement('canvas'); c.width = c.height = 16;
  const g = c.getContext('2d'); g.drawImage(img, 0, 0, 16, 16);
  const d = g.getImageData(0, 0, 16, 16).data; let r = 0, gg = 0, b = 0;
  for (let i = 0; i < d.length; i += 4) { r += d[i]; gg += d[i + 1]; b += d[i + 2]; }
  const n = d.length / 4, lin = (v) => Math.pow(v / n / 255, 2.2);
  out.value.set(lin(r), lin(gg), lin(b));
}

export function photo(name) {
  if (cache.has(name)) return cache.get(name);
  const mean = { value: new THREE.Vector3(0.5, 0.5, 0.5) };
  const map = loader.load(`/models/mapv2/tex/${name}_diff.jpg`, (t) => meanOf(t, mean));
  map.colorSpace = THREE.SRGBColorSpace; map.wrapS = map.wrapT = THREE.RepeatWrapping; map.anisotropy = 8;
  const p = { map, mean };
  cache.set(name, p);
  return p;
}

let serial = 0;
export function photoDetail(mat, name, { scale = 0.6, amount = 0.8, tint = 0.25, only = '' } = {}) {
  const p = photo(name), id = ++serial;
  const prev = mat.onBeforeCompile, prevKey = mat.customProgramCacheKey ? mat.customProgramCacheKey() : '';
  const T = `phT${id}`, M = `phM${id}`;
  const face = only === 'up' ? 'smoothstep(0.6, 0.8, abs(n.y))' : only === 'side' ? '(1.0 - smoothstep(0.5, 0.7, abs(n.y)))' : '1.0';
  mat.onBeforeCompile = (sh, r) => {
    if (prev) prev.call(mat, sh, r);
    sh.uniforms[T] = { value: p.map }; sh.uniforms[M] = p.mean;
    if (!/varying vec3 vPhW;/.test(sh.vertexShader)) {
      sh.vertexShader = sh.vertexShader.replace('void main() {', 'varying vec3 vPhW;\nvarying vec3 vPhN;\nvoid main() {')
        .replace('#include <project_vertex>', '#include <project_vertex>\n  vPhW = (modelMatrix * vec4(transformed, 1.0)).xyz;\n  vPhN = normalize(mat3(modelMatrix) * normal);');
      sh.fragmentShader = sh.fragmentShader.replace('void main() {', 'varying vec3 vPhW;\nvarying vec3 vPhN;\nvoid main() {');
    }
    sh.fragmentShader = sh.fragmentShader.replace('void main() {', `uniform sampler2D ${T};\nuniform vec3 ${M};\nvoid main() {`)
      .replace('#include <map_fragment>', `#include <map_fragment>
  { vec3 n = normalize(vPhN), w = pow(abs(n), vec3(4.0)); w /= w.x + w.y + w.z;
    vec3 P = vPhW * ${scale.toFixed(3)};
    vec3 ph = texture2D(${T}, P.zy).rgb * w.x + texture2D(${T}, P.xz).rgb * w.y + texture2D(${T}, P.xy).rgb * w.z;
    vec3 rel = ph / max(${M}, vec3(0.02));                                   // the photo's light and dark around 1
    float l = dot(rel, vec3(0.3, 0.59, 0.11));
    vec3 det = mix(vec3(l), rel, ${tint.toFixed(3)});
    diffuseColor.rgb *= mix(vec3(1.0), clamp(det, 0.0, 2.2), ${amount.toFixed(3)} * ${face}); }`);
  };
  mat.customProgramCacheKey = () => `${prevKey}_ph_${name}_${scale}_${amount}_${tint}_${only}`;
  mat.needsUpdate = true;
  return mat;
}

// Lay photos over every material of a loaded model whose name matches a rule: [regex, photo, options].
// Each material once (they are shared between meshes); call it after the model's own shader patches.
export function photoSurfaces(root, rules) {
  const done = new Set();
  root.traverse((o) => {
    if (!o.isMesh) return;
    for (const m of [].concat(o.material)) {
      if (done.has(m) || m.userData.photoSurfaces) continue; done.add(m);
      let hit = false;
      for (const [re, name, opts] of rules) if (re.test(m.name)) { photoDetail(m, name, opts); hit = true; }
      if (hit) m.userData.photoSurfaces = true;
    }
  });
}

// the buildings, ground and hall of the Abandoned Factory: what each surface is made of
export const BUILDING_PHOTOS = [
  // the hall: corrugated cladding rusted through, a cracked plinth, rusty steel, a broken concrete floor
  [/^hall_cladding/, 'rusty_corrugated_iron', { scale: 0.45, amount: 0.8, tint: 0.35 }],
  [/^hall_plinth$/, 'cracked_concrete_wall', { scale: 0.5, amount: 0.85, tint: 0.3 }],
  [/^hall_(steel|fascia)$/, 'rust_coarse_01', { scale: 0.7, amount: 0.6, tint: 0.35 }],
  [/^v2_hall_floor$/, 'concrete_floor_damaged_01', { scale: 0.35, amount: 0.85, tint: 0.3 }],
  // the yard wall and its coping
  [/^v2_wall_concrete$/, 'cracked_concrete_wall', { scale: 0.4, amount: 0.8, tint: 0.25 }],
  [/^v2_brick$/, 'broken_wall', { scale: 0.35, amount: 0.45, tint: 0.15, only: 'side' }],
  [/^v2_coping$/, 'concrete_debris', { scale: 0.8, amount: 0.6, tint: 0.2 }],
  [/^v2_(gate|steel)$/, 'rust_coarse_01', { scale: 0.7, amount: 0.7, tint: 0.4 }],
  // the factory model
  [/^Concrete(02)?_0_/, 'cracked_concrete_wall', { scale: 0.35, amount: 0.55, tint: 0.2 }],
  [/^Building\d(_[A-D])?_0_/, 'broken_wall', { scale: 0.3, amount: 0.4, tint: 0.1, only: 'side' }],
  [/^(RustyMetal|RoofingIron|Pipes1)_0_/, 'rust_coarse_01', { scale: 0.6, amount: 0.55, tint: 0.35 }],
  [/^GarageDoor_0_/, 'rusted_shutter', { scale: 0.5, amount: 0.7, tint: 0.35 }],
  // the city ring: plaster blown and stained, brick washed out
  [/facade_plaster/, 'damaged_plaster', { scale: 0.3, amount: 0.6, tint: 0.15 }],
  [/facade_brick/, 'broken_wall', { scale: 0.3, amount: 0.35, tint: 0.1 }],
];
