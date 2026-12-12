# Vectorise the client's OFFICIAL logo (task 72). Run: python website/_render/logo_trace.py
# reference/brand/surge_logo_client_OFFICIAL.jpg -> website/assets/brand/{surge-wordmark,surge-lockup,syndicate}*.svg
# + @1x/2x/4x PNGs + favicon set. SVG user units = source JPEG pixels, so overlays need no transform.
# No potrace on this machine: subpixel marching-squares contours + least-squares cubic Bezier fit (Schneider).
import os, re, sys, io
import numpy as np
import cv2
from skimage import measure
from scipy.spatial import cKDTree

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.abspath(os.path.join(HERE, '..', '..', 'reference', 'brand', 'surge_logo_client_OFFICIAL.jpg'))
BRAND = os.path.abspath(os.path.join(HERE, '..', 'assets', 'brand'))
LEVEL = 115.0                       # half way between the black disc (~0) and the bone ink (~224)
REGION = (40, 300, 810, 660)        # x0 y0 x1 y1 of the artwork inside the disc
SYN_TOP = 590                       # everything starting below this row is the small "Syndicate"
BONE, WHITE = '#ebe8e1', '#fff'
LETTER_X = [('s', 0, 224), ('u', 224, 378), ('r', 378, 500), ('g', 500, 600), ('e', 600, 900)]   # by bbox centre x


# ---------------------------------------------------------------- contours
def extract_contours(gray, level=LEVEL, up=4, blur=1.0, min_area=1.0):
    """Closed contours (N,2) as (x, y) in source pixel-edge units (pixel 0 spans 0..1)."""
    g = np.asarray(gray, np.float32)
    big = cv2.resize(g, None, fx=up, fy=up, interpolation=cv2.INTER_CUBIC)
    if blur: big = cv2.GaussianBlur(big, (0, 0), blur)
    big = np.pad(big, 2)
    out = []
    for c in measure.find_contours(big, level):
        if len(c) < 8 or np.hypot(*(c[0] - c[-1])) > 1e-6: continue
        p = (c[:-1, ::-1] - 2 + 0.5) / up
        x, y = p.T
        if 0.5 * abs(np.dot(x, np.roll(y, -1)) - np.dot(y, np.roll(x, -1))) >= min_area: out.append(p)
    return out


def lift_hairlines(gray, min_tophat=28.0):
    """The calligraphic swash tails are <1 px in the JPEG and fade below LEVEL: lift thin bright ridges
    (5x5 white top-hat: zero on straight edges of solid strokes) so they survive the threshold."""
    g = np.asarray(gray, np.float32)
    th = g - cv2.morphologyEx(g, cv2.MORPH_OPEN, np.ones((5, 5), np.uint8))
    lifted = np.where((th > min_tophat) & (g > 60), np.maximum(g, np.minimum(224.0, 150.0 + 0.3 * th)), g)
    # only ridges that hang off real ink: JPEG specks stay as they were
    lab = measure.label((lifted > LEVEL) | (g > 60), connectivity=2)
    keep = np.unique(lab[g > 170])
    return np.where((lifted > g) & ~np.isin(lab, keep), g, lifted)


def official_contours():
    gray = cv2.cvtColor(cv2.imread(SRC), cv2.COLOR_BGR2GRAY)
    x0, y0, x1, y1 = REGION
    crop = lift_hairlines(gray[y0:y1, x0:x1])
    return [c + (x0, y0) for c in extract_contours(crop)]


def split_layers(contours):
    syn = [c for c in contours if c[:, 1].min() >= SYN_TOP]
    return [c for c in contours if c[:, 1].min() < SYN_TOP], syn


def letter_groups(surge):
    groups = {k: [] for k, _, _ in LETTER_X}
    for c in surge:
        cx = (c[:, 0].min() + c[:, 0].max()) / 2
        groups[next(k for k, a, b in LETTER_X if a <= cx < b)].append(c)
    return groups


