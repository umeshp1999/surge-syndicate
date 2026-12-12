# SURGE photoreal garment renders (Blender 5.x, Cycles).
# usage: blender -b -P render.py -- <mode> <variant> <out_dir> [frames] [samples]
#   mode: card (4:5 turntable), hero (16:10 turntable + chrome thorn sculpture),
#         macro (one close-up still), test (single frame card)
import bpy, sys, os, math, json
from mathutils import Vector

argv = sys.argv[sys.argv.index('--') + 1:]
MODE, VARIANT, OUT = argv[0], argv[1], os.path.abspath(argv[2])
FRAMES = int(argv[3]) if len(argv) > 3 else 36
SAMPLES = int(argv[4]) if len(argv) > 4 else 96
HERE = os.path.dirname(os.path.abspath(__file__))
A = lambda f: os.path.join(HERE, '..', 'assets', f)
os.makedirs(OUT, exist_ok=True)

def srgb(h):
    h = h.lstrip('#'); c = [int(h[i:i+2], 16) / 255 for i in (0, 2, 4)]
    return tuple(((x + 0.055) / 1.055) ** 2.4 if x > 0.04045 else x / 12.92 for x in c) + (1,)

VARIANTS = {
    'thorn':    dict(fabric='#0f0f10', sleeveless=True,
                     prints=[dict(img='print-silver.png', w=0.37, y=0.06, ink='silver'),
                             dict(img='print-eye-side.png', w=0.235, x=-0.122, y=-0.045, side='back', ink='silver')]),
    'eye':      dict(fabric='#0f0f10', sleeveless=True,
                     prints=[dict(img='print-lockup.png', w=0.10, y=0.15, ink='silver'),
                             dict(img='print-eye-side.png', w=0.235, x=-0.122, y=-0.045, side='back', ink='silver')]),
    'unlisted': dict(fabric='#d4ccbd', sleeveless=False,
                     prints=[dict(img='print-unlisted.png', w=0.13, y=0.14, ink='black')]),
    'caged':    dict(fabric='#0f0f10', sleeveless=False,
                     prints=[dict(img='print-eye-full.png', w=0.27, y=0.02, ink='blood')]),
}
V = VARIANTS[VARIANT]
if V['fabric'] == '#0f0f10': V['fabric'] = '#0b0b0c'

# ---------------- scene ----------------
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.engine = 'CYCLES'
prefs = bpy.context.preferences.addons['cycles'].preferences
for dev_type in ('OPTIX', 'CUDA'):
    try:
        prefs.compute_device_type = dev_type; prefs.get_devices()
        if any(d.type == dev_type for d in prefs.devices): break
    except Exception: pass
for d in prefs.devices: d.use = d.type != 'CPU'
scene.cycles.device = 'GPU'
scene.cycles.samples = SAMPLES
scene.cycles.use_denoising = True
scene.cycles.max_bounces = 8
scene.render.film_transparent = True
scene.render.image_settings.file_format = 'PNG'
scene.render.image_settings.color_mode = 'RGBA'
scene.view_settings.view_transform = 'AgX'
try: scene.view_settings.look = 'AgX - Punchy'
except Exception: pass

# world: studio HDRI seen only by reflections, faint everywhere else
world = bpy.data.worlds.new('W'); scene.world = world; world.use_nodes = True
wn = world.node_tree.nodes; wl = world.node_tree.links; wn.clear()
env = wn.new('ShaderNodeTexEnvironment')
hdr = os.path.join(os.path.dirname(bpy.app.binary_path), bpy.app.version_string[:3], 'datafiles', 'studiolights', 'world', 'studio.exr')
env.image = bpy.data.images.load(hdr)
lp = wn.new('ShaderNodeLightPath')
bg_dim = wn.new('ShaderNodeBackground'); bg_dim.inputs['Strength'].default_value = 0.08
bg_gl = wn.new('ShaderNodeBackground'); bg_gl.inputs['Strength'].default_value = 1.6
mixw = wn.new('ShaderNodeMixShader'); outw = wn.new('ShaderNodeOutputWorld')
wl.new(env.outputs['Color'], bg_dim.inputs['Color']); wl.new(env.outputs['Color'], bg_gl.inputs['Color'])
wl.new(lp.outputs['Is Glossy Ray'], mixw.inputs['Fac'])
wl.new(bg_dim.outputs[0], mixw.inputs[1]); wl.new(bg_gl.outputs[0], mixw.inputs[2])
wl.new(mixw.outputs[0], outw.inputs[0])

