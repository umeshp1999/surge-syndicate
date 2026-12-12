# SURGE landing (task 48): techno warehouse interior, LED-tube "surge" logo on the back wall, ceiling LED-tube tunnel,
# a second "surge" in a tilted ceiling tube grid, crowd silhouettes, DJ booth, haze.
# Built as a deep hall (one vanishing point) for the head-tracked "window" hero (owner ref: reference/headtrack).
#
#   python website/_render/blender.py -b -P warehouse.py -- --mode render --res 960 540 --samples 64 --out out/warehouse/test.png
#   python website/_render/blender.py -b -P warehouse.py -- --mode bake --glb ../assets/3d/warehouse.glb
#
# Units: metres, Z up. Camera at the front looking +Y; back wall at y = WALL_Y.
# Surfaces are layered procedural (concrete mottling, water streaks, chipped paint, rust, puddles, expansion joints)
# because CC0 scan downloads were not available to this worker; the bake turns them into textures for the web.
import bpy, bmesh, math, random, os, sys, json, time
from mathutils import Vector, Matrix
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from svg_glyphs import parse_wordmark, point_in_glyph, signed_area

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
def arg(name, n=1, default=None):
    if name in argv:
        i = argv.index(name); v = argv[i + 1:i + 1 + n]
        return v if n > 1 else v[0]
    return default
MODE = arg('--mode', default='render')
RES = [int(v) for v in arg('--res', 2, ['960', '540'])]
SAMPLES = int(arg('--samples', default='64'))
OUT = os.path.abspath(arg('--out', default='out/warehouse/render.png'))
GLB = os.path.abspath(arg('--glb', default='../assets/3d/warehouse.glb'))
BAKE_SAMPLES = int(arg('--bake-samples', default='384'))
SAVE_BLEND = arg('--save', default='out/warehouse/warehouse.blend')
SVG = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'assets', 'brand', 'surge-wordmark.svg')
random.seed(48)
report = dict(mode=MODE, timings_s={})
T0 = time.time()

W, WALL_Y, FRONT_Y = 8.0, 32.0, -4.0        # half width, back wall, front wall
EAVE, RIDGE = 8.15, 9.35                     # roof deck at walls / ridge
TRUSS_YS = [FRONT_Y + 1.0 + 4.5 * i for i in range(8)]   # -3 .. 28.5

# ---------------------------------------------------------------- scene reset
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.unit_settings.system = 'METRIC'

# ---------------------------------------------------------------- node helpers
def is_sock(v): return isinstance(v, bpy.types.NodeSocket)
class NT:
    def __init__(s, mat):
        mat.use_nodes = True
        s.nt = mat.node_tree; s.nt.nodes.clear()
        s.out = s.nt.nodes.new('ShaderNodeOutputMaterial')
        s._pos = None
    def n(s, t, **kw):
        node = s.nt.nodes.new(t)
        for k, v in kw.items(): setattr(node, k, v)
        return node
    def set(s, node, key, v):
        if is_sock(v): s.nt.links.new(v, node.inputs[key])
        else: node.inputs[key].default_value = v
    def pos(s):
        if s._pos is None: s._pos = s.n('ShaderNodeNewGeometry').outputs['Position']
        return s._pos
    def vmul(s, v, k):
        m = s.n('ShaderNodeVectorMath', operation='MULTIPLY'); s.set(m, 0, v); m.inputs[1].default_value = k
        return m.outputs[0]
    def vadd(s, v, k):
        m = s.n('ShaderNodeVectorMath', operation='ADD'); s.set(m, 0, v); m.inputs[1].default_value = k
        return m.outputs[0]
    def noise(s, vec, scale, detail=4.0, rough=0.55, out='Fac', dist=0.0):
        t = s.n('ShaderNodeTexNoise'); s.set(t, 'Vector', vec)
        t.inputs['Scale'].default_value = scale; t.inputs['Detail'].default_value = detail
        t.inputs['Roughness'].default_value = rough; t.inputs['Distortion'].default_value = dist
        return t.outputs[out]
    def voronoi(s, vec, scale, out='Distance', feature='F1'):
        t = s.n('ShaderNodeTexVoronoi', feature=feature); s.set(t, 'Vector', vec); t.inputs['Scale'].default_value = scale
        return t.outputs[out]
    def mr(s, v, a, b, c=0.0, d=1.0, clamp=True):
        m = s.n('ShaderNodeMapRange', clamp=clamp); s.set(m, 'Value', v)
        m.inputs['From Min'].default_value = a; m.inputs['From Max'].default_value = b
        m.inputs['To Min'].default_value = c; m.inputs['To Max'].default_value = d
        return m.outputs['Result']
    def math(s, op, a, b=0.0, clamp=False):
        m = s.n('ShaderNodeMath', operation=op, use_clamp=clamp); s.set(m, 0, a); s.set(m, 1, b)
        return m.outputs[0]
    def mixc(s, f, a, b):
        m = s.n('ShaderNodeMix', data_type='RGBA'); s.set(m, 0, f)
        if is_sock(a): s.nt.links.new(a, m.inputs[6])
        else: m.inputs[6].default_value = (*a, 1.0) if len(a) == 3 else a
        if is_sock(b): s.nt.links.new(b, m.inputs[7])
        else: m.inputs[7].default_value = (*b, 1.0) if len(b) == 3 else b
        return m.outputs[2]
    def mixf(s, f, a, b):
        m = s.n('ShaderNodeMix', data_type='FLOAT'); s.set(m, 0, f); s.set(m, 2, a); s.set(m, 3, b)
        return m.outputs[0]
    def sep(s, v):
        m = s.n('ShaderNodeSeparateXYZ'); s.set(m, 0, v); return m.outputs
    def bump(s, h, strength, dist=0.02, normal=None):
        b = s.n('ShaderNodeBump'); s.set(b, 'Height', h); s.set(b, 'Strength', strength)
        b.inputs['Distance'].default_value = dist
        if normal is not None: s.set(b, 'Normal', normal)
        return b.outputs['Normal']
    def bsdf(s, color, rough, metal=0.0, normal=None, spec=0.5, emit=None, emit_s=0.0):
        p = s.n('ShaderNodeBsdfPrincipled'); s.set(p, 'Base Color', color if is_sock(color) else (*color, 1.0))
        s.set(p, 'Roughness', rough); s.set(p, 'Metallic', metal); p.inputs['Specular IOR Level'].default_value = spec
        if normal is not None: s.set(p, 'Normal', normal)
        if emit is not None:
            s.set(p, 'Emission Color', emit if is_sock(emit) else (*emit, 1.0)); p.inputs['Emission Strength'].default_value = emit_s
        s.nt.links.new(p.outputs[0], s.out.inputs['Surface'])
        return p

MATS = {}
def mat(name):
    if name not in MATS: MATS[name] = bpy.data.materials.new(name)
    return MATS[name]

