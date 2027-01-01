# A family saloon of the eighties, as it stands in the factory's yard. Writes public/models/props/car.glb: one mesh per material, and each pane of
# glass a mesh of its own (glass_*, its picture coordinates 0..1), so that it can break (public/js/glass.js).
#   blender -b --factory-startup -P tools/blender/build_car.py
# Front towards +x, metres, standing on z = 0.
import bpy, bmesh, math, os
from mathutils import Vector, Matrix
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
bpy.ops.object.select_all(action='SELECT'); bpy.ops.object.delete()
S = bpy.context.scene; mats = {}; made = []
def mat(n):
    if n not in mats: mats[n] = bpy.data.materials.new('car_' + n)
    return mats[n]
def obj(name, V, F, m, smooth=40):
    me = bpy.data.meshes.new(name); me.from_pydata([tuple(v) for v in V], [], F); me.update(); o = bpy.data.objects.new(name, me); S.collection.objects.link(o); me.materials.append(mat(m))
    bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(me); bm.free(); o['m'] = m; o['a'] = smooth; made.append(o); return o
def box(m, x0, y0, z0, x1, y1, z1, b=0.0, seg=2, rot=None, at=None):
    V = [(x, y, z) for x in (x0, x1) for y in (y0, y1) for z in (z0, z1)]; F = [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)]
    o = obj('box', V, F, m)
    if b:
        d = o.modifiers.new('b', 'BEVEL'); d.width = b; d.segments = seg; d.limit_method = 'NONE'
    if rot: o.matrix_world = Matrix.Translation(at or (0, 0, 0)) @ rot
    return o
def sbox(m, x0, ya, yb, z0, x1, z1, b=0.0, seg=2): return box(m, x0, min(ya, yb), z0, x1, max(ya, yb), z1, b, seg)
def beam(m, a, b, w, h, up=(0, 0, 1), bev=0.008):
    a, b = Vector(a), Vector(b); d = (b - a).normalized(); s = d.cross(Vector(up)).normalized(); u = s.cross(d); V = []
    for p in (a, b):
        for i, j in ((-1, -1), (1, -1), (1, 1), (-1, 1)): V.append(p + s * i * w / 2 + u * j * h / 2)
    o = obj('beam', V, [(0, 1, 2, 3), (4, 7, 6, 5), (0, 4, 5, 1), (1, 5, 6, 2), (2, 6, 7, 3), (3, 7, 4, 0)], m); d = o.modifiers.new('b', 'BEVEL'); d.width = bev; d.segments = 2; return o
def lathe(m, prof, y, x, z, n=36, side=1): # profile: (radius, out), turned round the y axis
    V, F = [], []; k = len(prof)
    for i in range(n):
        a = i / n * 2 * math.pi
        for r, t in prof: V.append((x + math.cos(a) * r, y + side * t, z + math.sin(a) * r))
    for i in range(n):
        for j in range(k - 1): F.append((i * k + j, ((i + 1) % n) * k + j, ((i + 1) % n) * k + j + 1, i * k + j + 1))
    return obj('lathe', V, F, m, 35)
def grid(name, P, m, smooth=60): # rows of points
    n, k = len(P), len(P[0]); V = [p for r in P for p in r]; return obj(name, V, [(i * k + j, (i + 1) * k + j, (i + 1) * k + j + 1, i * k + j + 1) for i in range(n - 1) for j in range(k - 1)], m, smooth)
def lerp(pts, x):
    for (a, b), (c, d) in zip(pts, pts[1:]):
        if x <= c: t = (x - a) / (c - a); t = max(0, min(1, t)); return b + (d - b) * t
    return pts[-1][1]
ease = lambda pts, x: (lerp(pts, x - .05) + 2 * lerp(pts, x) + lerp(pts, x + .05)) / 4

