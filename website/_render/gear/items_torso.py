# chest rig and leather harness
from gear_common import *
from items_head import brand_patch, LOGO


def buckle(name, p, n, along, w, mat, parts):
    """side-release / roller buckle: open frame + bar + prong, lying on a strap"""
    n = Vector(n).normalized(); a = Vector(along); a = (a - n * a.dot(n)).normalized(); s = a.cross(n)
    rot = frame_rot(s, n); p = Vector(p)
    hw, hl = w / 2 + 0.003, w * 0.55
    for off in (-hl, hl):
        parts.append(rbox(name, p + a * off, (2 * hw + 0.004, 0.004, 0.005), mat, rot=rot))
    for off in (-hw, hw):
        parts.append(rbox(name, p + s * off, (0.004, 2 * hl, 0.005), mat, rot=rot))
    parts.append(tube(name + '_prong', [np.array(p - a * hl + n * 0.003), np.array(p + a * (hl * 1.1) + n * 0.0035)], 0.0013, mat, sides=8))


def shell_grid(name, fn, nu, nv, mat, thick=0.0, sharp=60):
    """parametric front-facing sheet fn(u, v) -> point, u/v in [0,1], optional solidify"""
    verts = [fn(i / nu, j / nv) for j in range(nv + 1) for i in range(nu + 1)]
    W = nu + 1
    faces = [[j * W + i, j * W + i + 1, (j + 1) * W + i + 1, (j + 1) * W + i] for j in range(nv) for i in range(nu)]
    o = obj(name, verts, faces, mat)
    if thick:
        md = o.modifiers.new('solid', 'SOLIDIFY'); md.thickness = thick; md.offset = 0.0
        apply_mods(o)
    o.data.set_sharp_from_angle(angle=math.radians(sharp))
    box_uv(o, 0.025)
    return o


