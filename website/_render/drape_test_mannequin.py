# Drape test (task 29 review fix 3): Tank v3 cloth settings from sew_tank_v3.py, but the collider is the
# MPFB chrome mannequin's collision mesh (mannequin/mannequin_collision.blend) instead of the skin-modifier form.
# blender -b -P drape_test_mannequin.py -- <out_dir> [frames]
# Writes: drape_sim.blend, drape_front.png, drape_34.png, drape_side.png, drape_report.json
import bpy, bmesh, sys, os, json, math
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from mathutils.geometry import delaunay_2d_cdt

argv = sys.argv[sys.argv.index('--') + 1:]
OUT = os.path.abspath(argv[0]); os.makedirs(OUT, exist_ok=True)
FRAMES = int(argv[1]) if len(argv) > 1 else 100
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from tank_pattern_v3 import NW, SHX, SHZ, UAX, UAZ, HEM, FRONT_DROP, BACK_DROP, neck_curve, arm_curve

bpy.ops.wm.read_factory_settings(use_empty=True)
scn = bpy.context.scene

# ---------------- collider: the mannequin collision mesh, placed on the sew_tank_v3 frame ----------------
# Mannequin: 1.86 m, faces -Y, feet at z 0, torso centred at y ~.118. Its shoulder surface at x = NW (.125, the
# pattern neck point) sits at z ~1.575, so shift it to put that point 1.2 cm under the pattern neck point (TOP .585).
TOP = 0.585
OFF = Vector((0.0, -0.118, TOP - 1.575 - 0.012))
with bpy.data.libraries.load(os.path.join(HERE, 'mannequin', 'mannequin_collision.blend')) as (src, dst):
    dst.objects = [n for n in src.objects]
B = [o for o in dst.objects if o and o.type == 'MESH'][0]
scn.collection.objects.link(B)
B.matrix_world.translation += OFF
bpy.context.view_layer.update()
col = B.modifiers.new('col', 'COLLISION'); B.collision.thickness_outer = 0.008; B.collision.cloth_friction = 8   # same as v3 form
print('COLLIDER', B.name, len(B.data.vertices), 'verts', len(B.data.polygons), 'faces')

# ---------------- pattern + sewing (identical to sew_tank_v3.py) ----------------
def line(a, b, n): return [(a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n) for i in range(n)]
N_SH, N_SIDE = 12, 22
def outline(neck_drop):
    pts, seams = [], {}
    pts += neck_curve(neck_drop, 10)
    s = len(pts); pts += line((NW, 0), (SHX, SHZ), N_SH); seams['sh'] = list(range(s, s + N_SH + 1))
    pts += arm_curve(20)
    s = len(pts); pts += line((UAX, UAZ), (UAX, HEM), N_SIDE); seams['side'] = list(range(s, s + N_SIDE + 1))
    pts += line((UAX, HEM), (0, HEM), 16)
    return pts, seams
def full(neck_drop):
    r, seams = outline(neck_drop)
    l = [(-x, z) for (x, z) in reversed(r[1:])]
    pts = r + [(0, HEM)] + l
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
    n = len(pts); xs = [p[0] for p in pts]
    inner = []; z = HEM + step * 0.6; row = 0
    while z < 0:
        x = min(xs) + (step / 2 if row % 2 else 0)
        while x < max(xs):
            inner.append((x, z)); x += step
        z += step * 0.866; row += 1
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
    co, _, faces, orig, _, _ = delaunay_2d_cdt(verts, [(i, (i + 1) % n) for i in range(n)], [list(range(n))], 1, 1e-6)
    remap = {}
    for out_i, o in enumerate(orig):
        for k in o:
            if k < n: remap[k] = out_i
    me = bpy.data.meshes.new(name); bm = bmesh.new()
    bv = [bm.verts.new((c.x, y, c.y)) for c in co]
    for f in faces:
        vs = [bv[i] for i in f]
        if face_back: vs = vs[::-1]
        try: bm.faces.new(vs)
        except ValueError: continue
    bm.to_mesh(me); bm.free()
    return me, {k: [remap[i] for i in v] for k, v in sR.items()}, {k: [remap[i] for i in v] for k, v in sL.items()}

fm, fR, fL = panel('front', FRONT_DROP, -0.13, False)
bk, bR, bL = panel('back', BACK_DROP, 0.13, True)
bm = bmesh.new(); bm.from_mesh(fm); off = len(bm.verts); bm.from_mesh(bk); bm.verts.ensure_lookup_table()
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

# start clearance: closest panel vertex to the collider before the sim
bvh_static = None
def collider_bvh():
    dg = bpy.context.evaluated_depsgraph_get()
    bmc = bmesh.new(); bmc.from_object(B, dg); bmc.transform(B.matrix_world)
    return BVHTree.FromBMesh(bmc), bmc
bvh_static, bmc = collider_bvh()
start_gap = min(bvh_static.find_nearest(v.co)[3] for v in me.vertices)
print('START_GAP_M', round(start_gap, 4))

