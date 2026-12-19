"""Map v2 helpers for Blender build scripts.

Reads build/mapv2/boxes.json (from tools/mapv2/export_boxes.mjs) and tags every visual object
with the collision boxes it stands for, so tools/mapv2/validate.mjs can check the export.

Coordinates: the game is Y-up (three.js); Blender is Z-up. glTF export maps Blender (x, y, z) to
glTF (x, z, -y), so a game point (x, y, z) is Blender (x, -z, y).

Tags (custom properties, exported as glTF node extras with export_extras=True):
  fl_box   "12" or "12,13,14"  indices into MAP_BOXES this object draws
  fl_fit   "exact"   object bounds = union of its boxes (+-tolerance)          e.g. walls, containers
           "inside"  object stays inside its boxes, may be smaller, but must
                     fill at least fl_fill of each horizontal side             e.g. drums, wrecks, trucks
           "top"     a surface on the box's top face, same footprint           e.g. ground on paving slabs
  fl_tol   overhang tolerance in metres (default 0.05)
  fl_fill  minimum horizontal fill for "inside" (default 0.7)
  fl_decor 1  for things with no collision (lamps, cables, signs, decals); the validator
              flags decor that is big enough to look like cover in the play area
"""
import json, os, sys, math
import bpy
from mathutils import Vector

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
DEFAULT_JSON = os.path.join(ROOT, 'build', 'mapv2', 'boxes.json')


def load(path=DEFAULT_JSON):
    if not os.path.exists(path):
        sys.exit(f'{path} missing: run  node tools/mapv2/export_boxes.mjs  first')
    with open(path, encoding='utf-8') as f:
        return json.load(f)


def g2b(x, y, z):
    """Game point -> Blender point."""
    return Vector((x, -z, y))


def box_bounds(b):
    """Game box dict -> Blender (lo, hi) corners."""
    (x0, y0, z0), (x1, y1, z1) = b['min'], b['max']
    return Vector((x0, -z1, y0)), Vector((x1, -z0, y1))


def union_bounds(data, indices):
    lo = Vector((1e9, 1e9, 1e9)); hi = Vector((-1e9, -1e9, -1e9))
    for i in indices:
        a, b = box_bounds(data['boxes'][i])
        lo = Vector(map(min, lo, a)); hi = Vector(map(max, hi, b))
    return lo, hi


def tag(obj, indices, fit='exact', tol=None, fill=None):
    if isinstance(indices, int): indices = [indices]
    obj['fl_box'] = ','.join(str(int(i)) for i in indices)
    obj['fl_fit'] = fit
    if tol is not None: obj['fl_tol'] = float(tol)
    if fill is not None: obj['fl_fill'] = float(fill)
    return obj


def decor(obj):
    obj['fl_decor'] = 1
    return obj


def boxes_of(data, *types, source=None):
    return [b for b in data['boxes'] if b['type'] in types and (source is None or b['source'] == source)]


def groups_of(data, family):
    return [g for g in data['groups'] if g['family'] == family]


# ---------------------------------------------------------------- materials
def _out_group():
    g = bpy.data.node_groups.get('glTF Material Output')
    if g: return g
    g = bpy.data.node_groups.new('glTF Material Output', 'ShaderNodeTree')
    g.interface.new_socket(name='Occlusion', in_out='INPUT', socket_type='NodeSocketFloat')
    return g


_IMG = {}
def image(path, data):
    key = (path, data)
    if key not in _IMG:
        if not os.path.exists(path): sys.exit(f'texture missing: {path}')
        im = bpy.data.images.load(path)
        if data: im.colorspace_settings.name = 'Non-Color'
        _IMG[key] = im
    return _IMG[key]


