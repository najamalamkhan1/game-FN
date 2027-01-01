"""What people left in the houses and the bunker of Dead Front, made in Blender, no downloads:
  blender -b --factory-startup -P tools/blender/build_furniture.py      -> public/models/deadfront/furniture.glb
One object per kind and material, <kind>_<wood|iron|cloth|tin>; its back stands on y = 0 and looks to +y (the game: to +z), middle at x = 0.
Sizes are those of FURNITURE in shared/deadfront.js. Wood: UV on crate_wood.webp. Colour: shade and each piece's own tone."""
import bpy, math, os, random
from mathutils import Vector, Matrix
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..')); R = random.Random(8)
bpy.ops.wm.read_factory_settings(use_empty=True); mats = {k: bpy.data.materials.new('f_' + k) for k in ('wood', 'iron', 'cloth', 'tin')}


class Kind:
    def __init__(s, name): s.name, s.parts = name, {}

    def part(s, m): return s.parts.setdefault(m, ([], [], [], []))

    def solid(s, m, corners, faces, uvs, tone):
        V, F, UV, C = s.part(m); b = len(V); V += [tuple(c) for c in corners]; F += [tuple(b + i for i in f) for f in faces]; UV += uvs
        for c in corners: C.append(tone * (.55 + .45 * min(1, max(0, c[2]) / .35)))

    def box(s, m, x0, y0, z0, x1, y1, z1, turn=None, tone=None):
        """a board or plate; turn: (angle, axis, point)"""
        c = [Vector(p) for p in ((x0, y0, z0), (x1, y0, z0), (x1, y1, z0), (x0, y1, z0), (x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1))]
        d = (x1 - x0, y1 - y0, z1 - z0); long = d.index(max(d)); row = R.randrange(8); off = R.uniform(0, .5); faces = [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]; uvs = []
        for f in faces:
            ax = [i for i in range(3) if max(c[k][i] for k in f) - min(c[k][i] for k in f) > 1e-6]
            if len(ax) < 2: ax = [0, 1]
            a = long if long in ax else ax[0]; b = [i for i in ax if i != a][0]; wide = d[b] > .3
            uvs.append([(c[k][a] / 2.4 + off, (c[k][b] / 1.2 + row / 8) if wide else (row + .08 + .84 * (c[k][b] - (x0, y0, z0)[b]) / max(d[b], .001)) / 8) for k in f])
        if turn: M = Matrix.Translation(turn[2]) @ Matrix.Rotation(turn[0], 4, turn[1]) @ Matrix.Translation(-Vector(turn[2])); c = [M @ p for p in c]
        s.solid(m, c, faces, uvs, tone or R.uniform(.78, 1.05))

    def rod(s, m, a, b, r, n=8, tone=None, r2=None):
        a, b = Vector(a), Vector(b); d = (b - a).normalized(); u = d.cross(Vector((0, 0, 1)) if abs(d.z) < .9 else Vector((0, 1, 0))).normalized(); w = d.cross(u); r2 = r if r2 is None else r2
        c = [a + (u * math.cos(t * math.tau / n) + w * math.sin(t * math.tau / n)) * r for t in range(n)] + [b + (u * math.cos(t * math.tau / n) + w * math.sin(t * math.tau / n)) * r2 for t in range(n)]
        f = [((i + 1) % n, i, n + i, n + (i + 1) % n) for i in range(n)] + [tuple(range(n)), tuple(range(2 * n - 1, n - 1, -1))]; L = (b - a).length
        s.solid(m, c, f, [[(i / n * r * 6.28, 0), ((i + 1) / n * r * 6.28, 0), ((i + 1) / n * r * 6.28, L), (i / n * r * 6.28, L)] for i in range(n)] + [[(.1, .1)] * n] * 2, tone or R.uniform(.8, 1.05))

    def done(s):
        for m, (V, F, UV, C) in s.parts.items():
            me = bpy.data.meshes.new(f'{s.name}_{m}'); me.from_pydata(V, [], F); me.update(); me.materials.append(mats[m]); l = me.uv_layers.new(name='UVMap')
            for p, u in zip(me.polygons, UV):
                for li, q in zip(p.loop_indices, u): l.data[li].uv = q
            a = me.color_attributes.new('Color', 'FLOAT_COLOR', 'POINT')
            for i, c in enumerate(C): a.data[i].color = (c, c, c, 1)
            bpy.context.scene.collection.objects.link(bpy.data.objects.new(me.name, me))
        print(s.name, sum(len(p[1]) for p in s.parts.values()), 'faces')


def legs(k, m, w, d, h, t=.06, y=0):
    for x in (-w / 2 + .05, w / 2 - .05 - t):
        for yy in (y + .05, y + d - .05 - t): k.box(m, x, yy, 0, x + t, yy + t, h)


