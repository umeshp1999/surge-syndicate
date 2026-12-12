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

# ---- 4. faceless head: cut the MPFB head off at the neck and bridge in a generated, perfectly smooth egg-shaped skull ----
# (review fix, attempt 2: smoothing / projecting the sculpted face leaves folded eye-socket and nostril geometry that
#  chrome exposes as pits. A display mannequin head has no nose, eyes, lips or ears, so we do not keep any of that mesh.)
bm = bmesh.new(); bm.from_mesh(me); bm.verts.ensure_lookup_table()
open_before = sum(1 for e in bm.edges if e.is_boundary)
bmesh.ops.holes_fill(bm, edges=[e for e in bm.edges if e.is_boundary], sides=64)
bm.verts.ensure_lookup_table(); bm.edges.ensure_lookup_table()
report['boundary_edges_before_fill'] = open_before; report['boundary_edges_after_fill'] = sum(1 for e in bm.edges if e.is_boundary)
npatch = set(neutral_idx)
for _ in range(3):
    npatch |= {e.other_vert(bm.verts[i]).index for i in npatch for e in bm.verts[i].link_edges}
for _ in range(80):
    new = {i: bm.verts[i].co + (sum((e.other_vert(bm.verts[i]).co for e in bm.verts[i].link_edges), Vector()) / len(bm.verts[i].link_edges) - bm.verts[i].co) * 0.5 for i in npatch}
    for i, c in new.items(): bm.verts[i].co = c
zs = np.array([v.co.z for v in bm.verts]); H0 = zs.max() - zs.min(); z0 = zs.min()
neck_z = z0 + 0.865 * H0   # just below the chin of the basemesh
# the real face band of the MPFB head, measured BEFORE removal, so the report can show how much relief the egg removes
head = [v for v in bm.verts if v.co.z > neck_z + 0.02]
_zl = min(v.co.z for v in head); _zh = max(v.co.z for v in head); _yc = (max(v.co.y for v in head) + min(v.co.y for v in head)) / 2
def _rough(verts):
    r = 0.0
    for v in verts:
        nb = [e.other_vert(v).co for e in v.link_edges]
        if nb: r = max(r, (v.co - sum(nb, Vector()) / len(nb)).length)
    return r * 1000
band_lo, band_hi = _zl + 0.30 * (_zh - _zl), _zl + 0.80 * (_zh - _zl)
report['face_roughness_mm_before'] = _rough([v for v in head if band_lo < v.co.z < band_hi and v.co.y < _yc])
# ellipsoid fit: width from the part of the skull that is not ears, depth from back of skull to forehead plane
ztop = _zh; zchin = _zl
patch = set(ear_idx)
for _ in range(2):
    patch |= {e.other_vert(bm.verts[i]).index for i in patch for e in bm.verts[i].link_edges}
nonear = [v for v in head if v.index not in patch and v.co.z > zchin + 0.35 * (ztop - zchin)]
xc = (max(v.co.x for v in nonear) + min(v.co.x for v in nonear)) / 2; rx = (max(v.co.x for v in nonear) - min(v.co.x for v in nonear)) / 2
yb = max(v.co.y for v in nonear)
ry = 0.98 * rx; yc2 = yb - ry   # display-mannequin egg: depth ~ breadth (the sculpted face / brow would push the depth fit forward)
zc = (ztop + zchin) / 2 + 0.01; rz = (ztop - zchin) / 2 + 0.01
print('ellipsoid', (xc, yc2, zc), (rx, ry, rz))
# neck cut: narrowest x-extent between the shoulder line and the chin
widths = []
for k in range(0, 16):
    zlo = neck_z - 0.13 + k * 0.01
    xs = [v.co.x for v in bm.verts if zlo <= v.co.z < zlo + 0.01]
    if xs: widths.append((max(xs) - min(xs), zlo))
print('NECK WIDTHS', [(round(w_ * 100, 1), round(z_, 3)) for w_, z_ in widths])
zcut = neck_z + 0.005   # the basemesh neck narrows monotonically up to the jaw (see NECK WIDTHS): cut just under the chin
report['neck_cut_z'] = zcut
dead = [f for f in bm.faces if all(v.co.z > zcut for v in f.verts)]
bmesh.ops.delete(bm, geom=dead, context='FACES')
bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context='VERTS')
bm.verts.ensure_lookup_table(); bm.edges.ensure_lookup_table()
# drop loose islands left by the cut (mouth interior etc.): keep only the largest connected piece
bm.faces.ensure_lookup_table(); bm.faces.index_update()
comp = {}; sizes = []
for f0 in bm.faces:
    if f0.index in comp: continue
    cid = len(sizes); stack = [f0]; n = 0
    while stack:
        f = stack.pop()
        if f.index in comp: continue
        comp[f.index] = cid; n += 1
        for e in f.edges: stack += [x for x in e.link_faces if x.index not in comp]
    sizes.append(n)
