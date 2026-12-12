# SURGE jewellery set (task 17): thorn ring, cage-link chain with thorn clasp, thorn ear cuff, numbered bone-thorn pendant.
# usage: python website/_render/blender.py -b -P jewellery/build_jewellery.py -- <out_dir> [ring chain cuff pendant]
# writes <out_dir>/<piece>.blend (metres, Z up, front faces -Y, ready for render_product.py) and <out_dir>/<piece>_stats.json
import bpy, bmesh, math, os, sys, json
from mathutils import Vector, Matrix, noise
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
from jewel_common import *

argv = sys.argv[sys.argv.index('--') + 1:]
OUT = os.path.abspath(argv[0]); os.makedirs(OUT, exist_ok=True)
WANT = argv[1:] or ['ring', 'chain', 'cuff', 'pendant']
TS = lambda i, a: None


def reset(oxide_rough=0.0):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    img = scratch_map(os.path.join(OUT, 'scratch_rough_v2.png'))
    return make_material('silver925', 'silver', img, oxide_rough), make_material('bone_resin', 'bone', img)


def vnormals(part):
    me = bpy.data.meshes.new('tmp'); me.from_pydata(part.v, [], part.f); bm = bmesh.new(); bm.from_mesh(me)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.normal_update()
    out = [tuple(v.normal) for v in bm.verts]; bm.free(); bpy.data.meshes.remove(me); return out


def xform(part, M):
    part.v = [tuple(M @ Vector(p)) for p in part.v]


def stats(name, objs):
    dg = bpy.context.evaluated_depsgraph_get(); tris = 0; seen = set(); uniq = 0; lo = [1e9] * 3; hi = [-1e9] * 3
    for o in objs:
        eo = o.evaluated_get(dg); me = eo.to_mesh(); tris += sum(len(p.vertices) - 2 for p in me.polygons)
        if me.name not in seen: seen.add(me.name)
        for v in me.vertices:
            w = eo.matrix_world @ v.co
            for k in range(3): lo[k] = min(lo[k], w[k]); hi[k] = max(hi[k], w[k])
        eo.to_mesh_clear()
    d = dict(piece=name, objects=len(objs), rendered_tris=tris, bbox_mm=[round((hi[k] - lo[k]) * 1000, 2) for k in range(3)])
    json.dump(d, open(os.path.join(OUT, name + '_stats.json'), 'w'), indent=1); print('STATS', d); return d