# ---------------------------------------------------------------- Bezier fitting
def _resample(poly, step):
    p = np.vstack([poly, poly[:1]])
    L = np.r_[0, np.cumsum(np.hypot(*np.diff(p, axis=0).T))]
    n = max(16, int(round(L[-1] / step)))
    s = np.arange(n) * L[-1] / n
    return np.c_[np.interp(s, L, p[:, 0]), np.interp(s, L, p[:, 1])]


def _corners(p, k, min_deg):
    a = p - np.roll(p, k, axis=0); b = np.roll(p, -k, axis=0) - p
    ang = np.degrees(np.abs(np.arctan2(a[:, 0] * b[:, 1] - a[:, 1] * b[:, 0], (a * b).sum(1))))
    idx, n = [], len(p)
    for i in np.argsort(-ang):
        if ang[i] < min_deg: break
        if all(min(abs(i - j), n - abs(i - j)) > k for j in idx): idx.append(int(i))
    return sorted(idx)


def _bez(ctrl, t):
    u = 1 - t
    b = np.stack([u**3, 3 * u * u * t, 3 * u * t * t, t**3], 1)
    return b @ ctrl


def _unit(v):
    n = np.hypot(*v)
    return v / n if n > 1e-12 else v


def _solve(pts, t, t0, t1):
    """Least-squares handle lengths for fixed end tangents."""
    p0, p3 = pts[0], pts[-1]
    u = 1 - t
    A1 = np.outer(3 * u * u * t, t0); A2 = np.outer(3 * u * t * t, t1)
    base = np.outer(u**3 + 3 * u * u * t, p0) + np.outer(t**3 + 3 * u * t * t, p3)
    d = pts - base
    C = np.array([[(A1 * A1).sum(), (A1 * A2).sum()], [(A1 * A2).sum(), (A2 * A2).sum()]])
    X = np.array([(A1 * d).sum(), (A2 * d).sum()])
    chord = np.hypot(*(p3 - p0))
    try: a1, a2 = np.linalg.solve(C, X)
    except np.linalg.LinAlgError: a1 = a2 = chord / 3
    if not (1e-3 < a1 < 2 * chord + 1) or not (1e-3 < a2 < 2 * chord + 1): a1 = a2 = chord / 3
    return np.array([p0, p0 + a1 * t0, p3 + a2 * t1, p3])


def _fit(pts, t0, t1, tol, out, depth=0):
    n = len(pts)
    if n <= 2:
        d = np.hypot(*(pts[-1] - pts[0])) / 3
        out.append(np.array([pts[0], pts[0] + d * t0, pts[-1] + d * t1, pts[-1]])); return
    L = np.r_[0, np.cumsum(np.hypot(*np.diff(pts, axis=0).T))]
    t = L / L[-1]
    ctrl = _solve(pts, t, t0, t1)
    for _ in range(4):                                   # Newton reparameterisation
        d1 = 3 * np.diff(ctrl, axis=0); d2 = 2 * np.diff(d1, axis=0)
        u = 1 - t
        q = _bez(ctrl, t) - pts
        q1 = np.stack([u * u, 2 * u * t, t * t], 1) @ d1
        q2 = np.stack([u, t], 1) @ d2
        den = (q1 * q1).sum(1) + (q * q2).sum(1)
        t = np.clip(t - np.where(np.abs(den) > 1e-12, (q * q1).sum(1) / np.where(den == 0, 1, den), 0), 0, 1)
        ctrl = _solve(pts, t, t0, t1)
    err = np.hypot(*(_bez(ctrl, t) - pts).T)
    i = int(err.argmax())
    if err[i] <= tol or depth > 14 or n < 6:
        out.append(ctrl); return
    i = min(max(i, 2), n - 3)
    tc = _unit(pts[i - 2] - pts[i + 2])
    _fit(pts[:i + 1], t0, tc, tol, out, depth + 1)
    _fit(pts[i:], -tc, t1, tol, out, depth + 1)


