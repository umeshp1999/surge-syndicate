# fingerless gloves and platform combat boots, fitted to the mannequin's own hands / feet
from gear_common import *
from items_head import brand_patch, LOGO


def unmirror_print(me):
    """a mirrored copy mirrors its wordmark too: run the label's U backwards so it still reads 'surge'"""
    uv = me.uv_layers['UVMap']
    for p in me.polygons:
        if me.materials[p.material_index].name.startswith('boot_mark'):
            for li in p.loop_indices:
                uv.data[li].uv.x = 1.0 - uv.data[li].uv.x


def mirror_obj(o, name):
    me = o.data.copy()
    me.transform(Matrix.Scale(-1, 4, (1, 0, 0))); me.flip_normals(); unmirror_print(me); me.update()
    n = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(n)
    return n


def clone(o, M, name):
    me = o.data.copy(); me.transform(M)
    if M.determinant() < 0:
        me.flip_normals(); unmirror_print(me)
    me.update()
    n = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(n)
    return n


def gloves(body):
    hide = leather('glv_leather', (0.038, 0.034, 0.031), 18, 61, rough=0.47)
    edge = leather('glv_edge', (0.040, 0.029, 0.022), 12, 62, rough=0.34, nstr=0.6, coat=0.3, coat_rough=0.22, size=512)   # burnished
    thread = pbr('glv_thread', (0.075, 0.072, 0.068), 0.6, spec=0.2, seed=63)
    steel = chrome('glv_chrome', 0.07, seed=64)
    co = body.co
    tip = co[np.argmax(co[:, 0])]
    side = co[:, 0] > 0.36
    # forearm axis: centroid of the arm cross-section at x = .42 -> hand
    a = co[side & (np.abs(co[:, 0] - 0.42) < 0.012)].mean(axis=0)
    b = co[side & (np.abs(co[:, 0] - 0.52) < 0.012)].mean(axis=0)
    d = (b - a) / np.linalg.norm(b - a)
    length = float(((co[side] - a) @ d).max())
    wrist_t = length - 0.185
    cuff_t = wrist_t - 0.045
    t = (co - a) @ d
    hand = side & (t > cuff_t)
    idx = np.nonzero(hand)[0]; remap = {v: k for k, v in enumerate(idx)}
    hco = co[idx]
    edges = [(remap[i], remap[j]) for i, j in body.edges if i in remap and j in remap]
    seeds = [k for k in range(len(idx)) if (hco[k] - a) @ d < cuff_t + 0.008]
    dist = G.geodesic(hco, edges, seeds)
    tips = G.find_tips(hco, edges, dist, k=5, radius=0.045)
    wr = np.array([dist[i] for i in tips])
    thumb = tips[int(np.argmin(wr))]
    centre = hco.mean(axis=0)
    cut = {}
    fingers = [i for i in tips if i != thumb]
    dtip = {i: G.geodesic(hco, edges, [i]) for i in tips}
    longest = max(dist[i] for i in fingers); shortest = min(dist[i] for i in fingers)
    keep = np.ones(len(idx), bool)
    for i in tips:
        L = 0.028 if i == thumb else 0.040 + 0.008 * (dist[i] - shortest) / max(longest - shortest, 1e-6)
        cut[i] = L
        keep &= dtip[i] > L
    kv = np.zeros(len(co), bool); kv[idx[keep]] = True
    shell = submesh(body, kv, 'glove', hide, offset=0.0022, smooth_it=2)
    bisect(shell, tuple(a + d * (cuff_t + 0.004)), tuple(d))
    # drop slivers: keep the largest connected piece
    bm = bmesh.new(); bm.from_mesh(shell.data); bm.verts.ensure_lookup_table()
    seen = set(); islands = []
    for v in bm.verts:
        if v in seen:
            continue
        stack = [v]; comp = []; seen.add(v)
        while stack:
            x = stack.pop(); comp.append(x)
            for e in x.link_edges:
                y = e.other_vert(x)
                if y not in seen:
                    seen.add(y); stack.append(y)
        islands.append(comp)
    islands.sort(key=len, reverse=True)
    for comp in islands[1:]:
        bmesh.ops.delete(bm, geom=comp, context='VERTS')
    bm.to_mesh(shell.data); bm.free(); shell.data.update()
    box_uv(shell, 0.022)
    parts = [shell]
    for i, loop in enumerate(boundary_loops(shell)):
        q, closed = smooth_loop(loop, 3)
        parts.append(tube('rawedge%d' % i, q, 0.0013 if np.ptp(q, axis=0).max() < 0.05 else 0.0024, edge, sides=6, closed=closed, tile=0.005))
    # dorsal direction = thinnest axis of the palm, pointing away from the body
    palm = hco[(dist > 0.05) & (dist < 0.11)]
    w, v = np.linalg.eigh(np.cov((palm - palm.mean(axis=0)).T))
    dorsal = v[:, 0]
    if dorsal @ np.array((1.0, -0.3, 0.3)) < 0:
        dorsal = -dorsal
    finger_dir = (hco[tips].mean(axis=0) * 0 + hco[fingers].mean(axis=0)) - hco[seeds].mean(axis=0)
    finger_dir /= np.linalg.norm(finger_dir)
    dorsal -= finger_dir * (dorsal @ finger_dir); dorsal /= np.linalg.norm(dorsal)
    across = np.cross(dorsal, finger_dir)
    bvh = BVHTree.FromPolygons([v.co.copy() for v in shell.data.vertices], [list(p.vertices) for p in shell.data.polygons])

    def on_back(p, lift):
        hit, fn, _, _ = bvh.ray_cast(Vector(p + dorsal * 0.08), Vector(-dorsal))
        if hit is None:
            hit, fn, _, _ = bvh.find_nearest(Vector(p + dorsal * 0.03))
        return np.array(hit) + dorsal * lift

    knuckles = []
    for i in sorted(fingers, key=lambda i: (hco[i] - centre) @ across):
        L = 0.079 + 0.012 * (dist[i] - shortest) / max(longest - shortest, 1e-6)
        band = np.nonzero(np.abs(dtip[i] - L) < 0.006)[0]
        p = hco[band].mean(axis=0)
        knuckles.append((p, on_back(p, 0.0035), i))
    at = np.array([k[0] @ across for k in knuckles])
    knuckles = [(p + across * (x - p @ across), on_back(p + across * (x - p @ across), 0.0035), i) for (p, _, i), x in zip(knuckles, G.spread(at, 0.0162))]
    for p, q, i in knuckles:
        f = hco[i] - p; f -= dorsal * (f @ dorsal); f /= np.linalg.norm(f)
        rot = frame_rot(np.cross(f, dorsal), dorsal)
        parts.append(rbox('knuckle', tuple(q), (0.0135, 0.021, 0.0068), steel, rot=rot, bevel=0.0032, seg=3))
        for off in (-0.0052, 0.0052):
            parts.append(tube('plate_bar', [q + dorsal * 0.0042 + np.cross(f, dorsal) * off - f * 0.008, q + dorsal * 0.0042 - np.cross(f, dorsal) * off + f * 0.008], 0.0011, steel, sides=8))
        parts.append(thorn('knuckle_thorn', q + dorsal * 0.0035, dorsal, f, 0.0085, 0.0024, steel))
    line = G.resample(G.catmull([k[1] - finger_dir * 0.004 for k in knuckles], 10), 0.004)
    parts.append(tube('knuckle_line', line, 0.0024, steel, sides=8))
    # stitched seams along the back of the hand (three points)
    for off in (-0.018, 0.0, 0.018):
        pts = [on_back(hco[seeds].mean(axis=0) + finger_dir * s + across * off * min(1.0, 0.35 + s / 0.09), 0.0007) for s in np.linspace(0.062, 0.105, 24)]
        parts.append(stitches('back_st', pts, np.tile(dorsal, (len(pts), 1)), (-0.0016, 0.0016), 0.0, thread, spacing=0.0042))
    # wrist strap + buckle
    wt = wrist_t - 0.012
    c = hco[np.abs((hco - a) @ d - wt) < 0.006].mean(axis=0)
    u = dorsal - d * (dorsal @ d); u /= np.linalg.norm(u); vv = np.cross(d, u)
    ring, rn = [], []
    for ang in np.linspace(0, 2 * math.pi, 72):
        r = u * math.cos(ang) + vv * math.sin(ang)
        hit, _, _, _ = bvh.ray_cast(Vector(c), Vector(r))
        ring.append(np.array(hit) + r * 0.0022 if hit is not None else c + r * 0.033); rn.append(r)
    ring = np.array(ring)
    for _ in range(3):
        ring = (np.roll(ring, 1, 0) + 2 * ring + np.roll(ring, -1, 0)) / 4
    ring[-1] = ring[0]
    parts.append(strap('wrist', ring, rn, 0.024, 0.0038, hide, tile=0.022, edge=edge))
    parts.append(stitches('wrist_st', ring, rn, (-0.0085, 0.0085), 0.0021, thread, spacing=0.0045))
    q = ring[0] + u * 0.004
    rot = frame_rot(vv, u)
    for off in (-0.012, 0.012):
        parts.append(rbox('wb', tuple(q + vv * off), (0.004, 0.030, 0.005), steel, rot=rot))
    for off in (-0.013, 0.013):
        parts.append(rbox('wb', tuple(q + d * off), (0.028, 0.004, 0.005), steel, rot=rot))
    parts.append(tube('prong', [q - vv * 0.012 + u * 0.003, q + vv * 0.015 + u * 0.004], 0.0013, steel))
    parts = [p for p in parts if p]
    kq = [Vector(k[1]) for k in knuckles]
    rub = lambda p: 0.2 * max(0.0, 1 - min((p - q).length for q in kq) / 0.022)   # leather scuffs round the knuckle plates
    for i, o in enumerate(parts):
        if o.data.materials[0] in (hide, edge):
            wear(o, 61 + i, base=0.4 if o.data.materials[0] == hide else 0.6, gain=0.7, extra=rub)
    left = join('glove_L', parts)
    body.fit['gloves'] = fit_to_skin(body, [left], mirrored=True)
    right = mirror_obj(left, 'glove_R')
    # show: both gloves upright, backs to the camera
    R = Matrix((across, -dorsal, finger_dir)) if np.linalg.det(np.array((across, -dorsal, finger_dir))) > 0 else Matrix((-across, -dorsal, finger_dir))
    c0 = Vector(left.data.vertices[0].co) * 0 + Vector(hco.mean(axis=0))
    stand = R.to_4x4() @ Matrix.Translation(-c0)
    showL = clone(left, Matrix.Translation((0.075, 0, 1.0)) @ Matrix.Rotation(math.radians(9), 4, 'Y') @ stand, 'show_L')
    mir = Matrix.Scale(-1, 4, (1, 0, 0))
    showR = clone(left, Matrix.Translation((-0.075, 0.012, 1.0)) @ Matrix.Rotation(math.radians(-9), 4, 'Y') @ mir @ stand, 'show_R')
    return [left, right], [showL, showR]


