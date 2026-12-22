import * as THREE from 'three';

// The dirt, rust, stains and cracks are drawn by shaders that read a lot of value noise. Working the noise out
// for every pixel was more than half of a frame (metro 72 of 100 ms, tools/mapv2/bench.mjs noPatches). Here the same
// numbers are worked out once into a small texture, and a noise value is one filtered read instead of four hashes.
//
// nzMap: r = hash of the lattice point used by most shaders, g = eh() of metro_decay.js, b = its second value.
// nzCell: the broken patches of brokenWall(): r = radius (0: none), g,b = centre in its cell, a = seed.
const N = 256, fr = (x) => x - Math.floor(x);
const hash = (x, y) => { // the shaders' three-value hash
  let a = fr(x * 0.1031), b = fr(y * 0.1031), c = a; const d = a * (b + 33.33) + b * (c + 33.33) + c * (a + 33.33);
  a += d; b += d; c += d; return fr((a + b) * c);
};
const eh = (x, y) => { let a = fr(x * 0.1031), b = fr(y * 0.103); const d = a * (b + 33.33) + b * (a + 33.33); a += d; b += d; return fr((a + b) * a); };

function make(f, filter) {
  const d = new Uint8Array(N * N * 4);
  for (let y = 0, k = 0; y < N; y++) for (let x = 0; x < N; x++) for (const v of f(x < N / 2 ? x : x - N, y < N / 2 ? y : y - N)) d[k++] = Math.min(255, Math.round(v * 255));
  const t = new THREE.DataTexture(d, N, N, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = t.magFilter = filter; t.generateMipmaps = false; t.needsUpdate = true;
  return t;
}
let tex;
const textures = () => tex ||= {
  nzMap: { value: make((x, y) => [hash(x, y), eh(x, y), eh(x + 17.31, y + 17.31), 1], THREE.LinearFilter) },
  nzCell: { value: make((x, y) => [eh(x + 3.7, y + 3.7) > 0.6 ? 0 : 0.2 + 0.38 * eh(x + 1.3, y + 1.3), eh(x + 9.1, y + 9.1), eh(x + 26.41, y + 26.41), eh(x, y)], THREE.NearestFilter) },
};

// Call it last in onBeforeCompile: swaps every value-noise function of the shader for the texture read.
const NOISE = /float (\w+)\(vec2 p\)\s*\{\s*vec2 i\s*=\s*floor\(p\),\s*f\s*=\s*fract\(p\);\s*f\s*=\s*f\s*\*\s*f\s*\*\s*\(3\.0?\s*-\s*2\.0?\s*\*\s*f\);\s*return mix\(mix\((\w+)\(i\)[^;]*;\s*\}/g;
export function noiseLookup(sh) {
  let hit = /nzCell/.test(sh.fragmentShader);
  const src = sh.fragmentShader.replace(NOISE, (_, name, h) => { hit = true;
    return `float ${name}(vec2 p) { vec2 i = floor(p), f = p - i; return textureLod(nzMap, (i + f * f * (3.0 - 2.0 * f) + 0.5) / ${N}.0, 0.0).${h === 'eh' ? 'g' : 'r'}; }`; });
  if (!hit) return;
  if (/uniform highp sampler2D nzMap/.test(src)) { sh.fragmentShader = src; return; } // called before on this shader
  sh.fragmentShader = `uniform highp sampler2D nzMap;\nuniform highp sampler2D nzCell;\n${src}`;
  Object.assign(sh.uniforms, textures());
}