def chest_rig(body):
    nylon = pbr('rig_nylon', (0.015, 0.016, 0.017), 0.52, height=G.ripstop(512), nstr=1.6, spec=0.18, col_var=0.4, seed=31)
    web = pbr('rig_web', (0.012, 0.012, 0.013), 0.7, height=G.herringbone(512), nstr=2.2, spec=0.12, col_var=0.5, seed=32)
    thread = pbr('rig_thread', (0.05, 0.05, 0.055), 0.6, spec=0.2, seed=33)
    black = chrome('rig_blackmetal', 0.34, (0.12, 0.12, 0.13), seed=34)
    steel = chrome('rig_chrome', 0.07, seed=35)
    red = pbr('rig_red', (0.76, 0.008, 0.016), 0.6, spec=0.15, height=G.herringbone(256, 8), nstr=1.0, seed=36)
    parts = []
    X, Z0, Z1 = 0.152, 1.175, 1.315

    def base(x, z, off):
        xq = max(-0.112, min(0.112, x))   # past the ribs the ray would miss the torso: wrap back by formula instead
        p, _ = body.front(xq, z, 0.0)
        pc, _ = body.front(0.0, z, 0.0)
        y = max(min(p[1], pc[1] + 0.055), pc[1] - 0.004) + (abs(x) - abs(xq)) * 0.75   # flat rig: bridges the hollows
        return np.array((x, y - off, z))

    def panel(u, v):
        x = -X + 2 * X * u
        corner = 0.018 * max(0.0, abs(2 * u - 1) - 0.86) / 0.14
        z = Z0 + corner + (Z1 - Z0 - 2 * corner) * v
        return base(x, z, 0.012)

    parts.append(shell_grid('panel', panel, 60, 24, nylon, thick=0.006))
    for z in (Z0 + 0.004, Z1 - 0.004):   # edge binding + stitching
        path = np.array([base(x, z, 0.0155) for x in np.linspace(-X + 0.012, X - 0.012, 70)])
        nn = np.tile((0, -1.0, 0), (len(path), 1))
        parts.append(strap('bind', path, nn, 0.010, 0.0025, web, tile=0.012))
        parts.append(stitches('bind_st', path, nn, (-0.003, 0.003), 0.0016, thread))
    surf = []
    pouches = [(-0.094, 0.082, 0.108, 0.030), (0.0, 0.086, 0.094, 0.022), (0.094, 0.082, 0.108, 0.030)]
    for k, (cx, w, h, d) in enumerate(pouches):
        z0 = Z0 + 0.008

        def body_fn(u, v, cx=cx, w=w, h=h, d=d, z0=z0):
            bulge = (1 - abs(2 * u - 1) ** 6) ** 0.45 * (1 - abs(2 * v - 1) ** 8) ** 0.4
            sag = 1.0 + 0.18 * (1 - v) * math.sin(math.pi * u)
            return base(cx - w / 2 + w * u, z0 + h * v, 0.015 + d * bulge * sag)

        def flap(u, v, cx=cx, w=w, h=h, d=d, z0=z0):
            top = z0 + h + 0.006
            drop = 0.040 + 0.006 * (1 - abs(2 * u - 1) ** 2)
            z = top - drop * (1 - v)
            vv = (z - z0) / h
            bulge = max(0.0, 1 - abs(2 * u - 1) ** 6) ** 0.45 * max(0.0, 1 - abs(2 * min(vv, 1.0) - 1) ** 8) ** 0.4
            return base(cx - (w + 0.004) / 2 + (w + 0.004) * u, z, 0.0185 + d * max(bulge, 0.35 * (v > 0.9)) * 1.04)

        surf.append(body_fn)
        parts.append(shell_grid('pouch%d' % k, body_fn, 28, 28, nylon))
        parts.append(shell_grid('flap%d' % k, flap, 28, 12, nylon, thick=0.003))
        hem = np.array([flap(u, 0.02) + np.array((0, -0.002, 0)) for u in np.linspace(0.02, 0.98, 40)])
        nn = np.tile((0, -1.0, 0), (len(hem), 1))
        parts.append(strap('flaphem', hem, nn, 0.006, 0.002, web, tile=0.01))
        parts.append(stitches('flap_st', hem, nn, (0.0065,), 0.0006, thread))
        if k != 1:
            zs = np.linspace(z0 + h + 0.004, z0 + h - 0.034, 20)
            tab = np.array([flap(0.5, max(0.0, 1 - (z0 + h + 0.006 - z) / 0.043)) for z in zs])
            tab[:, 1] -= 0.004
            nn = np.tile((0, -1.0, 0), (len(tab), 1))
            parts.append(strap('tab', tab, nn, 0.018, 0.0028, web, tile=0.02))
            buckle('flapbuckle', tab[11] + np.array((0, -0.003, 0)), (0, -1, 0), (0, 0, 1), 0.014, black, parts)
    # centre: chrome carabiner on a webbing loop, over the middle pouch
    cp = base(0.0, Z1 - 0.012, 0.047)
    parts.append(rbox('keeper', tuple(cp + np.array((0, 0.006, 0.006))), (0.026, 0.006, 0.014), web))
    cz = cp[2] - 0.030
    car = [(-0.016, cz + 0.026), (-0.004, cz + 0.036), (0.012, cz + 0.030), (0.016, cz + 0.008), (0.011, cz - 0.026), (-0.002, cz - 0.034), (-0.013, cz - 0.022), (-0.018, cz + 0.004)]
    path = G.resample(G.catmull([(x, cp[1] - 0.004, z) for x, z in car], 14, closed=True), 0.003)[:-1]
    parts.append(tube('carabiner', path, 0.0036, steel, sides=12, closed=True))
    parts.append(tube('gate', [(0.0125, cp[1] - 0.0085, cz + 0.024), (0.0125, cp[1] - 0.0085, cz - 0.018)], 0.0022, steel, sides=10))
    parts.append(rbox('gate_hinge', (0.0122, cp[1] - 0.0085, cz - 0.018), (0.006, 0.006, 0.008), black))
    # eye sigil patch: blood red on black, left-hand pouch
    # patches lie ON the pouch surface (below the flap), lifted toward the camera
    def on(k, u, v, lift):
        return surf[k](u, v) + np.array((0, -lift, 0))

    parts.append(shell_grid('patch', lambda a, b: on(0, 0.24 + 0.52 * a, 0.13 + 0.40 * b, 0.0022), 16, 14, web, thick=0.0016))
    wrap = lambda u, w: on(0, 0.5 + u / 0.082, 0.33 + w / 0.082, 0.0038)
    for sg in (1, -1):
        parts.append(tube('lid', [wrap(u, sg * 0.0085 * (1 - (u / 0.017) ** 2)) for u in np.linspace(-0.017, 0.017, 30)], 0.0011, red, sides=6))
    parts.append(tube('iris', [wrap(0.0052 * math.cos(a), 0.0052 * math.sin(a)) for a in np.linspace(0, 2 * math.pi, 28, endpoint=False)], 0.0009, red, sides=6, closed=True))
    parts.append(tube('pupil', [wrap(-0.0012, 0), wrap(0.0012, 0)], 0.0022, red, sides=8))
    for k in (-1, 0, 1):
        u = k * 0.008
        parts.append(tube('lash', [wrap(u, 0.0085 * (1 - (u / 0.017) ** 2)), wrap(u * 1.3, 0.0142)], [0.0010, 0.0003], red, sides=6))
    logo, asp = decal('rig_label', LOGO, rgb=(0.62, 0.62, 0.60), rough=0.7)
    lw = 0.054; lv = lw / asp / 0.108
    parts.append(shell_grid('label', lambda a, b: on(2, 0.5 + (a - 0.5) * lw / 0.082, 0.32 + (b - 0.5) * lv, 0.0016), 16, 6, logo))
    lab = parts[-1].data
    uv = lab.uv_layers['UVMap']
    for p in lab.polygons:
        for li in p.loop_indices:
            vi = lab.loops[li].vertex_index
            uv.data[li].uv = ((vi % 17) / 16, (vi // 17) / 6)
    # shoulder straps over the shoulders to the back, X-free twin
    for s in (-1, 1):
        top = base(s * 0.112, Z1 - 0.008, 0.014)
        ctrl = [tuple(top), (s * 0.112, -0.02, 1.40), (s * 0.108, 0.02, 1.50), (s * 0.105, 0.11, 1.58), (s * 0.095, 0.22, 1.50), (s * 0.065, 0.27, 1.36), (s * 0.02, 0.25, 1.25), (-s * 0.04, 0.25, 1.215)]
        path, nrm = body.drape(ctrl, 0.011, step=0.006, smooth=8)
        path[0] = top; nrm[0] = (0, -1, 0)
        parts.append(strap('shoulder', path, nrm, 0.038, 0.0045, web, tile=0.04))
        parts.append(stitches('shoulder_st', path, nrm, (-0.0155, 0.0155), 0.0026, thread))
        i = int(np.argmin(np.abs(path[:, 2] - 1.385) + 10 * (path[:, 1] > 0.1)))
        buckle('adj', path[i] + nrm[i] * 0.004, nrm[i], path[i + 1] - path[i - 1], 0.038, black, parts)
        j = int(np.argmin(np.abs(path[:, 2] - 1.44) + 10 * (path[:, 1] > 0.1)))
        parts.append(torus('dring', path[j] + nrm[j] * 0.007, nrm[j], 0.010, 0.0022, black, sx=0.8))
    # waist strap around the back
    ring, rn = body.ring(1.210, 0.010, n=150, a0=math.radians(62), a1=math.radians(298))
    ring[0] = base(X - 0.004, 1.210, 0.012); ring[-1] = base(-X + 0.004, 1.210, 0.012)
    parts.append(strap('waist', ring, rn, 0.040, 0.0045, web, tile=0.04))
    parts.append(stitches('waist_st', ring, rn, (-0.0165, 0.0165), 0.0026, thread))
    for a in (40, 110):
        buckle('waistbuckle', ring[a] + rn[a] * 0.004, rn[a], ring[a + 1] - ring[a - 1], 0.040, black, parts)
    parts = [p for p in parts if p]
    return parts, parts


def harness(body):
    hide = leather('har_leather', (0.034, 0.030, 0.027), 18, 41, rough=0.46)
    edge = leather('har_edge', (0.040, 0.029, 0.022), 14, 45, rough=0.34, nstr=0.6, coat=0.3, coat_rough=0.22, size=512)   # burnished
    thread = pbr('har_thread', (0.085, 0.082, 0.076), 0.6, spec=0.2, seed=42)
    steel = chrome('har_chrome', 0.08, seed=43)
    black = chrome('har_blackmetal', 0.32, (0.14, 0.14, 0.15), seed=44)
    parts = []
    W, T, OFF = 0.028, 0.0042, 0.0085

    def leather_strap(name, path, nrm, w=W):
        parts.append(strap(name, path, nrm, w, T, hide, tile=0.03, edge=edge))
        parts.append(stitches(name + '_st', path, nrm, (-w / 2 + 0.0035, w / 2 - 0.0035), T / 2 + 0.0002, thread, spacing=0.0052))

    def rivet(p, n):
        parts.append(tube('rivet', [p + n * 0.001, p + n * 0.0042], [0.0042, 0.0026], steel, sides=10))

    zf, zb = 1.352, 1.375
    of = body.front(0.0, zf, OFF + 0.002)[0]; of[1] -= 0.001
    hb, _ = body.ring(zb, OFF + 0.002, n=3, a0=math.pi - 0.01, a1=math.pi + 0.01); ob = hb[1]
    R = 0.026
    parts.append(torus('oring_f', of, (0, -1, 0), R, 0.0046, steel, seg=48, sides=12))
    parts.append(torus('oring_b', ob, (0, 1, 0), R, 0.0046, steel, seg=40, sides=10))
    for s in (-1, 1):   # shoulder straps: front ring -> over the shoulder -> back ring
        ctrl = [tuple(of + np.array((s * R * 0.72, 0, R * 0.7))), (s * 0.075, -0.02, 1.44), (s * 0.098, 0.02, 1.52), (s * 0.100, 0.12, 1.58),
                (s * 0.085, 0.22, 1.50), (s * 0.052, 0.27, 1.43), tuple(ob + np.array((s * R * 0.72, 0, R * 0.7)))]
        path, nrm = body.drape(ctrl, OFF, step=0.006, smooth=8)
        leather_strap('shoulder', path, nrm)
        i = int(np.argmin(np.abs(path[:, 2] - 1.470) + 10 * (path[:, 1] > 0.1)))
        buckle('sb', path[i] + nrm[i] * 0.004, nrm[i], path[i + 1] - path[i - 1], W, steel, parts)
        for k in (3, len(path) - 4):
            rivet(path[k], nrm[k])
        # ring -> underbust band
        ang = s * math.radians(42)
        br, brn = body.ring(1.245, OFF, n=3, a0=ang - 0.01, a1=ang + 0.01)
        mid = (of + br[1]) / 2 + np.array((0, -0.012, 0))
        path, nrm = body.drape([tuple(of + np.array((s * R * 0.72, 0, -R * 0.7))), tuple(mid), tuple(br[1])], OFF + 0.001, step=0.006, smooth=6)
        leather_strap('rib', path, nrm, 0.024)
        bang = s * math.radians(142)
        br2, _ = body.ring(1.245, OFF, n=3, a0=bang - 0.01, a1=bang + 0.01)
        path, nrm = body.drape([tuple(ob + np.array((s * R * 0.72, 0, -R * 0.7))), tuple((ob + br2[1]) / 2 + np.array((0, 0.01, 0))), tuple(br2[1])], OFF + 0.001, step=0.006, smooth=6)
        leather_strap('ribb', path, nrm, 0.024)
    under, un = body.ring(1.245, OFF + 0.0012, n=240)
    leather_strap('underbust', under, un)
    waist, wn = body.ring(1.085, OFF + 0.0012, n=240)
    leather_strap('waist', waist, wn, 0.040)
    buckle('wb', waist[0] + wn[0] * 0.004, wn[0], waist[2] - waist[-3], 0.040, steel, parts)
    for name, pts in (('cf', [tuple(of + np.array((0, 0, -R))), (0, -0.03, 1.245), (0, -0.03, 1.085)]),
                      ('cb', [tuple(ob + np.array((0, 0, -R))), (0, 0.28, 1.245), (0, 0.28, 1.085)])):
        path, nrm = body.drape(pts, OFF + 0.0022, step=0.006, smooth=6)
        path[:, 0] = 0.0; nrm[:, 0] = 0.0   # centre straps hang true: nearest-skin snapping made them wander sideways
        nrm /= np.linalg.norm(nrm, axis=1, keepdims=True)
        leather_strap(name, path, nrm, 0.024)
        for target in (1.245,):
            i = int(np.argmin(np.abs(path[:, 2] - target)))
            rivet(path[i] + nrm[i] * 0.002, nrm[i])
    # D-rings at the waist and two hanging chain swags from the chest ring
    ends = []
    for s in (-1, 1):
        a = s * math.radians(40)
        p, n = body.ring(1.085, OFF + 0.008, n=3, a0=a - 0.01, a1=a + 0.01)
        parts.append(torus('dring', p[1] + np.array((0, 0, -0.024)), n[1], 0.012, 0.0028, steel, sx=1.0))
        parts.append(rbox('dtab', tuple(p[1] + n[1] * -0.002 + np.array((0, 0, -0.008))), (0.020, 0.006, 0.028), hide, rot=frame_rot((math.cos(a), math.sin(a), 0), (0, 0, 1))))
        ends.append((s, p[1] + np.array((0, 0, -0.030))))
    nf = lambda p: body.nearest(p, 0.0)[1]
    for s, e in ends:
        a = of + np.array((s * R * 0.9, -0.004, -R * 0.45))
        ctrl = [a]
        for t in (0.25, 0.5, 0.75):
            p = a * (1 - t) + e * t
            p = p + np.array((s * 0.020 * math.sin(math.pi * t), 0, -0.045 * math.sin(math.pi * t)))
            q = body.front(float(p[0]), float(p[2]), 0.016)[0]
            p[1] = min(p[1], q[1])
            ctrl.append(p)
        ctrl.append(e)
        path = G.resample(G.catmull(ctrl, 16), 0.003)
        parts.append(chain('chain', path, 0.0125, 0.0052, 0.0017, steel, nf))
    # cage lattice back panel
    def back(u, v):
        a = math.pi + (u - 0.5) * 1.05
        z = 1.262 + 0.082 * v
        p, _ = body.ring(z, OFF + 0.004, n=3, a0=a - 0.001, a1=a + 0.001)
        return p[1]

    for k in np.arange(-0.75, 1.0, 0.25):
        for sl in (1, -1):
            us = [(k + 0.5 * t if sl > 0 else k + 0.5 * (1 - t), t) for t in np.linspace(0, 1, 14)]
            pts = [back(u, v) for u, v in us if -0.001 <= u <= 1.001]
            if len(pts) > 2:
                parts.append(tube('lattice', pts, 0.0019, black, sides=6))
    for v in (0.0, 1.0):
        parts.append(tube('lattice_edge', [back(u, v) for u in np.linspace(0, 1, 30)], 0.0026, black, sides=8))
        parts.append(tube('lattice_side', [back(v, t) for t in np.linspace(0, 1, 16)], 0.0026, black, sides=8))
    parts = [p for p in parts if p]
    for i, o in enumerate(parts):
        if o.data.materials[0] == hide:
            wear(o, 41 + i, base=0.4, gain=0.7)
    return parts, parts
