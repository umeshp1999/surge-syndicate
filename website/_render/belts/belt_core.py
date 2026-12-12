# SURGE belts (task 19): pure numpy geometry + texture maths (no bpy), so it is unit-tested outside Blender.
# Units: millimetres everywhere. build_belts.py (inside Blender) scales by 0.001 when it makes meshes.
import math
import numpy as np


# ------------------------------------------------------------------ hoop (the belt as worn: a closed ellipse in the XY plane)
def ellipse_perimeter(a, b):
    h = ((a - b) / (a + b)) ** 2
    return math.pi * (a + b) * (1 + 3 * h / (10 + math.sqrt(4 - 3 * h)))      # Ramanujan II, error < 1e-7 for this aspect


def hoop_path(a, b, n):
    """closed ellipse, phi = 0..2pi (counter-clockwise seen from +Z). returns pts (n+1, 3) with last == first, cumulative arclength (n+1)"""
    phi = np.linspace(0.0, 2 * math.pi, n + 1)
    pts = np.stack([a * np.cos(phi), b * np.sin(phi), np.zeros_like(phi)], 1)
    cum = np.concatenate([[0.0], np.cumsum(np.linalg.norm(np.diff(pts, axis=0), axis=1))])
    return pts, cum


def point_at(pts, cum, s):
    s = np.asarray(s, float) % cum[-1] if False else np.asarray(s, float)
    i = np.clip(np.searchsorted(cum, s, side='right') - 1, 0, len(cum) - 2)
    f = ((s - cum[i]) / np.maximum(cum[i + 1] - cum[i], 1e-12))[..., None]
    return pts[i] * (1 - f) + pts[i + 1] * f


def resample(pts, cum, spacing, start=0.0, stop=None):
    stop = cum[-1] if stop is None else stop
    s = np.arange(start, stop + 1e-9, spacing)
    return point_at(pts, cum, s)


def tangents(P):
    """unit tangent of an open polyline sampled densely (central difference, one-sided at the ends)"""
    T = np.empty_like(P); T[1:-1] = P[2:] - P[:-2]; T[0] = P[1] - P[0]; T[-1] = P[-1] - P[-2]
    return T / np.linalg.norm(T, axis=1, keepdims=True)


# ------------------------------------------------------------------ strap: rounded-edge leather section, swept along a path
def strap_profile(width, thick, r, arc_n):
    """closed section loop (x across, z thickness), counter-clockwise. third value = material of the segment that starts at this point:
    0 = leather (flat faces, takes the grain), 1 = painted edge (corner arcs + the 0.6 mm flat of the edge)."""
    hw, ht = width / 2, thick / 2
    pts = []
    pts.append((-(hw - r), ht, 0)); pts.append((0.0, ht, 0)); pts.append(((hw - r), ht, 0))             # top flat, mid vertex for the grain UV
    for k in range(arc_n + 1):                                                                           # top-right corner, +90 -> 0 deg
        a = math.pi / 2 * (1 - k / arc_n); pts.append(((hw - r) + r * math.cos(a), (ht - r) + r * math.sin(a), 1))
    for k in range(arc_n + 1):                                                                           # bottom-right corner, 0 -> -90
        a = -math.pi / 2 * k / arc_n; pts.append(((hw - r) + r * math.cos(a), -(ht - r) + r * math.sin(a), 1))
    pts[-1] = (pts[-1][0], pts[-1][1], 0)
    pts.append((0.0, -ht, 0)); pts.append((-(hw - r), -ht, 0))
    for k in range(arc_n + 1):                                                                           # bottom-left, -90 -> -180
        a = -math.pi / 2 - math.pi / 2 * k / arc_n; pts.append((-(hw - r) + r * math.cos(a), -(ht - r) + r * math.sin(a), 1))
    for k in range(arc_n + 1):                                                                           # top-left, 180 -> 90
        a = math.pi - math.pi / 2 * k / arc_n; pts.append((-(hw - r) + r * math.cos(a), (ht - r) + r * math.sin(a), 1))
    pts[-1] = (pts[-1][0], pts[-1][1], 1)
    # the mesh needs a clean loop: drop consecutive duplicates (arc ends coincide with the flat ends)
    out = []
    for p in pts:
        if out and abs(out[-1][0] - p[0]) < 1e-9 and abs(out[-1][1] - p[1]) < 1e-9:
            out[-1] = (out[-1][0], out[-1][1], p[2] if p[2] == 1 or out[-1][2] == 1 else out[-1][2]); continue
        out.append(p)
    if abs(out[0][0] - out[-1][0]) < 1e-9 and abs(out[0][1] - out[-1][1]) < 1e-9: out.pop()
    return out