# ---------------------------------------------------------------- materials
def m_concrete_wall():
    n = NT(mat('concrete_wall')); P = n.pos(); x, y, z = n.sep(P)
    mott = n.noise(P, 0.9, 8, 0.62)                                   # large-scale mottling
    fine = n.noise(P, 24.0, 6, 0.7)
    streak = n.noise(n.vmul(P, (2.6, 2.6, 0.16)), 1.0, 5, 0.6)        # vertical water streaks
    streak = n.mr(streak, 0.5, 0.72, 0.0, 1.0)
    top_stain = n.mr(z, 7.5, 4.0, 1.0, 0.0)                           # runs from the roof line down
    streak = n.math('MULTIPLY', streak, n.mr(n.noise(n.vmul(P, (1.4, 1.4, 0.05)), 1.0, 2), 0.45, 0.6))
    grime_low = n.mr(z, 0.0, 2.2, 1.0, 0.0)
    pits = n.mr(n.voronoi(P, 38.0), 0.0, 0.08, 1.0, 0.0)              # air pockets
    base = n.mixc(n.mr(mott, 0.3, 0.72), (0.15, 0.145, 0.135), (0.33, 0.32, 0.30))
    base = n.mixc(n.math('MULTIPLY', streak, 0.65), base, (0.07, 0.065, 0.06))
    base = n.mixc(n.math('MULTIPLY', top_stain, 0.35), base, (0.10, 0.085, 0.07))
    base = n.mixc(n.math('MULTIPLY', grime_low, 0.5), base, (0.06, 0.055, 0.05))
    base = n.mixc(n.math('MULTIPLY', pits, 0.6), base, (0.05, 0.05, 0.05))
    # painted lower band with chips, and a worn blood-red stripe at 1.30 m
    edge = n.math('ADD', z, n.math('MULTIPLY', n.noise(P, 6.0, 3), 0.06))
    band = n.math('LESS_THAN', edge, 1.30)
    chips = n.mr(n.noise(P, 3.2, 10, 0.7), 0.60, 0.64, 1.0, 0.0)
    paint = n.math('MULTIPLY', band, chips)
    stripe = n.math('MULTIPLY', n.math('MULTIPLY', n.math('GREATER_THAN', z, 1.30), n.math('LESS_THAN', z, 1.37)), chips)
    paint_col = n.mixc(n.mr(n.noise(P, 1.8, 6), 0.35, 0.7), (0.022, 0.028, 0.03), (0.045, 0.05, 0.052))
    base = n.mixc(paint, base, paint_col)
    base = n.mixc(stripe, base, (0.30, 0.012, 0.016))
    rough = n.mixf(paint, n.mr(fine, 0.3, 0.7, 0.72, 0.95), 0.42)
    rough = n.mixf(n.math('MULTIPLY', streak, 0.6), rough, 0.55)
    h = n.math('ADD', n.math('MULTIPLY', fine, 0.6), n.math('MULTIPLY', pits, -0.8))
    h = n.math('ADD', h, n.math('MULTIPLY', paint, 0.25))
    n.bsdf(base, rough, normal=n.bump(h, 0.35, 0.01), spec=0.35)
m_concrete_wall()

def m_floor():
    n = NT(mat('concrete_floor')); P = n.pos(); x, y, z = n.sep(P)
    mott = n.noise(P, 0.55, 8, 0.6)
    fine = n.noise(P, 30.0, 6, 0.7)
    stain = n.mr(n.noise(P, 0.22, 4, 0.5), 0.5, 0.68, 0.0, 1.0)
    trodden = n.mr(n.noise(n.vmul(P, (0.4, 2.2, 1.0)), 0.6, 3), 0.45, 0.62)   # scuffs along the walking line
    puddle_n = n.noise(n.vadd(P, (3.1, 7.7, 0.0)), 0.30, 5, 0.55)
    puddle = n.mr(puddle_n, 0.535, 0.565, 0.0, 1.0)
    damp = n.mr(puddle_n, 0.46, 0.55, 0.0, 1.0)                                 # damp rim around puddles
    # expansion joints every 4 m
    def joint(c, w=0.012):
        f = n.math('ABSOLUTE', n.math('SUBTRACT', n.math('FRACT', n.math('ADD', n.math('DIVIDE', c, 4.0), 0.5)), 0.5))
        return n.math('LESS_THAN', n.math('MULTIPLY', f, 4.0), w)
    jt = n.math('MAXIMUM', joint(x), joint(y))
    base = n.mixc(n.mr(mott, 0.3, 0.72), (0.10, 0.098, 0.093), (0.21, 0.205, 0.195))
    base = n.mixc(n.math('MULTIPLY', stain, 0.7), base, (0.045, 0.04, 0.035))
    base = n.mixc(n.math('MULTIPLY', trodden, 0.4), base, (0.06, 0.06, 0.06))
    base = n.mixc(n.math('MULTIPLY', damp, 0.55), base, (0.05, 0.048, 0.045))
    base = n.mixc(puddle, base, (0.02, 0.02, 0.02))
    base = n.mixc(jt, base, (0.02, 0.02, 0.02))
    dry = n.mr(n.noise(P, 4.0, 5, 0.6), 0.3, 0.7, 0.32, 0.8)                  # already a bit wet everywhere
    rough = n.mixf(damp, dry, 0.18)
    rough = n.mixf(puddle, rough, 0.015)
    rough = n.mixf(jt, rough, 0.9)
    h = n.math('ADD', n.math('MULTIPLY', fine, 1.0), n.math('MULTIPLY', jt, -1.5))
    h = n.math('MULTIPLY', h, n.math('SUBTRACT', 1.0, puddle))
    n.bsdf(base, rough, normal=n.bump(h, 0.25, 0.006), spec=0.5)
m_floor()

def m_steel(name='steel', paint=(0.035, 0.037, 0.04)):
    n = NT(mat(name)); P = n.pos()
    rust = n.mr(n.noise(P, 1.6, 10, 0.68), 0.56, 0.66)
    rust_col = n.mixc(n.noise(P, 14.0, 4), (0.09, 0.035, 0.015), (0.22, 0.09, 0.035))
    base = n.mixc(rust, paint, rust_col)
    dust = n.mr(n.noise(P, 0.7, 4), 0.55, 0.7, 0.0, 0.5)
    base = n.mixc(dust, base, (0.09, 0.085, 0.08))
    n.bsdf(base, n.mixf(rust, 0.48, 0.92), metal=n.mixf(rust, 0.65, 0.0),
           normal=n.bump(n.noise(P, 40.0, 4), n.mixf(rust, 0.05, 0.4), 0.004))
m_steel(); m_steel('steel_black', (0.012, 0.012, 0.013))

