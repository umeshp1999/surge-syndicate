# SURGE Thorn Cap (C1) + Cage Sock (S1)  -  task 18.   Metres, Z up, product front faces -Y (render_product.py convention).
# usage: python website/_render/blender.py -b -P headwear/build_cap_sock.py -- <out_dir> [cap sock]
# writes <out_dir>/<piece>.blend (images packed) and <out_dir>/<piece>_stats.json (what check_cap_sock.py reads)
import bpy, bmesh, math, os, sys, json
import numpy as np
from mathutils import Vector, noise
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
from hw_common import *

argv = sys.argv[sys.argv.index('--') + 1:]
OUT = os.path.abspath(argv[0]); os.makedirs(OUT, exist_ok=True)
WANT = argv[1:] or ['cap', 'sock']
unit = lambda v: v / (np.linalg.norm(v) + 1e-12)


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def bm_obj(name, verts, faces, mat, uv=None, smooth=True, recalc=True):
    """closed/mostly-closed mesh through bmesh so face normals are made consistent. uv = per-vertex (u, v)"""
    me = bpy.data.meshes.new(name); bm = bmesh.new()
    vs = [bm.verts.new(tuple(map(float, p))) for p in verts]; bm.verts.ensure_lookup_table()
    for f in faces:
        try: bm.faces.new([vs[i] for i in f])
        except ValueError: pass
    if recalc: bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    if uv is not None:
        lay = bm.loops.layers.uv.new('UVMap'); idx = {v: i for i, v in enumerate(bm.verts)}
        for f in bm.faces:
            for l in f.loops: l[lay].uv = uv[idx[l.vert]]
    for f in bm.faces: f.smooth = smooth
    bm.to_mesh(me); bm.free(); me.materials.append(mat)
    o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o); return o


def acc_obj(name, acc, mat, smooth=True):
    return bm_obj(name, acc.v, acc.f, mat, smooth=smooth)


def grid_auto(R, C, V, expect, wrap=False, uv=None, col=None, wrap_du=1.0):
    """grid_faces with the winding that makes the face normals agree with expect(point) -> direction"""
    f0, _, _ = grid_faces(R, C, wrap=wrap); V = np.asarray(V, float); s = 0
    for f in f0[::max(1, len(f0) // 300)]:
        p = V[list(f)]; s += np.sign(np.dot(np.cross(p[1] - p[0], p[2] - p[0]), expect(p.mean(0))))
    return grid_faces(R, C, wrap=wrap, flip=s < 0, uv=uv, col=col, wrap_du=wrap_du)


def world_bbox(objs):
    dg = bpy.context.evaluated_depsgraph_get(); mn = np.full(3, 1e9); mx = np.full(3, -1e9)
    for o in objs:
        e = o.evaluated_get(dg); me = e.to_mesh(); a = np.empty(len(me.vertices) * 3); me.vertices.foreach_get('co', a); a = a.reshape(-1, 3)
        M = np.array(o.matrix_world); a = a @ M[:3, :3].T + M[:3, 3]; mn = np.minimum(mn, a.min(0)); mx = np.maximum(mx, a.max(0)); e.to_mesh_clear()
    return mn, mx


def finish(name, stats, objs):
    mn, mx = world_bbox(objs); stats['bbox_mm'] = [round(float(x), 1) for x in (mx - mn) * 1000]
    stats['bbox_min_mm'] = [round(float(x), 1) for x in mn * 1000]
    stats['tris'] = int(sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in objs)); stats['objects'] = len(objs)
    for im in bpy.data.images:
        if im.filepath_raw and not im.packed_file:
            try: im.pack()
            except Exception: pass
    json.dump(stats, open(os.path.join(OUT, name + '_stats.json'), 'w'), indent=1)
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, name + '.blend')); print('SAVED', name, stats)


# ============================================================================================ CAP
A, B, C = 0.092, 0.100, 0.105           # crown half-width (X), half-depth (Y), height (Z)
PHI_MAX = 88.5
PS = 2.4
SEAMS = [-90 + 60 * k for k in range(6)]  # deg: front-centre seam at -90 (front faces -Y), back-centre at 90
PANEL_C = [s + 30 for s in SEAMS]


