# Build the avatar gear:  python website/_render/blender.py -b -P gear/build_gear.py -- [item ...]
#   out/<item>_fit.blend   item only, in the mannequin frame (-> GLB, for the fit builder)
#   out/<item>_show.blend  presentation arrangement (-> hero + turntable)
#   out/build_report.json  triangles, bbox, clearance to the skin
import bpy, sys, os, json
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import numpy as np
from mathutils import Vector
import gear_common as C
import items_head, items_torso, items_limbs

ITEMS = {'balaclava': items_head.balaclava, 'visor': items_head.visor, 'gloves': items_limbs.gloves, 'chest_rig': items_torso.chest_rig,
         'harness': items_torso.harness, 'boots': items_limbs.boots, 'earplug': items_head.pendant}


def stats(body, objs):
    lo = np.full(3, 9e9); hi = -lo; tris = 0; inside = 0; total = 0
    for o in objs:
        me = o.data; me.calc_loop_triangles(); tris += len(me.loop_triangles)
        for i, v in enumerate(me.vertices):
            p = o.matrix_world @ v.co
            lo = np.minimum(lo, p); hi = np.maximum(hi, p)
            loc, n, _, d = body.bvh.find_nearest(p)
            total += 1
            if (p - loc).dot(n) < -0.002:
                inside += 1
    return dict(tris=tris, objects=len(objs), bbox_min=[round(float(x), 4) for x in lo], bbox_max=[round(float(x), 4) for x in hi],
                size_mm=[round(float(x) * 1000, 1) for x in hi - lo], checked_verts=total, verts_under_skin_gt2mm=inside)


def save(objs, path):
    bpy.data.libraries.write(path, set(objs), fake_user=True)


names = (sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []) or list(ITEMS)
rp = os.path.join(C.OUT, 'build_report.json')
report = json.load(open(rp)) if os.path.exists(rp) else {}
for name in names:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    body = C.Body()
    item, show = ITEMS[name](body)
    bpy.context.view_layer.update()
    if name not in body.fit:   # gloves / boots are fitted inside their builder, before mirroring
        body.fit[name] = C.fit_to_skin(body, item)
    bpy.context.view_layer.update()
    report[name] = stats(body, item)
    report[name]['pushed_out'] = body.fit[name][0]
    save(item, os.path.join(C.OUT, name + '_fit.blend'))
    save(show, os.path.join(C.OUT, name + '_show.blend'))
    json.dump(report, open(rp, 'w'), indent=1)
    print('BUILT', name, json.dumps(report[name]))