# ---- the lower body: sections along the car
TOP = [(-2.24, .80), (-2.16, .885), (-1.5, .905), (.9, .915), (1.5, .875), (2.05, .80), (2.16, .76), (2.22, .69)]
WID = [(-2.24, .74), (-2.14, .815), (-1.7, .865), (-.6, .895), (.6, .895), (1.6, .865), (2.06, .81), (2.16, .77), (2.22, .70)]
LOW = [(-2.24, .40), (-2.1, .30), (-1.7, .235), (1.7, .235), (2.06, .28), (2.22, .38)]
xs = [-2.24, -2.2, -2.14, -2.06, -1.95, -1.8, -1.65, -1.5] + [-1.5 + .15 * i for i in range(1, 16)] + [.9, 1.05, 1.2, 1.35, 1.5, 1.65, 1.8, 1.93, 2.04, 2.11, 2.17, 2.22]
V, F = [], []
def section(x):
    t, w, l = ease(TOP, x), ease(WID, x), ease(LOW, x); h = t - l
    half = [(0, l), (w * .80, l), (w * .93, l + .02), (w * .972, l + .08), (w * .99, l + h * .32), (w * 1.0, l + h * .52), (w * 1.003, l + h * .655), (w * .992, l + h * .68), (w * .985, l + h * .80), (w * .965, t - .035), (w * .94, t - .010), (w * .90, t), (w * .6, t + .012), (w * .3, t + .018), (0, t + .02)]
    return [(x, y, z) for y, z in half] + [(x, -y, z) for y, z in reversed(half[1:-1])]
R = [section(x) for x in xs]; k = len(R[0])
for r in R: V += r
for i in range(len(R) - 1):
    for j in range(k): F.append((i * k + j, (i + 1) * k + j, (i + 1) * k + (j + 1) % k, i * k + (j + 1) % k))
F.append(tuple(range(k))); F.append(tuple((len(R) - 1) * k + j for j in range(k)))
body = obj('body', V, F, 'paint', 32)
WX = (1.33, -1.32); WR = .335
cut = []
def cutter(o): cut.append(o); made.remove(o)
for x in WX:
    for s in (-1, 1): cutter(lathe('black', [(0.0001, 0), (.385, 0), (.385, .6), (.0001, .6)], s * .56, x, WR + .005, 40, s))
g = .0055
for s in (-1, 1):
    y0, y1 = (s * .868, s * 1.0) if s > 0 else (s * 1.0, s * .868)
    for x in (.80, -.17): cutter(box('black', x - g, y0, .30, x + g, y1, 1.0))
    cutter(box('black', -1.02 - g, y0, .56, -1.02 + g, y1, 1.0)); cutter(box('black', -1.02, y0, .30, .80, y1, .30 + 2 * g))
    cutter(box('black', .93, s * .735 - g, .80, 2.3, s * .735 + g, 1.0)); cutter(box('black', -2.3, s * .74 - g, .80, -1.52, s * .74 + g, 1.0))
cutter(box('black', .93 - g, -.735, .89, .93 + g, .735, 1.0)); cutter(box('black', -1.52 - g, -.74, .885, -1.52 + g, .74, 1.0)); cutter(box('black', -2.3, -.74, .64 - g, -2.15, .74, .64 + g))
for o in cut:
    d = body.modifiers.new('c', 'BOOLEAN'); d.operation = 'DIFFERENCE'; d.object = o; d.solver = 'EXACT'
bpy.context.view_layer.update(); dg = bpy.context.evaluated_depsgraph_get(); me = bpy.data.meshes.new_from_object(body.evaluated_get(dg)); body.modifiers.clear(); body.data = me
for o in cut: bpy.data.objects.remove(o)
bm = bmesh.new(); bm.from_mesh(me) # open above the seats
bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.normal.z > .7 and -1.36 < f.calc_center_median().x < .76 and abs(f.calc_center_median().y) < .80 and f.calc_center_median().z > .85], context='FACES'); me.materials.clear(); me.materials.append(mat('paint')); [setattr(f, 'material_index', 0) for f in bm.faces]; bm.to_mesh(me); bm.free()
# inside of the wheel houses, lips of the arches
for x in WX:
    for s in (-1, 1):
        V = []; n = 20
        P = [[(x + math.cos(a) * r, s * y, WR + .005 + math.sin(a) * r) for r, y in ((.392, .893), (.403, .897), (.403, .885), (.386, .87))] for a in [math.radians(2 + 176 * i / n) for i in range(n + 1)]]; grid('lip', P, 'paint')
        P = [[(x + math.cos(a) * .384, s * y, WR + .005 + math.sin(a) * .384) for y in (.87, .5)] for a in [math.radians(-4 + 188 * i / n) for i in range(n + 1)]]; grid('house', P, 'black')
