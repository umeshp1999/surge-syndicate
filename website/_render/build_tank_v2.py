# Tank v2 geometry pass: from tank_v2/tank_sim.blend -> smooth, hem fold, armhole raw-edge curl, rib neck band
# (merged into the SAME mesh, UVs in the atlas strip v .905-.995 so tank3d.js keeps loading one geometry),
# bake AO in atlas space, export GLB.
# python blender.py -b tank_v2/tank_sim.blend -P build_tank_v2.py -- <out_dir> [ao_size]
import bpy, bmesh, sys, os, math, json
from mathutils import Vector
argv = sys.argv[sys.argv.index('--') + 1:]
OUT = os.path.abspath(argv[0]); os.makedirs(OUT, exist_ok=True); AO = int(argv[1]) if len(argv) > 1 else 2048
scn = bpy.context.scene
for o in list(bpy.data.objects):
    if o.name != 'Tank': bpy.data.objects.remove(o)
T = bpy.data.objects['Tank']; T.modifiers.clear()
bpy.context.view_layer.objects.active = T; T.select_set(True)
sm = T.modifiers.new('sm', 'CORRECTIVE_SMOOTH'); sm.factor = 0.35; sm.iterations = 3; sm.use_only_smooth = True
bpy.ops.object.modifier_apply(modifier='sm')

SHX, SHZ, UAX, UAZ, HEM, NW = 0.265, -0.045, 0.31, -0.30, -0.72, 0.10
def bez(p0, p1, p2, p3, n):
    out = []
    for i in range(n + 1):
        t = i / n; u = 1 - t
        out.append(tuple(u**3 * a + 3 * u * u * t * b + 3 * u * t * t * c + t**3 * d for a, b, c, d in zip(p0, p1, p2, p3)))
    return out
ARM = bez((SHX, SHZ), (0.24, -0.12), (0.255, -0.25), (UAX, UAZ), 60)

bm = bmesh.new(); bm.from_mesh(T.data); bm.normal_update()
uv = bm.loops.layers.uv['UVMap']
def pat(v):
    """flat-pattern (|x|, z) of a vertex from its UV (inverse of sew_tank_v2 mapping); z = 0 at the neck point."""
    u, vv = v.link_loops[0][uv].uv
    x = abs(u * 2 * 0.72 - 0.36) if u < 0.5 else abs(1.44 * (1 - u) - 0.36)
    return x, vv * 0.8 - 0.74
def dist_arm(x, z): return min(math.hypot(x - a, z - b) for a, b in ARM)

# --- hem fold (thicker rolled hem) + armhole raw edge curl (displace along vertex normal) ---
n_hem = n_arm = 0
for v in bm.verts:
    x, z = pat(v)
    d_hem = z - HEM
    if d_hem < 0.035:
        t = 1 - max(0.0, d_hem) / 0.035; v.co += v.normal * 0.0028 * (t * t * (3 - 2 * t)); n_hem += 1
    if z < SHZ + 0.01 and z > UAZ - 0.02 and x > 0.2:
        d = dist_arm(x, z)
        if d < 0.014:
            t = 1 - d / 0.014; v.co += v.normal * 0.0042 * t * t; n_arm += 1
bm.normal_update()

# --- rib neck band: boundary loop around the neck (|x| < NW+.01, z > -0.1) ---
nb = [v for v in bm.verts if any(len(e.link_faces) == 1 for e in v.link_edges)]
loop_v = [v for v in nb if pat(v)[0] < NW + 0.012 and pat(v)[1] > -0.10]
S = set(loop_v)
start = loop_v[0]; order = [start]; prev = None; cur = start
while True:
    nxt = [e.other_vert(cur) for e in cur.link_edges if len(e.link_faces) == 1 and e.other_vert(cur) in S and e.other_vert(cur) is not prev]
    nxt = [n for n in nxt if n not in order[1:]] if len(order) > 1 else nxt
    if not nxt or nxt[0] is start: break
    prev, cur = cur, nxt[0]; order.append(cur)
    if len(order) > len(loop_v) + 2: break
