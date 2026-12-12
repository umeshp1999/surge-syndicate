"""Flat patterns for the concept garments (tee, hoodie, cargo), extending the sew_tank.py workflow. No bpy.

Each panel is a loop of named edges in pattern metres (x across, z up; z = 0 at the neck point, or the waist for pants),
a start placement (pattern -> 3D, isometric where it wraps a limb, so cloth rest lengths stay true) and a slot in one
square atlas, so fabric texel density is the same everywhere and prints sit on the cut pieces like screen prints.
World: Z up, garment front faces -Y."""
import math

TOP = 0.585                      # neck point height on the body form (same as the tank)
WAIST = 1.0                      # waist height for the pants
ARM0, ARM1 = (0.265, 0.0, 0.40), (0.50, 0.0, -0.165)      # arm axis of the body form (right arm; left is mirrored)
_dx, _dz = ARM1[0] - ARM0[0], ARM1[2] - ARM0[2]
_L = math.hypot(_dx, _dz)
AXIS = (_dx / _L, 0.0, _dz / _L)
UP = (-AXIS[2], 0.0, AXIS[0])    # perpendicular to the arm, pointing up/out


def bez(p0, p1, p2, p3, n):
    out = []
    for i in range(n + 1):
        t = i / n; u = 1 - t
        out.append(tuple(u**3 * a + 3 * u * u * t * b + 3 * u * t * t * c + t**3 * d for a, b, c, d in zip(p0, p1, p2, p3)))
    return out


def line(a, b, n): return [(a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n) for i in range(n + 1)]


def length(pts): return sum(math.dist(a, b) for a, b in zip(pts, pts[1:]))


class Panel:
    def __init__(self, name, edges, place, mirror_u=False):
        self.name, self.edges, self.place, self.mirror_u = name, edges, place, mirror_u

    def edge(self, n): return dict(self.edges)[n]

    def outline(self): return [p for _, pts in self.edges for p in pts[:-1]]


class Garment:
    def __init__(self, name, colour, panels, seams, prints=(), pin=(), gap=0.05):
        self.name, self.colour, self.panels, self.seams = name, colour, panels, seams
        self.prints, self.pin = list(prints), list(pin)
        self._pack(gap)

    def panel(self, n): return next(p for p in self.panels if p.name == n)

    def _pack(self, gap):
        """Shelf-pack the panel bounding boxes into the smallest square that takes them."""
        boxes = []
        for p in self.panels:
            o = p.outline(); xs = [(-x if p.mirror_u else x) for x, _ in o]; zs = [z for _, z in o]
            boxes.append((p.name, min(xs), min(zs), max(xs) - min(xs), max(zs) - min(zs)))
        boxes.sort(key=lambda b: -b[4])
        side = max(max(b[3] for b in boxes), max(b[4] for b in boxes)) + 2 * gap
        while True:
            x = y = gap; row = 0.0; off = {}; ok = True
            for n, x0, z0, w, h in boxes:
                if x + w + gap > side: x = gap; y += row + gap; row = 0.0
                if y + h + gap > side or x + w + gap > side: ok = False; break
                off[n] = (x - x0, y - z0); x += w + gap; row = max(row, h)
            if ok: break
            side += 0.05
        self.atlas_m, self.offsets = side, off

    def uv(self, panel, x, z):
        p = self.panel(panel); ox, oz = self.offsets[panel]
        return ((-x if p.mirror_u else x) + ox) / self.atlas_m, (z + oz) / self.atlas_m

    def px(self, panel, x, z, size):
        u, v = self.uv(panel, x, z)
        return u * size, (1 - v) * size


