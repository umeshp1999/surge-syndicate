"""python C:/.../gear/test_gear_core.py  (bpy-free)"""
import unittest, numpy as np
import gear_core as G


class Paths(unittest.TestCase):
    def test_catmull_passes_through_control_points(self):
        P = [(0, 0, 0), (1, 0, 0), (1, 1, 0), (2, 1, 0)]
        path = G.catmull(P, per=10)
        for p in P:
            self.assertLess(np.linalg.norm(path - np.array(p), axis=1).min(), 1e-9)

    def test_resample_gives_even_steps(self):
        path = G.resample([(0, 0, 0), (0.3, 0, 0), (1.0, 0, 0)], 0.1)
        d = np.linalg.norm(np.diff(path, axis=0), axis=1)
        self.assertEqual(len(path), 11)
        np.testing.assert_allclose(d, 0.1, atol=1e-9)

    def test_sweep_rect_is_closed_outward_solid(self):
        path = G.resample([(0, 0, 0), (0.1, 0, 0)], 0.01)
        nrm = np.tile((0, 0, 1.0), (len(path), 1))
        v, f, uv = G.sweep_rect(path, nrm, width=0.02, thick=0.002, tile=0.02, bevel=0)
        self.assertEqual(len(uv), sum(len(x) for x in f))
        vol = G.signed_volume(v, f)
        self.assertAlmostEqual(vol, 0.1 * 0.02 * 0.002, delta=1e-9)   # positive = normals point outward

    def test_chain_links_alternate_and_keep_pitch(self):
        path = G.resample([(0, 0, 0), (0.1, 0, 0)], 0.001)
        links = G.chain_layout(path, pitch=0.01)
        self.assertGreaterEqual(len(links), 9)
        self.assertEqual([l[2] % 2 for l in links[:4]], [0, 1, 0, 1])
        np.testing.assert_allclose(np.diff([l[0][0] for l in links]), 0.01, atol=1e-6)


class Textures(unittest.TestCase):
    def test_height_textures_are_normalised_and_tile(self):
        for fn in (G.leather_grain, G.herringbone, G.ripstop, G.rib_knit):
            h = fn(256)
            self.assertEqual(h.shape, (256, 256), fn.__name__)
            self.assertGreaterEqual(h.min(), 0.0); self.assertLessEqual(h.max(), 1.0)
            seam = np.abs(h[:, 0] - h[:, -1]).mean(); inner = np.abs(np.diff(h, axis=1)).mean(axis=0).max()
            self.assertLess(seam, inner + 1e-3, fn.__name__ + ' seam')


class Brand(unittest.TestCase):
    def test_prints_use_the_official_client_wordmark(self):
        # the pre-12-Dec `-white@` wordmark is the wrong letterforms; the official trace is 1428x526 at @2x
        import struct, os
        self.assertEqual(os.path.basename(G.LOGO), 'surge-wordmark@2x.png')
        with open(G.LOGO, 'rb') as f:
            head = f.read(24)
        self.assertEqual(struct.unpack('>II', head[16:24]), (1428, 526))


class Decal(unittest.TestCase):
    def test_hairlines_survive_the_cutout(self):
        a = np.zeros((200, 1400), np.float32)
        a[101, 100:1300] = 1.0                      # 1 px hairline on an odd row (nearest decimation drops it)
        a[20:60, 100:400] = 1.0                     # a thick stroke
        out = G.decal_alpha(a, out_w=700, spread=4)
        self.assertEqual(out.shape, (100, 700))
        solid = out > G.ALPHA_CUT
        self.assertTrue(solid[:, 100:600].any(axis=1)[48:53].any(), 'hairline lost')
        self.assertTrue((solid[48:53, 60:640].sum(axis=0) >= 2).all(), 'hairline thinner than 2 px')
        self.assertFalse(solid[80:, :].any(), 'background filled')
        self.assertLessEqual(int(solid[:40, 100].sum()), 25, 'thick stroke bloated')


class Graph(unittest.TestCase):
    def test_geodesic_and_tips_on_a_star(self):
        # three arms from a hub: the three arm ends are the tips
        co = [(0, 0, 0)]; edges = []
        for a, (dx, dy) in enumerate([(1, 0), (0, 1), (-1, 0)]):
            prev = 0
            for k in range(1, 6):
                co.append((dx * k, dy * k, 0)); i = len(co) - 1; edges.append((prev, i)); prev = i
        d = G.geodesic(np.array(co, float), edges, [0])
        self.assertEqual(d.max(), 5)
        tips = G.find_tips(np.array(co, float), edges, d, k=3, radius=1.5)
        self.assertEqual(sorted(tips), [5, 10, 15])


if __name__ == '__main__':
    unittest.main()
