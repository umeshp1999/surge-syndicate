# Print the bone material's Principled inputs as saved in pendant.blend (task 17 colour-cast diagnosis)
import bpy
m = bpy.data.materials.get('bone_resin')
b = m.node_tree.nodes['Principled BSDF']
for i in b.inputs:
    v = getattr(i, 'default_value', None)
    try: v = tuple(v)
    except TypeError: pass
    print('IN', i.name, v)
