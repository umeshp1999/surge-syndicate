# Quick 3-view clay preview of the simulated tank.  blender -b <tank_sim.blend> -P preview_tank.py -- <out.png>
import bpy, sys, math, os
from mathutils import Vector
out = os.path.abspath(sys.argv[sys.argv.index('--') + 1])
scn = bpy.context.scene; T = bpy.data.objects['Tank']
for o in bpy.data.objects:
    if o.name != 'Tank': o.hide_render = True
mat = bpy.data.materials.new('clay'); mat.use_nodes = True
p = mat.node_tree.nodes['Principled BSDF']; p.inputs['Base Color'].default_value = (0.32, 0.32, 0.33, 1); p.inputs['Roughness'].default_value = 0.8
T.data.materials.clear(); T.data.materials.append(mat)
if not any(m.type == 'SOLIDIFY' for m in T.modifiers):
    s = T.modifiers.new('sol', 'SOLIDIFY'); s.thickness = 0.0025; s.offset = -1
    T.modifiers.new('sub', 'SUBSURF').render_levels = 1
w = bpy.data.worlds.new('w'); scn.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (0.02, 0.02, 0.025, 1)
def L(name, loc, e, col=(1, 1, 1), size=1.5):
    d = bpy.data.lights.new(name, 'AREA'); d.energy = e; d.size = size; d.color = col
    o = bpy.data.objects.new(name, d); scn.collection.objects.link(o); o.location = loc
    o.rotation_euler = (Vector((0, 0, 0.22)) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
L('key', (-1.4, -1.8, 1.6), 260); L('fill', (1.6, -1.2, 0.6), 80); L('back', (0.4, 2.0, 1.4), 160); L('top', (0, 0, 2.4), 90)
cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); scn.collection.objects.link(cam); scn.camera = cam
cam.data.lens = 70
scn.render.engine = 'CYCLES'; scn.cycles.samples = 48; scn.cycles.device = 'GPU'
try:
    pr = bpy.context.preferences.addons['cycles'].preferences; pr.compute_device_type = 'OPTIX'; pr.get_devices()
    for d in pr.devices: d.use = True
except Exception: pass
scn.render.resolution_x, scn.render.resolution_y = 600, 760; scn.render.film_transparent = False
c = Vector((0, 0, 0.22)); paths = []
for i, ang in enumerate((0, 40, 180)):
    a = math.radians(ang); pos = c + Vector((math.sin(a) * 2.6, -math.cos(a) * 2.6, 0.15))
    cam.location = pos; cam.rotation_euler = (c - pos).to_track_quat('-Z', 'Y').to_euler()
    scn.render.filepath = out.replace('.png', f'_{i}.png'); bpy.ops.render.render(write_still=True); paths.append(scn.render.filepath)
print('PREVIEW', paths)
