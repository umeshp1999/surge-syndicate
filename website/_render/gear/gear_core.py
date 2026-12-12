# Task 34 shared maths (bpy-free): paths, strap sweeps, chain layout, tiling height textures, mesh-graph geodesics. Units: metres.
import heapq, os
import numpy as np

# the client's official calligraphic wordmark (CLAUDE.md round 10); never the old `-white@` files
LOGO = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'assets', 'brand', 'surge-wordmark@2x.png'))


ALPHA_CUT = 0.4   # cut-out threshold shared with the decal material (glTF alphaMode MASK)


def decal_alpha(alpha, out_w, spread):
    """calligraphic hairlines vanish when a print is decimated then cut out: grow by `spread` source px, then area-average"""
    a = np.asarray(alpha, np.float32)
    for axis in (0, 1):
        g = a.copy()
        for s in range(1, spread + 1):
            fwd = [slice(None)] * 2; back = [slice(None)] * 2
            fwd[axis] = slice(s, None); back[axis] = slice(None, -s)
            g[tuple(fwd)] = np.maximum(g[tuple(fwd)], a[tuple(back)])
            g[tuple(back)] = np.maximum(g[tuple(back)], a[tuple(fwd)])
        a = g
    h, w = a.shape
    out_w = min(out_w, w); out_h = max(1, int(round(h * out_w / w)))
    for axis, n in ((0, out_h), (1, out_w)):
        edges = np.round(np.linspace(0, a.shape[axis], n + 1)).astype(int)
        a = np.add.reduceat(a, edges[:-1], axis=axis) / np.diff(edges).reshape([-1 if k == axis else 1 for k in range(2)])
    return a.astype(np.float32)


def _u(v):
    n = np.linalg.norm(v)
    return v / n if n > 1e-12 else v


# ---------------------------------------------------------------- paths
def catmull(pts, per=12, closed=False):
    """Catmull-Rom through every control point; `per` samples per segment"""
    P = np.asarray(pts, float); n = len(P); out = []
    segs = n if closed else n - 1
    for i in range(segs):
        p1, p2 = P[i], P[(i + 1) % n]
        p0 = P[(i - 1) % n] if (closed or i > 0) else 2 * p1 - p2
        p3 = P[(i + 2) % n] if (closed or i + 2 < n) else 2 * p2 - p1
        for k in range(per):
            t = k / per
            out.append(0.5 * ((2 * p1) + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (3 * p1 - p0 - 3 * p2 + p3) * t ** 3))
    out.append(P[0] if closed else P[-1])
    return np.array(out)


def resample(pts, step):
    """polyline resampled at (close to) `step` spacing, ends kept"""
    P = np.asarray(pts, float)
    seg = np.linalg.norm(np.diff(P, axis=0), axis=1); cum = np.concatenate([[0], np.cumsum(seg)])
    n = max(2, int(round(cum[-1] / step)) + 1); d = np.linspace(0, cum[-1], n)
    return np.stack([np.interp(d, cum, P[:, k]) for k in range(3)], axis=1)


def signed_volume(verts, faces):
    V = np.asarray(verts, float); vol = 0.0
    for f in faces:
        for i in range(1, len(f) - 1):
            vol += np.dot(V[f[0]], np.cross(V[f[i]], V[f[i + 1]]))
    return vol / 6.0


def sweep_rect(path, normals, width, thick, tile=0.02, cap=True, bevel=0.35):
    """flat strap along `path`; `normals` = outward surface normal per sample. Eight-sided bevelled rectangle section.
    Returns verts, faces, per-loop uv (u = length / tile, v across width / tile)"""
    P = np.asarray(path, float); N = np.asarray(normals, float); n = len(P)
    hw, ht = width / 2, thick / 2; b = min(hw, ht) * bevel
    prof = [(-hw + b, ht), (hw - b, ht), (hw, ht - b), (hw, -ht + b), (hw - b, -ht), (-hw + b, -ht), (-hw, -ht + b), (-hw, ht - b)] if b > 0 else \
           [(-hw, ht), (hw, ht), (hw, -ht), (-hw, -ht)]
    S = len(prof); verts = []
    cum = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))])
    for i in range(n):
        t = _u(P[min(i + 1, n - 1)] - P[max(i - 1, 0)])
        nn = _u(N[i] - t * np.dot(N[i], t)); side = np.cross(t, nn)
        for a, c in prof:
            verts.append(P[i] + side * a + nn * c)
    per = [0.0]
    for k in range(1, S + 1):
        per.append(per[-1] + np.hypot(prof[k % S][0] - prof[k - 1][0], prof[k % S][1] - prof[k - 1][1]))
    faces, uv = [], []
    for i in range(n - 1):
        for k in range(S):
            k2 = (k + 1) % S
            faces.append([i * S + k, (i + 1) * S + k, (i + 1) * S + k2, i * S + k2])
            uv += [(cum[i] / tile, per[k] / tile), (cum[i + 1] / tile, per[k] / tile), (cum[i + 1] / tile, per[k + 1] / tile), (cum[i] / tile, per[k + 1] / tile)]
    if cap:
        faces.append([k for k in range(S)]); uv += [(0, k / S) for k in range(S)]
        faces.append([(n - 1) * S + k for k in range(S - 1, -1, -1)]); uv += [(0, k / S) for k in range(S)]
    if signed_volume(verts, faces) < 0:
        faces = [f[::-1] for f in faces]
        out, at = [], 0
        for f in faces:
            out += uv[at:at + len(f)][::-1]; at += len(f)
        uv = out
    return np.array(verts), faces, uv


