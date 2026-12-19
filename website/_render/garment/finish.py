# Materials from the atlas + the parts a flat panel cannot make (rib collar and cuffs, hood, raw fray, cargo pockets,
# cage lattice, rings, straps), then the render .blend and the web GLB (1024 JPEG textures).
# python website/_render/blender.py -b garment/out/<name>/sim.blend -P garment/finish.py -- <name>
import bpy, bmesh, sys, os, math, json, random
from mathutils import Vector, Matrix
from mathutils.bvhtree import BVHTree

HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import garment_core as G

NAME = sys.argv[sys.argv.index('--') + 1]
OUT = os.path.join(HERE, 'out', NAME)
FIX = os.environ.get('SURGE_FIX') == '1'      # task 119: the #30 review geometry fixes; writes assets/3d/worn/src/<name>.glb and render_fix.blend, shop GLBs untouched
GLB = os.path.abspath(os.path.join(HERE, '..', '..', 'assets', '3d', *(['worn', 'src'] if FIX else []), NAME + '.glb'))
g = G.garment(NAME)
T = bpy.data.objects['Garment']
for o in list(bpy.data.objects):
    if o != T: bpy.data.objects.remove(o)
scn = bpy.context.scene
T.hide_render = False
random.seed(7)


def lin(c): return tuple(((v / 255) / 12.92 if v / 255 <= 0.04045 else (((v / 255) + 0.055) / 1.055) ** 2.4) for v in c) + (1,)


def plain(name, colour, rough, metal=0.0, spec=0.08):
    m = bpy.data.materials.new(name); m.use_nodes = True; p = m.node_tree.nodes['Principled BSDF']
    p.inputs['Base Color'].default_value = lin(colour); p.inputs['Roughness'].default_value = rough
    p.inputs['Metallic'].default_value = metal; p.inputs['Specular IOR Level'].default_value = spec
    return m


def atlas_material():
    m = bpy.data.materials.new(NAME + '_fabric'); m.use_nodes = True; nt = m.node_tree
    p = nt.nodes['Principled BSDF']; N = nt.nodes.new; L = nt.links.new
    def tex(fn, cs):
        t = N('ShaderNodeTexImage'); t.image = bpy.data.images.load(os.path.join(OUT, fn)); t.image.colorspace_settings.name = cs; t.image.pack(); t.extension = 'EXTEND'; return t
    col, orm, nrm = tex('color.png', 'sRGB'), tex('orm.png', 'Non-Color'), tex('normal.png', 'Non-Color')
    sep = N('ShaderNodeSeparateColor'); L(orm.outputs['Color'], sep.inputs['Color'])
    nm = N('ShaderNodeNormalMap'); nm.inputs['Strength'].default_value = 0.55 if NAME == 'cargo_cage' else 0.8; L(nrm.outputs['Color'], nm.inputs['Color'])
    L(col.outputs['Color'], p.inputs['Base Color']); L(sep.outputs['Green'], p.inputs['Roughness']); L(sep.outputs['Blue'], p.inputs['Metallic']); L(nm.outputs['Normal'], p.inputs['Normal'])
    p.inputs['Specular IOR Level'].default_value = G.FABRIC[NAME]['spec']
    return m


RIB = {'tee_eye': (176, 14, 24), 'hoodie_raw': (10, 10, 12), 'cargo_cage': (12, 12, 14)}[NAME]
fabric = atlas_material()
rib = plain('rib', RIB, 0.92)
T.data.materials.clear(); T.data.materials.append(fabric)
chrome = plain('chrome', (232, 232, 238), 0.14, 1.0, 0.5)
black_metal = plain('black_metal', (70, 72, 78), 0.32, 1.0, 0.5)
webbing = plain('webbing', (14, 14, 16), 0.6, 0.0, 0.2)
bone_thread = plain('bone_thread', (214, 208, 196), 0.8)
black_thread = plain('black_thread', (20, 20, 22), 0.85)
TILE_M = 0.37                  # metres covered by tile_normal.png


