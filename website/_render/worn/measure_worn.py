# Exact skin-through report (task 119): every vertex of every mesh of a worn GLB against the DISPLAY mannequin (BVH, face-normal sign).
# python website/_render/blender.py -b -P worn/measure_worn.py -- <out.json> <mannequin.glb> <worn1.glb> [worn2.glb ...]
import bpy, sys, os, json
from mathutils import Vector
from mathutils.bvhtree import BVHTree

argv = sys.argv[sys.argv.index('--') + 1:]
OUT = argv[0]; MAN = argv[1]; GLBS = argv[2:]
bpy.ops.wm.read_factory_settings(use_empty=True)


def load(p):
    before = set(bpy.data.objects); bpy.ops.import_scene.gltf(filepath=p)
    return [o for o in bpy.data.objects if o not in before and o.type == 'MESH']


bpy.context.view_layer.update()
mo = load(MAN)
verts, tris = [], []
for o in mo:
    base = len(verts); verts += [o.matrix_world @ v.co for v in o.data.vertices]
    o.data.calc_loop_triangles(); tris += [tuple(base + i for i in t.vertices) for t in o.data.loop_triangles]
bvh = BVHTree.FromPolygons(verts, tris)
rep = {}
for g in GLBS:
    objs = load(g)
    n = 0; inside2 = 0; inside0 = 0; worst = 0.0; depths = []; per = []
    for o in objs:
        no = 0; ni2 = 0; w = 0.0
        for v in o.data.vertices:
            p = o.matrix_world @ v.co
            loc, nrm, idx, d = bvh.find_nearest(p)
            sd = d if (p - loc).dot(nrm) >= 0 else -d
            no += 1
            if sd < 0: inside0 += 1
            if sd < -0.002: ni2 += 1; w = max(w, -sd)
            depths.append(sd)
        n += no; inside2 += ni2; worst = max(worst, w)
        per.append(dict(mesh=o.name, verts=no, under_2mm=ni2, worst_mm=round(w * 1000, 2)))
    depths.sort()
    rep[os.path.basename(g)] = dict(verts=n, under_skin_gt_2mm=inside2, under_skin_any=inside0, worst_under_skin_mm=round(worst * 1000, 2),
                                    min_signed_mm=round(depths[0] * 1000, 2), median_gap_mm=round(depths[len(depths) // 2] * 1000, 1), meshes=per)
    print('MEASURED', os.path.basename(g), json.dumps({k: v for k, v in rep[os.path.basename(g)].items() if k != 'meshes'}))
    for o in objs: bpy.data.objects.remove(o)
json.dump(rep, open(OUT, 'w'), indent=1)
