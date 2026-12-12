# SURGE Harness Belt (B1, black leather + steel cage rings) and Chain Belt (B2, chrome curb links + thorn buckle) - task 19.
# usage: python website/_render/blender.py -b -P belts/build_belts.py -- <out_dir> [harness chain]
# writes <out_dir>/<piece>.blend (metres, Z up, ready for render_product.py) + <out_dir>/<piece>_stats.json (what check_belts.py reads)
# Both belts are modelled as the belt is worn - a closed ellipse hoop in the XY plane (axis Z), 170 x 118 mm half axes (884 mm round) -
# and the whole product is then tilted TILT degrees toward the camera so the turntable shows the hoop opening, the buckle and the grain.
# All maths lives in belt_core.py (unit-tested); everything here is mm until a mesh is created.
import bpy, bmesh, math, os, sys, json
import numpy as np
from mathutils import Vector, Matrix
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
sys.path.insert(0, os.path.join(HERE, '..', 'jewellery')); sys.path.insert(0, os.path.join(HERE, '..', 'headwear'))
import belt_core as bc
import jewel_common as J
import hw_common as H

argv = sys.argv[sys.argv.index('--') + 1:]
OUT = os.path.abspath(argv[0]); os.makedirs(OUT, exist_ok=True)
TILT_ARG = float(argv[argv.index('--tilt') + 1]) if '--tilt' in argv else None
WANT = [a for a in argv[1:] if a in ('harness', 'chain')] or ['harness', 'chain']
MM = 0.001; ZH = np.array([0.0, 0.0, 1.0])
A_, B_ = 170.0, 118.0                 # hoop half axes
TILT = TILT_ARG if TILT_ARG is not None else 60.0
STEEL = (0.52, 0.53, 0.55)            # satin stainless, linear
BLOOD = (0.768, 0.007, 0.0137)        # #e3141f
GRAIN_PX, GRAIN_MM = 1024, 24
STRAP_W, STRAP_T, EDGE_R = 38.0, 4.2, 1.5


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    return J.scratch_map(os.path.join(OUT, 'scratch_rough.png'))


# ------------------------------------------------------------------ materials
def leather_material():
    h = bc.leather_height(GRAIN_PX, seed=3, cells=11)
    nrm = H.save_img('leather_nrm', bc.grain_normal(h, 4.2), os.path.join(OUT, 'leather_nrm.png'), True)
    rgh = H.save_img('leather_rough', np.dstack([bc.grain_roughness(h)] * 3), os.path.join(OUT, 'leather_rough.png'), True)
    col = H.save_img('leather_col', np.dstack([0.011 + 0.03 * h ** 2] * 3), os.path.join(OUT, 'leather_col.png'), True)
    m, nt, b = H.principled('leather_black')
    tc = H.img_node(nt, col); nt.links.new(tc.outputs['Color'], b.inputs['Base Color'])
    H.normal_node(nt, b, nrm, 1.0)
    tr = H.img_node(nt, rgh); sp = nt.nodes.new('ShaderNodeSeparateColor'); nt.links.new(tr.outputs['Color'], sp.inputs['Color'])
    nt.links.new(sp.outputs['Green'], b.inputs['Roughness'])
    H.set_in(b, 'Specular IOR Level', 0.22); H.set_in(b, 'Coat Weight', 0.08); H.set_in(b, 'Coat Roughness', 0.30)
    return m, h


def edge_paint_material():
    m, nt, b = H.principled('edge_paint'); H.set_in(b, 'Base Color', (0.008, 0.008, 0.009, 1.0)); H.set_in(b, 'Roughness', 0.26)
    H.set_in(b, 'Specular IOR Level', 0.35); H.set_in(b, 'Coat Weight', 0.35); H.set_in(b, 'Coat Roughness', 0.12); return m


def steel_material(scratch):
    """satin stainless: the shared scratch map drives roughness, remapped to 0.20-0.38 (chrome = 0.045-0.15 unmapped)"""
    m = J.make_material('steel_satin', 'silver', scratch); nt = m.node_tree; b = nt.nodes['Principled BSDF']
    tex = [n for n in nt.nodes if n.type == 'TEX_IMAGE'][0]
    mr = nt.nodes.new('ShaderNodeMapRange'); mr.inputs['From Min'].default_value = 0.04; mr.inputs['From Max'].default_value = 0.15
    mr.inputs['To Min'].default_value = 0.20; mr.inputs['To Max'].default_value = 0.38; mr.clamp = True
    nt.links.new(tex.outputs['Color'], mr.inputs['Value']); nt.links.new(mr.outputs['Result'], b.inputs['Roughness']); return m


