# Sew a concept garment from its flat panels and drape it: the sew_tank.py workflow, generalised to N panels
# (sleeves and legs start wrapped round a body form with arms or legs; cargo waist pinned). CPU cloth sim.
# python website/_render/blender.py -b -P garment/sew.py -- <name> <out_dir> [frames]
# Writes sim.blend (object 'Garment', UVs = pattern atlas), report.json, clay_front/34/back.png
import bpy, bmesh, sys, os, math, json
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from mathutils.geometry import delaunay_2d_cdt

argv = sys.argv[sys.argv.index('--') + 1:]
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import garment_core as G

NAME = argv[0]; OUT = os.path.abspath(argv[1]); os.makedirs(OUT, exist_ok=True)
FRAMES = int(argv[2]) if len(argv) > 2 else 100
g = G.garment(NAME)
bpy.ops.wm.read_factory_settings(use_empty=True)
scn = bpy.context.scene
PANTS = NAME == 'cargo_cage'


def skin_form(verts, edges, radii):
    me = bpy.data.meshes.new('body'); ob = bpy.data.objects.new('Body', me); scn.collection.objects.link(ob)
    me.from_pydata(verts, edges, []); me.update()
    ob.modifiers.new('skin', 'SKIN'); ob.modifiers.new('sub', 'SUBSURF').levels = 2
    for v, r in zip(me.skin_vertices[0].data, radii): v.radius = r
    me.skin_vertices[0].data[0].use_root = True
    bpy.context.view_layer.objects.active = ob; ob.select_set(True)
    for m in list(ob.modifiers): bpy.ops.object.modifier_apply(modifier=m.name)
    ob.modifiers.new('col', 'COLLISION'); ob.collision.thickness_outer = 0.008; ob.collision.cloth_friction = 8
    return ob


def body():
    if PANTS:   # hips + two legs
        W = G.WAIST
        V = [(0, 0, W - .02), (0, 0, W - .17), (0, 0, W - .25)]
        E = [(0, 1), (1, 2)]; R = [(.14, .095), (.16, .11), (.14, .095)]
        for s in (1, -1):
            n = len(V)
            V += [(s * .115, 0, W - .36), (s * .14, 0, W - .66), (s * .165, 0, W - 1.06)]
            E += [(2, n), (n, n + 1), (n + 1, n + 2)]; R += [(.072, .072), (.052, .052), (.038, .038)]
        return skin_form(V, E, R)
    # torso = the sew_tank_v3 form (shoulders end at x .245) plus A-pose arms along G.AXIS
    V = [(0, 0, -0.30), (0, 0, -0.05), (0, 0, 0.15), (0, 0, 0.34), (0, 0, 0.47), (0, 0, 0.495), (0, 0, 0.60),
         (0.11, 0, 0.51), (0.20, 0, 0.462), (0.24, 0, 0.432), (-0.11, 0, 0.51), (-0.20, 0, 0.462), (-0.24, 0, 0.432)]
    E = [(0, 1), (1, 2), (2, 3), (3, 4), (4, 5), (5, 6), (5, 7), (7, 8), (8, 9), (5, 10), (10, 11), (11, 12)]
    R = [(.175, .12), (.18, .115), (.185, .11), (.19, .115), (.16, .095), (.045, .045), (.04, .04),
         (.06, .085), (.055, .08), (.045, .06), (.06, .085), (.055, .08), (.045, .06)]
    for s, sh in ((1, 9), (-1, 12)):   # from the shelf end: branching at vertex 8 made a faceted lump above the shoulder that snagged the seam
        prev = sh
        for t, r in ((0.10, .052), (0.28, .045), (0.44, .038), (0.60, .030)):
            p = Vector(G.ARM0) + Vector(G.AXIS) * t
            V.append((s * p.x, p.y, p.z)); E.append((prev, len(V) - 1)); R.append((r, r)); prev = len(V) - 1
    return skin_form(V, E, R)


B = body()


# ---------------- panels ----------------
def inside(pts, p):
    c = False
    for i in range(len(pts)):
        a, b = pts[i], pts[(i + 1) % len(pts)]
        if (a[1] > p[1]) != (b[1] > p[1]) and p[0] < (b[0] - a[0]) * (p[1] - a[1]) / (b[1] - a[1]) + a[0]: c = not c
    return c


def dseg(pts, p):
    best = 9.0; P = Vector(p)
    for i in range(len(pts)):
        a, b = Vector(pts[i]), Vector(pts[(i + 1) % len(pts)]); ab = b - a
        t = max(0, min(1, (P - a).dot(ab) / max(ab.length_squared, 1e-12))); best = min(best, (a + ab * t - P).length)
    return best


STEP = 0.0125


