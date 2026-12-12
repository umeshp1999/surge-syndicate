"""SURGE DJ console stage: dark microcement surface, studio key + red/blue rims, LED spill.

python website/_render/blender.py -b -P dj_stage/bake_stage.py -- surface|glow|export|hero [--scale S] [--spp N]
surface/glow: orthographic straight-down renders of the plane (the console only casts light and shadow) = lightmaps.
export: assets/3d/dj_stage.glb. hero: reference render through the web page's own camera (view.json).
"""
import json, math, os, sys
import bpy
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
SURGE = os.path.abspath(os.path.join(HERE, '..', '..', '..'))
OUT3D = os.path.join(SURGE, 'website', 'assets', '3d')
WORK = os.path.join(HERE, 'out')
PROOF = os.path.join(SURGE, '_swarm', 'task-62')
SURFACE_Z, SIZE = -0.077, 2.4          # stage-view-core.js SURFACE_Y / SURFACE_SIZE
RED, BLUE = (1.0, 0.015, 0.022), (0.05, 0.2, 1.0)
argv = sys.argv[sys.argv.index('--') + 1:]
MODE = argv[0]


def opt(name, default):
    return type(default)(argv[argv.index(name) + 1]) if name in argv else default


bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
os.makedirs(WORK, exist_ok=True)
os.makedirs(PROOF, exist_ok=True)


def link(o):
    scene.collection.objects.link(o)
    return o


def plane(name, mat, z=SURFACE_Z):
    h = SIZE / 2
    me = bpy.data.meshes.new(name)
    me.from_pydata([(-h, -h, z), (h, -h, z), (h, h, z), (-h, h, z)], [], [[0, 1, 2, 3]])
    uv = me.uv_layers.new(name='UVMap')
    for i, c in enumerate(((0, 0), (1, 0), (1, 1), (0, 1))):
        uv.data[i].uv = c
    me.materials.append(mat)
    return link(bpy.data.objects.new(name, me))


def microcement():
    """Hand-trowelled black microcement: broad patches, trowel drag, speckle, pinholes, uneven sheen."""
    m = bpy.data.materials.new('microcement')
    m.use_nodes = True
    nt = m.node_tree
    N, L = nt.nodes.new, nt.links.new
    b = nt.nodes.get('Principled BSDF')
    co = N('ShaderNodeTexCoord').outputs['Object']

    def noise(scale, detail=6.0, rough=0.6, stretch=None, angle=0.0):
        src = co
        if stretch:
            mp = N('ShaderNodeMapping')
            mp.inputs['Rotation'].default_value = (0, 0, angle)
            mp.inputs['Scale'].default_value = stretch
            L(co, mp.inputs['Vector'])
            src = mp.outputs['Vector']
        n = N('ShaderNodeTexNoise')
        n.inputs['Scale'].default_value = scale
        n.inputs['Detail'].default_value = detail
        n.inputs['Roughness'].default_value = rough
        L(src, n.inputs['Vector'])
        return n.outputs['Fac']

    def remap(sock, a, b_, c, d):
        r = N('ShaderNodeMapRange')
        for key, val in (('From Min', a), ('From Max', b_), ('To Min', c), ('To Max', d)):
            r.inputs[key].default_value = val
        L(sock, r.inputs['Value'])
        return r.outputs['Result']

    def math_(op, x, y):
        n = N('ShaderNodeMath')
        n.operation = op
        for i, v in enumerate((x, y)):
            if isinstance(v, float):
                n.inputs[i].default_value = v
            else:
                L(v, n.inputs[i])
        return n.outputs['Value']

    patch = noise(3.1, 5.0, 0.62)
    drag = noise(9.0, 4.0, 0.6, stretch=(1.0, 3.6, 1.0), angle=math.radians(27))
    drag2 = noise(7.0, 4.0, 0.6, stretch=(3.2, 1.0, 1.0), angle=math.radians(-14))
    speck = noise(420.0, 2.0, 0.7)
    vor = N('ShaderNodeTexVoronoi')
    vor.inputs['Scale'].default_value = 140.0
    L(co, vor.inputs['Vector'])
    pore = math_('MULTIPLY', remap(vor.outputs['Distance'], 0.08, 0.16, 1.0, 0.0),
                 remap(noise(23.0), 0.55, 0.62, 0.0, 1.0))
    tone = math_('ADD', remap(patch, 0.32, 0.68, 0.0065, 0.024), remap(drag, 0.35, 0.65, -0.0035, 0.0035))
    tone = math_('ADD', tone, remap(speck, 0.3, 0.7, -0.0028, 0.0028))
    tone = math_('MULTIPLY', tone, remap(pore, 0.0, 1.0, 1.0, 0.25))
    col = N('ShaderNodeCombineColor')
    L(tone, col.inputs[0])
    L(tone, col.inputs[1])
    L(math_('MULTIPLY', tone, 1.06), col.inputs[2])
    L(col.outputs['Color'], b.inputs['Base Color'])
    rough = math_('ADD', remap(patch, 0.3, 0.7, 0.42, 0.62), remap(drag2, 0.35, 0.65, -0.09, 0.09))
    L(rough, b.inputs['Roughness'])
    b.inputs['Specular IOR Level'].default_value = 0.32
    height = math_('ADD', math_('MULTIPLY', drag, 0.55), math_('MULTIPLY', drag2, 0.35))
    height = math_('ADD', height, math_('MULTIPLY', speck, 0.09))
    height = math_('SUBTRACT', height, math_('MULTIPLY', pore, 0.5))
    bump = N('ShaderNodeBump')
    bump.inputs['Strength'].default_value = 0.55
    bump.inputs['Distance'].default_value = 0.0045
    L(height, bump.inputs['Height'])
    L(bump.outputs['Normal'], b.inputs['Normal'])
    return m


