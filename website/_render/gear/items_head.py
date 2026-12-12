# balaclava, shield visor, earplug pendant.  Each build returns (item_objects, show_objects)
from gear_common import *

LOGO = G.LOGO
EYE = dict(z=1.748, rx=0.056, rz=0.0215)


def bust(body, z0=1.462):
    """chrome display form (the mannequin's own head, shoulders pulled into a clean oval bust); render only, never exported"""
    keep = (body.co[:, 2] > z0 - 0.03) & (np.abs(body.co[:, 0]) < 0.30)
    o = submesh(body, keep, 'form', chrome('form_chrome', 0.11, (0.62, 0.63, 0.66), seed=51))
    for v in o.data.vertices:
        if v.co.z < 1.60:
            k = math.hypot(v.co.x / 0.128, (v.co.y - AXIS_Y) / 0.088)
            if k > 0.8:   # soft limit: k in (0.8, inf) -> (0.8, 1.0)
                s = (0.8 + 0.2 * math.tanh((k - 0.8) / 0.2)) / k
                v.co.x *= s; v.co.y = AXIS_Y + (v.co.y - AXIS_Y) * s
    bisect(o, (0, 0, z0), (0, 0, 1))
    bm = bmesh.new(); bm.from_mesh(o.data)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.0008)
    bmesh.ops.holes_fill(bm, edges=[e for e in bm.edges if e.is_boundary]); bm.to_mesh(o.data); bm.free()
    o.data.set_sharp_from_angle(angle=math.radians(50))
    box_uv(o, 0.12)
    return o


def brand_patch(name, centre, normal, width, mat, aspect, curve_body=None, lift=0.0012, up=(0, 0, 1)):
    """small flat woven label / etching, a 6x3 grid facing `normal`"""
    n = Vector(normal).normalized(); u = Vector(up); u = (u - n * u.dot(n)).normalized(); r = u.cross(n)
    hw, hh = width / 2, width / aspect / 2
    verts, uvs = [], []
    for j in range(4):
        for i in range(9):
            p = Vector(centre) + r * (-hw + width * i / 8) + u * (-hh + 2 * hh * j / 3)
            if curve_body is not None:
                q, _ = curve_body.nearest(p + n * 0.02, lift); p = Vector(q)
            verts.append(p); uvs.append((i / 8, j / 3))
    faces, luv = [], []
    for j in range(3):
        for i in range(8):
            a = j * 9 + i; q = [a, a + 1, a + 10, a + 9]
            faces.append(q); luv += [uvs[k] for k in q]
    return obj(name, verts, faces, mat, loop_uv=luv)


def balaclava(body):
    knit = pbr('bala_knit', (0.016, 0.016, 0.018), 0.88, height=G.rib_knit(512), nstr=3.0, spec=0.08, sheen=0.35, col_var=0.6, seed=3)
    seam = pbr('bala_seam', (0.028, 0.028, 0.03), 0.8, spec=0.1, seed=4)
    z0 = 1.515
    r = np.hypot(body.co[:, 0], body.co[:, 1] - AXIS_Y)
    keep = (body.co[:, 2] > z0 - 0.02) & (r < 0.145)
    o = submesh(body, keep, 'balaclava', knit, offset=0.0045, smooth_it=6)
    bisect(o, (0, 0, z0), (0, 0, 1))
    me = o.data
    # soft neck folds
    for v in me.vertices:
        z = v.co.z
        if 1.53 < z < 1.66:
            w = math.sin(math.pi * (z - 1.53) / 0.13)
            a = math.atan2(v.co.x, -(v.co.y - AXIS_Y))
            f = math.sin(z * 2 * math.pi / 0.028 + 1.7 * math.sin(a * 2.0)) * 0.55 + 0.45 * math.sin(a * 7 + z * 90)
            v.co += v.normal * (0.0028 * w * f + 0.0016 * w)
    # eye opening
    bm = bmesh.new(); bm.from_mesh(me)
    ell = lambda p: math.hypot(p.x / EYE['rx'], (p.z - EYE['z']) / EYE['rz'])
    front = lambda p: p.y < AXIS_Y - 0.03
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if front(f.calc_center_median()) and ell(f.calc_center_median()) < 1.0], context='FACES')
    for v in bm.verts:
        if v.is_boundary and front(v.co) and ell(v.co) < 1.8:
            k = 1.0 / max(ell(v.co), 1e-6)
            x, z = v.co.x * k, EYE['z'] + (v.co.z - EYE['z']) * k
            p, _ = body.front(x, z, 0.0045)
            v.co = Vector(p)
    bm.to_mesh(me); bm.free(); me.update()
    cyl_uv(o, 0.032)
    parts = [o]
    for i, loop in enumerate(boundary_loops(o)):
        q, closed = smooth_loop(loop, 6)
        eye = q[:, 2].mean() > 1.68
        parts.append(tube('hem%d' % i, q, 0.0034 if eye else 0.0042, seam, sides=8, closed=closed, tile=0.006))
    # sagittal seam over the crown + two flatlock stitch rows
    crown = [(0, -0.02, 1.80), (0, 0.04, 1.87), (0, 0.121, 1.90), (0, 0.20, 1.87), (0, 0.26, 1.76), (0, 0.22, 1.66), (0, 0.22, 1.56)]
    path, nrm = body.drape(crown, 0.0054, step=0.006)
    parts.append(strap('seam', path, nrm, 0.004, 0.0016, seam, tile=0.006))
    parts.append(stitches('seam_st', path, nrm, (-0.0042, 0.0042), 0.0003, seam))
    logo, asp = decal('bala_label', LOGO, rgb=(0.82, 0.81, 0.77), rough=0.75)
    ring, rn = body.ring(1.565, 0.0105, n=360)
    a = int(round(360 * 40 / 360))
    parts.append(brand_patch('label', ring[a], rn[a], 0.042, logo, asp))
    parts = [p for p in parts if p]
    return parts, parts + [bust(body)]


