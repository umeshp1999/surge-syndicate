# From tank_sim.blend: bake AO into the atlas space and export a web GLB (geometry + pattern UVs).
# blender -b tank/tank_sim.blend -P build_tank.py -- <out_dir> [ao_size]
import bpy, sys, os
argv = sys.argv[sys.argv.index('--') + 1:]
OUT = os.path.abspath(argv[0]); AO = int(argv[1]) if len(argv) > 1 else 2048
scn = bpy.context.scene
for o in list(bpy.data.objects):
    if o.name != 'Tank': bpy.data.objects.remove(o)
T = bpy.data.objects['Tank']; T.modifiers.clear()
bpy.context.view_layer.objects.active = T; T.select_set(True)
# light smoothing pass so the web mesh has no sim jitter
sm = T.modifiers.new('sm', 'CORRECTIVE_SMOOTH'); sm.factor = 0.35; sm.iterations = 3; sm.use_only_smooth = True
bpy.ops.object.modifier_apply(modifier='sm')
img = bpy.data.images.new('ao', AO, AO, alpha=False); img.generated_color = (1, 1, 1, 1)
mat = bpy.data.materials.new('bake'); mat.use_nodes = True; nt = mat.node_tree
tex = nt.nodes.new('ShaderNodeTexImage'); tex.image = img; nt.nodes.active = tex
T.data.materials.clear(); T.data.materials.append(mat)
scn.render.engine = 'CYCLES'; scn.cycles.samples = 128; scn.cycles.device = 'GPU'
try:
    pr = bpy.context.preferences.addons['cycles'].preferences; pr.compute_device_type = 'OPTIX'; pr.get_devices()
    for d in pr.devices: d.use = True
except Exception: pass
scn.world = bpy.data.worlds.new('w')
scn.render.bake.margin = 12
bpy.ops.object.bake(type='AO')
img.filepath_raw = os.path.join(OUT, 'ao.png'); img.file_format = 'PNG'; img.save()
T.data.materials.clear()
bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, 'tank.glb'), use_selection=True, export_materials='NONE',
                          export_normals=True, export_texcoords=True, export_apply=True, export_yup=True)
print('BUILT', len(T.data.vertices), 'verts', len(T.data.polygons), 'faces')
