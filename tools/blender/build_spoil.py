"""Heaps of spoil for the factory's yard, made in Blender, no downloads:
  blender -b --factory-startup -P tools/blender/build_spoil.py
writes public/models/deadfront/rubble.glb (two piles of a broken house) and public/models/props/spoil.glb: three heaps, about 2 m across and 0.42 high (the map's rule: nothing decorative over 0.5 m).
heapN_earth: the soil; heapN_stone: lumps of concrete; heapN_brick. Colour: shade baked by Cycles, times the thing's own tone."""
import bpy, math, os, random
import numpy as np
from mathutils import Vector, Matrix, noise, Euler
from mathutils.bvhtree import BVHTree
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
bpy.ops.wm.read_factory_settings(use_empty=True); s = bpy.context.scene; R = random.Random(4)
s.render.engine = 'CYCLES'; s.cycles.device = 'CPU'; s.cycles.samples = 40; s.world = bpy.data.worlds.new('w'); s.world.light_settings.distance = .3; s.render.bake.target = 'VERTEX_COLORS'
mats = {k: bpy.data.materials.new('spoil_' + k) for k in ('earth', 'stone', 'brick')}


def put(name, V, F, kind, smooth):
    me = bpy.data.meshes.new(name); me.from_pydata(V, [], F); me.update(); me.materials.append(mats[kind]); me.polygons.foreach_set('use_smooth', [smooth] * len(F))
    u = me.uv_layers.new(name='UVMap')
    for p in me.polygons:
        n = p.normal; a = (1, 2) if abs(n.x) > max(abs(n.y), abs(n.z)) else (0, 2) if abs(n.y) > abs(n.z) else (0, 1)
        if smooth: a = (0, 1)
        for li in p.loop_indices: c = me.vertices[me.loops[li].vertex_index].co; u.data[li].uv = (c[a[0]] / 1.3, c[a[1]] / 1.3)
    me.color_attributes.new('Color', 'FLOAT_COLOR', 'POINT' if smooth else 'CORNER'); o = bpy.data.objects.new(name, me); s.collection.objects.link(o); return o


def lump(c, r, brick, V, F):
    """a broken lump: a block with its corners knocked about"""
    b = len(V); e = Euler((R.uniform(0, 6.3), R.uniform(0, 6.3), R.uniform(0, 6.3))).to_matrix(); d = (.115, .055, .037) if brick else (r * R.uniform(.8, 1.3), r * R.uniform(.6, 1), r * R.uniform(.35, .75))
    if brick: d = (d[0] * R.choice((1, .6, .45)), d[1], d[2])
    pts = []
    for i in range(3):
        for j in range(3):
            for k in range(2):
                p = Vector((i - 1, j - 1, k * 2 - 1)); q = p.length; p = Vector([p[t] * d[t] for t in range(3)]) * ((1.0 if q < 1.5 else .93) if brick else (1.15 if q < 1.2 else .86)); pts.append(c + e @ (p * R.uniform(.94 if brick else .8, 1.04 if brick else 1.14)))
    import bmesh
    bm = bmesh.new()
    for p in pts: bm.verts.new(p)
    g = bmesh.ops.convex_hull(bm, input=bm.verts); bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context='VERTS'); bm.verts.index_update(); bm.normal_update()
    V += [tuple(v.co) for v in bm.verts]; F += [tuple(b + v.index for v in f.verts) for f in bm.faces]; bm.free()