def m_galv():
    n = NT(mat('galv')); P = n.pos()
    spang = n.voronoi(P, 18.0, 'Color')
    base = n.mixc(n.mr(n.noise(P, 2.0, 6), 0.3, 0.8), (0.18, 0.185, 0.19), (0.30, 0.30, 0.31))
    base = n.mixc(n.mr(n.noise(P, 0.9, 6), 0.55, 0.7, 0.0, 0.7), base, (0.06, 0.055, 0.05))
    n.bsdf(base, n.mr(n.noise(P, 6.0, 4), 0.3, 0.7, 0.32, 0.6), metal=0.9, normal=n.bump(spang, 0.03, 0.003))
m_galv()

def m_roof():
    n = NT(mat('roof_deck')); P = n.pos(); x, y, z = n.sep(P)
    wave = n.math('SINE', n.math('MULTIPLY', y, 2 * math.pi / 0.2))   # corrugation every 20 cm along Y
    base = n.mixc(n.mr(n.noise(P, 0.8, 6), 0.4, 0.7), (0.025, 0.025, 0.027), (0.06, 0.058, 0.055))
    n.bsdf(base, 0.6, metal=0.4, normal=n.bump(wave, 0.6, 0.02))
m_roof()

def m_flat(name, col, rough=0.6, metal=0.0, spec=0.5):
    n = NT(mat(name)); n.bsdf(col, rough, metal, spec=spec)
m_flat('crowd', (0.008, 0.008, 0.009), 0.82, spec=0.15)
m_flat('plastic_black', (0.015, 0.015, 0.016), 0.45)
m_flat('rubber', (0.01, 0.01, 0.01), 0.7)
m_flat('alu', (0.5, 0.5, 0.52), 0.35, 1.0)

def m_grille():
    n = NT(mat('speaker_grille')); P = n.pos()
    dots = n.mr(n.voronoi(n.vmul(P, (1, 1, 1)), 90.0), 0.0, 0.25, 0.0, 1.0)
    n.bsdf(n.mixc(dots, (0.002, 0.002, 0.002), (0.025, 0.025, 0.027)), 0.6, metal=0.3)
m_grille()

def m_emit(name, col, strength, base=(0.0, 0.0, 0.0)):
    n = NT(mat(name)); n.bsdf(base, 0.4, emit=col, emit_s=strength)
COOL = (0.78, 0.88, 1.0); BLUE = (0.30, 0.55, 1.0); RED = (0.89, 0.08, 0.12)
m_emit('led_logo', COOL, 38.0)
m_emit('led_tunnel_white', (0.85, 0.92, 1.0), 16.0, base=(0.6, 0.6, 0.6))
m_emit('led_tunnel_blue', BLUE, 18.0, base=(0.4, 0.5, 0.6))
m_emit('led_grid_on', (0.45, 0.65, 1.0), 0.55, base=(0.04, 0.05, 0.07))
m_emit('led_grid_off', (0.5, 0.6, 0.8), 0.06, base=(0.35, 0.36, 0.38))
m_emit('led_red', RED, 26.0)
m_emit('window_glass', (0.025, 0.04, 0.075), 1.2, base=(0.02, 0.02, 0.025))
m_emit('exit_sign', (0.15, 1.0, 0.35), 4.0)
m_emit('screen', (0.25, 0.5, 1.0), 3.0)

def m_glass():
    n = NT(mat('glass_sleeve'))
    p = n.bsdf((0.95, 0.97, 1.0), 0.06)
    p.inputs['Transmission Weight'].default_value = 1.0; p.inputs['IOR'].default_value = 1.49
m_glass()

def m_haze():
    m = mat('haze'); n = NT(m); P = n.pos(); x, y, z = n.sep(P)
    v = n.n('ShaderNodeVolumePrincipled')
    puff = n.mr(n.noise(P, 0.22, 4, 0.55), 0.3, 0.75, 0.45, 1.6)
    layer = n.mr(z, 0.0, 9.0, 0.85, 1.25)
    deep = n.mr(y, -4.0, 30.0, 0.25, 1.25)            # haze pools toward the booth/smoke machines, clear near the viewer
    d = n.math('MULTIPLY', n.math('MULTIPLY', n.math('MULTIPLY', puff, layer), deep), 0.017)
    n.set(v, 'Density', d); v.inputs['Anisotropy'].default_value = 0.55
    v.inputs['Color'].default_value = (0.9, 0.92, 0.95, 1)
    n.nt.links.new(v.outputs[0], n.out.inputs['Volume'])
m_haze()

# ---------------------------------------------------------------- geometry accumulator
class G:
    def __init__(s, name):
        s.name, s.bm, s.mats = name, bmesh.new(), []
    def mi(s, m):
        if m not in s.mats: s.mats.append(m)
        return s.mats.index(m)
    def _tag(s, verts, m, smooth=False):
        i = s.mi(m)
        for f in {f for v in verts for f in v.link_faces}:
            f.material_index = i; f.smooth = smooth
    def box(s, c, size, m, rot=None):
        M = Matrix.Translation(c) @ (rot.to_4x4() if rot else Matrix()) @ Matrix.Diagonal((*size, 1))
        r = bmesh.ops.create_cube(s.bm, size=1.0, matrix=M); s._tag(r['verts'], m)
    def cyl(s, p0, p1, r0, m, r1=None, n=8, smooth=True, caps=True):
        p0, p1 = Vector(p0), Vector(p1); d = p1 - p0; L = d.length
        if L < 1e-5: return
        rot = Vector((0, 0, 1)).rotation_difference(d.normalized()).to_matrix().to_4x4()
        M = Matrix.Translation((p0 + p1) / 2) @ rot
        r = bmesh.ops.create_cone(s.bm, cap_ends=caps, segments=n, radius1=r0, radius2=r1 if r1 is not None else r0, depth=L, matrix=M)
        s._tag(r['verts'], m, smooth)
    def sphere(s, c, r, m, sub=1, scale=(1, 1, 1)):
        M = Matrix.Translation(c) @ Matrix.Diagonal((*scale, 1))
        res = bmesh.ops.create_icosphere(s.bm, subdivisions=sub, radius=r, matrix=M); s._tag(res['verts'], m, True)
    def quad(s, pts, m, uv=None):
        vs = [s.bm.verts.new(p) for p in pts]; f = s.bm.faces.new(vs); f.material_index = s.mi(m)
    def finish(s, coll=None):
        me = bpy.data.meshes.new(s.name); s.bm.normal_update(); s.bm.to_mesh(me); s.bm.free()
        for m in s.mats: me.materials.append(mat(m))
        ob = bpy.data.objects.new(s.name, me); (coll or scene.collection).objects.link(ob)
        return ob