# ============================================================ RING
def build_ring():
    silver, _ = reset(oxide_rough=0.62); P = Part(); ID_R = 10.0          # 20 mm inner diameter; blackened recesses are rough (attempt 2)
    def dang(ph): return abs((ph + math.pi) % (2 * math.pi) - math.pi)
    def bh(ph): return 1.5 + 1.1 * math.exp(-(dang(ph) / 0.8) ** 2)           # half thickness (radial)
    def aw(ph): return 2.7 + 1.7 * math.exp(-(dang(ph) / 0.9) ** 2)            # half width (along the finger)
    N = 260; phis = [2 * math.pi * i / N for i in range(N)]
    path = [((ID_R + bh(p)) * math.sin(p), 0.0, (ID_R + bh(p)) * math.cos(p)) for p in phis]
    se = [superellipse(aw(p), bh(p), 0.42) for p in phis]
    v, f = sweep(path, (0, 1, 0), lambda i, a: se[i](a), 28, closed=True)
    n_band = len(v); P.add(v, f)
    nrm = vnormals(P); drips = [(0.9, 1), (2.3, -1), (-1.5, 1), (-2.6, -1), (3.7, 1)]
    for i in range(n_band):
        x, y, z = P.v[i]; r = math.hypot(x, z); ph = math.atan2(x, z); p = Vector((x, y, z))
        wout = sstep(ID_R + 0.15, ID_R + 1.6, r)
        n1 = fr(p * 0.16, 0.5, 2.0, 3); n2 = nz(p * 0.45)
        pit = sstep(-0.02, 0.10, -nz(p * 0.30 + Vector((7, 3, 1))))
        d = (0.30 * n1 + 0.035 * n2 - 0.28 * pit) * wout
        nx, ny, nw = nrm[i]; x += nx * d; y += ny * d; z += nw * d
        for (pd, sd) in drips:     # molten runs on the flanks: a bump that stretches down-slope into the band
            dp = ph - pd; sg = 0.07 if dp < 0 else 0.30
            if y * sd > 0: y += sd * 0.45 * math.exp(-(dp / sg) ** 2) * (abs(y) / 5.0) ** 2 * wout
        P.v[i] = (x, y, z); P.c.append(0)
    P.c = [0.0] * 0; P.c = []
    for i in range(n_band):
        x, y, z = P.v[i]; p = Vector((x, y, z)); r = math.hypot(x, z)
        pit = sstep(-0.02, 0.10, -nz(p * 0.30 + Vector((7, 3, 1))))     # attempt 2: wider + saturated so the recess is fully blackened, not a grey gradient
        P.c.append(min(1.0, 1.0 * pit + 0.20 * (1 - sstep(ID_R + 0.15, ID_R + 1.6, r))))
    # thorn stem on top: three thorns in a row + smaller thorns on the shoulders; all curl the same way, away from the finger
    def er(ph): return Vector((math.sin(ph), 0, math.cos(ph)))
    def et(ph): return Vector((math.cos(ph), 0, -math.sin(ph)))
    def add_thorn(ph, y, base, L, lean, bend):
        e, t = er(ph), et(ph); root = e * (ID_R + 2 * bh(ph) - 0.35) + Vector((0, y, 0)); ax = (e * math.cos(lean) + t * math.sin(lean))
        v, f, rc = thorn(root, ax, t, base, L, bend=bend, rings=15, sides=12, flat=0.92, root_recess=0.55)
        P.add(v, f, rc)
    for ph, y, base, L, lean in [(-0.34, -1.2, 3.1, 7.2, -0.30), (0.0, 0.7, 4.0, 10.5, 0.0), (0.36, -0.5, 3.3, 7.8, 0.28)]:
        add_thorn(ph, y, base, L, lean, 0.62)
    for ph, y, base, L, lean in [(-0.95, 1.6, 1.9, 4.6, -0.2), (0.95, -1.6, 1.9, 4.6, 0.2), (-1.55, -1.4, 1.5, 3.8, -0.15), (1.55, 1.4, 1.5, 3.8, 0.15), (2.15, 0.0, 1.4, 3.4, 0.1), (-2.15, 0.0, 1.4, 3.4, -0.1)]:
        add_thorn(ph, y, base, L, lean, 0.55)
    xform(P, Matrix.Rotation(math.radians(14), 4, 'X'))
    ob = to_object('ring_thorn', P, silver); ob.name = 'ring_thorn'
    d = stats('ring', [ob]); d['oxide_vert_fraction'] = round(sum(1 for c in P.c[:n_band] if c > 0.9) / n_band, 4)
    json.dump(d, open(os.path.join(OUT, 'ring_stats.json'), 'w'), indent=1); bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, 'ring.blend')); return d


