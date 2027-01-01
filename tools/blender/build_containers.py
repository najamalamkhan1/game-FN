"""The shipping containers of every map, made in Blender, no downloads:

  blender -b --factory-startup -P tools/blender/build_containers.py

writes public/models/props/container_20.glb and container_40.glb (6.06 and 12.19 m long, 2.5 wide, 2.6 high, doors at +x).
Real sheet: trapezoid folds 36 mm deep, 22 to six metres, as many as the wear picture has (tools/container_wear.py).
Objects: sides, roof, end, doors, frame; open containers leave out end and doors (prop_kit.js).
UVMap: where on the wear picture (6 x 2.6 m). Ink: where on the lettering (12 x 2.6 m). Colour: r shade in the folds, g bare steel, b how open to knocks.
"""
import bpy, math, os
from mathutils import Vector

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
W, H, TILE, N = 2.5, 2.6, 6.0, 22
DEEP = 0.036


class Part:
    def __init__(s): s.v, s.f, s.uv, s.ink, s.c = [], [], [], [], []

    def quad(s, pts, uv, ink, c):
        b = len(s.v); s.v += pts; s.f.append(tuple(range(b, b + len(pts)))); s.uv += uv; s.ink += ink
        s.c += c if isinstance(c, list) else [c] * len(pts)

    def box(s, a, b, c=(1, 0, 1), skip=''):
        """faces of a box from corner a to corner b; wear by metres, no lettering"""
        x0, y0, z0 = a; x1, y1, z1 = b
        for k, q in {'x': [(x1, y0, z0), (x1, y1, z0), (x1, y1, z1), (x1, y0, z1)], 'X': [(x0, y1, z0), (x0, y0, z0), (x0, y0, z1), (x0, y1, z1)],
                     'y': [(x1, y1, z0), (x0, y1, z0), (x0, y1, z1), (x1, y1, z1)], 'Y': [(x0, y0, z0), (x1, y0, z0), (x1, y0, z1), (x0, y0, z1)],
                     'z': [(x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1)], 'Z': [(x0, y1, z0), (x1, y1, z0), (x1, y0, z0), (x0, y0, z0)]}.items():
            if k in skip: continue
            uv = [((p[0] + p[1]) / TILE if k not in 'zZ' else p[0] / TILE, (p[2] if k not in 'zZ' else p[1] + 1.25) / H) for p in q]
            s.quad([Vector(p) for p in q], uv, [(0.5, 0.5)] * 4, c)

    def rod(s, a, b, r, n=8, c=(1, 1, 1)):
        a, b = Vector(a), Vector(b); d = (b - a).normalized(); u = d.cross(Vector((0, 0, 1)) if abs(d.z) < .9 else Vector((0, 1, 0))).normalized(); w = d.cross(u)
        ring = [(u * math.cos(t * math.tau / n) + w * math.sin(t * math.tau / n)) * r for t in range(n)]
        for i in range(n):
            j = (i + 1) % n; q = [a + ring[j], a + ring[i], b + ring[i], b + ring[j]]
            s.quad(q, [((p.x + p.y) / TILE, p.z / H) for p in q], [(0.5, 0.5)] * 4, c)

    def put(s, name, mat):
        me = bpy.data.meshes.new(name); me.from_pydata(s.v, [], s.f); me.update()
        u, k = me.uv_layers.new(name='UVMap'), me.uv_layers.new(name='Ink')
        for i, l in enumerate(me.loops): u.data[i].uv = s.uv[l.vertex_index]; k.data[i].uv = s.ink[l.vertex_index]
        a = me.color_attributes.new('Color', 'FLOAT_COLOR', 'POINT')
        for i, c in enumerate(s.c): a.data[i].color = (*c, 1)
        me.materials.append(mat); o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o)


def folds(length, pitch):
    """the sheet's section along its length: [(way, depth 0..1)]"""
    out = []; n = round(length / pitch)
    for i in range(n):
        a = i * pitch
        out += [(a + pitch * .13, 0), (a + pitch * .37, 1), (a + pitch * .63, 1), (a + pitch * .87, 0)]
    return [(0, 0)] + out + [(length, 0)]


SHADE = lambda d: 1 - .42 * d


