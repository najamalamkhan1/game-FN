"""Building rows from the Poly Haven "hidden alley" modular kits (apartment plaster and factory brick).

Shared by the Map v2 city ring (build_mapv2_city.py). Same assembly rules as the test street
it began with (deleted on 2026-12-29): 3 m wall tiles with matching windows/doors, piers between buildings, dado,
cornice and crown bands, a dark interior plane behind the glass, a plain hull and roof.
Blender axes here (Z up). Facade pieces in the kit face -Y.

  import kit_city as K
  K.init(kit_dir, variants_dir, decimation=K.FAR)
  K.row([K.apt(4, 6, 'large', 'plaster_cream'), ...], origin, normal)
"""
import bpy, bmesh, os, re, random
from mathutils import Vector, Matrix

T, TINTS, CURRENT = {}, {}, {}
CFG = {}
FLOOR, D, BACK = 3.0, 9.0, 0.62

# tri targets per kit piece; FAR is for buildings only seen from 50 m and more
FAR = dict(wall_plain=90, wall=150, window=170, band=60, ac=160, default=300)


def tris_of(o): return sum(len(p.vertices) - 2 for p in o.data.polygons)


def _target(key):
    k, d = key.split(':')[-1], CFG['dec']
    if k.startswith(('wall_standard', 'wall_pier')): return d['wall_plain']
    if k.startswith('wall_'): return d['wall']
    if k.startswith(('window_', 'door_')): return d['window']
    if k.startswith(('crown', 'cornice', 'dado', 'base')): return d['band']
    if 'aircon' in k: return d['ac']
    return d['default']


def _decimate(o, target):
    n = tris_of(o)
    if n <= target: return
    m = o.modifiers.new('dec', 'DECIMATE'); m.ratio = max(0.02, target / n); m.use_collapse_triangulate = True
    bpy.context.view_layer.objects.active = o
    bpy.ops.object.modifier_apply(modifier=m.name)


def _import(folder, prefix=''):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=os.path.join(CFG['kit'], folder, folder + '.gltf'))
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
        if old.name in done: o.data = done[old.name]; continue
        if old.users > 1: o.data = old.copy()
        _decimate(o, _target(key))
        done[old.name] = o.data
    for o in meshes:  # templates stay out of the scene; only their linked copies are exported
        for c in list(o.users_collection): c.objects.unlink(o)


def _image(path, data):
    im = bpy.data.images.load(path)
    if data: im.colorspace_settings.name = 'Non-Color'
    return im


def _out_group():
    g = bpy.data.node_groups.get('glTF Material Output')
    if g: return g
    g = bpy.data.node_groups.new('glTF Material Output', 'ShaderNodeTree')
    g.interface.new_socket(name='Occlusion', in_out='INPUT', socket_type='NodeSocketFloat')
    return g


def _pbr(name, base, tint):
    tex = os.path.join(CFG['kit'], '_tex')
    m = bpy.data.materials.new(name); m.use_nodes = True
    nt = m.node_tree; b = nt.nodes['Principled BSDF']
    td = nt.nodes.new('ShaderNodeTexImage'); td.image = _image(os.path.join(tex, base + '_diff.jpg'), False)
    tn = nt.nodes.new('ShaderNodeTexImage'); tn.image = _image(os.path.join(tex, base + '_nor.jpg'), True)
    ta = nt.nodes.new('ShaderNodeTexImage'); ta.image = _image(os.path.join(tex, base + '_arm.jpg'), True)
    mix = nt.nodes.new('ShaderNodeMix'); mix.data_type = 'RGBA'; mix.blend_type = 'MULTIPLY'
    mix.inputs[0].default_value = 1.0; mix.inputs[7].default_value = tint
    nt.links.new(td.outputs['Color'], mix.inputs[6]); nt.links.new(mix.outputs[2], b.inputs['Base Color'])
    nm = nt.nodes.new('ShaderNodeNormalMap'); nt.links.new(tn.outputs['Color'], nm.inputs['Color'])
    nt.links.new(nm.outputs['Normal'], b.inputs['Normal'])
    sp = nt.nodes.new('ShaderNodeSeparateColor'); nt.links.new(ta.outputs['Color'], sp.inputs['Color'])
    nt.links.new(sp.outputs['Green'], b.inputs['Roughness']); nt.links.new(sp.outputs['Blue'], b.inputs['Metallic'])
    gn = nt.nodes.new('ShaderNodeGroup'); gn.node_tree = _out_group()
    nt.links.new(sp.outputs['Red'], gn.inputs['Occlusion'])
    return m


