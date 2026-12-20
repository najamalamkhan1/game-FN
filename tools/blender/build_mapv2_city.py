"""Map v2, phase 3: the city ring outside the perimeter wall (visual only, no collision).

  blender -b --python tools/blender/build_mapv2_city.py -- <kit_dir> <out_raw.glb> <variants_dir>

Replaces the canvas-textured blocks of district.js backdrop(): a ring road with pavements and
street lamps, then rows of apartment and factory buildings from the Poly Haven modular kits facing
the yard on all four sides (the west row since 2026-12-20: the factory is clipped at the wall, which left
that side open).
From the yard floor the 5 m wall hides the first floors, so ground floors are kept plain and the
kit pieces are reduced hard; each side is joined into one object to keep draw calls low.
"""
import os, re, sys, math, random
import bpy
sys.path.insert(0, os.path.dirname(__file__))
import mapv2_lib as M
import kit_city as K

argv = sys.argv[sys.argv.index('--') + 1:]
KIT, OUT, VARIANTS = argv[0], argv[1], argv[2]
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene


def coll(name):
    c = bpy.data.collections.new(name); scene.collection.children.link(c); return c


C = {k: coll('city_' + k) for k in ('north', 'south', 'east', 'west', 'street')}
K.init(KIT, VARIANTS, C['street'])

FRONT = 59.5          # facade line, game units from the centre
apt, fac = K.apt, K.fac

# 42 modules (126 m) on north and south, 34 (102 m) on the east. Heights 4 to 8 floors.
north = [apt(4, 6, 'large', 'plaster_cream'), fac(5, 5, 'mix', 'brick_dark'), apt(3, 7, 'mixed', 'plaster_blue'),
         fac(4, 4, 'small'), apt(5, 6, 'double', 'plaster_ochre'), apt(4, 8, 'large', 'plaster_grey'),
         fac(5, 5, 'large', 'brick_washed'), apt(3, 6, 'mixed'), apt(4, 7, 'double', 'plaster_cream'), fac(5, 4, 'mix')]
south = [fac(5, 5, 'large', 'brick_washed'), apt(4, 7, 'mixed', 'plaster_grey'), apt(3, 5, 'double'),
         fac(5, 6, 'mix'), apt(4, 6, 'large', 'plaster_cream'), apt(4, 8, 'double', 'plaster_blue'),
         fac(4, 4, 'small', 'brick_dark'), apt(5, 6, 'mixed', 'plaster_ochre'), apt(3, 7, 'large'), fac(5, 5, 'mix', 'brick_washed')]
east = [apt(5, 6, 'mixed', 'plaster_grey'), fac(5, 5, 'mix', 'brick_dark'), apt(4, 7, 'large', 'plaster_ochre'),
        apt(3, 5, 'double', 'plaster_cream'), fac(5, 6, 'large'), apt(4, 8, 'mixed', 'plaster_blue'),
        apt(4, 6, 'double'), fac(4, 5, 'small', 'brick_washed')]
west = [fac(5, 5, 'large', 'brick_dark'), apt(4, 6, 'mixed', 'plaster_ochre'), apt(3, 7, 'double', 'plaster_grey'),
        fac(4, 5, 'mix'), apt(5, 8, 'large', 'plaster_cream'), apt(4, 6, 'mixed', 'plaster_blue'),
        fac(5, 4, 'small', 'brick_washed'), apt(4, 7, 'double')]
for name, rowdef in (('north', north), ('south', south), ('east', east), ('west', west)):
    assert sum(b['mods'] for b in rowdef) == (34 if name in ('east', 'west') else 42), name

# Blender: game (x, y, z) -> (x, -z, y). Rows run along local X of a frame whose -Y faces the yard.
K.CFG['coll'] = C['north']; K.row(north, (63, -FRONT, 0), (0, 1, 0))     # game z=+59.5, facing -z
K.CFG['coll'] = C['south']; K.row(south, (-63, FRONT, 0), (0, -1, 0))    # game z=-59.5, facing +z
K.CFG['coll'] = C['east'];  K.row(east, (FRONT, 51, 0), (-1, 0, 0))      # game x=+59.5, facing -x
K.CFG['coll'] = C['west'];  K.row(west, (-FRONT, -51, 0), (1, 0, 0))     # game x=-59.5, facing +x
K.CFG['coll'] = C['street']
K.finish()

# ---------------------------------------------------------------- ring road, pavements, lamps (game coords)
def tex(name):
    d = os.path.join(KIT, '_tex'); return [os.path.join(d, f'{name}_{k}.jpg') for k in ('diff', 'nor', 'arm')]


