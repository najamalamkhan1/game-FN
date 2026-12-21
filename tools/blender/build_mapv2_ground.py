"""Map v2, phase 2: ground and perimeter wall.

  blender -b --python tools/blender/build_mapv2_ground.py -- <kit_dir> <out_raw.glb>

kit_dir: Poly Haven downloads (see tools/blender/fetch_kit.ps1): _tex/ asphalt_02, concrete_pavement,
concrete_wall_003; modular_factory_facade (brick); rollershutter_door; security_light.

Collision is never changed: every surface is tagged with the paving/boundary boxes it draws
(checked by tools/mapv2/validate.mjs). Everything else is decor.
"""
import os, sys, math, random
import bpy
sys.path.insert(0, os.path.dirname(__file__))
import mapv2_lib as M

argv = sys.argv[sys.argv.index('--') + 1:]
KIT, OUT = argv[0], argv[1]
bpy.ops.wm.read_factory_settings(use_empty=True)
data = M.load()
random.seed(7)


def tex(name):
    """Poly Haven texture set: _tex/<name>_{diff,nor,arm}.jpg"""
    d = os.path.join(KIT, '_tex')
    return [os.path.join(d, f'{name}_{k}.jpg') for k in ('diff', 'nor', 'arm')]


def kit_tex(model, name):
    d = os.path.join(KIT, model, 'textures')
    return [os.path.join(d, f'{name}_{k}_1k.jpg') for k in ('diff', 'nor_gl', 'arm')]


# ---------------------------------------------------------------- materials
ASPHALT = M.pbr('v2_asphalt', *tex('asphalt_02'), tint=(0.86, 0.86, 0.86, 1), vcol=True)
SLABS = M.pbr('v2_slabs', *tex('concrete_pavement'), tint=(0.68, 0.67, 0.64, 1), vcol=True)
FLOOR = M.pbr('v2_hall_floor', *tex('concrete_wall_003'), tint=(0.15, 0.148, 0.142, 1), vcol=True)  # old poured slab, no pavers
BRICK = M.pbr('v2_brick', *kit_tex('modular_factory_facade', 'modular_factory_facade_brick'), tint=(0.8, 0.78, 0.76, 1))
CONCRETE = M.pbr('v2_wall_concrete', *tex('concrete_wall_003'), tint=(0.78, 0.76, 0.72, 1))
COPING = M.pbr('v2_coping', *tex('concrete_wall_003'), tint=(0.6, 0.59, 0.57, 1))
SHUT = kit_tex('rollershutter_door', 'rollershutter_door')
SHUTTER = M.pbr('v2_gate', *SHUT)
SHUTTER_G = M.pbr('v2_gate_graffiti', SHUT[0].replace('door_diff', 'door_graffiti_diff'), SHUT[1], SHUT[2])
STEEL = M.flat('v2_steel', (0.16, 0.165, 0.17), 0.55, 0.8)
WHITE = M.flat('v2_paint_white', (0.72, 0.71, 0.67), 0.75)
YELLOW = M.flat('v2_paint_yellow', (0.74, 0.55, 0.12), 0.7)
GRATE = M.flat('v2_grate', (0.05, 0.05, 0.05), 0.5, 0.6)


# ---------------------------------------------------------------- ground (one surface per paving slab)
def h(ix, iz, seed):
    n = (ix * 374761393 + iz * 668265263 + seed * 2147483647) & 0xffffffff
    n = ((n ^ (n >> 13)) * 1274126177) & 0xffffffff
    return (n & 0xffff) / 0xffff


def vnoise(x, z, s, seed):
    x, z = x / s, z / s; ix, iz = math.floor(x), math.floor(z); fx, fz = x - ix, z - iz
    fx, fz = fx * fx * (3 - 2 * fx), fz * fz * (3 - 2 * fz)
    a, b = h(ix, iz, seed), h(ix + 1, iz, seed); c, d = h(ix, iz + 1, seed), h(ix + 1, iz + 1, seed)
    return (a + (b - a) * fx) + ((c + (d - c) * fx) - (a + (b - a) * fx)) * fz


