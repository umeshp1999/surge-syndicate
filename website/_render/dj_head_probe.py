import bpy
bpy.ops.wm.open_mainfile(filepath=r"C:\Users\User\Desktop\surge\website\_render\mannequin\mannequin.blend")
for o in bpy.data.objects:
    print("OBJ", o.name, o.type, tuple(round(x, 3) for x in o.dimensions), len(o.data.vertices) if o.type == 'MESH' else '', [m.name for m in o.data.materials] if o.type == 'MESH' else '')
    if o.type == 'MESH':
        zs = [v.co.z for v in o.data.vertices]; print("  z", min(zs), max(zs))
print("ENGINE", bpy.context.scene.render.engine)