def pbr(name, diff, nor, arm, tint=None, vcol=False):
    """Principled material from Poly Haven style maps (arm = AO, roughness, metal).
    vcol=True multiplies the base colour by the mesh colour attribute (exported as COLOR_0)."""
    m = bpy.data.materials.new(name); m.use_nodes = True
    nt = m.node_tree; b = nt.nodes['Principled BSDF']
    td = nt.nodes.new('ShaderNodeTexImage'); td.image = image(diff, False)
    tn = nt.nodes.new('ShaderNodeTexImage'); tn.image = image(nor, True)
    ta = nt.nodes.new('ShaderNodeTexImage'); ta.image = image(arm, True)
    col = td.outputs['Color']
    if tint:
        mix = nt.nodes.new('ShaderNodeMix'); mix.data_type = 'RGBA'; mix.blend_type = 'MULTIPLY'
        mix.inputs[0].default_value = 1.0; mix.inputs[7].default_value = tint
        nt.links.new(col, mix.inputs[6]); col = mix.outputs[2]
    if vcol:
        ca = nt.nodes.new('ShaderNodeVertexColor'); ca.layer_name = 'Col'
        mix = nt.nodes.new('ShaderNodeMix'); mix.data_type = 'RGBA'; mix.blend_type = 'MULTIPLY'
        mix.inputs[0].default_value = 1.0
        nt.links.new(col, mix.inputs[6]); nt.links.new(ca.outputs['Color'], mix.inputs[7]); col = mix.outputs[2]
    nt.links.new(col, b.inputs['Base Color'])
    nm = nt.nodes.new('ShaderNodeNormalMap'); nt.links.new(tn.outputs['Color'], nm.inputs['Color'])
    nt.links.new(nm.outputs['Normal'], b.inputs['Normal'])
    sp = nt.nodes.new('ShaderNodeSeparateColor'); nt.links.new(ta.outputs['Color'], sp.inputs['Color'])
    nt.links.new(sp.outputs['Green'], b.inputs['Roughness']); nt.links.new(sp.outputs['Blue'], b.inputs['Metallic'])
    gn = nt.nodes.new('ShaderNodeGroup'); gn.node_tree = _out_group()
    nt.links.new(sp.outputs['Red'], gn.inputs['Occlusion'])
    return m


def flat(name, rgb, rough=0.8, metal=0.0):
    m = bpy.data.materials.new(name); m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*rgb, 1); b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metal
    return m


# ---------------------------------------------------------------- mesh builder (game coordinates in, Blender out)
class Builder:
    """Collects faces in game coordinates (Y up) for one object, one slot per material.
    UVs are world metres / tile, so textures line up across faces and objects.
    mats: {key: (material, tile_u, tile_v)}; colour(p) -> (r,g,b) fills the 'Col' attribute."""

    def __init__(self, name, mats, colour=None):
        import bmesh
        self.name, self.mats, self.colour = name, mats, colour
        self.keys = list(mats)
        self.bm = bmesh.new()
        self.uv = self.bm.loops.layers.uv.new('UVMap')
        self.col = self.bm.loops.layers.color.new('Col') if colour else None

    def quad(self, key, pts, normal, uv=None):
        """pts: game-space corners in order; normal: intended game-space normal (face is flipped to match).
        uv: optional explicit (u, v) per corner, else world-metre projection."""
        _, tu, tv = self.mats[key]
        vs = [self.bm.verts.new(g2b(*p)) for p in pts]
        f = self.bm.faces.new(vs); f.material_index = self.keys.index(key)
        f.normal_update()
        want = g2b(*normal)
        flip = f.normal.dot(want) < 0
        nx, ny, nz = (abs(c) for c in normal)
        for k, l in enumerate(f.loops):
            p = pts[k]
            if uv: u, v = uv[k]
            elif ny >= max(nx, nz): u, v = p[0] / tu, -p[2] / tv
            elif nx >= nz: u, v = (-p[2] if normal[0] > 0 else p[2]) / tu, p[1] / tv
            else: u, v = (p[0] if normal[2] > 0 else -p[0]) / tu, p[1] / tv
            l[self.uv].uv = (u, v)
            if self.col: l[self.col] = (*self.colour(p), 1.0)
        if flip: f.normal_flip()
        return f

    def box(self, key, lo, hi, faces='xXyYzZ'):
        """Axis-aligned box in game space; faces picks sides: x=-X side, X=+X side, etc."""
        (x0, y0, z0), (x1, y1, z1) = lo, hi
        S = {
            'x': ([(x0, y0, z1), (x0, y0, z0), (x0, y1, z0), (x0, y1, z1)], (-1, 0, 0)),
            'X': ([(x1, y0, z0), (x1, y0, z1), (x1, y1, z1), (x1, y1, z0)], (1, 0, 0)),
            'y': ([(x0, y0, z0), (x1, y0, z0), (x1, y0, z1), (x0, y0, z1)], (0, -1, 0)),
            'Y': ([(x0, y1, z1), (x1, y1, z1), (x1, y1, z0), (x0, y1, z0)], (0, 1, 0)),
            'z': ([(x1, y0, z0), (x0, y0, z0), (x0, y1, z0), (x1, y1, z0)], (0, 0, -1)),
            'Z': ([(x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1)], (0, 0, 1)),
        }
        for c in faces: self.quad(key, *S[c])

    def tube(self, key, a, b, r=0.01, sides=4):
        """Thin square tube from game point a to b (wires, bars)."""
        A, B = Vector(a), Vector(b); d = (B - A).normalized()
        s = d.cross(Vector((0, 1, 0)) if abs(d.y) < 0.9 else Vector((1, 0, 0))).normalized(); t = d.cross(s)
        ring = lambda P: [tuple(P + (s * math.cos(k * 2 * math.pi / sides) + t * math.sin(k * 2 * math.pi / sides)) * r) for k in range(sides)]
        ra, rb = ring(A), ring(B)
        for k in range(sides):
            k2 = (k + 1) % sides
            mid = (Vector(ra[k]) + Vector(ra[k2])) / 2 - A
            self.quad(key, [ra[k], ra[k2], rb[k2], rb[k]], tuple(mid), uv=[(0, 0), (1, 0), (1, 1), (0, 1)])

    def build(self):
        me = bpy.data.meshes.new(self.name)
        self.bm.to_mesh(me); self.bm.free()
        for k in self.keys: me.materials.append(self.mats[k][0])
        ob = bpy.data.objects.new(self.name, me); bpy.context.scene.collection.objects.link(ob)
        return ob