def fit_closed(poly, tol=0.3, step=0.5, corner_deg=38.0, win=2.0):
    """Closed polyline -> list of 4x2 cubic control arrays, corners preserved."""
    p = _resample(np.asarray(poly, float), step)
    n = len(p)
    k = max(2, min(int(round(win / step)), n // 8))
    corners = _corners(p, k, corner_deg)
    smooth_cut = not corners
    if len(corners) < 2:
        a = corners[0] if corners else 0
        corners = sorted({a, (a + n // 2) % n})
    hard = set() if smooth_cut else set(_corners(p, k, corner_deg))
    out = []
    for j, a in enumerate(corners):
        b = corners[(j + 1) % len(corners)]
        idx = np.arange(a, a + ((b - a) % n or n) + 1) % n
        seg = p[idx]
        m = min(3, len(seg) - 1)
        t0 = _unit(seg[m] - seg[0]) if a in hard else _unit(p[(a + 2) % n] - p[(a - 2) % n])
        t1 = _unit(seg[-1 - m] - seg[-1]) if b in hard else _unit(p[(b - 2) % n] - p[(b + 2) % n])
        _fit(seg, t0, t1, tol, out)
    return out


def sample_segments(segs, step=0.25):
    pts = []
    for c in segs:
        length = np.hypot(*np.diff(c, axis=0).T).sum()
        pts.append(_bez(c, np.linspace(0, 1, max(2, int(length / step) + 1))[:-1]))
    return np.vstack(pts)


# ---------------------------------------------------------------- SVG out / in
def _num(v):
    s = ('%.2f' % v).rstrip('0').rstrip('.')
    return '0' if s == '-0' else s


def path_d(contours, **fit):
    d = []
    for c in contours:
        segs = fit_closed(c, **fit)
        d.append('M%s %s' % (_num(segs[0][0][0]), _num(segs[0][0][1])))
        d += ['C' + ' '.join('%s %s' % (_num(x), _num(y)) for x, y in s[1:]) for s in segs]
        d.append('Z')
    return ''.join(d)


def viewbox(contours, pad=2.0):
    a = np.vstack(contours)
    x0, y0 = np.floor(a.min(0) - pad); x1, y1 = np.ceil(a.max(0) + pad)
    return int(x0), int(y0), int(x1 - x0), int(y1 - y0)


def svg_text(parts, box, fill, label):
    """parts: [(data-text, id, d)] -> the <defs>/<use> layout svg_glyphs.py parses."""
    x, y, w, h = box
    defs = ''.join('<path id="%s" d="%s"/>\n' % (i, d) for _, i, d in parts)
    uses = ''.join('<use data-text="%s" xlink:href="#%s" transform="matrix(1 0 0 1 0 0)"/>\n' % (t, i) for t, i, _ in parts)
    return ('<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="%d %d %d %d" '
            'width="%d" height="%d" role="img" aria-label="%s">\n<defs>\n%s</defs>\n'
            '<g fill="%s" fill-rule="evenodd">\n%s</g>\n</svg>\n' % (x, y, w, h, w, h, label, defs, fill, uses))


def svg_contours(path):
    """All subpaths of one of our SVGs as sampled closed polylines (source px)."""
    from svg_glyphs import _subpaths
    out = []
    for d in re.findall(r'<path id="[^"]+" d="([^"]+)"', open(path, encoding='utf-8').read()):
        for segs in _subpaths(d):
            ctrl = []
            for s in segs:
                if s[0] == 'C': ctrl.append(np.array(s[1:], float))
                else:
                    a, b = np.array(s[1], float), np.array(s[2], float)
                    ctrl.append(np.array([a, a + (b - a) / 3, a + 2 * (b - a) / 3, b]))
            out.append(sample_segments(ctrl))
    return out


def deviation(a, b):
    """Symmetric contour distance in source px."""
    A = np.vstack([_resample(c, 0.2) for c in a]); B = np.vstack([_resample(c, 0.2) for c in b])
    d1 = cKDTree(B).query(A)[0]; d2 = cKDTree(A).query(B)[0]
    d = np.r_[d1, d2]
    return dict(max=float(d.max()), p99=float(np.percentile(d, 99)), mean=float(d.mean()),
                src_to_svg_max=float(d1.max()), svg_to_src_max=float(d2.max()))


# ---------------------------------------------------------------- build
def build_svgs():
    os.makedirs(BRAND, exist_ok=True)
    surge, syn = split_layers(official_contours())
    groups = letter_groups(surge)
    wm = [(k, 'surge_' + k, path_d(v)) for k, v in groups.items()]
    sy = [('syndicate', 'syndicate', path_d(syn, tol=0.22, step=0.35, corner_deg=45.0, win=1.2))]
    sets = {'surge-wordmark': (wm, viewbox(surge), 'surge'),
            'surge-lockup': (wm + sy, viewbox(surge + syn), 'surge Syndicate'),
            'syndicate': (sy, viewbox(syn), 'Syndicate')}
    for name, (parts, box, label) in sets.items():
        for suffix, fill in (('', BONE), ('-pure-white', WHITE)):
            open(os.path.join(BRAND, name + suffix + '.svg'), 'w', encoding='utf-8', newline='\n').write(svg_text(parts, box, fill, label))

    # favicon: the 's' on the client's black disc
    s = groups['s']
    a = np.vstack(s); c = (a.min(0) + a.max(0)) / 2
    side = float(max(a.max(0) - a.min(0))) * 1.34
    fav = ('<svg xmlns="http://www.w3.org/2000/svg" viewBox="%s %s %s %s" width="512" height="512">\n'
           '<circle cx="%s" cy="%s" r="%s" fill="#050506"/>\n<path fill="%s" fill-rule="evenodd" d="%s"/>\n</svg>\n'
           % (_num(c[0] - side / 2), _num(c[1] - side / 2), _num(side), _num(side),
              _num(c[0]), _num(c[1]), _num(side / 2), BONE, path_d(s)))
    open(os.path.join(BRAND, 'favicon.svg'), 'w', encoding='utf-8', newline='\n').write(fav)
    return sets


def render_pngs(sets):
    """Chromium rasterises the SVGs (same renderer as the site)."""
    from playwright.sync_api import sync_playwright
    from PIL import Image
    with sync_playwright() as p:
        br = p.chromium.launch()

        def shot(svg_file, w, h, scale, css_w=None, css_h=None, bg=None):
            pg = br.new_page(viewport=dict(width=css_w or w, height=css_h or h), device_scale_factor=scale)
            svg = open(os.path.join(BRAND, svg_file), encoding='utf-8').read()
            svg = re.sub(r'width="\d+" height="\d+"', 'width="%d" height="%d"' % (w, h), svg, count=1)
            pg.set_content('<body style="margin:0;background:%s">%s</body>' % (bg or 'transparent', svg))
            png = pg.screenshot(omit_background=bg is None); pg.close()
            return png

        for name, (_, box, _l) in sets.items():
            w, h = box[2], box[3]
            for k in (1, 2, 4):
                open(os.path.join(BRAND, '%s@%dx.png' % (name, k)), 'wb').write(shot(name + '.svg', w, h, k))
        for fname, n in (('favicon-32.png', 32), ('apple-touch-icon.png', 180), ('icon-192.png', 192), ('icon-512.png', 512)):
            open(os.path.join(BRAND, fname), 'wb').write(shot('favicon.svg', n, n, 1, bg='#050506' if n == 180 else None))
        big = Image.open(io.BytesIO(shot('favicon.svg', 256, 256, 1)))
        big.save(os.path.join(BRAND, 'favicon.ico'), sizes=[(16, 16), (32, 32), (48, 48)])
        br.close()


if __name__ == '__main__':
    sys.path.insert(0, HERE)
    sets = build_svgs()
    render_pngs(sets)
    d = deviation(official_contours(), svg_contours(os.path.join(BRAND, 'surge-lockup.svg')))
    print('deviation', d)
    for name, (_, box, _l) in sets.items():
        print(name, box, os.path.getsize(os.path.join(BRAND, name + '.svg')), 'bytes')
