# Assembles a realistic test street from the Poly Haven "hidden alley" modular kit (CC0).
# Run headless:
#   blender -b --python tools/blender/build_alley.py -- <kit_dir> <out.glb>
# <kit_dir> holds one folder per Poly Haven model (1k glTF download) plus _tex/ with
# asphalt_02, concrete_pavement and concrete_wall_003 (diff/nor/arm jpg).
# Blender axes: X runs along the street, Y across it, Z up. Facade pieces in the kit face -Y.
import bpy, bmesh, sys, os, re, math, random
from mathutils import Vector, Matrix

argv = sys.argv[sys.argv.index('--') + 1:]
KIT, OUT = argv[0], argv[1]
VARIANTS = argv[2] if len(argv) > 2 else None   # recoloured plaster/brick textures (tools/blender/variants.cjs)
TEX = os.path.join(KIT, '_tex')
random.seed(7)
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene

# ---------------------------------------------------------------- templates
T = {}
def tris_of(o): return sum(len(p.vertices) - 2 for p in o.data.polygons)

def target_tris(key):
    k = key.split(':')[-1]
    if k.startswith('wall_standard') or k.startswith('wall_pier'): return 450
    if k.startswith('wall_'): return 800
    if k.startswith(('window_', 'door_')): return 900
    if k.startswith('modular_metal_gutter_section'): return 120
    if k.startswith('modular_metal_gutter'): return 300
    if 'connection' in k or 'insulator' in k: return 1000
    if k.startswith(('crown', 'cornice', 'dado', 'base')): return 350
    if 'street_lamp_01' in k: return 3000
    if 'street_lamp_02' in k or 'aircon' in k or 'trashbag' in k or 'security_light' in k: return 700
    if 'concrete_road_barrier' in k: return 2000
    return 1500

def decimate(o, target):
    n = tris_of(o)
    if n <= target: return
    m = o.modifiers.new('dec', 'DECIMATE')
    m.ratio = max(0.03, target / n)
    m.use_collapse_triangulate = True
    bpy.context.view_layer.objects.active = o
    bpy.ops.object.modifier_apply(modifier=m.name)

def import_kit(folder, prefix=''):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=os.path.join(KIT, folder, folder + '.gltf'))
    new = [o for o in bpy.data.objects if o not in before]
    meshes = [o for o in new if o.type == 'MESH']
    for o in meshes:
        mw = o.matrix_world.copy(); o.parent = None; o.matrix_world = mw
    for o in new:
        if o.type != 'MESH': bpy.data.objects.remove(o, do_unlink=True)
    done = {}
    for o in meshes:
        key = prefix + re.sub(r'\.\d{3}$', '', o.name)
        if key in T: key += '#2'
        T[key] = o
        old = o.data
        if old.name in done:               # mesh shared by several objects: reuse the reduced copy
            o.data = done[old.name]; continue
        if old.users > 1: o.data = old.copy()
        decimate(o, target_tris(key))
        done[old.name] = o.data

import_kit('modular_urban_apartments_facade', 'apt:')
import_kit('modular_factory_facade', 'fac:')
for f in ['exterior_aircon_unit', 'street_lamp_01', 'street_lamp_02', 'fire_hydrant', 'metal_trash_can',
          'trashbag', 'concrete_road_barrier', 'covered_car', 'water_manhole_cover', 'utility_box_01',
          'security_light', 'old_tyre', 'rollershutter_door', 'rollershutter_window_01',
          'modular_metal_gutter', 'modular_electricity_poles']:
    import_kit(f)

def bb(names):
    mn = Vector((1e9, 1e9, 1e9)); mx = -mn
    for nm in names:
        t = T[nm]
        for c in t.bound_box:
            p = t.matrix_world @ Vector(c)
            mn = Vector(map(min, mn, p)); mx = Vector(map(max, mx, p))
    return mn, mx

coll = bpy.data.collections.new('street'); scene.collection.children.link(coll)

