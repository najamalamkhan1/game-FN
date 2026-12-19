"""Map v2, phase 5: the hall's shell (the eight 'warehouse' boxes), visual only.

  blender -b --python tools/blender/build_mapv2_hall.py -- <kit_dir> <out_raw.glb> <kitwork_dir>

kit_dir: Poly Haven downloads (_tex/concrete_wall_003, security_light). kitwork_dir: cladding_{diff,nor,arm}.jpg,
the corrugated sheet cut from Poly Haven's rollershutter_door maps (CC0).

The hall's interior (machinery, roof trusses, floor) stays hall.glb; only its walls are rebuilt:
painted steel cladding over a concrete plinth, steel columns, a strip of clerestory glazing on the
long walls, fascia, a framed doorway with a rolled-up shutter at each end, gutters, downpipes and
floodlights. Each wall is one object that exactly fills its collision box (columns and trims stand
at most 4 cm proud, within the validator's tolerance).
"""
import os, sys, math
import bpy
sys.path.insert(0, os.path.dirname(__file__))
import mapv2_lib as M

argv = sys.argv[sys.argv.index('--') + 1:]
KIT, OUT, WORK = argv[0], argv[1], argv[2]
bpy.ops.wm.read_factory_settings(use_empty=True)
data = M.load()

clad = [os.path.join(WORK, f'cladding_{k}.jpg') for k in ('diff', 'nor', 'arm')]
conc = [os.path.join(KIT, '_tex', f'concrete_wall_003_{k}.jpg') for k in ('diff', 'nor', 'arm')]
CLAD_HI = M.pbr('hall_cladding_light', *clad, tint=(0.74, 0.76, 0.77, 1), vcol=True)
CLAD_LO = M.pbr('hall_cladding_dark', *clad, tint=(0.33, 0.35, 0.36, 1), vcol=True)
CLAD_IN = M.pbr('hall_cladding_inside', *clad, tint=(0.82, 0.83, 0.82, 1), vcol=True)
PLINTH = M.pbr('hall_plinth', *conc, tint=(0.6, 0.6, 0.6, 1), vcol=True)
STEEL = M.flat('hall_steel', (0.12, 0.13, 0.14), 0.55, 0.7)
FASCIA = M.flat('hall_fascia', (0.2, 0.22, 0.24), 0.5, 0.6)
YELLOW = M.flat('hall_hazard_yellow', (0.75, 0.56, 0.1), 0.65)
BLACK = M.flat('hall_hazard_black', (0.03, 0.03, 0.03), 0.7)
GLASS = M.flat('hall_glass', (0.22, 0.27, 0.31), 0.12, 0.0)
SKY = M.flat('hall_glass_lit', (0.62, 0.68, 0.72), 0.3, 0.0)  # seen from inside: daylight through the glazing
b = SKY.node_tree.nodes['Principled BSDF']
b.inputs['Emission Color'].default_value = (0.62, 0.68, 0.72, 1); b.inputs['Emission Strength'].default_value = 0.9


def h(i, j):
    n = (i * 374761393 + j * 668265263) & 0xffffffff
    n = ((n ^ (n >> 13)) * 1274126177) & 0xffffffff
    return (n & 0xffff) / 0xffff


def grime(p):
    """dirt rising from the ground, rain streaks running down from the windows and fascia"""
    x, y, z = p
    a = x + z
    streak = h(int(math.floor(a / 0.35)), 7)
    k = 1.0 - 0.32 * max(0.0, 1.4 - y) / 1.4
    if streak > 0.72: k -= 0.18 * (streak - 0.72) / 0.28 * min(1.0, max(0.0, (6.0 - y) / 3.0))
    return (k, k * 0.99, k * 0.97)


MATS = {'hi': (CLAD_HI, 4.0, 2.0), 'lo': (CLAD_LO, 4.0, 2.0), 'in': (CLAD_IN, 4.0, 2.0), 'plinth': (PLINTH, 2.5, 2.5),
        'steel': (STEEL, 1, 1), 'fascia': (FASCIA, 1, 1), 'yellow': (YELLOW, 1, 1), 'black': (BLACK, 1, 1),
        'glass': (GLASS, 1, 1), 'sky': (SKY, 1, 1)}
