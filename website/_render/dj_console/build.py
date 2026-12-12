"""Build the SURGE console in Blender from console_core, export GLB + controls.json, render.

python website/_render/blender.py -b -P dj_console/build.py -- [export] [top] [hero] [--hero-spp 192] [--scale 1.0]
"""
import json, math, os, sys
import bpy, bmesh
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import console_core as cc

SURGE = os.path.abspath(os.path.join(HERE, '..', '..', '..'))
TEX = os.path.join(HERE, 'tex')
OUT3D = os.path.join(SURGE, 'website', 'assets', '3d')
PROOF = os.path.join(SURGE, '_swarm', 'task-59')
argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else ['export']


def opt(name, default):
    return type(default)(argv[argv.index(name) + 1]) if name in argv else default


bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
S = 0.001
TILT = math.atan2(cc.POD_Z1 - cc.POD_Z0, cc.POD_Y1 - cc.POD_Y0)
_img = {}


# --------------------------------------------------------------------------- materials
def image(fn, data=False):
    if fn not in _img:
        _img[fn] = bpy.data.images.load(os.path.join(TEX, fn))
        if data:
            _img[fn].colorspace_settings.name = 'Non-Color'
    return _img[fn]


def mat(name, color=(.02, .02, .022), metal=0.0, rough=0.5, emit=None, strength=0.0, tex=None, etex=None,
        ntex=None, spec=0.5, coat=0.0):
    if name in bpy.data.materials:
        return bpy.data.materials[name]
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    b = nt.nodes.get('Principled BSDF')

    def put(k, v):
        if k in b.inputs:
            b.inputs[k].default_value = v
    put('Base Color', (*color, 1))
    put('Metallic', metal)
    put('Roughness', rough)
    put('Specular IOR Level', spec)
    put('Coat Weight', coat)
    put('Coat Roughness', 0.08)
    for fn, sock in ((tex, 'Base Color'), (etex, 'Emission Color')):
        if fn:
            t = nt.nodes.new('ShaderNodeTexImage')
            t.image = image(fn)
            t.extension = 'EXTEND'
            nt.links.new(t.outputs['Color'], b.inputs[sock])
    if ntex:
        t = nt.nodes.new('ShaderNodeTexImage')
        t.image = image(ntex, True)
        nm = nt.nodes.new('ShaderNodeNormalMap')
        nm.inputs['Strength'].default_value = 0.9
        nt.links.new(t.outputs['Color'], nm.inputs['Color'])
        nt.links.new(nm.outputs['Normal'], b.inputs['Normal'])
    if emit is not None:
        put('Emission Color', (*emit, 1))
    put('Emission Strength', strength)
    return m


RED = (0.768, 0.0075, 0.0137)
BONE = (0.72, 0.68, 0.6)
M_plate = mat('plate_anodised', metal=0.55, rough=0.42, tex='top_plate.png')
M_body = mat('body_anodised', (.012, .012, .013), metal=0.85, rough=0.36)
M_chrome = mat('chrome', (.72, .72, .74), metal=1.0, rough=0.13)
M_steel = mat('dark_steel', (.16, .16, .175), metal=1.0, rough=0.3)
M_cap = mat('cap_print', metal=0.3, rough=0.38, tex='top_plate.png', coat=0.2)
M_rubber = mat('rubber', (.008, .008, .009), rough=0.55, spec=0.3)
M_hole = mat('recess', (.002, .002, .002), rough=0.8, spec=0.1)
M_white = mat('pointer', BONE, rough=0.4)
M_glass = mat('screen_bezel', (.004, .004, .005), rough=0.08, spec=0.4)