def dome(th_deg, ph_deg, off=0.0):
    """point + outward normal on the crown incl. seam groove (-0.6 mm) with a seam-allowance ridge either side"""
    th, ph = math.radians(th_deg), math.radians(ph_deg); sp_ = math.sin(ph)
    cp = max(1 - sp_ ** PS, 0.0) ** (1 / PS)      # superellipse profile: fuller sides + flatter top than an ellipsoid
    p0 = np.array([A * cp * math.cos(th), B * cp * math.sin(th), C * sp_])
    rr = math.sqrt((p0[0] / A) ** 2 + (p0[1] / B) ** 2)
    n = unit(np.array([rr ** (PS - 2) * p0[0] / A ** 2, rr ** (PS - 2) * p0[1] / B ** 2, (p0[2] / C) ** (PS - 1) / C])) if rr > 1e-6 else np.array([0, 0, 1.0])
    d = min(abs((th_deg - s + 180) % 360 - 180) for s in SEAMS)
    sd = math.radians(d) * 0.5 * (A + B) * cp
    g = -0.0006 * math.exp(-(sd / 0.0011) ** 2) + 0.00028 * math.exp(-((sd - 0.0036) / 0.0016) ** 2)
    return p0 + n * (off + g), n


def brim_z(x, y):
    sy = min(max((-y - 0.03) / 0.145, 0.0), 1.0); g = min(max((-y - 0.045) / 0.07, 0.0), 1.0)
    return 0.0012 - 1.75 * x * x * g - 0.075 * (-y - 0.03 if y < -0.03 else 0.0) * 1.0 - 0.0 * sy


def brim_n(x, y):
    e = 1e-4; dzx = (brim_z(x + e, y) - brim_z(x - e, y)) / (2 * e); dzy = (brim_z(x, y + e) - brim_z(x, y - e)) / (2 * e)
    return unit(np.array([-dzx, -dzy, 1.0]))


BY0, BL = -0.03, 0.145     # brim: root y, length to the tip


def brim_w(s):
    return (0.080 + 0.011 * min(s / 0.4, 1.0)) * math.sqrt(max(1 - s ** 2.6, 0.0))


def brim_outline(n=400):
    """front outline from the left crown side round the tip to the right side (xy, metres), dense"""
    pts = []
    for i in range(n + 1):
        q = 2.0 * i / n; s = q if q <= 1 else 2 - q; t = -1 if q <= 1 else 1
        pts.append((t * brim_w(s), BY0 - BL * s))
    return np.array(pts)


def offset_poly(P, d):
    """offset an open xy polyline inward (towards +y/centre) by d metres"""
    T = np.gradient(P, axis=0); T = T / (np.linalg.norm(T, axis=1, keepdims=True) + 1e-12)
    Nn = np.stack([-T[:, 1], T[:, 0]], 1); c = np.array([0.0, BY0 - 0.04])
    sgn = np.sign(np.einsum('ij,ij->i', Nn, c - P)); sgn[sgn == 0] = 1
    Nn *= sgn[:, None]; return P + Nn * d


