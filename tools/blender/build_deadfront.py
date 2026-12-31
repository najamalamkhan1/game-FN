"""Dead Front's nature and rubble (map of the mission "Iron Commander"), made in Blender 4.5, no downloads:

  blender -b --factory-startup -P tools/blender/build_deadfront.py -- <work_dir> [leaves] [sky] [shapes]

leaves  renders twigs and grass, modelled leaf by leaf, into <work_dir>/foliage.png (four squares, see-through)
sky     an overcast sky as a panorama, <work_dir>/overcast.png
shapes  bushes, reeds, trees, heaps, sandbags: public/models/deadfront/nature.glb. Colour attribute: baked shade times tint
The pictures become WebP with tools/deadfront_pictures.py. The page puts its own materials on (public/js/deadfront_nature.js).
Sizes are in metres; Blender's z is up, the exporter turns it into the game's y.
"""
import bpy, bmesh, math, os, random, sys
import numpy as np
from mathutils import Vector, Matrix, noise

ARGS = sys.argv[sys.argv.index('--') + 1:]
WORK, WHAT = os.path.abspath(ARGS[0]), set(ARGS[1:]) or {'leaves', 'sky', 'shapes'}
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
os.makedirs(WORK, exist_ok=True)
R = random.Random(11)
rr = R.uniform


def clear():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s = bpy.context.scene
    s.render.engine = 'CYCLES'; s.cycles.device = 'CPU'; s.cycles.use_denoising = False
    s.world = bpy.data.worlds.new('w'); s.world.use_nodes = True
    return s


def make(name, verts, faces, uvs=None, cols=None, smooth=False):
    me = bpy.data.meshes.new(name); me.from_pydata([tuple(v) for v in verts], [], faces); me.update()
    if uvs is not None:
        l = me.uv_layers.new(name='UVMap')
        for i, loop in enumerate(me.loops): l.data[i].uv = uvs[loop.vertex_index]
    if cols is not None:
        a = me.color_attributes.new('Color', 'FLOAT_COLOR', 'POINT')
        for i, c in enumerate(cols): a.data[i].color = (*c, 1)
    if smooth: me.polygons.foreach_set('use_smooth', [True] * len(me.polygons))
    o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o)
    return o


def tube(pts, radii, n, V, F, UV=None, C=None, shade=(1, 1, 1), v0=0.0):
    """a bent pipe through pts, added to the lists"""
    base = len(V); t = v0; side = None
    for i, p in enumerate(pts):
        d = (pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]).normalized()
        side = (side - d * side.dot(d)).normalized() if side else d.cross(Vector((0.31, 0.9, 0.17))).normalized()
        up = d.cross(side)
        if i: t += (p - pts[i - 1]).length
        for k in range(n):
            a = k / n * math.tau
            V.append(p + (side * math.cos(a) + up * math.sin(a)) * radii[i])
            if UV is not None: UV.append((k / n, t))
            if C is not None: C.append(shade)
        if i:
            for k in range(n):
                a, b = base + (i - 1) * n + k, base + (i - 1) * n + (k + 1) % n
                F.append((a, b, b + n, a + n))
    return t


# ------------------------------------------------------------------ leaves: what is modelled here is only ever seen as a picture
def paint(name, colour, vary=0.35, dark=0.35, scale=9):
    m = bpy.data.materials.new(name); m.use_nodes = True; t = m.node_tree; n = t.nodes; bsdf = n['Principled BSDF']
    bsdf.inputs['Roughness'].default_value = 0.85; bsdf.inputs['Specular IOR Level'].default_value = 0.15
    no = n.new('ShaderNodeTexNoise'); no.inputs['Scale'].default_value = scale; no.inputs['Detail'].default_value = 6
    ramp = n.new('ShaderNodeValToRGB'); c = Vector(colour)
    ramp.color_ramp.elements[0].position = 0.3; ramp.color_ramp.elements[0].color = (*(c * dark), 1)
    ramp.color_ramp.elements[1].position = 0.72; ramp.color_ramp.elements[1].color = (*(c * (1 + vary)), 1)
    co = n.new('ShaderNodeTexCoord'); t.links.new(co.outputs['Object'], no.inputs['Vector'])
    t.links.new(no.outputs['Fac'], ramp.inputs['Fac']); t.links.new(ramp.outputs['Color'], bsdf.inputs['Base Color'])
    return m