# ============================================================ CAGE CHAIN
def build_chain():
    silver, _ = reset(); A, B, ZC, NL, PITCH = 78.0, 86.0, -86.0, 44, 11.2
    def pt(th): return Vector((A * math.sin(th), -16.0 * (1 - math.cos(th)) / 2, ZC + B * math.cos(th)))
    M = 6000; samp = [pt(2 * math.pi * i / M) for i in range(M + 1)]; cum = [0.0]
    for i in range(1, M + 1): cum.append(cum[-1] + (samp[i] - samp[i - 1]).length)
    LT = cum[-1]; gap = LT - NL * PITCH
    def at(s):
        s %= LT; lo, hi = 0, M
        while hi - lo > 1:
            mid = (lo + hi) // 2
            if cum[mid] <= s: lo = mid
            else: hi = mid
        t = (s - cum[lo]) / max(1e-9, cum[hi] - cum[lo]); return samp[lo].lerp(samp[hi], t), (samp[hi] - samp[lo]).normalized()
    satin = make_material('silver925_satin', 'satin', None)
    plain = to_object('link_tmpl_a', link_part(14.0, 8.0, 1.2, True), silver)
    plain_b = to_object('link_tmpl_b', link_part(14.0, 8.0, 1.2, True), satin)
    thornL = link_part(14.0, 8.0, 1.2, True); v, f, rc = thorn((0, 3.4, 0), (0, 1, 0), (1, 0, 0), 2.5, 11.5, bend=0.45, rings=14, sides=10, flat=0.9, root_recess=0.6); thornL.add(v, f, rc)
    thorn_t = to_object('link_tmpl_t', thornL, silver)
    objs = []; centre = Vector((0, 0, ZC))
    for i in range(NL):
        s = gap / 2 + PITCH / 2 + i * PITCH; c, T = at(s)
        rad = Vector((c.x, 0, c.z - ZC)).normalized(); zf = T.cross(rad); zf.normalize()
        if zf.y > 0: zf = -zf
        yf = zf.cross(T)
        if yf.dot(rad) < 0: yf = -yf; zf = -zf
        face_on = (i % 2 == 0)
        if not face_on: yf, zf = zf, -yf
        is_thorn = face_on and (i // 2) % 7 == 4
        ob = place_instance('link_%02d' % i, thorn_t if is_thorn else (plain if face_on else plain_b), matrix_from_frame(c, T, yf, zf)); objs.append(ob)
    # clasp: jump ring on each end link; thorn latch hooks through the far ring
    sa = gap / 2 + PITCH / 2 - 6.4 + 0.2; sb = gap / 2 + PITCH / 2 + (NL - 1) * PITCH + 6.4 - 0.2
    ca, Ta = at(sa); cb, Tb = at(sb)
    def jump_ring(c, T, name):
        Pj = Part(); R = 2.7; zdir = Vector((0, -1, 0)); yy = zdir.cross(T).normalized()
        pts = [c + (T * math.cos(a) + yy * math.sin(a)) * R for a in [2 * math.pi * k / 20 for k in range(20)]]
        v, f = sweep(pts, zdir, lambda i, a: (0.62 * math.cos(a), 0.62 * math.sin(a)), 7, closed=True); Pj.add(v, f)
        return to_object(name, Pj, silver)
    ringA = jump_ring(ca - Ta * 1.2, Ta, 'clasp_ring_a'); ringB = jump_ring(cb + Tb * 1.2, Tb, 'clasp_ring_b')
    objs += [ringA, ringB]
    # thorn latch: root at ring B end, grows across the gap, tip passes through ring A
    PL = Part(); rootp = cb + Tb * 4.0; tipt = ca - Ta * 0.5; ax = (tipt - rootp); Lh = ax.length
    v, f, rc = thorn(rootp, ax.normalized(), Vector((0, -1, 0)), 2.9, Lh * 0.98, bend=0.14, rings=20, sides=12, flat=0.8, root_recess=0.5, bury=0.0, flare=0.5)
    PL.add(v, f, rc); latch = to_object('clasp_thorn_latch', PL, silver); objs.append(latch)
    d = stats('chain', objs); d.update(links=NL, pitch_mm=PITCH, necklace_len_mm=round(LT, 1), gap_mm=round(gap, 1),
                                     thorn_links=[i for i in range(NL) if i % 2 == 0 and (i // 2) % 7 == 4])
    json.dump(d, open(os.path.join(OUT, 'chain_stats.json'), 'w'), indent=1)
    # templates are only referenced by the instances
    for t in (plain, plain_b, thorn_t):
        for c in list(t.users_collection): c.objects.unlink(t)
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, 'chain.blend'))
    # macro hero: only the clasp arc (links 0-9 and 34-43), so the 10 mm cage links and the thorn clasp fill the frame
    for ob in list(bpy.data.objects):
        if ob.name.startswith('link_') and ob.name[5:].isdigit() and 10 <= int(ob.name[5:]) <= 33: bpy.data.objects.remove(ob)
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, 'chain_hero.blend')); return d


