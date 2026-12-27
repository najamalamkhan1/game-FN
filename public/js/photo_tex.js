import * as THREE from 'three';

// Real photo surfaces (Poly Haven, CC0, public/models/mapv2/tex/) laid over the map's own materials in world space.
// The models keep their own colour and baked light; the photo adds what code noise cannot: real grain, chips,
// stains and grime. Triplanar, so it needs no UVs and has no seams on boxes, walls, floors and steps.
//
// photoDetail(mat, 'dirty_tiles', { scale, amount, axis })
//   scale  - photo repeats per metre (1k photos cover about 1-2 m, so 0.5..1)
//   amount - 0..1, how much of the photo's light and dark it adds
//   tint   - 0..1, how much of the photo's own colour comes through (0 keeps the model's colour)
//   relief - how far the photo's own bumps stand out (0: flat; needs one more texture read)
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
  const map = loader.load(`/models/mapv2/tex/${name}_diff.webp`, (t) => meanOf(t, mean));
  map.colorSpace = THREE.SRGBColorSpace; map.wrapS = map.wrapT = THREE.RepeatWrapping; map.anisotropy = 2; // 8 cost a tenth of a frame on laptop graphics
  const p = { map, mean };
  cache.set(name, p);
  return p;
}

const bumpsOf = (name) => {
  const k = name + '_nor'; if (cache.has(k)) return cache.get(k);
  const t = loader.load(`/models/mapv2/tex/${name}_nor_arm.webp`); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 2; cache.set(k, t); return t;
};
export function photoDetail(mat, name, { scale = 0.6, amount = 0.8, tint = 0.25, only = '', relief = 0 } = {}) {
  const p = photo(name), bumps = relief ? bumpsOf(name) : null;
  const prev = mat.onBeforeCompile, prevKey = mat.customProgramCacheKey ? mat.customProgramCacheKey() : '';
  // Numbered by layer on this material. Materials with the same key share one shader, so the names must be the same in all
  // of them: with a number of their own, all but one passed their photo to nobody and showed the one drawn before them.
  const id = (prevKey.match(/_ph_/g) || []).length + 1, T = `phT${id}`, M = `phM${id}`;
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
  { vec3 n = normalize(vPhN), w = abs(n);                                    // laid from the side the face looks to most: one read, not three
    vec3 P = vPhW * ${scale.toFixed(3)};
    vec3 ph = texture2D(${T}, w.y >= max(w.x, w.z) ? P.xz : w.x > w.z ? P.zy : P.xy).rgb;
    vec3 rel = ph / max(${M}, vec3(0.02));                                   // the photo's light and dark around 1
    float l = dot(rel, vec3(0.3, 0.59, 0.11));
    vec3 det = mix(vec3(l), rel, ${tint.toFixed(3)});
    diffuseColor.rgb *= mix(vec3(1.0), clamp(det, 0.0, 2.2), ${amount.toFixed(3)} * ${face}); }`);
    if (bumps) {
      sh.uniforms[`${T}n`] = { value: bumps };
      sh.fragmentShader = sh.fragmentShader.replace('void main() {', `uniform sampler2D ${T}n;\nvoid main() {`)
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
  { vec3 w = abs(vPhN), P = vPhW * ${scale.toFixed(3)}; bool top = w.y >= max(w.x, w.z), side = w.x > w.z; // as the photo is laid: along the world's axes
    vec2 b = (texture2D(${T}n, top ? P.xz : side ? P.zy : P.xy).xy * 2.0 - 1.0) * (${relief.toFixed(2)} * mix(1.0, 0.2, saturate(vViewPosition.z * 0.07 - 0.3))); // softer from 4 m on, or far walls show the photo repeating
    normal = normalize(normal + (viewMatrix * vec4(top ? vec3(b.x, 0.0, b.y) : side ? vec3(0.0, b.y, b.x) : vec3(b.x, b.y, 0.0), 0.0)).xyz); }`);
    }
  };
  mat.customProgramCacheKey = () => `${prevKey}_ph_${name}_${scale}_${amount}_${tint}_${only}_${relief}`;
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
  [/^Concrete(02)?_0_/, 'cracked_concrete_wall', { scale: 0.35, amount: 0.55, tint: 0.2, relief: 1.3 }],
  [/^Building\d(_[A-D])?_0_/, 'broken_wall', { scale: 0.3, amount: 0.4, tint: 0.1, only: 'side' }],
  [/^(RustyMetal|RoofingIron|Pipes1)_0_/, 'rust_coarse_01', { scale: 0.6, amount: 0.55, tint: 0.35 }],
  [/^GarageDoor_0_/, 'rusted_shutter', { scale: 0.5, amount: 0.7, tint: 0.35 }],
  // the city ring: plaster blown and stained, brick washed out
  [/facade_plaster/, 'damaged_plaster', { scale: 0.3, amount: 0.6, tint: 0.15 }],
  [/facade_brick/, 'broken_wall', { scale: 0.3, amount: 0.35, tint: 0.1 }],
];

