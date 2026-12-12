# SURGE chrome faceless mannequin (task 29). MPFB basemesh (add-on GPL-3.0, assets CC0) -> A-pose -> faceless head -> chrome.
#   python website/_render/blender.py -b -P build_mannequin.py
# Writes (never overwrites other files):
#   _render/mannequin/mannequin.blend, mannequin_collision.blend, mannequin_report.json, mannequin_smudge.png
#   assets/3d/mannequin.glb (display, <=100k tris, <=4 MB), assets/3d/mannequin_collision.glb (<=20k tris, no UV/material)
# Units metres, Z up, character faces -Y (same as render_product.py), feet on z=0, centred on x/y.
import bpy, bmesh, sys, os, math, json, random
import numpy as np
from mathutils import Vector, Matrix

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, 'mannequin'); os.makedirs(OUT, exist_ok=True)
A3D = os.path.normpath(os.path.join(HERE, '..', 'assets', '3d'))
HEIGHT = 1.86; ARM_DEG = 35.0; DISPLAY_TRIS = 92000; COLLISION_TRIS = 9000

from bl_ext.blender_org.mpfb.services.humanservice import HumanService
from bl_ext.blender_org.mpfb.services.targetservice import TargetService
from bl_ext.blender_org.mpfb.services.rigservice import RigService

bpy.ops.wm.read_factory_settings(use_empty=True)
report = {'task': 29, 'licence': {'addon_code': 'GPL-3.0-or-later (MPFB, extensions.blender.org)', 'assets': 'CC0 (MakeHuman system assets, only the base mesh/targets/rig weights used)'}}

# ---- 1. body: athletic, neutral-leaning, tall --------------------------------------------------
macro = TargetService.get_default_macro_info_dict()
macro.update(gender=0.80, age=0.5, muscle=0.90, weight=0.58, proportions=0.55, height=0.64)
human = HumanService.create_human(mask_helpers=True, detailed_helpers=False, extra_vertex_groups=True, feet_on_ground=True, scale=0.1, macro_detail_dict=macro)
human.name = 'Mannequin'
print('GROUPS', sorted(g.name for g in human.vertex_groups)[:80])
TargetService.bake_targets(human)
for m in list(human.modifiers):
    if m.type == 'MASK':
        bpy.context.view_layer.objects.active = human; bpy.ops.object.modifier_apply(modifier=m.name)
print('AFTER BAKE', len(human.data.vertices), len(human.data.polygons), 'shapekeys', human.data.shape_keys)
if human.data.shape_keys: human.shape_key_clear()

# ---- 2. rig + A-pose ----------------------------------------------------------------------------
eg = human.vertex_groups.get('ears')
ear_idx = {v.index for v in human.data.vertices if eg and any(g.group == eg.index and g.weight > 0.01 for g in v.groups)}
print('ear verts', len(ear_idx))
def group_idx(name):
    g = human.vertex_groups.get(name)
    return {v.index for v in human.data.vertices if g and any(x.group == g.index and x.weight > 0.01 for x in v.groups)}
neutral_idx = group_idx('genitals') | group_idx('nipple') | group_idx('nippleTip')   # a mannequin is anatomically neutral
print('neutral patch verts', len(neutral_idx))
arm = HumanService.add_builtin_rig(human, 'default')
bpy.context.view_layer.update()
print('BONES', [b.name for b in arm.pose.bones if 'arm' in b.name or 'shoulder' in b.name or 'clavicle' in b.name][:30])
down = Vector((0, 0, -1))
def bone_dir(pb):
    return ((arm.matrix_world @ pb.tail) - (arm.matrix_world @ pb.head)).normalized()
angles = {}
bpy.context.view_layer.objects.active = arm
bpy.ops.object.mode_set(mode='POSE')
for side, sx in (('L', 1), ('R', -1)):
    ub = arm.pose.bones['upperarm01.' + side]
    # outward = body-left/right in world x; character faces -Y so MPFB L is +X? decide from the bone's own head position
    out = 1 if (arm.matrix_world @ ub.head).x > 0 else -1
    target = Vector((out * math.sin(math.radians(ARM_DEG)), 0, -math.cos(math.radians(ARM_DEG))))
    cur = bone_dir(ub)
    q = cur.rotation_difference(target).to_matrix().to_4x4()
    loc = ub.matrix.translation.copy()
    wm = arm.matrix_world
    new_world = q @ (wm @ ub.matrix)
    new_world.translation = wm @ ub.head
    ub.matrix = wm.inverted() @ new_world
    bpy.context.view_layer.update()
    angles[side] = math.degrees(bone_dir(ub).angle(down))
    # relax the elbow slightly so hands do not look rigid, keep forearm in the same plane