def curve_tube(name, pts, r, m, closed=False, res=2, coll=None):
    cu = bpy.data.curves.new(name + '_cu', 'CURVE'); cu.dimensions = '3D'
    sp = cu.splines.new('POLY'); sp.points.add(len(pts) - 1)
    for i, p in enumerate(pts): sp.points[i].co = (*p, 1.0)
    sp.use_cyclic_u = closed; cu.bevel_depth = r; cu.bevel_resolution = res; cu.use_fill_caps = not closed
    tmp = bpy.data.objects.new(name + '_tmp', cu); scene.collection.objects.link(tmp)
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(tmp.evaluated_get(dg)); me.name = name
    bpy.data.objects.remove(tmp); bpy.data.curves.remove(cu)
    for p in me.polygons: p.use_smooth = True
    me.materials.append(mat(m))
    ob = bpy.data.objects.new(name, me); (coll or scene.collection).objects.link(ob)
    return ob

def new_coll(name):
    c = bpy.data.collections.new(name); scene.collection.children.link(c); return c
C_STATIC, C_LED, C_HW, C_CROWD, C_FX = (new_coll(n) for n in ('static', 'led', 'led_hardware', 'crowd', 'fx'))

# ---------------------------------------------------------------- shell
floor = G('static_floor')
floor.quad([(-W, FRONT_Y, 0), (W, FRONT_Y, 0), (W, WALL_Y, 0), (-W, WALL_Y, 0)], 'concrete_floor')

walls = G('static_walls')
cw = 'concrete_wall'
# side walls wound so normals face INTO the hall (bake + three.js front-face culling depend on it)
walls.quad([(-W, FRONT_Y, 0), (-W, WALL_Y, 0), (-W, WALL_Y, EAVE), (-W, FRONT_Y, EAVE)], cw)
walls.quad([(W, WALL_Y, 0), (W, FRONT_Y, 0), (W, FRONT_Y, EAVE), (W, WALL_Y, EAVE)], cw)
for yy, flip in ((WALL_Y, False), (FRONT_Y, True)):
    pts = [(-W, yy, 0), (W, yy, 0), (W, yy, EAVE), (0, yy, RIDGE), (-W, yy, EAVE)]
    vs = [walls.bm.verts.new(p) for p in (reversed(pts) if flip else pts)]
    f = walls.bm.faces.new(vs); f.material_index = walls.mi(cw)
# high windows on the right wall (night: faint blue), mullions + a few boarded panes
steel = G('static_steel')
for i in range(len(TRUSS_YS) - 1):
    y0, y1 = TRUSS_YS[i] + 0.7, TRUSS_YS[i + 1] - 0.7
    if y1 > WALL_Y - 0.5: break
    z0, z1 = 4.4, 6.6
    walls.quad([(W - 0.02, y1, z0), (W - 0.02, y0, z0), (W - 0.02, y0, z1), (W - 0.02, y1, z1)], 'window_glass')
    for k in range(6):
        yy = y0 + (y1 - y0) * k / 5
        steel.box((W - 0.05, yy, (z0 + z1) / 2), (0.06, 0.05, z1 - z0), 'steel')
    for zz in (z0, (z0 + z1) / 2, z1):
        steel.box((W - 0.05, (y0 + y1) / 2, zz), (0.06, y1 - y0, 0.05), 'steel')
    if random.random() < 0.45:   # boarded / painted-over panes
        k = random.randrange(5); ya = y0 + (y1 - y0) * k / 5; yb = ya + (y1 - y0) / 5
        walls.quad([(W - 0.04, yb, z0), (W - 0.04, ya, z0), (W - 0.04, ya, (z0 + z1) / 2), (W - 0.04, yb, (z0 + z1) / 2)], 'steel_black')
# side doors + exit signs near the back
for sx in (-1, 1):
    walls.box((sx * (W - 0.03), WALL_Y - 3.0, 1.1), (0.05, 1.1, 2.2), 'steel_black')
    walls.box((sx * (W - 0.06), WALL_Y - 3.0, 2.55), (0.05, 0.42, 0.16), 'exit_sign')

roof = G('static_roof')
for sx in (-1, 1):
    pts = [(0, FRONT_Y, RIDGE), (0, WALL_Y, RIDGE), (sx * W, WALL_Y, EAVE), (sx * W, FRONT_Y, EAVE)]
    roof.quad(pts if sx > 0 else list(reversed(pts)), 'roof_deck')

def top_chord_z(x): return 7.95 + 1.15 * (1 - abs(x) / W)
for yt in TRUSS_YS:
    steel.cyl((-W, yt, 7.4), (W, yt, 7.4), 0.08, 'steel', n=4, smooth=False)
    steel.cyl((-W, yt, top_chord_z(-W)), (0, yt, top_chord_z(0)), 0.08, 'steel', n=4, smooth=False)
    steel.cyl((0, yt, top_chord_z(0)), (W, yt, top_chord_z(W)), 0.08, 'steel', n=4, smooth=False)
    xs = [-W + 2 * k for k in range(9)]
    for k, x in enumerate(xs):
        steel.cyl((x, yt, 7.4), (x, yt, top_chord_z(x)), 0.045, 'steel', n=4, smooth=False)
        if k < 8:
            xa, xb = (x, x + 2) if (x < 0) else (x + 2, x)
            steel.cyl((xa, yt, 7.4), (xb, yt, top_chord_z(xb)), 0.04, 'steel', n=4, smooth=False)
    for sx in (-1, 1):   # I-section columns against the walls
        cx = sx * (W - 0.17)
        steel.box((cx, yt - 0.14, 3.7), (0.3, 0.025, 7.4), 'steel')
        steel.box((cx, yt + 0.14, 3.7), (0.3, 0.025, 7.4), 'steel')
        steel.box((cx, yt, 3.7), (0.02, 0.28, 7.4), 'steel')
        steel.box((cx, yt, 0.012), (0.45, 0.45, 0.025), 'steel')
for px in [-7, -5, -3, -1, 1, 3, 5, 7]:
    z = top_chord_z(px) + 0.11
    steel.box((px, (FRONT_Y + WALL_Y) / 2, z), (0.08, WALL_Y - FRONT_Y, 0.14), 'steel')
# services: big galvanised duct (left), conduits (right)
steel.cyl((-6.7, FRONT_Y, 6.55), (-6.7, WALL_Y - 0.6, 6.55), 0.42, 'galv', n=20)
steel.cyl((-6.7, WALL_Y - 0.6, 6.55), (-6.7, WALL_Y - 0.6, 7.4), 0.42, 'galv', n=20)
for k in range(12):
    yy = FRONT_Y + 1.5 + 3.0 * k
    if yy > WALL_Y - 1: break
    steel.cyl((-6.7, yy, 6.97), (-6.7, yy, 7.4), 0.012, 'steel', n=4)
    steel.cyl((-6.7, yy - 0.03, 6.55), (-6.7, yy + 0.03, 6.55), 0.435, 'galv', n=20)   # flange band
for i, zz in enumerate((6.85, 6.95, 7.05)):
    steel.cyl((W - 0.25, FRONT_Y, zz), (W - 0.25, WALL_Y, zz), 0.03 + 0.008 * i, 'galv', n=8)