def cloth(name, colour):
    """The same cloth as the body, for the modelled parts: flat colour + the tiling weave normal."""
    m = plain(name, colour, G.FABRIC[NAME]['rough'], 0.0, G.FABRIC[NAME]['spec']); nt = m.node_tree
    t = nt.nodes.new('ShaderNodeTexImage'); t.image = bpy.data.images.load(os.path.join(OUT, 'tile_normal.png'), check_existing=True)
    t.image.colorspace_settings.name = 'Non-Color'; t.image.pack()
    nm = nt.nodes.new('ShaderNodeNormalMap'); nm.inputs['Strength'].default_value = 0.55 if NAME == 'cargo_cage' else 0.8
    nt.links.new(t.outputs['Color'], nm.inputs['Color']); nt.links.new(nm.outputs['Normal'], nt.nodes['Principled BSDF'].inputs['Normal'])
    return m


shell = cloth('shell', {'tee_eye': (204, 10, 40), 'hoodie_raw': (13, 13, 15), 'cargo_cage': (17, 17, 19)}[NAME])


def add(name, verts, faces, mat, smooth=True, uvs=None):
    me = bpy.data.meshes.new(name); me.from_pydata([tuple(v) for v in verts], [], faces); me.update()
    for p in me.polygons: p.use_smooth = smooth
    if uvs:
        layer = me.uv_layers.new(name='UVMap')
        for poly in me.polygons:
            for li in poly.loop_indices: layer.data[li].uv = uvs[me.loops[li].vertex_index]
    me.materials.append(mat)
    o = bpy.data.objects.new(name, me); scn.collection.objects.link(o)
    return o


def tube(name, pts, r, mat, sides=8, closed=False, flat=1.0, normals=None):
    """Sweep a circle (or a flattened ring: width r along the side vector, thickness r*flat along the normal)."""
    n = len(pts); V = []; F = []
    for i, p in enumerate(pts):
        a = pts[(i - 1) % n] if (closed or i > 0) else p
        b = pts[(i + 1) % n] if (closed or i < n - 1) else p
        t = (b - a).normalized()
        nr = normals[i] if normals else (Vector((0, -1, 0)) if abs(t.y) < 0.9 else Vector((0, 0, 1)))
        nr = (nr - t * nr.dot(t)).normalized()
        s = t.cross(nr).normalized()
        for k in range(sides):
            th = 2 * math.pi * k / sides
            V.append(p + s * math.cos(th) * r + nr * math.sin(th) * r * flat)
    for i in range(n if closed else n - 1):
        j = (i + 1) % n
        for k in range(sides):
            k2 = (k + 1) % sides
            F.append((i * sides + k, j * sides + k, j * sides + k2, i * sides + k2))
    if not closed:
        F.append(tuple(range(sides))[::-1]); F.append(tuple((n - 1) * sides + k for k in range(sides)))
    o = add(name, V, F, mat)
    bm = bmesh.new(); bm.from_mesh(o.data); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(o.data); bm.free()
    return o


def torus(name, c, normal, R, r, mat, seg=28, sides=8):
    n = normal.normalized(); a = n.orthogonal().normalized(); b = n.cross(a)
    pts = [c + (a * math.cos(2 * math.pi * i / seg) + b * math.sin(2 * math.pi * i / seg)) * R for i in range(seg)]
    return tube(name, pts, r, mat, sides, closed=True, normals=[n] * seg)


# ---------------- the draped surface: boundary loops and ray projection ----------------
bm = bmesh.new(); bm.from_mesh(T.data); bm.normal_update(); bm.verts.ensure_lookup_table()
BVH = BVHTree.FromBMesh(bm)
todo = {e for e in bm.edges if e.is_boundary}; loops = []
while todo:
    e = todo.pop(); chain = [e.verts[0], e.verts[1]]
    while True:
        nxt = [x for x in chain[-1].link_edges if x in todo]
        if not nxt: break
        todo.remove(nxt[0]); chain.append(nxt[0].other_vert(chain[-1]))
        if chain[-1] is chain[0]: chain.pop(); break
    loops.append([(v.co.copy(), v.normal.copy()) for v in chain])
bm.free()
loops = [l for l in loops if len(l) > 12]
mean = lambda l: sum((p for p, _ in l), Vector()) / len(l)
if NAME == 'cargo_cage':
    waist = max(loops, key=lambda l: mean(l).z); hems = [l for l in loops if mean(l).z < mean(waist).z - 0.6]
    neck, cuffs, hem = waist, hems, None
else:
    cuffs = sorted(loops, key=lambda l: abs(mean(l).x))[-2:]
    rest = [l for l in loops if l not in cuffs]
    neck = max(rest, key=lambda l: mean(l).z); hem = min(rest, key=lambda l: mean(l).z)
