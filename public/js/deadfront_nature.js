// What grows on Dead Front, its broken trees, heaps and sandbags: shapes and pictures made in Blender (tools/blender/build_deadfront.py,
// public/models/deadfront/nature.glb and foliage.webp). Here they get their materials and their places.
// The bushes are places to hide: shared/deadfront.js says where, the server's enemies do not see through them (inTheBushes).
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { BUSHES } from '/shared/deadfront.js';
import { sink, sower } from './pieces.js';

const GROWN = 1.35; // the radius the bushes are modelled for
const wind = { value: 0 };
export const blow = (t) => { wind.value = t; };

// the shapes by name (bush0_leaf, heap1_rubble, tree3_bark ...), and the leaves' materials
export async function loadNature() {
  const [file, piles, map] = await Promise.all([new GLTFLoader().loadAsync('/models/deadfront/nature.glb'), new GLTFLoader().loadAsync('/models/deadfront/rubble.glb'), new THREE.TextureLoader().loadAsync('/models/deadfront/foliage.webp')]);
  const shape = {}; for (const f of [file, piles]) f.scene.traverse((o) => { if (o.isMesh) shape[o.name] = o.geometry; });
  map.colorSpace = THREE.SRGBColorSpace; map.flipY = false; map.anisotropy = 4; // (uv as in a .glb: v downwards)
  for (const [name, g] of Object.entries(shape)) if (/_leaf$/.test(name)) cards(g, /^bush/.test(name) ? 0.55 : /^reed/.test(name) ? 0.35 : 0);
  return { shape, bush: leaves(map, 'bush'), turf: leaves(map, 'turf') };
}

// Leaves are lit as the round thing they make up, not card by card. `card`: a number per card, by it a bush thins out round who sits in it
function cards(g, middle) {
  const p = g.attributes.position, n = g.attributes.normal, c = new Float32Array(p.count), v = new THREE.Vector3(), ix = g.index.array, group = new Int32Array(p.count).fill(-1);
  const top = (i) => { while (group[i] >= 0) i = group[i]; return i; };
  for (let k = 0; k < ix.length; k += 3) for (const j of [1, 2]) { const a = top(ix[k]), b = top(ix[k + j]); if (a !== b) group[b] = a; }
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); v.y = middle ? Math.max(0.2, v.y - middle + 0.45) : 1; if (!middle) v.x = v.z = 0; v.normalize(); n.setXYZ(i, v.x, v.y, v.z); const s = Math.sin(top(i) * 12.9898) * 43758.5453; c[i] = s - Math.floor(s); }
  g.setAttribute('card', new THREE.BufferAttribute(c, 1));
}

function leaves(map, kind) {
  const m = new THREE.MeshLambertMaterial({ map, alphaTest: 0.5, side: THREE.DoubleSide, vertexColors: true }), bush = kind === 'bush'; m.name = bush ? 'bush_leaves' : 'weeds';
  m.onBeforeCompile = (sh) => {
    sh.uniforms.wind = wind; if (!bush) sink(sh, 58);
    sh.vertexShader = 'uniform float wind; attribute float card;\n' + sh.vertexShader.replace('#include <project_vertex>', `
  { vec3 foot = (modelMatrix * instanceMatrix[3]).xyz; float h = max(position.y, 0.0), w = wind + foot.x * 0.31 + foot.z * 0.17;
    ${bush ? `float close = 1.0 - smoothstep(1.0, 2.0, distance(foot.xz, cameraPosition.xz)); // who sits in it looks out between the twigs
    transformed *= 1.0 - smoothstep(card - 0.12, card + 0.02, close * 0.74 - 0.02);` : ''}
    transformed.xz += h * h * ${bush ? '0.016' : '0.09'} * vec2(sin(w * 1.7) + 0.5 * sin(w * 4.3 + card * 6.0), cos(w * 1.3 + card * 4.0)); }
  #include <project_vertex>`);
    // far away a leaf is smaller than a dot of its picture and would vanish: it counts for more there
    sh.fragmentShader = sh.fragmentShader.replace('#include <alphatest_fragment>', `{ vec2 a = dFdx(vMapUv) * 1024.0, b = dFdy(vMapUv) * 1024.0; diffuseColor.a *= 1.0 + 0.32 * max(0.0, 0.5 * log2(max(dot(a, a), dot(b, b)))); }
  diffuseColor.rgb = mix(vec3(dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11))) * vec3(1.04, 1.0, 0.84), diffuseColor.rgb, ${bush ? '0.55) * 1.25 + 0.008' : '0.62) * 1.3 + 0.012'}; // weeks of dust and smoke
  ${bush ? 'if (length(vViewPosition) < 0.42) discard;' : ''}
  #include <alphatest_fragment>`).replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n  normal = nonPerturbedNormal = normalize(vNormal);');
  }; m.customProgramCacheKey = () => 'df_leaves_' + kind; return m;
}