# ------------------------------------------------------------------ belt-space helpers (the hoop; u = mm along the belt from the buckle, ccw)
class Hoop:
    def __init__(s):
        s.pts, s.cum = bc.hoop_path(A_, B_, 8000); s.P = float(s.cum[-1]); s.sb = float(s.cum[6000])    # phi = -90 deg: the front point (0, -b)
    def E(s, u): return bc.point_at(s.pts, s.cum, (s.sb + np.asarray(u, float)) % s.P)
    def T(s, u):
        t = s.E(np.asarray(u, float) + 0.5) - s.E(np.asarray(u, float) - 0.5); return t / np.linalg.norm(t, axis=-1, keepdims=True)
    def n(s, u):
        t = s.T(u); return np.stack([t[..., 1], -t[..., 0], np.zeros_like(t[..., 0])], -1)       # outward, in plane
    def at(s, u, off=0.0, z=0.0): return s.E(u) + s.n(u) * off + ZH * z


def frame_mm(origin, x, y, z):
    M = Matrix([[x[0], y[0], z[0], origin[0]], [x[1], y[1], z[1], origin[1]], [x[2], y[2], z[2], origin[2]], [0, 0, 0, 1]]); return M


def xform_part(part, M): part.v = [tuple(M @ Vector(p)) for p in part.v]


def ring_pts(c, u, v, R, n=48): return [tuple(np.asarray(c) + R * (math.cos(a) * np.asarray(u) + math.sin(a) * np.asarray(v))) for a in np.linspace(0, 2 * math.pi, n, endpoint=False)]


def add_ring(P, c, u, v, nrm, R, r, n=48, sides=12, rec=0.0):
    vs, fs = J.sweep(ring_pts(c, u, v, R, n), tuple(nrm), lambda i, a: (r * math.cos(a), r * math.sin(a)), sides, closed=True); P.add(vs, fs, [rec] * len(vs))


def add_rod(P, path, ref, r, sides=10, rfn=None, rec=0.0):
    vs, fs = J.sweep(path, tuple(ref), lambda i, a: ((rfn(i) if rfn else r) * math.cos(a), (rfn(i) if rfn else r) * math.sin(a)), sides, closed=False, cap=True)
    P.add(vs, fs, [rec] * len(vs))


def lathe_part(profile, sides=20):
    """closed solid of revolution about +Z. profile = [(r, z)...] from the top pole (r=0) outward and down to the bottom pole (r=0)"""
    P = J.Part(); verts, rings = [], []
    for r, z in profile:
        if r < 1e-9: rings.append([len(verts)]); verts.append((0.0, 0.0, z))
        else:
            rings.append(list(range(len(verts), len(verts) + sides)))
            for k in range(sides): a = 2 * math.pi * k / sides; verts.append((r * math.cos(a), r * math.sin(a), z))
    faces = []
    for ra, rb in zip(rings[:-1], rings[1:]):
        if len(ra) == 1:
            for k in range(sides): faces.append((ra[0], rb[(k + 1) % sides], rb[k]))
        elif len(rb) == 1:
            for k in range(sides): faces.append((ra[k], ra[(k + 1) % sides], rb[0]))
        else:
            for k in range(sides): faces.append((ra[k], ra[(k + 1) % sides], rb[(k + 1) % sides], rb[k]))
    P.add(verts, faces); return P