# --------------------------------------------------------------------------- geometry
class Part:
    """Collects faces (in mm, control-local) with material slots, then becomes one object."""

    def __init__(self):
        self.v, self.f, self.fm, self.uv, self.mats, self.smooth = [], [], [], [], [], []

    def slot(self, m):
        if m not in self.mats:
            self.mats.append(m)
        return self.mats.index(m)

    def face(self, pts, m, uv=None, smooth=False):
        base = len(self.v)
        self.v += [tuple(p) for p in pts]
        self.f.append(list(range(base, base + len(pts))))
        self.fm.append(self.slot(m))
        self.uv.append(uv)
        self.smooth.append(smooth)

    def prism(self, outline, z0, z1, side, top=None, bevel=0.0, uvf=None, smooth=False):
        """Extrude a CCW outline; optional chamfer at the top edge; top gets uvf(x, y)."""
        n = len(outline)
        cx = sum(p[0] for p in outline) / n
        cy = sum(p[1] for p in outline) / n
        inner = []
        for x, y in outline:
            dx, dy = x - cx, y - cy
            L = math.hypot(dx, dy) or 1
            k = max(0.0, 1 - bevel / L)
            inner.append((cx + dx * k, cy + dy * k))
        ztop = z1 - bevel
        for i in range(n):
            a, b = outline[i], outline[(i + 1) % n]
            self.face([(a[0], a[1], z0), (b[0], b[1], z0), (b[0], b[1], ztop), (a[0], a[1], ztop)], side, smooth=smooth)
            if bevel:
                ia, ib = inner[i], inner[(i + 1) % n]
                self.face([(a[0], a[1], ztop), (b[0], b[1], ztop), (ib[0], ib[1], z1), (ia[0], ia[1], z1)], side, smooth=smooth)
        pts = [(x, y, z1) for x, y in inner]
        self.face(pts, top or side, [uvf(x, y) for x, y in inner] if uvf else None)

    def ring(self, r0, r1, z0, z1, m, n=48, cx=0.0, cy=0.0, bevel=0.0):
        """Annulus r0..r1 with walls."""
        for i in range(n):
            a, b = 2 * math.pi * i / n, 2 * math.pi * (i + 1) / n
            ca, sa, cb, sb = math.cos(a), math.sin(a), math.cos(b), math.sin(b)
            p = lambda r, c, s, z: (cx + r * c, cy + r * s, z)
            self.face([p(r1, ca, sa, z0), p(r1, cb, sb, z0), p(r1, cb, sb, z1 - bevel), p(r1, ca, sa, z1 - bevel)], m, smooth=True)
            self.face([p(r1, ca, sa, z1 - bevel), p(r1, cb, sb, z1 - bevel), p(r1 - bevel, cb, sb, z1), p(r1 - bevel, ca, sa, z1)], m, smooth=True)
            self.face([p(r1 - bevel, ca, sa, z1), p(r1 - bevel, cb, sb, z1), p(r0 + bevel, cb, sb, z1), p(r0 + bevel, ca, sa, z1)], m)
            self.face([p(r0 + bevel, ca, sa, z1), p(r0 + bevel, cb, sb, z1), p(r0, cb, sb, z1 - bevel), p(r0, ca, sa, z1 - bevel)], m, smooth=True)
            self.face([p(r0, cb, sb, z0), p(r0, ca, sa, z0), p(r0, ca, sa, z1 - bevel), p(r0, cb, sb, z1 - bevel)], m, smooth=True)

    def box(self, cx, cy, w, d, z0, z1, side, top=None, r=0.0, bevel=0.0, uvf=None):
        self.prism(rrect(cx, cy, w, d, r), z0, z1, side, top, bevel, uvf)

    def obj(self, name, loc=(0, 0, 0), tilt=0.0, mesh=None):
        if mesh is None:
            mesh = bpy.data.meshes.new(name)
            mesh.from_pydata([(x * S, y * S, z * S) for x, y, z in self.v], [], self.f)
            for m in self.mats:
                mesh.materials.append(m)
            uvl = mesh.uv_layers.new(name='UVMap')
            for i, p in enumerate(mesh.polygons):
                p.material_index = self.fm[i]
                p.use_smooth = self.smooth[i]
                if self.uv[i]:
                    for j, li in enumerate(p.loop_indices):
                        uvl.data[li].uv = self.uv[i][j]
            bm = bmesh.new()
            bm.from_mesh(mesh)
            bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.00001)
            bm.to_mesh(mesh)
            bm.free()
            mesh.set_sharp_from_angle(angle=math.radians(38))
        o = bpy.data.objects.new(name, mesh)
        scene.collection.objects.link(o)
        o.location = [v * S for v in loc]
        o.rotation_euler = (tilt, 0, 0)
        return o