function barkOf() { // furrowed bark: 256 x 512, laid once round the trunk
  const c = document.createElement('canvas'); c.width = 256; c.height = 512; const x = c.getContext('2d'); let s = 7; const r = () => (s = s * 16807 % 2147483647) / 2147483647; x.fillStyle = '#4b423a'; x.fillRect(0, 0, 256, 512);
  for (let k = 0; k < 900; k++) { const X = r() * 256, y = r() * 512, l = 14 + r() * 70, dark = r() < 0.55; x.strokeStyle = dark ? `rgba(16,12,9,${0.25 + 0.5 * r()})` : `rgba(${150 + 30 * r() | 0},${140 + 20 * r() | 0},${122 + 20 * r() | 0},${0.08 + 0.2 * r()})`; x.lineWidth = dark ? 1 + r() * 3.4 : 1 + r() * 2.4; for (const o of [-256, 0, 256]) for (const q of [-512, 0]) { x.beginPath(); x.moveTo(X + o, y + q); x.quadraticCurveTo(X + o + (r() - 0.5) * 12, y + q + l / 2, X + o + (r() - 0.5) * 8, y + q + l); x.stroke(); } }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
let bark; export const barkMat = () => { if (!bark) { bark = new THREE.MeshStandardMaterial({ map: barkOf(), color: 0xb9ada0, vertexColors: true, roughness: 1 }); bark.name = 'bark'; } return bark; };

// the undergrowth one can hide in, on every graphics level and at every distance: what hides must be seen. outside: more of it, [x, y, z, size]
export function bushes(root, N, outside) {
  const G = new THREE.Group(); G.name = 'undergrowth'; root.add(G); const sow = sower(G, 40), parts = new Map(); let s = 5; const r = () => (s = s * 16807 % 2147483647) / 2147483647, tint = () => { const k = 0.85 + 0.3 * r(); return new THREE.Color(k * (0.94 + 0.14 * r()), k, k * (0.88 + 0.14 * r())); };
  const put = (shape, x, y, z, size, tall) => { if (!parts.has(shape)) parts.set(shape, []); parts.get(shape).push([x, y, z, [0, r() * 6.283, 0], [size, tall, size], tint()]); };
  for (const [x, z, radius, kind] of BUSHES) put(kind === 'reeds' ? `reed${r() * 2 | 0}` : kind === 'dry' ? 'bush1' : r() < 0.5 ? 'bush0' : 'bush2', x, 0, z, radius / GROWN, 0.97 + 0.1 * r());
  for (const [x, y, z, size] of outside) put(r() < 0.35 ? 'reed0' : `bush${r() * 3 | 0}`, x, y, z, size, size);
  const wood = new THREE.MeshLambertMaterial({ color: 0x4a3d30, vertexColors: true }), core = new THREE.MeshLambertMaterial({ color: 0x1b1a10 }); // its dark inside, not for who is close: he looks through
  core.onBeforeCompile = (sh) => { sh.vertexShader = sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  transformed *= smoothstep(2.6, 5.0, distance((modelMatrix * instanceMatrix[3]).xz, cameraPosition.xz));'); }; core.customProgramCacheKey = () => 'df_core';
  wood.name = 'bush_leaf_wood'; core.name = 'bush_leaf_core';
  for (const [shape, list] of parts) for (const [part, mat] of [['leaf', N.bush], ['wood', wood], ['core', core]]) { const g = N.shape[`${shape}_${part}`]; if (g) sow('bush_leaf', g, mat, part === 'leaf' ? list : list.map((i) => i.slice(0, 5)), { seen: part === 'wood' ? 34 : 400 }); }
  for (const m of G.children) m.castShadow = m.material === N.bush; return G.children.filter((m) => m.material === wood); // (for far(): nobody sees the stems from afar)
}
