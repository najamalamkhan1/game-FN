"""Self-test for the Map v2 bridge: builds plain stand-in shapes for every non-wall box, tags them,
exports, so tools/mapv2/validate.mjs can be checked end to end.

  blender -b --python tools/blender/mapv2_selftest.py -- <out.glb> [faults]

With "faults" it plants six known mistakes; the validator must report exactly these:
  exact    crate 0 drawn 30% too big
  air      drum 0 drawn as a thin pole
  ghost    drum 1 drawn wider than its collision
  cover    a decor "car" in the yard with no collision
  untagged a mesh nobody tagged
  missing  barrier 0 not drawn (with --require barrier)
"""
import os, sys, math
import bpy
sys.path.insert(0, os.path.dirname(__file__))
import mapv2_lib as M
from mathutils import Vector

argv = sys.argv[sys.argv.index('--') + 1:]
OUT, FAULTS = argv[0], 'faults' in argv[1:]

bpy.ops.wm.read_factory_settings(use_empty=True)
data = M.load()
mat = bpy.data.materials.new('stand_in')


def cube(name, lo, hi):
    lo, hi = Vector(lo), Vector(hi)
    v = [(x, y, z) for z in (lo.z, hi.z) for y in (lo.y, hi.y) for x in (lo.x, hi.x)]
    f = [(0, 2, 3, 1), (4, 5, 7, 6), (0, 1, 5, 4), (1, 3, 7, 5), (3, 2, 6, 7), (2, 0, 4, 6)]
    me = bpy.data.meshes.new(name); me.from_pydata(v, [], f); me.materials.append(mat)
    ob = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(ob)
    return ob


def cylinder(name, centre, r, z0, z1, n=12):
    v = [(centre.x + r * math.cos(a), centre.y + r * math.sin(a), z) for z in (z0, z1) for a in [i * 2 * math.pi / n for i in range(n)]]
    f = [tuple(range(n))[::-1], tuple(range(n, 2 * n))] + [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)]
    me = bpy.data.meshes.new(name); me.from_pydata(v, [], f); me.materials.append(mat)
    ob = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(ob)
    return ob


first = {}
for g in data['groups']:
    t = g['family']
    nth = first.setdefault(t, 0); first[t] += 1
    if FAULTS and t == 'barrier' and nth == 0:
        continue  # fault: missing
    lo, hi = M.union_bounds(data, g['boxes'])
    name = f'{t}_{nth}'
    if t == 'drum':
        c = (lo + hi) / 2; r = min(hi.x - lo.x, hi.y - lo.y) / 2
        if FAULTS and nth == 0: r *= 0.3  # fault: air
        if FAULTS and nth == 1: r *= 1.4  # fault: ghost
        M.tag(cylinder(name, c, r, lo.z, hi.z), g['boxes'], fit='inside')
        continue
    if FAULTS and t == 'crate' and nth == 0:
        c = (lo + hi) / 2; lo, hi = c + (lo - c) * 1.3, c + (hi - c) * 1.3  # fault: exact
    M.tag(cube(name, lo, hi), g['boxes'], fit='exact')

# decor that is fine: a thin lamp post and a cable high above heads
M.decor(cube('lamp_post', M.g2b(20, 0, 30) - Vector((.1, .1, 0)), M.g2b(20, 6, 30) + Vector((.1, .1, 0))))
M.decor(cube('cable', M.g2b(-10, 6, -40.1), M.g2b(10, 6.05, -39.9)))
if FAULTS:
    M.decor(cube('decor_car', M.g2b(0, 0, 33), M.g2b(4.2, 1.5, 35)))   # fault: cover
    cube('stray_box', M.g2b(30, 0, 40), M.g2b(31, 1, 41))               # fault: untagged

M.export(OUT)
print('SELFTEST exported', OUT, 'faults' if FAULTS else 'clean')
