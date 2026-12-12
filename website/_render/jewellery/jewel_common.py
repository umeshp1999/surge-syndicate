# Shared helpers for the SURGE jewellery set (task 17). Imported by build_jewellery.py (runs inside Blender).
# All modelling is done in MILLIMETRES in plain python lists and scaled by 0.001 when the mesh is created, so
# Blender's metre-scale tolerances (merge distance, modifier minimums) never touch the 0.2 mm details.
import bpy, bmesh, math, os
import numpy as np
from mathutils import Vector, Matrix, noise

MM = 0.001
HERE = os.path.dirname(os.path.abspath(__file__))
SILVER = (0.93, 0.93, 0.95)       # 925 silver tint, linear
OXIDE = (0.006, 0.006, 0.008)     # blackened recess (attempt 2: was .018, read as grey patches)
BONE_SSS = 0.05
BONE_SPEC = 0.12  # attempt 5 test: spec 0 left the pink unchanged; the pink is the red/blue rim DIFFUSE -> render the pendant with --rim-scale 0
BONE = (0.80, 0.78, 0.71)  # attempt 5: ~#ebe8e1 linear; the pink was the HDRI via world NEE (render with --world-no-nee), not this colour   # ivory, tuned against the measured hero (R-G < 6, R-B < 15); attempt 1 was (.74,.70,.62) = pink


def sstep(a, b, x):
    t = min(1.0, max(0.0, (x - a) / (b - a))) if a != b else 0.0
    return t * t * (3 - 2 * t)


# ---------------------------------------------------------------- scratch map
def scratch_map(path, n=512, seed=11):
    """Roughness image. Subtler than the #15 test: base .045, soft smudges to .10, a FEW short quasi-parallel micro-scratches
    (.09-.15) softened by a 3x3 blur, so no crosshatch shows around highlights at hero size."""
    rng = np.random.default_rng(seed)
    f = np.fft.fft2(rng.standard_normal((n, n)))
    fx = np.fft.fftfreq(n)[:, None]; fy = np.fft.fftfreq(n)[None, :]
    sm = np.real(np.fft.ifft2(f * np.exp(-(fx ** 2 + fy ** 2) / (2 * 0.012 ** 2)))); sm = (sm - sm.min()) / (np.ptp(sm) + 1e-9)
    img = 0.045 + 0.05 * sm ** 2
    for _ in range(60):
        x0, y0 = rng.uniform(0, n, 2); a = rng.normal(0.5, 0.22); L = rng.uniform(20, 120)
        t = np.linspace(0, L, int(L * 2))
        xs = ((x0 + t * math.cos(a)) % n).astype(int); ys = ((y0 + t * math.sin(a)) % n).astype(int)
        img[ys, xs] = np.maximum(img[ys, xs], rng.uniform(0.09, 0.15))
    img = (4 * img + np.roll(img, 1, 0) + np.roll(img, -1, 0) + np.roll(img, 1, 1) + np.roll(img, -1, 1)) / 8.0
    rgba = np.ones((n, n, 4), np.float32); rgba[..., :3] = img[..., None]
    im = bpy.data.images.new('scratch_rough', n, n, alpha=False)
    im.colorspace_settings.name = 'Non-Color'
    im.pixels.foreach_set(rgba.ravel()); im.filepath_raw = path; im.file_format = 'PNG'; im.save(); im.pack()
    return im


def make_material(name, kind, scratch_img, oxide_rough=0.0):
    """kind 'silver' (metallic, roughness = scratch image, base colour = vertex colour 'Col') or 'bone' (resin).
    oxide_rough > 0 (ring only): roughness = max(scratch, oxide_rough where the vertex colour is dark), i.e. blackened recesses are rough."""
    m = bpy.data.materials.new(name); m.use_nodes = True
    nt = m.node_tree; b = nt.nodes['Principled BSDF']
    ca = nt.nodes.new('ShaderNodeVertexColor'); ca.layer_name = 'Col'
    nt.links.new(ca.outputs['Color'], b.inputs['Base Color'])
    if kind == 'silver':
        b.inputs['Metallic'].default_value = 1.0
        tex = nt.nodes.new('ShaderNodeTexImage'); tex.image = scratch_img
        tc = nt.nodes.new('ShaderNodeTexCoord'); mp = nt.nodes.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value = (1.0, 1.0, 1.0)
        nt.links.new(tc.outputs['UV'], mp.inputs['Vector']); nt.links.new(mp.outputs[0], tex.inputs['Vector'])
        if oxide_rough > 0:
            bw = nt.nodes.new('ShaderNodeRGBToBW'); nt.links.new(ca.outputs['Color'], bw.inputs['Color'])
            mr = nt.nodes.new('ShaderNodeMapRange'); mr.inputs['From Min'].default_value = 0.04; mr.inputs['From Max'].default_value = 0.45
            mr.inputs['To Min'].default_value = oxide_rough; mr.inputs['To Max'].default_value = 0.0; mr.clamp = True
            nt.links.new(bw.outputs['Val'], mr.inputs['Value'])
            mx = nt.nodes.new('ShaderNodeMath'); mx.operation = 'MAXIMUM'
            nt.links.new(tex.outputs['Color'], mx.inputs[0]); nt.links.new(mr.outputs['Result'], mx.inputs[1])
            nt.links.new(mx.outputs['Value'], b.inputs['Roughness'])
        else:
            nt.links.new(tex.outputs['Color'], b.inputs['Roughness'])
    elif kind == 'satin':   # bead-blasted steel contrast links (every other link on the chain)
        b.inputs['Metallic'].default_value = 1.0; b.inputs['Roughness'].default_value = 0.34
    else:
        b.inputs['Metallic'].default_value = 0.0; b.inputs['Roughness'].default_value = 0.5
        try:
            b.inputs['Subsurface Weight'].default_value = BONE_SSS
            b.inputs['Subsurface Radius'].default_value = (0.0010, 0.0010, 0.0010)   # equal radii: the old red-biased radius tinted the bone pink
        except Exception: pass
        try: b.inputs['Specular IOR Level'].default_value = BONE_SPEC   # attempt 5: less HDRI red-strip sheen on the bone
        except Exception: pass
    return m