for h in range(3):
    off = Vector((h * 17.3, 4.1, 9.7)); n = 32; V, F = [], []
    fb = lambda x, y, k: noise.fractal(Vector((x * k, y * k, 0)) + off, .6, 2.1, 5)
    def height(x, y):
        a = math.atan2(y, x); r = math.hypot(x / 1.05, y / .88) / (1 + .2 * noise.noise(Vector((math.cos(a) * 1.3, math.sin(a) * 1.3, h * 5)))); t = max(0, 1 - r / .98)
        return .36 * (t ** 1.15) * (1 + .5 * fb(x, y, 1.7)) + (.035 * fb(x, y, 7) + .016 * fb(x, y, 21)) * min(1, t * 6) - .03 * (r > .95)
    for i in range(n + 1):
        for j in range(n + 1): x, y = (i / n * 2 - 1) * 1.15, (j / n * 2 - 1) * 1.05; V.append((x, y, height(x, y)))
    for i in range(n):
        for j in range(n):
            q = (i * (n + 1) + j, (i + 1) * (n + 1) + j, (i + 1) * (n + 1) + j + 1, i * (n + 1) + j + 1)
            if max(V[k][2] for k in q) > -.012: F.append(q)
    used = sorted({k for f in F for k in f}); at = {k: i for i, k in enumerate(used)}; V = [V[k] for k in used]; F = [tuple(at[k] for k in f) for f in F]
    objs = [put(f'heap{h}_earth', V, F, 'earth', True)]
    for kind, count in (('stone', 84), ('brick', 22)):
        v, f = [], []
        for _ in range(count):
            a, d = R.uniform(0, math.tau), R.uniform(0, 1) ** .6 * (1.0 if R.random() < .75 else 1.3); x, y = math.cos(a) * d, math.sin(a) * d * .88; r = .02 + .085 * R.random() ** 2.6
            z = max(0, height(x, y)); lump(Vector((x, y, min(z + r * .12, .4 - r))), r, kind == 'brick', v, f)
        objs.append(put(f'heap{h}_{kind}', v, f, kind, False))
    bpy.ops.mesh.primitive_plane_add(size=8); g = bpy.context.object
    for o in objs:
        bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o; bpy.ops.object.bake(type='AO')
        c = o.data.color_attributes['Color'].data; a = np.zeros(len(c) * 4); c.foreach_get('color', a); a = a.reshape(-1, 4); a[:, :3] = .25 + .75 * a[:, :3] ** 1.1
        if not o.name.endswith('earth'):
            tone = {}                                                           # every lump its own tone
            par = list(range(len(o.data.vertices)))
            def root(i):
                while par[i] != i: par[i] = par[par[i]]; i = par[i]
                return i
            for e in o.data.edges: par[root(e.vertices[0])] = root(e.vertices[1])
            for i, l in enumerate(o.data.loops): a[i, :3] *= tone.setdefault(root(l.vertex_index), R.uniform(.62, 1.1))
        c.foreach_set('color', a.reshape(-1))
    bpy.data.objects.remove(g); print('heap', h, sum(len(o.data.polygons) for o in objs), 'top', round(max(v.co.z for o in objs for v in o.data.vertices), 3))
    for o in objs: o.hide_render = True
for o in s.objects: o.hide_render = False
out = os.path.join(ROOT, 'public', 'models', 'props', 'spoil.glb')
bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', export_animations=False, export_vertex_color='ACTIVE', export_all_vertex_colors=True); print(os.path.getsize(out) // 1024, 'KB')

# ---- piles of a broken house for Dead Front, 4 x 1.2 m, 1.1 high (the box that stops a player): wall chunks, bricks and beams of every size, dust between them
bpy.ops.object.select_all(action='SELECT'); bpy.ops.object.delete()
for o in list(bpy.data.objects): bpy.data.objects.remove(o)
mats['beam'] = bpy.data.materials.new('spoil_beam')


def chunk(c, d, V, F, e=None):
    """a piece of wall, its edges broken"""
    import bmesh
    b = len(V); e = (e or Euler((R.uniform(-.5, .5), R.uniform(0, 6.3), R.uniform(-.5, .5)))).to_matrix(); bm = bmesh.new()
    for i in range(4):
        for j in range(4):
            for k in (-1, 1):
                if R.random() < .12: continue
                bm.verts.new(c + e @ Vector(((i / 1.5 - 1) * d[0] * R.uniform(.78, 1.06), (j / 1.5 - 1) * d[1] * R.uniform(.78, 1.06), k * d[2] * R.uniform(.85, 1.1))))
    bmesh.ops.convex_hull(bm, input=bm.verts); bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context='VERTS'); bm.verts.index_update(); bm.normal_update()
    V += [tuple(v.co) for v in bm.verts]; F += [tuple(b + v.index for v in f.verts) for f in bm.faces]; bm.free()