def triangulate(panel):
    pts = panel.outline(); n = len(pts)
    xs = [p[0] for p in pts]; zs = [p[1] for p in pts]
    inner = []; z = min(zs) + STEP * 0.6; row = 0
    while z < max(zs):
        x = min(xs) + (STEP / 2 if row % 2 else 0)
        while x < max(xs):
            if inside(pts, (x, z)) and dseg(pts, (x, z)) > STEP * 0.55: inner.append((x, z))
            x += STEP
        z += STEP * 0.866; row += 1
    co, _, faces, orig, _, _ = delaunay_2d_cdt([Vector(p) for p in pts + inner], [(i, (i + 1) % n) for i in range(n)], [list(range(n))], 1, 1e-6)
    remap = {}
    for out_i, o in enumerate(orig):
        for k in o:
            if k < n: remap[k] = out_i
    return pts, [(c.x, c.y) for c in co], faces, remap


bm = bmesh.new(); uvl = bm.loops.layers.uv.new('UVMap'); pid = bm.faces.layers.int.new('panel')
lookup = {}    # panel -> {rounded 2D boundary point: bmesh vert}
key = lambda p: (round(p[0], 5), round(p[1], 5))
for k, panel in enumerate(g.panels):
    pts, co, faces, remap = triangulate(panel)
    vs = [bm.verts.new(panel.place(*c)) for c in co]
    lookup[panel.name] = {key(p): vs[remap[i]] for i, p in enumerate(pts)}
    for f in faces:
        try: F = bm.faces.new([vs[i] for i in f])
        except ValueError: continue
        F[pid] = k
        for L, i in zip(F.loops, f): L[uvl].uv = g.uv(panel.name, *co[i])
pairs = []
for pa, ea, pb, eb in g.seams:
    for p, q in G.seam_pairs(g, pa, ea, pb, eb):
        a, b = lookup[pa].get(key(p)), lookup[pb].get(key(q))
        if a is None or b is None: sys.exit('seam point not on outline %s %s %s %s' % (pa, ea, pb, eb))
        if a is not b and not bm.edges.get((a, b)): bm.edges.new((a, b)); pairs.append((a, b))
bm.verts.index_update()
pair_idx = [(a.index, b.index) for a, b in pairs]
pin_idx = sorted({lookup[p][key(q)].index for p, e in g.pin for q in g.panel(p).edge(e)})
me = bpy.data.meshes.new('garment'); bm.to_mesh(me); bm.free()
T = bpy.data.objects.new('Garment', me); scn.collection.objects.link(T)
print('VERTS', len(me.vertices), 'SEW_EDGES', len(pair_idx), 'PIN', len(pin_idx), flush=True)


def collider_bvh():
    bmc = bmesh.new(); bmc.from_object(B, bpy.context.evaluated_depsgraph_get()); bmc.transform(B.matrix_world)
    return BVHTree.FromBMesh(bmc)


bvh = collider_bvh()

cl = T.modifiers.new('cloth', 'CLOTH'); s = cl.settings
sim = G.SIM[NAME]
s.quality = 10; s.mass = sim['mass']; s.air_damping = 1.0; s.bending_damping = 0.5
s.tension_stiffness = s.compression_stiffness = sim['tension']; s.shear_stiffness = sim['shear']; s.bending_stiffness = sim['bend']
s.use_sewing_springs = True; s.sewing_force_max = 15
if pin_idx:
    vg = T.vertex_groups.new(name='pin'); vg.add(pin_idx, 1.0, 'REPLACE'); s.vertex_group_mass = 'pin'
    cl.settings.pin_stiffness = 1.0
ew = s.effector_weights
for frame, val in ((1, 0.05), (40, 0.05), (75, 1.0)):
    ew.gravity = val; ew.keyframe_insert('gravity', frame=frame)
c = cl.collision_settings; c.distance_min = 0.004; c.use_self_collision = True; c.self_distance_min = 0.003; c.collision_quality = 4
if PANTS:   # a floor that rises under the long hems, so the cloth stacks at the ankle
    fz = G.WAIST + G.HEM_Z - 0.008
    bpy.ops.mesh.primitive_plane_add(size=2.0, location=(0, 0, fz)); floor = bpy.context.object; floor.name = 'Floor'
    floor.modifiers.new('col', 'COLLISION'); floor.collision.thickness_outer = 0.006; floor.collision.cloth_friction = 20
    for frame, up in ((1, 0.0), (45, 0.0), (85, G.STACK_M)):
        floor.location.z = fz + up; floor.keyframe_insert('location', index=2, frame=frame)
    FLOOR = floor
    bpy.context.view_layer.objects.active = T
cl.point_cache.frame_end = FRAMES; scn.frame_start, scn.frame_end = 1, FRAMES
zlog = []
for f in range(1, FRAMES + 1):
    scn.frame_set(f)
    if f % 10 == 0:
        ev = T.evaluated_get(bpy.context.evaluated_depsgraph_get()); zs = [v.co.z for v in ev.data.vertices]
        zlog.append([f, round(min(zs), 3), round(max(zs), 3)]); print('frame', f, 'z', zlog[-1][1], zlog[-1][2], flush=True)

