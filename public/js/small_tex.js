// Pictures take a quarter of the graphics memory: soon after three.js has sent one, the graphics card packs it (BC7) and the
// packed one takes its place. Nothing else has to know: files stay JPG and PNG, three.js keeps its handle and is given the
// packed picture whenever it binds that. Works for every map. Nothing waits for the card: a fence says when it is done, and
// what would have to be asked of the card (colour mask, a texture's settings) is noted as it is set.
// A sample of 4096 blocks tells what is lost; a picture that would suffer (unrelated measurements in its channels, not a
// photo) stays as it is. A card without the format (EXT_texture_compression_bptc: most phones) keeps the pictures as before.
const VERT = `#version 300 es
void main() { gl_Position = vec4(gl_VertexID == 1 ? 3. : -1., gl_VertexID == 2 ? 3. : -1., 0, 1); }`;
// One output pixel is one block of 4x4 pixels: two end colours and, for each pixel, its place between them (BC7 mode 6).
const FRAG = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D;
uniform sampler2D src; uniform int level, probe; uniform bool srgb; out uvec4 o;
vec4 c[16]; int at[16];
vec4 whole(vec4 v, float p) { return clamp(floor((v - p) * .5 + .5), 0., 127.) * 2. + p; }
vec4 near(vec4 v, bool solid) { vec4 a = whole(v, 0.), b = whole(v, 1.), x = a - v, y = b - v; return solid || dot(y, y) < dot(x, x) ? b : a; }
float fit(vec4 a, vec4 b, out int k[16]) {
  vec4 d = b - a; float n = max(dot(d, d), 1e-6), e = 0.;
  for (int i = 0; i < 16; i++) { float t = clamp(floor(dot(c[i] - a, d) / n * 15. + .5), 0., 15.); k[i] = int(t); vec4 q = floor(mix(a, b, floor(t * 64. / 15. + .5) / 64.) + .5) - c[i]; e += dot(q, q); }
  return e; }
