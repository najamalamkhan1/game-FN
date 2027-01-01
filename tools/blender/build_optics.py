# The sights on the guns (public/js/optics.js puts them on): holo (rifle), dot (SMG), prism (machine gun, magnifies), mini (pistol, shotgun).
# Writes public/models/fps/optics.glb: nodes <sight>_<material>. Metres; the origin is the rail under the middle of the sight, +y ahead, +z up.
#   blender -b --factory-startup -P tools/blender/build_optics.py
import bpy, bmesh, math, os
from mathutils import Matrix, Vector
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..')); mm = .001
bpy.ops.object.select_all(action='SELECT'); bpy.ops.object.delete(); S = bpy.context.scene; mats = {}; made = []; cur = ['']
def add(V, F, m, bevel=0, seg=2, smooth=35, at=None):
    me = bpy.data.meshes.new('m'); me.from_pydata([Vector(v) * mm for v in V], [], F); bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(me); bm.free(); o = bpy.data.objects.new('o', me); S.collection.objects.link(o)
    if at: o.matrix_world = at
    if bevel: d = o.modifiers.new('b', 'BEVEL'); d.width = bevel * mm; d.segments = seg; d.limit_method = 'ANGLE'; d.angle_limit = math.radians(25); d.harden_normals = False
    o['m'] = m; o['s'] = cur[0]; o['a'] = smooth; made.append(o); return o
def box(m, x0, x1, y0, y1, z0, z1, b=.6, top=1, toplen=1): # top: how wide the upper face is, as a share
    cx, cy = (x0 + x1) / 2, (y0 + y1) / 2; V = [(x, y, z0) for x in (x0, x1) for y in (y0, y1)] + [(cx + (x - cx) * top, cy + (y - cy) * toplen, z1) for x in (x0, x1) for y in (y0, y1)]
    return add(V, [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)], m, b)
def turn(m, prof, axis='y', at=(0, 0, 0), n=48, knurl=0, smooth=35): # prof: (along, radius)
    V, F = [], []; k = len(prof)
    for i in range(n):
        a = i / n * 2 * math.pi
        for t, r in prof:
            r = r - (knurl if knurl and i % 2 and r > max(q for _, q in prof) * .9 else 0); c, s = math.cos(a) * r, math.sin(a) * r; p = (c, t, s) if axis == 'y' else (t, c, s) if axis == 'x' else (c, s, t); V.append((p[0] + at[0], p[1] + at[1], p[2] + at[2]))
    for i in range(n):
        for j in range(k - 1): F.append((i * k + j, ((i + 1) % n) * k + j, ((i + 1) % n) * k + j + 1, i * k + j + 1))
    return add(V, F, m, smooth=smooth)
def rrect(w, h, r, n=6): # a rounded rectangle, from its right side round
    P = []
    for cx, cz, a0 in ((w / 2 - r, h / 2 - r, 0), (-w / 2 + r, h / 2 - r, 90), (-w / 2 + r, -h / 2 + r, 180), (w / 2 - r, -h / 2 + r, 270)):
        for i in range(n + 1): a = math.radians(a0 + 90 * i / n); P.append((cx + math.cos(a) * r, cz + math.sin(a) * r))
    return P
def frame(m, outer, inner, y0, y1, z, rake=0, b=.5): # a tunnel between two outlines
    n = len(outer); V = []
    for y in (y0, y1):
        for P in (outer, inner): V += [(x, y + rake * q, z + q) for x, q in P]
    F = []
    for i in range(n): j = (i + 1) % n; F += [(i, j, n + j, n + i), (2 * n + i, 3 * n + i, 3 * n + j, 2 * n + j), (i, 2 * n + i, 2 * n + j, j), (n + i, n + j, 3 * n + j, 3 * n + i)]
    return add(V, F, m, b, smooth=40)