def boots(body):
    upper_m = leather('boot_leather', (0.050, 0.046, 0.042), 12, 71, rough=0.47, nstr=2.2)
    cap_m = leather('boot_cap', (0.050, 0.046, 0.042), 18, 72, rough=0.38, nstr=1.5, coat=0.2, coat_rough=0.2)   # polished toe
    edge_m = leather('boot_edge', (0.045, 0.034, 0.026), 14, 77, rough=0.34, nstr=0.6, coat=0.3, coat_rough=0.22, size=512)
    rubber = pbr('boot_rubber', (0.033, 0.033, 0.035), 0.68, height=G.leather_grain(512, 90, 73), nstr=0.8, spec=0.18, col_var=0.3, seed=73, vcol=True)
    lace = pbr('boot_lace', (0.014, 0.014, 0.015), 0.78, height=G.herringbone(256, 8), nstr=2.2, spec=0.12, seed=74)
    thread = pbr('boot_thread', (0.11, 0.105, 0.095), 0.6, spec=0.2, seed=75)
    steel = chrome('boot_chrome', 0.08, seed=76)
    co = body.co
    foot = co[(co[:, 0] > 0.02) & (co[:, 2] < 0.075)]
    ankle = co[(co[:, 0] > 0.02) & (np.abs(co[:, 2] - 0.19) < 0.015)]
    ankle_c = ankle.mean(axis=0)
    toe = foot[np.argsort(foot[:, 1])[:60]].mean(axis=0)
    heel = foot[np.argsort(-foot[:, 1])[:60]].mean(axis=0)
    fwd = np.array((toe[0] - heel[0], toe[1] - heel[1], 0.0)); fwd /= np.linalg.norm(fwd)
    lat = np.array((-fwd[1], fwd[0], 0.0))
    s = foot[:, :2] @ fwd[:2]; l = foot[:, :2] @ lat[:2]
    s0, s1 = s.min(), s.max()
    l0 = (l.max() + l.min()) / 2
    N = 40
    half, top, mid = [], [], []
    for k in range(N + 1):
        sk = s0 + (s1 - s0) * k / N
        sel = np.abs(s - sk) < 0.010
        half.append((l[sel].max() - l[sel].min()) / 2); mid.append((l[sel].max() + l[sel].min()) / 2); top.append(foot[sel, 2].max())
    sm = lambda arr: np.convolve(np.pad(arr, 3, 'edge'), np.ones(7) / 7, 'valid')
    half, top, mid = sm(half), sm(top), sm(mid)

    def W(sk, sl, z):
        return fwd * sk + lat * sl + np.array((0, 0, z))

    stations = [s0 - 0.012] + list(np.linspace(s0, s1, N + 1)) + [s1 + 0.016, s1 + 0.027]
    hw = [half[0] * 0.55 + 0.008] + list(half + 0.011) + [half[-1] * 0.55 + 0.010, half[-1] * 0.2 + 0.004]
    ht = [0.066] + [max(t + 0.014, 0.062) for t in top] + [0.056, 0.038]
    mm = [mid[0]] + list(mid) + [mid[-1], mid[-1]]
    for k in range(len(ht)):   # bulbous steel toe
        u = (stations[k] - s0) / (s1 - s0)
        if u > 0.74:
            ht[k] = max(ht[k], 0.068 - 0.010 * max(0, u - 0.9) / 0.15)
    S = 32
    verts = []
    for k in range(len(stations)):
        for i in range(S):
            a = 2 * math.pi * i / S; c, sn = math.cos(a), math.sin(a)
            x = math.copysign(abs(c) ** 0.75, c) * hw[k]
            z = (ht[k] * abs(sn) ** 0.8) if sn >= 0 else -0.012 * abs(sn) ** 0.5
            verts.append(W(stations[k], mm[k] + x, z))
    faces = [[k * S + i, k * S + (i + 1) % S, (k + 1) * S + (i + 1) % S, (k + 1) * S + i] for k in range(len(stations) - 1) for i in range(S)]
    faces.append([i for i in range(S - 1, -1, -1)]); faces.append([(len(stations) - 1) * S + i for i in range(S)])
    shell = obj('shell', verts, faces, upper_m)
    # shaft
    levels = np.linspace(0.02, 0.245, 18)
    sverts = []
    for z in levels:
        sl_ = co[(co[:, 0] > 0.02) & (np.abs(co[:, 2] - max(z, 0.12)) < 0.012)]
        c = sl_.mean(axis=0)
        rx = (sl_[:, 0].max() - sl_[:, 0].min()) / 2 + 0.012; ry = (sl_[:, 1].max() - sl_[:, 1].min()) / 2 + 0.012
        if z < 0.12:
            c = c.copy(); c[2] = z
        flare = 0.004 * max(0, (z - 0.20) / 0.045)
        for i in range(S):
            a = 2 * math.pi * i / S
            sverts.append((c[0] + (rx + flare) * math.cos(a), c[1] + (ry + flare) * math.sin(a), z))
    sf = [[k * S + i, k * S + (i + 1) % S, (k + 1) * S + (i + 1) % S, (k + 1) * S + i] for k in range(len(levels) - 1) for i in range(S)]
    sf.append([i for i in range(S - 1, -1, -1)]); sf.append([(len(levels) - 1) * S + i for i in range(S)])
    shaft = obj('shaft', sverts, sf, upper_m)
    up = join('upper', [shell, shaft])
    md = up.modifiers.new('r', 'REMESH'); md.mode = 'VOXEL'; md.voxel_size = 0.0028
    apply_mods(up)
    md = up.modifiers.new('s', 'SMOOTH'); md.factor = 0.6; md.iterations = 8
    apply_mods(up)
    # flex creases: across the ankle bend and behind the toe cap, broken up with noise (smooth tubes read as rubber)
    from mathutils import noise
    nrm_ = [v.normal.copy() for v in up.data.vertices]
    mid_s = (ankle_c[:2] @ fwd[:2])
    for v, n_ in zip(up.data.vertices, nrm_):
        p = v.co
        sk = p.x * fwd[0] + p.y * fwd[1]
        ankle_w = max(0.0, 1 - abs(p.z - 0.105) / 0.038) * max(0.0, min(1.0, (sk - mid_s + 0.02) / 0.03))
        vamp_w = max(0.0, 1 - abs((sk - s0) / (s1 - s0) - 0.68) / 0.07) * max(0.0, min(1.0, (p.z - 0.03) / 0.02))
        w_ = min(1.0, ankle_w + vamp_w)
        if w_ > 0:
            phase = (p.z + 0.5 * sk * (vamp_w > ankle_w)) / 0.0155 * 2 * math.pi + 3.5 * noise.noise(p * 38, noise_basis='PERLIN_NEW')
            v.co = p + n_ * (-0.0024 * w_ * max(0.0, math.sin(phase)) ** 3)
    up.data.update()
    md = up.modifiers.new('d', 'DECIMATE'); md.ratio = min(1.0, 11000 / max(1, len(up.data.polygons) * 2))
    apply_mods(up)
    zcol = 0.232
    bisect(up, (0, 0, zcol), (0, 0, -1))
    up.data.materials.clear(); up.data.materials.append(upper_m); up.data.materials.append(cap_m)
    cap_s = s0 + (s1 - s0) * 0.76
    for p in up.data.polygons:
        p.material_index = 1 if (p.center[0] * fwd[0] + p.center[1] * fwd[1]) > cap_s else 0
        p.use_smooth = True
    box_uv(up, 0.028)
    bvh = BVHTree.FromPolygons([v.co.copy() for v in up.data.vertices], [list(p.vertices) for p in up.data.polygons])

    def snap(p, off):
        hit, n, _, _ = bvh.find_nearest(Vector(p))
        return np.array(hit) + np.array(n) * off, np.array(n)

    def scuff(o, base, seed):
        from mathutils import noise

        def kicks(p):   # toe, heel and lower edge take the knocks: fine streaks, little cloudiness
            u = (p.x * fwd[0] + p.y * fwd[1] - s0) / (s1 - s0)
            region = max(0.0, (u - 0.84) / 0.2) + max(0.0, (0.12 - u) / 0.2) + 0.6 * max(0.0, (0.03 - p.z) / 0.04) * (p.z > -0.02)
            n1 = noise.fractal(p * 130, 0.6, 2.0, 4, noise_basis='PERLIN_NEW')
            n2 = noise.noise(Vector((p.x * 800, p.y * 70, p.z * 600)), noise_basis='PERLIN_NEW')
            return region * (max(0.0, n1 - 0.2) * 0.7 + max(0.0, n2 - 0.3) * 2.0)
        wear(o, seed, base=base, gain=0.9, extra=kicks)

    # vertex colour 0.36 (linear) = the clean leather; scuffs go up to 1.0 (bare, ~3x lighter)
    scuff(up, 0.36, 5)
    parts = [up]
    # collar roll
    for i, loop in enumerate(boundary_loops(up)):
        q, closed = smooth_loop(loop, 10)
        parts.append(tube('collar%d' % i, q, 0.0062, upper_m, sides=10, closed=closed, tile=0.02))
        scuff(parts[-1], 0.36, 6)
    # toe cap seam + stitching
    seam = []
    for a in np.linspace(math.radians(4), math.radians(176), 50):
        p = W(cap_s, mid[int(0.76 * N)] + math.cos(a) * 0.075, math.sin(a) * 0.095)
        hit, n, _, _ = bvh.ray_cast(Vector(W(cap_s, mid[int(0.76 * N)], 0.012)), Vector(p - W(cap_s, mid[int(0.76 * N)], 0.012)).normalized())
        if hit is not None:
            seam.append(np.array(hit) + np.array(n) * 0.0012)
    seam = G.resample(seam, 0.004); sn = np.array([snap(p, 0)[1] for p in seam])
    parts.append(tube('capseam', seam, 0.0017, upper_m, sides=8)); scuff(parts[-1], 0.36, 7)
    parts.append(stitches('cap_st', seam, sn, (-0.005,), 0.0004, thread))
    # sole: stacked platform with side ridges
    outline = []
    for k in range(len(stations)):
        outline.append((stations[k], mm[k] - hw[k]))
    for k in range(len(stations) - 1, -1, -1):
        outline.append((stations[k], mm[k] + hw[k]))
    o3 = np.array([W(sk, sl, 0.0) for sk, sl in outline])
    loop = G.resample(G.catmull(o3, 6, closed=True), 0.006)[:-1]
    for _ in range(12):
        loop = (np.roll(loop, 1, 0) + 2 * loop + np.roll(loop, -1, 0)) / 4
    c = loop.mean(axis=0)
    out = loop - np.roll(loop, 1, 0); out = np.roll(loop, -1, 0) - np.roll(loop, 1, 0)
    nrm2 = np.cross(out, (0, 0, 1)); nrm2 /= np.linalg.norm(nrm2, axis=1, keepdims=True)
    if np.mean(np.sum((loop - c) * nrm2, axis=1)) < 0:
        nrm2 = -nrm2
    layers = [(-0.060, 0.000), (-0.058, 0.0045), (-0.047, 0.0075), (-0.044, 0.002), (-0.039, 0.002), (-0.036, 0.0075), (-0.026, 0.0075),
              (-0.023, 0.002), (-0.018, 0.002), (-0.015, 0.0065), (-0.004, 0.0065), (0.000, 0.0035), (0.006, 0.0030), (0.008, 0.000)]
    M = len(loop)
    sv = []
    for z, grow in layers:
        for i in range(M):
            p = loop[i] + nrm2[i] * grow
            u = (p[:2] @ fwd[:2] - s0) / (s1 - s0)
            rocker = 0.022 * max(0.0, (u - 0.72) / 0.36) ** 2 * max(0.0, min(1.0, (-z) / 0.06))
            sv.append((p[0], p[1], z + rocker))
    sf = [[k * M + i, k * M + (i + 1) % M, (k + 1) * M + (i + 1) % M, (k + 1) * M + i] for k in range(len(layers) - 1) for i in range(M)]
    sf.append([i for i in range(M - 1, -1, -1)]); sf.append([(len(layers) - 1) * M + i for i in range(M)])
    if G.signed_volume(sv, sf) < 0:
        sf = [f[::-1] for f in sf]
    sole = obj('sole', sv, sf, rubber, sharp=38); box_uv(sole, 0.03); scuff(sole, 0.36, 8)
    parts.append(sole)
    for i in range(0, M, 6):   # tread lugs round the bottom edge
        p = loop[i] + nrm2[i] * 0.004
        u = (p[:2] @ fwd[:2] - s0) / (s1 - s0)
        rocker = 0.022 * max(0.0, (u - 0.72) / 0.36) ** 2
        t = loop[(i + 1) % M] - loop[i - 1]
        lug = rbox('lug', (p[0], p[1], -0.056 + rocker), (0.017, 0.012, 0.014), rubber, rot=frame_rot(t, (0, 0, 1)), bevel=0.002)
        scuff(lug, 0.36, 9); parts.append(lug)
    welt = np.array([loop[i] + nrm2[i] * 0.0055 + np.array((0, 0, 0.0085)) for i in range(M)] + [loop[0] + nrm2[0] * 0.0055 + np.array((0, 0, 0.0085))])
    parts.append(strap('welt', welt, [np.array((0, 0, 1.0))] * len(welt), 0.0085, 0.004, upper_m, edge=edge_m)); scuff(parts[-1], 0.36, 10)
    parts.append(stitches('welt_st', welt, [np.array((0, 0, 1.0))] * len(welt), (0.0,), 0.0023, thread, spacing=0.0055))
    # lacing: chrome speed hooks either side of the throat, crossed laces, tongue
    ax, ay = ankle_c[0], ankle_c[1]

    def front_pt(z, sl, off):
        o_ = W((ax * fwd[0] + ay * fwd[1]) + 0.0, (ax * lat[0] + ay * lat[1]) + sl, z) + fwd * 0.30
        hit, n, _, _ = bvh.ray_cast(Vector(o_), Vector(-fwd))
        if hit is None:
            return snap(o_ - fwd * 0.2, off)
        return np.array(hit) + np.array(n) * off, np.array(n)

    def instep(u, sl, off):
        o_ = W(s0 + (s1 - s0) * u, mid[int(u * N)] + sl, 0.4)
        hit, n, _, _ = bvh.ray_cast(Vector(o_), Vector((0, 0, -1)))
        return np.array(hit) + np.array(n) * off, np.array(n)

    rows = [instep(0.66, 0, 0), instep(0.55, 0, 0), front_pt(0.105, 0, 0), front_pt(0.135, 0, 0), front_pt(0.168, 0, 0), front_pt(0.200, 0, 0)]
    mk = [lambda sl, off: instep(0.66, sl, off), lambda sl, off: instep(0.55, sl, off), lambda sl, off: front_pt(0.105, sl, off),
          lambda sl, off: front_pt(0.135, sl, off), lambda sl, off: front_pt(0.168, sl, off), lambda sl, off: front_pt(0.200, sl, off)]
    tongue = G.resample(G.catmull([instep(0.70, 0, 0.0025)[0], instep(0.55, 0, 0.0025)[0]] + [front_pt(z, 0, 0.0025)[0] for z in (0.11, 0.15, 0.19, 0.226)], 10), 0.005)
    for _ in range(14):   # the tongue lies over the creases, it does not follow every one
        tongue[1:-1] = (tongue[:-2] + 2 * tongue[1:-1] + tongue[2:]) / 4
    def over_creases(p):
        hit, n, _, _ = bvh.find_nearest(Vector(p))
        return np.array(hit), np.array(n)

    tn = np.array([snap(p, 0)[1] for p in tongue])
    for _ in range(20):
        tn[1:-1] = (tn[:-2] + 2 * tn[1:-1] + tn[2:]) / 4
    tn /= np.linalg.norm(tn, axis=1, keepdims=True)
    need = np.zeros(len(tongue))
    for i, (p, n) in enumerate(zip(tongue, tn)):   # clear the creases across the whole width, not only the centre line
        side = np.cross(tongue[min(i + 1, len(tongue) - 1)] - tongue[max(i - 1, 0)], n); side /= np.linalg.norm(side)
        for off in np.linspace(-0.018, 0.018, 7):
            q = p + side * off
            hit, fn = over_creases(q)
            need[i] = max(need[i], 0.0034 - float((q - hit) @ fn))
    tongue = tongue + tn * G.envelope(need, 5)[:, None]
    parts.append(strap('tongue', tongue, tn, 0.036, 0.0035, upper_m, tile=0.028, edge=edge_m))
    hooks = []
    for r, f in enumerate(mk):
        pair = []
        for sg in (-1, 1):
            p, n = f(sg * 0.024, 0.0022)
            pair.append((p, n))
            parts.append(tube('hookbase', [p, p + n * 0.0028], 0.0052, steel, sides=10))
            if r >= 3:
                parts.append(torus('hook', p + n * 0.0055, (0, 0, 1), 0.0042, 0.0016, steel, seg=14, sides=6, up=tuple(n)))
            else:
                parts.append(torus('eyelet', p + n * 0.0032, n, 0.0036, 0.0013, steel, seg=14, sides=6))
        hooks.append(pair)

    def lace_run(a, b, lift):
        pa, na = a; pb, nb = b
        m = (pa + pb) / 2; nm = (na + nb) / 2; nm /= np.linalg.norm(nm)
        a_, b_ = pa + na * 0.005, pb + nb * 0.005
        over = lift - 0.0075   # the two runs of a cross sit at different heights

        def above_tongue(p):   # the lace rides on the tongue, never through it
            i = int(np.argmin(np.linalg.norm(tongue - p, axis=1)))
            return p + tn[i] * max(0.0, 0.0046 + over - float((p - tongue[i]) @ tn[i]))

        mids = [above_tongue(a_ + (b_ - a_) * t + nm * lift * 4 * t * (1 - t)) for t in (0.25, 0.5, 0.75)]
        parts.append(tube('lace', G.resample(G.catmull([a_] + mids + [b_], 8), 0.004), 0.0023, lace, sides=6))

    lace_run(hooks[0][0], hooks[0][1], 0.0075)
    for r in range(len(hooks) - 1):
        lace_run(hooks[r][0], hooks[r + 1][1], 0.0095)
        lace_run(hooks[r][1], hooks[r + 1][0], 0.0125)
    for k, (p, n) in enumerate(hooks[-1]):
        sg = -1 if k == 0 else 1
        pts = [p + n * 0.006, p + n * 0.016 + lat * sg * 0.012 + np.array((0, 0, -0.006)), p + n * 0.016 + lat * sg * 0.022 + np.array((0, 0, -0.034)), p + n * 0.014 + lat * sg * 0.018 + np.array((0, 0, -0.062))]
        parts.append(tube('lace_end', G.resample(G.catmull(pts, 10), 0.004), 0.0022, lace, sides=6))
    # thorn heel tab + surge heel mark
    hp, hn = snap(W(s0 - 0.08, (ankle_c[:2] @ lat[:2]), 0.200), 0.001)
    parts.append(rbox('heeltab', tuple(hp + hn * 0.002 + np.array((0, 0, 0.012))), (0.022, 0.006, 0.060), lace, rot=frame_rot(lat, (0, 0, 1)), bevel=0.002))
    parts.append(torus('tabring', hp + hn * 0.008 + np.array((0, 0, 0.044)), tuple(lat), 0.009, 0.0024, steel))
    parts.append(thorn('heelthorn', hp + hn * 0.005 + np.array((0, 0, 0.006)), hn + np.array((0, 0, 0.4)), (0, 0, 1), 0.030, 0.0055, steel))
    lp, ln = snap(W(s0 - 0.08, (ankle_c[:2] @ lat[:2]), 0.085), 0.0)
    logo, asp = decal('boot_mark', LOGO, rgb=(0.72, 0.72, 0.70), rough=0.5)
    n_ = Vector((ln[0], ln[1], 0)).normalized()
    u_ = Vector((0, 0, 1)); r_ = u_.cross(n_)
    w_, h_ = 0.052, 0.052 / asp
    vs, uvs = [], []
    for j in range(3):
        for i in range(11):
            p = Vector(lp) + r_ * (-w_ / 2 + w_ * i / 10) + u_ * (-h_ / 2 + h_ * j / 2)
            hit, n2, _, _ = bvh.ray_cast(p + n_ * 0.08, -n_)
            vs.append(np.array(hit + n2 * 0.0012) if hit is not None else np.array(p)); uvs.append((i / 10, j / 2))
    fs, lu = [], []
    for j in range(2):
        for i in range(10):
            q_ = [j * 11 + i, j * 11 + i + 1, (j + 1) * 11 + i + 1, (j + 1) * 11 + i]
            fs.append(q_); lu += [uvs[k] for k in q_]
    parts.append(obj('mark', vs, fs, logo, loop_uv=lu))
    parts = [p for p in parts if p]
    for o in parts:   # every part that shares a vertex-colour material needs the attribute
        if not o.data.color_attributes.get('Col') and any(m.name.startswith(('boot_leather', 'boot_cap', 'boot_rubber', 'boot_edge')) for m in o.data.materials):
            scuff(o, 0.36, 12)
    left = join('boot_L', parts)
    body.fit['boots'] = fit_to_skin(body, [left], mirrored=True)
    right = mirror_obj(left, 'boot_R')
    # show: pair close together, toes a little out
    piv = Vector((ankle_c[0], ankle_c[1], 0))
    yaw = math.atan2(fwd[0], -fwd[1])   # current heading; 0 = -Y
    showL = clone(left, Matrix.Translation((0.092, AXIS_Y, 0)) @ Matrix.Rotation(math.radians(20) - yaw, 4, 'Z') @ Matrix.Translation(-piv), 'show_L')
    mir = Matrix.Scale(-1, 4, (1, 0, 0))
    showR = clone(left, Matrix.Translation((-0.092, AXIS_Y + 0.02, 0)) @ Matrix.Rotation(-math.radians(20) + yaw, 4, 'Z') @ Matrix.Translation(-Vector((-ankle_c[0], ankle_c[1], 0))) @ mir, 'show_R')
    return [left, right], [showL, showR]