def circle(r, n=40, cx=0.0, cy=0.0):
    return [(cx + r * math.cos(2 * math.pi * i / n), cy + r * math.sin(2 * math.pi * i / n)) for i in range(n)]


def rrect(cx, cy, w, d, r, k=4):
    if r <= 0:
        return [(cx - w / 2, cy - d / 2), (cx + w / 2, cy - d / 2), (cx + w / 2, cy + d / 2), (cx - w / 2, cy + d / 2)]
    r = min(r, w / 2 - .01, d / 2 - .01)
    out = []
    for qx, qy, a0 in ((1, -1, -90), (1, 1, 0), (-1, 1, 90), (-1, -1, 180)):
        ox, oy = cx + qx * (w / 2 - r), cy + qy * (d / 2 - r)
        for i in range(k + 1):
            a = math.radians(a0 + 90 * i / k)
            out.append((ox + r * math.cos(a), oy + r * math.sin(a)))
    return out


def planar(x, y):
    return ((x + cc.HW) / cc.W, (y + cc.HD) / cc.D)


def puv(c, scale_y=1.0):
    """UV for a cap drawn in control-local coordinates: print lands where the legend was drawn."""
    return lambda x, y: planar(c['x'] + x, c['y'] + y * scale_y)


# --------------------------------------------------------------------------- static body
def build_body():
    p = Part()
    body = rrect(0, (cc.BODY_Y1 - cc.HD) / 2, cc.W, cc.BODY_Y1 + cc.HD, 12, k=6)
    p.prism(body, -cc.BODY_H, -7.0, M_body)
    # waist shadow line then the top deck with a chrome edge
    p.prism(rrect(0, (cc.BODY_Y1 - cc.HD) / 2, cc.W - 3, cc.BODY_Y1 + cc.HD - 3, 11, k=6), -7.0, -5.6, M_hole)
    p.prism(body, -5.6, 0.0, M_body, M_plate, bevel=1.4, uvf=planar)
    p.obj('body')
    # screen pod
    q = Part()
    out = cc.POD_OUTLINE
    n = len(out)
    top = [(x, y, cc.surface_z(x, max(y, cc.POD_Y0 + 1e-3))) for x, y in out]
    for i in range(n):
        a, b = out[i], out[(i + 1) % n]
        q.face([(a[0], a[1], -30), (b[0], b[1], -30), top[(i + 1) % n], top[i]], M_body)
    q.face(top, M_plate, [planar(x, y) for x, y in out])
    q.face([(x, y, -30) for x, y in reversed(out)], M_body)
    q.obj('screen_pod')
    # feet
    f = Part()
    for x in (-320, 320):
        for y in (-200, 110):
            f.ring(0.5, 15, -cc.BODY_H - 9, -cc.BODY_H, M_rubber, n=32, cx=x, cy=y, bevel=2)
    f.obj('feet')


def onsurf(x, y, lift=0.0):
    z = cc.surface_z(x, y)
    return (x, y, z + lift), (TILT if z else 0.0)


def static_detail(c, i):
    """Recesses, collars and slots that do not move."""
    k, x, y = c['kind'], c['x'], c['y']
    w, d = cc.kind_size(c)
    loc, tilt = onsurf(x, y)
    p = Part()
    if k == 'fader':
        sw, sd = c['slot']
        p.box(0, 0, sw + 1, sd + 3, -1.0, 0.25, M_chrome, M_hole, r=1.2)
        name = 'slot_' + c['id']
    elif k == 'switch3':
        p.box(0, 0, w + 2, d + 2, -1.0, 1.4, M_steel, r=2.0, bevel=0.6)
        p.box(0, 0, w - 4, d - 6, 1.4, 1.5, M_hole, r=1.0)
        name = 'base_' + c['id']
    elif k in ('btn', 'btn_big'):
        if 'w' in c:
            p.box(0, 0, w + 2.2, d + 2.2, -1.0, 0.7, M_hole, r=2.0, bevel=0.3)
        else:
            p.ring(w / 2 + 0.2, w / 2 + 1.7, -1.0, 1.2 if k == 'btn' else 2.4, M_chrome if k == 'btn_big' else M_steel, n=48 if k == 'btn_big' else 28, bevel=0.5)
        name = 'collar_' + c['id']
    elif k in ('knob', 'selector'):
        p.ring(0.5, w / 2 + 0.6, -1.0, 1.2, M_hole, n=28)
        name = 'washer_' + c['id']
    elif k == 'encoder':
        p.ring(w / 2 - 1.0, w / 2 + 3.5, -1.0, 4.0, M_body, n=48, bevel=1.2)
        name = 'collar_' + c['id']
    elif k == 'jog':
        p.ring(cc.JOG_R + 0.8, cc.JOG_BASE_R + 1.0, -1.0, 8.0, M_body, n=96, bevel=1.6)
        p.ring(cc.JOG_BASE_R - 2.2, cc.JOG_BASE_R - 1.4, 8.0, 8.5, mat('led_' + c['id'] + '_ring', RED, rough=.3, emit=RED, strength=1.0), n=96)
        p.ring(0.5, cc.JOG_R + 1.0, -1.0, 1.0, M_hole, n=96)
        p.ring(29.2, 31.5, 1.0, 21.5, M_chrome, n=72, bevel=0.6)
        name = 'base_' + c['id']
    else:
        return
    p.obj(name, loc, tilt)