def visor(body):
    lens = pbr('visor_lens', (0.45, 0.012, 0.018), 0.045, metal=1.0, rough_var=0.012, col_var=0.05, seed=8)
    frame = chrome('visor_chrome', 0.06)
    cy, rx, ry = AXIS_Y, 0.0875, 0.090
    T = 1.62
    zc = 1.748

    def edge(t):
        s = abs(t) / T
        top = zc + 0.030 - 0.010 * s ** 3
        bot = zc - 0.028 + 0.015 * s ** 2.2
        if abs(t) < 0.24:
            bot += 0.015 * math.cos(math.pi / 2 * t / 0.24) ** 2   # nose notch
        return top, bot

    def P(t, z, grow=0.0):
        wrap = 1.0 - 0.10 * ((z - zc) / 0.03) ** 2 * 0.3
        return np.array(((rx + grow) * math.sin(t) * wrap, cy - (ry + grow) * math.cos(t) * wrap, z))

    NT, NZ = 96, 18
    verts = []
    for side in (0.0, -0.0018):
        for j in range(NZ + 1):
            for i in range(NT + 1):
                t = -T + 2 * T * i / NT; top, bot = edge(t)
                verts.append(P(t, bot + (top - bot) * j / NZ, side))
    W = NT + 1; N = (NZ + 1) * W
    faces = []
    for j in range(NZ):
        for i in range(NT):
            a = j * W + i
            faces.append([a, a + 1, a + W + 1, a + W]); faces.append([N + a, N + a + W, N + a + W + 1, N + a + 1])
    border = [i for i in range(W)] + [j * W + NT for j in range(1, NZ + 1)] + [NZ * W + i for i in range(NT - 1, -1, -1)] + [j * W for j in range(NZ - 1, 0, -1)]
    for k in range(len(border)):
        a, b = border[k], border[(k + 1) % len(border)]
        faces.append([b, a, N + a, N + b])
    parts = [obj('lens', verts, faces, lens, sharp=50)]
    ts = np.linspace(-T - 0.02, T + 0.02, 80)
    top = [P(t, edge(max(-T, min(T, t)))[0] + 0.0022, 0.0004) for t in ts]
    nrm = [np.array((math.sin(t), -math.cos(t), 0)) for t in ts]
    parts.append(strap('brow', top, nrm, 0.0062, 0.0046, frame, bevel=0.8))
    parts.append(tube('rim', [P(t, edge(t)[1], 0.0) for t in np.linspace(-T, T, 120)], 0.0009, frame, sides=6))
    for s in (-1, 1):
        a = P(s * T, zc + 0.022, 0.0)
        ctrl = [a, (s * 0.089, 0.140, zc + 0.022), (s * 0.085, 0.172, zc + 0.014), (s * 0.077, 0.190, zc - 0.012), (s * 0.068, 0.196, zc - 0.034)]
        path = G.resample(G.catmull(ctrl, 14), 0.004)
        nn = [np.array((s * 1.0, 0, 0)) for _ in path]
        k = int(len(path) * 0.66)
        parts.append(strap('temple', path[:k + 1], nn[:k + 1], 0.0065, 0.0026, frame, bevel=0.8))
        parts.append(tube('temple_tip', path[k:], 0.0026, frame, sides=8))
        parts.append(rbox('hinge', tuple(a + np.array((s * 0.0014, 0.003, 0))), (0.005, 0.010, 0.012), frame, bevel=0.0018))
        parts.append(thorn('hinge_thorn', a + np.array((s * 0.003, 0.004, 0.004)), (s, 0.3, 0.5), (0, 1, 0), 0.012, 0.0021, frame))
    logo, asp = decal('visor_etch', LOGO, rgb=(0.93, 0.91, 0.88), rough=0.35)
    t = 0.80
    zb = edge(t)[1]
    parts.append(brand_patch('etch', P(t, zb + 0.0105, 0.0006), (math.sin(t), -math.cos(t), 0), 0.030, logo, asp))
    return parts, parts + [bust(body)]