def leaf(V, F, at, along, face, size, wide=0.5, curl=0.5):
    """one leaf: two halves folded along the rib, the tip hanging"""
    along = along.normalized(); side = along.cross(face).normalized(); up = side.cross(along); b = len(V); N = 7
    fold = rr(0.1, 0.5)
    for i in range(N + 1):
        t = i / N; w = wide * size * 0.5 * (math.sin(math.pi * t ** 0.75) ** 0.8 if 0 < t < 1 else 0.02) * (1 + 0.13 * (i % 2))
        mid = at + along * size * t + up * (-curl * size * t * t * 0.6)
        V += [mid - side * w + up * w * fold, mid, mid + side * w + up * w * fold]
        if i:
            q = b + i * 3
            F += [(q - 3, q - 2, q + 1, q), (q - 2, q - 1, q + 2, q + 1)]


def twig(col_leaves, wood, length, n, leafsize, seed, spread=0.9):
    R.seed(seed); objs = []; V, F = [], []; sets = [([], []) for _ in col_leaves]
    def grow(p, d, l, r, depth):
        pts, k = [p], 7
        for i in range(k):
            d = (d + Vector((rr(-1, 1), rr(-0.6, 0.6), rr(-0.25, 0.45))) * 0.16).normalized(); pts.append(pts[-1] + d * l / k)
        tube(pts, [r * (1 - 0.8 * i / k) for i in range(k + 1)], 6, V, F)
        for i in range(2 if depth else 1, k + 1):
            if depth < 2 and rr(0, 1) < 0.85:
                s = 1 if i % 2 else -1; e = Vector((s * rr(0.6, 1.1), rr(-0.5, 0.5), rr(0.25, 0.9))).normalized()
                grow(pts[i], (d * 0.35 + e).normalized(), l * rr(0.32, 0.5) * (1.15 - 0.09 * i), r * 0.5, depth + 1)
            for _ in range(n if depth else 1):
                Vl, Fl = R.choice(sets); a = (d * 0.6 + Vector((rr(-1, 1), rr(-0.8, 0.8), rr(-0.7, 0.8))) * spread).normalized()
                leaf(Vl, Fl, pts[i] + Vector((rr(-1, 1), rr(-1, 1), rr(-1, 1))) * 0.012, a, Vector((rr(-0.7, 0.7), -1, rr(-0.5, 0.9))), leafsize * rr(0.6, 1.2), rr(0.42, 0.62), rr(0, 0.9))
    grow(Vector((0, 0, 0)), Vector((rr(-0.1, 0.1), 0, 1)), length, 0.012 * length / 0.7, 0)
    o = make('wood', V, F, smooth=True); o.data.materials.append(wood); objs.append(o)
    for (Vl, Fl), m in zip(sets, col_leaves):
        o = make('leaf', Vl, Fl, smooth=True); o.data.materials.append(m); objs.append(o)
    return objs


def grass(mats, n, tall, wide, seed, spread, seeds=0.0):
    R.seed(seed); objs = []; sets = [([], []) for _ in mats]
    for _ in range(n):
        V, F = R.choice(sets); x = R.gauss(0, spread * 0.42); h = tall * rr(0.4, 1) * (1 - 0.35 * min(1, abs(x) / spread)); lean = x / spread * 0.45 + R.gauss(0, 0.2); y = rr(-0.1, 0.1); w = wide * rr(0.6, 1.2); b = len(V); K = 9; droop = rr(0, 0.55)
        for i in range(K + 1):
            t = i / K; X = x + lean * h * t ** 1.5 * 0.7 + math.copysign(droop, lean) * h * 0.35 * t ** 4; Z = h * (t - droop * 0.4 * t ** 5); ww = w * (1 - t ** 1.6) + 0.0012
            V += [Vector((X - ww, y, Z)), Vector((X, y - ww * 0.5, Z)), Vector((X + ww, y, Z))]
            if i: q = b + i * 3; F += [(q - 3, q - 2, q + 1, q), (q - 2, q - 1, q + 2, q + 1)]
        if rr(0, 1) < seeds: # the ear at its top
            top, d = Vector((X, y, Z)), Vector((V[-2] - V[-5])).normalized()
            for k in range(16): leaf(V, F, top + d * (k * 0.007 - 0.05), (d + Vector((rr(-0.7, 0.7), rr(-0.7, 0.7), rr(-0.2, 0.5)))).normalized(), Vector((0, -1, 0.2)), 0.024 * rr(0.8, 1.6), 0.35, 0.2)
    for (V, F), m in zip(sets, mats):
        o = make('blades', V, F, smooth=True); o.data.materials.append(m); objs.append(o)
    return objs