def _flat(name, rgba, rough):
    m = bpy.data.materials.new(name); m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = rgba; b.inputs['Roughness'].default_value = rough
    return m


def init(kit_dir, variants_dir, collection, decimation=FAR, seed=7):
    CFG.update(kit=kit_dir, variants=variants_dir, coll=collection, dec=decimation)
    random.seed(seed)
    _import('modular_urban_apartments_facade', 'apt:')
    _import('modular_factory_facade', 'fac:')
    _import('exterior_aircon_unit')
    CFG['mat'] = {
        'hull': (_pbr('city_hull', 'concrete_wall_003', (0.62, 0.6, 0.57, 1)), 3.0),
        'roof': (_pbr('city_roof', 'concrete_wall_003', (0.42, 0.42, 0.42, 1)), 3.0),
        'interior': (_flat('city_interior', (0.035, 0.033, 0.03, 1), 1.0), 1.0),
    }
    CFG['bm'] = {}   # (collection name, material key) -> bmesh: generated boxes go with the row being built


def bb(names):
    mn = Vector((1e9, 1e9, 1e9)); mx = -mn
    for nm in names:
        t = T[nm]
        for c in t.bound_box:
            p = t.matrix_world @ Vector(c)
            mn = Vector(map(min, mn, p)); mx = Vector(map(max, mx, p))
    return mn, mx


BASE_MAT = {'apt': 'modular_urban_apartments_facade_plaster', 'fac': 'modular_factory_facade_brick'}


def _tint_material(kit, name):
    key = kit + ':' + name
    if key in TINTS: return TINTS[key]
    src = bpy.data.materials[BASE_MAT[kit]]
    m = src.copy(); m.name = BASE_MAT[kit] + '_' + name
    for n in m.node_tree.nodes:
        if n.type == 'TEX_IMAGE' and n.image and 'diff' in n.image.name:
            n.image = bpy.data.images.load(os.path.join(CFG['variants'], name + '.jpg'))
    TINTS[key] = m
    return m


def use_tint(kit, tint):
    CURRENT.clear()
    if tint and CFG['variants']: CURRENT[BASE_MAT[kit]] = _tint_material(kit, tint)


def put(name, F, anchor):
    t = T[name]
    o = bpy.data.objects.new(name.split(':')[-1], t.data)
    CFG['coll'].objects.link(o)
    o.matrix_world = F @ Matrix.Translation(-Vector(anchor)) @ t.matrix_world
    if CURRENT:
        for slot in o.material_slots:
            if slot.material and slot.material.name in CURRENT:
                over = CURRENT[slot.material.name]   # read before switching: the object slot starts empty
                slot.link = 'OBJECT'; slot.material = over
    return o


def frame(O, n):
    """Local X along the facade, local -Y out of it (towards n), Z up."""
    n = Vector(n).normalized(); u = Vector((0, 0, 1)).cross(n)
    return Matrix(((u.x, -n.x, 0, O[0]), (u.y, -n.y, 0, O[1]), (0, 0, 1, O[2]), (0, 0, 0, 1)))


def at(F, s, h=0.0, d=0.0): return F @ Matrix.Translation((s, d, h))


def put_group(names, F, mode='floor'):
    mn, mx = bb(names)
    anchor = ((mn.x + mx.x) / 2, mx.y if mode == 'wall' else (mn.y + mx.y) / 2, mn.z)
    return [put(nm, F, anchor) for nm in names]


def _bm(key):
    k = (CFG['coll'].name, key)
    if k not in CFG['bm']:
        bm = bmesh.new(); CFG['bm'][k] = (bm, bm.loops.layers.uv.new('UVMap'))
    return CFG['bm'][k]


