# Build tank_v2/tank_render.blend for render_product.py: built tank mesh + the SAME atlas textures the web GLB uses,
# as a Principled jersey (true black, neutral silver plastisol, dark-grey sheen).
# python blender.py -b tank_v3/tank_built.blend -P make_tank_render_v3.py -- tank_v3/tank_render.blend
import bpy, sys, os
out = os.path.abspath(sys.argv[sys.argv.index('--') + 1])
A = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'assets', '3d'))
T = bpy.data.objects['Tank']
for o in list(bpy.data.objects):
    if o.name != 'Tank': bpy.data.objects.remove(o)
def img(n, cs):
    i = bpy.data.images.load(os.path.join(A, n)); i.colorspace_settings.name = cs; i.pack(); return i
mat = bpy.data.materials.new('jersey'); mat.use_nodes = True; nt = mat.node_tree; nt.nodes.clear()
N = nt.nodes.new; Lk = nt.links.new
uvn = N('ShaderNodeUVMap'); uvn.uv_map = 'UVMap'
def tex(name, cs, y):
    t = N('ShaderNodeTexImage'); t.image = img(name, cs); t.location = (-700, y); t.extension = 'EXTEND'; Lk(uvn.outputs[0], t.inputs[0]); return t
col = tex('tank_thorn_color.webp', 'sRGB', 300); orm = tex('tank_thorn_orm.webp', 'Non-Color', 0); nrm = tex('tank_thorn_normal.webp', 'Non-Color', -300)
sep = N('ShaderNodeSeparateColor'); Lk(orm.outputs[0], sep.inputs[0])
mix = N('ShaderNodeMix'); mix.data_type = 'RGBA'; mix.blend_type = 'MULTIPLY'; mix.inputs[0].default_value = 1.0
Lk(col.outputs[0], mix.inputs[6]); Lk(sep.outputs[0], mix.inputs[7])     # albedo x AO
nm = N('ShaderNodeNormalMap'); nm.inputs['Strength'].default_value = 0.9; Lk(nrm.outputs[0], nm.inputs['Color'])
p = N('ShaderNodeBsdfPrincipled'); outn = N('ShaderNodeOutputMaterial')
Lk(mix.outputs[2], p.inputs['Base Color']); Lk(sep.outputs[1], p.inputs['Roughness']); mm = N('ShaderNodeMath'); mm.operation = 'MULTIPLY'; mm.inputs[1].default_value = 1.0   # v3: atlas ink metal is already .18 (satin plastisol); v2 note: web used .55 under a dim env; in the red/blue rig full metal mirrors the red kick and tints the print salmon
Lk(sep.outputs[2], mm.inputs[0]); Lk(mm.outputs[0], p.inputs['Metallic']); Lk(nm.outputs[0], p.inputs['Normal'])
p.inputs['Sheen Weight'].default_value = 0.15; p.inputs['Sheen Roughness'].default_value = 0.85; p.inputs['Sheen Tint'].default_value = (0.08, 0.08, 0.08, 1)
# v3: cotton jersey has almost no specular. At the default level .5 the rough 4% lobe mirrored the rig's red HDRI card
# (radiance 90) across the whole face -> maroon wash. Fabric .08, ink .5 (ink mask = ORM metal channel, .18 on ink).
mr = N('ShaderNodeMapRange'); mr.inputs['From Min'].default_value = 0.0; mr.inputs['From Max'].default_value = 0.18
mr.inputs['To Min'].default_value = 0.08; mr.inputs['To Max'].default_value = 0.25; mr.clamp = True   # ink .25: at .5 it picked up the red card (pink print)
Lk(sep.outputs[2], mr.inputs['Value']); Lk(mr.outputs['Result'], p.inputs['Specular IOR Level'])
Lk(p.outputs[0], outn.inputs[0])
T.data.materials.clear(); T.data.materials.append(mat)
for pl in T.data.polygons: pl.use_smooth = True
sub = T.modifiers.new('sub', 'SUBSURF'); sub.levels = 0; sub.render_levels = 1
bpy.ops.wm.save_as_mainfile(filepath=out)
print('RENDER_BLEND', out, len(T.data.vertices))