# oil and dirt where vehicles stand and people walk
STAINS = [(33, 29, 2.2, .35), (33, -29, 2.2, .35), (33, 23, 1.6, .25), (33, -23, 1.6, .25), (10, -9, 2.4, .32),
          (10, -13, 1.4, .3), (-28, 33, 1.5, .3), (-10, -29, 1.5, .3), (36, -16, 1.5, .3), (-14, 5, 2.5, .25),
          (-35, 23, 2.5, .25), (16, -8, 2.5, .25), (37, 20, 2.5, .25), (26, 19, 3, .2), (26, -19, 3, .2),
          (6, 34, 2.5, .18), (6, -34, 2.5, .18), (2, 8, 1.2, .3), (-12, -14, 1.0, .3), (22, 3, 1.2, .25)]


def ground_colour(p):
    x, _, z = p
    v = 0.92 + 0.16 * vnoise(x, z, 7.0, 1) + 0.08 * vnoise(x, z, 2.3, 2) - 0.06
    d = 45.7 - max(abs(x), abs(z))
    if d < 2.0: v *= 0.7 + 0.3 * max(d, 0) / 2.0  # grime along the foot of the wall
    for sx, sz, r, s in STAINS:
        v *= 1 - s * math.exp(-((x - sx) ** 2 + (z - sz) ** 2) / (r * r))
    return (v, v * 0.985, v * 0.96)


def slab_zone(x, z):
    """Concrete slabs: apron along the wall, round the metro stairwells, inside the hall, over the tunnel."""
    if max(abs(x), abs(z)) > 42.5: return True
    if 2.5 < x < 9.5 and 20 < abs(z) < 37: return True
    if 19 < x < 33 and abs(z) < 17.5: return True
    if 4 <= x <= 8: return True
    return False


ground_mats = {'asphalt': (ASPHALT, 3.5, 3.5), 'slabs': (SLABS, 2.4, 2.4), 'floor': (FLOOR, 3.0, 3.0)}


def in_hall(x, z):
    return 19.35 < x < 32.65 and abs(z) < 17
for k, b in enumerate(M.boxes_of(data, 'paving')):
    (x0, _, z0), (x1, y1, z1) = b['min'], b['max']
    xs = sorted({x0, x1, *range(math.ceil(x0), math.floor(x1) + 1)}); zs = sorted({z0, z1, *range(math.ceil(z0), math.floor(z1) + 1)})
    B = M.Builder(f'ground_{k}', ground_mats, colour=ground_colour)
    for i in range(len(xs) - 1):
        for j in range(len(zs) - 1):
            a, c, e, f = xs[i], xs[i + 1], zs[j], zs[j + 1]
            if c - a < 1e-4 or f - e < 1e-4: continue
            mx, mz = (a + c) / 2, (e + f) / 2
            key = 'floor' if in_hall(mx, mz) else 'slabs' if slab_zone(mx, mz) else 'asphalt'
            B.quad(key, [(a, y1, f), (c, y1, f), (c, y1, e), (a, y1, e)], (0, 1, 0))
    M.tag(B.build(), b['i'], fit='top')


# ---------------------------------------------------------------- perimeter wall
light = M.import_template(os.path.join(KIT, 'security_light', 'security_light.gltf'), decimate_to=900)
wire = M.Builder('razor_wire', {'steel': (STEEL, 1, 1)})
paint = M.Builder('markings', {'white': (WHITE, 1, 1), 'yellow': (YELLOW, 1, 1), 'grate': (GRATE, 1, 1)})
wall_mats = {'brick': (BRICK, 2.8, 2.8), 'concrete': (CONCRETE, 3, 3), 'coping': (COPING, 3, 3),
             'steel': (STEEL, 1, 1), 'gate': (SHUTTER, 1.25, 4.2), 'door': (SHUTTER_G, 1.2, 2.4)}