# ------------------------------------------------------------------ tops (tee, hoodie)
def _body_panel(name, c, drop, y, back):
    NW, SHX, SHZ, UAX, UAZ, HEM = (c[k] for k in ('nw', 'shx', 'shz', 'uax', 'uaz', 'hem'))
    neck = bez((0, -drop), (0.075, -drop), (NW - 0.004, -0.035), (NW, 0), 10)
    sh = line((NW, 0), (SHX, SHZ), 12)
    arm = bez((SHX, SHZ), (SHX - 0.004, SHZ - 0.09), (UAX - 0.02, UAZ + 0.08), (UAX, UAZ), 22)
    side = line((UAX, UAZ), (UAX, HEM), 24)
    hem = line((UAX, HEM), (0, HEM), 18)
    mir = lambda pts: [(-x, z) for x, z in reversed(pts)]
    edges = [('neck_r', neck), ('sh_r', sh), ('arm_r', arm), ('side_r', side), ('hem_r', hem),
             ('hem_l', mir(hem)), ('side_l', mir(side)), ('arm_l', mir(arm)), ('sh_l', mir(sh)), ('neck_l', mir(neck))]
    return Panel(name, edges, lambda x, z: (x, y, TOP + z), mirror_u=back)


def _sleeve(name, arm_len, L, cuff, side):
    """side +1 right arm, -1 left. Pattern: s across (s > 0 = front), l = distance down the arm, drawn as z = -l.
    Top edge is two straight halves, each the length of a body armhole; wrapped isometrically round the arm axis."""
    W = 2 * arm_len
    w = lambda l: W + (cuff - W) * (l / L)
    half = lambda l: w(l) / 2
    cap_f = line((0, 0), (half(0), 0), 22)          # shoulder -> underarm, front
    cap_b = line((0, 0), (-half(0), 0), 22)         # shoulder -> underarm, back
    n = max(8, int(L / 0.015))
    ua_f = [(half(L * i / n), -L * i / n) for i in range(n + 1)]
    ua_b = [(-half(L * i / n), -L * i / n) for i in range(n + 1)]
    hem = line((half(L), -L), (-half(L), -L), 30)
    edges = [('cap_f', cap_f), ('ua_f', ua_f), ('hem', hem), ('ua_b', ua_b[::-1]), ('cap_b', cap_b[::-1])]
    C = (0.29, 0.0, 0.385 + TOP - 0.585)

    def place(s, z):
        l = -z; r = w(l) / (2 * math.pi); th = 2 * math.pi * s / w(l)
        px = C[0] + AXIS[0] * l + UP[0] * math.cos(th) * r
        pz = C[2] + AXIS[2] * l + UP[2] * math.cos(th) * r
        return (side * px, -math.sin(th) * r, pz)
    return Panel(name, edges, place)


def _top(name, colour, c, sleeve_len, cuff, prints):
    f = _body_panel('front', c, c['fdrop'], -0.13, False)
    b = _body_panel('back', c, c['bdrop'], 0.13, True)
    arm_len = length(f.edge('arm_r'))
    sr = _sleeve('sleeve_r', arm_len, sleeve_len, cuff, 1)
    sl = _sleeve('sleeve_l', arm_len, sleeve_len, cuff, -1)
    seams = [('front', s, 'back', s) for s in ('sh_r', 'sh_l', 'side_r', 'side_l')]
    for sfx, sleeve in (('r', 'sleeve_r'), ('l', 'sleeve_l')):
        seams += [('front', 'arm_' + sfx, sleeve, 'cap_f'), ('back', 'arm_' + sfx, sleeve, 'cap_b')]
        # underarm: front half to back half of the same sleeve (ua_b runs cuff -> armpit, so it is compared reversed)
        seams += [(sleeve, 'ua_f', sleeve, 'ua_b')]
    g = Garment(name, colour, [f, b, sr, sl], seams, prints)
    g.cut = c; g.arm_len = arm_len; g.sleeve_len = sleeve_len; g.cuff = cuff
    return g