def leaves():
    size = 640
    def shoot(name, build, w, z0=0.0):
        s = clear(); s.render.film_transparent = True; s.cycles.samples = 48; s.render.resolution_x = s.render.resolution_y = size
        s.view_settings.view_transform = 'Standard'; s.render.image_settings.color_mode = 'RGBA'
        s.world.node_tree.nodes['Background'].inputs[0].default_value = (0.95, 0.98, 1, 1); s.world.node_tree.nodes['Background'].inputs[1].default_value = 0.95
        build(); L = bpy.data.lights.new('sun', 'SUN'); L.energy = 1.5; L.angle = 0.5; l = bpy.data.objects.new('sun', L); l.rotation_euler = (0.75, 0.25, 0.3); s.collection.objects.link(l)
        cam = bpy.data.cameras.new('c'); cam.type = 'ORTHO'; cam.ortho_scale = w; c = bpy.data.objects.new('c', cam); c.location = (0, -5, z0 + w / 2); c.rotation_euler = (math.pi / 2, 0, 0); s.collection.objects.link(c); s.camera = c
        s.render.filepath = os.path.join(WORK, name + '.png'); bpy.ops.render.render(write_still=True)
    olive, moss, brown, tan = (0.082, 0.088, 0.04), (0.055, 0.064, 0.03), (0.105, 0.074, 0.044), (0.16, 0.126, 0.074)
    shoot('twig_green', lambda: twig([paint('a', olive), paint('b', moss), paint('c', olive, 0.7), paint('d', brown)], paint('w', (0.07, 0.05, 0.035)), 0.64, 9, 0.05, 3), 0.86)
    shoot('twig_dry', lambda: twig([paint('a', brown), paint('b', tan), paint('c', olive), paint('d', brown, 0.8)], paint('w', (0.085, 0.065, 0.05)), 0.64, 7, 0.046, 8), 0.86)
    shoot('reeds', lambda: grass([paint('a', (0.26, 0.2, 0.1), 0.3, 0.5, 4), paint('b', (0.19, 0.15, 0.07), 0.3, 0.5, 4), paint('c', (0.115, 0.115, 0.045), 0.3, 0.5, 4)], 210, 1.42, 0.0065, 5, 0.62, 0.45), 1.5)
    shoot('turf', lambda: grass([paint('a', (0.23, 0.18, 0.085), 0.3, 0.5, 9), paint('b', (0.15, 0.125, 0.055), 0.3, 0.5, 9), paint('c', (0.085, 0.095, 0.033), 0.3, 0.5, 9)], 230, 0.46, 0.003, 9, 0.24), 0.5)


def sky(W=2048, H=1024):
    """a low broken ceiling of cloud, seen from under it: noise on a flat layer, so it closes up towards the horizon"""
    rng = np.random.default_rng(4); T = 512
    def tile(beta): # noise that repeats, by its spectrum
        f = np.fft.fftfreq(T)[:, None] ** 2 + np.fft.fftfreq(T)[None] ** 2; f[0, 0] = 1
        z = np.fft.ifft2(np.fft.fft2(rng.normal(size=(T, T))) * f ** (-beta / 4)).real; z -= z.mean(); return z / z.std()
    def at(t, x, y):
        x, y = (x % 1) * T, (y % 1) * T; i, j = np.floor(x).astype(int), np.floor(y).astype(int); u, v = x - i, y - j; I, J = (i + 1) % T, (j + 1) % T; i %= T; j %= T
        return (t[i, j] * (1 - u) + t[I, j] * u) * (1 - v) + (t[i, J] * (1 - u) + t[I, J] * u) * v
    a, b, c = tile(3.1), tile(2.8), tile(2.4)
    phi = (np.arange(W) / W * 2 * np.pi)[None]; el = (np.pi / 2 - (np.arange(H) + 0.5) / H * np.pi)[:, None]; k = 1 / (np.maximum(np.sin(el), 0) + 0.09)
    X, Y = np.cos(phi) * np.cos(el) * k, np.sin(phi) * np.cos(el) * k
    wx, wy = at(b, X * 0.05 + 0.3, Y * 0.05) * 0.022, at(b, X * 0.05, Y * 0.05 + 0.6) * 0.022
    d = at(a, X * 0.055 + wx, Y * 0.055 + wy) + 0.42 * at(b, X * 0.17 + wx * 2, Y * 0.17 + wy * 2) + 0.16 * at(c, X * 0.5, Y * 0.5)
    e = at(a, X * 0.055 + wx + 0.012, Y * 0.055 + wy + 0.009) + 0.42 * at(b, X * 0.17 + wx * 2 + 0.02, Y * 0.17 + wy * 2 + 0.014) # towards the sun: its side is lighter
    fade = np.clip((np.sin(el) - 0.02) / 0.22, 0, 1); thick = 1 / (1 + np.exp(-1.7 * d)); lit = np.clip((d - e) * 0.55, -0.35, 0.5)
    v = 0.73 - 0.3 * (thick - 0.5) * (0.35 + 0.65 * fade) + 0.16 * lit * fade; v = v * fade + 0.69 * (1 - fade)
    rgb = np.stack([v * 0.985, v * 1.0, v * 1.02], -1); gap = np.clip((-d - 1.15) * 0.9, 0, 1)[..., None] * fade[..., None]; rgb = rgb * (1 - 0.55 * gap) + np.array([0.6, 0.68, 0.76]) * 0.55 * gap
    out = np.ones((H, W, 4), np.float32); out[..., :3] = np.clip(rgb, 0, 1); clear()
    im = bpy.data.images.new('sky', W, H); im.pixels.foreach_set(out[::-1].ravel()); im.filepath_raw = os.path.join(WORK, 'overcast.png'); im.file_format = 'PNG'; im.save()