T_IN, BODY_IN, PLINTH, BODY_TOP, TOP = 0.3, 0.22, 0.4, 4.7, 5.0
# cut-outs per wall, keyed by (axis the wall runs along, side): (u0, u1, kind)
# the two pedestrian doors (south x -30, north x 20) were removed on 2026-12-21 at the user's request: plain wall there now
CUTS = {('z', 1): [(-5.0, 5.0, 'gate')]}

for b in M.boxes_of(data, 'boundary'):
    (bx0, _, bz0), (bx1, _, bz1) = b['min'], b['max']
    along = 'z' if bx1 - bx0 < 1 else 'x'
    c = (bx0 + bx1) / 2 if along == 'z' else (bz0 + bz1) / 2
    s = 1 if c > 0 else -1
    U0, U1 = (bz0, bz1) if along == 'z' else (bx0, bx1)
    top = TOP if along == 'z' else TOP - 0.002  # corner caps overlap: keep them off the same plane

    def P(u, n, y):  # wall-local (u along, n inward from the centre line, y up) -> game
        return (c - s * n, y, u) if along == 'z' else (u, y, c - s * n)

    def gbox(B, key, u0, u1, n0, n1, y0, y1, faces='xXyYzZ'):
        a, q = P(u0, n0, y0), P(u1, n1, y1)
        B.box(key, tuple(map(min, a, q)), tuple(map(max, a, q)), faces)

    inward = (-s, 0, 0) if along == 'z' else (0, 0, -s)
    W = M.Builder(f'wall_{along}{"+" if s > 0 else "-"}', wall_mats)
    cuts = CUTS.get((along, s), [])
    # spans between cut-outs
    edges = [U0] + [v for cu in cuts for v in cu[:2]] + [U1]
    spans = [(edges[i], edges[i + 1]) for i in range(0, len(edges), 2)]
    for u0, u1 in spans:
        gbox(W, 'concrete', u0, u1, -T_IN, T_IN, 0, PLINTH, 'xXYzZ')
        gbox(W, 'brick', u0, u1, -T_IN, BODY_IN, PLINTH, BODY_TOP, 'xXzZ')
    for u0, u1, kind in cuts:
        if kind == 'gate':
            for a, q in ((u0 - 0.3, u0), (u1, u1 + 0.3)):
                gbox(W, 'steel', a, q, -T_IN, T_IN, 0, BODY_TOP, 'xXzZ')
            gbox(W, 'concrete', u0 - 0.3, u1 + 0.3, -T_IN, T_IN, 4.2, BODY_TOP, 'xXyzZ')
            for n, nn in ((0.03, (1)), (-0.03, (-1))):
                pts = [P(u0, n, 0.0), P(u1, n, 0.0), P(u1, n, 4.2), P(u0, n, 4.2)]
                W.quad('gate', pts, tuple(nn * v for v in inward), uv=[(0, 0), ((u1 - u0) / 1.25, 0), ((u1 - u0) / 1.25, 1), (0, 1)])
            gbox(W, 'steel', u0, u1, -0.08, 0.08, 0.0, 0.12, 'xXYzZ')  # ground rail
        else:  # pedestrian door, brick over it, panel set back into the wall
            gbox(W, 'concrete', u0, u1, -T_IN, T_IN, 0, PLINTH, 'xXYzZ')
            gbox(W, 'brick', u0, u1, -T_IN, BODY_IN, 2.8, BODY_TOP, ('xX' if along == 'z' else 'zZ') + 'y')  # both wall faces (was xX on every wall: a slot over the north and south doors)
            for n, nn in ((0.02, 1), (-0.02, -1)):
                pts = [P(u0, n, PLINTH), P(u1, n, PLINTH), P(u1, n, 2.8), P(u0, n, 2.8)]
                W.quad('door', pts, tuple(nn * v for v in inward), uv=[(0, 0), (1, 0), (1, 1), (0, 1)])
    # pilasters on the yard side every 6 m, kept clear of cut-outs
    for u in range(-42, 43, 6):
        if any(cu0 - 0.8 < u < cu1 + 0.8 for cu0, cu1, _ in cuts): continue
        gbox(W, 'brick', u - 0.25, u + 0.25, BODY_IN, T_IN, PLINTH, BODY_TOP, 'xXzZ')
    gbox(W, 'coping', U0, U1, -T_IN, T_IN, BODY_TOP, top, 'xXyYzZ')
    M.tag(W.build(), b['i'], fit='exact')

    # razor wire on outward-leaning brackets (outside the yard, above the wall)
    for u in [U0 + 0.5 + 3 * k for k in range(int((U1 - U0 - 1) / 3) + 1)]:
        wire.tube('steel', P(u, 0, top), P(u, -0.45, top + 0.45), r=0.02)
    for t in (0.35, 0.7, 1.0):
        wire.tube('steel', P(U0, -0.45 * t, top + 0.45 * t), P(U1, -0.45 * t, top + 0.45 * t), r=0.006, sides=3)
    # floodlights on the yard face, between pilasters
    for u in (-34.5, -11.5, 11.5, 34.5):
        if any(cu0 - 1 < u < cu1 + 1 for cu0, cu1, _ in cuts): continue
        M.decor(M.place(light, f'floodlight_{along}{s}_{u}', P(u, BODY_IN, 4.15), inward))
    # drains along the wall foot
    for u in (-37.5, -22.5, -7.5, 7.5, 22.5, 37.5):
        a, q = P(u - 0.45, T_IN + 0.5, 0.006), P(u + 0.45, T_IN + 0.85, 0.006)
        lo, hi = tuple(map(min, a, q)), tuple(map(max, a, q))
        paint.quad('grate', [(lo[0], .006, hi[2]), (hi[0], .006, hi[2]), (hi[0], .006, lo[2]), (lo[0], .006, lo[2])], (0, 1, 0))