def container(L, name):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    mat = bpy.data.materials.new('metal_container'); mat.use_backface_culling = False
    x0, x1, hw = -L / 2, L / 2, W / 2
    FOOT, TOP, POST = .16, .09, .17
    ink_at = lambda m: m if L > 7 or m < 4.3 else m + (12 - L)   # the lettering is laid out for twelve metres; a short one leaves out the empty middle

    sides = Part(); inner = L - 2 * POST; pitch = TILE / N
    prof = folds(inner, inner / round(inner / pitch))
    for s in (1, -1):
        y = s * (hw - .006)
        for (a, da), (b, db) in zip(prof, prof[1:]):
            # read from outside, left to right: along +x on the side facing -y, against it on the other
            X = lambda t: x0 + POST + t
            p = [(X(a), y - s * da * DEEP, FOOT), (X(b), y - s * db * DEEP, FOOT), (X(b), y - s * db * DEEP, H - TOP), (X(a), y - s * da * DEEP, H - TOP)]
            way = [a + POST, b + POST, b + POST, a + POST]; read = way if s < 0 else [L - w for w in way]
            ca, cb = SHADE(da), SHADE(db); low = .72
            c = [(ca * low, 0, .5 - .5 * da), (cb * low, 0, .5 - .5 * db), (cb * .8, 0, .5 - .5 * db), (ca * .8, 0, .5 - .5 * da)]
            uv = [((w - POST) / inner * round(inner / pitch) / N, q[2] / H) for w, q in zip(way, p)]
            ink = [(ink_at(r * (1 if L > 7 else 1)) / 12 if L < 7 else r / L, q[2] / H) for r, q in zip(read, p)]
            # split in three over the height, so the shade at the rails stays near them
            zs = [FOOT, FOOT + .16, H - TOP - .1, H - TOP]
            def at(k, z): q = p[k]; return Vector((q[0], q[1], z))
            for i in range(3):
                za, zb = zs[i], zs[i + 1]; sa = low if i == 0 else 1; sb = .8 if i == 2 else 1
                q = [at(0, za), at(1, za), at(1, zb), at(0, zb)]; cc = [(ca * sa, 0, c[0][2]), (cb * sa, 0, c[1][2]), (cb * sb, 0, c[1][2]), (ca * sb, 0, c[0][2])]
                u = [(uv[0][0], za / H), (uv[1][0], za / H), (uv[1][0], zb / H), (uv[0][0], zb / H)]; k = [(ink[0][0], za / H), (ink[1][0], za / H), (ink[1][0], zb / H), (ink[0][0], zb / H)]
                if s > 0: q, u, k, cc = [x[::-1] for x in (q, u, k, cc)]
                sides.quad(q, u, k, cc)
    sides.put('sides', mat)

    roof = Part(); rp = folds(inner, inner / round(inner / .42))
    for (a, da), (b, db) in zip(rp, rp[1:]):
        z = H - .012; q = [(x0 + POST + a, -hw + .03, z - da * .02), (x0 + POST + b, -hw + .03, z - db * .02), (x0 + POST + b, hw - .03, z - db * .02), (x0 + POST + a, hw - .03, z - da * .02)]
        roof.quad([Vector(p) for p in q], [(p[0] / TILE, (p[1] + hw) / H) for p in q], [(.5, .5)] * 4, [(SHADE(da * .5), 0, .5)] * 4 if da == db else [(SHADE(da * .5), 0, .5), (SHADE(db * .5), 0, .5), (SHADE(db * .5), 0, .5), (SHADE(da * .5), 0, .5)])
    roof.put('roof', mat)

    end = Part(); ew = W - 2 * POST; ep = folds(ew, ew / 9)
    for (a, da), (b, db) in zip(ep, ep[1:]):
        X = lambda d: x0 + .008 + d * .045
        q = [(X(db), -hw + POST + b, FOOT), (X(da), -hw + POST + a, FOOT), (X(da), -hw + POST + a, H - TOP), (X(db), -hw + POST + b, H - TOP)]
        end.quad([Vector(p) for p in q], [((p[1] + 3) / TILE, p[2] / H) for p in q], [(.5, .5)] * 4, [(SHADE(db), 0, .4), (SHADE(da), 0, .4), (SHADE(da), 0, .4), (SHADE(db), 0, .4)])
    end.put('end', mat)

    frame = Part(); E = .0
    for s in (1, -1):
        y0, y1 = sorted((s * hw, s * (hw - .06)))
        frame.box((x0 + POST, y0, .002), (x1 - POST, y1, FOOT), (.9, 0, 1), 'xX'); frame.box((x0 + POST, y0, H - TOP), (x1 - POST, y1, H - .001), (1, 0, 1), 'xX')
        for k in ((-.95, .1), (.6, .1)):                                       # the slots for a fork lift
            a = k[0]; yy = s * (hw + .001); q = [(a, yy, .045), (a + .36, yy, .045), (a + .36, yy, .145), (a, yy, .145)]; q = q if s < 0 else q[::-1]
            frame.quad([Vector(p) for p in q], [(p[0] / TILE, .04) for p in q], [(.5, .5)] * 4, (.06, 0, 0))
        for e in (1, -1):
            px0, px1 = sorted((e * L / 2, e * (L / 2 - POST))); qy0, qy1 = sorted((s * hw, s * (hw - .16)))
            frame.box((px0 + .006 * (e < 0) - .004 * (e > 0), qy0 + .006 * (s < 0), .118), (px1 - .006 * (e > 0) + .004 * (e < 0), qy1 - .006 * (s > 0), H - .118), (.95, 0, 1), 'zZ')
            for z in (0, H - .118):                                            # corner castings, with their holes
                frame.box((px0, qy0, z), (px1, qy1, z + .118), (.9, .55, 1))
                zc = z + .059; yy = s * (hw + .0015); xc = e * (L / 2 - .09); r = [(xc + .042 * math.cos(t * math.tau / 10), yy, zc + .03 * math.sin(t * math.tau / 10)) for t in range(10)]
                r = r if s < 0 else r[::-1]; frame.quad([Vector(p) for p in r], [(0, 0)] * 10, [(.5, .5)] * 10, (.04, 0, 0))
                xx = e * (L / 2 + .0015); yc = s * (hw - .08); r = [(xx, yc + .034 * math.cos(t * math.tau / 10), zc + .036 * math.sin(t * math.tau / 10)) for t in range(10)]
                r = r if e > 0 else r[::-1]; frame.quad([Vector(p) for p in r], [(0, 0)] * 10, [(.5, .5)] * 10, (.04, 0, 0))
    for e in (1, -1):
        a, b = sorted((e * L / 2, e * (L / 2 - .07))); frame.box((a, -hw + .16, .002), (b, hw - .16, FOOT), (.85, 0, 1), 'yY'); frame.box((a, -hw + .16, H - .1), (b, hw - .16, H - .001), (1, 0, 1), 'yY')
    frame.put('frame', mat)

    D = Part(); xd = x1 - .052; gap = .012; dw = hw - .165
    bands = [(FOOT, 0), (.30, 0), (.335, 1), (.66, 1), (.695, 0), (.80, 0), (.835, 1), (1.16, 1), (1.195, 0), (1.33, 0), (1.365, 1), (1.69, 1), (1.725, 0), (1.83, 0), (1.865, 1), (2.19, 1), (2.225, 0), (H - .1, 0)]
    for s in (1, -1):
        for (za, da), (zb, db) in zip(bands, bands[1:]):
            ya, yb = sorted((s * gap, s * dw)); xa, xb = xd - da * .03, xd - db * .03
            q = [(xa, ya, za), (xa, yb, za), (xb, yb, zb), (xb, ya, zb)]
            D.quad([Vector(p) for p in q], [((p[1] + 1.25) / TILE + .4, p[2] / H) for p in q], [((9.55 + (p[1] + 1.22)) / 12, p[2] / H) for p in q], [(SHADE(da * .7), 0, .5)] * 2 + [(SHADE(db * .7), 0, .5)] * 2)
        for y in (s * .30, s * .74):                                           # the bars that lock it, their cams and guides
            D.rod((xd + .026, y, .1), (xd + .026, y, H - .05), .017, 8, (1, 1, .6))
            for z in (.115, H - .075): D.box((xd + .0, y - .05, z - .035), (xd + .05, y + .05, z + .035), (.85, .8, 1), 'X')
            for z in (.52, 1.02, 1.55, 2.05): D.box((xd + .0, y - .035, z - .03), (xd + .047, y + .035, z + .03), (.8, .5, 1), 'X')
        a, b = sorted((s * .30, s * .86)); D.box((xd + .03, a, 1.08), (xd + .05, b, 1.115), (.95, 1, 1)); a, b = sorted((s * .74, s * 1.02)); D.box((xd + .03, a, 1.24), (xd + .05, b, 1.272), (.95, 1, 1))
        for z in (.36, .9, 1.5, 2.2): D.box((xd + .0, min(s * dw, s * (dw - .11)), z - .05), (xd + .034, max(s * dw, s * (dw - .11)), z + .05), (.85, .2, 1), 'X')
        a, b = sorted((s * dw, s * (hw - .158))); D.box((xd - .01, a, FOOT), (xd + .002, b, H - .1), (.12, 0, 0), 'XyY')      # rubber round the doors
    D.box((xd - .012, -gap, FOOT), (xd + .004, gap, H - .1), (.1, 0, 0), 'XyY')
    D.put('doors', mat)
    out = os.path.join(ROOT, 'public', 'models', 'props', name + '.glb')
    bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', export_yup=True, export_animations=False, export_vertex_color='ACTIVE', export_all_vertex_colors=True, export_normals=True, export_materials='EXPORT')
    print(name, sum(len(o.data.polygons) for o in bpy.data.objects), 'faces', os.path.getsize(out))


container(6.0, 'container_20')
container(12.0, 'container_40')
