"""Exact point-to-triangle-mesh signed distance in numpy (task 119): an independent check of the Blender BVH report.
Sign = side of the nearest face's normal (faces oriented with the file's vertex normals), like Blender's BVHTree.find_nearest."""
import numpy as np


def closest_on_tri(p, a, b, c):
    """Closest point on triangle abc to p (rows), Ericson, vectorised."""
    ab, ac, ap = b - a, c - a, p - a
    d1, d2 = (ab * ap).sum(1), (ac * ap).sum(1)
    bp = p - b; d3, d4 = (ab * bp).sum(1), (ac * bp).sum(1)
    cp = p - c; d5, d6 = (ab * cp).sum(1), (ac * cp).sum(1)
    vc = d1 * d4 - d3 * d2; vb = d5 * d2 - d1 * d6; va = d3 * d6 - d5 * d4
    den = va + vb + vc; den = np.where(den == 0, 1e-30, den)
    q = a + ab * (vb / den)[:, None] + ac * (vc / den)[:, None]                  # face interior
    sf = lambda x: np.where(x == 0, 1e-30, x)
    m = (vc <= 0) & (d1 >= 0) & (d3 <= 0); q[m] = (a + ab * (d1 / sf(d1 - d3))[:, None])[m]                      # edge ab
    m = (vb <= 0) & (d2 >= 0) & (d6 <= 0); q[m] = (a + ac * (d2 / sf(d2 - d6))[:, None])[m]                      # edge ac
    m = (va <= 0) & ((d4 - d3) >= 0) & ((d5 - d6) >= 0); q[m] = (b + (c - b) * ((d4 - d3) / sf((d4 - d3) + (d5 - d6)))[:, None])[m]   # edge bc
    m = (d1 <= 0) & (d2 <= 0); q[m] = a[m]                                       # vertex regions win over edges
    m = (d3 >= 0) & (d4 <= d3); q[m] = b[m]
    m = (d6 >= 0) & (d5 <= d6); q[m] = c[m]
    return q


class Mesh:
    def __init__(self, pos, tri, vnormals):
        from scipy.spatial import cKDTree
        self.v = np.asarray(pos, float); self.f = np.asarray(tri, int)
        fn = np.cross(self.v[self.f[:, 1]] - self.v[self.f[:, 0]], self.v[self.f[:, 2]] - self.v[self.f[:, 0]])
        fn /= np.maximum(np.linalg.norm(fn, axis=1, keepdims=True), 1e-30)
        vn = np.asarray(vnormals, float)[self.f].mean(1)
        self.fn = np.where(((fn * vn).sum(1) >= 0)[:, None], fn, -fn)
        self.tree = cKDTree(self.v)
        deg = np.bincount(self.f.ravel(), minlength=len(self.v)); self.maxdeg = int(deg.max())
        self.vf = -np.ones((len(self.v), self.maxdeg), int); fill = np.zeros(len(self.v), int)
        for fi, tri_ in enumerate(self.f):
            for vi in tri_: self.vf[vi, fill[vi]] = fi; fill[vi] += 1

    def signed(self, pts, k=4):
        pts = np.asarray(pts, float); n = len(pts)
        _, nn = self.tree.query(pts, k=k)
        best = np.full(n, np.inf); sign = np.ones(n)
        for j in range(k):
            for s in range(self.maxdeg):
                fi = self.vf[nn[:, j], s]; ok = fi >= 0
                if not ok.any(): continue
                fidx = np.where(ok, fi, 0)
                a, b, c = (self.v[self.f[fidx, t]] for t in range(3))
                q = closest_on_tri(pts, a, b, c)
                d = np.where(ok, np.linalg.norm(pts - q, axis=1), np.inf)
                sg = np.sign(((pts - q) * self.fn[fidx]).sum(1)); sg[sg == 0] = 1
                better = d < best
                best = np.where(better, d, best); sign = np.where(better, sg, sign)
        return best * sign