def seam_pairs(g, pa, ea, pb, eb):
    """Vertex-to-vertex pairs (2D points) for one seam, b reversed when that is the closer match in 3D."""
    A, B = g.panel(pa), g.panel(pb)
    a, b = A.edge(ea), B.edge(eb)
    d = lambda bb: sum(math.dist(A.place(*p), B.place(*q)) for p, q in zip(a, bb))
    return list(zip(a, b if d(b) <= d(b[::-1]) else b[::-1]))


# ------------------------------------------------------------------ cargo pants
CROTCH = -0.31
HEM_Z = -1.10
_WIDTH = [(0.0, 0.43), (-0.14, 0.58), (CROTCH, 0.86), (-0.70, 0.86), (HEM_Z, 0.72)]      # half waist / leg circumference
STACK_M = 0.09                   # the sim lowers the waist this far onto a floor, so the long hem stacks at the ankle


def width(z):
    for (z0, w0), (z1, w1) in zip(_WIDTH, _WIDTH[1:]):
        if z >= z1: return w0 + (w1 - w0) * (z0 - z) / (z0 - z1)
    return _WIDTH[-1][1]


def leg_axis(z): return 0.142 + 0.04 * min(1.0, max(0.0, (CROTCH - z) / (CROTCH - HEM_Z)))


def _leg(name, side):
    """One cut piece per leg: s from +w/2 (front centre / front inseam) through 0 (outer side) to -w/2 (back)."""
    def rows(a, b, n): return [a + (b - a) * i / n for i in range(n + 1)]
    front = lambda zs: [(width(z) / 2, z) for z in zs]
    back = lambda zs: [(-width(z) / 2, z) for z in zs]
    waist = line((-width(0) / 2, 0), (width(0) / 2, 0), 34)
    rise_f, inseam_f = front(rows(0, CROTCH, 22)), front(rows(CROTCH, HEM_Z, 52))
    rise_b, inseam_b = back(rows(0, CROTCH, 22)), back(rows(CROTCH, HEM_Z, 52))
    hem = line((width(HEM_Z) / 2, HEM_Z), (-width(HEM_Z) / 2, HEM_Z), 32)
    edges = [('waist', waist), ('rise_f', rise_f), ('inseam_f', inseam_f), ('hem', hem),
             ('inseam_b', inseam_b[::-1]), ('rise_b', rise_b[::-1])]

    def place(s, z):
        w = width(z); t = max(-1.0, min(1.0, s / (w / 2)))
        wh = min(w, 0.60)                                         # hips only; the rest of the width is the crotch extension
        a = wh / (math.pi * 0.884); b = a * 0.72                  # half ellipse round the hips, perimeter ~ wh
        al = t * math.pi / 2
        hip = (a * math.cos(al), -b * math.sin(al))
        r = w / (2 * math.pi); th = t * math.pi
        tube = (leg_axis(z) + r * math.cos(th), -r * math.sin(th))
        k = max(0.0, min(1.0, (CROTCH + 0.16 - z) / 0.20)); k = k * k * (3 - 2 * k)
        x = hip[0] * (1 - k) + tube[0] * k; y = hip[1] * (1 - k) + tube[1] * k
        return (side * max(x, 0.0), y, WAIST + z)
    return Panel(name, edges, place)


def _cargo():
    r, l = _leg('leg_r', 1), _leg('leg_l', -1)
    seams = [('leg_r', 'rise_f', 'leg_l', 'rise_f'), ('leg_r', 'rise_b', 'leg_l', 'rise_b'),
             ('leg_r', 'inseam_f', 'leg_r', 'inseam_b'), ('leg_l', 'inseam_f', 'leg_l', 'inseam_b')]
    # small eye sigil on the right seat (s < 0 is the back of the leg piece)
    prints = [dict(panel='leg_r', art='eye', ink=(227, 20, 31), x=-0.17, z=-0.15, w=0.15, h=0.085)]
    return Garment('cargo_cage', (17, 17, 19), [r, l], seams, prints, pin=[('leg_r', 'waist'), ('leg_l', 'waist')])


