# Sew a boxy raw-cut tank from flat pattern panels and drape it with cloth sim on an invisible body form.
# blender -b -P sew_tank.py -- <out_dir> [frames]
# UVs = flat pattern coordinates (front panel left half, back panel right half seen from behind),
# so prints can be placed on the atlas exactly like screen prints on the cut panels.
import bpy, bmesh, sys, os, math, json
from mathutils import Vector
from mathutils.geometry import delaunay_2d_cdt

argv = sys.argv[sys.argv.index('--') + 1:]
OUT = os.path.abspath(argv[0]); os.makedirs(OUT, exist_ok=True)
FRAMES = int(argv[1]) if len(argv) > 1 else 90
bpy.ops.wm.read_factory_settings(use_empty=True)
scn = bpy.context.scene

# ---------------- body form (skin modifier skeleton) ----------------
def body():
    me = bpy.data.meshes.new('body'); ob = bpy.data.objects.new('Body', me); scn.collection.objects.link(ob)
    # v2: shoulders SLOPE from the neck base down to the arm (v1 had a flat shelf at z .465, so the drop-shoulder
    # seam at z .54 floated 7 cm above the body and the cloth stuck out like wings).
    V = [(0, 0, -0.30), (0, 0, -0.05), (0, 0, 0.15), (0, 0, 0.34), (0, 0, 0.47), (0, 0, 0.53), (0, 0, 0.66),
         (0.10, 0, 0.525), (0.19, 0, 0.485), (0.235, 0, 0.40), (0.25, 0, 0.12),
         (-0.10, 0, 0.525), (-0.19, 0, 0.485), (-0.235, 0, 0.40), (-0.25, 0, 0.12)]
    E = [(0, 1), (1, 2), (2, 3), (3, 4), (4, 5), (5, 6), (5, 7), (7, 8), (8, 9), (9, 10), (5, 11), (11, 12), (12, 13), (13, 14)]
    me.from_pydata(V, E, []); me.update()
    sk = ob.modifiers.new('skin', 'SKIN'); ob.modifiers.new('sub', 'SUBSURF').levels = 2
    R = [(.165, .12), (.155, .115), (.14, .105), (.165, .115), (.15, .095), (.06, .06), (.055, .055),
         (.05, .05), (.05, .05), (.055, .055), (.045, .045), (.05, .05), (.05, .05), (.055, .055), (.045, .045)]
    for v, r in zip(me.skin_vertices[0].data, R): v.radius = r
    me.skin_vertices[0].data[0].use_root = True
    bpy.context.view_layer.objects.active = ob; ob.select_set(True)
    for m in list(ob.modifiers): bpy.ops.object.modifier_apply(modifier=m.name)
    col = ob.modifiers.new('col', 'COLLISION'); ob.collision.thickness_outer = 0.006; ob.collision.cloth_friction = 8
    return ob
B = body()

# ---------------- pattern (size L, metres; x half-width, z from neck point down) ----------------
def bez(p0, p1, p2, p3, n):
    out = []
    for i in range(n):
        t = i / n; u = 1 - t
        out.append(tuple(u**3 * a + 3 * u * u * t * b + 3 * u * t * t * c + t**3 * d for a, b, c, d in zip(p0, p1, p2, p3)))
    return out
def line(a, b, n): return [(a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n) for i in range(n)]

NW, SHX, SHZ, UAX, UAZ, HEM, N_SH, N_SIDE = 0.10, 0.265, -0.045, 0.31, -0.30, -0.72, 10, 26
def outline(neck_drop):
    """Right half, clockwise from centre-front neck. Returns points + index ranges for seams."""
    pts, seams = [], {}
    pts += bez((0, -neck_drop), (0.06, -neck_drop), (NW - 0.005, -0.03), (NW, 0), 8)          # neck
    s = len(pts); pts += line((NW, 0), (SHX, SHZ), N_SH); seams['sh'] = list(range(s, s + N_SH + 1))
    pts += bez((SHX, SHZ), (0.24, -0.12), (0.255, -0.25), (UAX, UAZ), 16)                         # raw armhole
    s = len(pts); pts += line((UAX, UAZ), (UAX, HEM), N_SIDE); seams['side'] = list(range(s, s + N_SIDE + 1))
    pts += line((UAX, HEM), (0, HEM), 16)                                                          # hem
    return pts, seams
