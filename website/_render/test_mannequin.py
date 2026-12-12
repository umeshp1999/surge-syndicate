"""Task 29 acceptance test for the chrome mannequin exports (stdlib only, no Blender needed).
Run:  python website/_render/test_mannequin.py
Reads website/assets/3d/mannequin.glb, mannequin_collision.glb and _render/mannequin/mannequin_report.json
(the report is written by build_mannequin.py from the real mesh)."""
import json, os, struct, sys, unittest
HERE = os.path.dirname(os.path.abspath(__file__))
A3D = os.path.normpath(os.path.join(HERE, '..', 'assets', '3d'))
REPORT = os.path.join(HERE, 'mannequin', 'mannequin_report.json')

def read_glb(path):
    with open(path, 'rb') as f:
        magic, ver, _ = struct.unpack('<4sII', f.read(12))
        assert magic == b'glTF' and ver == 2
        clen, ctype = struct.unpack('<I4s', f.read(8))
        assert ctype == b'JSON'
        return json.loads(f.read(clen))

def stats(path):
    g = read_glb(path)
    tris, mn, mx = 0, [1e9] * 3, [-1e9] * 3
    for m in g['meshes']:
        for p in m['primitives']:
            tris += g['accessors'][p['indices']]['count'] // 3
            a = g['accessors'][p['attributes']['POSITION']]
            mn = [min(x, y) for x, y in zip(mn, a['min'])]; mx = [max(x, y) for x, y in zip(mx, a['max'])]
    return g, tris, [b - a for a, b in zip(mn, mx)], len(g['materials']) if 'materials' in g else 0

def read_head(path, zmin=1.55):
    """Return [(x, y, z, nx, ny, nz)] for display-GLB verts above zmin, in the build's Blender frame
    (Z up, front = -Y). The GLB is Y-up: glTF (x, y, z) = Blender (x, z, -y)."""
    g = read_glb(path)
    with open(path, 'rb') as f:
        f.seek(12); clen, _ = struct.unpack('<I4s', f.read(8)); f.seek(clen, 1)
        blen, _ = struct.unpack('<I4s', f.read(8)); blob = f.read(blen)
    def acc(i):
        a = g['accessors'][i]; bv = g['bufferViews'][a['bufferView']]
        off = bv.get('byteOffset', 0) + a.get('byteOffset', 0); stride = bv.get('byteStride', 12)
        return [struct.unpack_from('<3f', blob, off + k * stride) for k in range(a['count'])]
    out = []
    for m in g['meshes']:
        for p in m['primitives']:
            P = acc(p['attributes']['POSITION']); N = acc(p['attributes']['NORMAL'])
            for (x, y, z), (nx, ny, nz) in zip(P, N):
                if y > zmin: out.append((x, -z, y, nx, -nz, ny))
    return out

class Head(unittest.TestCase):
    """Task 29 review: the head must be a clean faceless ovoid (no nose ridge, no pits, no inverted normals)."""
    @classmethod
    def setUpClass(cls):
        cls.v = read_head(os.path.join(A3D, 'mannequin.glb'))

    def test_front_profile_has_no_nose(self):
        # frontmost y per 1 cm z-slice along the centre line (|x| < 2 cm), from just above the jaw seam to the crown.
        # A smooth ovoid has ONE forward-most point (y falls monotonically, then rises); a nose, brow ridge or lips add a
        # second extremum. First differences below 0.4 mm are treated as flat.
        prof = {}
        for x, y, z, *_ in self.v:
            if abs(x) < 0.02: prof[int(z * 100)] = min(prof.get(int(z * 100), 9), y)
        zs = [z for z in sorted(prof) if 163 <= z <= 183]
        d = [prof[b] - prof[a] for a, b in zip(zs, zs[1:])]
        signs = [1 if x > 0.0004 else -1 for x in d if abs(x) > 0.0004]
        changes = sum(1 for a, b in zip(signs, signs[1:]) if a != b)
        self.assertLessEqual(changes, 1, 'front profile has %d direction changes (nose/brow/lips): %s' % (changes, [round(x * 1000, 1) for x in d]))

    def test_head_normals_point_outward(self):
        pts = [p for p in self.v if p[2] > 1.65]
        cx = sum(p[0] for p in pts) / len(pts); cy = sum(p[1] for p in pts) / len(pts); cz = sum(p[2] for p in pts) / len(pts)
        bad = sum(1 for x, y, z, nx, ny, nz in pts if (nx * (x - cx) + ny * (y - cy) + nz * (z - cz)) < 0)
        self.assertLess(bad / len(pts), 0.002, '%d of %d head normals point inward (pit / inverted face)' % (bad, len(pts)))

    def test_head_is_symmetric_ovoid(self):
        # left/right silhouette widths at each 2 cm slice in the face band must match within 3 mm (no one-sided ear/pit)
        for zc in (1.70, 1.74, 1.78, 1.82):
            xs = [x for x, y, z, *_ in self.v if abs(z - zc) < 0.01]
            self.assertAlmostEqual(max(xs), -min(xs), delta=0.003, msg='asymmetric at z=%.2f' % zc)

class Mannequin(unittest.TestCase):
    def test_display_glb_budget(self):
        p = os.path.join(A3D, 'mannequin.glb')
        self.assertTrue(os.path.exists(p), 'mannequin.glb missing')
        self.assertLessEqual(os.path.getsize(p), 4 * 1024 * 1024)
        g, tris, size, nmat = stats(p)
        self.assertLessEqual(tris, 100000)
        self.assertGreater(tris, 30000, 'too coarse for chrome')
        self.assertAlmostEqual(max(size), 1.86, delta=0.03)   # height is the largest extent in an A-pose
        self.assertGreaterEqual(nmat, 1)
        mat = g['materials'][0]['pbrMetallicRoughness']
        self.assertEqual(mat.get('metallicFactor', 1.0), 1.0)

    def test_collision_glb(self):
        p = os.path.join(A3D, 'mannequin_collision.glb')
        self.assertTrue(os.path.exists(p), 'mannequin_collision.glb missing')
        _, tris, size, _ = stats(p)
        self.assertLessEqual(tris, 20000)
        self.assertAlmostEqual(max(size), 1.86, delta=0.03)

    def test_report(self):
        self.assertTrue(os.path.exists(REPORT), 'report missing')
        with open(REPORT) as f: r = json.load(f)
        self.assertAlmostEqual(r['height_m'], 1.86, delta=0.01)
        self.assertAlmostEqual(r['arm_angle_deg_left'], 35, delta=4)
        self.assertAlmostEqual(r['arm_angle_deg_right'], 35, delta=4)
        # eyes/nose/lips are the largest local relief in the face band: smoothing must remove >= 75% of it
        self.assertGreaterEqual(r['face_roughness_reduction'], 0.75, 'face features still present')
        self.assertLess(r['face_roughness_mm_after'], 1.0)
        self.assertTrue(r['licence']['assets'].startswith('CC0'))

if __name__ == '__main__':
    unittest.main(verbosity=2)
