# Garment atlas (the tank's atlas.py idea, for the concept garments): fabric, stitched seams and screen prints drawn
# straight onto the pattern UVs. python website/_render/garment/atlas.py  -> garment/out/<name>/{color,orm,normal}.png (2048)
import os, math, numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont
import garment_core as G

HERE = os.path.dirname(os.path.abspath(__file__))
A = os.path.join(HERE, '..', '..', 'assets')
S = 2048


def art_alpha(name):
    """8-bit alpha of each artwork, cropped to its ink."""
    if name == 'eye':               # the eye of the tank's back print: its clean right half, mirrored
        return eye_art()
    elif name == 'eye_sigil':       # that eye as the hero, held inside the front print's thorn arc
        return sigil_art()
    elif name == 'thorn':           # the front thorn arcs, without the surge/BAVA lockup above them
        a = Image.open(os.path.join(A, 'print-front-reg.png')).convert('RGBA').getchannel('A')
        ImageDraw.Draw(a).rectangle((400, 330, 690, 520), fill=0)
    elif name == 'wordmark':        # the client's official blackletter (round 10)
        a = Image.open(os.path.join(A, 'brand', 'surge-wordmark@4x.png')).convert('RGBA').getchannel('A')
    elif name == 'number':
        a = Image.new('L', (600, 190), 0)
        ImageDraw.Draw(a).text((300, 95), '027/100', font=ImageFont.truetype(os.path.join(HERE, '..', 'Michroma.ttf'), 90), fill=255, anchor='mm')
    else:
        raise KeyError(name)
    return a.crop(a.point(lambda v: 255 if v > 20 else 0).getbbox())


def crop_ink(a): return a.crop(a.point(lambda v: 255 if v > 20 else 0).getbbox())


def eye_art():
    a = Image.open(os.path.join(A, 'print-eye-reg.png')).convert('RGBA').getchannel('A')
    x0, x1, y0, y1 = 477, 800, 745, 1100          # right of the pupil: left of it the thorn column runs through the lids
    mask = Image.new('L', a.size, 0)               # almond: keeps lids, lashes and pupil, drops the thorns around them
    ImageDraw.Draw(mask).polygon([(x0, y0), (560, 760), (640, 790), (700, 840), (772, 895), (800, 947), (722, 958), (700, 990),
                                  (640, 1045), (600, 1078), (520, 1100), (x0, 1100)], fill=255)
    half = Image.fromarray(np.minimum(np.array(a), np.array(mask))).crop((x0, y0, x1, y1))
    w, h = half.size
    out = Image.new('L', (2 * w, h), 0)
    out.paste(half.transpose(Image.FLIP_LEFT_RIGHT), (0, 0)); out.paste(half, (w, 0))
    return crop_ink(out)