void main() {
  ivec2 size = textureSize(src, level), p = ivec2(gl_FragCoord.xy) * 4; if (probe > 0) p = p * (size / 4) / probe / 4 * 4; vec4 mean = vec4(0), lo = vec4(255), hi = vec4(0);
  for (int i = 0; i < 16; i++) { vec4 v = texelFetch(src, min(p + ivec2(i & 3, i >> 2), size - 1), level);
    if (srgb) v.rgb = mix(v.rgb * 12.92, 1.055 * pow(max(v.rgb, 1e-6), vec3(1. / 2.4)) - .055, step(.0031308, v.rgb));
    v = floor(v * 255. + .5); c[i] = v; mean += v / 16.; lo = min(lo, v); hi = max(hi, v); }
  bool solid = lo.a > 254.; mat4 m = mat4(0); for (int i = 0; i < 16; i++) { vec4 d = c[i] - mean; m += outerProduct(d, d); }
  vec4 g = vec4(m[0][0], m[1][1], m[2][2], m[3][3]), axis = g.x >= max(g.y, max(g.z, g.w)) ? m[0] : g.y >= max(g.z, g.w) ? m[1] : g.z >= g.w ? m[2] : m[3];
  for (int i = 0; i < 8; i++) { float l = length(axis); axis = l > 1e-4 ? m * (axis / l) : vec4(0); }
  axis /= max(length(axis), 1e-4); float t0 = 1e9, t1 = -1e9; for (int i = 0; i < 16; i++) { float t = dot(c[i] - mean, axis); t0 = min(t0, t); t1 = max(t1, t); }
  vec4 a = near(mean + axis * t0, solid), b = near(mean + axis * t1, solid); float e = fit(a, b, at);
  for (int r = 0; r < 2; r++) { // better ends for the places just found
    float ww = 0., vv = 0., wv = 0.; vec4 wc = vec4(0), vc = vec4(0);
    for (int i = 0; i < 16; i++) { float w = float(at[i]) / 15., v = 1. - w; ww += w * w; vv += v * v; wv += w * v; wc += w * c[i]; vc += v * c[i]; }
    float q = ww * vv - wv * wv; if (q < 1e-3) break;
    vec4 a2 = near((vc * ww - wc * wv) / q, solid), b2 = near((wc * vv - vc * wv) / q, solid); int k[16]; float e2 = fit(a2, b2, k);
    if (e2 >= e) break; e = e2; a = a2; b = b2; at = k; }
  if (probe > 0) { o = uvec4(floatBitsToUint(e / 64.), 0, 0, 0); return; } // mean squared error of this block
  if (at[0] > 7) { vec4 t = a; a = b; b = t; for (int i = 0; i < 16; i++) at[i] = 15 - at[i]; }
  uvec4 A = uvec4(a), B = uvec4(b), E = A >> 1, F = B >> 1;
  o = uvec4(64u | E.r << 7 | F.r << 14 | E.g << 21 | F.g << 28, F.g >> 4 | E.b << 3 | F.b << 10 | E.a << 17 | F.a << 24 | (A.r & 1u) << 31, (B.r & 1u) | uint(at[0]) << 1, 0u);
  for (int i = 1; i < 8; i++) o.z |= uint(at[i]) << (4 * i); for (int i = 8; i < 16; i++) o.w |= uint(at[i]) << (4 * i - 32);
}`;

const PROBE = 64, LOSS = 14, MANY = 48, AREA = 4 << 20; // samples each way; mean squared error (of 255) allowed, about 37 dB; pictures judged at a time; pixels packed at a time

// playing: () => is a match on? Then it waits, also while the player is dead: packing holds frames up by 0.1 to 0.2 s, and all of it at the first
// death was 3 s at 10 frames a second. (In portions of 512x512 pixels it still cost a frame of 60 to 90 ms every second.)
export function packPictures(renderer, playing = () => false) {
  const gl = renderer.getContext(), ext = gl.getExtension('EXT_texture_compression_bptc'); if (!ext) return null;
  const T = gl.TEXTURE_2D, { bindTexture, texStorage2D, texSubImage2D, generateMipmap, deleteTexture, colorMask, texParameteri, texParameterf } = gl, two = (n) => n >= 64 && !(n & (n - 1));
  // stats, for the tools: bytes packed and left as they were, time on the page
  const stats = { packed: 0, left: 0, ms: 0, idle: () => !busy }, waiting = []; let kit = null, busy = false, life = 0, mask = [true, true, true, true];
  const bound = () => gl.getParameter(gl.TEXTURE_BINDING_2D), of = () => bound()?.small, live = (q, v) => !q.gone && q.version === v && q.life === life;
  gl.canvas.addEventListener('webglcontextlost', () => { life++; kit = null; mask = [true, true, true, true]; waiting.length = 0; });
  gl.canvas.addEventListener('webglcontextrestored', () => { gl.getExtension('EXT_texture_compression_bptc'); }); // (has to be asked for again)
  function tools() {
    const prog = gl.createProgram(); for (const [k, s] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]]) { const q = gl.createShader(k); gl.shaderSource(q, s); gl.compileShader(q); gl.attachShader(prog, q); gl.deleteShader(q); }
    gl.linkProgram(prog); return { prog, vao: gl.createVertexArray() };
  }
  function places() {
    const { prog } = kit, at = (n) => gl.getUniformLocation(prog, n);
    Object.assign(kit, { src: at('src'), level: at('level'), srgb: at('srgb'), probe: at('probe') });
  }
  const SWITCH = [gl.BLEND, gl.DEPTH_TEST, gl.CULL_FACE, gl.SCISSOR_TEST, gl.STENCIL_TEST, gl.SAMPLE_ALPHA_TO_COVERAGE];
  // The shader's drawings of some pictures, each put into a buffer, all of it on the card. jobs: { q, x, y, l: which size,
  // probe: 0 or samples each way, at: where in the buffer }
  function draw(jobs, size, use) {
    if (!kit.src) places(); const G = (k) => gl.getParameter(k), W = Math.max(...jobs.map((a) => a.x)), H = Math.max(...jobs.map((a) => a.y));
    const was = { prog: G(gl.CURRENT_PROGRAM), vao: G(gl.VERTEX_ARRAY_BINDING), draw: G(gl.DRAW_FRAMEBUFFER_BINDING), read: G(gl.READ_FRAMEBUFFER_BINDING), view: G(gl.VIEWPORT), mask, tex: bound(), on: SWITCH.filter((k) => gl.isEnabled(k)) };
    const out = gl.createTexture(), fb = gl.createFramebuffer(), pbo = gl.createBuffer();
    bindTexture.call(gl, T, out); texStorage2D.call(gl, T, 1, gl.RGBA32UI, W, H); gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, T, out, 0);
    for (const k of was.on) gl.disable(k); colorMask.call(gl, true, true, true, true); gl.useProgram(kit.prog); gl.bindVertexArray(kit.vao); gl.uniform1i(kit.src, G(gl.ACTIVE_TEXTURE) - gl.TEXTURE0);
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, pbo); gl.bufferData(gl.PIXEL_PACK_BUFFER, size, use);
    for (const { q, x, y, l, probe, at } of jobs) { bindTexture.call(gl, T, q.now); gl.uniform1i(kit.srgb, q.f === gl.SRGB8_ALPHA8 ? 1 : 0); gl.viewport(0, 0, x, y); gl.uniform1i(kit.level, l); gl.uniform1i(kit.probe, probe); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.readPixels(0, 0, x, y, gl.RGBA_INTEGER, gl.UNSIGNED_INT, at); }
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, was.draw); gl.bindFramebuffer(gl.READ_FRAMEBUFFER, was.read); bindTexture.call(gl, T, was.tex);
    gl.viewport(...was.view); colorMask.call(gl, ...was.mask); for (const k of was.on) gl.enable(k); gl.useProgram(was.prog); gl.bindVertexArray(was.vao); gl.deleteFramebuffer(fb); deleteTexture.call(gl, out);
    const fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); gl.flush(); return { pbo, jobs, fence };
  }
  // another picture takes the place of q.now, also where that is bound at this moment
  function swap(q, format) {
    const old = q.now, t = gl.createTexture(), unit = gl.getParameter(gl.ACTIVE_TEXTURE), was = bound(); t.small = q; t.set = old.set;
    bindTexture.call(gl, T, t); texStorage2D.call(gl, T, q.levels, format, q.w, q.h); for (const [k, x] of t.set || []) texParameterf.call(gl, T, k, x);
    bindTexture.call(gl, T, was); q.now = t; q.packed = format === q.to;
    for (let u = gl.getParameter(gl.MAX_COMBINED_TEXTURE_IMAGE_UNITS) - 1; u >= 0; u--) { gl.activeTexture(gl.TEXTURE0 + u); if (bound() === old) bindTexture.call(gl, T, t); }
    gl.activeTexture(unit); deleteTexture.call(gl, old);
  }
  // what each picture of a batch would lose (read back once for all of them: every reading waits for the card's queue)
  function judge(d, size) {
    const e = new Float32Array(size / 4); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, d.pbo); gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, e); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
    for (const { q, x, at } of d.jobs) { let sum = 0; for (let i = 0; i < x * x; i++) sum += e[at / 4 + i * 4]; q.loss = sum / x / x; }
  }
  function finish(q, d) {
    const flip = gl.getParameter(gl.UNPACK_FLIP_Y_WEBGL), pre = gl.getParameter(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL); swap(q, q.to); const was = bound(); bindTexture.call(gl, T, q.now);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.bindBuffer(gl.PIXEL_UNPACK_BUFFER, d.pbo);
    for (const a of d.jobs) if (a.q === q) gl.compressedTexSubImage2D(T, a.l, 0, 0, a.w, a.h, q.to, a.x * a.y * 16, a.at);
    gl.bindBuffer(gl.PIXEL_UNPACK_BUFFER, null); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, flip); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, pre); bindTexture.call(gl, T, was); stats.packed += q.w * q.h * 4 / 3;
  }
  const rest = (ms) => new Promise((r) => setTimeout(r, ms)), timed = (f) => { const t = performance.now(), r = f(); stats.ms += performance.now() - t; return r; };
  async function done(d, mine, f) { // when the card has finished it
    let s; do { await rest(8); s = mine === life && gl.getSyncParameter(d.fence, gl.SYNC_STATUS); } while (s === gl.UNSIGNALED);
    if (mine !== life) return; if (s === gl.SIGNALED) timed(f); gl.deleteSync(d.fence); gl.deleteBuffer(d.pbo);
  }
  async function work() {
    if (busy) return; busy = true; const side = gl.getExtension('KHR_parallel_shader_compile');
    for (await rest(200); waiting.length; await rest(100)) { // (a little later, so that many come together)
      while (playing()) await rest(250);
      kit ||= tools(); while (side && kit && !kit.src && !gl.getProgramParameter(kit.prog, side.COMPLETION_STATUS_KHR)) await rest(50);
      if (!kit || gl.isContextLost()) continue; if (!kit.src && !gl.getProgramParameter(kit.prog, gl.LINK_STATUS)) { console.warn('small_tex: the pictures stay as they are', gl.getProgramInfoLog(kit.prog)); return; } const mine = life; let size = 0;
      const jobs = waiting.splice(0, MANY).filter((q) => { q.queued = false; q.judged = q.version; return live(q, q.version) && !q.packed; }).map((q) => { const n = Math.min(PROBE, q.w / 4, q.h / 4), at = size; size += n * n * 16; return { q, x: n, y: n, l: 0, probe: n, at }; }); if (!jobs.length) continue;
      const d = timed(() => draw(jobs, size, gl.STREAM_READ)); await done(d, mine, () => judge(d, size));
      if (mine !== life) continue; const good = []; for (const { q } of jobs) if (live(q, q.judged)) { if (q.loss <= LOSS) good.push(q); else stats.left += q.w * q.h * 16 / 3; }
      while (good.length && mine === life) { // some at a time, up to four of 1024x1024: about 20 ms for a laptop's graphics
        const parts = []; let at = 0, area = 0; while (good.length && (!area || area + good[0].w * good[0].h <= AREA)) { const q = good.shift(); area += q.w * q.h; if (!live(q, q.judged)) continue;
          for (let l = 0; l < q.levels; l++) { const w = q.w >> l || 1, h = q.h >> l || 1, x = Math.ceil(w / 4), y = Math.ceil(h / 4); parts.push({ q, w, h, x, y, l, probe: 0, at }); at += x * y * 16; } }
        if (!parts.length) continue; while (playing()) await rest(250); if (mine !== life) break; const k = timed(() => draw(parts, at, gl.STREAM_COPY)); await done(k, mine, () => { for (const q of new Set(parts.map((a) => a.q))) if (live(q, q.judged)) finish(q, k); }); }
    }
    busy = false;
  }
  gl.colorMask = function (r, g, b, a) { mask = [r, g, b, a]; colorMask.call(gl, r, g, b, a); };
  const note = (f) => function (target, k, x) { const t = target === T && bound(); if (t) (t.set ||= new Map()).set(k, x); f.call(gl, target, k, x); }; gl.texParameteri = note(texParameteri); gl.texParameterf = note(texParameterf);
  gl.bindTexture = function (target, t) { bindTexture.call(gl, target, t && t.small ? t.small.now : t); };
  gl.deleteTexture = function (t) { const q = t && t.small; if (q) { q.gone = true; if (q.now !== t) deleteTexture.call(gl, q.now); } deleteTexture.call(gl, t); };
  gl.texStorage2D = function (target, levels, f, w, h) {
    texStorage2D.apply(gl, arguments); if (target !== T || levels < 2 || !two(w) || !two(h) || (f !== gl.SRGB8_ALPHA8 && f !== gl.RGBA8)) return;
    const t = bound(); if (!t) return; const q = t.small = { f, w, h, levels: Math.floor(levels), to: f === gl.RGBA8 ? ext.COMPRESSED_RGBA_BPTC_UNORM_EXT : ext.COMPRESSED_SRGB_ALPHA_BPTC_UNORM_EXT, now: t, first: t, version: 0, life };
  };
  gl.texSubImage2D = function (target) { const q = target === T && of(); if (q) { q.version++; if (q.packed) { swap(q, q.f); stats.packed -= q.w * q.h * 4 / 3; } } texSubImage2D.apply(gl, arguments); }; // (painted anew: plain again, then packed again)
  gl.generateMipmap = function (target) { generateMipmap.apply(gl, arguments); const q = target === T && of(); if (q && q.version && !q.queued) { q.queued = true; waiting.push(q); work(); } };
  return stats;
}