# ------------------------------------------------------------------ shapes
CELL = {'green': (0, 0.5), 'dry': (0.5, 0.5), 'reeds': (0, 0), 'turf': (0.5, 0)} # where in foliage.png (v upwards)


def card(V, F, UV, C, foot, up, side, w, h, cell, shade, bend=0.0, flip=False, rows=2):
    u0, v0 = CELL[cell]; b = len(V); n = side.cross(up).normalized()
    for i in range(rows + 1):
        t = i / rows; p = foot + up * h * t + n * bend * t * t
        for s in (-1, 1):
            V.append(p + side * w * 0.5 * s); q = (s + 1) / 2; UV.append((u0 + (1 - q if flip else q) * 0.5, v0 + t * 0.496 + 0.002)); C.append(tuple(c * (0.62 + 0.38 * t) for c in shade))
        if i: k = b + i * 2; F.append((k - 2, k - 1, k + 1, k))


def bush(name, kind, seed, radius=1.3, tall=1.42, twigs=140):
    """twigs all round a few stems, dark inside; thick enough that nobody sees through. A dark core closes it"""
    R.seed(seed); V, F, UV, C = [], [], [], []; W, WF, WU, WC = [], [], [], []
    lobes = [(rr(0, math.tau), rr(0.2, 0.62) * radius, rr(0.72, 1.0)) for _ in range(6)]
    top = lambda x, y: max([tall * h * max(0, 1 - (math.hypot(x - math.cos(a) * d, y - math.sin(a) * d) / (radius * 0.82)) ** 2.6) for a, d, h in lobes])
    for a, d, h in lobes:
        for _ in range(3):
            e = Vector((math.cos(a) * d + rr(-0.3, 0.3), math.sin(a) * d + rr(-0.3, 0.3), tall * h * rr(0.6, 0.9))); f = Vector((e.x * 0.3 + rr(-0.12, 0.12), e.y * 0.3 + rr(-0.12, 0.12), -0.05)); m = f.lerp(e, 0.5) + Vector((rr(-0.1, 0.1), rr(-0.1, 0.1), 0.1))
            tube([f, m, e], [0.017, 0.012, 0.004], 3, W, WF, WU, WC, (0.4, 0.33, 0.27))
    k = 0
    while k < twigs:
        r = radius * 0.86 * math.sqrt(rr(0, 1)); a = rr(0, math.tau); x, y = math.cos(a) * r, math.sin(a) * r; h = top(x, y)
        if h < 0.14: continue
        k += 1; level = rr(0, 1) ** 0.62; z = max(0.0, h * level - 0.42); out = Vector((x, y, 0)).normalized() if r > 0.05 else Vector((1, 0, 0))
        up = (out * rr(0.1, 0.8) * (1.15 - 0.75 * level) + Vector((rr(-0.35, 0.35), rr(-0.35, 0.35), rr(0.55, 1.0)))).normalized()
        yaw = rr(0, math.pi); side = Vector((math.cos(yaw), math.sin(yaw), 0)); side = (side - up * side.dot(up)).normalized()
        deep = 0.42 + 0.58 * min(1, (z + 0.32) / max(h, 0.2)) * (0.55 + 0.45 * r / radius); t = rr(0.82, 1.12); s = rr(0.5, 0.72)
        card(V, F, UV, C, Vector((x, y, z)) - up * 0.06, up, side, s, s, 'dry' if rr(0, 1) < (0.75 if kind == 'dry' else 0.22) else 'green', (deep * t, deep * t * rr(0.94, 1.02), deep * t * 0.95), rr(-0.12, 0.12), rr(0, 1) < 0.5, 1)
    n, m = 12, 4; b = []; core = ([], []) # its inside: dark, a little smaller than what the leaves fill
    for j in range(m + 1):
        for i in range(n):
            a = i / n * math.tau; d = radius * 0.5 * (1 - (j / m) ** 2.2 * 0.8); x, y = math.cos(a) * d, math.sin(a) * d; core[0].append((x, y, min(j / m * tall * 0.62, max(0.02, top(x, y) * 0.78))))
            if j: p, q = (j - 1) * n + i, (j - 1) * n + (i + 1) % n; core[1].append((p, q, q + n, p + n))
    core[1].append(tuple(m * n + i for i in range(n)))
    return [make(name + '_leaf', V, F, UV, C, True), make(name + '_wood', W, WF, WU, WC, True), make(name + '_core', *core)]


