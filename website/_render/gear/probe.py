import bpy, os
HERE = os.path.dirname(os.path.abspath(__file__))
bpy.ops.wm.open_mainfile(filepath=os.path.join(HERE, '..', 'mannequin', 'mannequin.blend'))
body = bpy.data.objects['Mannequin']
print('VG', len(body.vertex_groups), [g.name for g in body.vertex_groups][:200])
print('MODS', [m.type for m in body.modifiers], 'UV', [u.name for u in body.data.uv_layers])