# colour variants of the facade materials, applied per building as object-level material overrides
BASE_MAT = {'apt': 'modular_urban_apartments_facade_plaster', 'fac': 'modular_factory_facade_brick'}
TINTS = {}
def tint_material(kit, name):
    key = kit + ':' + name
    if key in TINTS: return TINTS[key]
    src = bpy.data.materials[BASE_MAT[kit]]
    m = src.copy(); m.name = BASE_MAT[kit] + '_' + name
    for n in m.node_tree.nodes:
        if n.type == 'TEX_IMAGE' and n.image and 'diff' in n.image.name:
            n.image = bpy.data.images.load(os.path.join(VARIANTS, name + '.jpg'))
    TINTS[key] = m
    return m
CURRENT = {}   # base material name -> override material for the building being placed

def put(name, F, anchor):
    t = T[name]
    o = bpy.data.objects.new(name.split(':')[-1], t.data)
    coll.objects.link(o)
    o.matrix_world = F @ Matrix.Translation(-Vector(anchor)) @ t.matrix_world
    if CURRENT:
        for slot in o.material_slots:
            if slot.material and slot.material.name in CURRENT:
                over = CURRENT[slot.material.name]
                slot.link = 'OBJECT'; slot.material = over
    return o

def use_tint(kit, tint):
    CURRENT.clear()
    if tint and VARIANTS: CURRENT[BASE_MAT[kit]] = tint_material(kit, tint)

def frame(O, n):
    """Frame whose local X runs along the facade, local -Y points out of it (towards n), Z up."""
    n = Vector(n).normalized(); u = Vector((0, 0, 1)).cross(n)
    return Matrix(((u.x, -n.x, 0, O[0]), (u.y, -n.y, 0, O[1]), (0, 0, 1, O[2]), (0, 0, 0, 1)))

def at(F, s, h=0.0, d=0.0): return F @ Matrix.Translation((s, d, h))

def put_group(names, F, mode='floor'):
    mn, mx = bb(names)
    anchor = ((mn.x + mx.x) / 2, mx.y if mode == 'wall' else (mn.y + mx.y) / 2, mn.z)
    return [put(nm, F, anchor) for nm in names]

def yaw_frame(p, yaw): return Matrix.Translation(Vector(p)) @ Matrix.Rotation(yaw, 4, 'Z')

G = {
    'can': ['metal_trash_can', 'metal_trash_can_lid', 'metal_trash_can_handle_left', 'metal_trash_can_handle_right'],
    'can_rust': ['metal_trash_can_rust', 'metal_trash_can_rust_lid', 'metal_trash_can_rust_handle_left', 'metal_trash_can_rust_handle_right'],
    'hydrant': ['fire_hydrant', 'fire_hydrant_cap_01', 'fire_hydrant_cap_02', 'fire_hydrant_cap_03'],
    'hydrant_aged': ['fire_hydrant_aged', 'fire_hydrant_cap_01_aged', 'fire_hydrant_cap_02_aged', 'fire_hydrant_cap_03_aged'],
    'car': ['covered_car', 'covered_car_wheel_01', 'covered_car_wheel_02', 'covered_car_wheel_03', 'covered_car_wheel_04'],
    'ac': ['exterior_aircon_unit'], 'ac_rust': ['exterior_aircon_unit_rusted'],
    'lamp': ['street_lamp_01'], 'lamp_wall': ['street_lamp_02'],
    'sec_light': ['security_light', 'security_light_glass'],
    'shutter_door': ['rollershutter_door'], 'shutter_door_g': ['rollershutter_door_graffiti'],
    'shutter_win': ['rollershutter_window_01'], 'shutter_win_g': ['rollershutter_window_01_graffiti'],
    'bag': ['trashbag'], 'ubox': ['utility_box_01_box'], 'barrier': ['concrete_road_barrier'],
    'manhole': ['water_manhole_cover_frame', 'water_manhole_cover'], 'tyre': ['old_tyre'],
    'pipe': ['modular_metal_gutter_section'], 'pipe_out': ['modular_metal_gutter_outlet'],
    'pole': sorted(k for k in T if k.startswith('preset_02_')),
}