print('NECK_LOOP', len(loop_v), 'ordered', len(order))
assert len(order) == len(loop_v), 'neck loop did not close'
P = [v.co.copy() for v in order]; N = [v.normal.copy() for v in order]
cen = sum(P, Vector()) / len(P)
# arc-length param for u
L = [0.0]
for i in range(1, len(P) + 1): L.append(L[-1] + (P[i % len(P)] - P[i - 1]).length)
tot = L[-1]
W_RIB, TH = 0.024, 0.0036           # collar height 24 mm, 7 mm thick band
ROWS = 5
def ring(i, t, side):
    r = Vector((P[i].x - cen.x, P[i].y - cen.y, 0)); r.normalize()
    d = (Vector((0, 0, 0.9)) - r * 0.30).normalized()     # rises and leans slightly inward, like a stand rib collar
    bulge = math.sin(math.pi * min(1, t * 1.0)) * 0.6 + 0.4
    o = P[i] + d * (W_RIB * t) + N[i] * (TH * side * bulge) - d * 0.0015
    return o
prof = [(k / (ROWS - 1), 1) for k in range(ROWS)] + [(k / (ROWS - 1), -1) for k in reversed(range(ROWS))]
verts = [[bm.verts.new(ring(i, t, s)) for (t, s) in prof] for i in range(len(P))]
faces = []
for i in range(len(P)):
    j = (i + 1) % len(P)
    for k in range(len(prof)):
        k2 = (k + 1) % len(prof)
        try: faces.append((bm.faces.new((verts[i][k], verts[j][k], verts[j][k2], verts[i][k2])), i, k))
        except ValueError: pass
bmesh.ops.recalc_face_normals(bm, faces=[f for f, _, _ in faces])
# UVs: u = arc length 0..1, v = 0.91..0.99 along the profile (rib ridges run across the band, repeat along u)
for f, i, k in faces:
    cors = [(i, k), (i + 1, k), (i + 1, (k + 1) % len(prof)), (i, (k + 1) % len(prof))]
    for lp, (ii, kk) in zip(f.loops, cors):
        lp[uv].uv = (L[ii] / tot, 0.91 + 0.08 * (min(kk, len(prof) - 1 - kk) / (ROWS - 1)))
bm.to_mesh(T.data); bm.free()
for p in T.data.polygons: p.use_smooth = True
print('HEM', n_hem, 'ARMHOLE', n_arm, 'RIB faces', len(faces), 'tris total', len(T.data.polygons))

# --- AO bake in atlas space ---
img = bpy.data.images.new('ao', AO, AO, alpha=False); img.generated_color = (1, 1, 1, 1)
mat = bpy.data.materials.new('bake'); mat.use_nodes = True; nt = mat.node_tree
tex = nt.nodes.new('ShaderNodeTexImage'); tex.image = img; nt.nodes.active = tex
T.data.materials.clear(); T.data.materials.append(mat)
scn.render.engine = 'CYCLES'; scn.cycles.samples = 128; scn.cycles.device = 'GPU'
try:
    pr = bpy.context.preferences.addons['cycles'].preferences; pr.compute_device_type = 'OPTIX'; pr.get_devices()
    for d in pr.devices: d.use = True
except Exception: pass
scn.world = bpy.data.worlds.new('w'); scn.render.bake.margin = 12
bpy.ops.object.bake(type='AO')
img.filepath_raw = os.path.join(OUT, 'ao.png'); img.file_format = 'PNG'; img.save()
T.data.materials.clear()
bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, 'tank.glb'), use_selection=True, export_materials='NONE',
                          export_normals=True, export_texcoords=True, export_apply=True, export_yup=True)
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, 'tank_built.blend'))
print('BUILT', len(T.data.vertices), 'verts', len(T.data.polygons), 'faces')