def import_template(gltf_path, names=None, decimate_to=None):
    """Imports a glTF, joins its meshes (or only `names`) into one object at the origin and
    returns it, unlinked from the scene, as a template for linked copies."""
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=gltf_path)
    new = [o for o in bpy.data.objects if o not in before]
    keep = [o for o in new if o.type == 'MESH' and (names is None or o.name.split('.')[0] in names)]
    for o in new:
        if o not in keep: bpy.data.objects.remove(o)
    for o in keep:
        mw = o.matrix_world.copy(); o.parent = None; o.matrix_world = mw
    bpy.ops.object.select_all(action='DESELECT')
    for o in keep: o.select_set(True)
    bpy.context.view_layer.objects.active = keep[0]
    if len(keep) > 1: bpy.ops.object.join()
    t = bpy.context.view_layer.objects.active
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    if decimate_to and len(t.data.polygons):
        tris = sum(len(p.vertices) - 2 for p in t.data.polygons)
        if tris > decimate_to:
            mod = t.modifiers.new('dec', 'DECIMATE'); mod.ratio = decimate_to / tris
            bpy.ops.object.modifier_apply(modifier=mod.name)
    for c in list(t.users_collection): c.objects.unlink(t)
    return t


def place(template, name, game_pos, inward, up_offset=0.0):
    """Linked copy of a template whose front faces local -Y (Poly Haven catalog convention),
    with its back at game_pos and its front facing the game-space direction `inward`."""
    from mathutils import Matrix
    n = g2b(*inward).normalized(); Z = Vector((0, 0, 1)); u = Z.cross(n)
    R = Matrix(((u.x, -n.x, 0), (u.y, -n.y, 0), (u.z, -n.z, 1))).to_4x4()
    ob = bpy.data.objects.new(name, template.data); bpy.context.scene.collection.objects.link(ob)
    ob.matrix_world = Matrix.Translation(g2b(*game_pos) + Vector((0, 0, up_offset))) @ R
    return ob


def export(path):
    os.makedirs(os.path.dirname(os.path.abspath(path)), exist_ok=True)
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', export_extras=True,
                              export_apply=False, export_image_format='AUTO',
                              export_vertex_color='ACTIVE')
