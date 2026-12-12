"""one-off: swap gloves / harness / boots to leather v2 + edge wear + push-out (task 34 send-back)"""
import os
HERE = os.path.dirname(os.path.abspath(__file__))


def patch(fn, pairs):
    p = os.path.join(HERE, fn); s = open(p, encoding='utf-8').read()
    for a, b in pairs:
        assert s.count(a) == 1, (fn, a[:60], s.count(a))
        s = s.replace(a, b)
    open(p, 'w', encoding='utf-8', newline='\n').write(s)


patch('items_limbs.py', [
    # ---- gloves
    ("""    leather = pbr('glv_leather', (0.018, 0.016, 0.015), 0.48, height=G.leather_grain(512, 34, 61), nstr=1.6, spec=0.2, col_var=0.55, seed=61)
    edge = pbr('glv_edge', (0.035, 0.030, 0.028), 0.75, spec=0.1, seed=62)
""", """    hide = leather('glv_leather', (0.047, 0.041, 0.037), 18, 61, rough=0.47)
    edge = leather('glv_edge', (0.040, 0.029, 0.022), 12, 62, rough=0.34, nstr=0.6, coat=0.3, coat_rough=0.22, size=512)   # burnished
"""),
    ("shell = submesh(body, kv, 'glove', leather, offset=0.0022, smooth_it=2)", "shell = submesh(body, kv, 'glove', hide, offset=0.0022, smooth_it=2)"),
    ("parts.append(strap('wrist', ring, rn, 0.024, 0.0038, leather, tile=0.022))", "parts.append(strap('wrist', ring, rn, 0.024, 0.0038, hide, tile=0.022, edge=edge))"),
    ("""    lp = on_back(hco[seeds].mean(axis=0) + finger_dir * 0.066, 0.0016)
    parts = [p for p in parts if p]
    left = join('glove_L', parts)
""", """    parts = [p for p in parts if p]
    kq = [Vector(k[1]) for k in knuckles]
    rub = lambda p: 0.2 * max(0.0, 1 - min((p - q).length for q in kq) / 0.022)   # leather scuffs round the knuckle plates
    for i, o in enumerate(parts):
        if o.data.materials[0] in (hide, edge):
            wear(o, 61 + i, base=0.4 if o.data.materials[0] == hide else 0.6, gain=0.7, extra=rub)
    left = join('glove_L', parts)
    body.fit['gloves'] = fit_to_skin(body, [left], mirrored=True)
"""),
    # ---- boots
    ("""    upper_m = pbr('boot_leather', (0.055, 0.052, 0.049), 0.46, height=G.leather_grain(512, 30, 71), nstr=1.5, spec=0.22, col_var=0.3, seed=71, vcol=True)
    cap_m = pbr('boot_cap', (0.055, 0.052, 0.049), 0.36, height=G.leather_grain(512, 44, 72), nstr=0.9, spec=0.24, col_var=0.2, seed=72, vcol=True)
""", """    upper_m = leather('boot_leather', (0.050, 0.046, 0.042), 20, 71, rough=0.47, nstr=1.6)
    cap_m = leather('boot_cap', (0.050, 0.046, 0.042), 30, 72, rough=0.38, nstr=1.0, coat=0.2, coat_rough=0.2)   # polished toe
    edge_m = leather('boot_edge', (0.045, 0.034, 0.026), 14, 77, rough=0.34, nstr=0.6, coat=0.3, coat_rough=0.22, size=512)
"""),
    ("""    def scuff(o, base, seed, zlo=None):
        rng = np.random.default_rng(seed)
        me = o.data
        ca = me.color_attributes.get('Col') or me.color_attributes.new('Col', 'BYTE_COLOR', 'CORNER')
        from mathutils import noise
        vals = np.empty((len(me.loops), 4), np.float32)
        for li, lp in enumerate(me.loops):
            p = me.vertices[lp.vertex_index].co
            sk = p.x * fwd[0] + p.y * fwd[1]
            u = (sk - s0) / (s1 - s0)
            region = max(0.0, (u - 0.82) / 0.2) + max(0.0, (0.14 - u) / 0.2) + 0.8 * max(0.0, (0.035 - p.z) / 0.04) * (p.z > -0.02) + 0.12
            n1 = noise.fractal(p * 95, 0.6, 2.0, 5, noise_basis='PERLIN_NEW')
            n2 = noise.noise(Vector((p.x * 700, p.y * 60, p.z * 500)), noise_basis='PERLIN_NEW')
            v = base + max(0.0, n1 - 0.05) * region * 2.2 + max(0.0, n2 - 0.25) * region * 2.4
            v = min(v, 1.0)
            vals[li] = (v, v * 0.985, v * 0.96, 1.0)
        ca.data.foreach_set('color', vals.ravel())
""", """    def scuff(o, base, seed):
        from mathutils import noise

        def kicks(p):   # toe, heel and lower edge take the knocks: fine streaks, little cloudiness
            u = (p.x * fwd[0] + p.y * fwd[1] - s0) / (s1 - s0)
            region = max(0.0, (u - 0.84) / 0.2) + max(0.0, (0.12 - u) / 0.2) + 0.6 * max(0.0, (0.03 - p.z) / 0.04) * (p.z > -0.02)
            n1 = noise.fractal(p * 130, 0.6, 2.0, 4, noise_basis='PERLIN_NEW')
            n2 = noise.noise(Vector((p.x * 800, p.y * 70, p.z * 600)), noise_basis='PERLIN_NEW')
            return region * (max(0.0, n1 - 0.2) * 0.7 + max(0.0, n2 - 0.3) * 2.0)
        wear(o, seed, base=base, gain=0.55, extra=kicks)
"""),
    ("parts.append(strap('welt', welt, [np.array((0, 0, 1.0))] * len(welt), 0.0085, 0.004, upper_m)); scuff(parts[-1], 0.36, 10)",
     "parts.append(strap('welt', welt, [np.array((0, 0, 1.0))] * len(welt), 0.0085, 0.004, upper_m, edge=edge_m)); scuff(parts[-1], 0.36, 10)"),
    ("m.name.startswith(('boot_leather', 'boot_cap', 'boot_rubber'))", "m.name.startswith(('boot_leather', 'boot_cap', 'boot_rubber', 'boot_edge'))"),
    ("""    left = join('boot_L', parts)
""", """    left = join('boot_L', parts)
    body.fit['boots'] = fit_to_skin(body, [left], mirrored=True)
"""),
])