# ---------------------------------------------------------------- materials for generated surfaces
def gltf_output_group():
    g = bpy.data.node_groups.get('glTF Material Output')
    if g: return g
    g = bpy.data.node_groups.new('glTF Material Output', 'ShaderNodeTree')
    g.interface.new_socket(name='Occlusion', in_out='INPUT', socket_type='NodeSocketFloat')
    return g

def image(path, data):
    im = bpy.data.images.load(path)
    if data: im.colorspace_settings.name = 'Non-Color'
    return im

def pbr(name, base, tint=None):
    m = bpy.data.materials.new(name); m.use_nodes = True
    nt = m.node_tree; b = nt.nodes['Principled BSDF']
    td = nt.nodes.new('ShaderNodeTexImage'); td.image = image(os.path.join(TEX, base + '_diff.jpg'), False)
    tn = nt.nodes.new('ShaderNodeTexImage'); tn.image = image(os.path.join(TEX, base + '_nor.jpg'), True)
    ta = nt.nodes.new('ShaderNodeTexImage'); ta.image = image(os.path.join(TEX, base + '_arm.jpg'), True)
    if tint:
        mix = nt.nodes.new('ShaderNodeMix'); mix.data_type = 'RGBA'; mix.blend_type = 'MULTIPLY'
        mix.inputs[0].default_value = 1.0; mix.inputs[7].default_value = tint
        nt.links.new(td.outputs['Color'], mix.inputs[6]); nt.links.new(mix.outputs[2], b.inputs['Base Color'])
    else:
        nt.links.new(td.outputs['Color'], b.inputs['Base Color'])
    nm = nt.nodes.new('ShaderNodeNormalMap'); nt.links.new(tn.outputs['Color'], nm.inputs['Color'])
    nt.links.new(nm.outputs['Normal'], b.inputs['Normal'])
    sp = nt.nodes.new('ShaderNodeSeparateColor'); nt.links.new(ta.outputs['Color'], sp.inputs['Color'])
    nt.links.new(sp.outputs['Green'], b.inputs['Roughness']); nt.links.new(sp.outputs['Blue'], b.inputs['Metallic'])
    gn = nt.nodes.new('ShaderNodeGroup'); gn.node_tree = gltf_output_group()
    nt.links.new(sp.outputs['Red'], gn.inputs['Occlusion'])
    return m

def flat(name, rgba, rough=0.8, metal=0.0):
    m = bpy.data.materials.new(name); m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = rgba; b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metal
    return m

MAT = {
    'asphalt': (pbr('street_asphalt', 'asphalt_02'), 3.5),
    'pave': (pbr('street_pavement', 'concrete_pavement'), 2.4),
    'kerb': (pbr('street_kerb', 'concrete_pavement', (0.92, 0.92, 0.9, 1)), 1.2),
    'hull': (pbr('building_hull', 'concrete_wall_003', (0.62, 0.6, 0.57, 1)), 3.0),
    'roof': (pbr('building_roof', 'concrete_wall_003', (0.42, 0.42, 0.42, 1)), 3.0),
    'paint': (flat('road_paint', (0.78, 0.77, 0.72, 1), 0.7), 1.0),
    'interior': (flat('window_interior', (0.035, 0.033, 0.03, 1), 1.0), 1.0),
    'cable': (flat('cable', (0.02, 0.02, 0.02, 1), 0.6), 1.0),
}
BM = {k: bmesh.new() for k in MAT}
UV = {k: BM[k].loops.layers.uv.new('UVMap') for k in MAT}

def quad_uv(f, key):
    s = MAT[key][1]; lay = UV[key]; n = f.normal
    for l in f.loops:
        p = l.vert.co
        if abs(n.z) > 0.7: l[lay].uv = (p.x / s, p.y / s)
        elif abs(n.x) > abs(n.y): l[lay].uv = (p.y / s, p.z / s)
        else: l[lay].uv = (p.x / s, p.z / s)

