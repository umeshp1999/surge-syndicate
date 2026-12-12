# SURGE warehouse crowd library (task 48 sendback): posed human figures from the MPFB basemesh (add-on GPL-3.0, assets CC0).
#   python website/_render/blender.py -b -P crowd_mpfb.py -- --out out/warehouse/crowd_lib.blend [--preview out/warehouse/crowd_preview.png]
# Writes N decimated meshes fig_00.. into the .blend (feet on z=0, facing -Y, metres). warehouse.py appends and instances them.
# Bodies vary in sex, height, weight and muscle; each gets a pose (arms up, nod, phone, phone-down, dance, one arm up,
# hands in pockets, cheer), a loose-clothing inflate (hoodie/cargo) and a hair/hood mass, then is decimated to ~3k tris.
import bpy, bmesh, sys, os, math, random, json
import numpy as np
from mathutils import Vector, Matrix

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
def arg(n, d=None): return argv[argv.index(n) + 1] if n in argv else d
OUT = os.path.abspath(arg('--out', 'out/warehouse/crowd_lib.blend'))
PREVIEW = arg('--preview')
NFIG = int(arg('--n', '12'))
TARGET_TRIS = int(arg('--tris', '3200'))
random.seed(481)

from bl_ext.blender_org.mpfb.services.humanservice import HumanService
from bl_ext.blender_org.mpfb.services.targetservice import TargetService

def unit(v): return Vector(v).normalized()
# pose specs: bone -> (dir_for_L_side) ; R side mirrors x. Directions are world: +X = figure's left, -Y = front, +Z = up.
# Applied in list order (parents first).
POSES = {
    'arms_up':   [('spine01', (0, -0.08, 1), None), ('head', (0, -0.38, 0.92), None),
                  ('upperarm01', (0.34, -0.12, 0.93), 'm'), ('lowerarm01', (0.14, -0.2, 0.97), 'm')],
    'one_up':    [('head', (0.1, -0.3, 0.95), None), ('upperarm01', (0.30, -0.1, 0.95), 'L'), ('lowerarm01', (0.1, -0.2, 0.98), 'L'),
                  ('upperarm01', (-0.12, -0.05, -1), 'R'), ('lowerarm01', (-0.22, -0.55, -0.8), 'R')],
    'nod':       [('spine01', (0, -0.18, 0.98), None), ('head', (0, -0.55, 0.83), None),
                  ('upperarm01', (0.12, -0.05, -1), 'm'), ('lowerarm01', (0.08, -0.25, -0.96), 'm'),
                  ('upperleg01', (0.2, -0.12, -0.97), 'L')],
    'phone':     [('head', (0, -0.45, 0.89), None), ('upperarm01', (0.1, -0.05, -1), 'L'), ('lowerarm01', (0.08, -0.3, -0.95), 'L'),
                  ('upperarm01', (-0.2, -0.3, -0.93), 'R'), ('lowerarm01', (0.1, -0.88, 0.46), 'R')],
    'phone_down':[('spine01', (0, -0.14, 0.99), None), ('head', (0, -0.62, 0.78), None),
                  ('upperarm01', (0.12, -0.18, -0.98), 'm'), ('lowerarm01', (-0.3, -0.82, -0.48), 'm')],
    'dance':     [('spine01', (0.1, -0.1, 0.99), None), ('head', (-0.1, -0.2, 0.97), None),
                  ('upperarm01', (0.78, -0.25, 0.4), 'm'), ('lowerarm01', (0.28, -0.35, 0.89), 'm'),
                  ('upperleg01', (0.18, -0.38, -0.9), 'L'), ('lowerleg01', (0.12, 0.2, -0.97), 'L'),
                  ('upperleg01', (-0.1, 0.05, -1), 'R')],
    'pockets':   [('head', (0, -0.15, 0.99), None), ('upperarm01', (0.05, 0.1, -1), 'm'), ('lowerarm01', (-0.25, -0.2, -0.95), 'm')],
    'cheer':     [('spine01', (0.05, 0.08, 1), None), ('head', (0, -0.5, 0.86), None),
                  ('upperarm01', (0.55, -0.1, 0.83), 'L'), ('lowerarm01', (0.5, -0.15, 0.85), 'L'),
                  ('upperarm01', (-0.7, -0.2, 0.2), 'R'), ('lowerarm01', (-0.3, -0.5, 0.8), 'R')],
}
ORDER = ['arms_up', 'nod', 'phone', 'dance', 'phone_down', 'one_up', 'pockets', 'cheer', 'nod', 'arms_up', 'dance', 'phone_down']

