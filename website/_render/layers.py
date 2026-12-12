# Exploded build stack of the tee: knit blank, white underbase, silver plastisol, chrome UL tag.
# usage: blender -b -P layers.py -- <out_dir> [frames] [samples]
import bpy, sys, os, math
from mathutils import Vector

argv = sys.argv[sys.argv.index('--') + 1:]
OUT = os.path.abspath(argv[0]); FRAMES = int(argv[1]) if len(argv) > 1 else 24
SAMPLES = int(argv[2]) if len(argv) > 2 else 64
HERE = os.path.dirname(os.path.abspath(__file__))
A = lambda f: os.path.join(HERE, '..', 'assets', f)
os.makedirs(OUT, exist_ok=True)

bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene; sc.render.engine = 'CYCLES'
pr = bpy.context.preferences.addons['cycles'].preferences
try:
    pr.compute_device_type = 'OPTIX'; pr.get_devices()
except Exception:
    pr.compute_device_type = 'CUDA'; pr.get_devices()
for d in pr.devices: d.use = d.type != 'CPU'
sc.cycles.device = 'GPU'; sc.cycles.samples = SAMPLES; sc.cycles.use_denoising = True
sc.cycles.transparent_max_bounces = 16
sc.render.film_transparent = True
sc.render.resolution_x = sc.render.resolution_y = 1400
sc.render.image_settings.color_mode = 'RGBA'
sc.view_settings.view_transform = 'AgX'
try: sc.view_settings.look = 'AgX - Punchy'
except Exception: pass

# world (reflections only)
w = bpy.data.worlds.new('W'); sc.world = w; w.use_nodes = True
wn = w.node_tree.nodes; wl = w.node_tree.links; wn.clear()
env = wn.new('ShaderNodeTexEnvironment')
env.image = bpy.data.images.load(os.path.join(os.path.dirname(bpy.app.binary_path), bpy.app.version_string[:3], 'datafiles', 'studiolights', 'world', 'studio.exr'))
lp = wn.new('ShaderNodeLightPath'); b1 = wn.new('ShaderNodeBackground'); b2 = wn.new('ShaderNodeBackground')
b1.inputs[1].default_value = 0.06; b2.inputs[1].default_value = 1.4
mx = wn.new('ShaderNodeMixShader'); o = wn.new('ShaderNodeOutputWorld')
wl.new(env.outputs[0], b1.inputs[0]); wl.new(env.outputs[0], b2.inputs[0]); wl.new(lp.outputs['Is Glossy Ray'], mx.inputs[0])
wl.new(b1.outputs[0], mx.inputs[1]); wl.new(b2.outputs[0], mx.inputs[2]); wl.new(mx.outputs[0], o.inputs[0])