# --------------------------------------------------------------------------- controls
_knob_mesh = {}


def knurl(r, teeth, depth):
    n = teeth * 4
    return [((r - (depth if i % 4 in (2, 3) else 0)) * math.cos(2 * math.pi * i / n),
             (r - (depth if i % 4 in (2, 3) else 0)) * math.sin(2 * math.pi * i / n)) for i in range(n)]


def knob_part(dia, h, kind):
    p = Part()
    r = dia / 2
    p.prism(circle(r, 36), 0.8, 3.2, M_rubber, bevel=0.6, smooth=True)
    p.prism(knurl(r * 0.84, 24, r * 0.05), 3.2, h - 1.0, M_chrome)
    p.prism(circle(r * 0.8, 36), h - 1.0, h, M_chrome, M_steel, bevel=0.9, smooth=True)
    if kind == 'selector':
        p.box(0, r * 0.12, r * 0.34, r * 1.5, h, h + 2.4, M_chrome, r=0.8, bevel=0.5)
        p.box(0, r * 0.62, r * 0.1, r * 0.4, h + 2.4, h + 2.5, M_white)
    else:
        p.box(0, r * 0.47, max(0.8, r * 0.11), r * 0.62, h, h + 0.15, M_white)
    return p


def control(c):
    k, name = c['kind'], c['id']
    x, y = c['x'], c['y']
    w, d = cc.kind_size(c)
    h = c.get('h', 3.0)
    loc, tilt = onsurf(x, y)
    p = Part()
    led = mat('led_' + name, (.09, .002, .003), rough=.25, emit=RED, strength=0.9) if c.get('led') == 'red' else None
    if c.get('face'):  # first: rear USB-B shares kind jack_usb with the top USB ports
        return face_control(c)
    if k in ('knob', 'selector'):
        key = (k, round(w, 1), round(h, 1))
        if key not in _knob_mesh:
            _knob_mesh[key] = knob_part(w, h, k).obj(name, loc, tilt)
            return _knob_mesh[key]
        return Part().obj(name, loc, tilt, mesh=_knob_mesh[key].data)
    if k == 'encoder':
        r = w / 2
        p.prism(knurl(r, 40, 1.0), 4.0, h - 2, M_chrome)
        p.prism(circle(r - 1.6, 56), h - 2, h, M_chrome, M_steel, bevel=1.4, smooth=True)
        p.ring(r * 0.42, r * 0.5, h, h + 0.8, M_chrome, n=48, bevel=0.3)
        p.ring(0.3, 1.4, h, h + 0.3, M_white, n=16, cx=0, cy=r * 0.68)
    elif k in ('btn', 'btn_big'):
        if 'w' in c:
            p.box(0, 0, w, d, 0.0, h, M_rubber, M_cap, r=min(1.6, d / 4), bevel=0.5, uvf=puv(c))
            if led:
                p.box(0, -d / 2 + 0.9, w * 0.62, 0.8, h, h + 0.06, led)
        else:
            r = w / 2
            if k == 'btn_big':
                p.ring(r * 0.86, r, 0.0, h - 0.6, M_chrome, n=56, bevel=0.8)
                p.ring(r * 0.77, r * 0.86, 0.0, h - 0.9, led, n=56)
                p.prism(circle(r * 0.77, 56), 0.0, h, M_rubber, M_cap, bevel=0.8, uvf=puv(c))
            else:
                if led:
                    p.ring(r * 0.66, r * 0.86, 0.0, h - 0.5, led, n=28)
                    p.prism(circle(r * 0.66, 28), 0.0, h, M_rubber, M_cap, bevel=0.4, uvf=puv(c))
                    p.ring(r * 0.86, r, 0.0, h - 0.2, M_chrome, n=28, bevel=0.35)
                else:
                    p.prism(circle(r, 28), 0.0, h, M_chrome, M_cap, bevel=0.6, uvf=puv(c))
    elif k == 'pad':
        pm = mat('pad_' + name, (.07, .003, .004), rough=.38, emit=RED, strength=0.22)
        p.box(0, 0, w, d, 0.0, h - 0.7, M_rubber, r=2.6, bevel=0.4)
        p.box(0, 0, w - 2.2, d - 2.2, h - 0.7, h, pm, r=2.0, bevel=0.45)
    elif k == 'fader':
        cw, cd, ch = c['cap']
        hx = c['home'] if c['axis'] == 'x' else 0
        hy = c['home'] if c['axis'] == 'y' else 0
        loc, tilt = onsurf(x + hx, y + hy)
        if c['axis'] == 'y':
            p.box(0, 0, cw, cd * 0.62, ch - 7, ch - 3, M_chrome, r=1.5, bevel=0.6)
            p.box(0, 0, cw, cd * 0.30, ch - 3, ch, M_chrome, r=1.0, bevel=0.6)
            p.box(0, 0, cw * 0.82, 1.0, ch, ch + 0.12, M_white if not c['id'].endswith('tempo') else mat('tempo_line', RED, rough=.35, emit=RED, strength=1.0))
            p.box(0, 0, 2.0, 6, 0.3, ch - 7, M_steel)
        else:
            p.box(0, 0, cw * 0.66, cd, ch - 7, ch - 3, M_chrome, r=1.5, bevel=0.6)
            p.box(0, 0, cw * 0.32, cd, ch - 3, ch, M_chrome, r=1.0, bevel=0.6)
            p.box(0, 0, 1.0, cd * 0.82, ch, ch + 0.12, M_white)
            p.box(0, 0, 6, 2.0, 0.3, ch - 7, M_steel)
    elif k == 'switch3':
        p.box(0, 0, 5.0, max(5.0, d - 6.5), 1.0, 6.5, M_chrome, r=0.9, bevel=0.6)
    elif k == 'jog':
        r = cc.JOG_R
        p.ring(r - 8.5, r, 9.0, 17.0, M_rubber, n=120, bevel=1.0)
        p.prism(knurl(r + 0.6, 120, 0.7), 11.0, 15.0, M_steel)
        p.ring(r - 10.0, r - 8.5, 9.0, 19.0, M_chrome, n=96, bevel=0.6)
        jm = mat('jog_thorn', metal=0.92, rough=0.26, tex='jog_top_color.png', ntex='jog_top_normal.png')
        Rt = r - 10.0
        n = 120
        for i in range(n):
            a, b = 2 * math.pi * i / n, 2 * math.pi * (i + 1) / n
            pts = [(31.8 * math.cos(a), 31.8 * math.sin(a), 19.0), (Rt * math.cos(a), Rt * math.sin(a), 18.4),
                   (Rt * math.cos(b), Rt * math.sin(b), 18.4), (31.8 * math.cos(b), 31.8 * math.sin(b), 19.0)]
            p.face(pts, jm, [(0.5 + q[0] / (2 * Rt), 0.5 + q[1] / (2 * Rt)) for q in pts], smooth=True)
        p.ring(31.6, 34.0, 1.0, 20.4, M_chrome, n=96, bevel=0.6)
    elif k == 'jogdisp':
        loc = (x, y, cc.surface_z(x, y))
        pts = [(a, b, 21.0) for a, b in circle(29.2, 64)]
        dm = mat('jog_screen_' + name, (.001, .001, .001), rough=.06, etex='jog_display.png', strength=1.1, spec=0.03)
        p.face(pts, dm, [(0.5 + a / 58.4, 0.5 + b / 58.4) for a, b, _ in pts])
    elif k == 'screen':
        sm = mat('screen_canvas', (.001, .001, .001), rough=.07, etex='screen_ui.png', strength=1.0, spec=0.03)
        hw, hd = w / 2, d / 2 * math.cos(TILT) * 1.0
        hl = d / 2
        p.face([(-hw, -hl, 0.7), (hw, -hl, 0.7), (hw, hl, 0.7), (-hw, hl, 0.7)], sm, [(0, 0), (1, 0), (1, 1), (0, 1)])
        o = p.obj(name, loc, tilt)
        b = Part()
        b.box(0, 0, w + 12, d + 9, -1.0, 0.5, M_chrome, M_glass, r=4.0, bevel=0.3)
        b.obj('screen_frame', loc, tilt)
        return o
    elif k == 'meter':
        cols = 2 if name == 'master_meter' else 1
        for i in range(c['segs']):
            col = RED if i >= c['segs'] - 2 else BONE
            sm = mat('seg_%s_%d' % (name, i), tuple(v * .12 for v in col), rough=.3, emit=col, strength=2.4 if i < 7 else 0.12)
            yy = (i - (c['segs'] - 1) / 2) * c['pitch']
            for j in range(cols):
                p.box((j - (cols - 1) / 2) * 3.4, yy, 1.8 if cols == 2 else 2.2, c['pitch'] * 0.72, 0.0, 0.5, sm)
    elif k == 'indicator':
        p.box(0, 0, max(w, 2), max(d, 2), 0.0, 0.8, led or M_white, r=0.6)
    elif k == 'jack_usb':
        p.box(0, 0, w, d, 0.0, 2.2, M_chrome, r=2.0, bevel=0.5)
        p.box(0, 0, w - 4, d - 4, 2.2, 2.35, M_hole, r=1.2)
        p.box(0, 3, w * 0.55, 3.4, 2.35, 2.7, M_steel, r=0.5)
    else:
        return face_control(c)
    return p.obj(name, loc, tilt)


