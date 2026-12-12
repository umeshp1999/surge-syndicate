import bpy
B = bpy.data.objects['Body']; me = B.data
print('BODY verts', len(me.vertices), 'faces', len(me.polygons), 'mods', [m.type for m in B.modifiers])
zs = [v.co.z for v in me.vertices]; xs = [v.co.x for v in me.vertices]; ys = [v.co.y for v in me.vertices]
print('BODY bbox x', round(min(xs), 3), round(max(xs), 3), 'y', round(min(ys), 3), round(max(ys), 3), 'z', round(min(zs), 3), round(max(zs), 3))
# top surface height at a few x positions along y=0
import bmesh
from mathutils import Vector
for x in (0.0, 0.05, 0.1, 0.15, 0.19, 0.235, 0.27):
    best = max((v.co.z for v in me.vertices if abs(v.co.x - x) < 0.012 and abs(v.co.y) < 0.03), default=None)
    print('top z at x', x, best)
T = bpy.data.objects['Tank']
print('TANK verts', len(T.data.vertices), 'mods', [m.type for m in T.modifiers])
