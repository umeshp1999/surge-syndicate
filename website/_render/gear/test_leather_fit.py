"""python gear/test_leather_fit.py : send-back fixes (skin clearance, leather maps, edge wear, GLB instancing + webp)"""
import io, json, struct, unittest
import numpy as np
from PIL import Image
import gear_core as G
import glb_pack as P


def sphere(p):
    """nearest point + outward normal on a 100 mm sphere"""
    n = np.asarray(p, float); n = n / np.linalg.norm(n)
    return n * 0.1, n


class PushOut(unittest.TestCase):
    def test_no_vertex_stays_deeper_than_tolerance(self):
        rng = np.random.default_rng(2)
        d = rng.normal(size=(500, 3)); d /= np.linalg.norm(d, axis=1, keepdims=True)
        pts = d * rng.uniform(0.09, 0.11, (500, 1))
        out, before, after = G.push_out(pts, sphere, tol=0.002)
        r = np.linalg.norm(out, axis=1)
        self.assertEqual(before, int((np.linalg.norm(pts, axis=1) < 0.098).sum()))
        self.assertGreater(before, 50)
        self.assertEqual(after, 0)
        self.assertGreaterEqual(r.min(), 0.098)

    def test_vertices_outside_the_skin_do_not_move(self):
        pts = np.array([[0.12, 0, 0], [0, 0.0995, 0]])
        out, before, after = G.push_out(pts, sphere, tol=0.002)
        np.testing.assert_array_equal(out, pts)
        self.assertEqual((before, after), (0, 0))


class Spread(unittest.TestCase):
    def test_knuckle_plates_keep_a_gap_and_stay_centred(self):
        x = [-0.031, -0.010, 0.012, 0.019]          # last two plates overlap
        out = G.spread(x, 0.0165)
        self.assertGreaterEqual(np.diff(out).min(), 0.0165 - 1e-9)
        self.assertAlmostEqual(float(out.mean()), float(np.mean(x)), places=9)

    def test_spaced_values_are_left_alone(self):
        np.testing.assert_allclose(G.spread([0.0, 0.02, 0.05], 0.0165), [0.0, 0.02, 0.05])


class Lift(unittest.TestCase):
    def test_negative_tolerance_lifts_to_a_clearance_above_the_surface(self):
        pts = np.array([[0.099, 0, 0], [0, 0.101, 0], [0, 0, 0.11]])
        out, before, after = G.push_out(pts, sphere, tol=-0.003, margin=0.0031)
        self.assertEqual((before, after), (2, 0))
        self.assertGreaterEqual(np.linalg.norm(out, axis=1).min(), 0.103 - 1e-9)


class Envelope(unittest.TestCase):
    def test_smooth_lift_never_drops_below_what_each_point_needs(self):
        need = np.zeros(60); need[10] = 0.004; need[30:33] = 0.002; need[59] = 0.001
        lift = G.envelope(need, 5)
        self.assertTrue((lift >= need - 1e-12).all())
        self.assertLess(np.abs(np.diff(lift)).max(), 0.004 / 5)    # no steps: a ragged strap comes from spikes


class Leather(unittest.TestCase):
    def test_creases_are_rougher_than_grain_tops_and_vary(self):
        h, r = G.leather_maps(256, cells=20, seed=5, rough=0.46)
        self.assertEqual(h.shape, (256, 256)); self.assertEqual(r.shape, (256, 256))
        low, high = h < np.quantile(h, 0.15), h > np.quantile(h, 0.85)
        self.assertGreater(r[low].mean() - r[high].mean(), 0.10)
        self.assertGreater(r.std(), 0.04)
        self.assertGreater(r.min(), 0.25); self.assertLess(r.max(), 0.75)
        self.assertAlmostEqual(float(r.mean()), 0.46, delta=0.05)

    def test_maps_tile(self):
        h, _ = G.leather_maps(256, cells=20, seed=5)
        seam = np.abs(h[:, 0] - h[:, -1]).mean(); inner = np.abs(np.diff(h, axis=1)).mean()
        self.assertLess(seam, inner * 1.6)


class EdgeWear(unittest.TestCase):
    def test_convex_ridge_wears_flat_and_concave_do_not(self):
        # a folded strip: flat - ridge (convex, normal up) - flat - valley - flat
        z = np.array([0, 0, 0, 0.004, 0, 0, 0, -0.004, 0, 0, 0.0])
        co = np.array([(i * 0.004, 0, z[i]) for i in range(len(z))])
        no = np.tile((0, 0, 1.0), (len(z), 1))
        edges = [(i, i + 1) for i in range(len(z) - 1)]
        w = G.edge_wear(co, no, edges)
        self.assertGreater(w[3], 0.5)
        self.assertLess(w[1], 0.05)
        self.assertLess(w[7], 0.05)
        self.assertTrue(((w >= 0) & (w <= 1)).all())