def pendant(body):
    frame = chrome('pend_chrome', 0.055)
    bone = pbr('pend_bone', (0.78, 0.75, 0.68), 0.45, height=G.leather_grain(512, 60, 9), nstr=0.25, col_var=0.12, seed=9)
    cord = pbr('pend_cord', (0.014, 0.014, 0.016), 0.75, height=G.herringbone(256, 6), nstr=2.0, spec=0.15, seed=10)
    dark = pbr('pend_ink', (0.008, 0.008, 0.009), 0.55, spec=0.2, seed=11)
    zc = 1.300
    y = float(body.front(0.0, zc, 0.0)[0][1]) - 0.013
    R = 0.0085

    def lathe(name, prof, mat, seg=56):
        verts = [np.array((r * math.cos(a), y + r * math.sin(a), zc + z)) for z, r in prof for a in np.linspace(0, 2 * math.pi, seg, endpoint=False)]
        faces = [[j * seg + i, j * seg + (i + 1) % seg, (j + 1) * seg + (i + 1) % seg, (j + 1) * seg + i] for j in range(len(prof) - 1) for i in range(seg)]
        faces.append([i for i in range(seg - 1, -1, -1)]); faces.append([(len(prof) - 1) * seg + i for i in range(seg)])
        o = obj(name, verts, faces, mat, sharp=35); cyl_uv(o, 0.02, radius=R, axis=(0, y))
        return o

    body_prof = [(-0.0245, 0.0015), (-0.0238, 0.0048), (-0.0220, 0.0072), (-0.0195, R), (-0.0165, R), (-0.0158, 0.0078), (-0.0150, R),
                 (0.0075, R), (0.0082, 0.0078), (0.0090, R), (0.0100, R), (0.0106, 0.0070)]
    for k in range(4):   # visible screw thread between body and cap
        z = 0.0110 + k * 0.0011
        body_prof += [(z, 0.0070), (z + 0.00045, 0.0079), (z + 0.0009, 0.0070)]
    parts = [lathe('capsule', body_prof, frame)]
    cap_prof = [(0.0152, 0.0088), (0.0158, 0.0092), (0.0250, 0.0092), (0.0262, 0.0086), (0.0272, 0.0066), (0.0278, 0.0030)]
    parts.append(lathe('cap', cap_prof, bone))
    for k in range(36):  # knurl on the cap
        a = 2 * math.pi * k / 36
        parts.append(tube('knurl', [(0.0092 * math.cos(a), y + 0.0092 * math.sin(a), zc + 0.0162), (0.0092 * math.cos(a), y + 0.0092 * math.sin(a), zc + 0.0246)], 0.00038, bone, sides=6))
    wrap = lambda u, w: (R * 1.008 * math.sin(u / R), y - R * 1.008 * math.cos(u / R), zc - 0.004 + w)
    for sgn in (1, -1):
        parts.append(tube('lid', [wrap(u, sgn * 0.0036 * (1 - (u / 0.0066) ** 2)) for u in np.linspace(-0.0066, 0.0066, 24)], 0.00048, dark, sides=6))
    parts.append(tube('iris', [wrap(0.0021 * math.cos(a), 0.0021 * math.sin(a)) for a in np.linspace(0, 2 * math.pi, 24, endpoint=False)], 0.0004, dark, sides=6, closed=True))
    parts.append(tube('pupil', [wrap(-0.0004, 0), wrap(0.0004, 0)], 0.0008, dark, sides=8))
    for k in (-1, 0, 1):
        u = k * 0.0032
        parts.append(tube('lash', [wrap(u, 0.0036 * (1 - (u / 0.0066) ** 2)), wrap(u * 1.35, 0.0062 + (0.0006 if k == 0 else 0))], [0.00045, 0.00012], dark, sides=6))
    top = zc + 0.0278
    parts.append(torus('bail_base', (0, y, top + 0.0022), (0, 1, 0), 0.0032, 0.0012, frame))
    parts.append(torus('bail', (0, y, top + 0.0072), (1, 0, 0), 0.0036, 0.0011, frame))
    parts.append(tube('knot', [(-0.0035, y, top + 0.0108), (0.0035, y, top + 0.0108)], 0.0024, cord, sides=10))
    # item: cord around the neck of the mannequin
    ctrl = [(0, y - 0.001, top + 0.0108), (0.028, 0.0, 1.43), (0.060, 0.03, 1.53), (0.066, 0.10, 1.60), (0.0, 0.20, 1.60),
            (-0.066, 0.10, 1.60), (-0.060, 0.03, 1.53), (-0.028, 0.0, 1.43)]
    path, _ = body.drape(ctrl, 0.0035, step=0.006, smooth=8, closed=True)
    worn = tube('cord_worn', path[:-1], 0.0013, cord, sides=8, closed=True)
    # show: the same cord hanging as a free loop, so the capsule stays the subject
    loop = [(0, y, top + 0.0108), (0.012, y + 0.002, top + 0.030), (0.022, y + 0.004, top + 0.075), (0.012, y + 0.006, top + 0.115),
            (-0.012, y + 0.006, top + 0.115), (-0.022, y + 0.004, top + 0.075), (-0.012, y + 0.002, top + 0.030)]
    hang = tube('cord_hang', G.resample(G.catmull(loop, 14, closed=True), 0.0025)[:-1], 0.0013, cord, sides=8, closed=True)
    return parts + [worn], parts + [hang]