def chain_layout(path, pitch):
    """[(position, tangent, index)] every `pitch` along path; odd links are turned 90 degrees by the builder"""
    P = np.asarray(path, float)
    cum = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))])
    out = []
    for i, d in enumerate(np.arange(pitch / 2, cum[-1], pitch)):
        j = min(max(np.searchsorted(cum, d, 'right') - 1, 0), len(P) - 2)
        f = (d - cum[j]) / max(cum[j + 1] - cum[j], 1e-12)
        out.append((P[j] * (1 - f) + P[j + 1] * f, _u(P[j + 1] - P[j]), i))
    return out


# ---------------------------------------------------------------- tiling height textures, [0..1]
def _pnoise(n, px, seed):
    f = np.fft.fft2(np.random.default_rng(seed).standard_normal((n, n)))
    ky = np.fft.fftfreq(n)[:, None]; kx = np.fft.fftfreq(n)[None, :]
    a = np.real(np.fft.ifft2(f * np.exp(-(kx ** 2 + ky ** 2) * (np.pi * px) ** 2 / 2)))
    return (a - a.mean()) / (a.std() + 1e-9)


def _norm(h):
    return (h - h.min()) / (h.max() - h.min() + 1e-9)


def leather_grain(n=512, cells=26, seed=1):
    """pebble grain: periodic Worley cells with raised centres and creased borders"""
    rng = np.random.default_rng(seed)
    pts = (np.stack(np.meshgrid(np.arange(cells), np.arange(cells)), -1) + rng.random((cells, cells, 2)) * 0.9) / cells
    y, x = np.mgrid[0:n, 0:n] / n
    x = x + _pnoise(n, n / 60, seed + 3) * 0.004; y = y + _pnoise(n, n / 60, seed + 4) * 0.004
    d1 = np.full((n, n), 9.0); d2 = np.full((n, n), 9.0)
    ci, cj = np.floor(x * cells).astype(int), np.floor(y * cells).astype(int)
    for oy in (-1, 0, 1):
        for ox in (-1, 0, 1):
            p = pts[(cj + oy) % cells, (ci + ox) % cells]
            dx = x - p[..., 0]; dy = y - p[..., 1]
            d = np.hypot(dx - np.round(dx), dy - np.round(dy)) * cells
            new2 = np.where(d < d1, d1, np.minimum(d2, d)); d1 = np.minimum(d1, d); d2 = new2
    edge = np.clip((d2 - d1) / 0.35, 0, 1)
    return _norm(edge ** 0.6 + 0.12 * _pnoise(n, 2.0, seed + 1) + 0.15 * _pnoise(n, 14.0, seed + 2))


def herringbone(n=512, ribs=16, seed=2):
    """webbing: diagonal yarn floats mirroring every band"""
    y, x = np.mgrid[0:n, 0:n] / n
    band = np.floor(y * 6).astype(int) % 2
    s = np.where(band == 0, x * ribs + y * ribs, x * ribs - y * ribs)
    h = np.abs(np.sin(np.pi * s)) ** 0.5 * (0.85 + 0.15 * np.cos(2 * np.pi * y * 6) ** 2)
    return _norm(h + 0.05 * _pnoise(n, 1.5, seed))


def ripstop(n=512, grid=10, seed=3):
    y, x = np.mgrid[0:n, 0:n] / n
    weave = 0.25 * (np.sin(2 * np.pi * x * grid * 8) * np.sin(2 * np.pi * y * grid * 8))
    line = np.maximum(np.clip(1 - np.abs(((x * grid) % 1) - 0.5) * 14, 0, 1), np.clip(1 - np.abs(((y * grid) % 1) - 0.5) * 14, 0, 1))
    return _norm(weave + line + 0.08 * _pnoise(n, 3.0, seed))


def rib_knit(n=512, wales=16, courses=28, seed=4):
    """1x1 rib: alternate raised knit wales (V stitches) and recessed purls"""
    y, x = np.mgrid[0:n, 0:n] / n
    X = x * wales; fx = X % 1; fy = (y * courses) % 1; i = np.floor(X).astype(int)
    leg = lambda c: np.clip(1 - (np.abs(fx - c - (fy - 0.5) * 0.28 * np.sign(0.5 - c)) / 0.24) ** 2, 0, 1) ** 0.5
    knit = 0.35 + 0.65 * np.maximum(leg(0.3), leg(0.7)) * (0.75 + 0.25 * np.sin(np.pi * fy))
    purl = 0.25 * np.sin(np.pi * fy) ** 0.7
    return _norm(np.where(i % 2 == 0, knit, purl) + 0.05 * _pnoise(n, 1.3, seed))