def sweep_strap(P, T, N, wdir, prof, uv_mm=24.0, width_scale=None):
    """P (n,3) path, T tangents, N (n,3) thickness axis (unit, perpendicular to T), wdir across axis (3,) or (n,3).
    Returns dict verts (n*K,3), faces (quads + 2 end caps), loop_uv, face_mat, nsec, K. Face winding is fixed so normals point out."""
    P = np.asarray(P, float); n = len(P); K = len(prof); wdir = np.broadcast_to(np.asarray(wdir, float), (n, 3))
    s = np.concatenate([[0.0], np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))])
    ws = np.array([1.0 if width_scale is None else width_scale(float(x)) for x in s])
    W = max(abs(p[0]) for p in prof) * 2
    verts = np.empty((n * K, 3))
    for i in range(n):
        for k, (x, z, _) in enumerate(prof): verts[i * K + k] = P[i] + wdir[i] * (x * ws[i]) + N[i] * z
    faces, luv, fmat = [], [], []
    for i in range(n - 1):
        for k in range(K):
            k2 = (k + 1) % K; faces.append((i * K + k, i * K + k2, (i + 1) * K + k2, (i + 1) * K + k)); fmat.append(prof[k][2])
            xk, xk2 = prof[k][0] + W / 2, prof[k2][0] + W / 2
            luv += [(s[i] / uv_mm, xk / uv_mm), (s[i] / uv_mm, xk2 / uv_mm), (s[i + 1] / uv_mm, xk2 / uv_mm), (s[i + 1] / uv_mm, xk / uv_mm)]
    faces.append(tuple(range(K - 1, -1, -1))); fmat.append(1); luv += [(0.0, 0.0)] * K                    # start cap
    faces.append(tuple((n - 1) * K + k for k in range(K))); fmat.append(1); luv += [(0.0, 0.0)] * K       # end cap
    vol = 0.0
    for f in faces:
        a = verts[f[0]]
        for j in range(1, len(f) - 1): vol += float(np.dot(a, np.cross(verts[f[j]], verts[f[j + 1]]))) / 6.0
    if vol < 0:
        o, nf, nuv = 0, [], []
        for f in faces: nf.append(f[::-1]); nuv += luv[o:o + len(f)][::-1]; o += len(f)
        faces, luv = nf, nuv
    return dict(verts=verts, faces=faces, loop_uv=luv, face_mat=fmat, nsec=n, K=K, signed_volume=abs(vol))


def stitch_positions(P, spacing):
    """stitch centres + unit tangents along a polyline, first at spacing/2, none within spacing/4 of the end"""
    P = np.asarray(P, float); seg = np.linalg.norm(np.diff(P, axis=0), axis=1); cum = np.concatenate([[0.0], np.cumsum(seg)]); out = []
    for d in np.arange(spacing / 2, cum[-1] - spacing / 4 + 1e-9, spacing):
        i = int(np.clip(np.searchsorted(cum, d, side='right') - 1, 0, len(seg) - 1)); f = (d - cum[i]) / max(seg[i], 1e-12)
        t = P[i + 1] - P[i]; out.append((P[i] * (1 - f) + P[i + 1] * f, t / np.linalg.norm(t)))
    return out


# ------------------------------------------------------------------ leather grain (24 mm tile)
def _pnoise(h, w, px, seed):
    rng = np.random.default_rng(seed); f = np.fft.fft2(rng.standard_normal((h, w)))
    ky = np.fft.fftfreq(h)[:, None]; kx = np.fft.fftfreq(w)[None, :]
    n = np.real(np.fft.ifft2(f * np.exp(-(kx ** 2 + ky ** 2) * (np.pi * px) ** 2 / 2))); return (n - n.mean()) / (n.std() + 1e-9)


