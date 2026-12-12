# Parse the SURGE wordmark SVG (website/assets/brand/surge-wordmark.svg) into sampled glyph contours.
# Pure python (runs inside Blender and in system python). The SVG is <defs><path id d> + <use data-text href transform>.
# Returns {letter: [contour, ...]}, contour = [(x, y), ...] closed (first point repeated last), in SVG user units
# with y flipped to point UP (y = -svg_y), so Blender can use it directly.
import re, math

_NUM = re.compile(r'[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?')
_TOK = re.compile(r'[MLCVHZmlcvhz]|[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?')


def _subpaths(d):
    """Absolute-command path -> list of subpaths, each a list of segments ('L', p0, p1) / ('C', p0, c1, c2, p1)."""
    toks = _TOK.findall(d)
    i, cmd = 0, None
    cur = start = (0.0, 0.0)
    subs, segs = [], []
    def num():
        nonlocal i
        v = float(toks[i]); i += 1; return v
    while i < len(toks):
        t = toks[i]
        if t.isalpha():
            cmd = t; i += 1
            if cmd in 'Zz':
                if cur != start: segs.append(('L', cur, start))
                cur = start
                if segs: subs.append(segs); segs = []
                continue
        if cmd is None:
            raise ValueError('path data starts without a command')
        if cmd == 'M':
            if segs: subs.append(segs); segs = []
            cur = start = (num(), num()); cmd = 'L'  # implicit lineto after moveto
        elif cmd == 'L':
            p = (num(), num()); segs.append(('L', cur, p)); cur = p
        elif cmd == 'V':
            p = (cur[0], num()); segs.append(('L', cur, p)); cur = p
        elif cmd == 'H':
            p = (num(), cur[1]); segs.append(('L', cur, p)); cur = p
        elif cmd == 'C':
            c1 = (num(), num()); c2 = (num(), num()); p = (num(), num())
            segs.append(('C', cur, c1, c2, p)); cur = p
        else:
            raise ValueError('unsupported path command ' + cmd)
    if segs: subs.append(segs)
    return subs


def _bez(p0, c1, c2, p1, t):
    u = 1 - t
    return tuple(u*u*u*p0[k] + 3*u*u*t*c1[k] + 3*u*t*t*c2[k] + t*t*t*p1[k] for k in (0, 1))


def _sample(segs, xf, step):
    a, b, c, d, e, f = xf
    T = lambda p: (a*p[0] + c*p[1] + e, -(b*p[0] + d*p[1] + f))
    pts = [T(segs[0][1])]
    for s in segs:
        if s[0] == 'L':
            p0, p1 = T(s[1]), T(s[2])
            n = max(1, math.ceil(math.dist(p0, p1) / step))
            pts += [(p0[0] + (p1[0]-p0[0])*k/n, p0[1] + (p1[1]-p0[1])*k/n) for k in range(1, n+1)]
        else:
            q = [T(p) for p in s[1:]]
            approx = math.dist(q[0], q[1]) + math.dist(q[1], q[2]) + math.dist(q[2], q[3])
            n = max(2, math.ceil(approx / step))
            pts += [_bez(*q, k/n) for k in range(1, n+1)]
    # drop duplicate consecutive points, close
    out = [pts[0]]
    for p in pts[1:]:
        if math.dist(p, out[-1]) > 1e-6: out.append(p)
    if math.dist(out[0], out[-1]) > 1e-6: out.append(out[0])
    return _resample(out, step)


def _resample(c, step):
    """Uniform arc-length resample of a closed polyline (keeps it closed)."""
    L = [0.0]
    for i in range(len(c) - 1): L.append(L[-1] + math.dist(c[i], c[i+1]))
    n = max(8, math.ceil(L[-1] / step))
    out, j = [], 0
    for k in range(n):
        s = L[-1] * k / n
        while L[j+1] < s: j += 1
        t = (s - L[j]) / max(L[j+1] - L[j], 1e-12)
        out.append((c[j][0] + (c[j+1][0]-c[j][0])*t, c[j][1] + (c[j+1][1]-c[j][1])*t))
    out.append(out[0])
    return out


def parse_wordmark(svg_path, step=2.0):
    src = open(svg_path, encoding='utf-8').read()
    paths = dict(re.findall(r'<path id="([^"]+)" d="([^"]+)"', src))
    out = {}
    for m in re.finditer(r'<use data-text="([^"]+)" xlink:href="#([^"]+)" transform="matrix\(([^)]+)\)"', src):
        letter, ref, mat = m.group(1), m.group(2), [float(v) for v in _NUM.findall(m.group(3))]
        out[letter] = [_sample(segs, mat, step) for segs in _subpaths(paths[ref])]
    return out


def signed_area(c):
    return 0.5 * sum(c[i][0]*c[i+1][1] - c[i+1][0]*c[i][1] for i in range(len(c) - 1))


def point_in_glyph(contours, x, y):
    """Even-odd fill test (holes of s/g/e handled)."""
    inside = False
    for c in contours:
        for i in range(len(c) - 1):
            (x0, y0), (x1, y1) = c[i], c[i+1]
            if (y0 > y) != (y1 > y) and x < x0 + (y - y0) * (x1 - x0) / (y1 - y0):
                inside = not inside
    return inside