k = Kind('table')
for i in range(5): k.box('wood', -.75, .01 + i * .157, .725, .75, .157 + i * .157, .76)
legs(k, 'wood', 1.5, .8, .725, .07); k.box('wood', -.66, .07, .6, .66, .1, .72); k.box('wood', -.66, .7, .6, .66, .73, .72)
k.rod('tin', (-.3, .3, .76), (-.3, .3, .86), .045, 10); k.rod('tin', (.1, .5, .76), (.1, .5, .775), .12, 14); k.rod('tin', (.42, .28, .76), (.42, .28, 1.0), .04, 9, .5, .016); k.done()
k = Kind('chair')
for i in range(3): k.box('wood', -.21, .05 + i * .135, .43, .21, .18 + i * .135, .455)
legs(k, 'wood', .46, .5, .43, .04)
for x in (-.21, .17): k.box('wood', x, .03, .43, x + .04, .07, .92)
for z in (.58, .72, .84): k.box('wood', -.19, .035, z, .19, .055, z + .07)
k.done()
k = Kind('bed')
for x in (-.95, .92):
    h = .95 if x < 0 else .7
    for y in (.04, .86): k.rod('iron', (x, y, 0), (x, y, h), .018)
    k.rod('iron', (x, .04, h), (x, .86, h), .018); k.rod('iron', (x, .04, .38), (x, .86, .38), .014)
    for i in range(1, 7): k.rod('iron', (x, .04 + i * .117, .38), (x, .04 + i * .117, h), .008, 5)
for y in (.05, .85): k.box('iron', -.95, y - .015, .34, .93, y + .015, .38)
n = 9                                                           # a mattress that sags, torn and stained
for i in range(n):
    a, b = -.92 + i * 1.82 / n, -.92 + (i + 1) * 1.82 / n; sag = lambda x: -.05 * math.cos(x * 1.6) + R.uniform(-.008, .008); za, zb = sag(a), sag(b); c = [(a, .08, .37 + za), (b, .08, .37 + zb), (b, .82, .37 + zb), (a, .82, .37 + za), (a, .1, .5 + za), (b, .1, .5 + zb), (b, .8, .5 + zb), (a, .8, .5 + za)]
    k.solid('cloth', [Vector(p) for p in c], [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)], [[(c[q][0] * .8, c[q][1] * .8 + c[q][2]) for q in f] for f in [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]], R.uniform(.8, 1))
k.box('cloth', -.86, .2, .47, -.5, .72, .58, (.12, 'Y', (-.7, .4, .5))); k.box('cloth', .1, .3, .46, .9, .93, .5, (.25, 'X', (.5, .85, .48)), .6); k.done()
k = Kind('stove')
k.box('iron', -.27, .06, .16, .27, .56, .82, None, .8); k.box('iron', -.31, .02, .82, .31, .6, .86, None, .95); k.box('iron', -.17, .555, .3, .17, .585, .58, None, .65); k.rod('iron', (.12, .6, .4), (.12, .6, .48), .012)
for x in (-.24, .19):
    for y in (.09, .48): k.box('iron', x, y, 0, x + .05, y + .05, .16)
for x in (-.13, .13): k.rod('iron', (x, .36, .86), (x, .36, .872), .09, 14, .6)
k.rod('tin', (0, .15, .86), (0, .15, 2.55), .065, 12, .75); k.rod('tin', (0, .15, 2.55), (0, -.12, 2.72), .065, 12, .7)
for z in (1.35, 2.0): k.rod('tin', (0, .15, z), (0, .15, z + .03), .074, 12, .6)
k.rod('tin', (.13, .34, .87), (.13, .34, 1.02), .1, 12, .85); k.done()
k = Kind('cupboard'); W = .55
k.box('wood', -W, 0, .06, -W + .03, .48, 1.95); k.box('wood', W - .03, 0, .06, W, .48, 1.95); k.box('wood', -W, 0, .06, W, .02, 1.95); k.box('wood', -W - .03, -.0, 1.95, W + .03, .5, 1.99); k.box('wood', -W, 0, .06, W, .48, .1); k.box('wood', -W + .02, 0, 0, W - .02, .44, .06)
for z in (.55, 1.0, 1.45): k.box('wood', -W + .03, .02, z, W - .03, .45, z + .025)
for a, b, hinge, ang in ((-W + .03, -.005, -W + .03, 0), (.005, W - .03, W - .03, 1.15)):       # one door shut, one hangs open
    t = (ang, 'Z', (hinge, .47, 0)) if ang else None
    k.box('wood', a, .46, .11, b, .485, 1.94, t); k.box('wood', a + .07, .485, .2, b - .07, .495, .95, t); k.box('wood', a + .07, .485, 1.05, b - .07, .495, 1.85, t)
for i in range(7): x = -.45 + i * .14 + R.uniform(-.03, .03); k.rod('tin', (x, .25, 1.025), (x, .25, 1.025 + R.uniform(.08, .2)), R.uniform(.03, .05), 9)
k.done()
k = Kind('shelf')
for x in (-.6, .57): k.box('wood', x, 0, 0, x + .03, .32, 1.8)
for i, z in enumerate((.15, .6, 1.05, 1.5)): k.box('wood', -.57, .01, z, .57, .31, z + .025, (.14, 'Y', (-.57, .1, z)) if i == 2 else None)
for z in (.175, .625, 1.525):
    for i in range(6):
        x = -.48 + i * .18 + R.uniform(-.04, .04); h = R.uniform(.1, .26)
        if R.random() < .5: k.box('cloth' if R.random() < .4 else 'wood', x, .06, z, x + R.uniform(.05, .14), .26, z + h)
        else: k.rod('tin', (x, .16, z), (x, .16, z + h), R.uniform(.03, .06), 9)