def build_one(i, pose_name):
    bpy.ops.object.select_all(action='DESELECT')
    macro = TargetService.get_default_macro_info_dict()
    female = i % 3 == 1
    macro.update(gender=random.uniform(0.0, 0.25) if female else random.uniform(0.75, 1.0), age=random.uniform(0.42, 0.6),
                 muscle=random.uniform(0.35, 0.8), weight=random.uniform(0.35, 0.65), proportions=random.uniform(0.4, 0.7),
                 height=random.uniform(0.4, 0.7))
    h = HumanService.create_human(mask_helpers=True, detailed_helpers=False, extra_vertex_groups=False, feet_on_ground=True, scale=0.1, macro_detail_dict=macro)
    h.name = f'fig_src_{i:02d}'
    TargetService.bake_targets(h)
    for m in list(h.modifiers):
        if m.type == 'MASK':
            bpy.context.view_layer.objects.active = h; bpy.ops.object.modifier_apply(modifier=m.name)
    if h.data.shape_keys: h.shape_key_clear()
    arm = HumanService.add_builtin_rig(h, 'default'); bpy.context.view_layer.update()
    wm = arm.matrix_world
    # bone tails in the MPFB default rig are unreliable (e.g. lowerarm01.tail is 0.76 m away), so the CURRENT limb direction is
    # measured from the deformed mesh (vertex-group centroids) and the bone is rotated about its own head to reach the target.
    vgi = {g.name: g.index for g in h.vertex_groups}
    member = {}
    def members(name):
        if name not in member:
            gi = vgi.get(name)
            member[name] = np.array([v.index for v in h.data.vertices if gi is not None and any(x.group == gi and x.weight > 0.5 for x in v.groups)], dtype=int)
        return member[name]
    def cen(names):
        dg = bpy.context.evaluated_depsgraph_get(); ev = h.evaluated_get(dg); me_ = ev.to_mesh()
        co = np.empty(len(me_.vertices) * 3, dtype=np.float32); me_.vertices.foreach_get('co', co); ev.to_mesh_clear()
        co = co.reshape(-1, 3); idx = np.concatenate([members(n) for n in names])
        return Vector(co[idx].mean(axis=0).tolist())
    PIV = {'upperarm01': ('upperarm01.{s}',), 'lowerarm01': ('lowerarm01.{s}',), 'upperleg01': ('upperleg01.{s}',),
           'lowerleg01': ('lowerleg01.{s}',), 'spine01': ('spine02',), 'head': ('neck03',)}
    NOHEAD = True   # head-bone pivots are unreliable in this rig: the head is tilted on the mesh below instead
    SEG = {   # bone -> (proximal groups, distal groups) used to measure its current direction; {s} = side suffix
        'upperarm01': (('upperarm01.{s}', 'upperarm02.{s}'), ('lowerarm01.{s}', 'lowerarm02.{s}')),
        'lowerarm01': (('lowerarm01.{s}', 'lowerarm02.{s}'), ('wrist.{s}',)),
        'upperleg01': (('upperleg01.{s}', 'upperleg02.{s}'), ('lowerleg01.{s}', 'lowerleg02.{s}')),
        'lowerleg01': (('lowerleg01.{s}', 'lowerleg02.{s}'), ('foot.{s}',)),
        'spine01': (('spine02',), ('neck01', 'neck02')),
        'head': (('neck02',), ('head',)),
    }
    bpy.context.view_layer.objects.active = arm; bpy.ops.object.mode_set(mode='POSE')
    jit = lambda v: unit(Vector(v) + Vector((random.uniform(-.06, .06), random.uniform(-.06, .06), random.uniform(-.05, .05))))
    for bone, d, side in POSES[pose_name]:
        sides = [('L', 1)] if side == 'L' else [('R', -1)] if side == 'R' else [('L', 1), ('R', -1)] if side == 'm' else [(None, 1)]
        for sfx, sgn in sides:
            pb = arm.pose.bones.get(bone + ('.' + sfx if sfx else ''))
            if pb is None or bone not in SEG or (NOHEAD and bone == 'head'): continue
            dd = jit((d[0] * sgn if side == 'm' else d[0], d[1], d[2]))
            prox, dist = SEG[bone]
            cur = (cen([n.format(s=sfx) for n in dist]) - cen([n.format(s=sfx) for n in prox])).normalized()
            q = cur.rotation_difference(dd).to_matrix()
            j = cen([n.format(s=sfx) for n in PIV[bone]])      # joint in mesh space (= armature space for deformation)
            R = q.to_4x4(); pb.matrix = Matrix.Translation(j) @ R @ Matrix.Translation(-j) @ pb.matrix; bpy.context.view_layer.update()
    bpy.ops.object.mode_set(mode='OBJECT')
    bpy.context.view_layer.objects.active = h
    for m in h.modifiers:
        if m.type == 'ARMATURE': bpy.ops.object.modifier_apply(modifier=m.name); break
    # vertex-group sets for clothing inflate + head location, then drop rig and groups
    def gidx(prefixes):
        gs = {g.index for g in h.vertex_groups if any(g.name.startswith(p) for p in prefixes)}
        return {v.index for v in h.data.vertices if any(x.group in gs and x.weight > 0.35 for x in v.groups)}
    torso = gidx(('spine', 'breast', 'clavicle', 'shoulder')); arms = gidx(('upperarm', 'lowerarm', 'wrist'))
    legs = gidx(('upperleg', 'lowerleg', 'pelvis')); head = gidx(('head', 'neck03', 'jaw', 'eye', 'special', 'oris', 'levator', 'temporalis', 'oculi', 'orbic', 'risorius'))
    bpy.data.objects.remove(arm, do_unlink=True)
    for g in list(h.vertex_groups): h.vertex_groups.remove(g)
    me = h.data; bm = bmesh.new(); bm.from_mesh(me); bm.verts.ensure_lookup_table(); bm.normal_update()
    infl_t = random.uniform(0.022, 0.045) if not female else random.uniform(0.014, 0.03)
    for v in bm.verts:
        if v.index in head: continue
        k = infl_t if v.index in torso else 0.016 if v.index in arms else 0.026 if v.index in legs else 0.0
        v.co += v.normal * k
    # head tilt (nod / look up / look down) about the neck base, applied to the head vertices
    hd = [d for b, d, sd in POSES[pose_name] if b == 'head']
    if hd and head:
        d = Vector(hd[0]); pitch = math.atan2(-d.y, d.z) * random.uniform(0.8, 1.1); yaw = random.uniform(-0.5, 0.5)
        pts = [bm.verts[j].co for j in head]; piv = Vector((sum(p.x for p in pts) / len(pts), sum(p.y for p in pts) / len(pts), min(p.z for p in pts) + 0.03))
        Rm = Matrix.Rotation(yaw, 3, 'Z') @ Matrix.Rotation(pitch, 3, 'X')
        for j in head: bm.verts[j].co = piv + Rm @ (bm.verts[j].co - piv)
    # hair / hood mass over the cranium
    hv = [bm.verts[j].co.copy() for j in head]
    if hv:
        c = sum(hv, Vector()) / len(hv); top = max(v.z for v in hv); r = (top - min(v.z for v in hv)) * 0.5
        hood = random.random() < 0.4
        sc = Matrix.Translation((c.x, c.y + 0.012, top - r * (0.8 if hood else 0.88))) @ Matrix.Diagonal((r * (1.0 if hood else 0.86), r * (1.05 if hood else 0.9), r * (1.0 if hood else 0.84), 1))
        bmesh.ops.create_icosphere(bm, subdivisions=2, radius=1.0, matrix=sc)
        if female and not hood:   # longer hair down the back of the neck
            bmesh.ops.create_icosphere(bm, subdivisions=2, radius=1.0, matrix=Matrix.Translation((c.x, c.y + r * 0.55, top - r * 2.2)) @ Matrix.Diagonal((r * 0.82, r * 0.5, r * 1.3, 1)))
    bm.to_mesh(me); bm.free()
    for p in me.polygons: p.use_smooth = True
    # normalise height: 1.60-1.88 m, feet on z=0, centred
    zs = [v.co.z for v in me.vertices]; hh = max(zs) - min(zs)
    th = random.uniform(1.58, 1.74) if female else random.uniform(1.68, 1.9)
    s = th / hh
    me.transform(Matrix.Diagonal((s, s, s, 1)))
    zs = [v.co.z for v in me.vertices]; xs = [v.co.x for v in me.vertices]; ys = [v.co.y for v in me.vertices]
    me.transform(Matrix.Translation((-(max(xs) + min(xs)) / 2 * 0, -sum(ys) / len(ys), -min(zs))))
    # decimate
    tris = sum(len(p.vertices) - 2 for p in me.polygons)
    mod = h.modifiers.new('dec', 'DECIMATE'); mod.ratio = min(1.0, TARGET_TRIS / tris)
    bpy.ops.object.modifier_apply(modifier=mod.name)
    tri = h.modifiers.new('tri', 'TRIANGULATE'); bpy.ops.object.modifier_apply(modifier=tri.name)
    h.name = f'fig_{i:02d}'; me.name = f'fig_{i:02d}'
    return h, dict(pose=pose_name, female=female, height=round(th, 2), hood=bool(hv and hood), tris=len(me.polygons), src_tris=tris)