ROAD = M.pbr('city_road', *tex('asphalt_02'), tint=(0.8, 0.8, 0.8, 1))
PAVE = M.pbr('city_pavement', *tex('concrete_pavement'), tint=(0.85, 0.85, 0.83, 1))
FAR = M.flat('city_far_ground', (0.2, 0.2, 0.19), 0.95)
PAINT = M.flat('city_paint', (0.7, 0.69, 0.65), 0.75)
S = M.Builder('ring_street', {'road': (ROAD, 3.5, 3.5), 'pave': (PAVE, 2.4, 2.4), 'paint': (PAINT, 1, 1), 'far': (FAR, 10, 10)})
W_OUT, R0, R1, END = 46.3, 49.0, 57.0, 70.0
KERB = 0.15


def strip(axis, s):
    """One side of the ring in wall-local terms: o = outward distance from the centre, a = along."""
    def P(a, o, y): return (s * o, y, a) if axis == 'x' else (a, y, s * o)
    a0, a1 = ((-W_OUT, W_OUT) if axis == 'x' else (-END, END))
    out = (s, 0, 0) if axis == 'x' else (0, 0, s)
    back = tuple(-v for v in out)

    def flat(key, a0, a1, o0, o1, y):
        pts = [P(a0, o0, y), P(a1, o0, y), P(a1, o1, y), P(a0, o1, y)]
        S.quad(key, pts, (0, 1, 0))

    def face(key, a0, a1, o, y0, y1, n):
        S.quad(key, [P(a0, o, y0), P(a1, o, y0), P(a1, o, y1), P(a0, o, y1)], n)

    flat('pave', a0, a1, W_OUT, R0, KERB); face('pave', a0, a1, R0, 0, KERB, out)
    flat('road', a0, a1, R0, R1, 0.0)
    flat('pave', a0, a1, R1, FRONT, KERB); face('pave', a0, a1, R1, 0, KERB, back)
    for k in range(int((a1 - a0) / 6)):  # dashed centre line
        a = a0 + 1.5 + k * 6
        flat('paint', a, a + 3, (R0 + R1) / 2 - 0.06, (R0 + R1) / 2 + 0.06, 0.005)


strip('z', 1); strip('z', -1); strip('x', 1); strip('x', -1)
# beyond the buildings: plain ground (never under the yard: stairwells open below 0)
for x0, x1, z0, z1 in ((-200, 200, FRONT, 200), (-200, 200, -200, -FRONT), (FRONT, 200, -FRONT, FRONT), (-200, -FRONT, -FRONT, FRONT)):
    S.quad('far', [(x0, -0.03, z1), (x1, -0.03, z1), (x1, -0.03, z0), (x0, -0.03, z0)], (0, 1, 0))
M.decor(S.build())

lamp = M.import_template(os.path.join(KIT, 'street_lamp_01', 'street_lamp_01.gltf'), decimate_to=900)
for axis, s in (('z', 1), ('z', -1), ('x', 1), ('x', -1)):
    for a in range(-40, 41, 16):
        pos = (s * (R0 - 0.5), KERB, a) if axis == 'x' else (a, KERB, s * (R0 - 0.5))
        out = (s, 0, 0) if axis == 'x' else (0, 0, s)
        M.decor(M.place(lamp, f'lamp_{axis}{s}_{a}', pos, out))

# ---------------------------------------------------------------- one object per side
def join(c, name):
    objs = [o for o in c.objects if o.type == 'MESH']
    if not objs: return None
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs: o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.make_single_user(object=True, obdata=True, material=False)
    for o in objs:  # object-level tint overrides become mesh materials before joining
        for i, slot in enumerate(o.material_slots):
            if slot.link == 'OBJECT':
                mat = slot.material; slot.link = 'DATA'; o.data.materials[i] = mat
    bpy.ops.object.join()
    ob = bpy.context.view_layer.objects.active; ob.name = name
    return M.decor(ob)


for k in ('north', 'south', 'east', 'west'): join(C[k], 'city_' + k)
for o in list(C['street'].objects):
    if o.name.startswith('city_'): M.decor(o)

# The game draws the city with colour-only Lambert materials (district.js): drop normal and
# AO/roughness/metal maps so they are neither downloaded nor uploaded to the GPU.
for m in bpy.data.materials:
    if not m.use_nodes: continue
    nt = m.node_tree
    for n in list(nt.nodes):
        if n.type == 'TEX_IMAGE' and n.image and re.search(r'_(nor|arm)', n.image.name):
            nt.nodes.remove(n)

objs = [o for o in scene.objects if o.type == 'MESH']
tris = sum(len(p.vertices) - 2 for o in objs for p in o.data.polygons)
for o in sorted(objs, key=lambda o: -len(o.data.polygons))[:6]:
    print(f'  {o.name:24s} tris={sum(len(p.vertices) - 2 for p in o.data.polygons):7d} mats={len(o.data.materials)}')
M.export(OUT)
print(f'CITY objects={len(objs)} tris={tris} -> {OUT}')