def leather_height(n=1024, seed=3, cells=17):
    """pebbled full-grain: jittered-cell (Voronoi) pebbles with creased borders, domed tops, fine pore noise. Tileable. returns [v,u] in 0..1"""
    rng = np.random.default_rng(seed); J = rng.uniform(0.15, 0.85, (cells, cells, 2)); g = np.arange(cells)
    v, u = np.mgrid[0:n, 0:n] / n * cells; cu, cv = np.floor(u).astype(int), np.floor(v).astype(int)
    f1 = np.full((n, n), 9.0); f2 = np.full((n, n), 9.0)
    for dv in (-1, 0, 1):
        for du in (-1, 0, 1):
            iu, iv = (cu + du) % cells, (cv + dv) % cells
            px = cu + du + J[iv, iu, 0]; py = cv + dv + J[iv, iu, 1]
            d = np.hypot(u - px, v - py); sm = d < f1; f2 = np.where(sm, f1, np.minimum(f2, d)); f1 = np.minimum(f1, d)
    border = np.clip((f2 - f1) / 0.52, 0, 1); border = border * border * (3 - 2 * border)       # crease between pebbles
    dome = np.clip(1 - f1 / 0.75, 0, 1) ** 0.6
    h = 0.55 * border + 0.45 * border * dome
    h = h * (0.9 + 0.1 * _pnoise(n, n, 1.5, seed + 1)) + 0.05 * _pnoise(n, n, 0.8, seed + 2) + 0.06 * _pnoise(n, n, n / cells * 2.2, seed + 3)
    h = (h - h.min()) / (h.max() - h.min()); return h


def grain_normal(h, strength):
    """tangent-space normal map (OpenGL / glTF: R=+u, G=+v) from a height field [v,u]; strength = slope per height unit per pixel scaled by the pixel count"""
    n = h.shape[0]; k = strength * 256.0 / n
    du = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) / 2 * n / 256.0; dv = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) / 2 * n / 256.0
    nm = np.dstack([-du * strength, -dv * strength, np.ones_like(h)]); nm /= np.linalg.norm(nm, axis=2, keepdims=True)
    return nm * 0.5 + 0.5


def grain_roughness(h, seed=9):
    """pebble tops are burnished (lower roughness), creases and wear patches rougher"""
    n = h.shape[0]; wear = _pnoise(n, n, n / 6.0, seed)
    r = 0.62 - 0.30 * np.clip(h, 0, 1) ** 1.2 + 0.06 * wear
    return np.clip(r, 0.28, 0.82)


# ------------------------------------------------------------------ chain
def link_pitch(Lo, d, slack=0.5):
    """pitch of an interlocked chain = inner link length (outer - 2 wire), less a little slack so links hang loose"""
    return Lo - 2 * d - slack


def chain_layout(pts, cum, pitch, gap, start_phi_deg=-90.0):
    """link centres along the closed hoop, leaving a clasp gap centred on the point whose polar angle is start_phi_deg.
    returns dict centres, tangents (unit), radials (unit, in plane, outward), gap_mm, s0"""
    P = cum[-1]; ang = np.degrees(np.arctan2(pts[:, 1], pts[:, 0])); dd = (ang - start_phi_deg + 180) % 360 - 180
    s_start = float(cum[int(np.argmin(np.abs(dd[:-1])))])
    nl = int(math.floor((P - gap) / pitch)); gap_act = P - nl * pitch
    s = s_start + gap_act / 2 + pitch / 2 + np.arange(nl) * pitch; s = s % P
    c = point_at(pts, cum, s); e = 0.5
    t = point_at(pts, cum, (s + e) % P) - point_at(pts, cum, (s - e) % P); t /= np.linalg.norm(t, axis=1, keepdims=True)
    r = np.stack([t[:, 1], -t[:, 0], np.zeros(len(t))], 1)
    return dict(centres=c.tolist(), tangents=t.tolist(), radials=r.tolist(), gap_mm=float(gap_act), s0=s_start, perimeter=float(P))