m2 = bpy.data.meshes.new_from_object(T.evaluated_get(bpy.context.evaluated_depsgraph_get())); T.modifiers.clear(); T.data = m2
gaps = sorted((m2.vertices[a].co - m2.vertices[b].co).length for a, b in pair_idx)
# pinned waist: the two legs' waist seam points meet at centre front/back
bm = bmesh.new(); bm.from_mesh(m2)
bmesh.ops.delete(bm, geom=[e for e in bm.edges if not e.link_faces], context='EDGES')
# weld seams: snap each sewn pair to its midpoint, then merge only those vertices
bm.verts.ensure_lookup_table()
parent = {}
def root(i):
    while parent.get(i, i) != i: i = parent[i]
    return i
for a, b in pair_idx: parent[root(a)] = root(b)
tmap = {}
for a, b in pair_idx:
    for i in (a, b):
        r = root(i)
        if i != r: tmap[bm.verts[i]] = bm.verts[r]
groups = {}
for v, r in tmap.items(): groups.setdefault(r, [r]).append(v)
for r, vs in groups.items():
    mid = sum((v.co for v in vs), Vector()) / len(vs); r.co = mid
seam_verts = list(groups)
bmesh.ops.weld_verts(bm, targetmap=tmap)
seam_verts = [v for v in seam_verts if v.is_valid]
for _ in range(6):   # welded midpoints zig-zag along the seam; relax only them
    bmesh.ops.smooth_vert(bm, verts=seam_verts, factor=0.5, use_axis_x=True, use_axis_y=True, use_axis_z=True)
bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.003)
holes = bmesh.ops.holes_fill(bm, edges=[e for e in bm.edges if e.is_boundary], sides=28)['faces']   # crotch/armpit pinholes only
print('HOLES_FILLED', len(holes))
bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
# outward check: most normals should point away from the vertical body axis
bm.normal_update()
if sum(f.normal.x * f.calc_center_median().x + f.normal.y * f.calc_center_median().y for f in bm.faces) < 0:
    bmesh.ops.reverse_faces(bm, faces=bm.faces)
for f in bm.faces: f.smooth = True
bm.to_mesh(m2); bm.free()
smo = T.modifiers.new('sm', 'CORRECTIVE_SMOOTH'); smo.factor = 0.3; smo.iterations = 1 if NAME == 'tee_eye' else 3; smo.use_only_smooth = True
bpy.context.view_layer.objects.active = T; T.select_set(True); bpy.ops.object.modifier_apply(modifier='sm')

# ---------------- report ----------------
inside_n, depth = 0, 0.0
for v in T.data.vertices:
    loc, nrm, _, d = bvh.find_nearest(v.co)
    if (v.co - loc).dot(nrm) < 0: inside_n += 1; depth = max(depth, d)
co = [v.co for v in T.data.vertices]
rep = dict(name=NAME, frames=FRAMES, verts=len(co), faces=len(T.data.polygons), sew_edges=len(pair_idx),
           seam_gap_before_weld_m=dict(median=gaps[len(gaps) // 2], p95=gaps[int(len(gaps) * .95)], max=gaps[-1]),
           inside_collider_pct=round(100 * inside_n / len(co), 2), max_penetration_m=round(depth, 4),
           bbox_m=[[round(min(c[i] for c in co), 3), round(max(c[i] for c in co), 3)] for i in range(3)], z_log=zlog)
json.dump(rep, open(os.path.join(OUT, 'report.json'), 'w'), indent=1)
print('REPORT', json.dumps({k: rep[k] for k in ('verts', 'seam_gap_before_weld_m', 'inside_collider_pct', 'max_penetration_m', 'bbox_m')}))
if PANTS: bpy.data.objects.remove(FLOOR)
B.hide_render = True
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, 'sim.blend'))

# ---------------- clay views ----------------
B.hide_render = False
def mat(n, rgb):
    m = bpy.data.materials.new(n); m.diffuse_color = (*rgb, 1); return m
B.data.materials.clear(); B.data.materials.append(mat('b', (.25, .27, .3)))
T.data.materials.clear(); T.data.materials.append(mat('t', (.8, .45, .32)))
scn.render.engine = 'BLENDER_WORKBENCH'; sh = scn.display.shading
sh.light = 'STUDIO'; sh.color_type = 'MATERIAL'; sh.show_cavity = True; sh.cavity_type = 'WORLD'
scn.render.resolution_x, scn.render.resolution_y = 500, 650
cam = bpy.data.cameras.new('cam'); cam.type = 'ORTHO'
zc = sum(rep['bbox_m'][2]) / 2; cam.ortho_scale = 1.1 * max(rep['bbox_m'][2][1] - rep['bbox_m'][2][0], 1.35 * (rep['bbox_m'][0][1] - rep['bbox_m'][0][0]))
C = bpy.data.objects.new('cam', cam); scn.collection.objects.link(C); scn.camera = C
for nm, az in (('front', 0), ('34', 45), ('back', 180)):
    a = math.radians(az)
    C.location = (math.sin(a) * 4, -math.cos(a) * 4, zc); C.rotation_euler = (math.radians(90), 0, a)
    scn.render.filepath = os.path.join(OUT, 'clay_%s.png' % nm); bpy.ops.render.render(write_still=True)
print('SAVED')