def box_geom(size, bevel, M, uv_mm=GRAIN_MM, segs=3):
    """bevelled box (mm) placed by M. returns verts, faces, per-loop uv (box projected, tile = uv_mm). Real bevel, not a normal-map trick."""
    bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1.0)
    for v in bm.verts: v.co = Vector((v.co.x * size[0], v.co.y * size[1], v.co.z * size[2]))
    bmesh.ops.bevel(bm, geom=bm.edges[:], offset=bevel, segments=segs, affect='EDGES', profile=0.5)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:]); bm.normal_update()
    lay = bm.loops.layers.uv.new('UVMap'); verts = [tuple(M @ v.co) for v in bm.verts]; idx = {v: i for i, v in enumerate(bm.verts)}; faces, luv = [], []
    for f in bm.faces:
        n = f.normal; ax = max(range(3), key=lambda i: abs(n[i])); ia, ib = [(1, 2), (0, 2), (0, 1)][ax]
        faces.append([idx[l.vert] for l in f.loops]); luv += [(l.vert.co[ia] / uv_mm, l.vert.co[ib] / uv_mm) for l in f.loops]
    bm.free(); return verts, faces, luv


def merge_boxes(name, boxes, mat):
    V, F, U = [], [], []
    for size, bevel, M in boxes:
        v, f, u = box_geom(size, bevel, M); o = len(V); V += v; F += [[i + o for i in fc] for fc in f]; U += u
    ob = H.mesh_obj(name, [(x * MM, y * MM, z * MM) for x, y, z in V], F, [mat], loop_uv=U, smooth=True)
    try: ob.data.set_sharp_from_angle(angle=math.radians(35))
    except Exception: pass
    return ob


def world_stats(objs):
    dg = bpy.context.evaluated_depsgraph_get(); lo = np.full(3, 1e9); hi = np.full(3, -1e9); tris = 0
    for o in objs:
        e = o.evaluated_get(dg); me = e.to_mesh(); a = np.empty(len(me.vertices) * 3); me.vertices.foreach_get('co', a); a = a.reshape(-1, 3)
        M = np.array(o.matrix_world); a = a @ M[:3, :3].T + M[:3, 3]; lo = np.minimum(lo, a.min(0)); hi = np.maximum(hi, a.max(0))
        tris += sum(len(p.vertices) - 2 for p in me.polygons); e.to_mesh_clear()
    return dict(bbox_mm=[round(float(x), 1) for x in (hi - lo) * 1000], tris=int(tris), objects=len(objs))


def macro_box(hp, ulo, uhi, zr=30.0, offr=(-9.0, 13.0), pad=6.0):
    """world-space (m) box around the buckle zone after the tilt, for render_product --fit-box"""
    R = np.array(Matrix.Rotation(math.radians(TILT), 3, 'X')); q = []
    for u in np.linspace(ulo, uhi, 30):
        for o in offr:
            for z in (-zr, zr): q.append(R @ hp.at(u, o, z))
    q = np.array(q); return [round(float(x), 5) for x in np.concatenate([q.min(0) - pad, q.max(0) + pad]) * MM]


def tilt_all(objs):
    R = Matrix.Rotation(math.radians(TILT), 4, 'X')
    for o in objs: o.matrix_world = R @ o.matrix_world


def finish(name, stats, objs):
    tilt_all(objs); bpy.context.view_layer.update(); stats.update(world_stats(objs)); stats['tilt_deg'] = TILT
    for im in bpy.data.images:
        if im.filepath_raw and not im.packed_file:
            try: im.pack()
            except Exception: pass
    json.dump(stats, open(os.path.join(OUT, name + '_stats.json'), 'w'), indent=1)
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, name + '.blend')); print('SAVED', name, stats)