def face_control(c):
    """Front/rear panel connectors: built facing +Z, then turned onto the panel."""
    k, name, x = c['kind'], c['id'], c['x']
    p = Part()
    r = {'jack_xlr': 11.0, 'jack_rca': 5.5, 'jack_635': 7.5, 'jack_35': 4.0, 'jack_usb': 7.0, 'jack_slot': 9.0, 'button': 7.0}[k]
    if k in ('jack_usb', 'jack_slot'):
        p.box(0, 0, r * 2, r * 1.3, 0.0, 1.6, M_chrome, r=1.5, bevel=0.4)
        p.box(0, 0, r * 2 - 3, r * 1.3 - 3, 1.6, 1.7, M_hole, r=0.8)
    elif k == 'button':
        p.ring(r, r + 1.6, 0.0, 2.0, M_chrome, n=28, bevel=0.4)
        p.prism(circle(r, 28), 0.0, 3.0, M_rubber, bevel=0.8)
    else:
        p.ring(r * 0.55, r, 0.0, 3.0, M_chrome, n=28, bevel=0.6)
        p.prism(circle(r * 0.55, 20), 0.0, 0.6, M_hole)
    o = p.obj(name)
    front = c['face'] == 'front'
    o.location = (x * S, (-cc.HD if front else cc.BODY_Y1) * S, -34 * S)
    o.rotation_euler = (math.radians(90 if front else -90), 0, 0)
    return o


