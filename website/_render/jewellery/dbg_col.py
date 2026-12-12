import bpy, sys
bpy.ops.wm.open_mainfile(filepath=sys.argv[sys.argv.index('--') + 1])
for o in bpy.data.objects:
    me = o.data
    print('OBJ', o.name, len(me.vertices), [a.name for a in me.color_attributes])
    ca = me.color_attributes.get('Col')
    if ca:
        import array
        vals = [ca.data[i].color[0] for i in range(len(ca.data))]
        dark = sum(1 for v in vals if v < 0.3)
        print('  Col r min/max', min(vals), max(vals), 'dark verts', dark, 'of', len(vals))
    for m in me.materials:
        print('  mat', m.name, [n.bl_idname + ':' + (getattr(n, 'layer_name', '') or '') for n in m.node_tree.nodes])