k.done()
k = Kind('dresser')
k.box('wood', -.55, 0, .08, .55, .46, .86); k.box('wood', -.58, 0, .86, .58, .5, .9); legs(k, 'wood', 1.06, .44, .08, .06)
for i, z in enumerate((.12, .38, .62)): o = .16 if i == 1 else 0; k.box('wood', -.51, .44 + o, z, .51, .475 + o, z + .21); [k.rod('tin', (x, .475 + o, z + .1), (x, .5 + o, z + .1), .018) for x in (-.28, .28)]
k.rod('tin', (-.3, .25, .9), (-.3, .25, 1.12), .07, 10, .8, .04); k.done()
k = Kind('locker')
for i in range(3):
    a = -.525 + i * .35; k.box('iron', a, 0, .05, a + .35, .46, 1.85, None, .9); t = (.9 if i == 1 else 0, 'Z', (a + .01, .47, 0)); k.box('iron', a + .01, .46, .08, a + .34, .48, 1.82, t if i == 1 else None, 1)
    for z in (1.55, 1.6, 1.65, .25, .3): k.box('iron', a + .09, .48, z, a + .26, .486, z + .015, t if i == 1 else None, .3)
k.done()
k = Kind('bunk')
for x in (-.97, .97):
    for y in (.03, .85): k.rod('iron', (x, y, 0), (x, y, 1.7), .022)
    for z in (.32, .75, 1.25, 1.66): k.rod('iron', (x, .03, z), (x, .85, z), .014)
for z in (.36, 1.3):
    for y in (.04, .84): k.box('iron', -.97, y - .015, z, .97, y + .015, z + .045)
    k.box('cloth', -.94, .07, z + .03, .94, .81, z + .15); k.box('cloth', -.9, .15, z + .15, -.52, .73, z + .24, (.1, 'Y', (-.7, .4, z + .15))); k.box('cloth', 0, .05, z + .145, .92, .84, z + .185, (.04, 'X', (0, .4, z + .15)), .55)
k.done()
k = Kind('radio')
k.box('iron', -.6, 0, 0, .6, .56, .72, None, .8); k.box('wood', -.62, 0, .72, .62, .6, .76)
for x0, z0, x1, z1 in ((-.56, .78, -.02, 1.22), (.02, .78, .56, 1.1), (-.56, 1.24, .1, 1.66), (.14, 1.12, .56, 1.66)):
    k.box('iron', x0, .04, z0, x1, .42, z1, None, R.uniform(.75, 1)); k.box('tin', x0 + .03, .42, z0 + .03, x1 - .03, .43, z1 - .03, None, .45)
    for i in range(5): x = x0 + .07 + i * (x1 - x0 - .14) / 4; k.rod('tin', (x, .43, z0 + .09), (x, .455, z0 + .09), .018, 10, .9)
    for x in (x0 + .13, x1 - .13): k.rod('tin', (x, .43, z1 - .13), (x, .445, z1 - .13), .055, 14, 1.5)
k.rod('iron', (.5, .2, 1.66), (.5, .2, 2.5), .006, 5); k.done()
k = Kind('desk')
k.box('iron', -.8, 0, .74, .8, .78, .78, None, 1); [k.box('iron', x, .05, .04, x + .42, .72, .74, None, .85) for x in (-.78, .36)]
for x in (-.76, .38):
    for z in (.08, .3, .52): k.box('iron', x, .72, z, x + .38, .735, z + .19, None, 1); k.box('tin', x + .13, .735, z + .12, x + .25, .75, z + .135)
k.box('cloth', -.2, .2, .78, .2, .5, .787, (.15, 'Z', (0, .3, .78)), 1.5); k.box('cloth', .3, .3, .78, .5, .58, .8, (-.2, 'Z', (.4, .4, .78)), 1.3); k.box('iron', -.65, .1, .78, -.4, .35, .9, None, .5); k.rod('tin', (.62, .2, .78), (.62, .2, 1.1), .01); k.rod('tin', (.62, .2, 1.08), (.55, .32, 1.2), .02, 10, .7, .09); k.done()
k = Kind('filing')
k.box('iron', -.24, 0, .02, .24, .6, 1.35, None, .9)
for i, z in enumerate((.05, .37, .69, 1.01)): o = .22 if i == 2 else 0; k.box('iron', -.22, .6 + o - (.3 if o else 0), z, .22, .62 + o, z + .29, None, 1); k.box('tin', -.06, .62 + o, z + .19, .06, .64 + o, z + .21)
k.done()
out = os.path.join(ROOT, 'public', 'models', 'deadfront', 'furniture.glb'); bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', export_animations=False, export_vertex_color='ACTIVE', export_all_vertex_colors=True); print(os.path.getsize(out) // 1024, 'KB')