def build_cap():
    reset(); S = dict(piece='cap')
    # ----------------------------------------------------------------- textures + materials
    tw = tex_twill(1024); col = 0.050 + 0.060 * tw
    cimg = save_img('twill_col', np.dstack([col * 1.0, col * 1.0, col * 1.04]), os.path.join(OUT, 'twill_col.png'), False)
    nimg = save_img('twill_nrm', height_to_normal(tw, 5.0), os.path.join(OUT, 'twill_nrm.png'), True)
    cotton = fabric_material('cotton_twill', cimg, nimg, 1.0, rough=0.92, spec=0.08)
    cotton_nv = fabric_material('cotton_twill_nv', cimg, nimg, 1.0, rough=0.92, spec=0.08, use_vcol=False)
    sat = tex_satin(512, 256, 13)
    sg = 0.30 + 0.60 * sat
    simg = save_img('satin_col', np.dstack([sg, sg, sg * 1.03]), os.path.join(OUT, 'satin_col.png'), False)
    snrm = save_img('satin_nrm', height_to_normal(sat, 4.0, wrap=False), os.path.join(OUT, 'satin_nrm.png'), True)
    thread, nt, b = principled('thread_silver'); t = img_node(nt, simg); nt.links.new(t.outputs['Color'], b.inputs['Base Color'])
    normal_node(nt, b, snrm, 1.0); set_in(b, 'Metallic', 1.0); set_in(b, 'Roughness', 0.30)
    m_buckle = flat_material('buckle_metal', (0.72, 0.72, 0.75), 0.22, metal=1.0)
    m_eye = flat_material('eyelet_metal', (0.62, 0.62, 0.65), 0.28, metal=1.0)
    m_hole = flat_material('eyelet_hole', (0.01, 0.01, 0.01), 0.9)
    m_stitch = flat_material('stitch_thread', (0.060, 0.060, 0.064), 0.70, sheen=0.25)
    m_fray = flat_material('fray_thread', (0.075, 0.075, 0.08), 0.9, sheen=0.2)
    m_under = flat_material('brim_under', (0.03, 0.03, 0.032), 0.85)
    m_edge = flat_material('brim_edge_raw', (0.12, 0.12, 0.125), 0.95, sheen=0.5)
    m_sweat = flat_material('sweatband', (0.028, 0.028, 0.03), 0.9)
    objs = []

    # ----------------------------------------------------------------- crown: 6 panels, seam grooves, clustered columns
    CP = 24; R = 46; Ct = 6 * CP
    ths = []
    for k in range(6):
        for j in range(CP): ths.append(SEAMS[k] + 60.0 * (1 - math.cos(math.pi * j / CP)) / 2)
    phs = [PHI_MAX * r / (R - 1) for r in range(R)]
    V = np.zeros((R, Ct, 3)); UV = np.zeros((R, Ct, 2)); WC = np.zeros((R, Ct))
    for r, ph in enumerate(phs):
        for c, th in enumerate(ths):
            p, n = dome(th, ph); V[r, c] = p
            k = int(c // CP); thc = PANEL_C[k]
            UV[r, c] = ((math.radians(th - thc)) * 0.092 * math.cos(math.radians(ph)) / 0.030 + k * 0.37, math.radians(ph) * 0.100 / 0.030)
            d = min(abs((th - s + 180) % 360 - 180) for s in SEAMS); sd = math.radians(d) * 0.096 * math.cos(math.radians(ph))
            w = noise.noise(Vector((p[0] * 38, p[1] * 38, p[2] * 38)), noise_basis='PERLIN_NEW') * 0.5 + 0.5
            WC[r, c] = np.clip(0.60 + 0.20 * w + 0.35 * math.exp(-(sd / 0.003) ** 2) + 0.12 * (1 - r / R) ** 3, 0.5, 1.0)
    ex = lambda p: np.array([p[0] / A ** 2, p[1] / B ** 2, p[2] / C ** 2])
    Vf = V.reshape(-1, 3)
    faces, luv, lcol = grid_auto(R, Ct, Vf, ex, wrap=True, uv=UV, col=WC, wrap_du=0.0)
    crown =mesh_obj('crown', Vf, faces, [cotton], loop_uv=luv, loop_col=lcol); objs.append(crown)
    S['panels'] = 6; S['crown_verts'] = len(Vf)

    # ----------------------------------------------------------------- brim (top, underside, raw edge)
    NS, NT = 30, 40
    BV = []; BUV = []; BC = []
    for i in range(NS):
        s = i / (NS - 1)
        for j in range(NT):
            t = -1 + 2 * j / (NT - 1); x = t * brim_w(s); y = BY0 - BL * s; BV.append((x, y, brim_z(x, y))); BUV.append((x / 0.03, y / 0.03))
            BC.append(np.clip(0.36 + 0.14 * (noise.noise(Vector((x * 30, y * 30, 3)), noise_basis='PERLIN_NEW') * .5 + .5) + 0.20 * s ** 3, 0.4, 1))
    BV = np.array(BV); BUV = np.array(BUV).reshape(NS, NT, 2); BC = np.array(BC).reshape(NS, NT)
    faces, luv, lcol = grid_auto(NS, NT, BV, lambda p: np.array([0, 0, 1.0]), uv=BUV, col=BC)
    objs.append(mesh_obj('brim_top', BV, faces, [cotton], loop_uv=luv, loop_col=lcol))
    TH = 0.0035
    BV2 = BV - np.array([0, 0, TH]); faces, _, _ = grid_auto(NS, NT, BV2, lambda p: np.array([0, 0, -1.0]))
    objs.append(mesh_obj('brim_under', BV2, faces, [m_under]))
    O = brim_outline(300); n = len(O); ev = []
    for p in O: ev.append((p[0], p[1], brim_z(p[0], p[1])))
    for p in O: ev.append((p[0], p[1], brim_z(p[0], p[1]) - TH))
    ev = np.array(ev); centre = np.array([0, BY0 - 0.07, 0])
    faces, _, _ = grid_auto(2, n, ev, lambda p: np.array([p[0], p[1] - (BY0 - 0.04), 0.0]))
    # grid_auto expects R rows x C cols with row-major vertices: ev is [2*n] = 2 rows of n
    objs.append(mesh_obj('brim_edge', ev, faces, [m_edge]))
    # brim stitch rows (8), parallel to the edge
    acc = Acc(); nb = 0; ROWS = 8
    for k in range(ROWS):
        P2 = offset_poly(O, 0.0030 + 0.0030 * k); P2 = P2[((P2[:, 0] / A) ** 2 + (P2[:, 1] / B) ** 2) > 1.08]
        Pz = np.array([(x, y, brim_z(x, y)) for x, y in P2]); Nz = np.array([brim_n(x, y) for x, y in P2])
        nb += stitch_row(acc, Pz, Nz, 0.0032)
    S['brim_stitch_rows'] = ROWS; brim_beads = nb
    # raw edge: fray strands
    rng = np.random.default_rng(18); fa = Acc(); FR = 260
    for i in range(FR):
        j = int(rng.integers(8, n - 8)); p = O[j]; t = O[min(j + 1, n - 1)] - O[j - 1]; t /= np.linalg.norm(t) + 1e-12
        out = np.array([t[1], -t[0]]); out *= 1 if np.dot(out, p - np.array([0, BY0 - 0.04])) > 0 else -1
        ang = rng.normal(0, 0.35); ca, sa = math.cos(ang), math.sin(ang); out = np.array([out[0] * ca - out[1] * sa, out[0] * sa + out[1] * ca])
        L = rng.uniform(0.0010, 0.0024); z0 = brim_z(p[0], p[1]) - TH * rng.uniform(0.2, 0.9); base = len(fa.v); vs = []
        side = np.array([-out[1], out[0], 0.0]) * 0.00012
        for q in range(4):
            u = q / 3; c = np.array([p[0] + out[0] * L * u + rng.normal(0, 0.00008), p[1] + out[1] * L * u, z0 - 0.0016 * u ** 2 + 0.0003 * math.sin(u * 5)])
            vs += [c - side, c + side]
        fs = [(2 * q, 2 * q + 1, 2 * q + 3, 2 * q + 2) for q in range(3)]; fa.add(vs, fs)
    S['fray_strands'] = FR

    # ----------------------------------------------------------------- hem roll + sweatband
    path = [dome(th, 0.0, 0.0)[0] + np.array([0, 0, 0.0004]) for th in np.linspace(-180, 180, 181)[:-1]]
    sa = Acc(); sweep_closed(sa, path, np.array([0, 0, 1.0]), 0.0013, 0.0013, 8); objs.append(acc_obj('hem', sa, cotton_nv))
    SBH = 0.026; SV = []
    for ph_z in (0.0, SBH):
        for th in np.linspace(-180, 180, 97):
            tr = math.radians(th); rho = max(1 - (ph_z / C) ** PS, 0.0) ** (1 / PS) * 0.982; SV.append((rho * A * math.cos(tr), rho * B * math.sin(tr), ph_z + 0.0005))
    SV = np.array(SV); faces, _, _ = grid_auto(2, 97, SV, lambda p: np.array([-p[0], -p[1], 0.0]))
    objs.append(mesh_obj('sweatband', SV, faces, [m_sweat]))

    # ----------------------------------------------------------------- button (covered) + 6 eyelets
    bm = bmesh.new(); bmesh.ops.create_uvsphere(bm, u_segments=24, v_segments=14, radius=1.0, calc_uvs=True)
    for v in bm.verts: v.co = Vector((v.co.x * 0.0068, v.co.y * 0.0068, v.co.z * 0.0042 + C - 0.0006))
    me = bpy.data.meshes.new('button'); bm.to_mesh(me); bm.free(); me.materials.append(cotton_nv)
    for p in me.polygons: p.use_smooth = True
    ob = bpy.data.objects.new('button', me); bpy.context.scene.collection.objects.link(ob); objs.append(ob)
    ea = Acc(); ha = Acc(); ne = 0
    for k in range(6):
        p, n_ = dome(PANEL_C[k], 62.0, 0.0002); up = unit(np.cross(n_, np.cross(np.array([0, 0, 1.0]), n_)))
        # ring washer in the surface tangent plane
        e1 = unit(np.cross(n_, up)); circ = [p + (e1 * math.cos(a) + up * math.sin(a)) * 0.0029 for a in np.linspace(0, 2 * math.pi, 28, endpoint=False)]
        sweep_closed(ea, circ, n_, 0.00115, 0.0006, 8)
        base = len(ha.v); ha.v.append(tuple(p - n_ * 0.0002)); ha.v += [tuple(c_ - n_ * 0.0002) for c_ in [p + (e1 * math.cos(a) + up * math.sin(a)) * 0.0022 for a in np.linspace(0, 2 * math.pi, 16, endpoint=False)]]
        ha.f += [(base, base + 1 + i, base + 1 + (i + 1) % 16) for i in range(16)]; ne += 1
    objs.append(acc_obj('eyelets', ea, m_eye)); objs.append(bm_obj('eyelet_holes', ha.v, ha.f, m_hole))
    S['eyelets'] = ne

    # ----------------------------------------------------------------- seam topstitch (both sides of every seam)
    seam_beads = 0; ba = Acc()
    for s in SEAMS:
        for sgn in (-1, 1):
            pts, nrm = [], []
            for ph in np.linspace(4.0, 78.0, 90):
                dth = sgn * math.degrees(0.0026 / (0.096 * math.cos(math.radians(ph)))); p, n_ = dome(s + dth, ph, 0.0001); pts.append(p); nrm.append(n_)
            seam_beads += stitch_row(ba, pts, nrm, 0.0032)

    # ----------------------------------------------------------------- strap + slider buckle on the back (arch)
    SPH = (7.0, 19.0); NTH = 48; strap_beads = 0
    def strap_surface(th0, th1, lift, name, rows=4):
        VV = []; UU = []
        for i in range(rows):
            ph = SPH[0] + (SPH[1] - SPH[0]) * i / (rows - 1)
            for j in range(NTH):
                th = th0 + (th1 - th0) * j / (NTH - 1); p, n_ = dome(th, ph, lift); VV.append(p); UU.append((th * 0.09 / 0.03 * 0.017, ph * 0.1 / 0.03 * 0.017))
        VV = np.array(VV); UU = np.array(UU).reshape(rows, NTH, 2)
        faces, luv, _ = grid_auto(rows, NTH, VV, lambda p: np.array([p[0] / A ** 2, p[1] / B ** 2, p[2] / C ** 2]), uv=UU)
        return mesh_obj(name, VV, faces, [cotton_nv], loop_uv=luv)
    objs.append(strap_surface(52.0, 128.0, 0.0011, 'strap_base'))
    objs.append(strap_surface(100.0, 148.0, 0.0024, 'strap_tail'))   # long tail on the wearer's left (viewer's left from behind)
    sb = Acc()
    for (a0, a1, lift) in ((52.0, 128.0, 0.0013), (100.0, 148.0, 0.0026)):
        for ph in (SPH[0] + 1.2, SPH[1] - 1.2):
            pts, nrm = [], []
            for th in np.linspace(a0 + 1.5, a1 - 1.5, 60): p, n_ = dome(th, ph, lift); pts.append(p); nrm.append(n_)
            strap_beads += stitch_row(sb, pts, nrm, 0.0032)
    # buckle frame at the strap centre
    pc, nc = dome(112.0, 13.0, 0.0030); tcent = unit(np.array([-math.sin(math.radians(112)) * 0.096, math.cos(math.radians(112)) * 0.1, 0.0]))
    upv = unit(np.cross(nc, tcent)) * -1; ba2 = Acc()
    def box(c, dx, dy, dz, ax, ay, az):
        vs = [c + ax * sx * dx / 2 + ay * sy * dy / 2 + az * sz * dz / 2 for sx in (-1, 1) for sy in (-1, 1) for sz in (-1, 1)]
        fs = [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)]; ba2.add(vs, fs)
    W_, H_, Tb = 0.0260, 0.0210, 0.0024
    box(pc + upv * H_ / 2, W_, Tb, Tb, tcent, nc, upv); box(pc - upv * H_ / 2, W_, Tb, Tb, tcent, nc, upv)
    box(pc + tcent * W_ / 2, Tb, Tb, H_ + Tb, tcent, nc, upv); box(pc - tcent * W_ / 2, Tb, Tb, H_ + Tb, tcent, nc, upv)
    box(pc, Tb * 0.8, Tb, H_, tcent, nc, upv)
    bk = bm_obj('buckle', ba2.v, ba2.f, m_buckle, smooth=False); md = bk.modifiers.new('bev', 'BEVEL'); md.width = 0.00035; md.segments = 2; md.limit_method = 'ANGLE'; objs.append(bk)
    S['strap'] = True; S['buckle_material'] = 'buckle_metal'

    # ----------------------------------------------------------------- raised silver thorn embroidery (satin stitch)
    ev_v = []; ev_f = []; ev_uv = []; OFF = 0.0006; HR = 0.0008; maxh = 0.0
    def tube(pts3, nrm, wfun, hr=HR):
        nonlocal maxh
        P = np.asarray(pts3); N = len(P); base = len(ev_v); cum = 0.0; SIDES = 8
        for i in range(N):
            t = unit(P[min(i + 1, N - 1)] - P[max(i - 1, 0)]); nn = nrm[i]; sd = unit(np.cross(t, nn))
            if i: cum += np.linalg.norm(P[i] - P[i - 1])
            w = wfun(i / (N - 1))
            for k in range(SIDES):
                a = 2 * math.pi * k / SIDES; ev_v.append(P[i] + sd * math.cos(a) * w + nn * math.sin(a) * hr * min(1.0, w / 0.0012 + 0.15)); ev_uv.append((cum / 0.006, abs(1 - 2 * k / SIDES)))
        for i in range(N - 1):
            for k in range(SIDES): ev_f.append((base + i * SIDES + k, base + (i + 1) * SIDES + k, base + (i + 1) * SIDES + (k + 1) % SIDES, base + i * SIDES + (k + 1) % SIDES))
        ev_f.append(tuple(base + k for k in range(SIDES))); ev_f.append(tuple(base + (N - 1) * SIDES + k for k in range(SIDES - 1, -1, -1)))
    def stem_pt(tau):
        return -122.0 + 11.0 * math.sin(2 * math.pi * 1.35 * tau + 0.4), 9.0 + 58.0 * tau
    taus = np.linspace(0, 1, 90); sp = [dome(*stem_pt(t_), OFF) for t_ in taus]
    tube([p for p, _ in sp], [n for _, n in sp], lambda f: 0.0023 * (1.0 - 0.45 * f) * (0.35 + 0.65 * min(1, f * 14) if f < .07 else 1) * (1 - 0.8 * max(0, f - 0.93) / 0.07))
    thorn_tau = [0.10, 0.22, 0.34, 0.46, 0.58, 0.70, 0.81, 0.91]; nthorn = 0
    for ti, tau in enumerate(thorn_tau):
        th0, ph0 = stem_pt(tau); th1, ph1 = stem_pt(tau + 0.01)
        rth = 0.096 * math.cos(math.radians(ph0)); rph = 0.102
        d2 = unit(np.array([math.radians(th1 - th0) * rth, math.radians(ph1 - ph0) * rph])); sg = 1 if ti % 2 == 0 else -1; ang = math.radians(sg * 58)
        dd = np.array([d2[0] * math.cos(ang) - d2[1] * math.sin(ang), d2[0] * math.sin(ang) + d2[1] * math.cos(ang)])
        Lh = 0.023 - 0.0015 * ti; pts = []; nr = []
        for u in np.linspace(0, 1, 14):
            off2 = dd * Lh * u + d2 * (0.30 * Lh * u * u)
            thp = th0 + math.degrees(off2[0] / rth); php = ph0 + math.degrees(off2[1] / rph); p, n_ = dome(thp, php, OFF); pts.append(p); nr.append(n_)
        tube(pts, nr, lambda f: 0.0022 * (1 - f) ** 0.85 + 0.00008, hr=HR * 0.92); nthorn += 1
    emb = bm_obj('embroidery_thorn', ev_v, ev_f, thread, uv=ev_uv); objs.append(emb)
    # measure protrusion above the crown surface (mm) from the evaluated verts: distance beyond the ellipsoid shell
    # protrusion measured against the model's own dome() surface (incl. groove)
    EV = np.array(ev_v); prot = 0.0
    for q in EV[::11]:
        th_ = math.degrees(math.atan2(q[1] / B, q[0] / A)); ph_ = math.degrees(math.asin(min(max(q[2] / C, -1), 1)))
        p_, n_ = dome(th_, ph_, 0.0); prot = max(prot, float(np.dot(q - p_, n_)) * 1000)
    S['embroidery_height_mm'] = round(min(prot, (OFF + HR) * 1000), 2); S['embroidery_material'] = 'thread_silver'; S['thorns'] = nthorn; S['embroidery_verts'] = len(ev_v)

    objs.append(acc_obj('stitching', ba, m_stitch)); S['stitch_seam'] = seam_beads
    sb2 = sb; objs.append(acc_obj('stitching_strap', sb2, m_stitch)); objs.append(acc_obj('stitching_brim', acc, m_stitch)); objs.append(bm_obj('fray', fa.v, fa.f, m_fray, recalc=False))
    S['stitch_beads'] = seam_beads + strap_beads + brim_beads; S['stitch_brim'] = brim_beads; S['stitch_strap'] = strap_beads
    finish('cap', S, objs)