print('LOOPS', [(len(l), [round(v, 2) for v in mean(l)]) for l in loops])


def smooth_loop(l, it=4):
    pts = [p for p, _ in l]; nr = [n for _, n in l]
    for _ in range(it):
        pts = [(pts[i - 1] + pts[i] * 2 + pts[(i + 1) % len(pts)]) / 4 for i in range(len(pts))]
        nr = [(nr[i - 1] + nr[i] * 2 + nr[(i + 1) % len(nr)]).normalized() for i in range(len(nr))]
    return pts, nr


def band(name, loop, width, thick, mat, lie_flat=False):
    """Rib/waist/cuff band round an opening. Default: width runs along the cloth (up a waist, along an arm);
    lie_flat (crew neck): width runs out across the shoulders."""
    pts, nr = smooth_loop(loop)
    c = sum(pts, Vector()) / len(pts)
    radial = [(p - c).normalized() for p in pts]
    if lie_flat: return tube(name, pts, thick / 2, mat, 8, closed=True, flat=width / thick, normals=radial)
    return tube(name, pts, width / 2, mat, 8, closed=True, flat=thick / width, normals=radial)


def shoot(origin, direction, offset):
    hit, nrm, _, _ = BVH.ray_cast(origin, direction.normalized(), 4.0)
    if hit is None:
        hit, nrm, _, _ = BVH.find_nearest(origin + direction.normalized() * 2.0)
    if nrm.dot(direction) > 0: nrm = -nrm
    return hit + nrm * offset, nrm


def sheet(name, nu, nv, point, mat, thick=0.0):
    V = [point(i / (nu - 1), j / (nv - 1)) for j in range(nv) for i in range(nu)]
    F = [(j * nu + i, j * nu + i + 1, (j + 1) * nu + i + 1, (j + 1) * nu + i) for j in range(nv - 1) for i in range(nu - 1)]
    U, rows = [], [0.0] * nu       # UVs in metres of cloth
    for j in range(nv):
        along = 0.0
        for i in range(nu):
            if i: along += (V[j * nu + i] - V[j * nu + i - 1]).length
            if j: rows[i] += (V[j * nu + i] - V[(j - 1) * nu + i]).length
            U.append((along / TILE_M, rows[i] / TILE_M))
    o = add(name, V, F, mat, uvs=U)
    if thick:
        mod = o.modifiers.new('sol', 'SOLIDIFY'); mod.thickness = thick; mod.offset = 0.0
    return o


def fray(loop, down, count, mat, lo=0.006, hi=0.022, w=0.0007):
    """Loose threads along a raw edge: thin tapered ribbons with a little curl."""
    V, F = [], []
    pts = [p for p, _ in loop]; nr = [n for _, n in loop]
    for _ in range(count):
        i = random.randrange(len(pts)); j = (i + 1) % len(pts); t = random.random()
        p = pts[i].lerp(pts[j], t); n = nr[i]
        L = random.uniform(lo, hi) * (1 if random.random() > 0.06 else 1.8)
        side = (pts[j] - pts[i]).normalized()
        d = (down + Vector((random.uniform(-.5, .5), random.uniform(-.5, .5), random.uniform(-.2, .3))) * 0.7).normalized()
        if FIX:   # soft frayed thread: hair-thin, five segments, a lazy S-curl, tapering to nothing (no flat shards)
            a = p + n * 0.0012; ww = w * 0.5; amp = random.uniform(0.15, 0.45) * L; ph = random.uniform(0, 6.28); k = len(V)
            ring = []
            for q in range(6):
                u = q / 5; c_ = a + d * L * u + side * math.sin(ph + u * 4.2) * amp * u + n * math.sin(ph * 1.7 + u * 3.1) * amp * 0.5 * u
                ring.append((c_, ww * (1 - u * 0.85)))
            for c_, wq in ring: V += [c_ - side * wq, c_ + side * wq]
            for q in range(5): F.append((k + 2 * q, k + 2 * q + 1, k + 2 * q + 3, k + 2 * q + 2))
            continue
        a = p + n * 0.0012; b = a + d * L * 0.55 + side * random.uniform(-.004, .004); c = a + d * L + side * random.uniform(-.006, .006) + n * random.uniform(-.003, .004)
        k = len(V); V += [a - side * w, a + side * w, b + side * w * .7, b - side * w * .7, c]
        F += [(k, k + 1, k + 2, k + 3), (k + 3, k + 2, k + 4)]
    return add('fray', V, F, mat, smooth=False)


