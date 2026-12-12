import bpy, sys, math, json
from mathutils import Vector, Matrix
bpy.ops.wm.open_mainfile(filepath=sys.argv[sys.argv.index('--') + 1])
ob = bpy.data.objects['ring_thorn']; R = Matrix.Rotation(math.radians(-14), 3, 'X')   # undo the display tilt
rs = []
for v in ob.data.vertices:
    p = R @ (ob.matrix_world @ v.co) * 1000
    if abs(p.y) < 2.0: rs.append(math.hypot(p.x, p.z))
rs.sort(); inner = rs[:max(1, len(rs) // 12)]
d = dict(inner_radius_min_mm=round(rs[0], 3), inner_radius_p5_mm=round(inner[len(inner) // 2], 3), inner_diameter_mm=round(2 * inner[len(inner) // 2], 2), sample_verts=len(rs))
print('RINGID', json.dumps(d))
