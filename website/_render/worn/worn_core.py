"""Fit the SURGE garments to the chrome mannequin (task 119). Pure numpy, no bpy, so it is unit-tested.

Frames. Blender axes (Z up, front = -Y, mannequin torso centred at y .118, feet on z 0). The garments were sewn on the
older skin-modifier body form (neck point at z .585, centred on y 0), so each is first SHIFTED into the mannequin frame
and then SKINNED: torso verts are narrowed to the mannequin's torso, sleeve verts follow the mannequin's real bent arm
(parallel-transport frames along the arm centreline), cargo legs follow the mannequin's legs. Anything still inside the
skin is PUSHED OUT to a small clearance (nearest-vertex signed distance on the dense display mesh).
"""
import numpy as np

# ---------------------------------------------------------------- frames
TORSO_Y = 0.118                                   # centre of the mannequin torso in y
SHIFT_TOPS = np.array([0.0, TORSO_Y, 0.978])      # pattern neck point z .585 -> mannequin neck point z 1.563
SHIFT_PANTS = np.array([0.0, TORSO_Y, 0.060])     # pattern waist z 1.0 -> mannequin hip z 1.06


def smoothstep(a, b, x):
    t = np.clip((np.asarray(x, float) - a) / (b - a), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


# ---------------------------------------------------------------- arm
# old straight sleeve axis (garment_core: ARM0..ARM1, sleeve start C), expressed in the mannequin frame
_dx, _dz = 0.50 - 0.265, -0.165 - 0.40
_L = float(np.hypot(_dx, _dz))
OLD_AXIS = np.array([_dx / _L, 0.0, _dz / _L])
OLD_UP = np.array([-OLD_AXIS[2], 0.0, OLD_AXIS[0]])
SLEEVE_C_OLD = np.array([0.29, 0.0, 0.385]) + SHIFT_TOPS

# the mannequin's right arm centreline (tracked on mannequin.glb with a stepping cross-section, track_limbs.py):
# upper arm goes out ~36 deg, the elbow is at about (.50,.05,1.18), the forearm swings forward (-y) and down
ARM_PTS = np.array([(0.335, 0.153, 1.401), (0.367, 0.148, 1.349), (0.403, 0.132, 1.301), (0.440, 0.124, 1.253),
                    (0.475, 0.094, 1.210), (0.505, 0.048, 1.176), (0.535, 0.003, 1.144), (0.559, -0.044, 1.114),
                    (0.575, -0.092, 1.079), (0.580, -0.140, 1.050), (0.596, -0.168, 1.027), (0.617, -0.205, 0.979)])


def _unit(v):
    v = np.asarray(v, float)
    return v / np.linalg.norm(v, axis=-1, keepdims=True)


def _rot_between(a, b):
    """Rotation matrix taking unit vector a to unit vector b (minimal rotation)."""
    a, b = _unit(a), _unit(b)
    v = np.cross(a, b); c = float(a @ b)
    if c < -0.999999: raise ValueError('opposite vectors')
    K = np.array([[0, -v[2], v[1]], [v[2], 0, -v[0]], [-v[1], v[0], 0]])
    return np.eye(3) + K + K @ K / (1.0 + c)


def _frames(pts):
    """Cumulative length, tangents at vertices and transported (U, B) frames. Frame 0 = old (AXIS, UP, Y) rotated onto T0."""
    seg = np.diff(pts, axis=0); sl = np.linalg.norm(seg, axis=1); st = seg / sl[:, None]
    s = np.concatenate([[0.0], np.cumsum(sl)])
    T = np.zeros_like(pts); T[0] = st[0]; T[-1] = st[-1]
    T[1:-1] = _unit(st[:-1] + st[1:])
    R0 = _rot_between(OLD_AXIS, T[0])
    U = [R0 @ OLD_UP]; B = [R0 @ np.array([0.0, 1.0, 0.0])]
    for i in range(1, len(pts)):
        R = _rot_between(T[i - 1], T[i])
        U.append(R @ U[-1]); B.append(R @ B[-1])
    return s, T, np.array(U), np.array(B)


_S, _T, _U, _B = _frames(ARM_PTS)


def sleeve_start():
    """Where the torso field puts the sleeve cap centre (so sleeve and body never tear apart)."""
    return torso_map(SLEEVE_C_OLD[None, :])[0]


def arm_map(pts, side):
    """Map points that sit around the OLD straight sleeve axis onto the mannequin's bent arm (side +1 right, -1 left)."""
    pts = np.array(pts, float)
    m = np.array([side, 1.0, 1.0])
    rel = pts * m - SLEEVE_C_OLD
    l = rel @ OLD_AXIS; u = rel @ OLD_UP; v = rel[:, 1]
    out = np.empty_like(pts)
    n = len(ARM_PTS)
    for k in range(len(pts)):
        lk = l[k]
        if lk <= 0.0:
            P = ARM_PTS[0] + _T[0] * lk; Uk, Bk = _U[0], _B[0]
        elif lk >= _S[-1]:
            P = ARM_PTS[-1] + _T[-1] * (lk - _S[-1]); Uk, Bk = _U[-1], _B[-1]
        else:
            i = int(np.searchsorted(_S, lk) - 1); t = (lk - _S[i]) / (_S[i + 1] - _S[i])
            P = ARM_PTS[i] * (1 - t) + ARM_PTS[i + 1] * t
            Uk = _unit(_U[i] * (1 - t) + _U[i + 1] * t); Bk = _unit(_B[i] * (1 - t) + _B[i + 1] * t)
        # the sleeve cap starts where the (unmoved) shoulder cap is and slides onto the real arm over the first 14 cm
        P = P + (sleeve_start() - ARM_PTS[0]) * (1.0 - float(smoothstep(0.0, 0.14, lk)))
        out[k] = P + u[k] * Uk + v[k] * Bk
    return out * m


def dist_to_polyline(p, pts):
    best = 9.0
    for a, b in zip(pts[:-1], pts[1:]):
        ab = b - a; t = np.clip((p - a) @ ab / (ab @ ab), 0, 1)
        best = min(best, float(np.linalg.norm(a + ab * t - p)))
    return best


def w_arm(pts, side):
    """1 on the sleeve, 0 on the torso. Based on the old axis: past the shoulder cap and close to the axis."""
    pts = np.array(pts, float)
    rel = pts * np.array([side, 1.0, 1.0]) - SLEEVE_C_OLD
    l = rel @ OLD_AXIS
    u = rel @ OLD_UP; v = rel[:, 1]
    r = np.hypot(u, v)
    return smoothstep(-0.03, 0.06, l) * (1.0 - smoothstep(0.10, 0.17, r))


# ---------------------------------------------------------------- torso (narrowing to the mannequin)
def torso_map(pts, kx_low=0.80, ky=0.95):
    """Anisotropic scale about the torso axis: the pattern was cut for a wider, deeper body form.
    kx_low / ky = ease: the lower the tighter (0.8 hugs the chest, 0.92 hangs loose)."""
    p = np.array(pts, float)
    z = p[:, 2]
    # shoulder cap: the mannequin's deltoid stands 4 cm further out and 3.5 cm higher than the cut's shoulder point
    ws = smoothstep(0.16, 0.29, np.abs(p[:, 0])) * smoothstep(1.28, 1.40, z) * (1.0 - smoothstep(1.50, 1.60, z))
    p[:, 0] += np.sign(p[:, 0]) * 0.045 * ws
    p[:, 2] += 0.035 * ws
    z = p[:, 2]
    kx = kx_low + (1.0 - kx_low) * smoothstep(1.20, 1.34, z)       # armhole and shoulders keep their cut width
    kyz = ky + (1.0 - ky) * smoothstep(1.20, 1.34, z)
    # the neckline was cut for a thicker neck than the mannequin has: pull it in
    neck = smoothstep(1.50, 1.56, z) * (1.0 - smoothstep(0.10, 0.17, np.abs(p[:, 0])))
    kx = kx * (1.0 - 0.30 * neck)
    p[:, 0] *= kx
    p[:, 1] = TORSO_Y + (p[:, 1] - TORSO_Y) * kyz
    return p


def fit_top(pts_garment, kx_low=0.80, ky=0.95, arms=True):
    """garment frame -> mannequin frame, torso narrowed, both sleeves on the arms."""
    p = np.array(pts_garment, float) + SHIFT_TOPS
    tor = torso_map(p, kx_low, ky)
    out = tor.copy()
    for side in ((1, -1) if arms else ()):
        w = w_arm(p, side)[:, None]
        out = out * (1 - w) + arm_map(p, side) * w
    return out


# ---------------------------------------------------------------- legs / cargo
CROTCH_G, HEM_G = -0.31, -1.10                     # garment_core.CROTCH / HEM_Z
_LEG_NEW = np.array([(1.00, 0.09), (0.87, 0.105), (0.70, 0.125), (0.55, 0.14), (0.45, 0.16), (0.30, 0.18), (0.15, 0.195), (0.03, 0.205)])


def leg_axis_old(z):
    """x of the old pant leg axis at mannequin height z (garment_core.leg_axis, waist z 1.06)."""
    zp = z - 1.06
    return 0.142 + 0.04 * float(np.clip((CROTCH_G - zp) / (CROTCH_G - HEM_G), 0.0, 1.0))


def leg_axis_new(z):
    zs, xs = _LEG_NEW[::-1, 0], _LEG_NEW[::-1, 1]
    return float(np.interp(z, zs, xs))


def leg_map(pts):
    p = np.array(pts, float)
    for k in range(len(p)):
        z = p[k, 2]
        w = float(smoothstep(0.0, 1.0, np.clip((0.80 - z) / 0.18, 0, 1)))
        if w <= 0: continue
        sgn = float(np.clip(p[k, 0] / 0.03, -1, 1))
        p[k, 0] += sgn * (leg_axis_new(z) - leg_axis_old(z)) * w
    return p


def hips_map(pts, kx=0.78, ky=0.80):
    """Pants: the waist/hip block was cut for a wider seat than the mannequin's."""
    p = np.array(pts, float)
    s = smoothstep(0.78, 0.92, p[:, 2])               # 0 on the legs, 1 at the seat and waist
    p[:, 0] *= 1.0 - (1.0 - kx) * s
    p[:, 1] = TORSO_Y + (p[:, 1] - TORSO_Y) * (1.0 - (1.0 - ky) * s)
    return p


def fit_pants(pts_garment):
    p = np.array(pts_garment, float) + SHIFT_PANTS
    return leg_map(hips_map(p))


# ---------------------------------------------------------------- head: a rounder display-mannequin skull
HEAD_YC = 0.121


def head_map(pts, kx=1.14, ky=1.25):
    """The old head is a tall narrow egg (15 cm wide, 24 cm tall). Widen it 14 % and deepen it 25 % above the jaw, keeping the neck
    and the 1.86 m crown. The same map is applied to head gear so it stays on the head."""
    p = np.array(pts, float)
    w = smoothstep(1.64, 1.72, p[:, 2])
    p[:, 0] *= 1.0 + (kx - 1.0) * w
    p[:, 1] = HEAD_YC + (p[:, 1] - HEAD_YC) * (1.0 + (ky - 1.0) * w)
    return p


# ---------------------------------------------------------------- open hoodie
def open_front(pts, torso_y=TORSO_Y, gap=0.09, sgn=None):
    """Pull the two halves of a split front apart. sgn = per-vertex side tag from the cut (default: sign of x)."""
    p = np.array(pts, float)
    wf = smoothstep(0.0, 1.0, np.clip((torso_y + 0.02 - p[:, 1]) / 0.08, 0, 1))
    near = 1.0 - smoothstep(0.0, 0.12, np.abs(p[:, 0]))
    g = gap * (1.0 - smoothstep(1.50, 1.56, p[:, 2]))
    if sgn is None: sgn = np.where(p[:, 0] >= 0, 1.0, -1.0)
    p[:, 0] += sgn * g * near * wf
    return p


# ---------------------------------------------------------------- body surface: signed push-out
class Body:
    """Dense surface samples with outward normals (the display mannequin vertices)."""
    def __init__(self, points, normals):
        from scipy.spatial import cKDTree
        self.p = np.asarray(points, float); self.n = np.asarray(normals, float)
        self.tree = cKDTree(self.p)

    def signed(self, pts, k=6):
        """Conservative signed distance: min over the k nearest surface samples of (p - q) . n."""
        _, idx = self.tree.query(pts, k=k)
        d = np.einsum('nkj,nkj->nk', pts[:, None, :] - self.p[idx], self.n[idx])
        j = d.argmin(1)
        r = np.arange(len(pts))
        return d[r, j], self.n[idx[r, j]]


def push_out(pts, body, clearance=0.004, iters=4):
    p = np.array(pts, float)
    for _ in range(iters):
        d, n = body.signed(p)
        m = d < clearance
        if not m.any(): break
        p[m] += n[m] * (clearance - d[m])[:, None]
    return p