# ---------------------------------------------------------------- mesh parts (mm)
class Part:
    def __init__(s): s.v = []; s.f = []; s.c = []        # c = per-vertex recess 0..1 (or tone for bone)
    def add(s, verts, faces, cols=None):
        o = len(s.v); s.v += [tuple(p) for p in verts]; s.f += [tuple(i + o for i in f) for f in faces]
        s.c += list(cols) if cols is not None else [0.0] * len(verts); return o


def sweep(path, ref, prof, sides, closed=False, cap=False):
    """Sweep a profile along a polyline. ref: fixed Vector or callable(i)->Vector giving the width axis; prof(i, angle)->(w, t).
    Returns verts, faces (winding fixed later by recalc_face_normals)."""
    n = len(path); P = [Vector(p) for p in path]; verts = []
    for i, p in enumerate(P):
        T = (P[(i + 1) % n] - P[(i - 1) % n]) if closed else (P[min(i + 1, n - 1)] - P[max(i - 1, 0)])
        T.normalize(); r = Vector(ref(i) if callable(ref) else ref)
        N = (r - T * r.dot(T)).normalized(); Bv = T.cross(N)
        for k in range(sides):
            w, t = prof(i, 2 * math.pi * k / sides); verts.append(p + N * w + Bv * t)
    faces = []
    for i in range(n if closed else n - 1):
        j = (i + 1) % n
        for k in range(sides):
            k2 = (k + 1) % sides
            faces.append((i * sides + k, i * sides + k2, j * sides + k2, j * sides + k))
    if cap and not closed:
        for end, idx in ((0, 0), (1, n - 1)):
            c = len(verts); verts.append(P[idx])
            for k in range(sides):
                a, b2 = idx * sides + k, idx * sides + (k + 1) % sides
                faces.append((c, a, b2) if end == 0 else (c, b2, a))
    return verts, faces


def superellipse(a, b, e):
    def f(ang):
        c, s = math.cos(ang), math.sin(ang)
        return a * math.copysign(abs(c) ** e, c), b * math.copysign(abs(s) ** e, s)
    return f


def thorn(root, axis, bend_dir, base_r, length, bend=0.35, rings=14, sides=10, flat=1.0, flare=0.7, bury=0.22, root_recess=0.0):
    """Hooked tapered rose-thorn. root = base centre (mm), axis = growth direction, bend_dir = direction the tip curls toward.
    Starts `bury`*length inside the body with a flared base, tapers (1-t)^1.3 to a single apex vertex. Returns verts, faces, recess."""
    axis = Vector(axis).normalized(); bd = Vector(bend_dir); bd = (bd - axis * bd.dot(axis)).normalized(); side = axis.cross(bd)
    root = Vector(root); verts, faces, rec = [], [], []
    ts = [-bury + (1 + bury) * k / rings for k in range(rings)]
    for ti, t in enumerate(ts):
        tc = max(t, 0.0)
        r = base_r * ((1 - tc) ** 1.3) * (1 + flare * math.exp(-tc * 9.0))
        c = root + axis * (length * t) + bd * (bend * length * tc * tc)
        for k in range(sides):
            a = 2 * math.pi * k / sides
            verts.append(c + bd * (r * math.cos(a)) + side * (r * flat * math.sin(a)))
            rec.append(root_recess * (1 - sstep(0.0, 0.30, tc)) if t >= 0 else 0.0)
    for ti in range(rings - 1):
        for k in range(sides):
            k2 = (k + 1) % sides
            faces.append((ti * sides + k, ti * sides + k2, (ti + 1) * sides + k2, (ti + 1) * sides + k))
    tip = len(verts); verts.append(root + axis * length + bd * (bend * length)); rec.append(0.0)
    for k in range(sides):
        faces.append(((rings - 1) * sides + k, (rings - 1) * sides + (k + 1) % sides, tip))
    cb = len(verts); verts.append(root + axis * (length * ts[0])); rec.append(0.0)   # seal the buried base
    for k in range(sides): faces.append((cb, (k + 1) % sides, k))
    return verts, faces, rec