bpy.ops.object.mode_set(mode='OBJECT')
report['arm_angle_deg_left'], report['arm_angle_deg_right'] = angles['L'], angles['R']
print('ARM ANGLES', angles)

bpy.context.view_layer.objects.active = human
for m in human.modifiers:
    if m.type == 'ARMATURE':
        bpy.ops.object.modifier_apply(modifier=m.name); break
bpy.data.objects.remove(arm, do_unlink=True)
for g in list(human.vertex_groups): human.vertex_groups.remove(g)

# ---- 3. orientation: feet on z=0, front = -Y ----------------------------------------------------
me = human.data
zs = [v.co.z for v in me.vertices]; zmin, zmax = min(zs), max(zs)
# toes point to the front: the foot verts (lowest 6 cm) extend further in the facing direction than the heel
low = [v.co for v in me.vertices if v.co.z < zmin + 0.06]
cy = sum(v.y for v in low) / len(low)
fy = min(v.y for v in low); by = max(v.y for v in low)
toe_dir = -1 if abs(fy - cy) > abs(by - cy) else 1
report['toe_dir_heuristic'] = toe_dir   # heuristic is unreliable (render showed the back); MPFB basemesh already faces -Y, so no flip
print('toe dir', toe_dir, 'Z range', zmin, zmax)

# ---- 4. faceless head (Taubin smoothing, weighted to the head only) ----------------------------
bm = bmesh.new(); bm.from_mesh(me); bm.verts.ensure_lookup_table()
open_before = sum(1 for e in bm.edges if e.is_boundary)
bmesh.ops.holes_fill(bm, edges=[e for e in bm.edges if e.is_boundary], sides=64)   # eye / mouth openings of the basemesh
bm.verts.ensure_lookup_table(); bm.edges.ensure_lookup_table()
report['boundary_edges_before_fill'] = open_before; report['boundary_edges_after_fill'] = sum(1 for e in bm.edges if e.is_boundary)
print('holes: boundary edges', open_before, '->', report['boundary_edges_after_fill'])
npatch = set(neutral_idx)
for _ in range(3):
    npatch |= {e.other_vert(bm.verts[i]).index for i in npatch for e in bm.verts[i].link_edges}
for _ in range(80):
    new = {i: bm.verts[i].co + (sum((e.other_vert(bm.verts[i]).co for e in bm.verts[i].link_edges), Vector()) / len(bm.verts[i].link_edges) - bm.verts[i].co) * 0.5 for i in npatch}
    for i, c in new.items(): bm.verts[i].co = c
zs = np.array([v.co.z for v in bm.verts]); H0 = zs.max() - zs.min(); z0 = zs.min()
neck_z = z0 + 0.865 * H0   # below the chin
print('H0', H0, 'neck_z', neck_z)
w = {}
for v in bm.verts:
    t = (v.co.z - (neck_z - 0.01)) / 0.03
    if t > 0: w[v.index] = min(1.0, t)
head = [bm.verts[i] for i in w]
print('head verts', len(head))
# face-band roughness = largest distance of a vertex from the mean of its neighbours (eyes, nose, lips, brows read as large values).
# Measured on the same vertices before and after, so it is independent of mesh density.
_hz = [v.co.z for v in head if w[v.index] >= 1.0]; _zl, _zh = min(_hz), max(_hz)
_yc = (max(v.co.y for v in head) + min(v.co.y for v in head)) / 2
band = [v.index for v in head if w[v.index] >= 1.0 and _zl + 0.30 * (_zh - _zl) < v.co.z < _zl + 0.80 * (_zh - _zl) and v.co.y < _yc]
def face_roughness_mm():
    r = 0.0
    for i in band:
        v = bm.verts[i]; nb = [e.other_vert(v).co for e in v.link_edges]
        r = max(r, (v.co - sum(nb, Vector()) / len(nb)).length)
    return r * 1000