def box(key, lo, hi, M=None, faces=(0, 1, 2, 3, 4, 5)):
    """Axis-aligned box in local coords (lo/hi corners), optionally transformed by matrix M."""
    x0, y0, z0 = lo; x1, y1, z1 = hi
    pts = [(x0, y0, z0), (x1, y0, z0), (x1, y1, z0), (x0, y1, z0), (x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1)]
    if M is not None: pts = [M @ Vector(p) for p in pts]
    vs = [BM[key].verts.new(p) for p in pts]
    idx = [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]
    for i in faces:
        f = BM[key].faces.new([vs[j] for j in idx[i]]); f.normal_update(); quad_uv(f, key)

def quad(key, pts):
    vs = [BM[key].verts.new(p) for p in pts]
    f = BM[key].faces.new(vs); f.normal_update(); quad_uv(f, key)

def tube(p0, p1, sag, r=0.012, segs=18):
    pts = []
    for i in range(segs + 1):
        t = i / segs; p = p0.lerp(p1, t); p.z -= 4 * sag * t * (1 - t); pts.append(p)
    rings = []
    for i, p in enumerate(pts):
        d = (pts[min(i + 1, segs)] - pts[max(i - 1, 0)]).normalized()
        a = d.cross(Vector((0, 0, 1)))
        if a.length < 1e-4: a = Vector((1, 0, 0))
        a.normalize(); b = d.cross(a).normalized()
        rings.append([BM['cable'].verts.new(p + (a * math.cos(k * math.pi / 2) + b * math.sin(k * math.pi / 2)) * r) for k in range(4)])
    for i in range(segs):
        for k in range(4):
            BM['cable'].faces.new([rings[i][k], rings[i][(k + 1) % 4], rings[i + 1][(k + 1) % 4], rings[i + 1][k]])

# ---------------------------------------------------------------- facades
KIT_INFO = {
    'apt': dict(pier=['wall_pier_standard_01'], pier_base='dado_pier_pedestal_01', pier_top='crown_pier_pedestal_01',
                dado='dado_standard_standard_01', cornice='cornice_standard_standard_01', cornice_top=None,
                crown='crown_standard_standard_01', standard='standard_standard_01'),
    'fac': dict(pier=['wall_pier_standard_01'], pier_base='dado_pier_pedestal_01', pier_top='crown_pier_pedestal_01',
                dado='dado_standard_standard_01', cornice='cornice01_standard_standard_01',
                cornice_top='cornice02_standard_standard_01', crown='crown_standard_standard_01',
                standard='standard_standard_01'),
}
FLOOR = 3.0
D = 9.0          # building depth
BACK = 0.62      # dark interior plane behind the windows

def tile(kit, v, F, s, h):
    w = kit + ':wall_' + v
    mn, mx = bb([w]); anchor = (mn.x, 0, mn.z)
    put(w, at(F, s, h), anchor)
    if kit + ':' + v in T: put(kit + ':' + v, at(F, s, h), anchor)
    return round(mx.x - mn.x)

def band(kit, name, F, s, h, centre=False):
    key = kit + ':' + name
    mn, mx = bb([key])
    put(key, at(F, s, h), (mn.x, 0, (mn.z + mx.z) / 2 if centre else mn.z))

def dado_for(kit, v):
    for c in ('dado_' + v, 'dado_' + v.replace('door_', '', 1)):
        if kit + ':' + c in T: return c
    return None

def wall_props(kit, F, s, h, v, floor, top):
    """Small things fixed to the facade around one 3 m module."""
    r = random.random()
    if floor == 0:
        if v == 'standard_standard_01':
            g = random.choice(['shutter_win', 'shutter_win_g', 'shutter_door', 'shutter_door_g'])
            put_group(G[g], at(F, s + 1.5, h + (0.75 if 'win' in g else 0.0)), 'wall')
        if r < 0.35: put_group(G['lamp_wall'], at(F, s, h + 3.35), 'wall')
        elif r < 0.5: put_group(G['sec_light'], at(F, s + 1.5, h + 2.95), 'wall')
    elif floor < top and kit == 'apt' and ('small' in v or 'offset' in v) and r < 0.45:
        put_group(G[random.choice(['ac', 'ac', 'ac_rust'])], at(F, s + 0.42, h + 0.35), 'wall')
    elif floor < top and kit == 'fac' and 'small' in v and r < 0.3:
        put_group(G['ac_rust'], at(F, s + 0.45, h + 0.4), 'wall')