def area(name, loc, size, power, color=(1, 1, 1), target=(0, 0, 0)):
    L = bpy.data.lights.new(name, 'AREA'); L.size = size; L.energy = power; L.color = color
    L.shape = 'RECTANGLE'; L.size_y = size * 1.6
    o = bpy.data.objects.new(name, L); scene.collection.objects.link(o); o.location = loc
    d = Vector(target) - Vector(loc); o.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()
    return o

blood = (0.85, 0.05, 0.07)
area('key', (1.3, -1.9, 1.3), 1.1, 170)
area('fill', (-1.9, -1.3, 0.2), 1.4, 22, (0.85, 0.9, 1.0))
area('top', (0.0, -0.3, 1.8), 0.8, 45)
area('rimL', (-1.3, 1.3, 0.6), 0.9, 110, blood)
area('rimR', (1.4, 1.1, -0.1), 0.7, 120, (0.12, 0.22, 1.0))
area('kick', (0.0, 1.6, -0.6), 1.0, 60, (0.6, 0.62, 0.66))

# ---------------- garment ----------------
bpy.ops.import_scene.gltf(filepath=os.path.join(HERE, '..', 'assets', '3d', 'shirt_baked.glb'))
tee = [o for o in scene.objects if o.type == 'MESH'][0]
src_mat = tee.data.materials[0]
imgs = [n.image for n in src_mat.node_tree.nodes if n.type == 'TEX_IMAGE']
knit = next((i for i in imgs if 'normal' in i.name.lower() or i.name.endswith('0')), imgs[0])
ao = next((i for i in imgs if i is not knit), None)
bb = [Vector(c) for c in tee.bound_box]
mn = Vector((min(v.x for v in bb), min(v.y for v in bb), min(v.z for v in bb)))
mx = Vector((max(v.x for v in bb), max(v.y for v in bb), max(v.z for v in bb)))
C = (mn + mx) / 2
print('TEE BBOX', tuple(round(v, 3) for v in mn), tuple(round(v, 3) for v in mx))

pivot = bpy.data.objects.new('pivot', None); scene.collection.objects.link(pivot)
tee.parent = pivot; tee.location = -C; tee.rotation_euler = (0, 0, 0)
sub = tee.modifiers.new('sub', 'SUBSURF'); sub.levels = 1; sub.render_levels = 2
bpy.ops.object.select_all(action='DESELECT'); tee.select_set(True)
bpy.context.view_layer.objects.active = tee; bpy.ops.object.shade_smooth()

m = bpy.data.materials.new('surge_tee'); m.use_nodes = True
N = m.node_tree.nodes; Ln = m.node_tree.links; N.clear()
def node(t, **kw):
    n = N.new(t)
    for k, v in kw.items(): setattr(n, k, v)
    return n
def math_(op, a=None, b=None, clamp=False):
    n = node('ShaderNodeMath', operation=op); n.use_clamp = clamp
    for i, v in enumerate((a, b)):
        if v is None: continue
        if isinstance(v, (int, float)): n.inputs[i].default_value = v
        else: Ln.new(v, n.inputs[i])
    return n.outputs[0]

tc = node('ShaderNodeTexCoord'); sep = node('ShaderNodeSeparateXYZ'); Ln.new(tc.outputs['Object'], sep.inputs[0])
nsep = node('ShaderNodeSeparateXYZ'); Ln.new(tc.outputs['Normal'], nsep.inputs[0])
X, Y, Z = sep.outputs[0], sep.outputs[1], sep.outputs[2]
NY = nsep.outputs[1]

# sleeveless raw cut: alpha 0 where |x| > lim and z > -0.06 (same rule as the web viewer)
if V['sleeveless']:
    sm = node('ShaderNodeMapRange', interpolation_type='SMOOTHSTEP')
    Ln.new(Z, sm.inputs['Value']); sm.inputs['From Min'].default_value = 0.15; sm.inputs['From Max'].default_value = 0.24
    sm.inputs['To Min'].default_value = 0.160; sm.inputs['To Max'].default_value = 0.172
    cut = math_('MULTIPLY', math_('GREATER_THAN', math_('ABSOLUTE', X), sm.outputs[0]), math_('GREATER_THAN', Z, -0.06))
    alpha = math_('SUBTRACT', 1.0, cut)
else:
    alpha = None