M.decor(wire.build())


# ---------------------------------------------------------------- road markings (decor, painted on the ground)
Y = 0.006


def rect(key, x0, x1, z0, z1):
    paint.quad(key, [(x0, Y, z1), (x1, Y, z1), (x1, Y, z0), (x0, Y, z0)], (0, 1, 0))


for s in (-1, 1):
    for i in range(-42, 43, 6): rect('white', i - 1.7, i + 1.7, s * 39 - 0.07, s * 39 + 0.07)       # spawn lines
    for z in (18, 23, 28, 33): rect('yellow', 12.935, 13.065, s * z - 1.3, s * z + 1.3)                # parking bays
    za, zb = sorted((s * 17.5, s * 21.2))
    for x0, x1, z0, z1 in ((21, 31, za, za + 0.1), (21, 31, zb - 0.1, zb), (21, 21.1, za, zb), (30.9, 31, za, zb)):
        rect('yellow', x0, x1, z0, z1)                                                                    # hall apron box
    for x in [21.6 + k for k in range(10)]: rect('yellow', x, x + 0.3, za + 0.3, zb - 0.3)               # and its hatching
    for x0, x1 in ((3.35, 3.6), (8.4, 8.65)): rect('yellow', x0, x1, *sorted((s * 22, s * 32)))         # stairwell edges
    rect('yellow', 3.6, 8.4, *sorted((s * 32.05, s * 32.3)))                                             # top step
    for x in [3.3 + k for k in range(6)]: rect('white', x, x + 0.5, *sorted((s * 33.0, s * 36.0)))       # zebra to the stairs
for x in (34.44, 43.94): rect('yellow', x, x + 0.12, -43, 43)                                             # truck lane
M.decor(paint.build())

M.export(OUT)
objs = [o for o in bpy.context.scene.objects if o.type == 'MESH']
tris = sum(len(p.vertices) - 2 for o in objs for p in o.data.polygons)
print(f'GROUND objects={len(objs)} tris={tris} -> {OUT}')