def building(b, F, nb_left, nb_right, first, last):
    kit, ground, uppers, N = b['kit'], b['ground'], b['uppers'], b['floors']
    K = KIT_INFO[kit]
    W = 3 * b['mods']
    use_tint(kit, b.get('tint'))
    # ground floor
    s = 0
    for v in ground:
        w = tile(kit, v, F, s, 0)
        d = dado_for(kit, v)
        if d: band(kit, d, F, s, 0)
        else:
            for k in range(0, w, 3): band(kit, K['dado'], F, s + k, 0)
        for k in range(0, w, 3): wall_props(kit, F, s + k, 0, v if w == 3 else 'garage', 0, N - 1)
        s += w
    # upper floors
    for f in range(1, N):
        for m in range(b['mods']):
            v = uppers(f, m)
            tile(kit, v, F, 3 * m, FLOOR * f)
            wall_props(kit, F, 3 * m, FLOOR * f, v, f, N - 1)
    # bands
    for m in range(b['mods']):
        band(kit, K['cornice'], F, 3 * m, FLOOR, centre=True)
        if K['cornice_top'] and N >= 4: band(kit, K['cornice_top'], F, 3 * m, FLOOR * (N - 1), centre=True)
        band(kit, K['crown'], F, 3 * m, FLOOR * N)
    # dark interior behind the glass, plain hull and roof
    M = F
    box('interior', (0.05, BACK, 0.05), (W - 0.05, BACK + 0.05, FLOOR * N - 0.05), M, faces=(2,))
    box('hull', (0.03, BACK + 0.05, 0), (W - 0.03, D, FLOOR * N), M, faces=(3, 4, 5))
    box('roof', (0.03, 0.05, FLOOR * N - 0.02), (W - 0.03, D, FLOOR * N + 0.0), M, faces=(1,))
    for _ in range(random.randint(1, 3)):
        put_group(G[random.choice(['ac_rust', 'ac'])], yaw_frame(M @ Vector((random.uniform(1, W - 1), random.uniform(2.5, D - 1), FLOOR * N)), random.uniform(0, 6.3)))
    # exposed side walls above the neighbours
    Fm = F.to_3x3()
    for side, nb in (('L', nb_left), ('R', nb_right)):
        if nb >= N: continue
        if side == 'L': Fs = frame(F @ Vector((0, D, 0)), Fm @ Vector((-1, 0, 0)))
        else: Fs = frame(F @ Vector((W, 0, 0)), Fm @ Vector((1, 0, 0)))
        for f in range(nb, N):
            for k in range(3): tile(kit, K['standard'], Fs, 3 * k, FLOOR * f)
        for k in range(3): band(kit, K['crown'], Fs, 3 * k, FLOOR * N)
    # rain pipe at the right-hand end
    if b.get('pipe', True):
        put_group(G['pipe_out'], at(F, W - 0.45, 0), 'wall')
        z = 0.4
        while z < FLOOR * N - 0.6:
            put_group(G['pipe'], at(F, W - 0.45, z), 'wall'); z += 1.0
    CURRENT.clear()
    return W

def row(bs, O, n):
    F0 = frame(O, n)
    s = 0
    for i, b in enumerate(bs):
        nbl = bs[i - 1]['floors'] if i > 0 else 0
        nbr = bs[i + 1]['floors'] if i + 1 < len(bs) else 0
        F = at(F0, s)
        W = building(b, F, nbl, nbr, i == 0, i == len(bs) - 1)
        # one pier per boundary, owned by the taller side
        hl = b['floors'] if i == 0 else max(b['floors'], nbl)
        owner = b if i == 0 or b['floors'] >= nbl else bs[i - 1]
        pier(owner['kit'], F0, s, hl, owner.get('tint'))
        s += W
    pier(bs[-1]['kit'], F0, s, bs[-1]['floors'], bs[-1].get('tint'))