def _quad_uv(f, key, lay):
    s = CFG['mat'][key][1]; n = f.normal
    for l in f.loops:
        p = l.vert.co
        if abs(n.z) > 0.7: l[lay].uv = (p.x / s, p.y / s)
        elif abs(n.x) > abs(n.y): l[lay].uv = (p.y / s, p.z / s)
        else: l[lay].uv = (p.x / s, p.z / s)


def box(key, lo, hi, M=None, faces=(0, 1, 2, 3, 4, 5)):
    x0, y0, z0 = lo; x1, y1, z1 = hi
    pts = [(x0, y0, z0), (x1, y0, z0), (x1, y1, z0), (x0, y1, z0), (x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1)]
    if M is not None: pts = [M @ Vector(p) for p in pts]
    bm, lay = _bm(key); vs = [bm.verts.new(p) for p in pts]
    idx = [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]
    for i in faces:
        f = bm.faces.new([vs[j] for j in idx[i]]); f.normal_update(); _quad_uv(f, key, lay)


KIT_INFO = {
    'apt': dict(pier='wall_pier_standard_01', pier_base='dado_pier_pedestal_01', pier_top='crown_pier_pedestal_01',
                dado='dado_standard_standard_01', cornice='cornice_standard_standard_01', cornice_top=None,
                crown='crown_standard_standard_01', standard='standard_standard_01'),
    'fac': dict(pier='wall_pier_standard_01', pier_base='dado_pier_pedestal_01', pier_top='crown_pier_pedestal_01',
                dado='dado_standard_standard_01', cornice='cornice01_standard_standard_01',
                cornice_top='cornice02_standard_standard_01', crown='crown_standard_standard_01',
                standard='standard_standard_01'),
}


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


def building(b, F, nb_left, nb_right):
    kit, N, mods = b['kit'], b['floors'], b['mods']
    K = KIT_INFO[kit]; W = 3 * mods
    use_tint(kit, b.get('tint'))
    for m in range(mods):  # ground floor: plain wall, seen only over the yard wall from high up
        tile(kit, b.get('ground', K['standard']) if m % 2 else K['standard'], F, 3 * m, 0)
        band(kit, K['dado'], F, 3 * m, 0)
    for f in range(1, N):
        for m in range(mods):
            v = b['uppers'](f, m)
            tile(kit, v, F, 3 * m, FLOOR * f)
            if f < N - 1 and random.random() < b.get('ac', 0.12) and ('small' in v or 'offset' in v or 'medium' in v):
                put_group(['exterior_aircon_unit_rusted' if random.random() < 0.5 else 'exterior_aircon_unit'],
                          at(F, 3 * m + 0.45, FLOOR * f + 0.35), 'wall')
    for m in range(mods):
        band(kit, K['cornice'], F, 3 * m, FLOOR, centre=True)
        if K['cornice_top'] and N >= 4: band(kit, K['cornice_top'], F, 3 * m, FLOOR * (N - 1), centre=True)
        band(kit, K['crown'], F, 3 * m, FLOOR * N)
    box('interior', (0.05, BACK, 0.05), (W - 0.05, BACK + 0.05, FLOOR * N - 0.05), F, faces=(2,))
    box('hull', (0.03, BACK + 0.05, 0), (W - 0.03, D, FLOOR * N), F, faces=(3, 4, 5))
    box('roof', (0.03, 0.05, FLOOR * N - 0.02), (W - 0.03, D, FLOOR * N), F, faces=(1,))
    # roof plant: a stair/lift box and an AC unit or two
    if random.random() < 0.6:
        x0 = random.uniform(1, W - 4)
        box('hull', (x0, 3.0, FLOOR * N), (x0 + 2.6, 6.0, FLOOR * N + 2.4), F, faces=(1, 2, 3, 4, 5))
    for _ in range(random.randint(0, 2)):
        p = F @ Vector((random.uniform(1, W - 1), random.uniform(2.5, D - 1), FLOOR * N))
        put_group(['exterior_aircon_unit_rusted'], Matrix.Translation(p) @ Matrix.Rotation(random.uniform(0, 6.3), 4, 'Z'))
    Fm = F.to_3x3()
    for side, nb in (('L', nb_left), ('R', nb_right)):  # side walls standing above the neighbours
        if nb >= N: continue
        Fs = frame(F @ Vector((0, D, 0)), Fm @ Vector((-1, 0, 0))) if side == 'L' else frame(F @ Vector((W, 0, 0)), Fm @ Vector((1, 0, 0)))
        for f in range(nb, N):
            for k in range(3): tile(kit, K['standard'], Fs, 3 * k, FLOOR * f)
        for k in range(3): band(kit, K['crown'], Fs, 3 * k, FLOOR * N)
    CURRENT.clear()
    return W


