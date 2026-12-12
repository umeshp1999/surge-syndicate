# Task 34 Blender helpers: mannequin fit (BVH), materials, mesh makers. Mannequin frame: Z up, faces -Y, 1.86 m.
import bpy, bmesh, math, os, sys
import numpy as np
from mathutils import Vector, Matrix
from mathutils.bvhtree import BVHTree
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE); sys.path.insert(0, os.path.join(HERE, '..', 'headwear'))
import gear_core as G
import hw_common as H

ROOT = os.path.normpath(os.path.join(HERE, '..', '..', '..'))
OUT = os.path.join(HERE, 'out')
TEX = os.path.join(OUT, 'tex')
os.makedirs(TEX, exist_ok=True)
AXIS_Y = 0.121   # torso / head vertical axis


class Body:
    """the MPFB mannequin: vertex / normal arrays, faces and a BVH"""
    def __init__(s):
        with bpy.data.libraries.load(os.path.join(HERE, '..', 'mannequin', 'mannequin.blend'), link=False) as (src, dst):
            dst.objects = ['Mannequin']
        o = dst.objects[0]; me = o.data
        s.co = np.array([o.matrix_world @ v.co for v in me.vertices], float)
        s.no = np.array([v.normal for v in me.vertices], float)
        s.faces = [list(p.vertices) for p in me.polygons]
        s.edges = [tuple(e.vertices) for e in me.edges]
        s.bvh = BVHTree.FromPolygons([Vector(p) for p in s.co], s.faces)
        bpy.data.objects.remove(o)
        s.fit = {}   # item -> [verts under the skin before push-out, after]

    def nearest(s, p, off):
        """(point lifted `off` above the skin, outward normal)"""
        loc, n, _, _ = s.bvh.find_nearest(Vector(p))
        if (Vector(p) - loc).dot(n) < 0 and (Vector(p) - loc).length > 0.03:
            n = n  # deep inside: still push along the face normal
        return np.array(loc + n * off), np.array(n)

    def drape(s, ctrl, off, step=0.008, smooth=4, per=16, closed=False):
        """smooth path through `ctrl` (a little outside the body), lifted `off` above the skin. returns pts, normals"""
        path = G.resample(G.catmull(ctrl, per, closed), step)
        pts = np.array([s.nearest(p, off)[0] for p in path])
        nrm = np.array([s.nearest(p, off)[1] for p in path])
        for _ in range(smooth):
            a, b = pts.copy(), nrm.copy()
            a[1:-1] = (pts[:-2] + 2 * pts[1:-1] + pts[2:]) / 4; b[1:-1] = (nrm[:-2] + 2 * nrm[1:-1] + nrm[2:]) / 4
            pts, nrm = a, b
        out = []
        for p, n in zip(pts, nrm / np.linalg.norm(nrm, axis=1, keepdims=True)):
            loc, fn, _, _ = s.bvh.find_nearest(Vector(p))
            h = (Vector(p) - loc).dot(fn)
            out.append(p + n * max(0.0, off - h))    # never sink below the requested lift
        return np.array(out), nrm / np.linalg.norm(nrm, axis=1, keepdims=True)

    def ring(s, z, off, n=96, a0=0.0, a1=2 * math.pi, axis=(0.0, AXIS_Y)):
        """radial ray from the torso axis outward; angle 0 = front (-Y), +pi/2 = +X"""
        pts, nrm = [], []
        for a in np.linspace(a0, a1, n):
            d = Vector((math.sin(a), -math.cos(a), 0))
            hit, fn, _, _ = s.bvh.ray_cast(Vector((axis[0], axis[1], z)), d)
            if hit is None:
                hit = Vector((axis[0], axis[1], z)) + d * 0.12; fn = d
            pts.append(np.array(hit + d * off)); nrm.append(np.array(d))
        pts = np.array(pts)
        closed = abs(a1 - a0 - 2 * math.pi) < 1e-6
        for _ in range(3):
            a = pts.copy(); a[1:-1] = (pts[:-2] + 2 * pts[1:-1] + pts[2:]) / 4
            if closed:
                a[0] = a[-1] = (pts[1] + 2 * pts[0] + pts[-2]) / 4
            pts = a
        return pts, np.array(nrm)

    def front(s, x, z, off):
        hit, fn, _, _ = s.bvh.ray_cast(Vector((x, -1.0, z)), Vector((0, 1, 0)))
        if hit is None:
            return s.nearest((x, 0.0, z), off)
        return np.array(hit + Vector((0, -off, 0))), np.array(fn)