# ---------------------------------------------------------------- DJ booth + PA
booth = G('static_booth')
BY0, BY1 = 26.2, 30.2
booth.box((0, (BY0 + BY1) / 2, 0.5), (9.0, BY1 - BY0, 1.0), 'steel_black')
booth.box((0, 27.0, 1.5), (3.0, 0.8, 1.0), 'steel_black')                 # desk
for k, (dx, w) in enumerate(((-1.05, 0.33), (-0.62, 0.33), (0.0, 0.42), (0.62, 0.33), (1.05, 0.33))):
    booth.box((dx, 27.0, 2.03), (w, 0.42, 0.06), 'plastic_black')
    if k != 2: booth.box((dx, 26.93, 2.065), (w * 0.55, 0.16, 0.008), 'screen')
for sx in (-1, 1):
    booth.box((sx * 6.2, 27.4, 0.35), (1.4, 1.1, 0.7), 'speaker_grille')    # sub
    for k in range(3):
        booth.box((sx * 6.2, 27.4, 0.7 + 0.6 * k + 0.3), (1.3, 1.0, 0.58), 'speaker_grille')
    booth.box((sx * 6.2, 27.95, 1.6), (1.3, 0.12, 1.8), 'plastic_black')   # cabinet backs (visible from front as depth)
# rigging truss over the booth with fixtures
rig = G('static_rig')
RZ = 6.2   # rig bottom chord: high enough that fixtures project above the logo from the hero camera
for zz in (RZ, RZ + 0.35):
    for yy in (26.6, 26.95):
        rig.cyl((-5.2, yy, zz), (5.2, yy, zz), 0.025, 'alu', n=6)
for k in range(27):
    x = -5.2 + 0.4 * k
    rig.cyl((x, 26.6, RZ), (x, 26.95, RZ + 0.35), 0.01, 'alu', n=4); rig.cyl((x, 26.95, RZ), (x, 26.6, RZ + 0.35), 0.01, 'alu', n=4)
for sx in (-1, 1):
    rig.cyl((sx * 4.9, 26.8, RZ + 0.35), (sx * 4.9, 26.8, 7.4), 0.01, 'steel', n=4)
FIXTURES = [(x, 26.8, RZ - 0.2) for x in (-4.2, -2.5, -0.8, 0.8, 2.5, 4.2)]
for f in FIXTURES:
    rig.cyl((f[0], f[1], f[2] + 0.15), (f[0], f[1] - 0.05, f[2] - 0.2), 0.11, 'plastic_black', n=12)

# ---------------------------------------------------------------- LED-tube logo on the back wall
glyphs = parse_wordmark(SVG, step=3.0)
LOGO_W = 12.0; S = LOGO_W / 714.0; LCX = 59 + 714 / 2; LCY = -(323 + 263 / 2); LZ = 4.35
STAND = 0.13                                   # tube centre in front of the wall
def logo_pt(p, dy=0.0): return ((p[0] - LCX) * S, WALL_Y - STAND + dy, LZ + (p[1] - LCY) * S)
hw = G('led_hardware')
logo_objs = []
for letter, contours in glyphs.items():
    core = G('led_logo_' + letter)
    for ci, c in enumerate(contours):
        pts = [logo_pt(p) for p in c[:-1]]
        o = curve_tube(f'_core_{letter}{ci}', pts, 0.012, 'led_logo', closed=True, res=1)
        s = curve_tube(f'_sleeve_{letter}{ci}', pts, 0.026, 'glass_sleeve', closed=True, res=2)
        for k in range(0, len(pts), 9):            # mounting clips + stand-offs every ~50 cm
            p = Vector(pts[k])
            hw.box(p + Vector((0, 0.0, 0)), (0.05, 0.02, 0.06), 'plastic_black')
            hw.cyl(p + Vector((0, 0.01, 0)), (p.x, WALL_Y, p.z), 0.006, 'alu', n=6)
        logo_objs += [o, s]
    # power feed: from the letter's lowest point down the wall to a driver box behind the booth
    low = min((pt for c in contours for pt in c), key=lambda q: q[1])
    a = Vector(logo_pt(low)); x0 = a.x
    xs_off = random.uniform(-0.25, 0.25)
    cable = [a, (x0, WALL_Y - 0.06, a.z - 0.18), (x0 + xs_off * 0.5, WALL_Y - 0.03, a.z - 0.9)]
    cable += [(x0 + xs_off, WALL_Y - 0.03, zz) for zz in (2.2, 1.4)] + [(x0 + xs_off, WALL_Y - 0.08, 0.75)]
    curve_tube('_cable_' + letter, [tuple(v) for v in cable], 0.007, 'rubber', coll=None)
    hw.box((x0 + xs_off, WALL_Y - 0.08, 0.6), (0.34, 0.12, 0.22), 'steel')

def join(objs, name, coll):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs: o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.join(); o = bpy.context.view_layer.objects.active; o.name = name; o.data.name = name
    for c in o.users_collection: c.objects.unlink(o)
    coll.objects.link(o); return o
for letter in glyphs:
    cores = [o for o in bpy.data.objects if o.name.startswith(f'_core_{letter}')]
    j = join(cores, 'led_logo_' + letter, C_LED); j['led_group'] = 'logo'; j['letter'] = letter
sleeves = [o for o in bpy.data.objects if o.name.startswith('_sleeve_')]
join(sleeves, 'led_logo_sleeve', C_LED)['led_group'] = 'logo_sleeve'
cables = [o for o in bpy.data.objects if o.name.startswith('_cable_')]
cab = join(cables, 'led_logo_cables', C_HW)

# ---------------------------------------------------------------- ceiling LED-tube tunnel (converging chevrons + lanes)
TUBE_R = 0.019; SEG = 1.5; GAP = 0.06
def tube_run(g, a, b, mname):
    """A straight run of real-length LED tubes (end caps, suspension wires) from a to b into accumulator g."""
    a, b = Vector(a), Vector(b); d = b - a; L = d.length; n = max(1, round(L / SEG)); u = d / L
    for k in range(n):
        p0 = a + d * (k / n) + u * GAP / 2; p1 = a + d * ((k + 1) / n) - u * GAP / 2
        g.cyl(p0 + u * 0.03, p1 - u * 0.03, TUBE_R, mname, n=10)
        hw.cyl(p0, p0 + u * 0.03, TUBE_R * 1.12, 'plastic_black', n=10, smooth=False)
        hw.cyl(p1 - u * 0.03, p1, TUBE_R * 1.12, 'plastic_black', n=10, smooth=False)
        for p in (p0 + u * 0.15, p1 - u * 0.15):
            hw.cyl(p, (p.x, p.y, 7.4), 0.0025, 'steel', n=3, smooth=False)
N_RIBS = 16; APEX_DY = 2.4; ZC = 6.95
def rib_geo(i):
    k = i / (N_RIBS - 1)
    # A-frame chevrons: sides drop low (tunnel cross-section), apex leans toward the logo; they narrow with depth
    return 1.0 + i * 1.6, 6.3 - 1.5 * k, 4.75 + 0.6 * k