def pier(kit, F, s, floors, tint=None):
    use_tint(kit, tint)
    K = KIT_INFO[kit]
    for f in range(floors):
        key = kit + ':' + K['pier']; mn, mx = bb([key])
        put(key, at(F, s, FLOOR * f), ((mn.x + mx.x) / 2, 0, mn.z))
    for name, h in ((K['pier_base'], 0), (K['pier_top'], FLOOR * floors)):
        key = kit + ':' + name; mn, mx = bb([key])
        put(key, at(F, s, h), ((mn.x + mx.x) / 2, 0, mn.z))
    CURRENT.clear()


def row(bs, O, n):
    """Buildings side by side from O along the facade direction, fronts facing n. Returns the length."""
    F0 = frame(O, n); s = 0
    for i, b in enumerate(bs):
        nbl = bs[i - 1]['floors'] if i > 0 else 0
        nbr = bs[i + 1]['floors'] if i + 1 < len(bs) else 0
        W = building(b, at(F0, s), nbl, nbr)
        owner = b if i == 0 or b['floors'] >= nbl else bs[i - 1]
        pier(owner['kit'], F0, s, b['floors'] if i == 0 else max(b['floors'], nbl), owner.get('tint'))
        s += W
    pier(bs[-1]['kit'], F0, s, bs[-1]['floors'], bs[-1].get('tint'))
    return s


def apt(mods, floors, style, tint=None, ground='window_centered_large_01'):
    def up(f, m):
        top = f == floors - 1
        if style == 'large':
            if top: return 'window_centered_large_03'
            return 'window_centered_large_02' if f > 1 else 'window_centered_large_01'
        if style == 'double':
            if top: return 'window_centered_double_03'
            return 'window_centered_double_02' if f > 1 else 'window_centered_double_01'
        if top: return 'window_centered_small_03' if m % 2 else 'window_offset_small_05'
        return ('window_centered_small_02' if m % 2 else 'window_offset_small_03') if f > 1 else 'window_centered_small_01'
    return dict(kit='apt', mods=mods, floors=floors, uppers=up, tint=tint, ground=ground)


def fac(mods, floors, style, tint=None):
    suffix = {1: '01', 2: '02', 3: '03', 4: '04', 5: '02', 6: '03', 7: '04', 8: '02'}
    def up(f, m):
        sx = suffix[f]
        if style == 'mix': return ('window_centered_double_' if m % 2 else 'window_centered_medium_') + sx
        if style == 'small': return ('window_offset_small_' + {'01': '01', '02': '03', '03': '05', '04': '07'}[sx]) if m % 3 == 0 else 'window_centered_small_' + sx
        return 'window_centered_large_' + sx
    return dict(kit='fac', mods=mods, floors=floors, uppers=up, tint=tint, ground='window_centered_large_01')


def finish():
    """Writes the generated hull/roof/interior meshes and drops the templates."""
    for (cname, k), (bm, _) in CFG['bm'].items():
        if not bm.faces: continue
        me = bpy.data.meshes.new(cname + '_' + k); bm.to_mesh(me); bm.free()
        o = bpy.data.objects.new(cname + '_' + k, me); bpy.data.collections[cname].objects.link(o)
        o.data.materials.append(CFG['mat'][k][0])
    for o in list(T.values()): bpy.data.objects.remove(o, do_unlink=True)