# ============================================================ EAR CUFF
def build_cuff():
    silver, _ = reset(); P = Part(); R = 9.5; span0, span1 = math.radians(38), math.radians(322)
    N = 120; us = [i / (N - 1) for i in range(N)]; phs = [span0 + (span1 - span0) * u for u in us]
    def taper(u): return max(0.05, (1 - abs(2 * u - 1) ** 7)) ** 0.5
    def bh(i): return (0.78 + 0.5 * math.exp(-((phs[i] - math.pi) / 0.9) ** 2)) * taper(us[i])
    def aw(i): return (1.7 + 0.5 * math.exp(-((phs[i] - math.pi) / 1.1) ** 2)) * taper(us[i])
    # phi measured from the top; the C opens at the bottom (towards -Z... span covers the top), slight helical drift along y
    path = [((R + bh(i)) * math.sin(phs[i] - math.pi), 3.0 * (us[i] - 0.5) * 2 / 2, (R + bh(i)) * -math.cos(phs[i] - math.pi) * -1 * -1) for i in range(N)]
    path = [((R + bh(i)) * math.sin(math.pi - phs[i]), 3.2 * (us[i] - 0.5), (R + bh(i)) * math.cos(math.pi - phs[i])) for i in range(N)]
    se = [superellipse(aw(i), bh(i), 0.55) for i in range(N)]
    v, f = sweep(path, (0, 1, 0), lambda i, a: se[i](a), 20, closed=False, cap=True)
    nb = len(v); P.add(v, f); nrm = vnormals(P); P.c = []
    for i in range(nb):
        x, y, z = P.v[i]; p = Vector((x, y, z)); wout = 1.0
        d = 0.24 * fr(p * 0.22, 0.5, 2.0, 3) + 0.04 * nz(p * 0.6)
        nx, ny, nw = nrm[i]; P.v[i] = (x + nx * d, y + ny * d, z + nw * d)
        pit = sstep(0.12, 0.45, -nz(p * 0.4 + Vector((2, 5, 9)))); P.c.append(0.8 * pit)
    # three thorns pointing up from the outer rim
    def top(ph):
        j = min(range(N), key=lambda k: abs(phs[k] - ph)); return Vector(path[j]), j
    for php, base, L, lean in [(math.pi - 0.50, 1.9, 5.6, -0.35), (math.pi, 2.4, 8.6, 0.0), (math.pi + 0.46, 2.0, 6.4, 0.30)]:
        c, j = top(php); e = Vector((c.x, 0, c.z)).normalized(); t = Vector((e.z, 0, -e.x))
        root = c + e * (bh(j) - 0.35); ax = e * math.cos(lean) + t * math.sin(lean)
        v, f, rc = thorn(root, ax, t, base, L, bend=0.55, rings=14, sides=10, flat=0.9, flare=0.18, root_recess=0.6); P.add(v, f, rc)
    xform(P, Matrix.Rotation(math.radians(-8), 4, 'X') @ Matrix.Rotation(math.radians(-10), 4, 'Z'))
    ob = to_object('ear_cuff', P, silver); d = stats('cuff', [ob])
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, 'cuff.blend')); return d