patch('items_torso.py', [
    ("""    leather = pbr('har_leather', (0.017, 0.015, 0.014), 0.45, height=G.leather_grain(512, 30, 41), nstr=1.8, spec=0.22, col_var=0.6, seed=41)
    thread""", """    hide = leather('har_leather', (0.045, 0.039, 0.035), 22, 41, rough=0.46)
    edge = leather('har_edge', (0.040, 0.029, 0.022), 14, 45, rough=0.34, nstr=0.6, coat=0.3, coat_rough=0.22, size=512)   # burnished
    thread"""),
    ("parts.append(strap(name, path, nrm, w, T, leather, tile=0.03))", "parts.append(strap(name, path, nrm, w, T, hide, tile=0.03, edge=edge))"),
    ("(0.020, 0.006, 0.028), leather, rot=", "(0.020, 0.006, 0.028), hide, rot="),
    ("""    parts = [p for p in parts if p]
    return parts, parts
""" if False else """                parts.append(tube('lattice', pts, 0.0019, black, sides=6))
""", """                parts.append(tube('lattice', pts, 0.0019, black, sides=6))
"""),
])
s = os.path.join(HERE, 'items_torso.py')
t = open(s, encoding='utf-8').read()
tail = "    parts = [p for p in parts if p]\n    return parts, parts\n"
assert t.endswith(tail)
open(s, 'w', encoding='utf-8', newline='\n').write(t[:-len(tail)] + """    parts = [p for p in parts if p]
    for i, o in enumerate(parts):
        if o.data.materials[0] == hide:
            wear(o, 41 + i, base=0.4, gain=0.7)
    return parts, parts
""")

patch('build_gear.py', [
    ("""            if i % 7 == 0:
                loc, n, _, d = body.bvh.find_nearest(p)
                total += 1
                if (p - loc).dot(n) < -0.002:
                    inside += 1
""", """            loc, n, _, d = body.bvh.find_nearest(p)
            total += 1
            if (p - loc).dot(n) < -0.002:
                inside += 1
"""),
    ("size_mm=[round(float(x) * 1000, 1) for x in hi - lo], sampled_verts=total,", "size_mm=[round(float(x) * 1000, 1) for x in hi - lo], checked_verts=total,"),
    ("""    bpy.context.view_layer.update()
    report[name] = stats(body, item)
""", """    bpy.context.view_layer.update()
    if name not in body.fit:   # gloves / boots are fitted inside their builder, before mirroring
        body.fit[name] = C.fit_to_skin(body, item)
    bpy.context.view_layer.update()
    report[name] = stats(body, item)
    report[name]['pushed_out'] = body.fit[name][0]
"""),
])
patch('gear_common.py', [
    ("""        bpy.data.objects.remove(o)

    def nearest""", """        bpy.data.objects.remove(o)
        s.fit = {}   # item -> [verts under the skin before push-out, after]

    def nearest"""),
])
print('patched')