def lane_x(i): return 2.5 - 0.8 * i / (N_RIBS - 1)
def rib_z_at(i, x):
    y0, half, zs = rib_geo(i)
    return zs + (ZC - zs) * (half - abs(x)) / (half - 0.3)
for i in range(N_RIBS):
    y0, half, zs = rib_geo(i)
    for side, sx in (('L', -1), ('R', 1)):
        mname = 'led_tunnel_blue' if i % 4 == 2 else 'led_tunnel_white'
        g = G(f'tun_rib_{i:02d}_{side}')
        tube_run(g, (sx * half, y0, zs), (sx * 0.3, y0 + APEX_DY, ZC), mname)
        o = g.finish(C_LED); o['led_group'] = 'tunnel_rib'; o['rib'] = i; o['side'] = side
    if i < N_RIBS - 1:
        for side, sx in (('L', -1), ('R', 1)):   # longitudinal lanes between ribs, converging on the logo
            g = G(f'tun_lane_{i:02d}_{side}')
            xa, xb = sx * lane_x(i), sx * lane_x(i + 1)
            fa = (rib_geo(i)[1] - lane_x(i)) / (rib_geo(i)[1] - 0.3) * APEX_DY
            fb = (rib_geo(i + 1)[1] - lane_x(i + 1)) / (rib_geo(i + 1)[1] - 0.3) * APEX_DY
            tube_run(g, (xa, rib_geo(i)[0] + fa + 0.1, rib_z_at(i, xa) - 0.12),
                     (xb, rib_geo(i + 1)[0] + fb - 0.1, rib_z_at(i + 1, xb) - 0.12), 'led_tunnel_white')
            o = g.finish(C_LED); o['led_group'] = 'tunnel_lane'; o['rib'] = i; o['side'] = side

# ---------------------------------------------------------------- second "surge": sparse LED-pixel panel in the ceiling
# Attempt 2 (review): the dense tube grid was busy. Now a coarse 44 x 14 pixel panel (0.14 m pixels on a 0.2 m pitch),
# only lit pixels are real emitters; a faint dot at every 4th unlit node hints at the grid. The back-wall logo stays the hero.
GC = Vector((0.0, 13.0, 5.3)); BETA = math.radians(55); GW, COLS, ROWS = 7.2, 44, 14
CELL = GW / COLS; GH = CELL * ROWS
U = Vector((1, 0, 0)); V = Vector((0, -math.sin(BETA), math.cos(BETA)))   # letter-up leans toward the camera
NRM = U.cross(V).normalized()
PIX_ROT = Matrix(((U.x, V.x, NRM.x), (U.y, V.y, NRM.y), (U.z, V.z, NRM.z)))
gl = parse_wordmark(SVG, step=2.0)
SCALE_G = GW * 0.94 / 714.0
def uv_to_svg(u, v): return (u / SCALE_G + LCX, v / SCALE_G + LCY)
def which_letter_cell(i, j):
    hits = {}
    for sx in (0.25, 0.75):
        for sy in (0.25, 0.75):
            sx_, sy_ = uv_to_svg((-COLS / 2 + i + sx) * CELL / 0.94 * 0.94, (-ROWS / 2 + j + sy) * CELL)
            for L, cs in gl.items():
                if point_in_glyph(cs, sx_, sy_): hits[L] = hits.get(L, 0) + 1
    if not hits: return None
    L = max(hits, key=hits.get)
    return L if hits[L] >= 2 else None
def cell_c(i, j): return GC + U * (-GW / 2 + (i + 0.5) * CELL) + V * (-GH / 2 + (j + 0.5) * CELL)
grid_on = {L: G('grid_logo_' + L) for L in gl}; grid_off = G('grid_off')
n_on = 0
for j in range(ROWS):
    for i in range(COLS):
        L = which_letter_cell(i, j)
        if L:
            grid_on[L].box(cell_c(i, j), (CELL * 0.6, CELL * 0.6, 0.03), 'led_grid_on', rot=PIX_ROT); n_on += 1
        elif i % 4 == 2 and j % 4 == 1:
            grid_off.box(cell_c(i, j), (0.035, 0.035, 0.02), 'led_grid_off', rot=PIX_ROT)
for L, g in grid_on.items():
    o = g.finish(C_LED); o['led_group'] = 'grid_logo'; o['letter'] = L
o = grid_off.finish(C_LED); o['led_group'] = 'grid_off'
def gp(i, j): return GC + U * (-GW / 2 + i * CELL) + V * (-GH / 2 + j * CELL)
corners = [gp(0, 0), gp(COLS, 0), gp(COLS, ROWS), gp(0, ROWS)]
for k in range(4):
    hw.cyl(corners[k], corners[(k + 1) % 4], 0.02, 'steel_black', n=4, smooth=False)
for c in corners:
    hw.cyl(c, (c.x, c.y, 7.4), 0.004, 'steel', n=3, smooth=False)
report['grid_pixels_on'] = n_on

# booth front red strip (animatable)
g = G('led_booth_strip'); g.cyl((-4.5, BY0 - 0.02, 0.96), (4.5, BY0 - 0.02, 0.96), 0.014, 'led_red', n=8)
o = g.finish(C_LED); o['led_group'] = 'booth_strip'

# ---------------------------------------------------------------- crowd: posed MPFB humans (crowd_mpfb.py), instanced
CROWD_LIB = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'out', 'warehouse', 'crowd_lib.blend')
with bpy.data.libraries.load(CROWD_LIB) as (data_from, data_to):
    data_to.meshes = [n for n in data_from.meshes if n.startswith('fig_')]
figs = sorted(data_to.meshes, key=lambda m: m.name)
fig_meta = json.load(open(os.path.splitext(CROWD_LIB)[0] + '.json'))
def m_crowd():
    n = NT(mat('crowd')); P = n.pos()
    # near-black fabric with a soft cool sheen (fresnel) so the rim of every figure catches the haze light
    lw = n.n('ShaderNodeLayerWeight'); lw.inputs['Blend'].default_value = 0.5
    fr = lw.outputs['Fresnel']
    base = n.mixc(n.mr(n.noise(P, 18.0, 4), 0.3, 0.7), (0.002, 0.002, 0.0025), (0.006, 0.006, 0.007))
    p = n.bsdf(base, 0.68, spec=0.25, emit=(0.25, 0.4, 0.75), emit_s=0.0)
    n.nt.links.new(n.math('MULTIPLY', n.math('POWER', fr, 2.6), 0.75), p.inputs['Emission Strength'])