def png(size, colour, mode='RGB'):
    o = io.BytesIO(); Image.new(mode, size, colour).save(o, 'PNG'); return o.getvalue()


def scene_glb():
    """two mirrored triangle meshes L / R, each a leather primitive and a print primitive, plus one image each"""
    blobs, acc, views = [], [], []
    def add(data, **a):
        views.append(dict(buffer=0, byteLength=len(data))); blobs.append(data)
        if a:
            acc.append(dict(bufferView=len(views) - 1, **a))
        return len(acc) - 1
    meshes = []
    for side, sx in (('L', 1), ('R', -1)):
        prims = []
        for mat in (0, 1):
            pos = np.array([(sx * 0.1, 0, 0), (sx * 0.2, 0, 0), (sx * 0.1, 0.1, 0)], '<f4')
            a_p = add(pos.tobytes(), componentType=5126, count=3, type='VEC3', min=pos.min(0).tolist(), max=pos.max(0).tolist())
            a_i = add(np.array([0, 1, 2], '<u2').tobytes(), componentType=5123, count=3, type='SCALAR')
            prims.append(dict(attributes=dict(POSITION=a_p), indices=a_i, material=mat))
        meshes.append(dict(name='boot_' + side, primitives=prims))
    images = []
    for name, size in (('boot_leather_nrm', (1024, 1024)), ('boot_mark', (400, 160))):
        data = png(size, (128, 128, 255, 200), 'RGBA') if name == 'boot_mark' else png(size, (128, 128, 255))
        add(data); images.append(dict(name=name, bufferView=len(views) - 1, mimeType='image/png'))
    off = 0; binc = b''
    for v, bl in zip(views, blobs):
        v['byteOffset'] = off; binc += bl + b'\0' * (-len(bl) % 4); off = len(binc)
    js = dict(asset=dict(version='2.0'), buffers=[dict(byteLength=len(binc))], bufferViews=views, accessors=acc, meshes=meshes,
              materials=[dict(name='boot_leather'), dict(name='boot_mark')], images=images,
              textures=[dict(source=0), dict(source=1)],
              nodes=[dict(mesh=0, name='boot_L'), dict(mesh=1, name='boot_R')], scenes=[dict(nodes=[0, 1])], scene=0)
    return P.write_glb(js, binc)


class Instance(unittest.TestCase):
    def test_right_side_reuses_left_geometry_but_keeps_its_own_print(self):
        src = scene_glb(); out = P.instance_mirror(src, 'boot_L', 'boot_R', own=('boot_mark',))
        js, binc = P.read_glb(out)
        nodes = {n['name']: n for n in js['nodes']}
        L, R = nodes['boot_L'], nodes['boot_R']
        self.assertEqual(R['mesh'], L['mesh']); self.assertEqual(R['scale'], [-1, 1, 1])
        own = [n for n in js['nodes'] if n['name'] == 'boot_R_boot_mark']
        self.assertEqual(len(own), 1); self.assertNotIn('scale', own[0])
        self.assertEqual([js['materials'][p['material']]['name'] for p in js['meshes'][L['mesh']]['primitives']], ['boot_leather'])
        self.assertIn(js['nodes'].index(own[0]), js['scenes'][0]['nodes'])
        # left keeps its print too
        lm = [n for n in js['nodes'] if n['name'] == 'boot_L_boot_mark']
        self.assertEqual(len(lm), 1)
        self.assertEqual(len(js['meshes']), 3)                      # shared body + two prints
        self.assertLess(len(binc), len(P.read_glb(src)[1]))         # the right body's buffers are gone
        for v in js['bufferViews']:
            self.assertEqual(v['byteOffset'] % 4, 0)
            self.assertLessEqual(v['byteOffset'] + v['byteLength'], len(binc))


class Webp(unittest.TestCase):
    def test_textures_become_webp_at_capped_size_with_the_extension(self):
        out = P.webp_textures(scene_glb(), {'boot_leather_nrm': 1024}, default=256)
        js, binc = P.read_glb(out)
        sizes = {}
        for im in js['images']:
            v = js['bufferViews'][im['bufferView']]
            pil = Image.open(io.BytesIO(binc[v['byteOffset']:v['byteOffset'] + v['byteLength']]))
            self.assertEqual((pil.format, im['mimeType']), ('WEBP', 'image/webp'))
            sizes[im['name']] = pil.size
        self.assertEqual(sizes['boot_leather_nrm'], (1024, 1024))
        self.assertEqual(sizes['boot_mark'], (256, 102))
        self.assertIn('EXT_texture_webp', js['extensionsRequired'])
        for i, t in enumerate(js['textures']):
            self.assertEqual(t['extensions']['EXT_texture_webp']['source'], i); self.assertNotIn('source', t)


if __name__ == '__main__':
    unittest.main()