def pane(outline, y, z, rake=0, name='glass'): return add([(x, y + rake * q, z + q) for x, q in outline], [tuple(range(len(outline)))], name, smooth=30)
def disc(r, y, z, name='glass', n=40): return pane([(math.cos(i / n * 2 * math.pi) * r, math.sin(i / n * 2 * math.pi) * r) for i in range(n)], y, z, 0, name)
def screw(x, y, z, r=2, axis='x', s=1): turn('steel', [(0, .01), (0, r * .55), (-.5 * s, r * .55), (-.5 * s, r * .6), (0, r * .62), (.9 * s, r), (.9 * s, r * .98), (1.3 * s, r * .8), (1.3 * s, .01)][3:] if False else [(0, r), (1.0 * s, r), (1.4 * s, r * .82), (1.4 * s, r * .5), (.7 * s, r * .5), (.7 * s, .01)], axis, (x, y, z), 18)
def rail(length, w=10.6): # the clamp on the gun's rail
    l = length / 2; box('body', -w, w, -l, l, 0, 5.5, .6, .94); box('body', -w - 2, -w + .5, -l + 3, l - 3, -3.5, 5, .7); box('body', w - .5, w + 2, -l + 3, l - 3, -3.5, 5, .7)
    for y in (-l * .55, l * .55): turn('steel', [(-w - 2.4, .01), (-w - 2.4, 2.6), (w + 2.4, 2.6), (w + 2.4, .01)], 'x', (0, y, 1), 6)

cur[0] = 'holo' # ------------------------------------------------ a holographic sight: a box of a window under a hood
Z = 41; rail(74)
turn('steel', [(-16, .01), (-16, 4), (-13, 4)], 'x', (0, 14, 1), 20); add([(-16.5, 12, -2), (-16.5, 16, -2), (-16.5, 15, 4), (-16.5, 13, 4), (-18, -14, 0), (-18, -14, 4), (-19.5, -14, 0), (-19.5, -14, 4), (-18.5, 12, -1), (-18.5, 15, 4)], [(0, 1, 2, 3), (4, 5, 7, 6), (0, 3, 5, 4), (8, 6, 7, 9), (0, 4, 6, 8), (3, 9, 7, 5)], 'body', .4)
box('body', -15.5, 15.5, -46, 41, 5, 20, 1.6, .97); box('body', -14.5, 14.5, -45, -8, 19, 25.5, 2.2, .86, .94)
for x in (-6.5, 6.5): box('rubber', x - 4.6, x + 4.6, -47.6, -44, 9.5, 17, 1.2)
outer = rrect(44, 41, 8); inner = rrect(34, 27.5, 4.5); frame('body', outer, inner, -6, 38, Z, 0, 1.1); frame('dark', rrect(34.4, 27.9, 4.5), rrect(33.6, 27.1, 4.4), -4.5, 36.5, Z, 0, 0); frame('body', rrect(47, 35, 7), rrect(42, 30, 6), 2, 30, Z - 2, 0, .8)
for s in (-1, 1):
    for y in (6, 25): screw(s * 23.4, y, Z - 12, 2.1, 'x', s)
    box('body', min(s * 21.5, s * 24.2), max(s * 21.5, s * 24.2), 9, 22, Z - 9, Z + 7, .7)
turn('body', [(40, .01), (40, 6.5), (44, 6.5), (45, 5.6), (45, .01)], 'y', (0, 0, 13), 28, .5); turn('steel', [(-12, .01), (-12, 2), (12, 2), (12, .01)], 'x', (0, -30, 22), 8)
pane(rrect(34.5, 28, 4.5), 2, Z); pane(rrect(34.5, 28, 4.5), 32, Z, 0, 'coat')

cur[0] = 'dot' # ------------------------------------------------ a red dot in a short tube
Z = 38; rail(44); box('body', -9.5, 9.5, -19, 19, 5, 24, 1.4, .8, .86); box('body', -7.5, 7.5, -15, 15, 20, 24.5, .8, 1.1, 1)
turn('body', [(-33, 12.6), (-33, 16.2), (-32, 17), (-24, 17), (-23, 15.6), (-10, 15.6), (-9, 16.3), (9, 16.3), (10, 15.6), (22, 15.6), (23, 17), (33, 17), (34, 16.2), (34, 13)], 'y', (0, 0, Z), 64); turn('dark', [(34, 13), (30, 12.4), (-30, 12.2), (-33, 12.6)], 'y', (0, 0, Z), 64)
turn('rubber', [(-34.5, 13), (-34.5, 16.8), (-29, 17.9), (-28, 17.3)], 'y', (0, 0, Z), 64); box('body', -9, 9, -9.5, 9.5, Z + 13, Z + 17.5, 1.2, .9)
turn('body', [(Z + 16, 6.8), (Z + 22, 6.8), (Z + 23, 6), (Z + 23, .01)], 'z', (0, 0, 0), 36, .45); turn('steel', [(Z + 23.1, 4), (Z + 23.1, .01)], 'z', (0, 0, 0), 20)
box('body', 13, 19, -10.5, 10.5, Z - 9, Z + 9, 2); turn('body', [(18, 9), (26, 9), (27, 8.2), (27, .01)], 'x', (0, 0, Z), 40, .5); turn('steel', [(27.1, 5.5), (27.1, .01)], 'x', (0, 0, Z), 24); box('rubber', 26.9, 27.6, -4, 4, Z - .7, Z + .7, .1)
for s in (-1, 1):
    for y in (-12, 12): screw(s * 8.6, y, 15, 2, 'x', s)