for h in range(2):
    off = Vector((h * 11.3 + 50, 2.2, 1.7)); top = lambda x, y: max(0, (1 - abs(x / 2.25) ** 2.4)) * max(0, 1 - abs(y / .82) ** 2.0) * (.62 + .55 * noise.noise(Vector((x * 1.1, y * 1.6, 0)) + off) + .2 * noise.noise(Vector((x * 3.1, y * 3.3, 4)) + off)) * 1.15
    n, V, F = (30, 12), [], []
    for i in range(n[0] + 1):
        for j in range(n[1] + 1): x, y = (i / n[0] * 2 - 1) * 2.5, (j / n[1] * 2 - 1) * 1.05; V.append((x, y, .8 * top(x, y) + .05 * noise.noise(Vector((x * 7, y * 7, 1)) + off) - .02))
    for i in range(n[0]):
        for j in range(n[1]): F.append((i * (n[1] + 1) + j, (i + 1) * (n[1] + 1) + j, (i + 1) * (n[1] + 1) + j + 1, i * (n[1] + 1) + j + 1))
    objs = [put(f'pile{h}_earth', V, [f for f in F if max(V[k][2] for k in f) > 0], 'earth', True)]
    spot = lambda far=1.0: (R.uniform(-2.2, 2.2) * far, R.gauss(0, .34) * far)
    v, f = [], []
    for k in range(26):                                                        # wall, in pieces one could not lift
        x, y = spot(.85); z = top(x, y); s_ = R.uniform(.14, .42); chunk(Vector((x, y, max(.06, z * R.uniform(.55, .95) - .04))), (s_, s_ * R.uniform(.5, .9), R.uniform(.06, .11)), v, f)
    for k in range(120):
        x, y = spot(1.12); r = .02 + .11 * R.random() ** 2.2; lump(Vector((x, y, max(r * .3, top(x, y) * R.uniform(.82, 1.0) + r * .1))), r, False, v, f)
    objs.append(put(f'pile{h}_stone', v, f, 'stone', False)); v, f = [], []
    for k in range(75): x, y = spot(1.18); lump(Vector((x, y, max(.02, top(x, y) * R.uniform(.85, 1.02) + .02))), .1, True, v, f)
    for k in range(5):                                                         # bricks still in their mortar
        x, y = spot(.8); e = Euler((R.uniform(-.6, .6), R.uniform(-.5, .5), R.uniform(0, 6.3))); M = e.to_matrix(); c = Vector((x, y, top(x, y) * .85 + .05))
        for a in range(3):
            for b in range(R.randint(2, 4)): chunk(c + M @ Vector(((b - 1.2) * .24 + (a % 2) * .12, 0, a * .08)), (.112, .055, .034), v, f, e)
    objs.append(put(f'pile{h}_brick', v, f, 'brick', False)); v, f = [], []
    for k in range(9):
        x, y = spot(.8); a, t, l = R.uniform(0, 6.3), R.uniform(-.1, .5), R.uniform(.5, 1.3); w = R.choice((.05, .06, .09)); chunk(Vector((x, y, top(x, y) * .8 + .1)), (l, w, w * .8), v, f, Euler((0, -t, a), 'XYZ'))
    objs.append(put(f'pile{h}_beam', v, f, 'beam', False))
    bpy.ops.mesh.primitive_plane_add(size=12); g = bpy.context.object
    for o in objs:
        for q in o.data.vertices: q.co.z = min(q.co.z, 1.12)
        bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o; bpy.ops.object.bake(type='AO'); c = o.data.color_attributes['Color'].data; a = np.zeros(len(c) * 4); c.foreach_get('color', a); a = a.reshape(-1, 4); a[:, :3] = .2 + .8 * a[:, :3]
        if not o.name.endswith('earth'):
            par = list(range(len(o.data.vertices))); tone = {}
            def root(i):
                while par[i] != i: par[i] = par[par[i]]; i = par[i]
                return i
            for e in o.data.edges: par[root(e.vertices[0])] = root(e.vertices[1])
            for i, l in enumerate(o.data.loops): a[i, :3] *= tone.setdefault(root(l.vertex_index), R.uniform(.6, 1.12))
        c.foreach_set('color', a.reshape(-1))
    bpy.data.objects.remove(g); print('pile', h, sum(len(o.data.polygons) for o in objs))
    for o in objs: o.hide_render = True
for o in s.objects: o.hide_render = False
out = os.path.join(ROOT, 'public', 'models', 'deadfront', 'rubble.glb')
bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', export_animations=False, export_vertex_color='ACTIVE', export_all_vertex_colors=True); print(os.path.getsize(out) // 1024, 'KB')