PROUD = 0.04
WIN = (5.3, 6.5)       # clerestory strip on the long walls
LOW = 2.6              # dark lower cladding up to here (outside)
PL = 0.6               # concrete plinth


def face_strips(B, key_of, axis, s, plane, a0, a1, y0, y1, step=1.0, ystep=0.5):
    """A wall face on plane axis=plane (axis 'x' or 'z'), outward sign s, spanning a0..a1 along the
    other horizontal axis and y0..y1, split into small quads so the grime colour has detail."""
    n = (s, 0, 0) if axis == 'x' else (0, 0, s)
    P = (lambda a, y: (plane, y, a)) if axis == 'x' else (lambda a, y: (a, y, plane))
    na = max(1, round((a1 - a0) / step)); ys = [y0]
    while ys[-1] < y1 - 1e-6: ys.append(min(y1, ys[-1] + ystep))
    for i in range(na):
        u0, u1 = a0 + (a1 - a0) * i / na, a0 + (a1 - a0) * (i + 1) / na
        for j in range(len(ys) - 1):
            key = key_of((u0 + u1) / 2, (ys[j] + ys[j + 1]) / 2)
            if key: B.quad(key, [P(u0, ys[j]), P(u1, ys[j]), P(u1, ys[j + 1]), P(u0, ys[j + 1])], n)


def wall(i):
    bx = data['boxes'][i]
    (x0, y0, z0), (x1, y1, z1) = bx['min'], bx['max']
    long_x = (x1 - x0) < (z1 - z0)       # long walls run along z (their faces look along x)
    B = M.Builder(f'hall_wall_{i}', MATS, colour=grime)
    if long_x:
        axis, lo_a, hi_a = 'x', z0, z1
        outer_s = -1 if x0 < 26 else 1
        planes = {outer_s: (x0 if outer_s < 0 else x1), -outer_s: (x1 if outer_s < 0 else x0)}
    else:
        axis, lo_a, hi_a = 'z', x0, x1
        outer_s = -1 if z0 < 0 else 1
        planes = {outer_s: (z0 if outer_s < 0 else z1), -outer_s: (z1 if outer_s < 0 else z0)}
    has_win = long_x
    for s, plane in planes.items():
        outside = s == outer_s
        top = y1 - 0.35

        def key_of(a, y, outside=outside):
            if y < PL and y0 == 0: return 'plinth'
            if y > top: return 'fascia'
            if has_win and WIN[0] < y < WIN[1]: return 'glass' if outside else 'sky'
            if outside: return 'lo' if y < LOW else 'hi'
            return 'in'
        cuts = sorted({y0, top, y1} | ({PL} if y0 == 0 else set()) | ({LOW} if outside and y0 < LOW < top else set())
                      | (set(WIN) if has_win else set()))
        for ya, yb in zip(cuts, cuts[1:]):
            if yb - ya > 1e-6: face_strips(B, key_of, axis, s, plane, lo_a, hi_a, ya, yb)
        # columns and window mullions stand a little proud of the face
        pp = plane + s * PROUD
        def bar(key, a0, a1, ya, yb):
            if axis == 'x':
                lo, hi = (min(plane, pp), ya, a0), (max(plane, pp), yb, a1)
                B.box(key, lo, hi, 'yYzZ' + ('x' if s < 0 else 'X'))
            else:
                lo, hi = (a0, ya, min(plane, pp)), (a1, yb, max(plane, pp))
                B.box(key, lo, hi, 'xXyY' + ('z' if s < 0 else 'Z'))
        if long_x:
            n = 8
            for k in range(n + 1):
                a = lo_a + (hi_a - lo_a) * k / n
                a0, a1 = max(lo_a, a - 0.15), min(hi_a, a + 0.15)
                bar('steel', a0, a1, PL if y0 == 0 else y0, top)
            for k in range(int((hi_a - lo_a) / 1.0)):  # glazing bars
                a = lo_a + 0.5 + k * 1.0
                bar('steel', a - 0.025, a + 0.025, WIN[0], WIN[1])
            for ya in WIN: bar('steel', lo_a, hi_a, ya - 0.04, ya + 0.04)
        else:
            for a in (lo_a, hi_a):  # corner and jamb columns
                bar('steel', max(lo_a, a - 0.15), min(hi_a, a + 0.15), PL if y0 == 0 else y0, top)
            if y0 > 0 and outside:  # rolled-up shutter housing over the doorway
                bar('fascia', lo_a + 0.1, hi_a - 0.1, y0, y0 + 0.75)
    # tops and the small end faces
    B.box('fascia', (x0, y1 - 0.001, z0), (x1, y1, z1), 'Y')
    if long_x:
        B.box('fascia', (x0, y0, z0), (x1, y1, z1), 'zZ')
    else:
        for s, a in ((-1, x0), (1, x1)):
            jamb = y0 == 0 and ((s > 0 and abs(a - 22.8) < 0.01) or (s < 0 and abs(a - 29.2) < 0.01))
            if jamb:  # doorway jamb: hazard stripes up to 1.8 m, then steel
                for k in range(9):
                    B.box('yellow' if k % 2 == 0 else 'black', (x0, k * 0.2, z0), (x1, (k + 1) * 0.2, z1), 'X' if s > 0 else 'x')
                B.box('steel', (x0, 1.8, z0), (x1, y1, z1), 'X' if s > 0 else 'x')
            else:
                B.box('fascia', (x0, y0, z0), (x1, y1, z1), 'x' if s < 0 else 'X')
        if y0 > 0:  # lintel underside: shutter bottom rail with hazard stripes
            for k in range(int((x1 - x0) / 0.4)):
                B.box('yellow' if k % 2 == 0 else 'black', (x0 + k * 0.4, y0, z0), (min(x1, x0 + (k + 1) * 0.4), y0 + 0.001, z1), 'y')
    ob = B.build()
    return M.tag(ob, i, 'exact')