disc(12.5, -27, Z); disc(12.9, 28, Z, 'coat')

cur[0] = 'prism' # ------------------------------------------------ a prism sight that magnifies, for the machine gun
Z = 42; rail(88, 11); box('body', -11, 11, -38, 36, 5, 21, 2, .82, .9); box('body', -14.5, 14.5, -27, 27, 20, 26.6, 1.5, .92, .94); [box('body', s * 15.2 - 1.6, s * 15.2 + 1.6, -25, 25, 22, 50, 1.2, .8, .9) for s in (-1, 1)]
turn('body', [(-64, 15.5), (-64, 19.2), (-62, 20.2), (-47, 20.2), (-44, 18), (-30, 16.6), (22, 16.9), (38, 20), (46, 23.2), (68, 23.2), (70, 22.2), (70, 19.6)], 'y', (0, 0, Z), 64); turn('dark', [(70, 19.6), (64, 19), (30, 16), (-20, 15), (-58, 15), (-64, 15.5)], 'y', (0, 0, Z), 64)
turn('rubber', [(-72, 16.6), (-73, 18), (-73, 19.6), (-70, 21.4), (-61, 21.8), (-60, 20.4), (-60, 15.2), (-72, 16.6)], 'y', (0, 0, Z), 64)
for y in (50, 54, 58, 62): turn('body', [(y, 23), (y, 23.9), (y + 2, 23.9), (y + 2, 23)], 'y', (0, 0, Z), 64)
turn('body', [(Z + 16, 9.5), (Z + 20, 9.5), (Z + 21, 8.6), (Z + 21, .01)], 'z', (0, 2, 0), 40, .6); turn('body', [(16, 9.5), (21, 9.5), (22, 8.6), (22, .01)], 'x', (0, 2, Z), 40, .6); turn('body', [(-16, 7), (-18, 7), (-19, 6.2), (-19, .01)], 'x', (0, 2, Z), 36, .5)
box('fiber', -1.7, 1.7, 14, 42, Z + 17.2, Z + 20.6, 1); box('body', -3.6, 3.6, 10, 15, Z + 15, Z + 22, 1); box('body', -3.6, 3.6, 41, 46, Z + 17, Z + 24, 1)
for s in (-1, 1):
    for y in (-26, 24): screw(s * 9.8, y, 14, 2.4, 'x', s)
disc(15.3, -56, Z); disc(19.3, 62, Z, 'coat')

cur[0] = 'mini' # ------------------------------------------------ an open sight, small enough for a pistol's slide
Z = 18.5; box('body', -13.2, 13.2, -23, 21, 0, 7.5, 1.3, .97); box('body', -12, 12, -22, -3, 6.5, 9.8, 1.4, .88, .9)
frame('body', rrect(28, 24, 6.5), rrect(23, 18.6, 4.6), 7.5, 14.5, Z, .09, .7)
for s in (-1, 1): add([(s * 13.6, 9, 7), (s * 13.6, 21, 7), (s * 13.6, 14, 20), (s * 13.6, 10, 20), (s * 11.6, 9, 7), (s * 11.6, 21, 7), (s * 11.6, 14, 20), (s * 11.6, 10, 20)], [(0, 1, 2, 3), (7, 6, 5, 4), (0, 4, 5, 1), (1, 5, 6, 2), (2, 6, 7, 3), (3, 7, 4, 0)], 'body', .5); turn('rubber', [(s * 12.9, 2.9), (s * 14.2, 2.9), (s * 14.6, 2.3), (s * 14.6, .01)], 'x', (0, -12, 4.2), 20)
for x in (-8.5, 8.5): turn('steel', [(9.4, 2.2), (9.9, 2), (9.9, 1.1), (9.2, 1.1), (9.2, .01)], 'z', (x, -12, 0), 18)
turn('body', [(-23.4, 2.6), (-24.2, 2.2), (-24.2, .01)], 'y', (0, 0, 4.6), 20); pane(rrect(23.4, 19, 4.6), 11, Z, .09)