# ---------------------------------------------------------------- materials (image based, so they survive glTF export)
def _img(name, arr, noncolor):
    return H.save_img(name, arr, os.path.join(TEX, name + '.png'), noncolor)


def pbr(name, rgb, rough, height=None, nstr=1.0, metal=0.0, spec=0.3, sheen=0.0, rough_var=0.06, col_var=0.25, seed=1, vcol=False, size=512):
    """colour + roughness + normal images built from a tiling height field"""
    m, nt, b = H.principled(name)
    h = height if height is not None else H.pnoise(size, size, 6, seed) * 0.15 + 0.5
    n = h.shape[0]
    noise = H.pnoise(n, n, n / 24, seed + 7)
    lin = np.array(rgb, float) * (1 + col_var * ((h - h.mean()) + 0.25 * noise))[..., None]
    lin = np.clip(lin, 0, 1)
    srgb = np.where(lin <= 0.0031308, lin * 12.92, 1.055 * np.power(lin, 1 / 2.4) - 0.055)
    ct = H.img_node(nt, _img(name + '_col', srgb, False))
    if vcol:
        ca = nt.nodes.new('ShaderNodeVertexColor'); ca.layer_name = 'Col'
        mx = nt.nodes.new('ShaderNodeMix'); mx.data_type = 'RGBA'; mx.blend_type = 'MULTIPLY'; mx.inputs['Factor'].default_value = 1.0
        nt.links.new(ct.outputs['Color'], mx.inputs['A']); nt.links.new(ca.outputs['Color'], mx.inputs['B'])
        nt.links.new(mx.outputs['Result'], b.inputs['Base Color'])
    else:
        nt.links.new(ct.outputs['Color'], b.inputs['Base Color'])
    r = np.clip(rough + rough_var * (noise * 0.6 - (h - h.mean()) * 2), 0.02, 1)
    rm = np.dstack([np.zeros_like(r), r, np.full_like(r, metal)])
    rt = H.img_node(nt, _img(name + '_rm', rm, True))
    sep = nt.nodes.new('ShaderNodeSeparateColor'); nt.links.new(rt.outputs['Color'], sep.inputs['Color'])
    nt.links.new(sep.outputs['Green'], b.inputs['Roughness']); nt.links.new(sep.outputs['Blue'], b.inputs['Metallic'])
    if height is not None:
        H.normal_node(nt, b, _img(name + '_nrm', H.height_to_normal(h, nstr * n / 512), True), 1.0)
    H.set_in(b, 'Specular IOR Level', spec)
    if sheen:
        H.set_in(b, 'Sheen Weight', sheen); H.set_in(b, 'Sheen Roughness', 0.45); H.set_in(b, 'Sheen Tint', (0.25, 0.25, 0.27, 1))
    return m