def reeds(name, seed, radius=1.25, tall=1.4, n=30):
    R.seed(seed); V, F, UV, C = [], [], [], []
    for k in range(n):
        r = radius * 0.86 * math.sqrt((k + 0.5) / n); a = k * 2.39996 + rr(-0.3, 0.3); yaw = rr(0, math.pi); side = Vector((math.cos(yaw), math.sin(yaw), 0)); h = tall * rr(0.82, 1.06) * (1 - 0.22 * (r / radius) ** 3); t = rr(0.8, 1.1)
        card(V, F, UV, C, Vector((math.cos(a) * r, math.sin(a) * r, -0.03)), Vector((rr(-0.12, 0.12), rr(-0.12, 0.12), 1)).normalized(), side, h * 0.8, h, 'reeds', (t, t, t * 0.96), rr(-0.18, 0.18), rr(0, 1) < 0.5)
    return [make(name + '_leaf', V, F, UV, C, True)]


def turf(name, seed, n=3):
    R.seed(seed); V, F, UV, C = [], [], [], []
    for k in range(n):
        a = k / n * math.pi + rr(-0.3, 0.3); t = rr(0.85, 1.1); card(V, F, UV, C, Vector((rr(-0.08, 0.08), rr(-0.08, 0.08), -0.012)), Vector((rr(-0.2, 0.2), rr(-0.2, 0.2), 1)).normalized(), Vector((math.cos(a), math.sin(a), 0)), 0.52, 0.42, 'turf', (t, t, t), 0, rr(0, 1) < 0.5, 1)
    return [make(name + '_leaf', V, F, UV, C, True)]


def tree(name, seed, tall, broken, sides=8):
    """a tree a front has gone over: trunk with roots, broken limbs, no leaves"""
    R.seed(seed); V, F, UV, C = [], [], [], []
    def limb(p, d, l, r, depth):
        k = min(9, max(4, int(l / 0.8))) if depth == 0 else (4 if depth == 1 else 2); pts, rad = [p], []
        for i in range(k):
            d = (d + Vector((rr(-1, 1), rr(-1, 1), rr(-0.35, 0.75))) * (0.13 if depth == 0 else 0.24)).normalized(); pts.append(pts[-1] + d * l / k)
        snap = depth == 0 and broken or (depth == 1 and rr(0, 1) < 0.4)
        for i in range(k + 1): t = i / k; rad.append(r * ((1 - 0.55 * t) if snap else (1 - 0.93 * t)) * (1 + (0.95 * (1 - min(1, t * tall / 0.8)) ** 2 if depth == 0 else 0)) * (1 + rr(-0.07, 0.07)))
        s = rr(0.8, 1.05); tube(pts, rad, sides if depth == 0 else (4 if depth == 1 else 3), V, F, UV, C, (s, s * 0.97, s * 0.93))
        if snap: # splinters where it broke
            for _ in range(5): a = rr(0, math.tau); q = pts[-1] + Vector((math.cos(a), math.sin(a), 0)) * rad[-1] * 0.55; tube([q - d * 0.15, q + d * rr(0.15, 0.6) * min(1, r * 5)], [rad[-1] * 0.4, 0.004], 3, V, F, UV, C, (1.5, 1.3, 1.0))
        if depth < 3 and (depth < 2 or rr(0, 1) < 0.5):
            for i in range(int(k * (0.32 if depth == 0 else 0.25)), k + 1):
                for _ in range(1 if depth else R.choice((1, 1, 2))):
                    if rr(0, 1) > (0.82 if depth < 2 else 0.6): continue
                    a = rr(0, math.tau); e = Vector((math.cos(a), math.sin(a), rr(0.15, 0.9))); e = (e + d * 0.45).normalized()
                    limb(pts[i], e, l * (0.34 if depth == 0 else 0.45) * rr(0.55, 1.15) * (1.15 - 0.55 * i / k), rad[i] * rr(0.34, 0.55), depth + 1)
    limb(Vector((0, 0, -0.25)), Vector((rr(-0.12, 0.12), rr(-0.12, 0.12), 1)), tall, 0.034 * tall + 0.03, 0)
    for _ in range(5): a = rr(0, math.tau); d = Vector((math.cos(a), math.sin(a), 0)); tube([d * 0.1 + Vector((0, 0, 0.4)), d * 0.4 + Vector((0, 0, 0.08)), d * rr(0.7, 1.1) + Vector((0, 0, -0.12))], [0.1, 0.08, 0.03], 5, V, F, UV, C)
    return [make(name + '_bark', V, F, UV, C, True)]