# prints projected along Y (front = -Y in Blender)
ink_alpha_total = None
ink_color = None
for p in V['prints']:
    fn = p['img']
    if MODE == 'macro' and fn == 'print-silver.png': fn = 'print-silver-hd.png'
    im = bpy.data.images.load(A(fn))
    w = p['w']; h = w * im.size[1] / im.size[0]
    pz = C.z + p['y']; px = C.x + p.get('x', 0.0)
    back = p.get('side') == 'back'
    mu = node('ShaderNodeMapRange'); Ln.new(X, mu.inputs['Value'])
    mu.inputs['From Min'].default_value = px + (w / 2 if back else -w / 2)
    mu.inputs['From Max'].default_value = px + (-w / 2 if back else w / 2)
    mu.inputs['To Min'].default_value = 0; mu.inputs['To Max'].default_value = 1; mu.clamp = False
    mv = node('ShaderNodeMapRange'); Ln.new(Z, mv.inputs['Value'])
    mv.inputs['From Min'].default_value = pz - h / 2; mv.inputs['From Max'].default_value = pz + h / 2
    mv.inputs['To Min'].default_value = 0; mv.inputs['To Max'].default_value = 1; mv.clamp = False
    cv = node('ShaderNodeCombineXYZ'); Ln.new(mu.outputs[0], cv.inputs[0]); Ln.new(mv.outputs[0], cv.inputs[1])
    t = node('ShaderNodeTexImage', extension='CLIP', interpolation='Cubic'); t.image = im
    Ln.new(cv.outputs[0], t.inputs[0])
    facing = math_('GREATER_THAN', NY, 0.12) if back else math_('LESS_THAN', NY, -0.12)
    a = math_('MULTIPLY', t.outputs['Alpha'], facing)
    ink_alpha_total = a if ink_alpha_total is None else math_('MAXIMUM', ink_alpha_total, a)

# fabric
knit_tc = node('ShaderNodeMapping'); knit_tc.inputs['Scale'].default_value = (8, 8, 8)
Ln.new(tc.outputs['UV'], knit_tc.inputs[0])
kt = node('ShaderNodeTexImage'); kt.image = knit; kt.image.colorspace_settings.name = 'Non-Color'
Ln.new(knit_tc.outputs[0], kt.inputs[0])
nm = node('ShaderNodeNormalMap'); nm.inputs['Strength'].default_value = 1.6
Ln.new(kt.outputs['Color'], nm.inputs['Color'])
noise = node('ShaderNodeTexNoise'); noise.inputs['Scale'].default_value = 420; noise.inputs['Detail'].default_value = 2
Ln.new(tc.outputs['Object'], noise.inputs['Vector'])
bump = node('ShaderNodeBump'); bump.inputs['Strength'].default_value = 0.55; bump.inputs['Distance'].default_value = 0.0012
Ln.new(nm.outputs[0], bump.inputs['Normal'])
height = math_('ADD', math_('MULTIPLY', noise.outputs['Fac'], 0.15), math_('MULTIPLY', ink_alpha_total, 1.0))
Ln.new(height, bump.inputs['Height'])

fab = node('ShaderNodeBsdfPrincipled')
base = srgb(V['fabric'])
if ao:
    aot = node('ShaderNodeTexImage'); aot.image = ao; aot.image.colorspace_settings.name = 'Non-Color'
    Ln.new(tc.outputs['UV'], aot.inputs[0])
    mulc = node('ShaderNodeMix', data_type='RGBA', blend_type='MULTIPLY'); mulc.inputs['Factor'].default_value = 0.85
    mulc.inputs['A'].default_value = base; Ln.new(aot.outputs['Color'], mulc.inputs['B'])
    Ln.new(mulc.outputs['Result'], fab.inputs['Base Color'])
else:
    fab.inputs['Base Color'].default_value = base
fab.inputs['Roughness'].default_value = 0.88
fab.inputs['Sheen Weight'].default_value = 0.5
fab.inputs['Sheen Roughness'].default_value = 0.35
fab.inputs['Sheen Tint'].default_value = (0.75, 0.75, 0.78, 1) if V['fabric'] == '#0f0f10' else (1, 1, 1, 1)
Ln.new(bump.outputs[0], fab.inputs['Normal'])

ink = node('ShaderNodeBsdfPrincipled')
kind = V['prints'][0]['ink']
if kind == 'silver':
    ink.inputs['Base Color'].default_value = (0.78, 0.79, 0.81, 1); ink.inputs['Metallic'].default_value = 0.85
    ink.inputs['Roughness'].default_value = 0.34
