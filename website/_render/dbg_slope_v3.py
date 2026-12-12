# Print the garment's top silhouette (max z per x bin) and the shoulder slope angle. blender -b <blend> -P dbg_slope_v3.py
import bpy, math
T = bpy.data.objects['Tank']; vs = [T.matrix_world @ v.co for v in T.data.vertices]
top = {}
for v in vs:
    b = round(v.x / 0.02) * 0.02
    top[b] = max(top.get(b, -9), v.z)
xs = sorted(top)
print('SIL', [(round(x, 2), round(top[x], 3)) for x in xs])
def zat(x): return top[min(top, key=lambda k: abs(k - x))]
for a, b in ((0.14, 0.24), (-0.24, -0.14)):
    print('SLOPE', a, b, round(math.degrees(math.atan2(abs(zat(a) - zat(b)), abs(b - a))), 1))
print('WIDTH', round(min(v.x for v in vs), 3), round(max(v.x for v in vs), 3), 'Z', round(min(v.z for v in vs), 3), round(max(v.z for v in vs), 3))