def leather(name, rgb, cells, seed, rough=0.46, nstr=1.5, spec=0.24, coat=0.12, coat_rough=0.3, size=1024):
    """1024 px grain + pore + crease normal, roughness that follows the creases, a thin clearcoat, and vertex colour 'Col' for edge wear.
    `rgb` is the colour of fully rubbed leather (Col = 1); clean leather gets Col ~0.4 (see wear())"""
    m, nt, b = H.principled(name)
    h, r = G.leather_maps(size, cells, seed, rough)
    tone = H.pnoise(size, size, size / 12, seed + 7)
    lin = np.clip(np.array(rgb, float) * (1 + 0.16 * (h - h.mean()) + 0.07 * tone)[..., None], 0, 1)
    srgb = np.where(lin <= 0.0031308, lin * 12.92, 1.055 * np.power(lin, 1 / 2.4) - 0.055)
    ct = H.img_node(nt, _img(name + '_col', srgb, False))
    ca = nt.nodes.new('ShaderNodeVertexColor'); ca.layer_name = 'Col'
    mx = nt.nodes.new('ShaderNodeMix'); mx.data_type = 'RGBA'; mx.blend_type = 'MULTIPLY'; mx.inputs['Factor'].default_value = 1.0
    nt.links.new(ct.outputs['Color'], mx.inputs['A']); nt.links.new(ca.outputs['Color'], mx.inputs['B'])
    nt.links.new(mx.outputs['Result'], b.inputs['Base Color'])
    rt = H.img_node(nt, _img(name + '_rm', np.dstack([np.zeros_like(r), r, np.zeros_like(r)]), True))
    sep = nt.nodes.new('ShaderNodeSeparateColor'); nt.links.new(rt.outputs['Color'], sep.inputs['Color'])
    nt.links.new(sep.outputs['Green'], b.inputs['Roughness']); nt.links.new(sep.outputs['Blue'], b.inputs['Metallic'])
    H.normal_node(nt, b, _img(name + '_nrm', H.height_to_normal(h, nstr * size / 512), True), 1.0)
    H.set_in(b, 'Specular IOR Level', spec)
    H.set_in(b, 'Coat Weight', coat); H.set_in(b, 'Coat Roughness', coat_rough)
    return m


def wear(o, seed, base=0.4, gain=0.6, extra=None):
    """write vertex colour 'Col': clean = base, rubbed convex edges rise towards 1 in broken patches. extra(point) adds scuffs"""
    from mathutils import noise
    me = o.data
    co = np.array([v.co for v in me.vertices]); no = np.array([v.normal for v in me.vertices])
    w = G.edge_wear(co, no, [tuple(e.vertices) for e in me.edges], start=0.09)
    val = np.empty(len(co))
    for i, v in enumerate(me.vertices):
        p = v.co
        patch = min(1.0, max(0.0, 0.55 + 1.3 * noise.noise(p * 140 + Vector((seed, 0, 0)), noise_basis='PERLIN_NEW')))
        val[i] = min(1.0, base + (1 - base) * gain * w[i] * patch + (extra(p) if extra else 0.0))
    ca = me.color_attributes.get('Col') or me.color_attributes.new('Col', 'BYTE_COLOR', 'CORNER')
    vals = np.empty((len(me.loops), 4), np.float32)
    for li, lp in enumerate(me.loops):
        v = val[lp.vertex_index]
        vals[li] = (v, v * 0.985, v * 0.96, 1.0)
    ca.data.foreach_set('color', vals.ravel())


def fit_to_skin(body, objs, mirrored=False):
    """push every vertex that sits > 2 mm under the mannequin skin back out. mirrored=True also clears the X-mirrored copy
    (the right glove / boot is an instance of the left in the GLB). returns [under before, under after]"""
    def query(sign):
        def q(p):
            loc, n, _, _ = body.bvh.find_nearest(Vector((p[0] * sign, p[1], p[2])))
            return np.array((loc[0] * sign, loc[1], loc[2])), np.array((n[0] * sign, n[1], n[2]))
        return q
    total = [0, 0]
    for o in objs:
        me = o.data; mw = o.matrix_world; inv = mw.inverted()
        pts = np.array([mw @ v.co for v in me.vertices], float)
        for sign in ((1, -1) if mirrored else (1,)):
            pts, before, after = G.push_out(pts, query(sign))
            total[0] += before; total[1] += after
        for v, p in zip(me.vertices, pts):
            v.co = inv @ Vector(p)
        me.update()
    return total


def chrome(name='chrome', rough=0.07, rgb=(0.82, 0.82, 0.85), seed=21):
    """never mirror-perfect: scratch + fingerprint roughness"""
    n = 512
    sm = H.pnoise(n, n, 40, seed); sc = np.clip(H.pnoise(n, n, 1.2, seed + 1) - 2.2, 0, 1)
    r = np.clip(rough + 0.035 * np.clip(sm, -1, 2) + 0.15 * sc, 0.02, 0.6)
    m, nt, b = H.principled(name)
    H.set_in(b, 'Base Color', (*rgb, 1)); H.set_in(b, 'Metallic', 1.0)
    rm = np.dstack([np.zeros_like(r), r, np.ones_like(r)])
    rt = H.img_node(nt, _img(name + '_rm', rm, True))
    sep = nt.nodes.new('ShaderNodeSeparateColor'); nt.links.new(rt.outputs['Color'], sep.inputs['Color'])
    nt.links.new(sep.outputs['Green'], b.inputs['Roughness'])
    return m