def front_logo():
    m = bpy.data.materials.new('front_logo')
    m.use_nodes = True
    nt = m.node_tree
    b = nt.nodes.get('Principled BSDF')
    t = nt.nodes.new('ShaderNodeTexImage')
    t.image = image('front_logo.png')
    nt.links.new(t.outputs['Color'], b.inputs['Base Color'])
    nt.links.new(t.outputs['Alpha'], b.inputs['Alpha'])
    b.inputs['Metallic'].default_value = 0.8
    b.inputs['Roughness'].default_value = 0.3
    img = image('front_logo.png')
    w = 92.0
    h = w * img.size[1] / img.size[0]
    p = Part()
    y = -cc.HD - 0.15
    p.face([(-w / 2, y, -34 - h / 2), (w / 2, y, -34 - h / 2), (w / 2, y, -34 + h / 2), (-w / 2, y, -34 + h / 2)], m, [(0, 0), (1, 0), (1, 1), (0, 1)])
    p.obj('front_wordmark')


build_body()
front_logo()
CONTROLS = {}
for i, c in enumerate(cc.build()):
    if not c.get('face'):
        static_detail(c, i)
    CONTROLS[c['id']] = control(c)
for n, o in CONTROLS.items():
    assert o.name == n, (o.name, n)
# everything that never moves becomes one mesh: far fewer draw calls in the browser
static = [o for o in scene.collection.objects if o.type == 'MESH' and o.name not in CONTROLS]
with bpy.context.temp_override(active_object=static[0], selected_editable_objects=static):
    bpy.ops.object.join()