# ============================================================================================ SOCK
NW, NC = 168, 330
SOCK_R = 0.079; LEG = 0.160; FOOT_RP = 0.034          # heel arc radius, leg length (top of cuff to ankle), instep half-height


def sock_sections():
    """stations top->toe: centre (y,z), tangent (ty,tz), half-widths rx (X) rp (in the y-z plane), superellipse exponent, arc length"""
    y0 = 0.012 - SOCK_R; ytoe = -0.215; rows = []
    for z in np.linspace(0.115 + LEG, 0.115, 56)[:-1]:
        h = (z - 0.115) / LEG; rows.append((0.012, z, 0.0, -1.0, 0.0310 + 0.0040 * h, 0.0325 + 0.0045 * h, 2.0))
    for q in np.linspace(0, 1, 37)[:-1]:
        a = -q * math.pi / 2
        rows.append((0.012 - SOCK_R + SOCK_R * math.cos(a), 0.115 + SOCK_R * math.sin(a), math.sin(a), -math.cos(a),
                     0.0310 + (0.0405 - 0.0310) * q, (0.0325 + (FOOT_RP - 0.0325) * q) * (1 + 0.14 * math.sin(math.pi * q)), 2.0 + 0.5 * q))
    for i in range(61):
        f = i / 60; tp = math.sqrt(max(1 - ((f - 0.80) / 0.20) ** 2, 0.0)) if f > 0.80 else 1.0
        rpf = (FOOT_RP - 0.0115 * min(f / 0.55, 1) ** 0.9) * tp; rxf = (0.0405 + 0.0040 * math.sin(min(f / 0.6, 1) * math.pi / 2)) * tp
        rows.append((y0 + (ytoe - y0) * f, max(rpf, 0.0012) + 0.002, -1.0, 0.0, max(rxf, 0.0012), max(rpf, 0.0012), 2.5))
    R = np.array(rows); P = R[:, :2]; seg = np.linalg.norm(np.diff(P, axis=0), axis=1); Ls = np.r_[0, np.cumsum(seg)]
    return P, Ls, R[:, 2:4], R[:, 4], R[:, 5], R[:, 6]