keep = sizes.index(max(sizes))
bmesh.ops.delete(bm, geom=[f for f in bm.faces if comp[f.index] != keep], context='FACES')
bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context='VERTS')
bm.verts.ensure_lookup_table(); bm.edges.ensure_lookup_table(); bm.faces.ensure_lookup_table()
print('islands', sizes)
neck_edges = [e for e in bm.edges if e.is_boundary]
# count boundary loops: must be exactly one (the neck)
seen = set(); loops = 0
for e in neck_edges:
    if e in seen: continue
    loops += 1; stack = [e]
    while stack:
        c = stack.pop()
        if c in seen: continue
        seen.add(c)
        for v in c.verts:
            stack += [x for x in v.link_edges if x.is_boundary and x not in seen]
report['neck_boundary_loops'] = loops
print('neck boundary loops', loops, 'edges', len(neck_edges))
# egg: UV sphere stretched to the fitted ellipsoid; the lower half is longer so it tapers into the neck
RING = 16; SEG = 96; VSEG = 64   # ~5 mm vertex spacing: coarse eggs read as faceted ripples on chrome
ring_u = -math.cos(math.pi * RING / VSEG)          # unit-z of the ring that becomes the neck seam
RZ_LO = (zc - (zcut + 0.012)) / -ring_u
res = bmesh.ops.create_uvsphere(bm, u_segments=SEG, v_segments=VSEG, radius=1.0)
egg = res['verts']
for v in egg:
    p = v.co.copy()
    rzv = rz if p.z >= 0 else RZ_LO
    v.co = Vector((xc + p.x * rx, yc2 + p.y * ry, zc + p.z * rzv))
uz = sorted({round(-math.cos(math.pi * j / VSEG), 5) for j in range(VSEG + 1)})
cutu = uz[RING]
low = [v for v in egg if (v.co.z - zc) / (rz if v.co.z >= zc else RZ_LO) < cutu - 1e-4]
bmesh.ops.delete(bm, geom=low, context='VERTS')
bm.verts.ensure_lookup_table(); bm.edges.ensure_lookup_table()
egg_edges = [e for e in bm.edges if e.is_boundary and e not in set(neck_edges)]
print('egg rim edges', len(egg_edges))
bmesh.ops.bridge_loops(bm, edges=neck_edges + egg_edges, use_pairs=False, use_cyclic=True, use_merge=False)
bm.verts.ensure_lookup_table(); bm.edges.ensure_lookup_table()
bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
# blend the seam: Laplacian over 7 cm around the join, fading out so the egg and the shoulders keep their shape
seam = {v.index: max(0.0, 1.0 - abs(v.co.z - (zcut + 0.01)) / 0.035) for v in bm.verts if abs(v.co.z - (zcut + 0.01)) < 0.035}
for _ in range(25):
    new = {i: bm.verts[i].co + (sum((e.other_vert(bm.verts[i]).co for e in bm.verts[i].link_edges), Vector()) / len(bm.verts[i].link_edges) - bm.verts[i].co) * 0.5 * f for i, f in seam.items()}
    for i, c in new.items(): bm.verts[i].co = c
bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
bm.verts.ensure_lookup_table()
# same face band, measured on the final egg verts (same quantity as 'before'): relief the face now has
eggv = [v for v in bm.verts if v.co.z > neck_z + 0.02]
report['face_roughness_mm_after'] = _rough([v for v in eggv if band_lo < v.co.z < band_hi and v.co.y < _yc])
report['face_roughness_reduction'] = 1.0 - report['face_roughness_mm_after'] / report['face_roughness_mm_before']
# feet: soften individual toes (they alias into noise on a mirror surface)
feet = [v for v in bm.verts if v.co.z < z0 + 0.075 * H0]
for _ in range(25):
    new = {v.index: v.co + (sum((e.other_vert(v).co for e in v.link_edges), Vector()) / len(v.link_edges) - v.co) * 0.5 * min(1.0, (z0 + 0.075 * H0 - v.co.z) / (0.02 * H0)) for v in feet if v.link_edges}
    for i, c in new.items(): bm.verts[i].co = c
bm.to_mesh(me); bm.free()
report['head_relief_mm_basemesh'] = 0.0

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