def full(neck_drop):
    r, seams = outline(neck_drop)
    l = [(-x, z) for (x, z) in reversed(r[1:])]                    # mirror (skip centre-front neck point)
    # remove duplicated hem centre: r ends at (0,HEM)? line() excludes the end point, so add it
    pts = r + [(0, HEM)] + l[:-0 or None]
    n = len(r); nl = len(l)
    # left seam indices: mirror index i -> position in l
    def mirror(i): return n + 1 + (len(r) - 1 - i)  # r[i] mirrored sits at l[len(r)-1-i-1]+... computed below
    seamsL = {}
    for k, idx in seams.items():
        seamsL[k] = []
        for i in idx:
            x, z = r[i] if i < len(r) else (UAX, HEM)
            j = min(range(len(pts)), key=lambda q: (pts[q][0] + x) ** 2 + (pts[q][1] - z) ** 2)
            seamsL[k].append(j)
    seamsR = {k: [i if i < len(r) else len(r) for i in idx] for k, idx in seams.items()}
    return pts, seamsR, seamsL

def panel(name, neck_drop, y, face_back, step=0.0115):
    pts, sR, sL = full(neck_drop)
    n = len(pts)
    xs = [p[0] for p in pts]; zs = [p[1] for p in pts]
    inner = []
    z = HEM + step * 0.6; row = 0
    while z < 0:
        x = min(xs) + (step / 2 if row % 2 else 0)
        while x < max(xs):
            inner.append((x, z)); x += step
        z += step * 0.866; row += 1
    # keep points inside the outline and away from the boundary
    from mathutils.geometry import intersect_point_tri_2d
    def inside(p):
        c = 0
        for i in range(n):
            a, b = pts[i], pts[(i + 1) % n]
            if (a[1] > p[1]) != (b[1] > p[1]) and p[0] < (b[0] - a[0]) * (p[1] - a[1]) / (b[1] - a[1] + 1e-12) + a[0]: c ^= 1
        return c
    def dseg(p):
        best = 9
        for i in range(n):
            a, b = Vector(pts[i]), Vector(pts[(i + 1) % n]); P = Vector(p); ab = b - a
            t = max(0, min(1, (P - a).dot(ab) / max(ab.length_squared, 1e-12))); best = min(best, (a + ab * t - P).length)
        return best
    inner = [p for p in inner if inside(p) and dseg(p) > step * 0.55]
    verts = [Vector(p) for p in pts + inner]
    res = delaunay_2d_cdt(verts, [(i, (i + 1) % n) for i in range(n)], [list(range(n))], 1, 1e-6)
    co, _, faces, orig, _, _ = res
    remap = {}
    for out_i, o in enumerate(orig):
        for k in o:
            if k < n: remap[k] = out_i
    me = bpy.data.meshes.new(name); bm = bmesh.new()
    bv = [bm.verts.new((c.x if not face_back else c.x, y, c.y)) for c in co]
    uvl = bm.loops.layers.uv.new('UVMap')
    for f in faces:
        vs = [bv[i] for i in f]
        if face_back: vs = vs[::-1]
        try: F = bm.faces.new(vs)
        except ValueError: continue
        for L in F.loops:
            x, zz = L.vert.co.x, L.vert.co.z
            u = (x + 0.36) / 0.72
            u = 0.5 + (1 - u) * 0.5 if face_back else u * 0.5            # back panel stored as seen from behind
            L[uvl].uv = (u, (zz - HEM + 0.02) / 0.80)
    bm.to_mesh(me); bm.free()
    return me, {k: [remap[i] for i in v] for k, v in sR.items()}, {k: [remap[i] for i in v] for k, v in sL.items()}