bpy.ops.wm.read_factory_settings(use_empty=True)
info = []
for i in range(NFIG):
    o, d = build_one(i, ORDER[i % len(ORDER)]); info.append(d); print('FIG', i, d)
    o.location = ((i % 6) * 1.2 - 3.0, -(i // 6) * 1.5, 0)   # contact-sheet layout; warehouse.py resets location
    if o.data.materials: pass
mat = bpy.data.materials.new('crowd_lib'); mat.diffuse_color = (0.01, 0.01, 0.012, 1)
for o in bpy.data.objects: o.data.materials.append(mat)
os.makedirs(os.path.dirname(OUT), exist_ok=True)
bpy.ops.wm.save_as_mainfile(filepath=OUT)
json.dump(info, open(os.path.splitext(OUT)[0] + '.json', 'w'), indent=1)
if PREVIEW:
    sc = bpy.context.scene; sc.render.engine = 'BLENDER_EEVEE'
    sc.render.resolution_x, sc.render.resolution_y = 1800, 700
    cam = bpy.data.objects.new('c', bpy.data.cameras.new('c')); sc.collection.objects.link(cam); sc.camera = cam
    cam.location = (0.6, -12, 1.5); cam.rotation_euler = (math.radians(90), 0, 0); cam.data.lens = 50
    for k, (loc, e) in enumerate((((3, -6, 4), 400), ((-4, 5, 3), 300))):
        L = bpy.data.lights.new(f'l{k}', 'AREA'); L.energy = e; L.size = 4
        lo = bpy.data.objects.new(f'l{k}', L); sc.collection.objects.link(lo); lo.location = loc
        lo.rotation_euler = (Vector((0, 0, 1)) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
    sc.world = bpy.data.worlds.new('w'); sc.world.use_nodes = True; sc.world.node_tree.nodes['Background'].inputs[0].default_value = (0.2, 0.2, 0.22, 1)
    mat.diffuse_color = (0.5, 0.5, 0.5, 1)
    sc.render.filepath = os.path.abspath(PREVIEW); bpy.ops.render.render(write_still=True)