def decal(name, png, rgb=None, rough=0.6, metal=0.0):
    """alpha-clipped print / etching from an existing brand PNG (optionally recoloured)"""
    src = bpy.data.images.load(png)
    w, h = src.size
    px = np.empty(w * h * 4, np.float32); src.pixels.foreach_get(px); px = px.reshape(h, w, 4)
    if rgb is not None:
        alpha = px[..., 3] if px[..., 3].min() < 0.5 else px[..., :3].max(axis=2)
        a = G.decal_alpha(alpha, 714, max(1, round(w / 360)))
        px = np.empty(a.shape + (4,), np.float32); px[..., :3] = rgb; px[..., 3] = a
    else:
        k = max(1, w // 512); px = px[::k, ::k].copy()
    img = bpy.data.images.new(name, px.shape[1], px.shape[0], alpha=True)
    img.pixels.foreach_set(np.ascontiguousarray(px, np.float32).ravel())
    img.filepath_raw = os.path.join(TEX, name + '.png'); img.file_format = 'PNG'; img.save()
    m, nt, b = H.principled(name)
    t = H.img_node(nt, img); t.extension = 'CLIP'
    nt.links.new(t.outputs['Color'], b.inputs['Base Color'])
    gt = nt.nodes.new('ShaderNodeMath'); gt.operation = 'GREATER_THAN'; gt.inputs[1].default_value = G.ALPHA_CUT   # exports as alphaMode MASK
    nt.links.new(t.outputs['Alpha'], gt.inputs[0]); nt.links.new(gt.outputs[0], b.inputs['Alpha'])
    H.set_in(b, 'Roughness', rough); H.set_in(b, 'Metallic', metal)
    return m, px.shape[1] / px.shape[0]


# ---------------------------------------------------------------- meshes
def obj(name, verts, faces, mat, loop_uv=None, smooth=True, col=None, sharp=None):
    o = H.mesh_obj(name, verts, faces, [mat], loop_uv=loop_uv, smooth=smooth, loop_col=col)
    if sharp:
        o.data.set_sharp_from_angle(angle=math.radians(sharp))
    if loop_uv is None:
        box_uv(o, 0.03)
    return o


def box_uv(o, tile):
    me = o.data
    uv = me.uv_layers.get('UVMap') or me.uv_layers.new(name='UVMap')
    for p in me.polygons:
        a = max(range(3), key=lambda k: abs(p.normal[k]))
        u, v = [(1, 2), (0, 2), (0, 1)][a]
        for li in p.loop_indices:
            c = me.vertices[me.loops[li].vertex_index].co
            uv.data[li].uv = (c[u] / tile, c[v] / tile)


def cyl_uv(o, tile, radius=0.085, axis=(0.0, AXIS_Y)):
    """u = arc length around the vertical axis (seam at the back), v = height"""
    me = o.data
    uv = me.uv_layers.get('UVMap') or me.uv_layers.new(name='UVMap')
    for p in me.polygons:
        us = []
        for li in p.loop_indices:
            c = me.vertices[me.loops[li].vertex_index].co
            us.append(math.atan2(c.x - axis[0], -(c.y - axis[1])))
        if max(us) - min(us) > math.pi:
            us = [a + 2 * math.pi if a < 0 else a for a in us]
        for li, a in zip(p.loop_indices, us):
            c = me.vertices[me.loops[li].vertex_index].co
            uv.data[li].uv = (a * radius / tile, c.z / tile)


def strap(name, path, nrm, width, thick, mat, tile=0.02, bevel=0.35, edge=None):
    """edge = a second material for the bevels and sides (burnished leather edge)"""
    v, f, uv = G.sweep_rect(path, nrm, width, thick, tile=tile, bevel=bevel)
    o = obj(name, v, f, mat, loop_uv=uv, sharp=50)
    if edge:
        o.data.materials.append(edge)
        for i in range((len(path) - 1) * 8):   # 8-sided section: face 0 = top, 4 = bottom
            if i % 8 not in (0, 4):
                o.data.polygons[i].material_index = 1
    return o


def stitches(name, path, nrm, offsets, lift, mat, spacing=0.0045):
    acc = H.Acc()
    P = np.asarray(path); N = np.asarray(nrm)
    for off in offsets:
        pts = []
        for i in range(len(P)):
            t = P[min(i + 1, len(P) - 1)] - P[max(i - 1, 0)]; t = t / np.linalg.norm(t)
            side = np.cross(t, N[i]); side /= np.linalg.norm(side)
            pts.append(P[i] + side * off + N[i] * lift)
        H.stitch_row(acc, pts, N, spacing=spacing, L=0.0032, w=0.0007, h=0.0004)
    return obj(name, acc.v, acc.f, mat) if acc.v else None


def tube(name, path, r, mat, sides=8, closed=False, tile=0.01):
    """round tube (parallel-transport frame); r may be a list per sample"""
    P = np.asarray(path, float); n = len(P)
    R = np.full(n, r, float) if np.isscalar(r) else np.asarray(r, float)
    T = []
    for i in range(n):
        a = P[(i + 1) % n] if closed else P[min(i + 1, n - 1)]
        b = P[i - 1] if closed else P[max(i - 1, 0)]
        t = a - b; T.append(t / max(np.linalg.norm(t), 1e-12))
    u = np.cross(T[0], (0, 0, 1) if abs(T[0][2]) < 0.9 else (1, 0, 0)); u /= np.linalg.norm(u)
    verts = []
    for i in range(n):
        u = u - T[i] * np.dot(u, T[i]); u /= np.linalg.norm(u); w = np.cross(T[i], u)
        for k in range(sides):
            a = 2 * math.pi * k / sides
            verts.append(P[i] + (u * math.cos(a) + w * math.sin(a)) * R[i])
    faces, luv = [], []
    cum = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))])
    for i in range(n if closed else n - 1):
        j = (i + 1) % n
        for k in range(sides):
            k2 = (k + 1) % sides
            faces.append([i * sides + k, i * sides + k2, j * sides + k2, j * sides + k])
            u0 = cum[i] / tile; u1 = (cum[i + 1] if i + 1 < n else cum[i] + 0.005) / tile
            luv += [(u0, k / sides), (u0, (k + 1) / sides), (u1, (k + 1) / sides), (u1, k / sides)]
    if not closed:
        faces.append(list(range(sides - 1, -1, -1))); luv += [(0, 0)] * sides
        faces.append([(n - 1) * sides + k for k in range(sides)]); luv += [(0, 0)] * sides
    return obj(name, verts, faces, mat, loop_uv=luv, sharp=60)


