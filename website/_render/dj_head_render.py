# Task 55: render the chrome mannequin head at the DJ's head pose, lit like the stage photo.
# python website/_render/blender.py -b -P dj_head_render.py -- out.png pitch yaw roll [spp]
import bpy, bmesh, sys, math, mathutils
a = sys.argv[sys.argv.index('--') + 1:]
out = a[0]; pitch, yaw, roll = [float(x) for x in a[1:4]]; spp = int(a[4]) if len(a) > 4 else 128
bpy.ops.wm.open_mainfile(filepath=r"C:\Users\User\Desktop\surge\website\_render\mannequin\mannequin.blend")
ob = bpy.data.objects['Mannequin']
me = ob.data
bm = bmesh.new(); bm.from_mesh(me)
bmesh.ops.delete(bm, geom=[v for v in bm.verts if v.co.z < 1.50], context='VERTS')
def _ss(a, b, x):
    t = min(1, max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t)
WID = float(a[5]) if len(a) > 5 else 0.18
for v in bm.verts:
    v.co.x *= 1 + WID * _ss(1.52, 1.70, v.co.z)
    pass
bm.to_mesh(me); bm.free()
# neck pivot (just under the jaw); y centre of head
zs = [v.co.z for v in me.vertices]; print("HEAD z", min(zs), max(zs))
piv = mathutils.Vector((0, 0.0, 1.60))
ob.rotation_mode = 'XYZ'
# rotate about pivot: pitch (x, positive = chin down), yaw (z), roll (y)
R = mathutils.Euler((math.radians(pitch), math.radians(roll), math.radians(yaw)), 'XYZ').to_matrix().to_4x4()
T1 = mathutils.Matrix.Translation(piv); T0 = mathutils.Matrix.Translation(-piv)
ob.matrix_world = T1 @ R @ T0
for p in ob.data.polygons: p.use_smooth = True

sc = bpy.context.scene
sc.render.engine = 'CYCLES'
sc.cycles.samples = spp; sc.cycles.use_denoising = True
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
sc.view_settings.view_transform = 'Standard'
sc.view_settings.look = 'None'
# world: very dark red haze
w = bpy.data.worlds.new('w'); w.use_nodes = True; sc.world = w
wn = w.node_tree.nodes; wl = w.node_tree.links
bg = wn['Background']; bg.inputs[1].default_value = 1.0
tcw = wn.new('ShaderNodeTexCoord'); nz = wn.new('ShaderNodeTexNoise'); nz.inputs['Scale'].default_value = 1.6; nz.inputs['Detail'].default_value = 5
sp = wn.new('ShaderNodeSeparateXYZ'); rp = wn.new('ShaderNodeValToRGB'); mxw = wn.new('ShaderNodeMix'); mxw.data_type = 'RGBA'; mxw.blend_type = 'MULTIPLY'; mxw.inputs[0].default_value = 1.0
wl.new(tcw.outputs['Generated'], nz.inputs['Vector']) if False else wl.new(tcw.outputs['Window'], nz.inputs['Vector']) if False else None
wl.new(tcw.outputs['Object'], nz.inputs['Vector']); wl.new(tcw.outputs['Object'], sp.inputs[0])
rp.color_ramp.elements[0].position = 0.0; rp.color_ramp.elements[0].color = (0.075, 0.011, 0.01, 1)
rp.color_ramp.elements[1].position = 0.85; rp.color_ramp.elements[1].color = (0.26, 0.04, 0.025, 1)
wl.new(sp.outputs['Z'], rp.inputs[0])
nr = wn.new('ShaderNodeMath'); nr.operation = 'ADD'; nr.inputs[1].default_value = 0.35
wl.new(nz.outputs['Fac'], nr.inputs[0])
wl.new(rp.outputs[0], mxw.inputs[6]); wl.new(nr.outputs[0], mxw.inputs[7]) if False else None
mxw.inputs[7].default_value = (1, 1, 1, 1)
wl.new(mxw.outputs[2], bg.inputs[0])
nz2 = wn.new('ShaderNodeMath'); nz2.operation = 'MULTIPLY'
# camera: ortho, frames ~120 photo px = 0.40 m
cam = bpy.data.cameras.new('c'); cam.type = 'ORTHO'; cam.ortho_scale = 0.355
co = bpy.data.objects.new('c', cam); sc.collection.objects.link(co); sc.camera = co
co.location = (0, -3, 1.77); co.rotation_euler = (math.radians(90), 0, 0)