def pier(kit, F, s, floors, tint=None):
    use_tint(kit, tint)
    K = KIT_INFO[kit]
    for f in range(floors):
        key = kit + ':' + K['pier'][0]; mn, mx = bb([key])
        put(key, at(F, s, FLOOR * f), ((mn.x + mx.x) / 2, 0, mn.z))
    for name, h in ((K['pier_base'], 0), (K['pier_top'], FLOOR * floors)):
        key = kit + ':' + name; mn, mx = bb([key])
        put(key, at(F, s, h), ((mn.x + mx.x) / 2, 0, mn.z))
    CURRENT.clear()

# ---------------------------------------------------------------- building designs
def apt(mods, floors, ground, style, tint=None):
    def up(f, m):
        top = f == floors - 1
        if style == 'large':
            if top: return 'window_centered_large_03'
            if m == mods // 2 and f % 2 == 1: return 'door_window_small_05'
            return 'window_centered_large_02' if f > 1 else 'window_centered_large_01'
        if style == 'double':
            if top: return 'window_centered_double_03'
            return 'window_centered_double_02' if f > 1 else 'window_centered_double_01'
        # mixed small windows
        if top: return 'window_centered_small_03' if m % 2 else 'window_offset_small_05'
        return ('window_centered_small_02' if m % 2 else 'window_offset_small_03') if f > 1 else 'window_centered_small_01'
    return dict(kit='apt', mods=mods, floors=floors, ground=ground, uppers=up, tint=tint)

def fac(mods, floors, ground, style, tint=None):
    suffix = {1: '01', 2: '02', 3: '03', 4: '04', 5: '02', 6: '03'}
    def up(f, m):
        sx = suffix[f]
        if style == 'mix': return ('window_centered_double_' if m % 2 else 'window_centered_medium_') + sx
        if style == 'small': return ('window_offset_small_' + {'01': '01', '02': '03', '03': '05', '04': '07'}[sx]) if m % 3 == 0 else 'window_centered_small_' + sx
        return 'window_centered_large_' + sx
    return dict(kit='fac', mods=mods, floors=floors, ground=ground, uppers=up, tint=tint)

A_STD, A_DL, A_DS, A_DS2, A_WIN = 'standard_standard_01', 'door_centered_large_01', 'door_centered_small_01', 'door_centered_small_02', 'window_centered_large_01'
F_STD, F_RL, F_RS, F_CS, F_CL, F_GAR = 'standard_standard_01', 'door_recessed_large_01', 'door_recessed_small_01', 'door_centered_small_01', 'door_centered_large_01', 'door_garage_door_01'

north = [  # +Y side, faces the street towards -Y
    apt(4, 5, [A_STD, A_DL, A_WIN, A_STD], 'large', 'plaster_cream'),
    fac(5, 4, [F_RL, F_GAR, F_STD, F_CS], 'mix'),
    apt(3, 6, [A_WIN, A_DS, A_STD], 'mixed', 'plaster_blue'),
    fac(4, 3, [F_STD, F_RS, F_GAR], 'small', 'brick_dark'),
    apt(4, 5, [A_STD, A_STD, A_DL, A_WIN], 'double', 'plaster_ochre'),
]
south = [  # -Y side, faces +Y
    fac(4, 5, [F_GAR, F_CL, F_STD], 'large', 'brick_washed'),
    apt(5, 4, [A_STD, A_DS2, A_STD, A_DL, A_STD], 'mixed', 'plaster_grey'),
    apt(3, 3, [A_WIN, A_DS, A_STD], 'double'),
    fac(5, 6, [F_STD, F_RL, F_STD, F_GAR], 'mix'),
    apt(3, 4, [A_STD, A_DL, A_STD], 'large', 'plaster_cream'),
]
east = [apt(6, 5, [A_STD, A_DL, A_STD, A_WIN, A_DS, A_STD], 'mixed', 'plaster_grey'), fac(5, 4, [F_GAR, F_STD, F_RS, F_STD], 'mix', 'brick_dark'), apt(5, 6, [A_STD, A_WIN, A_DL, A_STD, A_STD], 'large', 'plaster_ochre')]
west = [fac(5, 4, [F_STD, F_RL, F_GAR, F_STD], 'small'), apt(6, 5, [A_STD, A_DS2, A_STD, A_DL, A_WIN, A_STD], 'double', 'plaster_blue'), apt(5, 3, [A_STD, A_DL, A_STD, A_STD, A_WIN], 'mixed', 'plaster_cream')]