def torus(name, centre, normal, R, r, mat, seg=28, sides=8, sx=1.0, up=(0, 0, 1)):
    """ring lying in the plane with `normal`; sx stretches it along `up` (chain link / oval)"""
    n = Vector(normal).normalized(); a = Vector(up) - n * Vector(up).dot(n)
    if a.length < 1e-6:
        a = n.orthogonal()
    a.normalize(); b = n.cross(a)
    path = [np.array(Vector(centre) + a * math.cos(t) * R * sx + b * math.sin(t) * R) for t in np.linspace(0, 2 * math.pi, seg, endpoint=False)]
    return tube(name, path, r, mat, sides=sides, closed=True)


def chain(name, path, pitch, R, r, mat, normals):
    """real interlocking links, merged into one object"""
    objs = []
    for p, t, i in G.chain_layout(path, pitch):
        n = Vector(normals(p)); t = Vector(t)
        side = t.cross(n).normalized(); face = side.cross(t).normalized()
        nn = face if i % 2 == 0 else side
        objs.append(torus(name, p, nn, R, r, mat, seg=14, sides=6, sx=1.35, up=t))
    return join(name, objs)


def thorn(name, base, direction, hook, length, r, mat):
    """tapered hooked spine"""
    b = np.array(base, float); d = np.array(direction, float); d /= np.linalg.norm(d)
    h = np.array(hook, float); h -= d * np.dot(h, d); h /= np.linalg.norm(h)
    ts = np.linspace(0, 1, 10)
    path = [b + d * length * t + h * length * 0.45 * t * t for t in ts]
    return tube(name, path, [r * (1 - t) ** 0.8 + 0.00015 for t in ts], mat, sides=8)