# ------------------------------------------------------------------ the three garments
TEE_CUT = dict(nw=0.11, shx=0.295, shz=-0.072, uax=0.325, uaz=-0.325, hem=-0.73, fdrop=0.09, bdrop=0.032)
HOODIE_CUT = dict(nw=0.12, shx=0.30, shz=-0.075, uax=0.325, uaz=-0.345, hem=-0.75, fdrop=0.095, bdrop=0.03)


def garment(name):
    if name == 'tee_eye':
        return _top(name, (227, 20, 31), TEE_CUT, 0.22, 0.35, [
            dict(panel='front', art='eye_sigil', ink=(14, 12, 13), x=0.0, z=-0.335, w=0.38, h=0.36),
            dict(panel='back', art='number', ink=(235, 232, 225), x=0.0, z=-0.085, w=0.09, h=0.03)])
    if name == 'hoodie_raw':
        return _top(name, (13, 13, 15), HOODIE_CUT, 0.60, 0.24, [
            dict(panel='back', art='thorn', ink=(224, 228, 234), x=0.0, z=-0.47, w=0.46, h=0.32),     # below the folded hood
            dict(panel='front', art='wordmark', ink=(235, 232, 225), x=0.118, z=-0.248, w=0.138, h=0.053)])
    if name == 'cargo_cage':
        return _cargo()
    raise KeyError(name)


# ------------------------------------------------------------------ materials and cloth (read by atlas.py, finish.py, sew.py)
FABRIC = {'tee_eye':    dict(weave='jersey', rough=0.87, spec=0.05),       # cotton single jersey
          'hoodie_raw': dict(weave='fleece', rough=0.94, spec=0.06),
          'cargo_cage': dict(weave='twill',  rough=0.89, spec=0.03)}       # washed cotton twill, no sheen
SIM = {'tee_eye':    dict(mass=0.22, bend=1.2, tension=18, shear=8),       # soft, so the hem and sleeves fold
       'hoodie_raw': dict(mass=0.50, bend=14, tension=30, shear=15),
       'cargo_cage': dict(mass=0.38, bend=5, tension=30, shear=15)}


# ------------------------------------------------------------------ the hood (modelled, not simulated)
def _wback(t): return (1 - math.cos(2 * math.pi * t)) / 2      # 0 at centre front, 1 at centre back


def hood_neck(t):
    """Idealised neckline: t 0 = centre front, .25 = one side, .5 = centre back. finish.py passes the draped one."""
    return (0.095 * math.sin(2 * math.pi * t), -0.005 - 0.085 * math.cos(2 * math.pi * t), TOP - 0.03 - 0.065 * (1 - _wback(t)) ** 2)


def hood_rim(t):
    """The face opening with its cord channel: meets low at centre front, stands up round the back of the neck."""
    w = _wback(t)
    return (0.150 * math.sin(2 * math.pi * t), -0.108 + 0.222 * w, TOP - 0.105 + 0.175 * w ** 0.8)


def hood_surface(t, s, neck=hood_neck):
    """s 0 = neck seam, 1 = face opening. Between them the pouch hangs down the back and out over the shoulders."""
    a, b = neck(t), hood_rim(t)
    w = _wback(t)
    bell = math.sin(math.pi * s) if 0 < s < 1 else 0.0
    fold = bell * (0.007 * math.sin(2 * math.pi * 3 * _wback(t) + 9 * s) + 0.004 * math.sin(17 * s - 11 * w))
    side = math.copysign(abs(math.sin(2 * math.pi * t)) ** 0.8, math.sin(2 * math.pi * t))
    return (a[0] + (b[0] - a[0]) * s + 0.062 * side * bell ** 0.8,
            a[1] + (b[1] - a[1]) * s + bell ** 0.6 * w ** 1.2 * 0.118 + fold,
            a[2] + (b[2] - a[2]) * s - bell * (0.045 + 0.215 * w ** 2) + fold)