# cloth: Tank v3 settings verbatim
cl = T.modifiers.new('cloth', 'CLOTH'); s = cl.settings
s.quality = 12; s.mass = 0.45; s.air_damping = 1.0
s.tension_stiffness = s.compression_stiffness = 30; s.shear_stiffness = 15; s.bending_stiffness = 10
s.use_sewing_springs = True; s.sewing_force_max = 15
s.bending_damping = 0.5
s.effector_weights.gravity = 0.05; s.effector_weights.keyframe_insert('gravity', frame=1)
s.effector_weights.gravity = 0.05; s.effector_weights.keyframe_insert('gravity', frame=45)
s.effector_weights.gravity = 1.0; s.effector_weights.keyframe_insert('gravity', frame=80)
c = cl.collision_settings; c.distance_min = 0.004; c.use_self_collision = True; c.self_distance_min = 0.003; c.collision_quality = 4
cl.point_cache.frame_end = FRAMES
scn.frame_start, scn.frame_end = 1, FRAMES
zlog = []
for f in range(1, FRAMES + 1):
    scn.frame_set(f)
    if f % 10 == 0:
        ev = T.evaluated_get(bpy.context.evaluated_depsgraph_get()); zs = [v.co.z for v in ev.data.vertices]
        zlog.append([f, round(min(zs), 3), round(max(zs), 3)])
        print('frame', f, 'z range', zlog[-1][1], zlog[-1][2], flush=True)

# apply sim, drop sewing edges, weld seams (as v3)
dg = bpy.context.evaluated_depsgraph_get(); ev = T.evaluated_get(dg)
m2 = bpy.data.meshes.new_from_object(ev); T.modifiers.clear(); T.data = m2
bm = bmesh.new(); bm.from_mesh(m2)
bmesh.ops.delete(bm, geom=[e for e in bm.edges if not e.link_faces], context='EDGES')
bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.007)
bm.to_mesh(m2); bm.free()
for p in m2.polygons: p.use_smooth = True

# ---------------- metrics: penetration + shoulder contact ----------------
inside, depths, gaps = 0, [], []
shoulder_gaps = []
for v in m2.vertices:
    p = T.matrix_world @ v.co
    loc, nrm, _, d = bvh_static.find_nearest(p)
    sgn = (p - loc).dot(nrm)
    if sgn < 0:
        inside += 1; depths.append(d)
    gaps.append(d)
    if 0.12 <= abs(p.x) <= 0.26 and p.z > TOP - 0.09:     # shoulder seam band between neck and shoulder end
        shoulder_gaps.append(d)
zs = [(T.matrix_world @ v.co).z for v in m2.vertices]
sg = sorted(shoulder_gaps)
rep = dict(collider='mannequin_collision.blend (%d faces)' % len(B.data.polygons), offset=list(OFF), frames=FRAMES,
           sew_edges=sew, cloth_verts=len(m2.vertices), start_gap_m=start_gap, z_log=zlog,
           tank_z=[min(zs), max(zs)], verts_inside_collider=inside,
           inside_pct=100.0 * inside / len(m2.vertices), max_penetration_m=max(depths) if depths else 0.0,
           shoulder_band_verts=len(sg), shoulder_gap_median_m=sg[len(sg) // 2] if sg else None,
           shoulder_gap_p10_m=sg[len(sg) // 10] if sg else None,
           settings='sew_tank_v3: quality 12, mass .45, tension/compression 30, shear 15, bending 10, sewing 15, '
                    'gravity .05->1.0 (f45-80), distance_min .004, self .003, collision_quality 4, collider thickness .008, friction 8')
json.dump(rep, open(os.path.join(OUT, 'drape_report.json'), 'w'), indent=1)
print('REPORT', json.dumps({k: rep[k] for k in ('verts_inside_collider', 'inside_pct', 'max_penetration_m', 'shoulder_gap_median_m', 'tank_z')}))

# ---------------- clay render (workbench, studio light, ortho) ----------------
def mat(name, rgb):
    m = bpy.data.materials.new(name); m.diffuse_color = (*rgb, 1); return m
B.data.materials.clear(); B.data.materials.append(mat('clay_body', (0.55, 0.55, 0.57)))
T.data.materials.clear(); T.data.materials.append(mat('clay_tank', (0.80, 0.42, 0.30)))
for p in B.data.polygons: p.use_smooth = True
scn.render.engine = 'BLENDER_WORKBENCH'
sh = scn.display.shading; sh.light = 'STUDIO'; sh.color_type = 'MATERIAL'
sh.show_cavity = True; sh.cavity_type = 'WORLD'; sh.show_shadows = False
scn.render.resolution_x, scn.render.resolution_y = 900, 1200
scn.render.film_transparent = False
world = bpy.data.worlds.new('w'); scn.world = world
sh.background_type = 'VIEWPORT'; sh.background_color = (0.06, 0.06, 0.07)
cam = bpy.data.cameras.new('cam'); cam.type = 'ORTHO'; cam.ortho_scale = 1.35
C = bpy.data.objects.new('Cam', cam); scn.collection.objects.link(C); scn.camera = C
centre = Vector((0, 0, 0.30))
for name, az in (('front', 0), ('34', 35), ('side', 90)):
    a = math.radians(az)
    C.location = centre + Vector((math.sin(a) * 4, -math.cos(a) * 4, 0))
    C.rotation_euler = (math.radians(90), 0, a)
    scn.render.filepath = os.path.join(OUT, 'drape_%s.png' % name)
    bpy.ops.render.render(write_still=True)
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, 'drape_sim.blend'))
print('SAVED')