box('black', -1.9, -.62, .2, 1.9, .62, .26); box('black', -1.72, -.56, .24, -.92, .56, .78); box('black', .93, -.56, .24, 1.75, .56, .76)
# ---- the roof and its posts
B = .905; RZ = 1.365; fr = lambda y: 1 - .16 * (abs(y) / .8) ** 2
def wind(u, v, base, top, hb, ht, bulge): # a pane that bends: u -1..1 across, v 0..1 up
    hw = hb + (ht - hb) * v; x = base + (top - base) * v - bulge * u * u * (1 if base > 0 else -1); return (x, u * hw, B + .005 + (RZ - .03 - B) * v)
P = [[(x, y * ease([(-.98, .575), (-.8, .625), (.1, .625), (.3, .58)], x), 0) for y in (-1, -.985, -.94, -.8, -.5, 0, .5, .8, .94, .985, 1)] for x in (-.97, -.95, -.9, -.7, -.4, -.1, .1, .22, .27, .29)]
for r in P:
    for j, (x, y, z) in enumerate(r): r[j] = (x - .05 * (y / .62) ** 2 * (1 if x > 0 else -1), y, RZ + .018 - .03 * (y / .62) ** 4 - .05 * max(0, abs(x + .34) - .5) ** 1.6 * 2)
roof = grid('roof', P, 'paint', 50); d = roof.modifiers.new('s', 'SOLIDIFY'); d.thickness = .045; d.offset = -1 if roof.data.polygons[0].normal.z > 0 else 1
for s in (-1, 1):
    beam('paint', (.965, s * .792, B - .02), (.235, s * .605, RZ - .034), .062, .05); beam('paint', (-1.50, s * .775, B - .02), (-.925, s * .595, RZ - .036), .075, .11)
    beam('black', (-.17, s * .835, B - .01), (-.19, s * .637, RZ - .02), .03, .075, (1, 0, 0)); beam('paint', (-.98, s * .825, B - .01), (-.80, s * .633, RZ - .02), .03, .055, (1, 0, 0))
    beam('paint', (.25, s * .612, RZ - .03), (-.93, s * .607, RZ - .03), .04, .045); beam('black', (.90, s * .842, B + .004), (-1.42, s * .818, B + .004), .022, .02); beam('chrome', (.90, s * .853, B - .006), (-1.42, s * .829, B - .006), .008, .012, bev=.002)
    C = [(-1.46, .80), (-.98, .828), (-.79, .632), (-.90, .605)]; z = (B, B, RZ - .025, RZ - .025); obj('quarter', [(x, s * (y - .004), q) for (x, y), q in zip(C, z)] + [(x, s * (y - .03), q) for (x, y), q in zip(C, z)], [(0, 1, 2, 3), (7, 6, 5, 4), (0, 4, 5, 1), (1, 5, 6, 2), (2, 6, 7, 3), (3, 7, 4, 0)], 'paint')
