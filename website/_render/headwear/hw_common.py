# Task 18 shared helpers: numpy textures (twill, satin thread, jersey/rib knit with stitch-grid jacquard, woven tab),
# Blender image + material + grid-mesh helpers. Units: metres. Blender 5.x.
import bpy, math, os
import numpy as np

# ------------------------------------------------------------------ texture maths
def pnoise(h, w, px, seed):
    """tileable (periodic) gaussian-filtered noise, zero mean, unit std; px = feature size in pixels"""
    rng = np.random.default_rng(seed); f = np.fft.fft2(rng.standard_normal((h, w)))
    ky = np.fft.fftfreq(h)[:, None]; kx = np.fft.fftfreq(w)[None, :]
    g = np.exp(-(kx ** 2 + ky ** 2) * (np.pi * px) ** 2 / 2)
    n = np.real(np.fft.ifft2(f * g)); return (n - n.mean()) / (n.std() + 1e-9)

def height_to_normal(hgt, strength, wrap=True):
    """tangent-space normal map (OpenGL / Blender / glTF: R=+u, G=+v) from a height field indexed [v, u]; strength = height units per pixel"""
    if wrap:
        du = (np.roll(hgt, -1, 1) - np.roll(hgt, 1, 1)) / 2; dv = (np.roll(hgt, -1, 0) - np.roll(hgt, 1, 0)) / 2
    else:
        dv, du = np.gradient(hgt)
    n = np.dstack([-du * strength, -dv * strength, np.ones_like(hgt)]); n /= np.linalg.norm(n, axis=2, keepdims=True)
    return n * 0.5 + 0.5

def seg_dist(px, py, ax, ay, bx, by):
    vx, vy = bx - ax, by - ay; t = np.clip(((px - ax) * vx + (py - ay) * vy) / (vx * vx + vy * vy), 0, 1)
    return np.hypot(px - ax - t * vx, py - ay - t * vy)

def tex_twill(n=1024, seed=3):
    """30 mm tile of 2/1 cotton twill: wales at ~63 deg, 0.71 mm pitch, warp yarn segmentation, fibre fuzz. Returns height [0..1] and wear (ridge tops)"""
    y, x = np.mgrid[0:n, 0:n] / n
    wale = 0.5 + 0.5 * np.sin(2 * np.pi * (19 * x + 38 * y))
    yarn = 0.5 + 0.5 * np.cos(2 * np.pi * (42 * x - 21 * y))          # floats break across the wale (interlacing points)
    h = wale ** 1.4 * (0.78 + 0.22 * yarn) + 0.07 * pnoise(n, n, 2.0, seed) + 0.05 * pnoise(n, n, 9.0, seed + 1)
    h = (h - h.min()) / (h.max() - h.min())
    return h

def tex_satin(w=512, hgt=256, stitches=13, seed=5):
    """satin-stitch thread tile: u = along the embroidery column (6 mm per tile), v = across the column (0..1).
    Threads cross the column on a slant; each thread is a rounded ridge with twist striations (metallic thread)."""
    y, x = np.mgrid[0:hgt, 0:w] / np.array([hgt, w])[:, None, None]
    s = x * stitches + y * 0.9; f = s - np.floor(s)
    prof = np.sqrt(np.clip(1 - (2 * f - 1) ** 2, 0, 1))
    twist = 0.5 + 0.5 * np.sin(2 * np.pi * (y * 26 - x * stitches * 0.35 + f * 3))
    h = prof * (0.86 + 0.14 * twist) + 0.03 * pnoise(hgt, w, 1.5, seed)
    return h

KNIT = dict(black=(0.048, 0.048, 0.052), silver=(0.74, 0.74, 0.76), red=(0.89, 0.078, 0.12), heel=(0.062, 0.062, 0.066))

