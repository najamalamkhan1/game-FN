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
  fl_tol   overhang tolerance in metres (default 0.05)
  fl_fill  minimum horizontal fill for "inside" (default 0.7)
  fl_decor 1  for things with no collision (lamps, cables, signs, decals); the validator
              flags decor that is big enough to look like cover in the play area
"""
import json, os, sys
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


def export(path):
    os.makedirs(os.path.dirname(os.path.abspath(path)), exist_ok=True)
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', export_extras=True,
                              export_apply=False, export_image_format='AUTO')