def leather_maps(n=1024, cells=26, seed=1, rough=0.46):
    """(height, roughness), both periodic. Pebble grain + pores + flex creases; creases are matte, grain tops are polished by wear"""
    grain = leather_grain(n, cells, seed)
    crease = np.clip(1 - np.abs(_pnoise(n, n / 14, seed + 11)) * 2.6, 0, 1) ** 2     # thin branching valleys
    fold = np.clip(1 - np.abs(_pnoise(n, n / 5, seed + 12)) * 3.0, 0, 1) ** 2        # a few longer flex lines
    pore = np.clip(_pnoise(n, max(1.0, n / 512), seed + 13) - 1.4, 0, 1)
    h = _norm(grain - 0.45 * crease - 0.35 * fold - 0.25 * pore + 0.06 * _pnoise(n, n / 200 + 0.7, seed + 14))
    r = rough - 0.34 * (h - h.mean()) + 0.035 * _pnoise(n, n / 8, seed + 15) + 0.015 * _pnoise(n, 1.5, seed + 16)
    r += rough - r.mean()
    return h, np.clip(r, 0.27, 0.73)


def edge_wear(co, normals, edges, start=0.06, span=0.35):
    """0..1 per vertex: how convex it is (bevels, rolled edges, toe crowns get rubbed; flats and valleys do not)"""
    co = np.asarray(co, float); no = np.asarray(normals, float)
    E = np.asarray(edges, int)
    acc = np.zeros_like(co); cnt = np.zeros(len(co)); ln = np.zeros(len(co))
    L = np.linalg.norm(co[E[:, 0]] - co[E[:, 1]], axis=1)
    for a, b in ((0, 1), (1, 0)):
        np.add.at(acc, E[:, a], co[E[:, b]]); np.add.at(cnt, E[:, a], 1); np.add.at(ln, E[:, a], L)
    cnt = np.maximum(cnt, 1)
    c = np.einsum('ij,ij->i', co - acc / cnt[:, None], no) / np.maximum(ln / cnt, 1e-9)
    return np.clip((c - start) / span, 0, 1)


def push_out(pts, query, tol=0.002, margin=0.0002, iters=8):
    """lift every point that sits more than `tol` under the skin back to `margin` above it.
    query(p) -> (nearest skin point, outward normal). returns (points, count under before, count under after)"""
    out = np.array(pts, float)

    def under(i):
        loc, n = query(out[i])
        return float(np.dot(out[i] - loc, n)) < -tol, np.asarray(loc), np.asarray(n)

    before = after = 0
    for i in range(len(out)):
        bad, loc, n = under(i)
        if not bad:
            continue
        before += 1
        for k in range(iters):
            out[i] = loc + n * (margin * (k + 1))   # lift grows if the nearest face flips (finger crotches, armpit)
            bad, loc, n = under(i)
            if not bad:
                break
        after += int(bad)
    return out, before, after


def spread(values, gap):
    """sorted 1-D positions pushed apart to at least `gap`, keeping their mean (knuckle plates must not overlap)"""
    out = np.array(values, float)
    for i in range(1, len(out)):
        out[i] = max(out[i], out[i - 1] + gap)
    return out - (out.mean() - np.mean(values))


def envelope(need, r):
    """smooth curve that is >= `need` everywhere: running max over +-r, then a box blur of the same radius"""
    a = np.maximum(np.asarray(need, float), 0.0)
    m = np.array([a[max(0, i - r):i + r + 1].max() for i in range(len(a))])
    return np.convolve(np.pad(m, r, 'edge'), np.ones(2 * r + 1) / (2 * r + 1), 'valid')


# ---------------------------------------------------------------- mesh graph
def _adj(co, edges):
    adj = [[] for _ in range(len(co))]
    for a, b in edges:
        d = float(np.linalg.norm(co[a] - co[b])); adj[a].append((b, d)); adj[b].append((a, d))
    return adj


def geodesic(co, edges, seeds, adj=None):
    adj = adj or _adj(co, edges)
    dist = np.full(len(co), np.inf); h = []
    for s in seeds:
        dist[s] = 0; h.append((0.0, s))
    heapq.heapify(h)
    while h:
        d, i = heapq.heappop(h)
        if d > dist[i]:
            continue
        for j, w in adj[i]:
            if d + w < dist[j]:
                dist[j] = d + w; heapq.heappush(h, (d + w, j))
    return dist


def find_tips(co, edges, dist, k=5, radius=0.02):
    """the k farthest points (by `dist`), each at least `radius` (geodesic) from the earlier ones; then taken in order of farthest-from-taken"""
    adj = _adj(co, edges)
    d = np.where(np.isfinite(dist), dist, -1.0)
    local = [i for i in range(len(co)) if d[i] >= 0 and all(d[j] <= d[i] for j, _ in adj[i])]
    local.sort(key=lambda i: -d[i])
    tips = []
    for i in local:
        if all(geodesic(co, edges, [t], adj)[i] > radius for t in tips):
            tips.append(i)
        if len(tips) == k:
            break
    return tips