def build_sock():
    reset(); S = dict(piece='sock')
    P, Ls, T, rx, rp, ex_ = sock_sections(); Ltot = float(Ls[-1]); NR = len(P)
    # ---- grid
    CW = 96; ang = np.linspace(-math.pi / 2, 3 * math.pi / 2, CW, endpoint=False)   # -90 deg = front of leg / instep
    N2 = np.stack([-T[:, 1], T[:, 0]], 1)    # in-plane normal (y,z): back of leg / sole
    V = np.zeros((NR, CW, 3)); UV = np.zeros((NR, CW, 2)); CEN = np.zeros((NR, CW, 3))
    for i in range(NR):
        for k, a in enumerate(ang):
            ca, sa = math.cos(a), math.sin(a); e = ex_[i]
            lx = rx[i] * math.copysign(abs(ca) ** (2 / e), ca); lp = rp[i] * math.copysign(abs(sa) ** (2 / e), sa)
            V[i, k] = (lx, P[i][0] + N2[i][0] * lp, P[i][1] + N2[i][1] * lp); CEN[i, k] = (0, P[i][0], P[i][1])
            UV[i, k] = (k / CW, Ls[i] / Ltot)
    Vf = V.reshape(-1, 3); Cf = CEN.reshape(-1, 3)
    # outward test uses the section centre of the quad's first vertex
    f0, _, _ = grid_faces(NR, CW, wrap=True); s = 0
    for f in f0[::max(1, len(f0) // 300)]:
        p = Vf[list(f)]; n = np.cross(p[1] - p[0], p[2] - p[0]); c = p.mean(0); ctr = Cf[f[0]]; s += np.sign(np.dot(n, c - ctr))
    faces, luv, _ = grid_faces(NR, CW, wrap=True, flip=s < 0, uv=UV)
    # ---- knit pattern + textures
    cuff_rows = 24; course_mm = Ltot / NC * 1000
    c_heel0 = int(round(LEG / Ltot * NC)); c_foot0 = int(round((LEG + SOCK_R * math.pi / 2) / Ltot * NC))
    pat = np.zeros((NC, NW), int); rib = np.zeros(NC, bool); rib[:cuff_rows] = True
    pat[8:14, :] = 2    # red cuff stripe
    LAT0, LAT1, CH = cuff_rows + 5, c_heel0 - 4, 12
    ii = np.arange(NW)[None, :]; cc = np.arange(NC)[:, None]
    x1 = ii / 7.0 + cc / CH; x2 = ii / 7.0 - cc / CH
    d1 = np.minimum(x1 % 1, 1 - x1 % 1); d2 = np.minimum(x2 % 1, 1 - x2 % 1)
    lat = ((d1 < 0.075) | (d2 < 0.075)) & (cc >= LAT0) & (cc < LAT1)
    pat[lat] = 1
    pat[c_heel0 + 22:c_heel0 + 62, 60:108] = 3; pat[NC - 30:, :] = 3   # reinforced heel pocket + toe (still black yarn)
    leg_stitches = (c_heel0 - cuff_rows) * NW; foot_stitches = (NC - c_foot0) * NW
    S['wales'] = NW; S['courses'] = NC; S['cuff_mm'] = round(cuff_rows * course_mm, 1); S['course_mm'] = round(course_mm, 2)
    S['leg_silver_frac'] = round(float((pat[cuff_rows:c_heel0] == 1).sum() / leg_stitches), 4); S['foot_silver_frac'] = round(float((pat[c_foot0:] == 1).sum() / foot_stitches), 4)
    colr, hgt, rm = tex_knit(pat, rib, cell=(7.62, 6.0))
    kc = save_img('knit_col', colr, os.path.join(OUT, 'knit_col.png'), False); kn = save_img('knit_nrm', height_to_normal(hgt, 3.2, wrap=False), os.path.join(OUT, 'knit_nrm.png'), True)
    kr = save_img('knit_rm', rm, os.path.join(OUT, 'knit_rm.png'), True)
    m, nt, b = principled('knit_cotton'); tcol = img_node(nt, kc); nt.links.new(tcol.outputs['Color'], b.inputs['Base Color']); normal_node(nt, b, kn, 1.0)
    trm = img_node(nt, kr); sp = nt.nodes.new('ShaderNodeSeparateColor'); nt.links.new(trm.outputs['Color'], sp.inputs['Color'])
    nt.links.new(sp.outputs['Green'], b.inputs['Roughness']); nt.links.new(sp.outputs['Blue'], b.inputs['Metallic'])
    set_in(b, 'Specular IOR Level', 0.10); set_in(b, 'Sheen Weight', 0.45); set_in(b, 'Sheen Roughness', 0.5); set_in(b, 'Sheen Tint', (0.3, 0.3, 0.32, 1.0))
    sock = mesh_obj('sock', Vf, faces, [m], loop_uv=luv); objs = [sock]
    S['sock_verts'] = len(Vf)
    # ---- bone heel tab (woven label with eye sigil) on the back of the ankle
    tc, th_ = tex_tab(); tci = save_img('tab_col', tc, os.path.join(OUT, 'tab_col.png'), False); tni = save_img('tab_nrm', height_to_normal(th_, 2.0, wrap=False), os.path.join(OUT, 'tab_nrm.png'), True)
    bone, nt, b = principled('bone_tab'); t = img_node(nt, tci); nt.links.new(t.outputs['Color'], b.inputs['Base Color']); normal_node(nt, b, tni, 1.0)
    set_in(b, 'Roughness', 0.78); set_in(b, 'Specular IOR Level', 0.15)
    def surf(l, a, off):
        i = int(np.clip(np.searchsorted(Ls, l) - 1, 0, NR - 2)); f = (l - Ls[i]) / max(Ls[i + 1] - Ls[i], 1e-9)
        lerp = lambda arr: arr[i] * (1 - f) + arr[i + 1] * f
        pc = lerp(P); tt = unit(lerp(T)); nn = np.array([-tt[1], tt[0]]); r_x, r_p, e = lerp(rx), lerp(rp), lerp(ex_)
        ca, sa = math.cos(a), math.sin(a); lx = r_x * math.copysign(abs(ca) ** (2 / e), ca); lp = r_p * math.copysign(abs(sa) ** (2 / e), sa)
        p = np.array([lx, pc[0] + nn[0] * lp, pc[1] + nn[1] * lp]); out = unit(np.array([lx / r_x ** 2 * 1.0, nn[0] * lp / r_p ** 2, nn[1] * lp / r_p ** 2]))
        return p + out * off, out
    TW, TL = 0.0215, 0.0270; l_tab = LEG - 0.017; NU, NV = 8, 10; TV = []; TU = []
    for j in range(NV):
        for i in range(NU):
            dl = (j / (NV - 1) - 0.5) * TL; da = (i / (NU - 1) - 0.5) * TW / 0.034
            p, _ = surf(l_tab + dl, math.pi / 2 + da, 0.0007); TV.append(p); TU.append((i / (NU - 1), 1 - j / (NV - 1)))
    TV = np.array(TV); TU = np.array(TU).reshape(NV, NU, 2)
    faces, luv, _ = grid_auto(NV, NU, TV, lambda p: np.array([0, p[1] - 0.012, 0.0]), uv=TU)
    objs.append(mesh_obj('heel_tab', TV, faces, [bone], loop_uv=luv))
    S['heel_tab_material'] = 'bone_tab'; S['tab_mm'] = [TW * 1000, TL * 1000]
    finish('sock', S, objs)


for piece in WANT:
    print('BUILD', piece); {'cap': build_cap, 'sock': build_sock}[piece]()