m_crowd()
for me in figs: me.materials.clear(); me.materials.append(mat('crowd'))
placed = []
tries = 0
AISLE = 1.45          # clear lane down the middle so the back-wall logo and the DJ stay visible
while len(placed) < 70 and tries < 60000:
    tries += 1
    x, y = random.uniform(-6.9, 6.9), random.uniform(10.5, 25.3)
    if abs(x) < AISLE + 0.5 * (y - 10.5) / 15.0: continue          # aisle widens slightly toward the booth
    if random.random() > 0.35 + 0.65 * (y - 10.5) / 14.8: continue  # denser toward the booth
    if any((x - px) ** 2 + (y - py) ** 2 < 0.56 ** 2 for px, py, _ in placed): continue
    placed.append((x, y, 0))
for x, y in ((-5.0, 5.6), (-5.6, 8.4), (4.9, 6.2), (5.6, 9.0)):   # a few foreground figures at the sides
    placed.append((x + random.uniform(-0.2, 0.2), y, 0))
# pose assignment: cycle through all figures so every pose and build appears; arms-up/cheer favoured near the booth
order = list(range(len(figs))); random.shuffle(order)
for k, (x, y, _) in enumerate(placed):
    fi = order[k % len(order)]
    o = bpy.data.objects.new(f'crowd_{k:02d}', figs[fi]); C_CROWD.objects.link(o)
    w = random.uniform(0.94, 1.1); hgt = random.uniform(0.96, 1.05)
    o.scale = (w * hgt, w * hgt, hgt)
    side_on = random.random() < 0.18
    yaw = math.pi + math.radians(random.uniform(-22, 22) if not side_on else random.choice((-1, 1)) * random.uniform(55, 95))
    if y < 9 and random.random() < 0.5: yaw += math.pi * random.choice((-0.25, 0.25))    # foreground: turned 3/4
    o.location = (x, y, 0); o.rotation_euler = (0, 0, yaw)
    o['pose'] = fig_meta[fi]['pose']; o['fig'] = figs[fi].name
dj = bpy.data.objects.new('crowd_dj', figs[min(11, len(figs) - 1)]); C_CROWD.objects.link(dj)
dj.location = (0.15, 27.75, 1.0); dj.rotation_euler = (0, 0, 0)       # DJ faces the room
report['crowd'] = len(placed) + 1
report['crowd_lib'] = dict(figures=len(figs), tris_each=[len(m.polygons) for m in figs])

STATIC = [floor.finish(C_STATIC), walls.finish(C_STATIC), steel.finish(C_STATIC), roof.finish(C_STATIC),
          booth.finish(C_STATIC), rig.finish(C_STATIC)]
hwo = hw.finish(C_HW)
cab.select_set(False)
hw_all = join([hwo, cab], 'led_hardware', C_HW)

# ---------------------------------------------------------------- haze + lights
bpy.ops.mesh.primitive_cube_add(size=1, location=(0, (FRONT_Y + WALL_Y) / 2, RIDGE / 2))
haze = bpy.context.active_object; haze.name = 'haze'; haze.scale = (2 * W - 0.02, WALL_Y - FRONT_Y - 0.02, RIDGE - 0.01)
haze.data.materials.append(mat('haze'))
for c in haze.users_collection: c.objects.unlink(haze)
C_FX.objects.link(haze)

def spot(name, loc, target, color, power, size_deg, blend=0.25, radius=0.06):
    L = bpy.data.lights.new(name, 'SPOT'); L.energy = power; L.color = color
    L.spot_size = math.radians(size_deg); L.spot_blend = blend; L.shadow_soft_size = radius
    o = bpy.data.objects.new(name, L); C_FX.objects.link(o); o.location = loc
    o.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
    return o
for sx in (-1, 1):
    spot(f'key_blue_{sx:+d}', (sx * 6.6, WALL_Y - 0.6, 7.1), (-sx * 1.5, 9.0, 0.0), BLUE, 9000, 34, 0.35)
    spot(f'kick_red_{sx:+d}', (sx * 3.6, BY0 - 0.1, 1.05), (sx * 6.5, 12.0, 8.5), RED, 5000, 16, 0.2)
for sx in (-1, 1):   # crowd rim: cool strips from behind/above graze head and shoulder tops of the figures
    spot(f'rim_{sx:+d}', (sx * 2.8, 25.0, 7.0), (sx * 1.2, 13.5, 1.5), (0.7, 0.82, 1.0), 6000, 26, 0.5, 0.15)
spot('rim_red', (0.0, 25.5, 6.6), (0.0, 15.0, 1.4), RED, 5000, 34, 0.6, 0.2)
for k, f in enumerate(FIXTURES):
    tgt = (f[0] * 1.6 + random.uniform(-1.5, 1.5), 13.0 + random.uniform(-3, 4), 0.0)
    spot(f'beam_{k}', (f[0], f[1] - 0.1, f[2] - 0.2), tgt, (0.75, 0.85, 1.0) if k % 2 else BLUE, 9000, 4.5, 0.12, 0.01)
L = bpy.data.lights.new('fill', 'AREA'); L.energy = 45; L.size = 10; L.color = (0.6, 0.7, 1.0)
o = bpy.data.objects.new('fill', L); C_FX.objects.link(o); o.location = (0, 6.0, 7.2)
scene.world = bpy.data.worlds.new('world'); scene.world.use_nodes = True
bg = scene.world.node_tree.nodes.get('Background'); bg.inputs[0].default_value = (0.002, 0.0025, 0.004, 1); bg.inputs[1].default_value = 1

# ---------------------------------------------------------------- camera
cam = bpy.data.objects.new('hero_cam', bpy.data.cameras.new('hero_cam')); scene.collection.objects.link(cam)
cam.location = (0.0, 0.3, 1.65); cam.rotation_euler = (math.radians(96.5), 0, 0)
cam.data.lens = 28; cam.data.sensor_width = 36; cam.data.clip_end = 120
scene.camera = cam

# ---------------------------------------------------------------- cycles
scene.render.engine = 'CYCLES'
prefs = bpy.context.preferences.addons['cycles'].preferences
for dev_type in ('OPTIX', 'CUDA', 'HIP'):
    try:
        prefs.compute_device_type = dev_type; prefs.get_devices()
        if any(d.type == dev_type for d in prefs.devices): break
    except Exception: pass
for d in prefs.devices: d.use = d.type != 'CPU'
scene.cycles.device = 'GPU'; report['device'] = prefs.compute_device_type
cy = scene.cycles
cy.max_bounces = 8; cy.diffuse_bounces = 3; cy.glossy_bounces = 4; cy.transmission_bounces = 8
cy.volume_bounces = 1; cy.transparent_max_bounces = 16; cy.sample_clamp_indirect = 8
cy.volume_step_rate = 1.0; cy.volume_max_steps = 256
scene.view_settings.view_transform = 'AgX'
try: scene.view_settings.look = 'AgX - Medium High Contrast'
except Exception: pass
scene.view_settings.exposure = float(arg('--exposure', default='0.0'))

