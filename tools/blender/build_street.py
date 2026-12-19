import bpy, bmesh, sys, random, math
from mathutils import Vector
args = sys.argv[sys.argv.index("--") + 1:]
TEX, OUT = args[0], args[1]
random.seed(11)
bpy.ops.wm.read_factory_settings(use_empty=True)

def img_mat(name, file, rough=0.9, tint=(1, 1, 1, 1)):
    m = bpy.data.materials.new(name); m.use_nodes = True
    nt = m.node_tree; bsdf = nt.nodes["Principled BSDF"]
    t = nt.nodes.new("ShaderNodeTexImage"); t.image = bpy.data.images.load(f"{TEX}/{file}")
    mix = nt.nodes.new("ShaderNodeMix"); mix.data_type = 'RGBA'; mix.blend_type = 'MULTIPLY'
    mix.inputs[0].default_value = 1.0; mix.inputs[7].default_value = tint
    nt.links.new(t.outputs["Color"], mix.inputs[6]); nt.links.new(mix.outputs[2], bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = rough
    return m
def flat_mat(name, color, rough=0.6, metal=0.0, emit=None):
    m = bpy.data.materials.new(name); m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]; b.inputs["Base Color"].default_value = color
    b.inputs["Roughness"].default_value = rough; b.inputs["Metallic"].default_value = metal
    if emit: b.inputs["Emission Color"].default_value = emit; b.inputs["Emission Strength"].default_value = 1.2
    return m

M = {
  'asphalt': img_mat('asphalt', 'asphalt.jpg', 0.95),
  'pave': img_mat('pave', 'pavement.jpg', 0.9),
  'brick1': img_mat('brick1', 'brick.jpg', 0.9),
  'brick2': img_mat('brick2', 'brick.jpg', 0.9, (0.78, 0.72, 0.68, 1)),
  'plaster1': img_mat('plaster1', 'plaster.jpg', 0.95, (0.95, 0.88, 0.76, 1)),
  'plaster2': img_mat('plaster2', 'plaster.jpg', 0.95, (0.72, 0.8, 0.82, 1)),
  'frame': flat_mat('frame', (0.78, 0.76, 0.7, 1), 0.7),
  'dark': flat_mat('dark', (0.08, 0.08, 0.09, 1), 0.7, 0.4),
  'glass': flat_mat('glass', (0.07, 0.1, 0.13, 1), 0.12),
  'glass_lit': flat_mat('glass_lit', (0.5, 0.4, 0.25, 1), 0.3, 0, (1, 0.78, 0.45, 1)),
  'paint': flat_mat('paint', (0.82, 0.8, 0.7, 1), 0.8),
  'metal': flat_mat('metal', (0.16, 0.17, 0.18, 1), 0.5, 0.7),
  'roof': flat_mat('roof', (0.12, 0.12, 0.13, 1), 0.95),
}
TILE = {'asphalt': 6.0, 'pave': 4.0, 'brick1': 2.0, 'brick2': 2.0, 'plaster1': 4.0, 'plaster2': 4.0}
bms = {k: bmesh.new() for k in M}
uvl = {k: bms[k].loops.layers.uv.new("UVMap") for k in M}

def box(mat, x0, y0, z0, x1, y1, z1):
    """axis-aligned box with world-metre UVs so textures keep their real scale"""
    bm = bms[mat]; lay = uvl[mat]; s = TILE.get(mat, 1.0)
    vs = [bm.verts.new(p) for p in [(x0,y0,z0),(x1,y0,z0),(x1,y1,z0),(x0,y1,z0),(x0,y0,z1),(x1,y0,z1),(x1,y1,z1),(x0,y1,z1)]]
    for idx in [(0,3,2,1),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)]:
        f = bm.faces.new([vs[i] for i in idx])
        n = f.normal
        for l in f.loops:
            p = l.vert.co
            if abs(n.z) > 0.5: l[lay].uv = (p.x / s, p.y / s)
            elif abs(n.x) > 0.5: l[lay].uv = (p.y / s, p.z / s)
            else: l[lay].uv = (p.x / s, p.z / s)