def emissive(name, path):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    b = nt.nodes.get('Principled BSDF')
    t = nt.nodes.new('ShaderNodeTexImage')
    t.image = bpy.data.images.load(path)
    t.extension = 'EXTEND'
    b.inputs['Base Color'].default_value = (0, 0, 0, 1)
    b.inputs['Specular IOR Level'].default_value = 0.0
    b.inputs['Roughness'].default_value = 1.0
    b.inputs['Emission Strength'].default_value = 1.0
    nt.links.new(t.outputs['Color'], b.inputs['Emission Color'])
    return m


def console():
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=os.path.join(OUT3D, 'dj_console.glb'))
    return [o for o in bpy.data.objects if o not in before]


def area(name, loc, size, power, color=(1, 1, 1), target=(0, 0, 0), size_y=None):
    l = bpy.data.lights.new(name, 'AREA')
    l.energy, l.color, l.size = power, color, size
    if size_y:
        l.shape, l.size_y = 'RECTANGLE', size_y
    o = link(bpy.data.objects.new(name, l))
    o.location = loc
    o.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
    o.visible_camera = False
    return o


def world(strength):
    w = bpy.data.worlds.new('w')
    scene.world = w
    w.use_nodes = True
    bg = w.node_tree.nodes.get('Background')
    bg.inputs['Color'].default_value = (0.5, 0.53, 0.6, 1)
    bg.inputs['Strength'].default_value = strength


def studio():
    world(0.02)
    area('key', (-0.18, 0.28, 1.25), 0.8, 9.0, (1.0, 0.96, 0.92), target=(-0.05, 0.02, -0.05))
    area('fill', (0.35, -0.6, 1.0), 0.9, 2.2, (0.85, 0.9, 1.0))
    area('rim_blue', (-0.78, 0.36, 0.13), 0.5, 3.6, BLUE, target=(-0.2, 0.0, -0.05), size_y=0.07)
    area('rim_red', (0.78, 0.36, 0.13), 0.5, 2.3, RED, target=(0.2, 0.0, -0.05), size_y=0.07)


# LED spill pools just outside the console, under the deck pads and behind the screen
SPILL = {
    'd1': [((-0.30, -0.262, -0.028), (-0.33, -0.34, -0.077), 0.17), ((-0.392, -0.13, -0.028), (-0.47, -0.15, -0.077), 0.12)],
    'screen': [((0.02, 0.262, 0.005), (0.02, 0.36, -0.077), 0.22)],
    'd2': [((0.30, -0.262, -0.028), (0.33, -0.34, -0.077), 0.17), ((0.392, -0.13, -0.028), (0.47, -0.15, -0.077), 0.12)],
}
SPILL_W = {'d1': 0.55, 'screen': 0.7, 'd2': 0.55}
SPILL_COL = {'d1': RED, 'screen': BLUE, 'd2': RED}


def spill(zone, color, power):
    for i, (loc, tgt, size) in enumerate(SPILL[zone]):
        area('spill_%s_%d' % (zone, i), loc, size, power, color, target=tgt, size_y=0.012)