// The yard's ground: patches of real ground photos over the asphalt, where twenty years of neglect put them.
// Loose gravel and broken-up concrete in patches, mud washed into low spots, and mud with dead leaves blown
// against the walls (the yard is inside |x|,|z| < edge). Soft, broken borders; the asphalt's own cracks show through.
export function groundLayers(mat, { edge = 45.7, patches = true, joints = true, foot = null } = {}) { // joints: the factory's paving, where it meets the asphalt; foot: { map, span }, a picture of the map: red near something standing, green rained on
  const L = { gr: photo('gravel_concrete'), de: photo('concrete_debris'), mu: photo('brown_mud_rocks_01'), le: photo('dry_decay_leaves') };
  const prev = mat.onBeforeCompile, prevKey = mat.customProgramCacheKey ? mat.customProgramCacheKey() : '';
  mat.onBeforeCompile = (sh, r) => {
    if (prev) prev.call(mat, sh, r);
    for (const [k, p] of Object.entries(L)) { sh.uniforms[`gL${k}`] = { value: p.map }; sh.uniforms[`gL${k}M`] = p.mean; }
    if (foot) sh.uniforms.gFoot = { value: foot.map };
    sh.vertexShader = sh.vertexShader.replace('void main() {', 'varying vec3 vGlW;\nvoid main() {')
      .replace('#include <project_vertex>', '#include <project_vertex>\n  vGlW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('void main() {', `#define GLAYER_PATCHES ${patches ? 1 : 0}
#define GLAYER_JOINTS ${joints ? 1 : 0}
varying vec3 vGlW;${foot ? ' uniform sampler2D gFoot;' : ''}
float gWet = 0., gFlat = 0.; // damp ground and standing water (daylight.js puts the sky in it); how far a layer hides the asphalt's bumps
uniform sampler2D gLgr, gLde, gLmu, gLle; uniform vec3 gLgrM, gLdeM, gLmuM, gLleM;
float glh(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float gln(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(glh(i),glh(i+vec2(1,0)),f.x),mix(glh(i+vec2(0,1)),glh(i+vec2(1,1)),f.x),f.y);}
float glf(vec2 p){return .5*gln(p)+.27*gln(p*2.1+3.)+.15*gln(p*4.3+7.)+.08*gln(p*9.7+1.);}
// the same, but its two fine parts (.23 at most) are read only where they can still matter: above least
float glf(vec2 p, float least){float v=.5*gln(p)+.27*gln(p*2.1+3.);return v+.23>least?v+.15*gln(p*4.3+7.)+.08*gln(p*9.7+1.):v;}
// a ground photo at the surface's own brightness (k), so patches sit in the same light as the asphalt
vec3 glPh(sampler2D t, vec3 m, vec2 uv, float k){ return texture2D(t, uv).rgb / max(dot(m, vec3(.3,.59,.11)), .02) * k; }
// height blend weight of a layer: its mask, plus its own light and dark, plus how low the asphalt is there
float glB(float m, vec3 t, float k, float lo, float lift){ return smoothstep(.48, .56, m + clamp(dot(t, vec3(.3,.59,.11)) / max(k, .02) - 1., -.6, .6) * .12 + (lo - .5) * .3 + lift); }
vec3 glMud(vec2 p, float k){ vec3 t = glPh(gLmu, gLmuM, p * .4 + .7, k * .6); return mix(vec3(dot(t, vec3(.3,.59,.11))), t, .32) * vec3(.95, .94, .84); } // damp mud: dark, earthy, not orange
void main() {`).replace('#include <color_fragment>', `#include <color_fragment>
  { vec2 p = vGlW.xz; vec3 c = diffuseColor.rgb; float k = dot(c, vec3(.3,.59,.11));
    float d = ${edge.toFixed(2)} - max(abs(p.x), abs(p.y));                             // metres from the yard wall
    // height blend: a layer fills the low parts first (where the asphalt is dark: cracks, dips), its own
    // texture breaks the border, and no faint half-layer is left anywhere
    float lo = 1. - clamp(k / max(dot(texture2D(map, vMapUv * .5).rgb, vec3(.3,.59,.11)), .05), 0., 2.) * .5;
#if GLAYER_PATCHES
    { vec2 q = p / 13., i = floor(q); q = (q - i) * 13.; float h = glh(i + 7.);          // old repairs: a square of newer, darker asphalt or a filled trench in every other 13 m field
      if (h < .55) {
        float h2 = glh(i + 31.), h3 = glh(i + 57.); vec2 b = h < .22 ? (h2 < .5 ? vec2(.38, 6.) : vec2(6., .38)) : vec2(.8 + 1.7 * h3, .7 + 1.3 * h2);
        vec2 e = abs(q - (h < .22 ? vec2(6.5) : 3.6 + 5.8 * vec2(h2, h3))) - b; float s = max(e.x, e.y);
        if (s < .12) { s += (gln(p * 1.7) - .5) * .12 + (gln(p * 9.) - .5) * .05;
        c = mix(c, mix(c, vec3(k) * vec3(.99, 1., .94), .6) * .6, 1. - smoothstep(-.02, .02, s));
        c *= 1. - .6 * (1. - smoothstep(.02, .05, abs(s))) * smoothstep(.3, .5, gln(p * 1.1 + 5.)); } // the tar along its edge, gone in places
      } }
#endif
    float m, can = .408 - (lo - .5) * .3;                                              // below this a layer cannot show here: its photo is not read
#if GLAYER_PATCHES
    m = glf(p * .11, can + .16) - .16;
    if (m > can) { vec3 t = glPh(gLgr, gLgrM, p * .55, k * 1.05); t = mix(vec3(dot(t, vec3(.3,.59,.11))), t, .4); c = mix(c, t, glB(m, t, k, lo, 0.)); } // grey gravel, not tan
    m = glf(p * .16 + 23., can + .2) - .2;
    if (m > can) { vec3 t = glPh(gLde, gLdeM, p * .5 + .3, k); c = mix(c, t, glB(m, t, k, lo, 0.)); }
    m = glf(p * .07 + 41., can + .17) - .17;
    if (m > can) { vec3 t = glMud(p, k); float b = glB(m, t, k, lo, 0.); c = mix(c, t, b); gFlat = b * .8; }
#endif
#if GLAYER_JOINTS
    { float x = abs(p.x - 6.), z = abs(p.y), s = abs(min(min(43. - max(abs(p.x), z), x - 2.), min(max(x - 3., abs(z - 28.5) - 8.5), max(abs(p.x - 26.) - 7., z - 17.))));
      if (s < .7) { m = .62 - s * (.5 + 1.1 * gln(p * .8 + 3.)) - .2 * gln(p * 3.1);      // where asphalt meets paving: crumbs and dirt over the joint
        if (m > can) { vec3 t = glPh(gLde, gLdeM, p * .7 + .2, k * .62); t = mix(vec3(dot(t, vec3(.3,.59,.11))), t, .5); c = mix(c, t, glB(m, t, k, lo, 0.)); } } }
#endif
    { float w = glf(p * .085 + 77., .38) + .1 * (1. - smoothstep(0., 9., d));                    // damp where the ground lies low and along the wall; the lowest spots hold water
      float damp = smoothstep(.56, .66, w + (lo - .5) * .12);
      if (damp > 0.) { float water = smoothstep(.655, .668, w + (lo - .5) * .16); c *= 1. - damp * .45 - water * .25; gWet = damp * .06 + water * .94; gFlat = max(gFlat, water); } }
    if (d < 6.2) {                                                                      // the drift of mud and rotted leaves along the foot of the wall
      float wall = 1. - smoothstep(.5, 3.2 + 3. * glf(p * .21 + 11.), d);
      m = wall * .95 - .12 * gln(p * 1.7);
      if (m > can) { vec3 t = glMud(p, k); c = mix(c, t, glB(m, t, k, lo, 0.) * .9); }
      m = wall * smoothstep(.45, .7, glf(p * .45 + 5.)) * .9 + .2 * smoothstep(.66, .74, glf(p * .09 + 61.)) * smoothstep(.5, .7, glf(p * .5 + 3.));
      if (m - .05 > can) {
        vec3 t = glPh(gLle, gLleM, p * .6 + .1, k * .8);
        t = mix(vec3(dot(t, vec3(.3,.59,.11))), t, .5) * vec3(1., .93, .8);             // leaves rotted brown, not autumn orange
        c = mix(c, t, glB(m, t, k, lo, -.05));
      }
    }
${foot ? `    { vec2 ft = texture2D(gFoot, p * ${(1 / foot.span).toFixed(6)} + .5).rg;              // mud and grit against whatever stands there; puddles under holes in a roof
      if (ft.r > .2) { float a = ft.r - .3 * gln(p * .55 + 2.) - .14 * gln(p * 3.7);
        m = a * 1.05; if (m > can) { vec3 t = glMud(p, k); float b = glB(m, t, k, lo, 0.) * .92; c = mix(c, t, b); gFlat = max(gFlat, b * .8); }
        m = a * smoothstep(.35, .65, glf(p * .5 + 5.)); if (m > can) { vec3 t = glPh(gLde, gLdeM, p * .7 + .2, k * .62); t = mix(vec3(dot(t, vec3(.3,.59,.11))), t, .5); c = mix(c, t, glB(m, t, k, lo, 0.)); } }
      if (ft.g > .1) { float w = ft.g * (.5 + .9 * gln(p * .8 + 31.)) + (lo - .5) * .15, damp = smoothstep(.22, .5, w), water = smoothstep(.56, .6, w); c *= 1. - damp * .45 - water * .25; gWet = max(gWet, damp * .06 + water * .6); gFlat = max(gFlat, water); } }
` : ''}    diffuseColor.rgb = c; }`).replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n  normal = normalize(mix(normal, nonPerturbedNormal, gFlat));');
  };
  mat.customProgramCacheKey = () => `${prevKey}_groundLayers_${patches}${joints ? '' : '_plain'}${foot ? '_foot' : ''}`;
  mat.needsUpdate = true;
  return mat;
}