def quad_y(mat, x0, x1, z0, z1, y):  # vertical quad facing -Y/+Y given by sign of y handled by caller
    pass

L = 64.0                    # street length (x from -L/2 .. L/2)
R = 5.2                     # half road width (y)
PAVE = 4.0                  # pavement width
# ground: road, kerbs, pavements, markings
box('asphalt', -L/2, -R, -0.30, L/2, R, 0.0)
for s in (-1, 1):
    y0, y1 = (R, R + 0.25) if s > 0 else (-R - 0.25, -R)
    box('pave', -L/2, y0, -0.30, L/2, y1, 0.17)                       # kerb
    y0, y1 = (R + 0.25, R + 0.25 + PAVE) if s > 0 else (-R - 0.25 - PAVE, -R - 0.25)
    box('pave', -L/2, y0, -0.30, L/2, y1, 0.15)                       # pavement
for i in range(-14, 14):                                              # dashed centre line
    box('paint', i * 2.2, -0.08, 0.0, i * 2.2 + 1.2, 0.08, 0.012)
for s in (-1, 1):
    box('paint', -L/2, s * (R - 0.45) - 0.04, 0.0, L/2, s * (R - 0.45) + 0.04, 0.012)   # edge lines

def building(x0, x1, side, depth, floors, wall, trim_wall):
    """side=+1: building on +Y side facing -Y"""
    y_front = side * (R + 0.25 + PAVE)
    y_back = y_front + side * depth
    ya, yb = sorted((y_front, y_back))
    fh = 3.2; H = floors * fh + 0.8
    box(wall, x0, ya, 0.15, x1, yb, H)
    # facade details on the street face
    yf = y_front
    out = -side                       # outward normal (towards street)
    bay = 3.0; nb = int((x1 - x0) // bay)
    margin = ((x1 - x0) - nb * bay) / 2
    for b in range(nb):
        cx = x0 + margin + (b + 0.5) * bay
        for f in range(floors):
            z0 = 0.15 + f * fh
            if f == 0:   # shopfront: big dark glass + frame + door bay
                gx0, gx1, gz0, gz1 = cx - 1.2, cx + 1.2, z0 + 0.35, z0 + 2.6
                lit = random.random() < 0.4
                gm = 'glass_lit' if lit else 'glass'
                box(gm, gx0, min(yf, yf + out * 0.04), gz0, gx1, max(yf, yf + out * 0.04), gz1)
                d = 0.12
                for (a, bb, c, e) in [(gx0 - 0.1, gx0, gz0 - 0.1, gz1 + 0.1), (gx1, gx1 + 0.1, gz0 - 0.1, gz1 + 0.1), (gx0, gx1, gz1, gz1 + 0.12), (gx0, gx1, gz0 - 0.12, gz0)]:
                    box('frame', a, min(yf, yf + out * d), c, bb, max(yf, yf + out * d), e)
                continue
            gx0, gx1 = cx - 0.75, cx + 0.75; gz0, gz1 = z0 + 0.8, z0 + 2.5
            gm = 'glass_lit' if random.random() < 0.12 else 'glass'
            d = 0.14
            ya_, yb_ = sorted((yf, yf + out * 0.05))
            box(gm, gx0, ya_, gz0, gx1, yb_, gz1)                       # glass pane (slightly proud)
            yf0, yf1 = sorted((yf, yf + out * d))
            for (a, bb, c, e) in [(gx0 - 0.12, gx0, gz0 - 0.12, gz1 + 0.12), (gx1, gx1 + 0.12, gz0 - 0.12, gz1 + 0.12), (gx0, gx1, gz1, gz1 + 0.14), (cx - 0.04, cx + 0.04, gz0, gz1)]:
                box('frame', a, yf0, c, bb, yf1, e)
            ys0, ys1 = sorted((yf, yf + out * 0.3))
            box('frame', gx0 - 0.2, ys0, gz0 - 0.2, gx1 + 0.2, ys1, gz0 - 0.1)  # sill
        if random.random() < 0.35 and floors > 2:   # little balcony
            f = random.randint(2, floors - 1); z0 = 0.15 + f * fh
            ys0, ys1 = sorted((yf, yf + out * 0.9))
            box('dark', cx - 1.1, ys0, z0 + 0.05, cx + 1.1, ys1, z0 + 0.15)
            box('metal', cx - 1.1, ys0, z0 + 0.15, cx + 1.1, ys0 + (0.04 if out < 0 else 0.04), z0 + 1.05) if False else None
    # floor-band cornices, main cornice, parapet
    for f in range(1, floors):
        ys0, ys1 = sorted((yf, yf + out * 0.12)); box(trim_wall, x0 - 0.05, ys0, 0.15 + f * fh - 0.15, x1 + 0.05, ys1, 0.15 + f * fh + 0.05)
    ys0, ys1 = sorted((yf, yf + out * 0.5)); box('frame', x0 - 0.1, ys0, H - 0.5, x1 + 0.1, ys1, H)
    box(wall, x0, ya, H, x1, yb, H + 0.7)                                      # parapet block
    box('roof', x0 + 0.25, ya + 0.25, H + 0.69, x1 - 0.25, yb - 0.25, H + 0.72)
    for _ in range(2):                                                          # rooftop kit
        w = random.uniform(1.2, 2.6); cx = random.uniform(x0 + 2, x1 - 2); cy = (ya + yb) / 2 + random.uniform(-1.5, 1.5)
        box('metal', cx - w/2, cy - w/2, H + 0.7, cx + w/2, cy + w/2, H + 0.7 + random.uniform(0.9, 2.2))
    # ground-floor stripe under shopfronts
    ys0, ys1 = sorted((yf, yf + out * 0.08)); box('dark', x0, ys0, 0.15, x1, ys1, 0.35)

lots = [(-32, -20, 6, 'brick1', 'frame'), (-20, -8, 4, 'plaster1', 'frame'), (-8, 6, 5, 'brick2', 'frame'), (6, 20, 3, 'plaster2', 'frame'), (20, 32, 5, 'brick1', 'frame')]
for (a, b, fl, wall, trim) in lots: building(a + 0.1, b - 0.1, +1, 10, fl, wall, trim)
lots2 = [(-32, -18, 4, 'plaster2', 'frame'), (-18, -6, 6, 'brick2', 'frame'), (-6, 8, 3, 'brick1', 'frame'), (8, 21, 5, 'plaster1', 'frame'), (21, 32, 4, 'brick2', 'frame')]
for (a, b, fl, wall, trim) in lots2: building(a + 0.1, b - 0.1, -1, 10, fl, wall, trim)

# street lamps and a few bollards
for s in (-1, 1):
    for x in (-24, -8, 8, 24):
        y = s * (R + 0.25 + 0.7)
        box('metal', x - 0.06, y - 0.06, 0.15, x + 0.06, y + 0.06, 5.6)
        box('metal', x - 0.06, y - 0.06 - (s * 0.0), 5.5, x + 0.06, y - s * 1.1, 5.62)
        box('glass_lit', x - 0.2, y - s * 0.9 - 0.1, 5.4, x + 0.2, y - s * 1.1 + 0.1, 5.5)

for k, bm in bms.items():
    me = bpy.data.meshes.new(k); bm.to_mesh(me); bm.free()
    ob = bpy.data.objects.new(k, me); bpy.context.collection.objects.link(ob); ob.data.materials.append(M[k])
bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', export_apply=True, export_yup=True, export_image_format='JPEG', export_jpeg_quality=80)
tris = sum(len(o.data.polygons) for o in bpy.data.objects)
print("STREET_OK faces=%d" % tris)