# ============================================================================================ HARNESS BELT (B1)
def build_harness():
    scratch = reset(); leather, grain = leather_material(); edge = edge_paint_material(); steel = steel_material(scratch)
    thread = H.flat_material('thread_bone', (0.43, 0.41, 0.36), 0.78, 0.0, 0.2, sheen=0.3)
    hole = H.flat_material('eyelet_hole', (0.002, 0.002, 0.002), 0.9, 0.0, 0.1)
    hp = Hoop(); P = hp.P; objs = []; stats = dict(piece='harness')
    TAIL_END = 118.0; S0 = 27.0
    sm = lambda x: x * x * (3 - 2 * x) if 0 < x < 1 else float(x >= 1)
    def off(s):           # radial offset of the strap centre-line. The tail dips UNDER the near frame rail, rises through the frame opening and rides over the far rail and the first layer
        u = s - P
        if u <= -50: return 0.0
        if u <= -32: return -5.1 * sm((u + 50) / 18.0)
        if u <= -26: return -5.1
        if u <= 16: return -5.1 + 10.4 * sm((u + 26) / 42.0)
        if u <= 34: return 5.3
        if u <= 44: return 5.3 - 0.9 * sm((u - 34) / 10.0)
        return 4.4
    sab = np.arange(S0, P + TAIL_END + 1e-6, 3.2); L = float(sab[-1] - sab[0])
    base = hp.E(sab); nn = hp.n(sab); tt = hp.T(sab); offs = np.array([off(float(s)) for s in sab])
    path = base + nn * offs[:, None]
    taper = lambda s: 1.0 - 0.70 * min(1.0, max(0.0, (s - (L - 38.0)) / 38.0)) ** 1.6
    prof = bc.strap_profile(STRAP_W, STRAP_T, EDGE_R, 4)
    sw = bc.sweep_strap(path, tt, nn, ZH, prof, uv_mm=GRAIN_MM, width_scale=taper)
    strap = H.mesh_obj('strap', sw['verts'] * MM, sw['faces'], [leather, edge], face_mat=sw['face_mat'], loop_uv=sw['loop_uv'], smooth=True)
    try: strap.data.set_sharp_from_angle(angle=math.radians(35))
    except Exception: pass
    objs.append(strap)
    # ---- stitches: two rows 4.4 mm in from each edge, on the visible top surface (skip the part of layer 1 hidden under the tail)
    acc = H.Acc(); nbeads = 0
    for sgn in (1, -1):
        for lo, hi in ((122.0, P - 52.0), (P - 50.0, P + TAIL_END - 40.0)):
            m = (sab >= lo) & (sab <= hi); idx = np.where(m)[0]
            rowp = path[idx] + ZH * (sgn * (STRAP_W / 2 - 4.4)) + nn[idx] * (STRAP_T / 2 - 0.05)
            nbeads += H.stitch_row(acc, rowp * MM, nn[idx], spacing=3.4 * MM, L=2.9 * MM, w=0.95 * MM, h=0.60 * MM)
    stitches = H.mesh_obj('stitches', acc.v, acc.f, [thread], smooth=True); objs.append(stitches)
    # ---- keepers + rings (hip rings at 3 and 9 o'clock of the hoop)
    boxes, rivet_at, ring_parts = [], [], J.Part(); n_rings = 0
    for sa in (P / 4.0, 3 * P / 4.0):
        c = hp.E(sa); T = hp.T(sa); N = hp.n(sa)
        boxes.append(((14.0, STRAP_W + 3.4, 7.2), 1.4, frame_mm(c, T, ZH, N)))                         # keeper band around the strap
        boxes.append(((3.8, 15.0, 13.0), 0.9, frame_mm(c + N * 9.5, T, ZH, N)))                        # tab
        boxes.append(((8.4, 15.0, 8.4), 2.3, frame_mm(c + N * 16.0, T, ZH, N)))                        # rolled fold around the ring wire
        for dt in (-4.6, 4.6):
            for dz in (-14.0, 14.0): rivet_at.append((c + T * dt + ZH * dz + N * 3.55, N, T))
        rc = c + N * (16.0 + 13.0)
        add_ring(ring_parts, rc, N, ZH, T, 13.0, 2.2, n=56, sides=14)
        for dvec in (N, ZH):                                                                              # cage: 4 meridian bars, bowed to both faces of the ring
            for sg in (1, -1):
                path_b = [tuple(rc + 13.0 * (math.cos(b) * dvec + math.sin(b) * sg * T)) for b in np.linspace(0, math.pi, 22)]
                ref = ZH if dvec is N else N
                add_rod(ring_parts, path_b, ref, 1.15, sides=8)
        n_rings += 1
    # ---- attempt 2: three small D-rings on leather tabs (u = -185, +150, +188); the first carries a short chain drop
    dr_parts = J.Part(); D_U = (-185.0, 150.0, 188.0); DB, DZ, DH = 14.2, 8.0, 11.0; dring_pts = {}
    for ud in D_U:
        c = hp.E(ud); T = hp.T(ud); N = hp.n(ud)
        boxes.append(((10.0, STRAP_W + 3.4, 7.2), 1.4, frame_mm(c, T, ZH, N)))                         # keeper band
        boxes.append(((3.4, 12.0, 11.0), 0.9, frame_mm(c + N * 8.5, T, ZH, N)))                         # tab
        boxes.append(((6.2, 12.0, 6.2), 2.0, frame_mm(c + N * DB, T, ZH, N)))                           # rolled fold round the bar
        for dz in (-12.0, 12.0): rivet_at.append((c + ZH * dz + N * 3.55, N, T))
        th_ = np.linspace(0, math.pi, 22); dp = [c + N * (DB + DH * math.sin(a)) + ZH * (-DZ * math.cos(a)) for a in th_]
        for k in range(1, 9): dp.append(c + N * DB + ZH * (DZ - 2 * DZ * k / 9.0))                      # the straight bar of the D, back to the start
        vs, fs = J.sweep([tuple(p) for p in dp], tuple(T), lambda i, a: (1.5 * math.cos(a), 1.5 * math.sin(a)), 10, closed=True); dr_parts.add(vs, fs, [0.0] * len(vs))
        dring_pts[ud] = (c, T, N)
    objs.append(J.to_object('d_rings', dr_parts, steel, tone=(STEEL, J.OXIDE)))
    # chain drop from the first D-ring: 5 small curb links hanging along -Z, ending in a tiny steel ring
    c, T, N = dring_pts[D_U[0]]; a_ = math.radians(25.0); zw = -DZ * math.cos(a_); nw = DB + DH * math.sin(a_)
    LK_O, LK_W, LK_D = 13.0, 7.4, 1.6; lpitch = LK_O - 2 * LK_D - 0.3; lz0 = zw - 1.5 - (LK_O / 2 - LK_D)
    tmpl = J.to_object('dlink_tmpl', J.link_part(LK_O, LK_W, LK_D, False, sides=8, path_n=32), steel, uv_mm=6.0); drop_n = 5
    for i in range(drop_n):
        org = c + N * nw + ZH * (lz0 - i * lpitch); fr = (-ZH, T, N) if i % 2 == 0 else (-ZH, N, -T)
        objs.append(J.place_instance('drop_link_%d' % i, tmpl, J.matrix_from_frame(tuple(org), tuple(fr[0]), tuple(fr[1]), tuple(fr[2]))))
    for cl in list(tmpl.users_collection): cl.objects.unlink(tmpl)
    ch = J.Part(); zc = lz0 - (drop_n - 1) * lpitch - (LK_O / 2 - LK_D) + 0.5 - 4.2
    add_ring(ch, c + N * nw + ZH * zc, N, ZH, T, 4.2, 1.1, n=28, sides=10); objs.append(J.to_object('drop_charm', ch, steel, tone=(STEEL, J.OXIDE)))
    # ---- attempt 2: front cage O-ring + a second, narrower strap (15 mm) looping through it. The strap lies flat on the belt face, arches up, and passes
    # through a barrel cage ring (two steel rings joined by 8 bowed bars); both legs are riveted to the belt. Matte black leather, painted edge.
    S2W, S2T, U0, HS, H2, LEG = 15.0, 3.0, -105.0, 28.0, 16.0, 18.0; base2 = STRAP_T / 2 + S2T / 2 + 0.15
    u2 = np.arange(U0 - HS - LEG, U0 + HS + LEG + 1e-6, 2.0); o2 = bc.arch_offsets(u2, U0, HS, base2, H2)
    path2 = np.array([hp.at(float(u), float(o), 0.0) for u, o in zip(u2, o2)]); tg2 = np.gradient(path2, axis=0); tg2 /= np.linalg.norm(tg2, axis=1, keepdims=True)
    nn2 = np.cross(tg2, ZH); sw2 = bc.sweep_strap(path2, tg2, nn2, ZH, bc.strap_profile(S2W, S2T, 1.0, 3), uv_mm=GRAIN_MM)
    strap2 = H.mesh_obj('strap2', sw2['verts'] * MM, sw2['faces'], [leather, edge], face_mat=sw2['face_mat'], loop_uv=sw2['loop_uv'], smooth=True)
    try: strap2.data.set_sharp_from_angle(angle=math.radians(35))
    except Exception: pass
    objs.append(strap2)
    top2 = base2 + S2T / 2
    for sgn in (-1, 1):
        for d_ in (4.5, 13.5): rivet_at.append((hp.at(U0 + sgn * (HS + d_), top2, 0.0), hp.n(U0 + sgn * (HS + d_)), hp.T(U0 + sgn * (HS + d_))))
    rc2 = hp.at(U0, base2 + H2, 0.0); T0 = hp.T(U0); N0 = hp.n(U0); R2, BOW, HL = 12.0, 1.2, 7.0; fc = J.Part(); nbars = 8
    for sg in (-1, 1): add_ring(fc, rc2 + T0 * sg * HL, N0, ZH, T0, R2, 2.0, n=48, sides=12)
    for k in range(nbars):
        a = 2 * math.pi * k / nbars; rad_dir = math.cos(a) * N0 + math.sin(a) * ZH
        bp = [tuple(rc2 + T0 * t_ + rad_dir * (R2 + BOW * (1 - (t_ / HL) ** 2))) for t_ in np.linspace(-HL, HL, 11)]
        add_rod(fc, bp, tuple(np.cross(T0, rad_dir)), 0.95, sides=8)
    objs.append(J.to_object('front_cage_ring', fc, steel, tone=(STEEL, J.OXIDE)))
    near = np.abs(u2 - U0) <= HL + 1.0; rel = path2[near] - rc2; rel -= np.outer(rel @ T0, T0); radial_max = float(np.max(np.hypot(np.linalg.norm(rel, axis=1) + S2T / 2, S2W / 2)))
    strap2_stats = dict(front_cage_ring=True, front_cage_bars=nbars, strap2_width_mm=S2W, strap2_thickness_mm=S2T, strap2_arch_height_mm=H2, strap2_through_ring=bool(radial_max < R2 - 2.0 - 0.3),
                        strap2_max_radial_mm=round(radial_max, 2), d_rings=len(D_U), chain_drop_links=drop_n, d_ring_u_mm=list(D_U), cage_ring_inner_radius_mm=R2 - 2.0)
    keepers = merge_boxes('keepers', boxes, leather); objs.append(keepers)
    cage = J.to_object('cage_rings', ring_parts, steel, tone=(STEEL, J.OXIDE)); objs.append(cage)
    # ---- rivets (domed, chamfered) + eyelets (ring + dark hole) on the tail
    rv = J.Part(); prof_r = [(0.0, 1.95), (1.5, 1.87), (2.6, 1.52), (3.15, 0.95), (3.4, 0.45), (3.3, 0.0), (0.0, 0.0)]
    for c, N, T in rivet_at:
        part = lathe_part(prof_r, 18); y = np.cross(N, T); xform_part(part, frame_mm(c, T, y, N)); rv.add(part.v, part.f, [0.0] * len(part.v))
    ey = J.Part(); hl = J.Part(); eyelets = 0
    for u in (-15.0, 10.0, 35.0, 60.0, 85.0):
        s_abs = P + u; ctr = hp.E(s_abs); T = hp.T(s_abs); N = hp.n(s_abs); top = ctr + N * (off(s_abs) + STRAP_T / 2)
        add_ring(ey, top + N * 0.45, T, ZH, N, 3.4, 1.3, n=28, sides=10)
        dpart = lathe_part([(0.0, 0.18), (2.3, 0.18), (2.3, 0.0), (0.0, 0.0)], 20); y = np.cross(N, T); xform_part(dpart, frame_mm(top + N * 0.02, T, y, N)); hl.add(dpart.v, dpart.f); eyelets += 1
    objs.append(J.to_object('rivets', rv, steel, tone=(STEEL, J.OXIDE))); objs.append(J.to_object('eyelets', ey, steel, tone=(STEEL, J.OXIDE)))
    objs.append(J.to_object('eyelet_holes', hl, hole))
    # ---- frame buckle (two rails + two bars, rod 5.6 mm) and the prong, following the curved belt
    BP = J.Part(); hl_u, hl_z, cr = 28.0, 25.0, 9.0; fp = []
    for (cu, cz, a0) in ((hl_u - cr, hl_z - cr, 0), (-(hl_u - cr), hl_z - cr, 90), (-(hl_u - cr), -(hl_z - cr), 180), (hl_u - cr, -(hl_z - cr), 270)):
        for a in np.linspace(a0, a0 + 90, 8): fp.append((cu + cr * math.cos(math.radians(a)), cz + cr * math.sin(math.radians(a))))
    pts3 = [tuple(hp.at(u, 0.0, z)) for u, z in fp]
    vs, fs = J.sweep(pts3, tuple(hp.n(0.0)), lambda i, a: (2.8 * math.cos(a), 2.8 * math.sin(a)), 14, closed=True); BP.add(vs, fs, [0.0] * len(vs))
    # prong: from the far bar, over the tail, dropping through the second eyelet at u=+10
    def bz(t, p): return (1 - t) ** 3 * p[0] + 3 * (1 - t) ** 2 * t * p[1] + 3 * (1 - t) * t ** 2 * p[2] + t ** 3 * p[3]
    pc = [np.array(p) for p in ((-28.0, 0.0), (-27.0, 14.5), (10.0, 17.0), (10.0, 6.0))]
    pp = []
    for t in np.linspace(0, 1, 40):
        b = bz(t, pc); pp.append(tuple(hp.at(b[0], b[1], 0.0)))
    pr = lambda i: 1.55 - 0.25 * (i / 39.0)
    add_rod(BP, pp, tuple(ZH), 1.5, sides=10, rfn=pr)
    objs.append(J.to_object('buckle_frame', BP, steel, tone=(STEEL, J.OXIDE)))
    stats.update(strap_width_mm=STRAP_W, strap_thickness_mm=STRAP_T, strap_length_mm=round(L, 1), edge_radius_mm=EDGE_R, edge_paint_material='edge_paint',
                 grain_px=GRAIN_PX, grain_tile_mm=GRAIN_MM, stitch_rows=2, stitch_beads=nbeads, eyelets=eyelets, cage_rings=n_rings, cage_bars_per_ring=4,
                 buckle=True, prong=True, rivets=len(rivet_at), min_hardware_bevel_mm=0.45, hardware_roughness='scratch_map',
                 hardware_bevel_note='rods are round (r 1.15-2.8 mm), rivets and eyelets have 0.45-1.3 mm rounded profiles, leather keepers are bmesh-bevelled 0.9-2.3 mm',
                 perimeter_mm=round(P, 1), leather_material='leather_black', thread_material='thread_bone', tail_holes_u_mm=[-15, 10, 35, 60, 85], prong_in_hole_u_mm=10)
    stats.update(strap2_stats)
    stats['macro_box_m'] = macro_box(hp, -140.0, 30.0, zr=26.0, offr=(-9.0, 40.0), pad=4.0)
    finish('harness', stats, [o for o in bpy.data.objects if o.type == 'MESH' and o.users_collection])