# ---- one mesh a sight and material, with the shade of its corners
bpy.context.view_layer.update(); dg = bpy.context.evaluated_depsgraph_get(); sets = {}
for o in made:
    me = bpy.data.meshes.new_from_object(o.evaluated_get(dg)); me.transform(o.matrix_world); m = o['m']; mats.setdefault(m, bpy.data.materials.get('optic_' + m) or bpy.data.materials.new('optic_' + m)); me.materials.clear(); me.materials.append(mats[m]); me.polygons.foreach_set('use_smooth', [True] * len(me.polygons)); me.set_sharp_from_angle(angle=math.radians(o['a'])); q = bpy.data.objects.new('q', me); S.collection.objects.link(q); sets.setdefault((o['s'], m), []).append(q)
for o in made: bpy.data.objects.remove(o)
final = []
for (s, m), L in sets.items():
    bpy.ops.object.select_all(action='DESELECT'); [q.select_set(True) for q in L]; bpy.context.view_layer.objects.active = L[0]
    if len(L) > 1: bpy.ops.object.join()
    L[0].name = L[0].data.name = f'{s}_{m}'; final.append(L[0])
S.render.engine = 'CYCLES'; S.cycles.samples = 48; S.world = S.world or bpy.data.worlds.new('w'); S.world.light_settings.distance = .03; S.render.bake.target = 'VERTEX_COLORS'
for o in final:
    if o.name.endswith(('glass', 'coat')): continue
    for q in final: q.hide_render = q.name.split('_')[0] != o.name.split('_')[0] or q.name.endswith(('glass', 'coat'))
    o.data.color_attributes.new('Color', 'FLOAT_COLOR', 'CORNER'); bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o; bpy.ops.object.bake(type='AO')
for o in final: o.hide_render = False
print('OPTICS', {o.name: len(o.data.polygons) for o in final}); out = os.path.join(ROOT, 'public', 'models', 'fps', 'optics.glb'); bpy.ops.object.select_all(action='SELECT')
bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', export_animations=False, export_vertex_color='ACTIVE', export_all_vertex_colors=True); print(os.path.getsize(out) // 1024, 'KB')
# a picture to look at: blender ... -- <file.png>
import sys
if '--' in sys.argv:
    for i, k in enumerate(('holo', 'dot', 'prism', 'mini')):
        for o in final:
            if o.name.startswith(k + '_'): o.location.x = (i - 1.5) * .12
    for n, c, r, me_ in (('body', (.018, .018, .02), .45, .3), ('rubber', (.01, .01, .01), .9, 0), ('steel', (.25, .25, .25), .35, 1), ('dark', (.004, .004, .004), .9, 0), ('glass', (.02, .03, .04), .05, 0), ('coat', (.12, .03, .05), .05, .3), ('fiber', (.6, .02, .01), .3, 0)):
        q = mats[n]; q.use_nodes = True; b = q.node_tree.nodes['Principled BSDF']; b.inputs['Base Color'].default_value = (*c, 1); b.inputs['Roughness'].default_value = r; b.inputs['Metallic'].default_value = me_
        if n == 'glass': b.inputs['Alpha'].default_value = .25
    w = S.world; w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (.7, .76, .85, 1); w.node_tree.nodes['Background'].inputs[1].default_value = 1.1; l = bpy.data.lights.new('k', 'AREA'); l.energy = 6; l.size = .4; lo = bpy.data.objects.new('k', l); lo.location = (-.3, -.4, .5); lo.rotation_euler = (Vector((0, 0, 0)) - lo.location).to_track_quat('-Z', 'Y').to_euler(); S.collection.objects.link(lo)
    cam = bpy.data.objects.new('c', bpy.data.cameras.new('c')); cam.data.lens = 55; S.collection.objects.link(cam); S.camera = cam; S.render.engine = 'BLENDER_EEVEE'; S.render.resolution_x = 1600; S.render.resolution_y = 560; S.view_settings.view_transform = 'AgX'
    for j, p in enumerate(((-.22, -.62, .30), (.25, .62, .25))): cam.location = p; cam.rotation_euler = (Vector((0, 0, .025)) - cam.location).to_track_quat('-Z', 'Y').to_euler(); S.render.filepath = sys.argv[sys.argv.index('--') + 1].replace('.png', f'{j}.png'); bpy.ops.render.render(write_still=True)