def EYE_AT(size): return ((size[0] - eye_art().width) // 2, int(size[1] * 0.20))


def sigil_art():
    eye = eye_art()
    t = Image.open(os.path.join(A, 'print-front-reg.png')).convert('RGBA').getchannel('A')
    ImageDraw.Draw(t).rectangle((400, 330, 690, 520), fill=0)     # the surge/BAVA lockup
    t = crop_ink(t)
    W = round(eye.width / 0.70); t = t.resize((W, round(t.height * W / t.width)), Image.LANCZOS)
    x, y = EYE_AT(t.size)
    hole = Image.new('L', t.size, 0)               # a clear field round the eye, so thorns frame it instead of crossing it
    ImageDraw.Draw(hole).ellipse((x - 14, y - 24, x + eye.width + 14, y + eye.height + 24), fill=255)
    base = np.array(t); base[np.array(hole) > 0] = 0
    layer = Image.new('L', t.size, 0); layer.paste(eye, (x, y))
    return Image.fromarray(np.maximum(base, np.array(layer)))


def edge_inset(panel, pts, d):
    """Offset an edge polyline into its panel, along the edge normal."""
    out = []
    poly = panel.outline()
    def inside(p):
        c = False
        for i in range(len(poly)):
            a, b = poly[i], poly[(i + 1) % len(poly)]
            if (a[1] > p[1]) != (b[1] > p[1]) and p[0] < (b[0] - a[0]) * (p[1] - a[1]) / (b[1] - a[1]) + a[0]: c = not c
        return c
    for i, (x, z) in enumerate(pts):
        a = pts[max(0, i - 1)]; b = pts[min(len(pts) - 1, i + 1)]
        tx, tz = b[0] - a[0], b[1] - a[1]; n = math.hypot(tx, tz) or 1
        nx, nz = -tz / n, tx / n
        if not inside((x + nx * d, z + nz * d)): nx, nz = -nx, -nz
        out.append((x + nx * d, z + nz * d))
    return out


def walk(pts, step):
    d = 0.0
    for (x0, y0), (x1, y1) in zip(pts, pts[1:]):
        L = math.hypot(x1 - x0, y1 - y0)
        if not L: continue
        while d <= L:
            t = d / L
            yield x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, (x1 - x0) / L, (y1 - y0) / L
            d += step
        d -= L


def noise(cell, seed):
    g = np.random.default_rng(seed).normal(0, 1, (max(2, S // cell), max(2, S // cell))).astype(np.float32)
    return np.array(Image.fromarray(g).resize((S, S), Image.BICUBIC), np.float32)


def weave_height(kind, xx, yy):
    """Relief of the cloth in atlas pixels (about 1400 px per metre)."""
    two = 2 * np.pi
    if kind == 'jersey':       # columns of V loops (wales), 3 px pitch
        v = np.abs((yy / 4.0) % 1.0 - 0.5)
        return (np.sin(two * (xx / 4.0 + v)) * 0.55 + np.sin(two * yy / 4.0) * 0.12).astype(np.float32)
    if kind == 'twill':        # 63 degree diagonal ribs, 5 px pitch
        return (np.sin(two * (xx * 2 + yy) / 11.0) * 0.32).astype(np.float32)
    return noise(4, 3) * 0.22 + noise(9, 4) * 0.12     # fleece


def tiles(name):
    """A seamless square of the same cloth for the modelled parts (hood, pockets, flaps): 512 px = 0.37 m."""
    n = 440                    # a multiple of every weave pitch (4, 11), so the edges meet
    yy, xx = np.mgrid[0:n, 0:n].astype(np.float32)
    if name == 'hoodie_raw':
        g = np.random.default_rng(5).normal(0, 1, (n // 4, n // 4)).astype(np.float32)
        h = np.array(Image.fromarray(np.tile(g, (3, 3))).resize((n * 3, n * 3), Image.BICUBIC))[n:2 * n, n:2 * n] * 0.25
    else:
        h = weave_height(G.FABRIC[name]['weave'], xx, yy)
    gy, gx = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) / 2, (np.roll(h, -1, 1) - np.roll(h, 1, 1)) / 2
    nx, ny = -gx * 1.6, gy * 1.6; ln = np.sqrt(nx * nx + ny * ny + 1)
    nrm = np.dstack([nx / ln, ny / ln, 1 / ln]) * 0.5 + 0.5
    return Image.fromarray((nrm * 255).astype(np.uint8))


def print_alpha(pr, ppm):
    """One print at the size it lands on the atlas."""
    a = art_alpha(pr['art']); k = min(pr['w'] * ppm / a.width, pr['h'] * ppm / a.height)
    a = a.resize((max(1, round(a.width * k)), max(1, round(a.height * k))), Image.LANCZOS)
    if pr['art'] == 'wordmark':   # calligraphic hairlines (the e's bar): lift faint ink without thickening the strokes
        a = Image.fromarray((255 * (np.array(a) / 255.0) ** 0.7).astype(np.uint8))
    return a


def build(name):
    g = G.garment(name); ppm = S / g.atlas_m
    out = os.path.join(HERE, 'out', name); os.makedirs(out, exist_ok=True)
    base = np.array({'tee_eye': (204, 10, 40)}.get(name, g.colour), np.float32)   # AgX pushes #e3141f toward orange; this lands on blood
    ink_rgb = np.zeros((S, S, 3), np.float32); ink = np.zeros((S, S), np.float32)
    for pr in g.prints:
        a = print_alpha(pr, ppm)
        cx, cy = g.px(pr['panel'], pr['x'], pr['z'], S)
        if pr['art'] == 'eye' and name == 'cargo_cage': a = a.filter(ImageFilter.MaxFilter(3))   # hairlines survive the twill
        layer = Image.new('L', (S, S), 0); layer.paste(a, (round(cx - a.width / 2), round(cy - a.height / 2)))
        m = np.array(layer, np.float32) / 255
        ink_rgb[m > 0] = pr['ink']; ink = np.maximum(ink, m)

    # ---- seams: exposed overlock in bone on the hoodie, tonal twin needle elsewhere ----
    thread = Image.new('L', (S, S), 0); seam = Image.new('L', (S, S), 0)
    dt, ds = ImageDraw.Draw(thread), ImageDraw.Draw(seam)
    px = lambda p, q: g.px(p, q[0], q[1], S)
    sewn = sorted({(pa, ea) for pa, ea, _, _ in g.seams} | {(pb, eb) for _, _, pb, eb in g.seams})
    for pn, en in sewn:
        panel = g.panel(pn); pts = panel.edge(en)
        ds.line([px(pn, q) for q in edge_inset(panel, pts, 0.004)], fill=255, width=max(2, round(0.004 * ppm)))
        if name == 'hoodie_raw':
            zig = []
            for i, (x, y, tx, ty) in enumerate(walk([px(pn, q) for q in edge_inset(panel, pts, 0.007)], 0.0042 * ppm)):
                o = (0.005 * ppm) * (1 if i % 2 else -1); zig.append((x - ty * o, y + tx * o))
            if len(zig) > 1: dt.line(zig, fill=255, width=3)
        else:
            for off in (0.008, 0.013):
                for i, (x, y, tx, ty) in enumerate(walk([px(pn, q) for q in edge_inset(panel, pts, off)], 0.006 * ppm)):
                    dt.line([(x, y), (x + tx * 0.0038 * ppm, y + ty * 0.0038 * ppm)], fill=255, width=2)
    if name != 'hoodie_raw':       # turned hems (the hoodie hem is raw)
        for panel in g.panels:
            for en, pts in panel.edges:
                if en.startswith('hem'):
                    for off in (0.020, 0.027):
                        for x, y, tx, ty in walk([px(panel.name, q) for q in edge_inset(panel, pts, off)], 0.006 * ppm):
                            dt.line([(x, y), (x + tx * 0.0038 * ppm, y + ty * 0.0038 * ppm)], fill=255, width=2)
    thread = np.array(thread.filter(ImageFilter.GaussianBlur(0.6)), np.float32) / 255
    seam = np.array(seam.filter(ImageFilter.GaussianBlur(2)), np.float32) / 255
    thread_rgb = np.array({'tee_eye': (120, 8, 14), 'hoodie_raw': (214, 208, 196), 'cargo_cage': (58, 60, 64)}[name], np.float32)

    # ---- fabric ----
    yy, xx = np.mgrid[0:S, 0:S].astype(np.float32)
    grain = noise(3, 1)
    weave = weave_height(G.FABRIC[name]['weave'], xx, yy)
    rough0 = G.FABRIC[name]['rough']
    if name == 'tee_eye':          # combed cotton jersey: fine knit, even dye, no fuzz
        tone = 1 + weave * 0.10 + 0.010 * grain + 0.022 * noise(120, 2) + seam * 0.18
    elif name == 'hoodie_raw':     # brushed fleece: soft speckle, no visible knit
        tone = 1 + 0.10 * grain + 0.10 * noise(64, 2) + seam * 0.6
    else:                          # washed cotton twill: diagonal rib, lighter along the seams
        tone = 1 + weave * 0.24 + 0.04 * grain + 0.05 * noise(80, 2) + seam * 0.7
    crack = np.exp(-((noise(17, 11) + 0.5 * noise(9, 12)) / 0.07) ** 2) * (ink > 0.9) * (noise(48, 13) > -0.1)
    col = base[None, None] * tone[..., None]
    col = col * (1 - ink[..., None]) + ink_rgb * (1 + 0.04 * grain[..., None]) * (1 - crack[..., None] * 0.45) * ink[..., None]
    col = col * (1 - thread[..., None] * 0.92) + thread_rgb * thread[..., None] * 0.92
    rough = rough0 - ink * (rough0 - (0.85 if name == 'tee_eye' else 0.6)) + grain * 0.03 + crack * 0.15   # black ink: matte, else it mirrors the blue key
    metal = ink * (0.12 if name == 'hoodie_raw' else 0.0)     # silver ink only
    hgt = weave * (1 - ink) - seam * 1.6 + thread * 0.9 + np.array(Image.fromarray((ink * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(1.2)), np.float32) / 255 * 1.6 - crack * 0.6
    gy, gx = np.gradient(hgt); nx, ny = -gx * 1.6, gy * 1.6; nz = np.ones_like(nx); ln = np.sqrt(nx * nx + ny * ny + 1)
    nrm = np.dstack([nx / ln, ny / ln, nz / ln]) * 0.5 + 0.5
    orm = np.dstack([np.ones_like(rough), rough.clip(0, 1), metal])
    Image.fromarray(col.clip(0, 255).astype(np.uint8)).save(os.path.join(out, 'color.png'))
    Image.fromarray((orm * 255).clip(0, 255).astype(np.uint8)).save(os.path.join(out, 'orm.png'))
    Image.fromarray((nrm * 255).astype(np.uint8)).save(os.path.join(out, 'normal.png'))
    tiles(name).save(os.path.join(out, 'tile_normal.png'))
    print(name, 'atlas_m', round(g.atlas_m, 2), 'px/m', round(ppm), 'ink_px', int((ink > 0.5).sum()), 'thread_px', int((thread > 0.5).sum()))


if __name__ == '__main__':
    for n in ('tee_eye', 'hoodie_raw', 'cargo_cage'): build(n)