report['face_roughness_mm_before'] = face_roughness_mm()
def relax(lam):
    new = {}
    for v in head:
        nb = [e.other_vert(v).co for e in v.link_edges]
        avg = sum(nb, Vector()) / len(nb)
        new[v.index] = v.co + (avg - v.co) * lam * w[v.index]
    for i, c in new.items(): bm.verts[i].co = c
for _ in range(60):
    relax(0.55); relax(-0.58)
# face: Taubin keeps low-frequency features (brow, nose, lips), so melt the front of the head with plain Laplacian,
# masked to the front hemisphere (-Y) and faded at the neck / skull top; Taubin afterwards blends the seam.
hz_ = [v.co for v in head]
yc = (max(c.y for c in hz_) + min(c.y for c in hz_)) / 2
ztop = max(c.z for c in hz_)
fm = {}
for v in head:
    f = min(1.0, max(0.0, (yc - v.co.y) / 0.02 + 0.5)) * w[v.index]
    f *= min(1.0, max(0.0, (ztop - 0.045 - v.co.z) / -0.01 + 1.0)) if v.co.z > ztop - 0.045 else 1.0
    if f > 0: fm[v.index] = f
for _ in range(220):
    new = {}
    for i, f in fm.items():
        v = bm.verts[i]; nb = [e.other_vert(v).co for e in v.link_edges]
        new[i] = v.co + (sum(nb, Vector()) / len(nb) - v.co) * 0.5 * f
    for i, c in new.items(): bm.verts[i].co = c
# project the whole front of the head and the ear patch onto a fitted ellipsoid skull: nose, mouth opening, eye holes and
# ears cannot survive that. Radii come from the parts that are already smooth (back of skull, forehead plane, non-ear width).
patch = set(ear_idx)
for _ in range(2):
    patch |= {e.other_vert(bm.verts[i]).index for i in patch for e in bm.verts[i].link_edges}
hv = [v for v in head if w[v.index] >= 1.0]
ztop = max(v.co.z for v in hv); zchin = min(v.co.z for v in hv)
nonear = [v for v in hv if v.index not in patch and v.co.z > zchin + 0.35 * (ztop - zchin)]
xc = (max(v.co.x for v in nonear) + min(v.co.x for v in nonear)) / 2; rx = (max(v.co.x for v in nonear) - min(v.co.x for v in nonear)) / 2
yb = max(v.co.y for v in nonear)
yf = min(v.co.y for v in hv if v.co.z > ztop - 0.07)            # forehead plane (above the brow)
yc2 = (yb + yf) / 2; ry = (yb - yf) / 2
zc = (ztop + zchin) / 2 + 0.01; rz = (ztop - zchin) / 2 + 0.01
print('ellipsoid', (xc, yc2, zc), (rx, ry, rz))
# review fix (attempt 2): the whole head (face, sides, ears, skull) becomes one clean ovoid, like a display mannequin.
# Weight 1 from just below the chin up; fades into the neck over 3 cm so jaw/chin flows into the neck column.
RZ_LO = zc - (neck_z - 0.04)
def _ss(t): t = min(1.0, max(0.0, t)); return t * t * (3 - 2 * t)
ovoid = {}
for v in head:
    f = _ss((v.co.z - (neck_z - 0.05)) / 0.04)
    if f <= 0: continue
    rzv = rz if v.co.z >= zc else RZ_LO      # lower half is longer: the egg tapers into the neck instead of ending in a pole above it
    d = Vector(((v.co.x - xc) / rx, (v.co.y - yc2) / ry, (v.co.z - zc) / rzv))
    if d.length < 1e-6: continue
    p = Vector((xc + d.x / d.length * rx, yc2 + d.y / d.length * ry, zc + d.z / d.length * rzv))
    ovoid[v.index] = f
    v.co = v.co.lerp(p, f)
patch = set(ovoid)   # the final Laplacian below runs over the whole ovoid region
for _ in range(80):   # chrome amplifies sub-millimetre ripples (lash / lip rings): finish with plain Laplacian on the face + ear patch
    new = {}
    for i in set(fm) | patch:
        v = bm.verts[i]; nb = [e.other_vert(v).co for e in v.link_edges]
        new[i] = v.co + (sum(nb, Vector()) / len(nb) - v.co) * 0.5 * min(1.0, w.get(i, 0.0))
    for i, c in new.items(): bm.verts[i].co = c
for _ in range(30):
    relax(0.5); relax(-0.53)