def hull(bm_pts, bevel):
    bm = bmesh.new()
    for p in bm_pts: bm.verts.new(p)
    g = bmesh.ops.convex_hull(bm, input=bm.verts); bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context='VERTS')
    bmesh.ops.dissolve_limit(bm, angle_limit=0.3, verts=bm.verts, edges=bm.edges)
    if bevel: bmesh.ops.bevel(bm, geom=[e for e in bm.edges], offset=bevel, segments=1, affect='EDGES', clamp_overlap=True)
    bmesh.ops.triangulate(bm, faces=bm.faces); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.verts.index_update()
    out = [v.co.copy() for v in bm.verts], [tuple(v.index for v in f.verts) for f in bm.faces]; bm.free(); return out


def chunk(size, flat=0.7): # a lump broken out of a wall
    return hull([Vector((rr(-1, 1), rr(-1, 1), rr(-flat, flat))).normalized() * rr(0.7, 1) * size * 0.5 for _ in range(11 if size > 0.2 else 7)], size * 0.035 if size > 0.2 else 0)


def brick(whole): # 24 x 11.5 x 7 cm, mostly broken
    l = 0.24 if whole else rr(0.08, 0.17); a, b, c = l / 2, 0.0575, 0.035; e = 0 if whole else 0.035
    return hull([Vector((x * a + (rr(-e, e) if x > 0 else 0), y * b, z * c)) for x in (-1, 1) for y in (-1, 1) for z in (-1, 1)], 0.006 if whole else 0)


def shade(objs, samples=40, floor=0.3, distance=0.9):
    """the shade of the pieces on each other (Cycles) goes into their colours"""
    s = bpy.context.scene; s.cycles.samples = samples; s.world.light_settings.distance = distance
    ground = make('ground', [(-9, -9, 0), (9, -9, 0), (9, 9, 0), (-9, 9, 0)], [(0, 1, 2, 3)])
    for o in objs:
        me = o.data; tint = np.empty(len(me.vertices) * 4, np.float32); me.color_attributes['Color'].data.foreach_get('color', tint)
        b = me.color_attributes.new('Bake', 'FLOAT_COLOR', 'POINT'); me.color_attributes.active_color = b
        if not me.materials: me.materials.append(bpy.data.materials.new('x'))
        bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o
        bpy.ops.object.bake(type='AO', target='VERTEX_COLORS')
        ao = np.empty(len(me.vertices) * 4, np.float32); me.color_attributes['Bake'].data.foreach_get('color', ao); ao = ao.reshape(-1, 4); ao[:, :3] = floor + (1 - floor) * np.clip(ao[:, :3], 0, 1); ao[:, 3] = 1
        me.color_attributes['Color'].data.foreach_set('color', (tint.reshape(-1, 4) * ao).ravel()); me.color_attributes.remove(me.color_attributes['Bake']); me.color_attributes.active_color = me.color_attributes['Color']
    bpy.data.objects.remove(ground)


def swell(x, y, W, D, H, skirt, rough, seed):
    """height of a heap on a box W x D x H: full over the box, sliding down round it"""
    ex, ey = max(0, abs(x) - W / 2 + 0.3), max(0, abs(y) - D / 2 + 0.3); d = math.hypot(ex, ey) - 0.3; t = min(1, max(0, (skirt - d) / (skirt + 0.3))); t = t * t * (3 - 2 * t)
    n = noise.fractal(Vector((x * 1.1, y * 1.1, seed)), 0.9, 2.1, 5) * 0.5; r = 1 - abs(noise.noise(Vector((x * 2.7, y * 2.7, seed + 7)))) * 2
    return (H + 0.04) * t + rough * (n * 0.36 + r * 0.09) * t