GROUND = 0.15     # pavement top
FRONT = 8.0       # facade line, |y|
HALF = 30.0       # main street building rows run x = -30..30
row(north, (-HALF, FRONT, GROUND), (0, -1, 0))
row(south, (HALF, -FRONT, GROUND), (0, 1, 0))
row(east, (43.5, 24.0, GROUND), (-1, 0, 0))
row(west, (-43.5, -24.0, GROUND), (1, 0, 0))

# ---------------------------------------------------------------- ground
ROAD = 4.7
XR = 31.5          # main road end / cross street start
XC = 40.5          # cross street end
YE = 26.0
box('asphalt', (-XR, -ROAD, -0.3), (XR, ROAD, 0.0), faces=(1,))
for sx in (-1, 1):
    a, c = sorted((sx * XR, sx * XC))
    box('asphalt', (a, -YE, -0.3), (c, YE, 0.0), faces=(1,))
# pavements (top at GROUND) with kerb faces towards the road
for sy in (-1, 1):
    a, c = sorted((sy * ROAD, sy * YE))
    box('pave', (-XR, a, -0.3), (XR, c, GROUND), faces=(1,))
    box('kerb', (-XR, a, -0.3), (XR, c, GROUND), faces=(2,) if sy > 0 else (4,))
    for sx in (-1, 1):
        box('kerb', (-XR, a, -0.3), (XR, c, GROUND), faces=(3,) if sx > 0 else (5,))
for sx in (-1, 1):
    a, c = sorted((sx * XC, sx * 47.0))
    box('pave', (a, -YE, -0.3), (c, YE, GROUND), faces=(1,))
    box('kerb', (a, -YE, -0.3), (c, YE, GROUND), faces=(5,) if sx > 0 else (3,))
# kerb stones: a slightly lighter strip along the pavement edge
for sy in (-1, 1):
    y0 = sy * ROAD; y1 = sy * (ROAD + 0.3); a, c = sorted((y0, y1))
    box('kerb', (-XR, a, GROUND - 0.001), (XR, c, GROUND + 0.004), faces=(1,))
# road markings
z = 0.004
for i in range(-14, 14):
    x = i * 2.25
    quad('paint', [(x, -0.07, z), (x + 1.2, -0.07, z), (x + 1.2, 0.07, z), (x, 0.07, z)])
for sy in (-1, 1):
    y = sy * (ROAD - 0.35)
    quad('paint', [(-XR, y - 0.05, z), (XR, y - 0.05, z), (XR, y + 0.05, z), (-XR, y + 0.05, z)])
for k in range(8):  # zebra crossing near the east end
    y = -ROAD + 0.55 + k * 1.05
    quad('paint', [(25.0, y, z), (28.0, y, z), (28.0, y + 0.5, z), (25.0, y + 0.5, z)])

# ---------------------------------------------------------------- street props
rng = random.Random(3)
def scatter_side(sy):
    y_wall = sy * (FRONT - 0.55); y_kerb = sy * (ROAD + 0.75)
    for x in (-26.5, -9.0, 7.5, 21.0):
        x += rng.uniform(-1, 1)
        put_group(G[rng.choice(['can', 'can_rust'])], yaw_frame((x, y_wall, GROUND), rng.uniform(0, 6.3)))
        for j in range(rng.randint(1, 4)):
            put_group(G['bag'], yaw_frame((x + rng.uniform(0.6, 1.8), y_wall + sy * rng.uniform(-0.3, 0.2), GROUND), rng.uniform(0, 6.3)))
    for x in (-17.0, 12.5):
        put_group(G[rng.choice(['hydrant', 'hydrant_aged'])], yaw_frame((x, y_kerb, GROUND), rng.uniform(-0.3, 0.3)))
    for x in (-3.0, 18.5):
        put_group(G['ubox'], yaw_frame((x, y_wall + sy * 0.15, GROUND), (0 if sy > 0 else math.pi)))