def tex_knit(pattern, rib_rows, cell=(12.19, 9.5), seed=7):
    """pattern [course j, wale i] of yarn ids (0 black, 1 silver, 2 red, 3 heel/toe black); rib_rows = boolean per course (1x1 rib).
    Returns colour (sRGB 0..1), height, roughness-metal (glTF: G = roughness, B = metallic) images indexed [v, u] with v = course."""
    NC, NW = pattern.shape; W = int(round(NW * cell[0] / 16) * 16); H = int(round(NC * cell[1] / 16) * 16)
    W, H = min(W, 2048), min(H, 4096)
    v, u = np.mgrid[0:H, 0:W]; X = (u + 0.5) / W * NW; Y = (v + 0.5) / H * NC
    i = np.floor(X).astype(int) % NW; j = np.clip(np.floor(Y).astype(int), 0, NC - 1); fx = X - np.floor(X); fy = Y - np.floor(Y)
    # jersey V: two legs from the top corners to the bottom centre (v increases toward the toe, so "down" the sock = +v)
    r = 0.21
    dl = seg_dist(fx, fy, 0.10, -0.08, 0.50, 1.08); dr = seg_dist(fx, fy, 0.90, -0.08, 0.50, 1.08)
    leg = lambda d: np.sqrt(np.clip(1 - (d / r) ** 2, 0, 1))
    hk = np.maximum(leg(dl), leg(dr))
    # purl wales (1x1 rib): horizontal loop heads, recessed
    hp = 0.55 * np.clip(np.cos(np.pi * (fy - 0.5) * 1.6), 0, 1) ** 0.8 - 0.55
    rib = rib_rows[j] & (i % 2 == 1)
    hgt = np.where(rib, hp, hk)
    # in the rib the knit wales stand proud (stretch closes the purls): lift them
    hgt = np.where(rib_rows[j] & (i % 2 == 0), hgt + 0.25, hgt)
    fuzz = pnoise(H, W, 1.2, seed); hgt = hgt + 0.06 * fuzz
    yid = pattern[j, i]
    pal = np.array([KNIT['black'], KNIT['silver'], KNIT['red'], KNIT['heel']])
    col = pal[yid] * (0.55 + 0.45 * np.clip(hk if True else hgt, 0, 1))[..., None]
    col = np.where(rib[..., None], pal[yid] * (0.45 + 0.4 * np.clip(hp + 0.55, 0, 1))[..., None], col)
    # metallic yarn: twisted foil, brighter on the leg crowns
    rough = np.where(yid == 1, 0.30 + 0.12 * (1 - hk), np.where(yid == 2, 0.78, 0.86))
    metal = np.where(yid == 1, 1.0, 0.0)
    rm = np.dstack([np.zeros_like(rough), rough, metal])
    return np.clip(col, 0, 1), hgt, rm