report['objects'] = {o.name: dict(tris=sum(len(p.vertices) - 2 for p in o.data.polygons) if o.type == 'MESH' else 0,
                                  coll=o.users_collection[0].name if o.users_collection else '')
                     for o in scene.objects if o.type == 'MESH'}
report['timings_s']['build'] = round(time.time() - T0, 1)
os.makedirs(os.path.dirname(OUT), exist_ok=True)
if SAVE_BLEND:
    bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath(SAVE_BLEND))

# ---------------------------------------------------------------- render
if MODE == 'render':
    scene.render.resolution_x, scene.render.resolution_y = RES; scene.render.resolution_percentage = 100
    cy.samples = SAMPLES; cy.use_denoising = True
    try: cy.denoiser = 'OPTIX' if prefs.compute_device_type == 'OPTIX' else 'OPENIMAGEDENOISE'
    except Exception: pass
    scene.render.image_settings.file_format = 'PNG'; scene.render.image_settings.color_depth = '16'
    scene.render.filepath = OUT
    t = time.time(); bpy.ops.render.render(write_still=True); report['timings_s']['render'] = round(time.time() - t, 1)

# ---------------------------------------------------------------- bake lightmaps + export GLB
if MODE == 'bake':
    out_dir = os.path.join(os.path.dirname(GLB), '..', '..', '_render', 'out', 'warehouse', 'lightmaps')
    out_dir = os.path.abspath(out_dir); os.makedirs(out_dir, exist_ok=True)
    haze.hide_render = True
    cy.samples = BAKE_SAMPLES; cy.use_denoising = False
    scene.render.bake.margin = 6
    scene.render.image_settings.file_format = 'PNG'; scene.render.image_settings.color_depth = '8'
    LM = dict(static_floor=(1024, 2048), static_walls=(2048, 2048), static_steel=(2048, 2048), static_roof=(1024, 1024),
              static_booth=(1024, 1024), static_rig=(512, 512))
    report['lightmaps'] = {}
    for ob in STATIC:
        w, h = LM[ob.name]
        bpy.ops.object.select_all(action='DESELECT'); ob.select_set(True); bpy.context.view_layer.objects.active = ob
        if not ob.data.uv_layers: ob.data.uv_layers.new(name='lightmap')
        if ob.name == 'static_floor':
            uvl = ob.data.uv_layers.active.data
            for lp in ob.data.loops:
                co = ob.data.vertices[lp.vertex_index].co
                uvl[lp.index].uv = ((co.x + W) / (2 * W), (co.y - FRONT_Y) / (WALL_Y - FRONT_Y))
        else:
            bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
            bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=0.004, area_weight=1.0)
            bpy.ops.uv.select_all(action='SELECT')
            bpy.ops.uv.pack_islands(rotate=True, margin=0.004)   # smart_project alone left ~80% of the walls map empty
            bpy.ops.object.mode_set(mode='OBJECT')
        img = bpy.data.images.new('lm_' + ob.name, w, h, float_buffer=True)
        for m in ob.data.materials:
            nd = m.node_tree.nodes.new('ShaderNodeTexImage'); nd.image = img; m.node_tree.nodes.active = nd
        t = time.time()
        bpy.ops.object.bake(type='DIFFUSE', pass_filter={'DIRECT', 'INDIRECT', 'COLOR'}, margin=6, use_clear=True)
        # emissive surfaces (windows, exit signs, screens) are not in DIFFUSE: add an EMIT pass on top
        img_e = bpy.data.images.new('le_' + ob.name, w, h, float_buffer=True)
        for m in ob.data.materials:
            nd = m.node_tree.nodes.new('ShaderNodeTexImage'); nd.image = img_e; m.node_tree.nodes.active = nd
        bpy.ops.object.bake(type='EMIT', margin=6, use_clear=True)
        import numpy as np
        a = np.empty(w * h * 4, dtype=np.float32); img.pixels.foreach_get(a)
        e = np.empty(w * h * 4, dtype=np.float32); img_e.pixels.foreach_get(e)
        a[0::4] += e[0::4]; a[1::4] += e[1::4]; a[2::4] += e[2::4]; a[3::4] = 1.0
        # bake noise: separable binomial blur (sigma ~1 px); the 6 px bake margin keeps seams clean
        im = a.reshape(h, w, 4); kern = np.array([1, 4, 6, 4, 1], np.float32) / 16
        for ax in (0, 1):
            pad = [(0, 0)] * 3; pad[ax] = (2, 2); P_ = np.pad(im, pad, mode='edge')
            im = sum(kern[t] * np.take(P_, range(t, t + im.shape[ax]), axis=ax) for t in range(5))
        im[..., 3] = 1.0; a = np.ascontiguousarray(im, dtype=np.float32).ravel()
        img.pixels.foreach_set(a)
        path = os.path.join(out_dir, f'lm_{ob.name}.png')
        img.save_render(path, scene=scene)        # AgX view applied: display-referred lightmap
        report['lightmaps'][ob.name] = dict(size=[w, h], seconds=round(time.time() - t, 1), mean=float(a[0::4].mean()))
        # export material: unlit-style (black base + baked emissive), floor keeps a low roughness for web reflections
        lm = bpy.data.images.load(path); bm_ = bpy.data.materials.new('bk_' + ob.name); n = NT(bm_)
        tex = n.n('ShaderNodeTexImage'); tex.image = lm
        n.bsdf((0, 0, 0), 0.22 if ob.name == 'static_floor' else 0.85, emit=tex.outputs['Color'], emit_s=1.0)
        ob.data.materials.clear(); ob.data.materials.append(bm_)
        for p in ob.data.polygons: p.material_index = 0
    # export
    bpy.ops.object.select_all(action='DESELECT')
    exp = [o for o in scene.objects if o.type == 'MESH' and o.name != 'haze'] + [cam]
    for o in exp: o.select_set(True)
    os.makedirs(os.path.dirname(GLB), exist_ok=True)
    t = time.time()
    kw = dict(filepath=GLB, export_format='GLB', use_selection=True, export_apply=True, export_yup=True,
              export_image_format='WEBP', export_image_quality=80, export_extras=True, export_cameras=True, export_lights=False)
    if '--draco' in argv:
        kw.update(export_draco_mesh_compression_enable=True, export_draco_mesh_compression_level=6)
    bpy.ops.export_scene.gltf(**kw)
    report['timings_s']['export'] = round(time.time() - t, 1)
    report['glb'] = dict(path=GLB, bytes=os.path.getsize(GLB))
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(os.path.dirname(os.path.abspath(SAVE_BLEND)), 'warehouse_baked.blend'))

report['timings_s']['total'] = round(time.time() - T0, 1)
rp = os.path.splitext(OUT if MODE == 'render' else GLB)[0] + '_report.json'
if MODE == 'bake': rp = os.path.join(os.path.dirname(os.path.abspath(SAVE_BLEND)), 'bake_report.json')
json.dump(report, open(rp, 'w'), indent=1)
print('REPORT', rp)