def heap(name, W, D, H, skirt, rough, seed, step, colour, tile):
    nx, ny = int((W + 2 * skirt) / step), int((D + 2 * skirt) / step); V, F, UV, C = [], [], [], []
    for j in range(ny + 1):
        for i in range(nx + 1):
            x, y = -W / 2 - skirt + (W + 2 * skirt) * i / nx, -D / 2 - skirt + (D + 2 * skirt) * j / ny; edge = i in (0, nx) or j in (0, ny)
            V.append(Vector((x, y, -0.06 if edge else swell(x, y, W, D, H, skirt, rough, seed)))); UV.append((x / tile, y / tile)); C.append(colour)
            if i and j: a = (j - 1) * (nx + 1) + i - 1; F.append((a, a + 1, a + nx + 2, a + nx + 1))
    return make(name, V, F, UV, C, True)


def rubble(name, seed, W, D, H=1.1):
    """a fallen wall: broken bricks and lumps of concrete lying on each other, rafters in it"""
    R.seed(seed); core = heap(name + '_debris', W, D, H - 0.08, 0.7, 1.0, seed, 0.2, (0.8, 0.77, 0.73), 1.6); V, F, C = [], [], []
    def lay(g, x, y, sink, tint):
        z = swell(x, y, W, D, H - 0.08, 0.7, 1.0, seed); e = 0.08; n = Vector((swell(x - e, y, W, D, H - 0.08, 0.7, 1, seed) - swell(x + e, y, W, D, H - 0.08, 0.7, 1, seed), swell(x, y - e, W, D, H - 0.08, 0.7, 1, seed) - swell(x, y + e, W, D, H - 0.08, 0.7, 1, seed), 2 * e)).normalized()
        m = Matrix.Translation(Vector((x, y, max(0, z))) + n * sink) @ Vector((0, 0, 1)).rotation_difference((n + Vector((rr(-1, 1), rr(-1, 1), 0)) * 0.42).normalized()).to_matrix().to_4x4() @ Matrix.Rotation(rr(0, math.tau), 4, 'Z')
        b = len(V); V.extend(m @ v for v in g[0]); F.extend(tuple(b + i for i in f) for f in g[1]); C.extend([tint] * len(g[0]))
    spot = lambda s=0.45: (rr(-W / 2 - s, W / 2 + s), rr(-D / 2 - s, D / 2 + s))
    for _ in range(int(9 * W * D ** 0.5)): s = rr(0.2, 0.46); k = rr(0.55, 0.85); lay(chunk(s), *spot(0.25), s * 0.12, (k, k * 0.95, k * 0.87))
    lumps = (V, F, C); V, F, C = [], [], []
    for _ in range(int(52 * (W + 0.7) * (D + 0.7) / 2)): k = rr(0.42, 0.85); d = rr(0, 0.55); c = Vector((0.62, 0.36, 0.27)).lerp(Vector((0.62, 0.57, 0.5)), d) * k * 1.25; lay(brick(rr(0, 1) < 0.2), *spot(0.55), 0.025, tuple(c))
    for _ in range(int(20 * (W + 1))): s = rr(0.05, 0.13); k = rr(0.5, 0.85); lay(chunk(s, 0.9), *spot(0.7), s * 0.2, (k, k * 0.95, k * 0.88))
    pieces = make(name + '_rubble', V, F, None, C); big = make(name + '_chunk', lumps[0], lumps[1], None, lumps[2]) # (the big ones stop a shot, the small ones do not)
    V, F, UV, C = [], [], [], []
    for _ in range(6): # rafters and laths, burnt at one end
        x, y = spot(0.1); a = rr(0, math.tau); l = rr(0.6, 1.5); z = swell(x, y, W, D, H, 0.7, 1, seed); d = Vector((math.cos(a), math.sin(a), rr(0.02, 0.3))); w, h = R.choice(((0.05, 0.07), (0.035, 0.09), (0.02, 0.05))); side = d.cross(Vector((0, 0, 1))).normalized(); up = side.cross(d).normalized(); p = Vector((x, y, z - 0.03)); b = len(V)
        for t, k in ((-0.5, 0.75), (0.1, 0.65), (0.5, 0.16)):
            for i, (s, q) in enumerate(((-1, -1), (1, -1), (1, 1), (-1, 1))): V.append(p + d * l * t + side * w * s + up * h * q * (0.6 if t == 0.5 else 1)); UV.append((i * 0.12, l * t)); C.append((k, k * 0.95, k * 0.9))
        for i in (0, 4):
            for q in range(4): F.append((b + i + q, b + i + (q + 1) % 4, b + i + 4 + (q + 1) % 4, b + i + 4 + q))
        F += [(b + 3, b + 2, b + 1, b), (b + 8, b + 9, b + 10, b + 11)]
    wood = make(name + '_beam', V, F, UV, C); return [core, pieces, big, wood]