# ================================================================ per garment
if NAME == 'tee_eye':
    band('collar', neck, 0.022, 0.006, rib, lie_flat=True)
    for c in cuffs: band('cuff', c, 0.014, 0.004, rib)

if NAME == 'hoodie_raw':
    lining = cloth('lining', (70, 73, 80))      # steel jersey inside the hood, so the opening reads as a space
    npts, _ = smooth_loop(neck, 3)
    nc = sum(npts, Vector()) / len(npts)
    ring = sorted((((math.atan2(q.x - nc.x, -(q.y - nc.y)) / (2 * math.pi)) % 1.0, q) for q in npts), key=lambda e: e[0])

    def around(t):
        t %= 1.0
        k = next((i for i, (a_, _) in enumerate(ring) if a_ >= t), 0)
        (t0, p0), (t1, p1) = ring[k - 1], ring[k]
        f = ((t - t0) % 1.0) / (((t1 - t0) % 1.0) or 1)
        return p0.lerp(p1, min(1.0, f))

    def neck_at(t):     # the draped neckline, made left/right symmetric
        a_, b_ = around(t), around(1.0 - t)
        return ((a_.x - b_.x) / 2, (a_.y + b_.y) / 2, (a_.z + b_.z) / 2)

    lift = neck_at(0.5)[2] - G.hood_neck(0.5)[2]

    def ray(o, d): return BVH.ray_cast(o, d, 4.0)[0]

    def clear(p, s_):   # keep the hood outside the body of the hoodie
        if s_ <= 0.02: return p
        k = min(1.0, (s_ - 0.02) / 0.1)
        if p.y > 0.03 and abs(p.x) < 0.22:
            h = ray(Vector((p.x, 1.0, p.z)), Vector((0, -1, 0)))
            if h is not None and p.y < h.y + 0.013: p.y += (h.y + 0.013 - p.y) * k
        if abs(p.x) > 0.1:
            h = ray(Vector((p.x, p.y, 2.0)), Vector((0, 0, -1)))
            if h is not None and p.z < h.z + 0.021: p.z += (h.z + 0.021 - p.z) * k
        if p.y < -0.03:
            h = ray(Vector((p.x, -1.0, p.z)), Vector((0, 1, 0)))
            if h is not None and p.y > h.y - 0.011: p.y += (h.y - 0.011 - p.y) * k
        return p

    def hp(t, s_):
        p = Vector(G.hood_surface(t, s_, neck=neck_at))
        p.z += lift * s_
        return clear(p, s_)

    NT, NS = 73, 27
    grid = [[hp(i / (NT - 1), j / (NS - 1)) for i in range(NT)] for j in range(NS)]

    def raw_normal(i, j):
        du = grid[j][min(i + 1, NT - 1)] - grid[j][max(i - 1, 0)]
        dv = grid[min(j + 1, NS - 1)][i] - grid[max(j - 1, 0)][i]
        n_ = du.cross(dv)
        return n_.normalized() if n_.length > 1e-9 else Vector((0, 0, 1))

    ref_ = Vector((0.0, -0.02, G.TOP + 0.2))     # a point inside the opening
    inward_sign = 1.0 if raw_normal(NT // 2, NS // 2).dot(ref_ - grid[NS // 2][NT // 2]) > 0 else -1.0
    normals = [[raw_normal(i, j) * inward_sign for i in range(NT)] for j in range(NS)]

    def n_in(t, s_): return normals[round(s_ * (NS - 1))][round(t * (NT - 1))]
    def off(t, s_, d): return hp(t, s_) + n_in(t, s_) * d

    sheet('hood', NT, NS, lambda u, v: off(u, v, -0.0038 * min(1.0, G._wback(u) / 0.25)), shell)
    sheet('hood_lining', 45, 19, lambda u, v: off(0.23 + 0.54 * u, 0.34 + 0.66 * v, 0.0034), lining)
    # cord channel: a padded folded band round the face opening, twin stitched
    rim_pts = [hp(i / 90, 1.0) for i in range(90)]
    rim_n = [n_in(i / 90, 1.0) for i in range(90)]
    if FIX:   # a folded rib edge about 1 cm wide, not a 25 mm rubber hose
        tube('hood_channel', rim_pts, 0.0055, rib, 10, closed=True, flat=0.42, normals=rim_n)
    else:
        tube('hood_channel', rim_pts, 0.0125, shell, 12, closed=True, flat=0.6, normals=rim_n)
    for s_ in (0.90, 0.855):   # outside only, and behind the shoulders
        line_ = [off(i / 90, s_, -0.0048) for i in range(16, 75)]
        tube('hood_stitch', line_, 0.0009, bone_thread, 4, normals=[n_in(i / 90, s_) for i in range(16, 75)])
    for d in (0.0052, -0.0052):    # exposed centre-back seam, outside and in
        seam_ = [off(0.5, j / 26, d) for j in range(3, 26)]
        tube('hood_seam', seam_, 0.0021 if d < 0 else 0.0012, bone_thread, 6, normals=[n_in(0.5, j / 26) for j in range(3, 26)])
    band('collar', neck, 0.012, 0.005, rib, lie_flat=True)
    for sgn, t in ((1, 0.085), (-1, 0.915)):    # drawcords out of metal eyelets in the channel
        p0 = hp(t, 1.0); nrm_ = Vector((0.0, -1.0, 0.25)).normalized()
        eye_ = p0 + nrm_ * 0.0085
        torus('eyelet', eye_, nrm_, 0.0060, 0.0022, chrome, 20, 8)
        zmid = neck_at(0.0)[2] - 0.07
        q, _ = shoot(Vector((sgn * 0.037, -1.0, zmid)), Vector((0, 1, 0)), 0.011)
        cord = [eye_ - nrm_ * 0.003]
        c1 = eye_ + Vector((0, -0.022, -0.012))
        for i in range(1, 9):
            u = i / 8
            cord.append(cord[0] * (1 - u) ** 2 + c1 * 2 * u * (1 - u) + q * u * u)
        for i in range(1, 13):
            z = zmid - 0.018 * i
            pt, _ = shoot(Vector((sgn * (0.037 + 0.004 * math.sin(i * 0.55)), -1.0, z)), Vector((0, 1, 0)), 0.009)
            cord.append(pt)
        tube('cord', cord, 0.0034, webbing)
        tube('aglet', [cord[-1], cord[-1] - Vector((0, 0, 0.026))], 0.0040, chrome)
    # kangaroo pocket with raw top edges
    def pocket(u, v):
        half = 0.165 - 0.05 * v ** 1.5
        x = -half + 2 * half * u; z = mean(hem).z + 0.035 + 0.185 * v
        p, _ = shoot(Vector((x, -1.0, z)), Vector((0, 1, 0)), 0.006 + 0.008 * math.sin(math.pi * u) * math.sin(math.pi * min(1, v * 0.9 + 0.05)))
        return p
    sheet('pocket', 34, 18, pocket, shell, 0.004)
    for path in ([pocket(i / 24, 1.0) for i in range(25)], [pocket(0.0, i / 16) for i in range(17)], [pocket(1.0, i / 16) for i in range(17)]):
        tube('pocket_seam', [p + Vector((0, -0.003, 0)) for p in path], 0.0018, bone_thread, 6)
    fray([(pocket(i / 40, 1.0), Vector((0, -1, 0))) for i in range(41)] + [(pocket(1 - i / 40, 1.0), Vector((0, -1, 0))) for i in range(1, 40)], Vector((0, -0.2, 1)), 260, bone_thread, 0.003, 0.009)
    fray(hem, Vector((0, 0, -1)), 620, black_thread)
    fray(hem, Vector((0, 0, -1)), 120, bone_thread, 0.004, 0.015, 0.0005)
    for c_ in cuffs:
        axis = (mean(c_) - Vector((0, 0, 0.45))).normalized()
        band('cuff', c_, 0.04, 0.008, rib)
        fray(c_, axis, 120, black_thread, 0.01, 0.028)

if NAME == 'cargo_cage':
    W = G.WAIST
    band('waistband', waist, 0.052, 0.009, rib)
    # belt loops + buckle
    pts, nr = smooth_loop(waist, 3)
    for ang in (-150, -115, -65, -30, 40, 90, 140):
        a = math.radians(ang); d = Vector((math.cos(a), math.sin(a), 0))
        p = max(pts, key=lambda q: q.normalized().dot(d) if q.length else 0)
        p = max(pts, key=lambda q: Vector((q.x, q.y, 0)).normalized().dot(d))
        out_ = Vector((p.x, p.y, 0)).normalized() * 0.007
        tube('loop', [p + out_ * 0.7 + Vector((0, 0, 0.022)), p + out_ * 0.7 + Vector((0, 0, -0.028))], 0.008, webbing, 8, flat=0.3, normals=[out_.normalized()] * 2)
    front = min(pts, key=lambda q: (q.y, abs(q.x)))
    front = min((q for q in pts if abs(q.x) < 0.02), key=lambda q: q.y, default=front)
    def box(name, c, sx, sy, sz, mat):
        bpy.ops.mesh.primitive_cube_add(size=1, location=c); o = bpy.context.object; o.name = name; o.scale = (sx, sy, sz)
        bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
        b = o.modifiers.new('bev', 'BEVEL'); b.width = min(sx, sy, sz) * 0.3; b.segments = 2
        o.data.materials.append(mat); return o
    box('buckle', front + Vector((0, -0.012, 0)), 0.058, 0.01, 0.042, black_metal)
    box('buckle_bar', front + Vector((0.004, -0.019, 0)), 0.01, 0.008, 0.034, chrome)
    for sgn in (1, -1):
        side = Vector((-sgn, 0, 0)); origin = lambda y, z, s=sgn: Vector((s * 1.0, y, z))
        def surf(u, v, z0, z1, hw, off, bulge):
            y = -hw + 2 * hw * u; z = z0 + (z1 - z0) * v
            p, _ = shoot(Vector((sgn * 1.0, y, z)), Vector((-sgn, 0, 0)), off + bulge * (math.sin(math.pi * u) * math.sin(math.pi * v)) ** 0.35)
            return p
        z0, z1 = W - 0.68, W - 0.45; HW = 0.088; DEPTH = 0.030
        def on_leg(y, z, lift):
            p, _ = shoot(Vector((sgn * 1.0, y, z)), Vector((-sgn, 0, 0)), 0.0)
            return p + Vector((sgn * lift, 0, 0))
        def face(u, v, extra=0.0):     # pocket front: stands DEPTH off the leg, softly filled
            y = -HW + 2 * HW * u; z = z0 + (z1 - z0) * v
            fill = (math.sin(math.pi * min(0.98, max(0.02, u))) * math.sin(math.pi * min(0.98, max(0.02, v)))) ** 0.3
            sag = 0.004 * math.sin(2 * math.pi * u * 1.5 + 5 * v) * (1 - v)
            return on_leg(y, z, 0.006 + DEPTH * (0.62 + 0.38 * fill) + sag + extra)
        sheet('pocket', 18, 20, face, shell, 0.0025)
        # gussets: side and bottom walls folded back to the leg, with a bellows crease
        def rim_uv(k):                 # down one side, along the bottom, up the other
            if k <= 1: return (0.0, 1 - k)
            if k <= 2: return (k - 1, 0.0)
            return (1.0, k - 2)
        def wall(a_, v):
            u_, v_ = rim_uv(a_ * 3)
            back = on_leg(-HW + 2 * HW * u_, z0 + (z1 - z0) * v_, 0.003)
            back.y *= 0.93
            p = back.lerp(face(u_, v_), v)
            crease = math.sin(math.pi * v)
            if u_ in (0.0, 1.0): p.y -= math.copysign(0.006 * crease, p.y)
            if v_ == 0.0: p.z += 0.006 * crease
            return p
        sheet('gusset', 43, 5, wall, shell, 0.002)
        for k_, rr in ((0.5, 0.0012), (1.0, 0.0022)):
            path = [wall(i / 60, k_) for i in range(61)]
            tube('pocket_edge', path, rr, webbing, 6, normals=[Vector((sgn, 0, 0))] * len(path))
        def flap(u, v):                # hangs over the top of the pocket, a little wider, with a curved lower edge
            y = (-HW - 0.006) + 2 * (HW + 0.006) * u
            low = z1 - 0.052 + 0.014 * (2 * u - 1) ** 4
            z = low + (z1 + 0.022 - low) * v
            lift = 0.006 + DEPTH + 0.012 - 0.022 * v ** 3
            return on_leg(y, z, lift + 0.003 * math.sin(math.pi * u))
        sheet('flap', 18, 8, flap, shell, 0.0045)
        tube('flap_stitch', [flap(i / 30, 0.12) + Vector((sgn * 0.0028, 0, 0)) for i in range(31)], 0.0011, webbing, 5, normals=[Vector((sgn, 0, 0))] * 31)
        for u in (0.2, 0.8):           # snap buttons
            c_ = flap(u, 0.3) + Vector((sgn * 0.0045, 0, 0))
            torus('snap', c_, Vector((sgn, 0, 0)), 0.0068, 0.0028, black_metal, 18, 7)
            torus('snap_core', c_, Vector((sgn, 0, 0)), 0.0026, 0.0022, chrome, 12, 6)
        # cage lattice: two families of diagonal bars on the pocket face, below the flap
        for fam in (1, -1):
            for k in range(-3, 6):
                path = []
                for i in range(25):
                    t = i / 24
                    u = k / 5.0 + (t if fam > 0 else 1 - t) * 0.6
                    if 0.0 <= u <= 1.0: path.append(face(0.07 + 0.86 * u, 0.06 + 0.64 * t, 0.0045))
                if len(path) > 3: tube('cage', path, 0.0021, chrome, 5, normals=[Vector((sgn, 0, 0))] * len(path))
        for v in (0.06, 0.70):
            tube('cage_rail', [face(0.07 + 0.86 * i / 24, v, 0.0048) for i in range(25)], 0.0027, chrome, 6, normals=[Vector((sgn, 0, 0))] * 25)
        for y in (-0.055, 0.055):    # D-rings under the flap corners
            p, _ = shoot(Vector((sgn * 1.0, y * 2.0, z1 - 0.02)), Vector((-sgn, 0, 0)), 0.006)
            torus('ring', p, Vector((sgn, 0, 0)), 0.012, 0.0028, chrome)
        # hanging strap: waist -> knee, loose loop in front of the pocket side, ring at both ends
        a_, _ = shoot(Vector((sgn * 1.0, 0.035, W - 0.05)), Vector((-sgn, 0, 0)), 0.014)
        b_, _ = shoot(Vector((sgn * 1.0, 0.06, W - 0.66)), Vector((-sgn, 0, 0)), 0.02)
        path = []
        hit = [shoot(Vector((sgn * 1.0, 0.035 + 0.025 * i / 29, a_.z + (b_.z - a_.z) * i / 29 - 0.07 * math.sin(math.pi * i / 29))), Vector((-sgn, 0, 0)), 0.0)[0] for i in range(30)]
        xs = [abs(h.x) for h in hit]
        for i in range(30):    # running max, then average: a slack strap bridges the folds
            t = i / 29
            wide = sum(max(xs[max(0, j - 3):j + 4]) for j in range(max(0, i - 3), min(30, i + 4))) / (min(30, i + 4) - max(0, i - 3))
            x = wide + 0.014 + 0.045 * math.sin(math.pi * t)
            path.append(Vector((sgn * x, 0.035 + 0.025 * t, a_.z + (b_.z - a_.z) * t - 0.07 * math.sin(math.pi * t))))
        path = [a_] + path[1:-1] + [b_]
        tube('strap', path, 0.0125, webbing, 8, flat=0.18, normals=[Vector((sgn, 0, 0))] * len(path))
        torus('strap_ring', a_, Vector((sgn, 0, 0)), 0.016, 0.0034, chrome)
        torus('strap_ring', b_, Vector((sgn, 0, 0)), 0.016, 0.0034, chrome)
        # adjuster straps at the ankle
        z = mean(hems[0]).z + 0.14
        leg_c = Vector((sgn * G.leg_axis(z - W), 0, z))
        radii = []
        for i in range(32):    # first hit from the leg axis outward: the cinch sits on the cloth
            ang = 2 * math.pi * i / 32; d = Vector((math.cos(ang), math.sin(ang), 0))
            q = BVH.ray_cast(leg_c, d, 0.19)[0]
            radii.append((q - leg_c).length if q is not None else None)
        known = sorted(r for r in radii if r is not None); mid = known[len(known) // 2]
        radii = [mid if r is None else r for r in radii]
        radii = [max(radii[i], sum(radii[(i + k) % 32] for k in (-2, -1, 0, 1, 2)) / 5) + 0.005 for i in range(32)]
        ring_pts = [leg_c + Vector((math.cos(2 * math.pi * i / 32), math.sin(2 * math.pi * i / 32), 0)) * radii[i] for i in range(32)]
        if FIX:   # a fabric drawcord channel (22 mm of the cargo cloth, turned and stitched) with the cord and a spring cord lock
            tube('ankle_channel', ring_pts, 0.011, shell, 8, closed=True, flat=0.30, normals=[(q - leg_c).normalized() for q in ring_pts])
            for off_ in (0.0035, -0.0035):
                tube('ankle_stitch', [q + (q - leg_c).normalized() * 0.0019 + Vector((0, 0, off_ * 2.6)) for q in ring_pts], 0.0007, webbing, 4, closed=True, normals=[(q - leg_c).normalized() for q in ring_pts])
            p = max(ring_pts, key=lambda q: sgn * q.x); out_ = Vector((sgn, 0, 0))
            lock = p + out_ * 0.011 + Vector((0, 0, -0.004))
            box('cord_lock', lock, 0.010, 0.012, 0.016, black_metal)
            for dy in (-0.004, 0.004):   # two cord ends: out of the channel, through the lock, hanging with knotted tips
                path = [p + out_ * 0.002 + Vector((0, dy, 0.003)), lock + Vector((0, dy, 0.006)), lock + Vector((out_.x * 0.004, dy * 2.4, -0.026)), lock + Vector((out_.x * 0.006, dy * 3.2, -0.052))]
                tube('cord', path, 0.0016, webbing, 6)
                torus('cord_tip', path[-1], Vector((0, 0, 1)), 0.0028, 0.0017, webbing, 10, 5)
        else:
            tube('ankle_strap', ring_pts, 0.012, webbing, 8, closed=True, flat=0.2, normals=[(q - leg_c).normalized() for q in ring_pts])
            p = max(ring_pts, key=lambda q: sgn * q.x)
            torus('ankle_ring', p + Vector((sgn * 0.006, 0, 0)), Vector((sgn, 0, 0)), 0.014, 0.003, chrome)

# ---------------- cloth thickness, apply everything, save, export ----------------
sol = T.modifiers.new('sol', 'SOLIDIFY'); sol.thickness = {'tee_eye': 0.0016, 'hoodie_raw': 0.0032, 'cargo_cage': 0.0014}[NAME]; sol.offset = 0.0
for o in [o for o in scn.collection.objects if o.type == 'MESH']:
    bpy.context.view_layer.objects.active = o
    for m in list(o.modifiers): bpy.ops.object.modifier_apply(modifier=m.name)
# group parts by material: one mesh per material keeps the GLB small and draw calls low
byname = {}
for o in [o for o in scn.collection.objects if o.type == 'MESH' and o != T]:
    byname.setdefault(o.data.materials[0].name, []).append(o)
for mname, objs in byname.items():
    for o in bpy.data.objects: o.select_set(False)
    for o in objs: o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    if len(objs) > 1: bpy.ops.object.join()
    objs[0].name = NAME + '_' + mname
    me = objs[0].data
    if mname.split('.')[0] not in ('shell', 'lining'):
        while me.uv_layers: me.uv_layers.remove(me.uv_layers[0])
T.name = NAME + '_body'
meshes = [o for o in scn.collection.objects if o.type == 'MESH']
tris = sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in meshes)
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, 'render_fix.blend' if FIX else 'render.blend'))
for img in bpy.data.images:
    if img.size[0] > 1024: img.scale(1024, 1024); img.pack()
os.makedirs(os.path.dirname(GLB), exist_ok=True)
for o in bpy.data.objects: o.select_set(o.type == 'MESH')
bpy.ops.export_scene.gltf(filepath=GLB, export_format='GLB', use_selection=True, export_apply=True, export_yup=True,
                          export_image_format='JPEG', export_image_quality=80)
json.dump(dict(tris=tris, objects=len(meshes), glb_bytes=os.path.getsize(GLB)), open(os.path.join(OUT, 'finish_fix.json' if FIX else 'finish.json'), 'w'))
print('FINISH', NAME, 'tris', tris, 'objects', len(meshes), 'glb', os.path.getsize(GLB))