def link_part(Lo, Wo, d, cage, sides=6, path_n=26):
    """One chain link in its own frame: x = length, y = width, z = thickness. Lo/Wo = OUTER length/width, d = wire dia (mm).
    Stadium frame, plus (cage=True) two diagonal bars bowed +-z so it reads as a small cage."""
    r = d / 2; hx = Lo / 2 - r; R = Wo / 2 - r; st = max(0.0, hx - R)
    pts = []
    for k in range(path_n):                      # stadium outline, arc-length-ish sampling
        u = k / path_n * (2 * (math.pi * R) + 4 * st)
        seg = math.pi * R
        if u < seg: a = -math.pi / 2 + u / R; pts.append((st + R * math.cos(a), R * math.sin(a), 0))
        elif u < seg + 2 * st: pts.append((st - (u - seg), R, 0))
        elif u < 2 * seg + 2 * st: a = math.pi / 2 + (u - seg - 2 * st) / R; pts.append((-st + R * math.cos(a), R * math.sin(a), 0))
        else: pts.append((-st + (u - 2 * seg - 2 * st), -R, 0))
    P = Part()
    v, f = sweep(pts, (0, 0, 1), lambda i, a: (r * math.cos(a), r * math.sin(a)), sides, closed=True)
    P.add(v, f)
    if cage:
        br = d * 0.36; bow = Lo * 0.062
        for sgn in (1, -1):
            bp = []
            for k in range(9):
                s = k / 8
                bp.append((-st + 2 * st * s if st > 0.5 else (-hx * 0.55 + 1.1 * hx * s), (-R + 2 * R * s) * sgn * 0.98, sgn * bow * math.sin(math.pi * s)))
            v, f = sweep(bp, (0, 0, 1), lambda i, a: (br * math.cos(a), br * math.sin(a)), 5, closed=False, cap=True); P.add(v, f)
    return P


def to_object(name, part, mat, tone=(SILVER, OXIDE), collection=None, uv_mm=6.0, smooth=True, fix_normals=True):
    """Part (mm) -> Blender mesh object (m). Colour attribute 'Col' = lerp(tone[0], tone[1], recess). Box-projected UVs for the scratch map."""
    me = bpy.data.meshes.new(name)
    me.from_pydata([(x * MM, y * MM, z * MM) for x, y, z in part.v], [], part.f)
    me.update(); bm = bmesh.new(); bm.from_mesh(me)
    if fix_normals: bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    uvl = bm.loops.layers.uv.new('UVMap')
    for fc in bm.faces:
        n = fc.normal; ax = max(range(3), key=lambda i: abs(n[i])); ia, ib = [(1, 2), (0, 2), (0, 1)][ax]
        for lp in fc.loops:
            co = lp.vert.co; lp[uvl].uv = (co[ia] / MM / uv_mm, co[ib] / MM / uv_mm)
    bm.to_mesh(me); bm.free()
    ca = me.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT'); cols = []
    for c in part.c:
        c = min(1.0, max(0.0, c)); cols += [tone[0][0] * (1 - c) + tone[1][0] * c, tone[0][1] * (1 - c) + tone[1][1] * c, tone[0][2] * (1 - c) + tone[1][2] * c, 1.0]
    ca.data.foreach_set('color', cols)
    if smooth:
        try: me.polygons.foreach_set('use_smooth', [True] * len(me.polygons))
        except Exception: pass
    me.materials.append(mat)
    ob = bpy.data.objects.new(name, me); (collection or bpy.context.scene.collection).objects.link(ob)
    return ob


def place_instance(name, src_obj, matrix, collection=None):
    """Linked duplicate sharing src_obj's mesh data (small GLB: the exporter reuses one glTF mesh)."""
    ob = bpy.data.objects.new(name, src_obj.data); ob.matrix_world = matrix
    (collection or bpy.context.scene.collection).objects.link(ob); return ob


def matrix_from_frame(origin_mm, x, y, z):
    m = Matrix([[x[0], y[0], z[0], origin_mm[0] * MM], [x[1], y[1], z[1], origin_mm[1] * MM], [x[2], y[2], z[2], origin_mm[2] * MM], [0, 0, 0, 1]])
    return m


# Blender's default noise basis shows axis-aligned lattice cells (rectangular patches on the ring band): use PERLIN_NEW on rotated coordinates.
_ROT = Matrix.Rotation(0.61, 3, (0.3, 0.8, 0.5)) @ Matrix.Rotation(0.37, 3, 'X')
def nz(p, ):
    return noise.noise(_ROT @ Vector(p), noise_basis='PERLIN_NEW')
def fr(p, h, lac, octv):
    return noise.fractal(_ROT @ Vector(p), h, lac, octv, noise_basis='PERLIN_NEW')
