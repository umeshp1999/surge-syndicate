# Tests for svg_glyphs.py (task 48). Run: python website/_render/test_svg_glyphs.py
import os, sys, math
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from svg_glyphs import parse_wordmark

SVG = os.path.join(os.path.dirname(__file__), '..', 'assets', 'brand', 'surge-wordmark.svg')
fails = 0
def check(name, ok, info=''):
    global fails
    print(('PASS ' if ok else 'FAIL ') + name + ('' if ok else '  ' + str(info)))
    fails += 0 if ok else 1

g = parse_wordmark(SVG, step=2.0)
check('five letters in order', list(g.keys()) == ['s', 'u', 'r', 'g', 'e'], list(g.keys()))
counts = {k: len(v) for k, v in g.items()}
check('contour counts s2 u1 r2 g1 e1 (official letterforms)', counts == dict(s=2, u=1, r=2, g=1, e=1), counts)
# viewBox 59 323 714 263 -> every point inside it (y up = -svg y)
allp = [p for cs in g.values() for c in cs for p in c]
xs = [p[0] for p in allp]; ys = [-p[1] for p in allp]
check('points inside viewBox', min(xs) >= 59 and max(xs) <= 773 and min(ys) >= 323 and max(ys) <= 586, (min(xs), max(xs), min(ys), max(ys)))
# letters ordered left to right
cx = [sum(p[0] for c in cs for p in c) / sum(len(c) for c in cs) for cs in g.values()]
check('letters left to right', cx == sorted(cx), cx)
# sampling: consecutive points no further apart than ~step
mx = max(math.dist(c[i], c[i + 1]) for cs in g.values() for c in cs for i in range(len(c) - 1))
check('sample spacing <= 2.6', mx <= 2.6, mx)
# the official 's' is two interlocking ribbons (no counters); y axis is up (glyph top has larger y)
s_len = sorted(len(c) for c in g['s'])
check('s is two ribbon pieces of similar size', s_len[-1] < 2 * s_len[0], s_len)
# g has a descender: its lowest point is below the baseline of 'u'
check('g descender below u', min(p[1] for c in g['g'] for p in c) < min(p[1] for c in g['u'] for p in c) - 20)
sys.exit(1 if fails else 0)