def area(loc, size, power, color=(1, 1, 1)):
    L = bpy.data.lights.new('a', 'AREA'); L.size = size; L.energy = power; L.color = color
    ob = bpy.data.objects.new('a', L); sc.collection.objects.link(ob); ob.location = loc
    ob.rotation_euler = (-Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
area((1.2, -1.2, 1.6), 1.2, 160)
area((-1.6, 0.6, 0.9), 1.0, 35, (0.85, 0.05, 0.07))
area((1.4, 1.3, 0.2), 1.0, 70, (0.12, 0.22, 1.0))
area((0, 0, 2.2), 1.5, 50)

# tee-panel outline from the 400x440 silhouette used on the site
def q(p0, p1, p2, n=10):
    return [((1-t)**2*p0[0]+2*(1-t)*t*p1[0]+t*t*p2[0], (1-t)**2*p0[1]+2*(1-t)*t*p1[1]+t*t*p2[1]) for t in [i/n for i in range(1, n+1)]]
pts = [(138, 18)] + q((138, 18), (200, 64), (262, 18)) + [(338, 34)] + q((338, 34), (326, 118), (368, 154)) + \
      [(368, 432), (32, 432), (32, 154)] + q((32, 154), (74, 118), (62, 34))
S = 0.5 / 400
outline = [((x - 200) * S, (220 - y) * S) for x, y in pts]

def panel(name, z, thick, mat):
    cu = bpy.data.curves.new(name, 'CURVE'); cu.dimensions = '2D'; cu.fill_mode = 'BOTH'
    cu.extrude = thick / 2; cu.bevel_depth = min(0.004, thick / 2); cu.bevel_resolution = 4
    sp = cu.splines.new('POLY'); sp.points.add(len(outline) - 1)
    for i, (x, y) in enumerate(outline): sp.points[i].co = (x, y, 0, 1)
    sp.use_cyclic_u = True
    ob = bpy.data.objects.new(name, cu); sc.collection.objects.link(ob); ob.location.z = z
    cu.materials.append(mat); return ob

def mat(name, **kw):
    m = bpy.data.materials.new(name); m.use_nodes = True; b = m.node_tree.nodes['Principled BSDF']
    for k, v in kw.items(): b.inputs[k].default_value = v
    return m, b

# 1 knit blank
knit, kb = mat('knit', **{'Base Color': (0.012, 0.012, 0.013, 1), 'Roughness': 0.85, 'Sheen Weight': 0.15, 'Sheen Roughness': 0.35})
nt = knit.node_tree; tx = nt.nodes.new('ShaderNodeTexCoord'); wv = nt.nodes.new('ShaderNodeTexWave')
wv.inputs['Scale'].default_value = 260; wv.inputs['Distortion'].default_value = 2; wv.wave_profile = 'SAW'
bp = nt.nodes.new('ShaderNodeBump'); bp.inputs['Strength'].default_value = 0.35
nt.links.new(tx.outputs['Object'], wv.inputs['Vector']); nt.links.new(wv.outputs['Fac'], bp.inputs['Height']); nt.links.new(bp.outputs[0], kb.inputs['Normal'])
# acrylic carrier sheets for the screens
glass, gb = mat('acrylic', **{'Base Color': (0.95, 0.97, 1.0, 1), 'Roughness': 0.03, 'Transmission Weight': 1.0, 'IOR': 1.49})

def print_plane(name, img, z, ink):
    im = bpy.data.images.load(A(img)); w_ = 0.42; h_ = w_ * im.size[1] / im.size[0]
    bpy.ops.mesh.primitive_plane_add(size=1, location=(0, 0.02, z))
    pl = bpy.context.active_object; pl.name = name; pl.scale = (w_, h_, 1)
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree; N = nt.nodes
    b = N['Principled BSDF']; t = N.new('ShaderNodeTexImage'); t.image = im
    tr = N.new('ShaderNodeBsdfTransparent'); mx = N.new('ShaderNodeMixShader'); out = N['Material Output']
    if ink == 'silver':
        b.inputs['Base Color'].default_value = (0.8, 0.81, 0.83, 1); b.inputs['Metallic'].default_value = 0.9; b.inputs['Roughness'].default_value = 0.28
    else:
        b.inputs['Base Color'].default_value = (0.9, 0.89, 0.86, 1); b.inputs['Roughness'].default_value = 0.8
    nt.links.new(t.outputs['Alpha'], mx.inputs[0]); nt.links.new(tr.outputs[0], mx.inputs[1]); nt.links.new(b.outputs[0], mx.inputs[2])
    nt.links.new(mx.outputs[0], out.inputs['Surface'])
    pl.data.materials.append(m); return pl

layers = []
layers.append(panel('blank', 0, 0.008, knit))
s1 = panel('sheet1', 0, 0.004, glass); p1 = print_plane('underbase', 'print-underbase.png', 0, 'white'); p1.parent = s1; p1.location.z = 0.0025; layers.append(s1)
s2 = panel('sheet2', 0, 0.004, glass); p2 = print_plane('silver', 'print-silver.png', 0, 'silver'); p2.parent = s2; p2.location.z = 0.0025; layers.append(s2)
# chrome UL tag
bpy.ops.object.text_add(location=(0, 0, 0)); tag = bpy.context.active_object
tag.data.body = 'UL'; tag.data.font = bpy.data.fonts.load(os.path.join(HERE, 'Michroma.ttf'))
tag.data.size = 0.16; tag.data.extrude = 0.006; tag.data.bevel_depth = 0.0025; tag.data.align_x = 'CENTER'; tag.data.align_y = 'CENTER'
chrome, cb = mat('chrome', **{'Base Color': (0.93, 0.94, 0.96, 1), 'Metallic': 1.0, 'Roughness': 0.08})
tag.data.materials.append(chrome)
holder = bpy.data.objects.new('tagholder', None); sc.collection.objects.link(holder)
tag.parent = holder; tag.location = (0, 0.05, 0)
layers.append(holder)

root = bpy.data.objects.new('root', None); sc.collection.objects.link(root)
for l in layers: l.parent = root
root.rotation_euler = (0, 0, math.radians(8))

cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); sc.collection.objects.link(cam); sc.camera = cam
cam.data.type = 'ORTHO'; cam.data.ortho_scale = 0.84
cam.location = (1.45, -1.75, 1.25); cam.rotation_euler = (Vector((0, 0, 0.21)) - cam.location).to_track_quat('-Z', 'Y').to_euler()

for i in range(FRAMES):
    k = i / max(FRAMES - 1, 1); e = 1 - (1 - k) ** 3
    gap = 0.012 + e * 0.13
    for j, l in enumerate(layers): l.location.z = j * gap
    sc.render.filepath = os.path.join(OUT, f'layers_{i:03d}.png')
    bpy.ops.render.render(write_still=True); print('RENDERED', sc.render.filepath, flush=True)