walls = [b['i'] for b in M.boxes_of(data, 'warehouse')]
assert len(walls) == 8, walls
for i in walls: wall(i)

# ---------------------------------------------------------------- decor: gutters, downpipes, floodlights
D = {'steel': (FASCIA, 1, 1)}
for s, xo in ((-1, 18.85), (1, 33.15)):
    g = M.Builder(f'hall_gutter_{s}', D)
    g.box('steel', (xo + (s < 0 and -0.16 or 0), 7.72, -17.0), (xo + (s > 0 and 0.16 or 0), 7.86, 17.0))
    M.decor(g.build())
    for z in (-16.6, -5.6, 5.6, 16.6):
        p = M.Builder(f'hall_downpipe_{s}_{z}', D)
        x = xo + s * 0.08
        p.box('steel', (x - 0.05, 0.05, z - 0.05), (x + 0.05, 7.72, z + 0.05))
        p.box('steel', (x - 0.05, 0.0, z - 0.05), (x + s * 0.2, 0.12, z + 0.05))
        M.decor(p.build())
light = M.import_template(os.path.join(KIT, 'security_light', 'security_light.gltf'), decimate_to=900)
for s in (-1, 1):
    M.decor(M.place(light, f'hall_flood_{s}', (26, 5.75, s * 17.125), (0, 0, s)))
    for x in (21.0, 31.0):
        M.decor(M.place(light, f'hall_flood_{s}_{x}', (x, 6.9, s * 17.125), (0, 0, s)))

objs = [o for o in bpy.context.scene.objects if o.type == 'MESH']
tris = sum(len(p.vertices) - 2 for o in objs for p in o.data.polygons)
M.export(OUT)
print(f'HALL objects={len(objs)} tris={tris} -> {OUT}')
