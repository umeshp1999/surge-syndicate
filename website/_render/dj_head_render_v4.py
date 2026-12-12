# Task 55 v2: chrome mannequin head (MPFB mesh from mannequin.blend, no stretch beyond a mild width) lit ONLY by a stage-derived HDR.
# python website/_render/blender.py -b -P dj_head_render_v2.py -- out.png env.hdr pitch yaw roll widen ortho_scale shift_x shift_z [spp]
import bpy, bmesh, sys, math, mathutils
a = sys.argv[sys.argv.index('--') + 1:]
out, envp = a[0], a[1]
pitch, yaw, roll, widen, oscale, shx, shz = [float(x) for x in a[2:9]]
spp = int(a[9]) if len(a) > 9 else 128
bpy.ops.wm.open_mainfile(filepath=r"C:\Users\User\Desktop\surge\website\_render\mannequin\mannequin.blend")
ob = bpy.data.objects['Mannequin']; me = ob.data
bm = bmesh.new(); bm.from_mesh(me)
bmesh.ops.delete(bm, geom=[v for v in bm.verts if v.co.z < 1.52 or (v.co.z < 1.62 and abs(v.co.x) > 0.085)], context='VERTS')   # head + neck only, no shoulders
def ss(a_, b_, x):
    t = min(1, max(0, (x - a_) / (b_ - a_))); return t * t * (3 - 2 * t)
for v in bm.verts:
    v.co.x *= (1 + widen * ss(1.60, 1.77, v.co.z)) * (1 + 0.28 * (1 - ss(1.56, 1.74, v.co.z)))        # skull a little wider than the slim mannequin, neck untouched
bm.to_mesh(me); bm.free()
for p in me.polygons: p.use_smooth = True
piv = mathutils.Vector((0, 0.1, 1.60))
R = mathutils.Euler((math.radians(pitch), math.radians(roll), math.radians(yaw)), 'XYZ').to_matrix().to_4x4()
ob.matrix_world = mathutils.Matrix.Translation(piv) @ R @ mathutils.Matrix.Translation(-piv)
# material: mirror chrome, not paint
mt = bpy.data.materials.new('chrome'); mt.use_nodes = True
nt = mt.node_tree; bs = nt.nodes['Principled BSDF']
bs.inputs['Base Color'].default_value = (0.92, 0.93, 0.95, 1)
bs.inputs['Metallic'].default_value = 1.0; bs.inputs['Roughness'].default_value = 0.045
me.materials.clear(); me.materials.append(mt)
sc = bpy.context.scene
sc.render.engine = 'CYCLES'; sc.cycles.samples = spp; sc.cycles.use_denoising = True
try:
    pr = bpy.context.preferences.addons['cycles'].preferences
    pr.compute_device_type = 'OPTIX'; pr.get_devices()
    for d in pr.devices: d.use = True
    sc.cycles.device = 'GPU'
except Exception as e:
    print("gpu fail", e)
N = 960
sc.render.resolution_x = N; sc.render.resolution_y = N; sc.render.resolution_percentage = 100
sc.render.film_transparent = True
sc.render.image_settings.file_format = 'PNG'; sc.render.image_settings.color_mode = 'RGBA'
sc.view_settings.view_transform = 'Standard'; sc.view_settings.look = 'None'
w = bpy.data.worlds.new('w'); w.use_nodes = True; sc.world = w
wn = w.node_tree.nodes; wl = w.node_tree.links
env = wn.new('ShaderNodeTexEnvironment'); env.image = bpy.data.images.load(envp)
bg = wn['Background']; bg.inputs[1].default_value = 1.0
wl.new(env.outputs[0], bg.inputs[0])
cam = bpy.data.cameras.new('c'); cam.type = 'ORTHO'; cam.ortho_scale = oscale
co = bpy.data.objects.new('c', cam); sc.collection.objects.link(co); sc.camera = co
co.location = (shx, -3, shz); co.rotation_euler = (math.radians(90), 0, 0)
bpy.ops.render.render()
bpy.data.images['Render Result'].save_render(out)
print("SAVED", out)