scatter_side(1); scatter_side(-1)
for x in (-20.0, 4.0, 22.0):  # lamp posts on the north kerb
    put_group(G['lamp'], yaw_frame((x, ROAD + 0.55, GROUND), 0))
for x, sy in ((-22.5, 1), (-14.0, -1), (9.5, 1)):  # parked, covered cars
    put_group(G['car'], yaw_frame((x, sy * (ROAD - 1.25), 0.0), math.pi / 2 + rng.uniform(-0.05, 0.05)))
for x in (-12.0, 2.0, 15.0):
    put_group(G['manhole'], yaw_frame((x, rng.uniform(-2.0, 2.0), 0.0), rng.uniform(0, 6.3)))
for x, y, a in ((-5.0, -1.2, 0.25), (-3.4, -1.8, 0.1), (29.0, 2.5, 1.45), (29.2, 0.6, 1.6)):  # cover for players
    put_group(G['barrier'], yaw_frame((x, y, 0.0), a))
for x in (-28.0, 16.0):  # stacked tyres
    for k in range(rng.randint(2, 3)):
        F = Matrix.Translation((x + rng.uniform(-0.05, 0.05), FRONT - 0.6, GROUND + 0.3 + k * 0.16)) @ Matrix.Rotation(math.pi / 2, 4, 'X')
        put_group(G['tyre'], F)
# electricity poles along the south kerb, with wires between them and drops to the houses
poles = []
for x in (-25.0, -5.0, 15.0):
    objs = put_group(G['pole'], yaw_frame((x, -(ROAD + 0.45), GROUND), math.pi / 2))
    arm = [o for o in objs if 'connection_large' in o.name][0]
    cs = [arm.matrix_world @ Vector(c) for c in arm.bound_box]
    mn = Vector(map(min, *cs)); mx = Vector(map(max, *cs))
    poles.append((Vector((x, mn.y + 0.06, mx.z - 0.02)), Vector((x, mx.y - 0.06, mx.z - 0.02)), Vector((x, -(ROAD + 0.45) + 0.1, 4.3))))
for a, b in zip(poles, poles[1:]):
    for k in range(3): tube(a[k].copy(), b[k].copy(), 0.55 if k < 2 else 0.4)
for k, (a1, a2, low) in enumerate(poles):
    tube(a1.copy(), Vector((a1.x + 2.5, -FRONT + 0.05, 6.4 + k * 0.3)), 0.35)
    tube(low.copy(), Vector((low.x - 3.0, FRONT - 0.05, 5.2 + k * 0.4)), 0.8)
    tube(a2.copy(), Vector((a2.x - 2.0, FRONT - 0.05, 7.6)), 0.6)
tube(poles[0][0].copy(), Vector((-XR, -ROAD - 0.6, 5.6)), 0.2)
tube(poles[-1][1].copy(), Vector((XR + 1.0, -ROAD - 0.6, 5.6)), 0.2)

# ---------------------------------------------------------------- finish
for k, bmx in BM.items():
    if not bmx.faces: continue
    me = bpy.data.meshes.new(k); bmx.to_mesh(me); bmx.free()
    o = bpy.data.objects.new(k, me); coll.objects.link(o); o.data.materials.append(MAT[k][0])
for o in list(T.values()):
    bpy.data.objects.remove(o, do_unlink=True)
placed = [o for o in coll.objects if o.type == 'MESH']
print('ALLEY objects=%d tris=%d unique_meshes=%d' % (len(placed), sum(tris_of(o) for o in placed), len({o.data.name for o in placed})))
use = {}
for o in placed:
    u = use.setdefault(o.data.name, [0, tris_of(o), o.name]); u[0] += 1
for name, (cnt, tr, ob) in sorted(use.items(), key=lambda kv: -kv[1][0] * kv[1][1])[:18]:
    print('  heavy %-40s x%-4d %6d tris = %7d' % (ob[:40], cnt, tr, cnt * tr))
bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', export_image_format='AUTO', export_apply=False)
print('ALLEY_OK')