def pane(name, P, uv):
    o = grid(name, P, 'glass', 80); o['glass'] = name; l = o.data.uv_layers.new(name='UVMap'); k = len(P[0]); n = len(P)
    for q in o.data.loops: l.data[q.index].uv = (q.vertex_index % k / (k - 1), q.vertex_index // k / (n - 1))
    return o
us = [-1 + i / 5 for i in range(11)]
pane('glass_wind', [[wind(u, v / 5, .945, .225, .775, .585, .07) for u in us] for v in range(6)], 0); pane('glass_rear', [[wind(u, v / 5, -1.50, -.94, .745, .575, .06) for u in us] for v in range(6)], 0)
for s, n in ((1, 'l'), (-1, 'r')):
    for nm, x0, x1, X0, X1 in (('f', .895, -.14, .205, -.165), ('b', -.20, -.965, -.215, -.80)):
        pane(f'glass_{n}{nm}', [[(x0 + (x1 - x0) * u / 4 + ((X0 + (X1 - X0) * u / 4) - (x0 + (x1 - x0) * u / 4)) * v / 4, s * (.832 + (.624 - .832) * v / 4 + .008 * math.sin(v / 4 * 3.14)), B + .005 + (RZ - .035 - B) * v / 4) for u in range(5)] for v in range(5)], 0)
for base, top, hb, ht, bu in ((.958, .215, .79, .60, .07), (-1.515, -.93, .755, .59, .06)): # rubber round both screens
    for v in (0, 1):
        for a, b in zip(us, us[1:]): beam('black', wind(a, v, base, top, hb, ht, bu), wind(b, v, base, top, hb, ht, bu), .028, .018, bev=.003)
    for u in (-1, 1): beam('black', wind(u * .985, 0, base, top, hb, ht, bu), wind(u * .985, 1, base, top, hb, ht, bu), .026, .02, bev=.003)
# ---- inside
box('inside', -1.45, -.78, .28, .9, .78, .34); box('inside', -1.5, -.79, .34, -1.38, .79, .88)
for s in (-1, 1): box('inside', -1.4, s * .80 - .02, .34, .86, s * .80 + .02, .90)
dash = obj('dash', [(x, y, z) for y in (-.79, .79) for x, z in ((.95, .55), (.95, .90), (.72, .915), (.52, .86), (.50, .72), (.62, .55))], [(0, 1, 2, 3, 4, 5), (11, 10, 9, 8, 7, 6)] + [(i, (i + 1) % 6, 6 + (i + 1) % 6, 6 + i) for i in range(6)], 'inside'); d = dash.modifiers.new('b', 'BEVEL'); d.width = .02; d.segments = 2
for s in (-1, 1):
    box('seat', -.30, s * .38 - .25, .40, .25, s * .38 + .25, .56, .05, 3); T = Matrix.Translation((-.33, s * .38, .53)) @ Matrix.Rotation(math.radians(-14), 4, 'Y'); box('seat', -.06, -.245, 0, .07, .245, .56, .05, 3, T); box('seat', -.05, -.13, .58, .05, .13, .76, .035, 3, T); beam('chrome', T @ Vector((0, -.07, .55)), T @ Vector((0, -.07, .62)), .012, .012); beam('chrome', T @ Vector((0, .07, .55)), T @ Vector((0, .07, .62)), .012, .012)
box('seat', -1.2, -.68, .40, -.72, .68, .56, .05, 3); box('seat', -.07, -.68, 0, .07, .68, .52, .05, 3, Matrix.Translation((-1.22, 0, .52)) @ Matrix.Rotation(math.radians(-18), 4, 'Y')); box('inside', -1.48, -.74, .875, -1.22, .74, .895)
C = Matrix.Translation((.40, .38, .84)) @ Matrix.Rotation(math.radians(-62), 4, 'Y'); n = 28; P = [[C @ Vector(((.185 + .014 * math.cos(b)) * math.cos(a), (.185 + .014 * math.cos(b)) * math.sin(a), .014 * math.sin(b))) for b in [j * math.pi / 3 for j in range(7)]] for a in [i * 2 * math.pi / n for i in range(n + 1)]]; grid('wheel', P, 'inside')
for a in (.3, 2.84, 4.71): beam('inside', C @ Vector((0, 0, -.02)), C @ Vector((.18 * math.cos(a), .18 * math.sin(a), 0)), .03, .012)
beam('inside', C @ Vector((0, 0, -.01)), (.6, .38, .72), .05, .05); box('inside', -.05, -.10, .34, .55, .10, .52, .02); beam('chrome', (.28, 0, .5), (.25, 0, .66), .012, .012); box('inside', .24, -.02, .65, .27, .02, .70, .012)
# ---- front
box('black', 2.10, -.72, .50, 2.222, .72, .69, .012); box('chrome', 2.205, -.46, .665, 2.236, .46, .682, .004); box('chrome', 2.205, -.46, .508, 2.236, .46, .525, .004)
for i in range(7): box('chrome', 2.21, -.45, .538 + i * .0185, 2.232, .45, .544 + i * .0185, .001, 1)
box('chrome', 2.21, -.012, .52, 2.24, .012, .675, .003)
for s in (-1, 1):
    a, b = sorted((s * .47, s * .695)); box('chrome', 2.20, a, .51, 2.23, b, .68, .006); box('lamp', 2.21, a + .012, .522, 2.243, b - .012, .668, .012, 3); a, b = sorted((s * .70, s * .755)); box('amber', 2.11, a, .515, 2.215, b, .675, .008)
for x0, x1, z0, z1, sg in ((2.14, 2.33, .345, .475, 1), (-2.34, -2.15, .375, .505, -1)): # bumpers, drawn round the corners
    for m, h0, h1, out in (('black', z0, z1, 0), ('chrome', z0 + .05, z0 + .078, .008)):
        P = []; pts = [(-.9, -.36), (-.895, -.12), (-.86, -.035), (-.78, 0), (-.4, .012), (0, .016), (.4, .012), (.78, 0), (.86, -.035), (.895, -.12), (.9, -.36)]; f = max(x0, x1) if sg > 0 else min(x0, x1)
        ring = [(-.07, 0), (0, .0), (0, .0), (-.07, 0)]
        for y, back in pts:
            X = f + sg * (back - .016 + out); Y = y * (1 + (out / .9 if abs(y) > .8 else 0)); P.append([(X - sg * .06 if abs(y) < .8 else X, Y if abs(y) < .8 else Y * .93, h0), (X - sg * .012, Y * .995, h0 + .004), (X, Y, h0 + .018 if m == 'black' else h0 + .004), (X, Y, h1 - .018 if m == 'black' else h1 - .004), (X - sg * .012, Y * .995, h1 - .004), (X - sg * .06 if abs(y) < .8 else X, Y if abs(y) < .8 else Y * .93, h1)])
        grid('bumper', P, m, 50)
box('black', 2.02, -.60, .27, 2.17, .60, .36, .01)
# ---- back
for s in (-1, 1):
    a, b = sorted((s * .40, s * .755)); box('black', -2.25, a, .545, -2.10, b, .735, .01); a2, b2 = sorted((s * .53, s * .745)); box('red', -2.266, a2, .558, -2.12, b2, .722, .01, 3); a3, b3 = sorted((s * .415, s * .52)); box('lamp', -2.264, a3, .558, -2.12, b3, .635, .008); box('amber', -2.264, a3, .645, -2.12, b3, .722, .008)
    for i in range(5): box('black', -2.270, a2, .583 + i * .027, -2.2, b2, .586 + i * .027)
def plate(x, z, sg):
    box('plate', x - .004, -.26, z - .056, x + .004, .26, z + .056, .004); c = bpy.data.curves.new('t', 'FONT'); c.body = 'LKD 4827'; c.size = .105; c.align_x = 'CENTER'; c.align_y = 'CENTER'; c.extrude = .0012; c.resolution_u = 2; o = bpy.data.objects.new('t', c); S.collection.objects.link(o); o.rotation_euler = (math.pi / 2, 0, math.pi / 2 if sg > 0 else -math.pi / 2); o.location = (x + sg * .0052, 0, z); bpy.context.view_layer.update(); me = bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get())); q = bpy.data.objects.new('txt', me); q.matrix_world = o.matrix_world; S.collection.objects.link(q); me.materials.clear(); me.materials.append(mat('black')); q['m'] = 'black'; q['a'] = 30; made.append(q); bpy.data.objects.remove(o)
