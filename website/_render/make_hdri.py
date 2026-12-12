# Build the SURGE chrome studio HDRI: a black room with emissive softboxes/strips (layout in rig_defs.py).
# usage: python website/_render/blender.py -b -P make_hdri.py
# writes: hdri/surge_studio.exr        4096x2048 float EXR (render rig, Cycles)
#         ../assets/3d/surge_studio.hdr 2048x1024 Radiance HDR (three.js RGBELoader -> PMREM)
import bpy, os, sys, json, time
from mathutils import Vector
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import rig_defs as R

OUT_EXR = os.path.join(HERE, 'hdri', 'surge_studio.exr')
OUT_HDR = os.path.abspath(os.path.join(HERE, '..', 'assets', '3d', 'surge_studio.hdr'))
os.makedirs(os.path.dirname(OUT_EXR), exist_ok=True)
os.makedirs(os.path.dirname(OUT_HDR), exist_ok=True)

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.engine = 'CYCLES'
scene.cycles.device = 'CPU'          # directly visible emitters only: no GPU needed, keeps the GPU free
scene.cycles.samples = 16
scene.cycles.use_denoising = False
scene.cycles.max_bounces = 0
scene.render.film_transparent = False
scene.view_settings.view_transform = 'Standard'
world = bpy.data.worlds.new('W'); scene.world = world; world.use_nodes = True
world.node_tree.nodes['Background'].inputs['Color'].default_value = (0, 0, 0, 1)
world.node_tree.nodes['Background'].inputs['Strength'].default_value = 0.0


def emitter(name, direction, size, color, power, feather):
    bpy.ops.mesh.primitive_plane_add(size=1)
    o = bpy.context.object; o.name = name
    o.scale = (size[0], size[1], 1)
    d = Vector(direction)
    o.location = d * R.DIST
    o.rotation_euler = (-d).to_track_quat('Z', 'Y').to_euler()
    m = bpy.data.materials.new(name); m.use_nodes = True
    nt = m.node_tree; nt.nodes.clear()
    em = nt.nodes.new('ShaderNodeEmission'); out = nt.nodes.new('ShaderNodeOutputMaterial')
    em.inputs['Color'].default_value = (*color, 1)
    if feather:   # soft falloff to the edges: gradient on centred generated coords
        tc = nt.nodes.new('ShaderNodeTexCoord'); mp = nt.nodes.new('ShaderNodeMapping')
        mp.inputs['Location'].default_value = (-1, -1, -1); mp.inputs['Scale'].default_value = (2, 2, 2)
        gr = nt.nodes.new('ShaderNodeTexGradient'); gr.gradient_type = 'QUADRATIC_SPHERE'
        mul = nt.nodes.new('ShaderNodeMath'); mul.operation = 'MULTIPLY'; mul.use_clamp = True
        mul.inputs[1].default_value = 2.2
        mp.inputs['Location'].default_value = (-1, -1, -1)
        nt.links.new(tc.outputs['Generated'], mp.inputs['Vector']); nt.links.new(mp.outputs[0], gr.inputs[0])
        nt.links.new(gr.outputs['Fac'], mul.inputs[0])
        pw = nt.nodes.new('ShaderNodeMath'); pw.operation = 'MULTIPLY'
        pw.inputs[1].default_value = power
        nt.links.new(mul.outputs[0], pw.inputs[0]); nt.links.new(pw.outputs[0], em.inputs['Strength'])
    else:
        em.inputs['Strength'].default_value = power
    nt.links.new(em.outputs[0], out.inputs[0])
    o.data.materials.append(m)
    return o


for L in R.LIGHTS:
    emitter(L['name'], R.direction(L['az'], L['el']), L['size'], L['color'], L['power'], L['feather'])

# faint floor glow (large disc below the origin) so the lower hemisphere is not a dead void
bpy.ops.mesh.primitive_circle_add(vertices=64, radius=R.DIST * 1.2, fill_type='NGON', location=(0, 0, -2.0))
fl = bpy.context.object; fl.name = 'floor'
fm = bpy.data.materials.new('floor'); fm.use_nodes = True; fm.node_tree.nodes.clear()
fe = fm.node_tree.nodes.new('ShaderNodeEmission'); fo = fm.node_tree.nodes.new('ShaderNodeOutputMaterial')
fe.inputs['Color'].default_value = (0.5, 0.58, 0.75, 1); fe.inputs['Strength'].default_value = R.FLOOR_GLOW
fm.node_tree.links.new(fe.outputs[0], fo.inputs[0]); fl.data.materials.append(fm)

# equirect camera at the origin. Cycles panorama centre looks along the camera -Z; rotate so az 0 = +Y.
cam_d = bpy.data.cameras.new('pano'); cam_d.type = 'PANO'
try:
    cam_d.panorama_type = 'EQUIRECTANGULAR'
except Exception:
    cam_d.cycles.panorama_type = 'EQUIRECTANGULAR'
cam = bpy.data.objects.new('pano', cam_d); scene.collection.objects.link(cam); scene.camera = cam
cam.location = (0, 0, 0); cam.rotation_euler = (1.5707963, 0, 0)   # looks along +Y, up = +Z


def render(path, w, h, fmt, depth):
    scene.render.resolution_x, scene.render.resolution_y, scene.render.resolution_percentage = w, h, 100
    scene.render.image_settings.file_format = fmt
    scene.render.image_settings.color_depth = depth
    scene.render.filepath = path
    t = time.time(); bpy.ops.render.render(write_still=True)
    return round(time.time() - t, 2)


times = {'exr_4k_s': render(OUT_EXR, 4096, 2048, 'OPEN_EXR', '32'),
         'hdr_2k_s': render(OUT_HDR, 2048, 1024, 'HDR', '32')}
rep = dict(times, exr_bytes=os.path.getsize(OUT_EXR), hdr_bytes=os.path.getsize(OUT_HDR),
           lights=[{k: v for k, v in L.items()} for L in R.LIGHTS])
json.dump(rep, open(os.path.join(HERE, 'hdri', 'surge_studio.json'), 'w'), indent=1)
print('HDRI', rep)