# faceless proof: how far do front-of-head vertices (face + ears) still sit from the fitted skull ellipsoid? (eyes/nose/lips were 1-3 cm)
report['face_roughness_mm_after'] = face_roughness_mm()
report['face_roughness_reduction'] = 1.0 - report['face_roughness_mm_after'] / report['face_roughness_mm_before']
# feet: soften individual toes (they alias into noise on a mirror surface)
feet = [v for v in bm.verts if v.co.z < z0 + 0.075 * H0]
for _ in range(25):
    new = {v.index: v.co + (sum((e.other_vert(v).co for e in v.link_edges), Vector()) / len(v.link_edges) - v.co) * 0.5 * min(1.0, (z0 + 0.075 * H0 - v.co.z) / (0.02 * H0) + 0.0) for v in feet}
    for i, c in new.items(): bm.verts[i].co = c
# ears: a faceless figure has none; plain (shrinking) Laplacian on the ear patch plus its 2-ring melts them into the skull
patch = set(ear_idx)
for _ in range(2):
    patch |= {e.other_vert(bm.verts[i]).index for i in patch for e in bm.verts[i].link_edges}
for _ in range(40):
    new = {i: bm.verts[i].co + (sum((e.other_vert(bm.verts[i]).co for e in bm.verts[i].link_edges), Vector()) / len(bm.verts[i].link_edges) - bm.verts[i].co) * 0.5 for i in patch}
    for i, c in new.items(): bm.verts[i].co = c
# measure residual relief: max distance of a head vertex from the mean of its neighbours
rel = 0.0
for v in head:
    if w[v.index] < 1: continue
    nb = [e.other_vert(v).co for e in v.link_edges]
    rel = max(rel, (v.co - sum(nb, Vector()) / len(nb)).length)
bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])   # holes_fill n-gons can come out flipped = black pits on chrome
bm.to_mesh(me); bm.free()
report['head_relief_mm_basemesh'] = rel * 1000

# ---- 5. scale to height, subdivide, decimate to budget -----------------------------------------
bpy.context.view_layer.objects.active = human; human.select_set(True)
dims = human.dimensions
s = HEIGHT / dims.z
human.scale = (s, s, s); bpy.ops.object.transform_apply(scale=True)
bb = [human.matrix_world @ Vector(c) for c in human.bound_box]
human.location = (-(min(c.x for c in bb) + max(c.x for c in bb)) / 2, -(min(c.y for c in bb) + max(c.y for c in bb)) / 2, -min(c.z for c in bb))
bpy.ops.object.transform_apply(location=True)
sub = human.modifiers.new('sub', 'SUBSURF'); sub.levels = 1; sub.render_levels = 1; sub.uv_smooth = 'PRESERVE_BOUNDARIES'
bpy.ops.object.modifier_apply(modifier='sub')
tris = sum(len(p.vertices) - 2 for p in human.data.polygons)
print('after subd tris', tris)
dec = human.modifiers.new('dec', 'DECIMATE'); dec.decimate_type = 'COLLAPSE'; dec.ratio = min(1.0, DISPLAY_TRIS / tris); dec.use_collapse_triangulate = True
bpy.ops.object.modifier_apply(modifier='dec')
for p in human.data.polygons: p.use_smooth = True
s2 = HEIGHT / human.dimensions.z   # subsurf shrinks crown and toes by ~1%: restore exact height, feet back on z=0
human.scale = (s2, s2, s2); bpy.ops.object.transform_apply(scale=True)
human.location.z = -min((human.matrix_world @ v.co).z for v in human.data.vertices); bpy.ops.object.transform_apply(location=True)
tris = sum(len(p.vertices) - 2 for p in human.data.polygons)
report.update(display_tris=tris, height_m=human.dimensions.z, dimensions_m=list(human.dimensions))
print('display tris', tris, 'dims', human.dimensions)

# head relief re-measured on the final mesh (metres -> mm), head verts only (above neck_z scaled)
bm = bmesh.new(); bm.from_mesh(human.data); bm.verts.ensure_lookup_table()
hz = HEIGHT * 0.88; rel = 0.0
for v in bm.verts:
    if v.co.z < hz or not v.link_edges: continue
    nb = [e.other_vert(v).co for e in v.link_edges]
    rel = max(rel, (v.co - sum(nb, Vector()) / len(nb)).length)