plate(2.338, .405, 1); plate(-2.252, .635, -1); beam('chrome', (-2.36, -.45, .27), (-1.9, -.45, .27), .04, .04, bev=.012)
# ---- things on it
for s in (-1, 1):
    for x in (-.02, -.90): sbox('chrome', x - .075, s * .886, s * .912, .775, x + .075, .80, .006); 
    for x in (-.02, -.90): sbox('black', x - .065, s * .88, s * .893, .755, x + .065, .815, .004)
    sbox('black', .62, s * .90, s * 1.055, .935, .72, 1.055, .025, 3); beam('black', (.70, s * .83, .93), (.68, s * .92, .965), .05, .03); sbox('mirror', .612, s * .915, s * 1.04, .95, .622, 1.04, .003)
    sbox('black', -.98, s * .893, s * .906, .505, .78, .545, .005); sbox('black', -.98, s * .9, s * .909, .5, -.2, .55, .004); sbox('black', 1.74, s * .84, s * .872, .505, 2.05, .545, .005)
for y0, y1 in ((.05, -.5), (.62, .07)): beam('black', (.965, y0, .925), (.80 - .03, y1 if False else y0 - .48, 1.005), .012, .01, bev=.002); beam('black', (.99, y0, .915), (.90, y0 - .22, .963), .014, .012, bev=.002)
beam('chrome', (1.02, -.70, .90), (.86, -.72, 1.34), .005, .005, bev=.001); box('black', .97, -.68, .905, 1.06, .68, .922, .004)
# ---- wheels
for i, x in enumerate(WX):
    for s in (-1, 1):
        y = s * .70; lathe('rubber', [(.205, 0), (.21, -.012), (.225, .006), (.255, .018), (.292, .016), (.318, .004), (.329, -.012), (.333, -.03), (.334, -.155), (.318, -.185), (.255, -.195), (.205, -.18)], y + s * .175, x, WR - .004, 44, s)
        lathe('steel', [(.208, -.004), (.204, .006), (.196, .002), (.190, -.02), (.178, -.034), (.15, -.03), (.12, -.014), (.085, -.006), (.062, -.006), (.056, .012), (.03, .018), (.0005, .018)], y + s * .175, x, WR - .004, 40, s); lathe('black', [(.20, -.06), (.0005, -.06)], y + s * .175, x, WR - .004, 24, s)
        for q in range(10): a = q * math.pi / 5; lathe('black', [(.0005, .001), (.013, .001), (.015, -.006)], y + s * .175 - s * .0285, x + math.cos(a) * .163, WR - .004 + math.sin(a) * .163, 10, s)
        for q in range(4): a = q * math.pi / 2 + .4; lathe('chrome', [(.0005, .008), (.009, .008), (.010, -.006)], y + s * .175 - s * .010, x + math.cos(a) * .086, WR - .004 + math.sin(a) * .086, 6, s)