def panel(name, loc, size, color, power, target=(0, 0, 1.7), soft=1.0):
    m = bpy.data.meshes.new(name); bm2 = bmesh.new(); bmesh.ops.create_grid(bm2, x_segments=1, y_segments=1, size=0.5); bm2.to_mesh(m); bm2.free()
    o = bpy.data.objects.new(name, m); sc.collection.objects.link(o)
    o.scale = (size[0], size[1], 1); o.location = loc
    d = mathutils.Vector(target) - mathutils.Vector(loc)
    o.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()
    mt = bpy.data.materials.new(name); mt.use_nodes = True
    nt = mt.node_tree; [nt.nodes.remove(n) for n in list(nt.nodes)]
    em = nt.nodes.new('ShaderNodeEmission'); em.inputs[0].default_value = color
    tc = nt.nodes.new('ShaderNodeTexCoord'); gr = nt.nodes.new('ShaderNodeTexGradient'); gr.gradient_type = 'QUADRATIC_SPHERE'
    mp = nt.nodes.new('ShaderNodeMapping'); mp.inputs['Location'].default_value = (-1, -1, -1); mp.inputs['Scale'].default_value = (2, 2, 2)
    # Generated coords are 0..1 across the plane: centre then radial falloff (soft blob, not a hard rectangle)
    nt.links.new(tc.outputs['Generated'], mp.inputs[0]); nt.links.new(mp.outputs[0], gr.inputs[0])
    cr = nt.nodes.new('ShaderNodeMath'); cr.operation = 'MULTIPLY'; cr.inputs[1].default_value = power * soft
    ramp = nt.nodes.new('ShaderNodeValToRGB'); ramp.color_ramp.elements[0].position = 0.0; ramp.color_ramp.elements[1].position = 1.0
    ramp.color_ramp.elements[0].color = (1,1,1,1); ramp.color_ramp.elements[1].color = (0,0,0,1)
    # gradient QUADRATIC_SPHERE is 1 at centre of unit sphere centred at origin: use 1-radius style via ramp inversion
    nt.links.new(gr.outputs['Fac'], cr.inputs[0]); nt.links.new(cr.outputs[0], em.inputs[1])
    out_ = nt.nodes.new('ShaderNodeOutputMaterial')
    tr = nt.nodes.new('ShaderNodeBsdfTransparent'); mx = nt.nodes.new('ShaderNodeMixShader')
    cl = nt.nodes.new('ShaderNodeMath'); cl.operation = 'MULTIPLY'; cl.inputs[1].default_value = 3.0; cl.use_clamp = True
    nt.links.new(gr.outputs['Fac'], cl.inputs[0]); nt.links.new(cl.outputs[0], mx.inputs[0])
    nt.links.new(tr.outputs[0], mx.inputs[1]); nt.links.new(em.outputs[0], mx.inputs[2]); nt.links.new(mx.outputs[0], out_.inputs[0])
    o.data.materials.append(mt)
    o.visible_camera = False   # lights only (reflections still see them)
    return o
RED = (1.0, 0.05, 0.03, 1); WHITE = (0.85, 0.92, 1.0, 1); BLUE = (0.35, 0.55, 1.0, 1)
# scene lights (camera at -Y; photo: red wash from left & behind, white beam from top right, CDJ screens bright below)
panel('red_left_back', (-2.2, 1.2, 1.9), (3.0, 3.0), RED, 22)
panel('red_left_front', (-2.6, -1.6, 1.6), (2.4, 3.2), RED, 16)
panel('white_strip_front_right', (1.6, -1.8, 1.9), (0.25, 2.2), WHITE, 60)
panel('red_strip_left', (-1.2, -1.6, 1.8), (0.3, 2.0), RED, 40)
panel('led_bar_h', (-0.2, -2.6, 2.35), (3.2, 0.10), WHITE, 70)
panel('red_soft_front_top', (0.4, -2.4, 2.6), (3.0, 1.2), RED, 6)
panel('white_topright', (1.4, 0.4, 3.3), (0.35, 3.0), WHITE, 120)
panel('red_right_back', (2.4, 1.6, 1.8), (2.5, 3.0), RED, 10)
panel('red_haze_behind', (0.0, 3.0, 2.0), (5.0, 4.0), RED, 4)
panel('cdj_below', (0.1, -1.4, 0.55), (1.6, 0.35), BLUE, 6)
bpy.ops.render.render()
sc.render.filepath = out
bpy.data.images['Render Result'].save_render(out)
print("SAVED", out)