def tex_tab(w=256, h=320, seed=11):
    """bone woven heel tab with a knitted eye sigil (near-black). [v, u], v up."""
    v, u = np.mgrid[0:h, 0:w]; x = (u + 0.5) / w * 2 - 1; y = (v + 0.5) / h * 2 - 1; y = y * h / w
    weave = 0.5 + 0.25 * np.sin(2 * np.pi * u / 3.0) + 0.25 * np.sin(2 * np.pi * v / 3.0)
    col = np.ones((h, w, 3)) * np.array([0.86, 0.845, 0.81]) * (0.9 + 0.1 * weave)[..., None]
    # almond eye: upper and lower lids as parabolas, iris ring, pupil
    lid = 0.30 * (1 - (x / 0.62) ** 2)
    inside = (np.abs(y) < lid) & (np.abs(x) < 0.62)
    outline = (np.abs(np.abs(y) - lid) < 0.045) & (np.abs(x) < 0.66)
    rr = np.hypot(x, y); iris = (np.abs(rr - 0.2) < 0.035) & inside; pupil = rr < 0.095
    lash = np.zeros_like(x, bool)
    for k in (-0.3, 0.0, 0.3):   # three thorn lashes on the upper lid
        lx = k; ly = 0.30 * (1 - (lx / 0.62) ** 2)
        lash |= (seg_dist(x, y, lx, ly, lx * 1.25, ly + 0.2) < 0.03)
    ink = outline | iris | pupil | lash
    col[ink] = np.array([0.05, 0.05, 0.055])
    bd = np.minimum.reduce([u, w - 1 - u, v, h - 1 - v]); dash = (bd >= 6) & (bd <= 8) & (((u + v) // 5) % 2 == 0)   # woven selvedge + running stitch
    col[bd <= 3] *= 0.6; col[dash] = np.array([0.07, 0.07, 0.075]); col *= 0.80
    hgt =0.6 * weave + 0.4 * ink + 0.05 * pnoise(h, w, 1.0, seed)
    return col, hgt

# ------------------------------------------------------------------ blender images + materials
def save_img(name, arr, path, noncolor):
    """arr [v, u, 3|4] in 0..1 (row 0 = v 0 = bottom, as Blender stores pixels)"""
    h, w = arr.shape[:2]
    if arr.shape[2] == 3: arr = np.dstack([arr, np.ones((h, w))])
    img = bpy.data.images.new(name, w, h, alpha=False)
    img.pixels.foreach_set(np.ascontiguousarray(arr, dtype=np.float32).ravel())
    img.filepath_raw = path; img.file_format = 'PNG'; img.save()
    img.colorspace_settings.name = 'Non-Color' if noncolor else 'sRGB'
    return img

def principled(name):
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree; b = nt.nodes['Principled BSDF']
    return m, nt, b

def set_in(b, key, val):
    try: b.inputs[key].default_value = val
    except Exception: pass

def img_node(nt, img, uv='UVMap'):
    t = nt.nodes.new('ShaderNodeTexImage'); t.image = img
    if uv:
        a = nt.nodes.new('ShaderNodeUVMap'); a.uv_map = uv; nt.links.new(a.outputs['UV'], t.inputs['Vector'])
    return t

def normal_node(nt, b, img, strength):
    t = img_node(nt, img); nm = nt.nodes.new('ShaderNodeNormalMap'); nm.inputs['Strength'].default_value = strength
    nt.links.new(t.outputs['Color'], nm.inputs['Color']); nt.links.new(nm.outputs['Normal'], b.inputs['Normal']); return t

def fabric_material(name, col_img, nrm_img, nrm_strength, rough=0.9, sheen=(0.6, 0.45), sheen_tint=(0.32, 0.32, 0.34), use_vcol=True, spec=0.08):
    """black cotton: base = colour texture x vertex colour 'Col' (wash), low specular (rig gotcha: default .5 mirrors the red card), sheen for fuzz"""
    m, nt, b = principled(name)
    tc = img_node(nt, col_img)
    if use_vcol:
        ca = nt.nodes.new('ShaderNodeVertexColor'); ca.layer_name = 'Col'
        mx = nt.nodes.new('ShaderNodeMix'); mx.data_type = 'RGBA'; mx.blend_type = 'MULTIPLY'; mx.inputs['Factor'].default_value = 1.0
        nt.links.new(tc.outputs['Color'], mx.inputs['A']); nt.links.new(ca.outputs['Color'], mx.inputs['B'])
        nt.links.new(mx.outputs['Result'], b.inputs['Base Color'])
    else:
        nt.links.new(tc.outputs['Color'], b.inputs['Base Color'])
    normal_node(nt, b, nrm_img, nrm_strength)
    set_in(b, 'Roughness', rough); set_in(b, 'Specular IOR Level', spec)
    set_in(b, 'Sheen Weight', sheen[0]); set_in(b, 'Sheen Roughness', sheen[1]); set_in(b, 'Sheen Tint', (*sheen_tint, 1.0))
    return m

def flat_material(name, rgb, rough, metal=0.0, spec=0.2, sheen=0.0):
    m, nt, b = principled(name); set_in(b, 'Base Color', (*rgb, 1.0)); set_in(b, 'Roughness', rough); set_in(b, 'Metallic', metal)
    set_in(b, 'Specular IOR Level', spec)
    if sheen: set_in(b, 'Sheen Weight', sheen); set_in(b, 'Sheen Roughness', 0.5)
    return m

# ------------------------------------------------------------------ meshes
def mesh_obj(name, verts, faces, mats, face_mat=None, loop_uv=None, loop_col=None, smooth=True, coll=None):
    me = bpy.data.meshes.new(name); me.from_pydata([tuple(map(float, v)) for v in verts], [], faces)
    for m in mats: me.materials.append(m)
    if face_mat is not None: me.polygons.foreach_set('material_index', face_mat)
    if loop_uv is not None:
        uv = me.uv_layers.new(name='UVMap'); uv.data.foreach_set('uv', np.asarray(loop_uv, np.float32).ravel())
    if loop_col is not None:
        ca = me.color_attributes.new('Col', 'BYTE_COLOR', 'CORNER'); ca.data.foreach_set('color', np.asarray(loop_col, np.float32).ravel())
    me.polygons.foreach_set('use_smooth', [smooth] * len(me.polygons)); me.update()
    o = bpy.data.objects.new(name, me); (coll or bpy.context.scene.collection).objects.link(o); return o

def grid_faces(R, C, wrap=False, flip=False, uv=None, col=None, wrap_du=1.0):
    """quads over an R x C vertex grid (row-major). uv [R, C, 2] -> per-loop uv (wrap adds +1 to u on the closing column). col [R, C] -> per-loop rgba"""
    faces, luv, lcol = [], [], []
    cols = C if wrap else C - 1
    for r in range(R - 1):
        for c in range(cols):
            c2 = (c + 1) % C
            q = [(r, c), (r, c2), (r + 1, c2), (r + 1, c)]
            if flip: q = q[::-1]
            faces.append([a * C + b for a, b in q])
            if uv is not None:
                for a, b in q:
                    w = uv[a, b].copy()
                    if wrap and b == c2 and c2 == 0: w[0] += wrap_du
                    luv.append(w)
            if col is not None:
                for a, b in q: lcol.append((col[a, b], col[a, b], col[a, b], 1.0))
    return faces, (luv if uv is not None else None), (lcol if col is not None else None)

def bead(p, t, n, L=0.0024, w=0.00075, h=0.00045):
    """one thread stitch: 6-vertex rice grain lying on the surface (p point, t tangent, n normal). returns verts, faces (local idx)"""
    t = t / np.linalg.norm(t); n = n - np.dot(n, t) * t; n /= np.linalg.norm(n); b = np.cross(n, t)
    vs = [p - t * L / 2 + n * h * 0.25, p + t * L / 2 + n * h * 0.25, p + b * w / 2 + n * h * 0.35, p + n * h, p - b * w / 2 + n * h * 0.35, p - n * h * 0.2]
    fs = [(0, 2, 3), (0, 3, 4), (1, 3, 2), (1, 4, 3), (0, 5, 2), (0, 4, 5), (1, 2, 5), (1, 5, 4)]
    return vs, fs

class Acc:
    """vertex/face accumulator for many small parts merged into one object"""
    def __init__(s): s.v = []; s.f = []
    def add(s, vs, fs):
        o = len(s.v); s.v += [tuple(x) for x in vs]; s.f += [tuple(i + o for i in f) for f in fs]

def stitch_row(acc, pts, nrms, spacing=0.0032, L=0.0024, w=0.00075, h=0.00045, gap_ok=None):
    """place stitch beads every `spacing` metres along a polyline lying on a surface (pts/nrms Nx3). returns count"""
    pts = np.asarray(pts, float); nrms = np.asarray(nrms, float)
    seg = np.linalg.norm(np.diff(pts, axis=0), axis=1); cum = np.concatenate([[0], np.cumsum(seg)])
    if cum[-1] < spacing: return 0
    k = 0
    for d in np.arange(spacing / 2, cum[-1] - spacing / 4, spacing):
        i = min(np.searchsorted(cum, d) - 1, len(seg) - 1); i = max(i, 0); f = (d - cum[i]) / max(seg[i], 1e-9)
        p = pts[i] * (1 - f) + pts[i + 1] * f; n = nrms[i] * (1 - f) + nrms[i + 1] * f; t = pts[i + 1] - pts[i]
        if gap_ok is not None and not gap_ok(p): continue
        vs, fs = bead(p, t, n, L, w, h); acc.add(vs, fs); k += 1
    return k

def sweep_closed(acc, path, plane_n, wr, hr, sides=8):
    """sweep an elliptical profile (wr in-plane half width, hr half height along plane_n) along a closed polyline"""
    path = np.asarray(path, float); N = len(path); base = len(acc.v); vs = []
    for i in range(N):
        t = path[(i + 1) % N] - path[i - 1]; t /= np.linalg.norm(t); s = np.cross(t, plane_n); s /= np.linalg.norm(s)
        for k in range(sides):
            a = 2 * np.pi * k / sides; vs.append(path[i] + s * np.cos(a) * wr + plane_n * np.sin(a) * hr)
    fs = []
    for i in range(N):
        for k in range(sides):
            i2 = (i + 1) % N; k2 = (k + 1) % sides
            fs.append((i * sides + k, i2 * sides + k, i2 * sides + k2, i * sides + k2))
    acc.add(vs, fs)

def sweep_open(acc, path, plane_n, wr, hr, sides=8):
    path = np.asarray(path, float); N = len(path); vs = []
    for i in range(N):
        t = path[min(i + 1, N - 1)] - path[max(i - 1, 0)]; t /= np.linalg.norm(t); s = np.cross(t, plane_n); s /= np.linalg.norm(s)
        for k in range(sides):
            a = 2 * np.pi * k / sides; vs.append(path[i] + s * np.cos(a) * wr + plane_n * np.sin(a) * hr)
    fs = [(i * sides + k, (i + 1) * sides + k, (i + 1) * sides + (k + 1) % sides, i * sides + (k + 1) % sides) for i in range(N - 1) for k in range(sides)]
    fs.append(tuple(range(sides - 1, -1, -1))); fs.append(tuple((N - 1) * sides + k for k in range(sides)))
    acc.add(vs, fs)