# ============================================================================================ CHAIN BELT (B2)
def build_chain():
    scratch = reset(); chrome = J.make_material('chrome', 'silver', scratch); chrome_ox = J.make_material('chrome_oxide', 'silver', scratch, oxide_rough=0.62)
    cordm = H.flat_material('cord_red', BLOOD, 0.72, 0.0, 0.2, sheen=0.5)
    hp = Hoop(); P = hp.P; LO, WO, D = 22.0, 12.5, 3.4; pitch = bc.link_pitch(LO, D, 0.5)
    lay = bc.chain_layout(hp.pts, hp.cum, pitch, gap=64.0, start_phi_deg=-90.0); NL = len(lay['centres']); gap = lay['gap_mm']
    tmpl = J.to_object('link_tmpl', J.link_part(LO, WO, D, False, sides=10, path_n=40), chrome, uv_mm=6.0); objs = []
    for i in range(NL):
        c = np.array(lay['centres'][i]); T = np.array(lay['tangents'][i]); R = np.array(lay['radials'][i])
        frame = (T, R, -ZH) if i % 2 == 0 else (T, ZH, R)
        objs.append(J.place_instance('link_%02d' % i, tmpl, J.matrix_from_frame(tuple(c), tuple(frame[0]), tuple(frame[1]), tuple(frame[2]))))
    for cl in list(tmpl.users_collection): cl.objects.unlink(tmpl)
    # ---- clasp: ring A (cw end) welded to the thorn, ring B (ccw end) pierced by it; both rings thread the end links' windows
    # attempt 2: a working hook clasp. Ring A (welded to the thorn) and the receiver are the SAME heavy stadium link (24 x 16, 3.6 mm wire), both threading an end link.
    # The thorn lies over the receiver's near wire, drops into its window and curls back under it (belt_core.thorn_hook_j, unit-tested). No cord / tab any more.
    t0 = gap / 2 + pitch / 2; tB = t0 - 13.4; RLO, RWO, RD = 24.0, 16.0, 3.6
    cB = hp.at(tB); TB = hp.T(tB); cA = hp.at(-tB); TA = hp.T(-tB)
    rl = J.link_part(RLO, RWO, RD, False, sides=14, path_n=56); rings = J.Part()
    for cc, TT, nn_ in ((cB, TB, hp.n(tB)), (cA, TA, hp.n(-tB))):
        M_ = frame_mm(cc, TT, ZH, nn_); part = J.Part(); part.add(list(rl.v), list(rl.f), list(rl.c)); xform_part(part, M_); rings.add(part.v, part.f, part.c)
    objs.append(J.to_object('clasp_links', rings, chrome, tone=(J.SILVER, J.OXIDE)))
    th = bc.thorn_hook_j(-tB + (RLO / 2 - RD / 2), tB, RLO, RWO, RD, root_r=6.5); pts_tr = th['pts']; rad = th['radius']; nthp = len(pts_tr)
    path3 = [tuple(hp.at(p[0], p[1], 0.0)) for p in pts_tr]; u_n = np.linspace(0, 1, nthp)
    sides = 16; vs, fs = J.sweep(path3, tuple(ZH), lambda i, a: (rad[i] * math.cos(a), rad[i] * math.sin(a)), sides, closed=False, cap=True)
    rec = [float(0.62 * (1 - J.sstep(0.0, 0.34, u_n[i]))) for i in range(nthp) for _ in range(sides)] + [0.62, 0.0]
    TP = J.Part(); TP.add(vs, fs, rec); objs.append(J.to_object('thorn_buckle', TP, chrome_ox, tone=(J.SILVER, J.OXIDE)))
    # numeric check (3D, belt space): clearance of the hook against the receiver wire, and that it passes over AND under the near wire
    sp_ = bc.stadium_pts(RLO, RWO, RD, 400); recv = np.stack([tB + sp_[:, 0], np.zeros(len(sp_)), sp_[:, 1]], 1); path_np = np.array(pts_tr)
    dcl = np.linalg.norm(path_np[:, None, :] - recv[None], axis=2).min(1) - rad - RD / 2; clearance = float(dcl[nthp // 4:].min()); wt = th['near_wire_t']
    over = bool(path_np[np.argmin(np.abs(path_np[:, 0] - wt) + (path_np[:, 1] < 0) * 99), 1] > 2.0); under = bool(path_np[:, 1].min() < -2.0)
    tipd = path_np[-1] - path_np[-4]; tipd /= np.linalg.norm(tipd)
    inner = LO - 2 * D
    stats = dict(piece='chain', links=NL, pitch_mm=round(pitch, 2), link_inner_mm=inner, wire_mm=D, link_material='chrome', link_outer_mm=[LO, WO],
                 thorn_buckle=True, clasp_hook=bool(tipd[0] < -0.5), receiver_link=True, receiver_outer_mm=[RLO, RWO], receiver_wire_mm=RD, hook_wraps_wire=bool(over and under), hook_clearance_mm=round(clearance, 2),
                 hook_tip_dir_t=round(float(tipd[0]), 2), ring_b_t_mm=round(tB, 2),
                 thorn_length_mm=round(th['length'], 1), red_cord=False, red_parts=0, buckle_oxide=True, hardware_roughness='scratch_map',
                 chain_length_mm=round(NL * pitch + gap, 1), gap_mm=round(gap, 1), perimeter_mm=round(P, 1))
    stats['macro_box_m'] = macro_box(hp, -36.0, 36.0, zr=14.0, offr=(-12.0, 14.0), pad=4.0)
    finish('chain', stats, [o for o in bpy.data.objects if o.type == 'MESH' and o.users_collection])


for piece in WANT:
    print('BUILD', piece); {'harness': build_harness, 'chain': build_chain}[piece]()