def gpu():
    scene.render.engine = 'CYCLES'
    prefs = bpy.context.preferences.addons['cycles'].preferences
    for t in ('OPTIX', 'HIP', 'CUDA'):
        try:
            prefs.compute_device_type = t
            prefs.get_devices()
        except Exception:
            continue
        if any(d.type == t for d in prefs.devices):
            for d in prefs.devices:
                d.use = d.type == t
            scene.cycles.device = 'GPU'
            print('DEVICE', t)
            return
    print('DEVICE CPU')


def camera(name='cam'):
    cam = bpy.data.cameras.new(name)
    cam.clip_start = 0.01
    o = link(bpy.data.objects.new(name, cam))
    scene.camera = o
    return o


def shoot(path, w, h, spp, view='AgX', look='AgX - Medium High Contrast'):
    scene.render.resolution_x, scene.render.resolution_y = w, h
    scene.cycles.samples = spp
    scene.cycles.use_denoising = True
    scene.view_settings.view_transform = view
    scene.view_settings.look = look
    scene.render.filepath = path
    scene.render.image_settings.file_format = 'PNG'
    bpy.ops.render.render(write_still=True)
    print('RENDER', path)


def topdown_rig():
    plane('surface', microcement())
    for o in console():
        o.visible_camera = False       # it only shadows, occludes and reflects
    c = camera()
    c.location = (0, 0, 2.0)
    c.data.type, c.data.ortho_scale = 'ORTHO', SIZE


if MODE == 'surface':
    gpu()
    topdown_rig()
    studio()
    px = int(4096 * opt('--scale', 1.0))
    shoot(os.path.join(WORK, 'surface_raw.png'), px, px, opt('--spp', 64))

elif MODE == 'glow':
    gpu()
    topdown_rig()
    world(0.0)
    px = int(1024 * opt('--scale', 1.0))
    for zone in SPILL:
        for o in [o for o in scene.collection.objects if o.type == 'LIGHT']:
            bpy.data.objects.remove(o)
        spill(zone, (1, 1, 1), SPILL_W[zone])
        shoot(os.path.join(WORK, 'glow_%s.png' % zone), px, px, opt('--spp', 48), 'Standard', 'None')

elif MODE == 'export':
    a = plane('stage_surface', emissive('stage_surface', os.path.join(WORK, 'surface.jpg')))
    g = plane('stage_glow', emissive('stage_glow', os.path.join(WORK, 'glow.jpg')), z=SURFACE_Z + 0.0003)
    glb = os.path.join(OUT3D, 'dj_stage.glb')
    bpy.ops.export_scene.gltf(filepath=glb, export_format='GLB', export_yup=True, export_image_format='AUTO',
                              export_cameras=False, export_lights=False)
    print('GLB', glb, os.path.getsize(glb))

elif MODE == 'hero':
    gpu()
    plane('surface', microcement())
    objs = console()
    studio()
    for zone in SPILL:
        spill(zone, SPILL_COL[zone], SPILL_W[zone] * 0.6)
    # playing state: a few pads lit on each deck
    for name, s in (('pad_d1_pad_1', 2.6), ('pad_d1_pad_2', 1.6), ('pad_d1_pad_5', 2.6), ('pad_d2_pad_3', 2.6), ('pad_d2_pad_8', 1.6)):
        bpy.data.materials[name].node_tree.nodes['Principled BSDF'].inputs['Emission Strength'].default_value = s
    view = json.load(open(os.path.join(PROOF, 'view.json')))[opt('--view', 'top')]
    to_bl = lambda p: Vector((p[0], -p[2], p[1]))      # glTF y-up -> Blender z-up
    c = camera()
    c.location = to_bl(view['position'])
    fwd = (to_bl(view['target']) - c.location).normalized()
    up = to_bl(view['up']).normalized()
    right = fwd.cross(up).normalized()
    from mathutils import Matrix
    c.rotation_euler = Matrix((right, right.cross(fwd), -fwd)).transposed().to_euler()
    c.data.sensor_fit = 'VERTICAL'
    c.data.angle_y = math.radians(view['fov'])
    s = opt('--scale', 1.0)
    shoot(os.path.join(PROOF, opt('--name', 'render_top_cycles.png')), int(2560 * s), int(1600 * s), opt('--spp', 160))