static[0].name = 'static_body'
tris = sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in scene.collection.objects if o.type == 'MESH')
print('OBJECTS', len(scene.collection.objects), 'CONTROLS', len(CONTROLS), 'TRIS', tris)


# --------------------------------------------------------------------------- export
if 'export' in argv:
    os.makedirs(OUT3D, exist_ok=True)
    glb = os.path.join(OUT3D, 'dj_console.glb')
    bpy.ops.export_scene.gltf(filepath=glb, export_format='GLB', export_yup=True, export_image_format='JPEG',
                              export_jpeg_quality=86, export_apply=False, export_cameras=False, export_lights=False)
    reg = cc.registry()
    doc = dict(
        model='SURGE DJ console', units='glb in metres, y-up; positions in this file in mm (x right, y away from the DJ, z up)',
        footprint_mm=[cc.W, cc.D], max_height_mm=cc.H_TOTAL,
        how_to_move=dict(press='node.position += axis_local_gltf (rotated by node.quaternion) * depth',
                         rotate='rotate about the node local axis_local_gltf; clockwise_positive means angle = -deg',
                         slide='node is exported at motion.home; offset = (value - home) mm along axis_local_gltf',
                         emissive='set emissiveIntensity on materials led_<name>, pad_<name>, seg_<meter>_<i>',
                         screen='node "screen": UV 0-1, replace emissiveMap with a canvas texture (16:10, 1280x800)'),
        controls=reg)
    with open(os.path.join(OUT3D, 'controls.json'), 'w', encoding='utf-8') as f:
        json.dump(doc, f, indent=1)
    print('GLB', os.path.getsize(glb), 'controls', len(reg))


# --------------------------------------------------------------------------- renders
def gpu():
    scene.render.engine = 'CYCLES'
    prefs = bpy.context.preferences.addons['cycles'].preferences
    for t in ('OPTIX', 'HIP', 'CUDA'):
        try:
            prefs.compute_device_type = t
            prefs.get_devices()
            if any(d.type == t for d in prefs.devices):
                for d in prefs.devices:
                    d.use = d.type == t
                scene.cycles.device = 'GPU'
                print('DEVICE', t, [d.name for d in prefs.devices if d.use])
                return
        except Exception:
            pass
    print('DEVICE CPU')


def area(name, loc, size, power, color=(1, 1, 1), target=(0, 0, 0), size_y=None):
    l = bpy.data.lights.new(name, 'AREA')
    l.energy, l.color, l.size = power, color, size
    if size_y:
        l.shape, l.size_y = 'RECTANGLE', size_y
    o = bpy.data.objects.new(name, l)
    scene.collection.objects.link(o)
    o.location = loc
    o.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
    return o


def world(strength, color=(.6, .62, .66)):
    w = bpy.data.worlds.new('w') if not scene.world else scene.world
    scene.world = w
    w.use_nodes = True
    bg = w.node_tree.nodes.get('Background')
    bg.inputs['Color'].default_value = (*color, 1)
    bg.inputs['Strength'].default_value = strength