bm.free()
report['head_relief_mm'] = rel * 1000

# ---- 6. chrome: metalness 1, roughness .05 + smudge map (G channel = roughness) -----------------
N = 1024; rng = np.random.default_rng(29)
def fbm(n, octaves):
    out = np.zeros((n, n))
    for o in range(octaves):
        k = 4 * 2 ** o; g = rng.random((k, k));
        up = np.kron(g, np.ones((n // k, n // k)))
        # cheap smooth upsample: blur by repeated box average
        for _ in range(2):
            up = (up + np.roll(up, 1, 0) + np.roll(up, -1, 0) + np.roll(up, 1, 1) + np.roll(up, -1, 1)) / 5
        out += up / 2 ** o
    return out / out.max()
smear = fbm(N, 5)
smear = np.clip((smear - 0.55) * 3.0, 0, 1)                       # sparse fingerprint-like patches
fine = fbm(N, 3) * 0.25
rough = 0.045 + 0.10 * smear + 0.015 * fine                      # base .045 (research .05) up to ~.16 in smudges
img = np.zeros((N, N, 4), dtype=np.float32)
img[..., 0] = 1.0; img[..., 1] = rough; img[..., 2] = 1.0; img[..., 3] = 1.0   # R=AO, G=roughness, B=metal
png = os.path.join(OUT, 'mannequin_smudge.png')
bi = bpy.data.images.new('smudge_orm', N, N, alpha=False, float_buffer=False)
bi.colorspace_settings.name = 'Non-Color'
bi.pixels.foreach_set(img.reshape(-1)); bi.filepath_raw = png; bi.file_format = 'PNG'; bi.save(); bi.pack()
report['smudge_roughness_range'] = [float(rough.min()), float(rough.max())]

mat = bpy.data.materials.new('chrome_mannequin'); mat.use_nodes = True
nt = mat.node_tree; bsdf = nt.nodes['Principled BSDF']
tex = nt.nodes.new('ShaderNodeTexImage'); tex.image = bi; tex.interpolation = 'Cubic'
sep = nt.nodes.new('ShaderNodeSeparateColor')
nt.links.new(tex.outputs['Color'], sep.inputs['Color'])
nt.links.new(sep.outputs['Green'], bsdf.inputs['Roughness'])
nt.links.new(sep.outputs['Blue'], bsdf.inputs['Metallic'])
bsdf.inputs['Base Color'].default_value = (0.92, 0.93, 0.95, 1.0)
human.data.materials.clear(); human.data.materials.append(mat)
if not human.data.uv_layers: print('WARNING no UVs')
report['uv_layers'] = len(human.data.uv_layers)

bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, 'mannequin.blend'), copy=True)
bpy.ops.export_scene.gltf(filepath=os.path.join(A3D, 'mannequin.glb'), export_format='GLB', use_selection=True,
                          export_image_format='JPEG', export_jpeg_quality=88, export_apply=False, export_yup=True)

# ---- 7. collision version (cloth sims): low-poly, no UV/material ---------------------------------
col = human.copy(); col.data = human.data.copy(); col.name = 'Mannequin_collision'
bpy.context.collection.objects.link(col)
col.data.materials.clear()
while col.data.uv_layers: col.data.uv_layers.remove(col.data.uv_layers[0])
bpy.ops.object.select_all(action='DESELECT'); col.select_set(True); bpy.context.view_layer.objects.active = col
d2 = col.modifiers.new('dec', 'DECIMATE'); d2.decimate_type = 'COLLAPSE'; d2.ratio = COLLISION_TRIS / report['display_tris']; d2.use_collapse_triangulate = True
bpy.ops.object.modifier_apply(modifier='dec')
ctris = sum(len(p.vertices) - 2 for p in col.data.polygons)
report.update(collision_tris=ctris)
bpy.data.objects.remove(human, do_unlink=True)
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, 'mannequin_collision.blend'), copy=True)
bpy.ops.export_scene.gltf(filepath=os.path.join(A3D, 'mannequin_collision.glb'), export_format='GLB', use_selection=True, export_yup=True)

for f in ('mannequin.glb', 'mannequin_collision.glb'):
    report[f + '_bytes'] = os.path.getsize(os.path.join(A3D, f))
json.dump(report, open(os.path.join(OUT, 'mannequin_report.json'), 'w'), indent=2)
print('REPORT', json.dumps(report))