elif kind == 'blood':
    ink.inputs['Base Color'].default_value = srgb('#9c0d16'); ink.inputs['Roughness'].default_value = 0.42
    ink.inputs['Coat Weight'].default_value = 0.3
else:
    ink.inputs['Base Color'].default_value = srgb('#151515'); ink.inputs['Roughness'].default_value = 0.7
Ln.new(bump.outputs[0], ink.inputs['Normal'])

mix = node('ShaderNodeMixShader'); Ln.new(ink_alpha_total, mix.inputs['Fac'])
Ln.new(fab.outputs[0], mix.inputs[1]); Ln.new(ink.outputs[0], mix.inputs[2])
if alpha is not None:
    tr = node('ShaderNodeBsdfTransparent'); mix2 = node('ShaderNodeMixShader')
    Ln.new(alpha, mix2.inputs['Fac']); Ln.new(tr.outputs[0], mix2.inputs[1]); Ln.new(mix.outputs[0], mix2.inputs[2])
    final = mix2.outputs[0]
else:
    final = mix.outputs[0]
out = node('ShaderNodeOutputMaterial'); Ln.new(final, out.inputs['Surface'])
tee.data.materials.clear(); tee.data.materials.append(m)

# ---------------- chrome thorn sculpture (hero only) ----------------
def thorn_sculpture(width, loc, rot):
    data = json.load(open(os.path.join(HERE, 'thorn_contours.json')))
    cu = bpy.data.curves.new('thorn', 'CURVE'); cu.dimensions = '2D'; cu.fill_mode = 'BOTH'
    cu.extrude = 0.006; cu.bevel_depth = 0.0035; cu.bevel_resolution = 3
    asp = data['aspect']
    for loop in data['loops']:
        sp = cu.splines.new('POLY'); sp.points.add(len(loop) - 1)
        for i, (u, v) in enumerate(loop): sp.points[i].co = (u * width, v * width / asp, 0, 1)
        sp.use_cyclic_u = True
    ob = bpy.data.objects.new('thorn', cu); scene.collection.objects.link(ob)
    ob.location = loc; ob.rotation_euler = rot
    chrome = bpy.data.materials.new('chrome'); chrome.use_nodes = True
    b = chrome.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (0.92, 0.93, 0.95, 1); b.inputs['Metallic'].default_value = 1.0
    b.inputs['Roughness'].default_value = 0.09
    cu.materials.append(chrome)
    return ob

# ---------------- camera + modes ----------------
cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); scene.collection.objects.link(cam); scene.camera = cam
cam.data.lens = 85
def aim(loc, target):
    cam.location = loc; d = Vector(target) - Vector(loc); cam.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()

if MODE in ('card', 'test'):
    scene.render.resolution_x, scene.render.resolution_y = 1000, 1250
    aim((0, -1.95, 0.02), (0, 0, -0.005))
elif MODE == 'hero':
    scene.render.resolution_x, scene.render.resolution_y = 1600, 1000
    aim((0, -3.3, 0.04), (0, 0, 0.0))
    thorn_sculpture(1.42, (0, 0.38, 0.1), (math.radians(90), 0, 0))
    area('chromeA', (-1.6, -0.6, 1.2), 1.5, 90)
    area('chromeB', (1.7, -0.4, -0.8), 1.2, 60, (0.4, 0.5, 1.0))
elif MODE == 'macro':
    scene.render.resolution_x, scene.render.resolution_y = 1600, 1000
    cam.data.lens = 70
    aim((0.30, -0.78, 0.17), (0.0, -0.12, 0.05))
    cam.data.dof.use_dof = True; cam.data.dof.focus_distance = (Vector((0.30, -0.78, 0.17)) - Vector((0.0, -0.13, 0.105))).length; cam.data.dof.aperture_fstop = 4
scene.render.resolution_percentage = 100

# turntable on the pivot
start_yaw = math.pi if VARIANT == 'eye' and MODE == 'test' else 0.0
n = 1 if MODE in ('test', 'macro') or FRAMES == 1 else FRAMES
for i in range(n):
    pivot.rotation_euler = (0, 0, start_yaw + 2 * math.pi * i / max(n, 1))
    scene.render.filepath = os.path.join(OUT, f'{VARIANT}_{i:03d}.png')
    bpy.ops.render.render(write_still=True)
    print('RENDERED', scene.render.filepath, flush=True)