# ---- together: one mesh a material; shade where it is hemmed in goes into the colours
bpy.context.view_layer.update(); dg = bpy.context.evaluated_depsgraph_get(); groups = {}
for o in made:
    me = bpy.data.meshes.new_from_object(o.evaluated_get(dg)); me.transform(o.matrix_world); q = bpy.data.objects.new(o.get('glass') or o['m'], me); S.collection.objects.link(q); me.materials.clear(); me.materials.append(mat(o['m'])); me.polygons.foreach_set('use_smooth', [True] * len(me.polygons)); me.set_sharp_from_angle(angle=math.radians(o['a'])); groups.setdefault(o.get('glass') or o['m'], []).append(q)
for o in made: bpy.data.objects.remove(o)
final = []
for n, L in groups.items():
    bpy.ops.object.select_all(action='DESELECT'); [q.select_set(True) for q in L]; bpy.context.view_layer.objects.active = L[0]
    if len(L) > 1: bpy.ops.object.join()
    L[0].name = n; L[0].data.name = n; final.append(L[0])
S.render.engine = 'CYCLES'; S.cycles.samples = 24; S.cycles.use_denoising = False; S.world = S.world or bpy.data.worlds.new('w'); S.world.light_settings.distance = .6
bpy.ops.mesh.primitive_plane_add(size=20); floor = bpy.context.object
S.render.bake.target = 'VERTEX_COLORS'
for o in final:
    if n.startswith('glass') and False: continue
    o.hide_render = o.name.startswith('glass')
for o in final:
    if o.name.startswith('glass'): continue
    o.data.color_attributes.new('Color', 'FLOAT_COLOR', 'CORNER'); bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o; bpy.ops.object.bake(type='AO')
for o in final: o.hide_render = False
bpy.data.objects.remove(floor); print('CAR', {o.name: len(o.data.polygons) for o in final})
out = os.path.join(ROOT, 'public', 'models', 'props', 'car.glb'); bpy.ops.object.select_all(action='SELECT')
bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', export_animations=False, export_vertex_color='ACTIVE', export_all_vertex_colors=True); print(os.path.getsize(out) // 1024, 'KB')