def mound(name, seed, W=5.0, D=2.4, H=1.1):
    """thrown-up earth, with clods and stones in it"""
    R.seed(seed); core = heap(name + '_earth', W, D, H - 0.02, 0.85, 1.0, seed, 0.17, (0.95, 0.95, 0.95), 2.4); V, F, C = [], [], []
    for _ in range(130):
        x, y = rr(-W / 2 - 0.8, W / 2 + 0.8), rr(-D / 2 - 0.8, D / 2 + 0.8); s = rr(0.05, 0.2) * (1 if R.random() < 0.8 else 1.5); g = chunk(s, 0.8); z = max(0, swell(x, y, W, D, H - 0.02, 0.85, 1.0, seed)); b = len(V); k = rr(0.6, 1); t = (k, k * 0.95, k * 0.88) if R.random() < 0.25 else (0.42 * k, 0.33 * k, 0.24 * k)
        V.extend(v + Vector((x, y, z + s * 0.05)) for v in g[0]); F.extend(tuple(b + i for i in f) for f in g[1]); C.extend([t] * len(g[0]))
    return [core, make(name + '_rubble', V, F, None, C)]


def sack(name, seed):
    """a filled sandbag, 1 x 1 x 1 (the page gives the size): pressed flat by those above, creased at the tied end"""
    bpy.ops.mesh.primitive_cube_add(size=1); o = bpy.context.object; o.name = name + '_sack'; bpy.ops.object.modifier_add(type='SUBSURF'); o.modifiers[0].levels = 3; bpy.ops.object.modifier_apply(modifier=o.modifiers[0].name); me = o.data
    for v in me.vertices:
        p = v.co; x, y, z = (math.copysign(min(1, abs(c) / 0.41) ** e * 0.5, c) for c, e in ((p.x, 0.6), (p.y, 0.72), (p.z, 0.72))); end = abs(x) * 2
        k = 1 - 0.3 * end ** 7; fold = noise.noise(Vector((x * 2.2, y * 7 + z * 5, seed))) * 0.05 * (0.4 + end ** 3) + noise.noise(Vector((x * 5, y * 5, z * 5 + seed * 3))) * 0.045
        v.co = Vector((x * (1 + 0.05 * math.sin(y * 9 + seed)), y * k * (1 + fold * 2), z * k * (1 + fold * 3) - 0.035 * (1 - end ** 2)))
    d = o.modifiers.new('d', 'DECIMATE'); d.ratio = 0.1; bpy.ops.object.modifier_apply(modifier='d')
    me = o.data; me.polygons.foreach_set('use_smooth', [True] * len(me.polygons)); a = me.color_attributes.new('Color', 'FLOAT_COLOR', 'POINT')
    for i, v in enumerate(me.vertices): l = 0.36 + 0.64 * min(1, max(0, 0.52 + 0.95 * v.co.z)) * (1 - 0.4 * (abs(v.co.x) * 2) ** 8); a.data[i].color = (l, l, l, 1)
    return [o]


def shapes():
    clear(); objs = []
    for i in range(3): objs += bush(f'bush{i}', 'dry' if i == 1 else 'green', 20 + i)
    for i in range(2): objs += reeds(f'reed{i}', 40 + i)
    for i in range(2): objs += turf(f'turf{i}', 50 + i)
    for i, (t, b) in enumerate(((8.5, False), (6.5, True), (10, False), (4.2, True), (7.5, False))): objs += tree(f'tree{i}', 60 + i, t, b)
    for i in range(2): objs += sack(f'sack{i}', 5 + i * 9)
    for o in list(bpy.context.scene.objects): o.hide_render = True
    for i in range(2):
        for made in (rubble(f'heap{i}', 80 + i, 4.0, 1.2), mound(f'mound{i}', 90 + i)):
            shade(made); objs += made
            for o in made: o.hide_render = True
    for o in objs: o.data.materials.clear(); o.data.name = o.name
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs: o.select_set(True); print('SHAPE', o.name, sum(len(p.vertices) - 2 for p in o.data.polygons), [round(v, 2) for v in o.dimensions])
    out = os.path.join(ROOT, 'public', 'models', 'deadfront', 'nature.glb')
    bpy.ops.export_scene.gltf(filepath=out, use_selection=True, export_format='GLB', export_materials='NONE', export_vertex_color='ACTIVE', export_all_vertex_colors=False, export_animations=False)
    print('GLB', os.path.getsize(out) // 1024, 'KB')


if 'sky' in WHAT: sky()
if 'leaves' in WHAT: leaves()
if 'shapes' in WHAT: shapes()
