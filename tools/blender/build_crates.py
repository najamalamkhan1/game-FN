"""Timber crates of every map, board by board, made in Blender, no downloads:
  blender -b --factory-startup -P tools/blender/build_crates.py
writes public/models/props/timber_crate.glb (1.6 m each way), timber_low.glb (1.6 x 1.6, 1.05 high), timber_long.glb (3 x 1.6, 1.1 high).
UVMap: which of the eight boards of crate_wood.webp (tools/crate_wood.py). Colour: the shade under the battens, and every board's own tone."""
import bpy, math, os, random
from mathutils import Vector, Matrix
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))


def crate(name, X, Y, Z, seed):
    bpy.ops.wm.read_factory_settings(use_empty=True); R = random.Random(seed); s = bpy.context.scene
    V, F, UV, C = [], [], [], []

    def board(c, l, w, t, along, up, lean=0.0, behind=0.0, tone=None):
        """a board: middle, length, width, thickness, which way it runs, which way its face looks"""
        a, n = Vector(along).normalized(), Vector(up).normalized(); b = n.cross(a); c = Vector(c)
        m = Matrix.Rotation(lean, 3, n); a, b = m @ a, m @ b; e = .005; k = R.randrange(8); off = R.uniform(0, max(0, 1 - l / 2.4)); flip = R.random() < .5
        L, W, T = l / 2, w / 2, t / 2; base = len(V); tone = R.uniform(.84, 1.06) if tone is None else tone
        # along the board: its end, and how far something nailed over it throws its shade
        xs = [(-L, .42 if behind else .8), (-L + behind + .03, .62), (-L + behind + .12, .9), (L - behind - .12, .9), (L - behind - .03, .62), (L, .42 if behind else .8)] if behind and l > 2 * behind + .3 else [(-L, .86), (L, .86)]
        for x, sh in xs:
            i = e if abs(x) == L else 0; x -= math.copysign(i, x)
            for y, z, k2 in ((-W, -T, .55), (-W, T - e, .6), (-W + e, T, 1), (W - e, T, 1), (W, T - e, .6), (W, -T, .55)): V.append(c + a * x + b * y + n * z); C.append(sh * k2 * tone)
        def uv(p):
            d = V[p] - c; u = (d.dot(a) / 2.4 + l / 4.8) + off; v = d.dot(b) / w + .5
            return ((1 - u) if flip else u, 1 - (k + .03 + .94 * min(1, max(0, v))) / 8)
        q = [(base + 6 * i + j, base + 6 * i + 6 + j, base + 6 * i + 7 + j, base + 6 * i + 1 + j) for i in range(len(xs) - 1) for j in range(5)]
        q += [tuple(base + j for j in range(6)), tuple(base + 6 * (len(xs) - 1) + j for j in range(5, -1, -1))]
        for f in q: F.append(f); UV.append([uv(p) for p in f])

    hx, hy, t, f = X / 2, Y / 2, .024, .034
    for axis in (0, 1):
        A, B = (hx, hy) if axis == 0 else (hy, hx)                            # a side: as long as 2 A, B from the middle
        P = (lambda u, d, z: (u, d, z)) if axis == 0 else (lambda u, d, z: (d, u, z)); run = P(1, 0, 0)
        for sgn in (1, -1):
            n = P(0, sgn, 0); z = .1; rows = round((Z - .13) / .155); w = (Z - .13) / rows
            for i in range(rows): board(P(0, sgn * (B - f - t / 2), z + w * (i + .5)), 2 * A - .07, w - R.uniform(.004, .013), t, run, n, R.uniform(-.004, .004), .1)
            y = sgn * (B - f / 2)
            for u in (-1, 1): board(P(u * (A - .065), y, Z / 2 + .03), Z - .07, .125, f, (0, 0, 1), n)
            for zz in (.155, Z - .09): board(P(0, y, zz), 2 * A - .262, .125, f, run, n)
            l = 2 * A - .262; h = Z - .375; bays = 2 if l > 2 else 1
            for k in range(bays):
                lb = l / bays; cx = -l / 2 + lb * (k + .5); d = math.atan2(h, lb) * (1 if (k + (sgn > 0)) % 2 else -1)
                board(P(cx, y + sgn * -.004, Z / 2 + .033), math.hypot(h, lb) - .1, .115, f - .004, run, n, d)
                if k: board(P(cx - lb / 2, y, Z / 2 + .033), h, .125, f, (0, 0, 1), n)
    top = round(2 * hy / .17); w = (2 * hy - .02) / top
    for i in range(top): board((0, -hy + .01 + w * (i + .5), Z - .012), 2 * hx - .02, w - R.uniform(.004, .014), .024, (1, 0, 0), (0, 0, 1), R.uniform(-.004, .004))
    for u in (-.36, .36): board((u * X, 0, .05), 2 * hy - .02, .12, .1, (0, 1, 0), (0, 0, 1))
    for u in (-1, 1): board((u * (hx - .06), 0, .05), 2 * hy - .02, .12, .1, (0, 1, 0), (0, 0, 1))
    me = bpy.data.meshes.new(name); me.from_pydata([tuple(v) for v in V], [], F); me.update(); l = me.uv_layers.new(name='UVMap')
    for p, u in zip(me.polygons, UV):
        for li, q in zip(p.loop_indices, u): l.data[li].uv = q
    ca = me.color_attributes.new('Color', 'FLOAT_COLOR', 'POINT')
    for i, c in enumerate(C): c *= .7 + .3 * min(1, V[i][2] / .25); ca.data[i].color = (c, c, c, 1)
    me.materials.append(bpy.data.materials.new('crate_timber')); s.collection.objects.link(bpy.data.objects.new(name, me))
    bpy.ops.export_scene.gltf(filepath=os.path.join(ROOT, 'public', 'models', 'props', name + '.glb'), export_format='GLB', export_animations=False, export_vertex_color='ACTIVE', export_all_vertex_colors=True)
    print(name, len(F), 'faces', os.path.getsize(os.path.join(ROOT, 'public', 'models', 'props', name + '.glb')) // 1024, 'KB')


crate('timber_crate', 1.6, 1.6, 1.7, 1); crate('timber_low', 1.6, 1.6, 1.05, 2); crate('timber_long', 3.0, 1.6, 1.1, 3)
