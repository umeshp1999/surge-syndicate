# Workbench turn-round of the mannequin wearing worn GLBs (task 119): 0/90/180/270 degrees + optional zoom crop.
# python website/_render/blender.py -b -P worn/render_worn.py -- <out_dir> <tag> <glb,glb,...> [mannequin.glb] [zoom=full|upper|lower|head|feet]
import bpy, sys, os, math
from mathutils import Vector

argv = sys.argv[sys.argv.index('--') + 1:]
OUT = os.path.abspath(argv[0]); TAG = argv[1]; GLBS = [a for a in argv[2].split(',') if a]
MAN = argv[3] if len(argv) > 3 and argv[3] != '-' else None
ZOOM = argv[4] if len(argv) > 4 else 'full'
HERE = os.path.dirname(os.path.abspath(__file__)); A3D = os.path.normpath(os.path.join(HERE, '..', '..', 'assets', '3d'))
os.makedirs(OUT, exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
scn = bpy.context.scene


def load(path):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=path)
    return [o for o in bpy.data.objects if o not in before]


man = load(os.path.join(A3D, MAN or 'mannequin.glb'))
for o in man:
    if o.type == 'MESH':
        for s in o.material_slots: s.material.diffuse_color = (0.55, 0.57, 0.6, 1)
objs = []
for g in GLBS:
    p = g if os.path.isabs(g) else os.path.join(A3D, g)
    objs += load(p)
scn.render.engine = 'BLENDER_WORKBENCH'
sh = scn.display.shading
sh.light = 'STUDIO'; sh.color_type = 'TEXTURE'; sh.show_cavity = True; sh.cavity_type = 'BOTH'; sh.show_shadows = False
sh.background_type = 'VIEWPORT'; sh.background_color = (0.10, 0.10, 0.12)
scn.display.shading.studio_light = 'studio.sl'
scn.render.resolution_x, scn.render.resolution_y = 640, 900
scn.render.film_transparent = False
world = bpy.data.worlds.new('w'); scn.world = world
ZOOMS = {'full': (0.93, 2.05), 'upper': (1.32, 1.1), 'lower': (0.55, 1.15), 'head': (1.68, 0.55), 'feet': (0.15, 0.55), 'hem': (0.92, 0.7), 'torso': (1.3, 0.8)}
zc, scale = ZOOMS[ZOOM]
cam = bpy.data.cameras.new('cam'); cam.type = 'ORTHO'; cam.ortho_scale = scale
C = bpy.data.objects.new('cam', cam); scn.collection.objects.link(C); scn.camera = C
if ZOOM != 'full': scn.render.resolution_x, scn.render.resolution_y = 900, 900
for az in (0, 90, 180, 270):
    a = math.radians(az)
    C.location = (math.sin(a) * 6, -math.cos(a) * 6, zc + (0.0 if ZOOM == 'full' else 0.0))
    C.rotation_euler = (math.radians(90), 0, a)
    scn.render.filepath = os.path.join(OUT, '%s_%03d.png' % (TAG, az)); bpy.ops.render.render(write_still=True)
print('RENDERED', TAG, len(objs), 'objects')