# ============================================================ BONE THORN PENDANT
def build_pendant():
    silver, bone = reset(); BONEX = (BONE, (0.56, 0.54, 0.48))
    # attempt 2: a HOOKED, slightly faceted bone thorn (16 flat-shaded sides), tip curls back up. Front face (-Y) is a flat plateau at y=-1.0
    # so the number '14/100' can be a real boolean recess (0.3 mm deep) in it. Axis -Z, bends toward +X.
    # attempt 5: wider body + slower taper so the whole number sits on the flat plateau (v2 letters ran off it into blobs)
    def bone_tone(p):   # faint growth-line streaks in the resin (p in mm)
        return 0.5 + 0.5 * nz(p * 0.5 + Vector((3, 1, 7))) * 0.22 + 0.06 * math.sin(p.z * 0.9 + 3 * nz(p * 0.2))
    TL = 46.0; PLATE = -1.7; BASE_R = 6.2; FLAT = 0.82; RINGS = 44; SIDES = 16
    # centreline: tangent angle phi(t) grows ~t^2.2 (0 at the root, ~109 deg at the tip) = gentle spine, hooked end. In the XZ plane.
    def phi(t): return 1.9 * t ** 2.2
    CL = [(0.0, 0.0, 0.0)]; NS = 400
    for k in range(NS):
        t = (k + 0.5) / NS; CL.append((CL[-1][0] + TL / NS * math.sin(phi(t)), 0.0, CL[-1][2] - TL / NS * math.cos(phi(t))))
    def cl(t):
        k = min(NS - 1, int(t * NS)); a, b = CL[k], CL[k + 1]; w = t * NS - k; return tuple(a[j] + (b[j] - a[j]) * w for j in range(3))
    def cl_x_at_z(zw):   # centreline x at world z (monotonic over the number region)
        for k in range(NS):
            if CL[k + 1][2] <= zw <= CL[k][2]: w = (CL[k][2] - zw) / max(1e-9, CL[k][2] - CL[k + 1][2]); return CL[k][0] + (CL[k + 1][0] - CL[k][0]) * w
        return CL[-1][0]
    verts, faces, rc = [], [], []
    for ti in range(RINGS):
        t = ti / RINGS; r = BASE_R * ((1 - t) ** 1.1) * (1 + 0.10 * math.exp(-t * 9.0)); c = Vector(cl(t)); ph = phi(t)
        bdv = Vector((math.cos(ph), 0, math.sin(ph))); sdv = Vector((0, -1, 0))
        for k in range(SIDES):
            a = 2 * math.pi * k / SIDES; verts.append(tuple(c + bdv * (r * math.cos(a)) + sdv * (r * FLAT * math.sin(a)))); rc.append(0.0)
    for ti in range(RINGS - 1):
        for k in range(SIDES):
            k2 = (k + 1) % SIDES; faces.append((ti * SIDES + k, ti * SIDES + k2, (ti + 1) * SIDES + k2, (ti + 1) * SIDES + k))
    tip = len(verts); verts.append(cl(1.0)); rc.append(0.0)
    for k in range(SIDES): faces.append(((RINGS - 1) * SIDES + k, (RINGS - 1) * SIDES + (k + 1) % SIDES, tip))
    cb = len(verts); verts.append(cl(0.0)); rc.append(0.0)
    for k in range(SIDES): faces.append((cb, (k + 1) % SIDES, k))
    PB = Part(); PB.add(verts, faces, rc); PB.c = []
    for i, (x, y, z) in enumerate(PB.v):
        p = Vector((x, y, z)); d = 0.22 * fr(p * 0.28, 0.5, 2.0, 4) + 0.05 * nz(p * 1.1)
        if z > -4.0:     # round the root into a dome so the bail collar sits on a closed top, not a cut plane
            sc = 0.35 + 0.65 * math.sqrt(max(0.0, 1 - ((z + 4.0) / 4.0) ** 2)); x *= sc; y *= sc
        x += d * 0.6; z += d * 0.4; y = min(max(y + d * 0.5, PLATE), 2.4)
        PB.v[i] = (x, y, z)
        PB.c.append(bone_tone(p))
    PB.c = [min(0.40, max(0.0, (c - 0.5) * 2.2 + 0.08)) for c in PB.c]
    thorn_ob = to_object('bone_thorn', PB, bone, tone=BONEX, smooth=False)
    n_before = len(thorn_ob.data.vertices)
    # engraved number: Michroma text, extruded into a solid cutter that follows the spine (x shifts with the bend), reading top-to-bottom,
    # letter tops toward the viewer's right. Boolean DIFFERENCE removes 0.3 mm of the plateau.
    tc = bpy.data.curves.new('num', 'FONT'); tc.body = '14/100'; tc.size = 1.0; tc.extrude = 0.5; tc.align_x = 'LEFT'
    tc.font = bpy.data.fonts.load(os.path.join(HERE, '..', 'Michroma.ttf'))
    tob = bpy.data.objects.new('num', tc); bpy.context.scene.collection.objects.link(tob); bpy.context.view_layer.update()
    me = bpy.data.meshes.new_from_object(tob.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    tv = [tuple(vv.co) for vv in me.vertices]; xs = [a[0] for a in tv]; ys = [a[1] for a in tv]; zs = [a[2] for a in tv]
    TXL = 14.0; ST = TXL / (max(xs) - min(xs)); ym = (max(ys) + min(ys)) / 2; zh = (max(zs) - min(zs)) / 2 or 1.0; Z0 = 5.0
    CAP = round((max(ys) - min(ys)) * ST, 2)
    print('NUMBER text', 'len_mm', TXL, 'cap_h_mm', CAP, 'extrude_span', round(zh * 2, 3))
    def cut_pt(a):
        zw = -(Z0 + (a[0] - min(xs)) * ST)
        return (cl_x_at_z(zw) + (a[1] - ym) * ST, PLATE - 0.35 + 0.65 * a[2] / zh, zw)
    PN = Part(); PN.add([cut_pt(a) for a in tv], [tuple(p.vertices) for p in me.polygons], [0.0] * len(tv))
    bpy.data.objects.remove(tob); bpy.data.curves.remove(tc); bpy.data.meshes.remove(me)
    # attempt 5: the recess gets its own black enamel material (the EXACT boolean copies the cutter's face material onto the cut walls
    # + floor), so the ink edge is crisp. v2 darkened floor VERTICES: long boolean triangles smeared it and stray verts spotted the tip.
    ink = bpy.data.materials.new('engrave_ink'); ink.use_nodes = True; ib = ink.node_tree.nodes['Principled BSDF']
    ib.inputs['Base Color'].default_value = (0.010, 0.009, 0.008, 1.0); ib.inputs['Roughness'].default_value = 0.55
    cutter = to_object('num_cutter', PN, ink, smooth=False)
    bmd = bmesh.new(); bmd.from_mesh(cutter.data)
    # font meshes come with caps and walls unwelded (every edge non-manifold) -> the boolean filled the counters of 0 and 4. Weld first.
    bmesh.ops.remove_doubles(bmd, verts=bmd.verts, dist=1e-6); bmesh.ops.recalc_face_normals(bmd, faces=bmd.faces); bmd.to_mesh(cutter.data)
    print('CUTTER verts', len(bmd.verts), 'faces', len(bmd.faces), 'non-manifold edges', sum(1 for e in bmd.edges if not e.is_manifold),
          'face sides', sorted(set(len(fc.verts) for fc in bmd.faces))[:8]); bmd.free()
    bm_mod = thorn_ob.modifiers.new('engrave', 'BOOLEAN'); bm_mod.operation = 'DIFFERENCE'; bm_mod.solver = 'EXACT'; bm_mod.object = cutter
    try: bm_mod.material_mode = 'TRANSFER'   # cut faces take the cutter's ink material
    except Exception as e: print('WARN material_mode', e)
    dgp = bpy.context.evaluated_depsgraph_get(); ev_me = bpy.data.meshes.new_from_object(thorn_ob.evaluated_get(dgp)); thorn_ob.modifiers.remove(bm_mod)
    old = thorn_ob.data; thorn_ob.data = ev_me; bpy.data.meshes.remove(old); bpy.data.objects.remove(cutter); thorn_ob.data.name = 'bone_thorn'
    me2 = thorn_ob.data
    bmc = bmesh.new(); bmc.from_mesh(me2)   # attempt 5: boolean slivers + mixed winding shaded as soft smears beside the glyphs
    bmesh.ops.dissolve_degenerate(bmc, dist=1e-7, edges=bmc.edges); bmesh.ops.recalc_face_normals(bmc, faces=bmc.faces)
    bmc.to_mesh(me2); bmc.free(); me2.update()
    n_after = len(me2.vertices); engr = n_after - n_before
    # the boolean gives its new intersection verts an unusable 'Col' (black) -> grey smears beside the glyphs. Recompute every vertex's tone.
    if 'Col' in me2.color_attributes: me2.color_attributes.remove(me2.color_attributes['Col'])
    ca2 = me2.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT'); cols = []
    for vv in me2.vertices:
        c = min(0.40, max(0.0, (bone_tone(vv.co / MM) - 0.5) * 2.2 + 0.08))
        cols += [BONEX[0][k] * (1 - c) + BONEX[1][k] * c for k in range(3)] + [1.0]
    ca2.data.foreach_set('color', cols)
    mats = [m.name if m else None for m in me2.materials]; ink_i = [i for i, m in enumerate(me2.materials) if m and m.name == 'engrave_ink']
    nfloor = sum(1 for pl in me2.polygons if ink_i and pl.material_index == ink_i[0])   # recess faces carrying the ink material
    print('ENGRAVE verts before', n_before, 'after', n_after, 'ink faces', nfloor, 'materials', mats, 'col kept', 'Col' in me2.color_attributes)
    for pl in me2.polygons: pl.use_smooth = False
    num_ob = None
    # chrome bail (loop in the YZ plane, chain runs through along X) + collar
    PBl = Part(); Rb = 2.7; zb = 2.4
    pts = [(0, Rb * math.cos(a), zb + Rb * math.sin(a)) for a in [2 * math.pi * k / 28 for k in range(28)]]
    v, f = sweep(pts, (1, 0, 0), lambda i, a: (0.7 * math.cos(a), 0.7 * math.sin(a)), 8, closed=True); PBl.add(v, f)
    pts = [(0, 0, 0.9 - 0.45 * k) for k in range(5)]; col = [0.0, 0.0]
    v, f = sweep([(0, 0, 4.9 - 1.5 * k) for k in range(5)], (1, 0, 0), lambda i, a: ((2.1 + 0.25 * math.sin(i * 1.6)) * math.cos(a), (1.5 + 0.2 * math.sin(i * 1.6)) * math.sin(a)), 16, cap=True); PBl.add(v, f)
    bail = to_object('bail', PBl, silver)
    # chain: plain 6.4 x 3.8 curb links through the bail, V rise to either side (a 2 x 70 mm segment, cut at the ends)
    tmpl = to_object('plain_tmpl', link_part(6.4, 3.8, 1.1, False, sides=6, path_n=18), silver)
    objs = [thorn_ob, bail]; S = 50.0; PIT = 5.0; steps = 700; centre = Vector((0, 0, zb)); pts = {1: [centre], -1: [centre]}
    for sd in (1, -1):
        p = Vector(centre); ds = S / steps
        for k in range(steps):
            al = math.radians(2 + 62 * (k / steps) ** 1.15); p = p + Vector((sd * math.cos(al), 0, math.sin(al))) * ds; pts[sd].append(Vector(p))
    def walk(sd, s):
        k = min(steps - 1, int(s / (S / steps))); a, b = pts[sd][k], pts[sd][k + 1]; return a.lerp(b, (s - k * S / steps) / (S / steps)), (b - a).normalized()
    for i in range(0, 10):
        for sd in ((1,) if i == 0 else (1, -1)):
            c, T = walk(sd, i * PIT); T = T * (1 if sd == 1 else -1) if i == 0 else T
            if i == 0: c, T = centre, Vector((1, 0, 0.03)).normalized()
            zf = Vector((0, -1, 0)); yf = zf.cross(T).normalized(); zf = T.cross(yf).normalized() * -1
            if zf.y > 0: zf = -zf; yf = -yf
            if i % 2 == 1: yf, zf = zf, -yf
            objs.append(place_instance('plink_%d_%d' % (i, sd), tmpl, matrix_from_frame(c, T, yf, zf)))
    for c in list(tmpl.users_collection): c.objects.unlink(tmpl)
    d = stats('pendant', objs); d.update(engrave_verts_added=engr, engrave_ink_faces=nfloor, number='14/100', depth_mm=0.3, text_len_mm=TXL, cap_height_mm=CAP)
    json.dump(d, open(os.path.join(OUT, 'pendant_stats.json'), 'w'), indent=1); bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, 'pendant.blend')); return d


for piece in WANT:
    print('BUILD', piece); {'ring': build_ring, 'chain': build_chain, 'cuff': build_cuff, 'pendant': build_pendant}[piece]()