def stadium_pts(Lo, Wo, d, n=120):
    """centre-line of a stadium (chain-link shaped) wire loop in its own plane: x = length, y = width. Same outline as jewel_common.link_part."""
    r = d / 2; hx = Lo / 2 - r; R = Wo / 2 - r; st = max(0.0, hx - R); seg = math.pi * R; tot = 2 * seg + 4 * st; out = []
    for k in range(n):
        u = k / n * tot
        if u < seg: a = -math.pi / 2 + u / R; out.append((st + R * math.cos(a), R * math.sin(a)))
        elif u < seg + 2 * st: out.append((st - (u - seg), R))
        elif u < 2 * seg + 2 * st: a = math.pi / 2 + (u - seg - 2 * st) / R; out.append((-st + R * math.cos(a), R * math.sin(a)))
        else: out.append((-st + (u - 2 * seg - 2 * st), -R))
    return np.array(out)


def thorn_hook_j(t0, tB, Lo, Wo, d, root_r=6.5, hook_r=1.25, sweep_deg=190.0, n=110):
    """chain-belt clasp, local coords (t along the belt, r radial-outward, z=0). The thorn leaves ring A at (t0, 0), lies over the NEAR wire of the
    stadium receiving link centred at tB (plane (t, z), hole axis = radial), drops into its window and curls back UNDER that wire (sweep_deg about the wire):
    a hook that captures the wire. Tapered tube radius root_r -> hook_r."""
    wt = tB - (Lo / 2 - d / 2); ra = d / 2 + hook_r + 0.6; D = wt - t0
    P = np.array([[t0, 0.0], [t0 + 0.40 * D, 1.0], [wt - 0.28 * D, ra], [wt, ra]]); s = np.linspace(0.0, 1.0, n)[:, None]
    B = (1 - s) ** 3 * P[0] + 3 * (1 - s) ** 2 * s * P[1] + 3 * (1 - s) * s ** 2 * P[2] + s ** 3 * P[3]
    a = np.radians(np.linspace(90.0, 90.0 - sweep_deg, 48)[1:]); arc = np.column_stack([wt + ra * np.cos(a), ra * np.sin(a)])
    xy = np.vstack([B, arc]); pts = np.column_stack([xy[:, 0], xy[:, 1], np.zeros(len(xy))])
    L = np.concatenate([[0.0], np.cumsum(np.linalg.norm(np.diff(pts, axis=0), axis=1))]); sa = L[n - 1]
    x = np.minimum(1.0, L / sa); rad = hook_r + (root_r - hook_r) * (1 - x) ** 1.6; rad[0] = root_r
    return dict(pts=pts, radius=rad, length=float(L[-1]), near_wire_t=float(wt), hook_radius=float(ra))


def arch_offsets(u, u0, hs, base, H):
    """radial offset of the narrow strap's centre-line: lies flat on the belt face (offset `base`) outside |u-u0| >= hs and rises in a smooth
    (1-x^2)^2 arch of height H at u0 (zero slope at the ends, max slope 1.54*H/hs)."""
    x = (np.asarray(u, float) - u0) / hs; k = np.clip(1 - x * x, 0.0, None); return base + H * k * k


def thorn_hook(t0, tB, root_r=6.5, dip=12.0, out=9.0, n=90):
    """chain-belt thorn buckle path in the hoop plane. local coords (t along the belt, r radial-outward, z=0).
    Starts welded to ring A at t0 heading along +t, dips inward (-r) to clear ring B's wire, then curls outward (+r) and
    pierces ring B's hole (ring B is in the plane (t, z) centred at tB, so its hole axis is r). Tapered tube radius."""
    D = tB - t0
    P = np.array([[t0, 0.0], [t0 + 0.50 * D, -1.45 * dip], [tB - 0.12 * D, -1.1 * dip], [tB + 3.5, out]])
    s = np.linspace(0.0, 1.0, n)[:, None]
    B = (1 - s) ** 3 * P[0] + 3 * (1 - s) ** 2 * s * P[1] + 3 * (1 - s) * s ** 2 * P[2] + s ** 3 * P[3]
    pts = np.column_stack([B[:, 0], B[:, 1], np.zeros(n)])
    L = np.concatenate([[0.0], np.cumsum(np.linalg.norm(np.diff(pts, axis=0), axis=1))]); u = L / L[-1]
    rad = np.maximum(root_r * (1 - u) ** 1.25 * (1 + 0.45 * np.exp(-u * 9.0)), 0.45); rad[0] = root_r
    return dict(pts=pts, radius=rad, length=float(L[-1]))