TOP = 0.585   # neck point height on the body form
fm, fR, fL = panel('front', 0.095, -0.13, False)   # v2: start closer to the body (v1 -0.175) so heavier cloth doesn't outrun the sewing
bk, bR, bL = panel('back', 0.025, 0.13, True)
# join into one mesh, add loose sewing edges between matching seam vertices
bm = bmesh.new(); bm.from_mesh(fm); off = len(bm.verts); bm.from_mesh(bk)
bm.verts.ensure_lookup_table()
for v in bm.verts: v.co.z += TOP
sew = 0
for (A, Bs) in ((fR, bR), (fL, bL)):
    for k in ('sh', 'side'):
        for i, j in zip(A[k], Bs[k]):
            a, b = bm.verts[i], bm.verts[off + j]
            if abs(a.co.x - b.co.x) < 1e-4 and abs(a.co.z - b.co.z) < 1e-4:
                bm.edges.new((a, b)); sew += 1
me = bpy.data.meshes.new('tank'); bm.to_mesh(me); bm.free()
T = bpy.data.objects.new('Tank', me); scn.collection.objects.link(T)
print('SEW_EDGES', sew, 'VERTS', len(me.vertices))

cl = T.modifiers.new('cloth', 'CLOTH'); s = cl.settings
s.quality = 12; s.mass = 0.45; s.air_damping = 1.0          # 240 gsm cotton jersey, heavy tee blank
s.tension_stiffness = s.compression_stiffness = 30; s.shear_stiffness = 15; s.bending_stiffness = 15
s.use_sewing_springs = True; s.sewing_force_max = 15
s.bending_damping = 0.5   # settle without bounce
s.effector_weights.gravity = 0.05; s.effector_weights.keyframe_insert('gravity', frame=1)   # let sewing close the panels first
s.effector_weights.gravity = 0.05; s.effector_weights.keyframe_insert('gravity', frame=30)
s.effector_weights.gravity = 1.0; s.effector_weights.keyframe_insert('gravity', frame=60)
c = cl.collision_settings; c.distance_min = 0.004; c.use_self_collision = True; c.self_distance_min = 0.003; c.collision_quality = 4
cl.point_cache.frame_end = FRAMES
scn.frame_start, scn.frame_end = 1, FRAMES
for f in range(1, FRAMES + 1):
    scn.frame_set(f)
    if f % 10 == 0:
        ev = T.evaluated_get(bpy.context.evaluated_depsgraph_get()); zs = [v.co.z for v in ev.data.vertices]
        print('frame', f, 'z range', round(min(zs), 3), round(max(zs), 3), flush=True)

# apply sim, drop sewing edges, weld seams
dg = bpy.context.evaluated_depsgraph_get(); ev = T.evaluated_get(dg)
m2 = bpy.data.meshes.new_from_object(ev); T.modifiers.clear(); T.data = m2
bm = bmesh.new(); bm.from_mesh(m2)
bmesh.ops.delete(bm, geom=[e for e in bm.edges if not e.link_faces], context='EDGES')
r = bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.007)
bm.to_mesh(m2); bm.free()
for p in m2.polygons: p.use_smooth = True
bb = [Vector(v) for v in T.bound_box]; lo = Vector((min(v.x for v in bb), min(v.y for v in bb), min(v.z for v in bb))); hi = Vector((max(v.x for v in bb), max(v.y for v in bb), max(v.z for v in bb)))
print('BBOX', [round(x, 3) for x in lo], [round(x, 3) for x in hi])
B.hide_render = True
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, 'tank_sim.blend'))
json.dump({'bbox': [list(lo), list(hi)], 'top': TOP}, open(os.path.join(OUT, 'tank_meta.json'), 'w'))
print('SAVED')