def rbox(name, centre, size, mat, rot=None, bevel=0.0015, seg=2):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=size, verts=bm.verts)
    bmesh.ops.bevel(bm, geom=list(bm.edges), offset=min(bevel, min(size) * 0.45), segments=seg, affect='EDGES', profile=0.5)
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    me.materials.append(mat)
    for p in me.polygons:
        p.use_smooth = True
    me.set_sharp_from_angle(angle=math.radians(40))
    M = Matrix.Translation(Vector(centre)) @ (rot.to_4x4() if rot else Matrix())
    me.transform(M)
    o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o)
    box_uv(o, 0.02)
    return o


def frame_rot(x_axis, z_axis):
    """3x3 rotation whose local X / Z go to the given world directions"""
    x = Vector(x_axis).normalized(); z = Vector(z_axis); z = (z - x * z.dot(x)).normalized(); y = z.cross(x)
    return Matrix((x, y, z)).transposed()


def join(name, objs):
    objs = [o for o in objs if o]
    for o in bpy.context.scene.collection.objects:
        o.select_set(False)
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    if len(objs) > 1:
        bpy.ops.object.join()
    objs[0].name = name
    return objs[0]


def apply_mods(o):
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(o.evaluated_get(dg), preserve_all_data_layers=True, depsgraph=dg)
    o.modifiers.clear(); o.data = me
    return o


def submesh(body, keep_vert, name, mat, offset=0.0, smooth_it=0):
    """faces of the mannequin whose verts all satisfy keep_vert, pushed `offset` along the skin normal"""
    faces = [f for f in body.faces if all(keep_vert[i] for i in f)]
    used = sorted({i for f in faces for i in f}); remap = {v: k for k, v in enumerate(used)}
    verts = [body.co[i] + body.no[i] * offset for i in used]
    o = H.mesh_obj(name, verts, [[remap[i] for i in f] for f in faces], [mat])
    if smooth_it:
        bm = bmesh.new(); bm.from_mesh(o.data)
        inner = [v for v in bm.verts if not v.is_boundary]
        for _ in range(smooth_it):
            bmesh.ops.smooth_vert(bm, verts=inner, factor=0.5, use_axis_x=True, use_axis_y=True, use_axis_z=True)
        bm.to_mesh(o.data); bm.free(); o.data.update()
    return o


def bisect(o, co, no, fill=False):
    """remove everything on the negative side of the plane"""
    bm = bmesh.new(); bm.from_mesh(o.data)
    res = bmesh.ops.bisect_plane(bm, geom=list(bm.verts) + list(bm.edges) + list(bm.faces), plane_co=co, plane_no=no, clear_inner=True)
    if fill:
        cut = [e for e in bm.edges if e.is_boundary]
        bmesh.ops.holes_fill(bm, edges=cut)
    bm.to_mesh(o.data); bm.free(); o.data.update()


def boundary_loops(o):
    """ordered boundary vertex loops of a mesh, as arrays of positions"""
    bm = bmesh.new(); bm.from_mesh(o.data)
    edges = {e for e in bm.edges if e.is_boundary}; loops = []
    while edges:
        e = edges.pop(); loop = [e.verts[0], e.verts[1]]
        while True:
            nxt = next((x for x in loop[-1].link_edges if x in edges), None)
            if nxt is None:
                break
            edges.remove(nxt); loop.append(nxt.other_vert(loop[-1]))
        if len(loop) > 8:
            loops.append(np.array([v.co for v in loop]))
    bm.free()
    return loops


def smooth_loop(p, iters=8):
    closed = np.linalg.norm(p[0] - p[-1]) < 0.012
    q = p[:-1].copy() if np.linalg.norm(p[0] - p[-1]) < 1e-9 else p.copy()
    for _ in range(iters):
        if closed:
            q = (np.roll(q, 1, 0) + 2 * q + np.roll(q, -1, 0)) / 4
        else:
            q[1:-1] = (q[:-2] + 2 * q[1:-1] + q[2:]) / 4
    return q, closed