def camera(loc, target, lens=None, ortho=None):
    cam = bpy.data.cameras.new('cam')
    o = bpy.data.objects.new('cam', cam)
    scene.collection.objects.link(o)
    o.location = loc
    o.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
    cam.clip_start = 0.01
    if ortho:
        cam.type, cam.ortho_scale = 'ORTHO', ortho
    else:
        cam.lens = lens
    scene.camera = o
    return o


def shoot(path, w, h, spp):
    scene.render.resolution_x, scene.render.resolution_y = w, h
    scene.cycles.samples = spp
    scene.cycles.use_denoising = True
    scene.view_settings.view_transform = 'AgX'
    scene.view_settings.look = 'AgX - Medium High Contrast'
    scene.render.filepath = path
    scene.render.image_settings.file_format = 'PNG'
    bpy.ops.render.render(write_still=True)
    print('RENDER', path)


def clear_rig():
    for o in [o for o in scene.collection.objects if o.type in ('LIGHT', 'CAMERA') or o.name == 'floor']:
        bpy.data.objects.remove(o)


if 'top' in argv:
    gpu()
    clear_rig()
    world(0.22)
    area('soft', (-0.5, -0.35, 0.9), 0.9, 7.0)
    area('fill', (0.6, 0.45, 0.7), 0.7, 4.0)
    camera((0, 0, 2.0), (0, 0, 0), ortho=cc.W / 1000.0)
    s = opt('--scale', 1.0)
    shoot(os.path.join(PROOF, 'render_top_ortho.png'), int(2184 * s), int(round(2184 * s * cc.D / cc.W)), 64)

if 'hero' in argv:
    gpu()
    clear_rig()
    # playing state so the hero does not look switched off
    for nm, deg in (('ch1_eq_low', -40), ('ch2_eq_hi', 30), ('ch1_color', 25), ('master_level', 40), ('beatfx_depth', 55),
                    ('beatfx_select', -127), ('beatfx_channel', 25), ('phones_level', -20), ('booth_monitor', -60), ('ch1_trim', 15), ('ch2_trim', -10)):
        o = CONTROLS[nm]
        o.rotation_euler.rotate_axis('Z', math.radians(-deg))
    for nm, mmv in (('ch1_fader', 40), ('ch2_fader', 27), ('crossfader', -5), ('d1_tempo', 9), ('d2_tempo', -13)):
        o = CONTROLS[nm]
        axis = 0 if nm == 'crossfader' else 1
        o.location[axis] += mmv * S
    for nm in ('pad_d1_pad_1', 'pad_d1_pad_2', 'pad_d1_pad_5', 'pad_d2_pad_3', 'pad_d2_pad_4'):
        bpy.data.materials[nm].node_tree.nodes['Principled BSDF'].inputs['Emission Strength'].default_value = 1.1
    p = Part()
    p.face([(-2000, -1500, -cc.BODY_H - 9), (2000, -1500, -cc.BODY_H - 9), (2000, 1500, -cc.BODY_H - 9), (-2000, 1500, -cc.BODY_H - 9)],
           mat('floor', (.006, .006, .007), metal=0.2, rough=0.3))
    p.obj('floor')
    world(0.035, (.5, .55, .7))
    area('top_strip', (-0.62, 0.34, 0.6), 1.0, 9.0, target=(0, 0, 0), size_y=0.16)
    area('left_soft', (-0.85, -0.15, 0.45), 0.5, 4.5, (.82, .88, 1.0))
    area('front_fill', (0.25, -0.75, 0.75), 0.6, 2.6)
    area('blue_key', (-0.82, 0.3, 0.3), 0.25, 2.4, (.12, .3, 1.0))
    area('red_kick', (0.8, 0.45, 0.16), 0.22, 4.0, (1.0, .03, .04))
    cam = camera((0.243, -1.15, 0.96), (-0.026, -0.012, -0.03), lens=62)
    cam.data.dof.use_dof = True
    cam.data.dof.focus_distance = (Vector((0.012, -0.05, 0.02)) - cam.location).length
    cam.data.dof.aperture_fstop = 6.3
    s = opt('--scale', 1.0)
    shoot(os.path.join(PROOF, opt('--hero-name', 'render_hero.png')), int(2400 * s), int(1500 * s), opt('--hero-spp', 192))
