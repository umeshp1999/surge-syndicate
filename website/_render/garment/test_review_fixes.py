"""Checks for the review fixes (no bpy). Run: python website/_render/garment/test_review_fixes.py"""
import math, os, unittest
import numpy as np
from PIL import Image
import garment_core as G
import atlas
import proof_core as P

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', '..')


class EyeTee(unittest.TestCase):
    def test_front_hero_print_is_the_eye_inside_the_thorn_arc(self):
        self.assertEqual(G.garment('tee_eye').prints[0]['art'], 'eye_sigil')

    def test_eye_art_is_a_mirrored_eye(self):
        m = np.array(atlas.art_alpha('eye'), np.float32) / 255 > 0.5
        iou = (m & m[:, ::-1]).sum() / (m | m[:, ::-1]).sum()
        self.assertGreater(iou, 0.9)
        self.assertGreater(m.shape[1] / m.shape[0], 1.4)          # an eye is wide, the old art was a tall thorn column

    def test_sigil_carries_the_whole_eye_in_the_middle(self):
        eye, sig = atlas.art_alpha('eye'), atlas.art_alpha('eye_sigil')
        self.assertGreater(eye.width, sig.width * 0.6)           # the eye is the hero, not a detail
        x, y = atlas.EYE_AT(sig.size)
        got = np.array(sig.crop((x, y, x + eye.width, y + eye.height)), np.float32)
        want = np.array(eye, np.float32)
        self.assertLess(np.abs(got - want)[want > 200].mean(), 20)
        self.assertLess(abs((x + eye.width / 2) - sig.width / 2), 0.02 * sig.width)


class Logo(unittest.TestCase):
    def test_chest_wordmark_matches_the_official_logo(self):
        self.assertGreater(P.wordmark_iou(atlas.art_alpha('wordmark')), 0.93)


    def test_wordmark_as_laid_on_the_garment_keeps_the_official_shape(self):
        g = G.garment('hoodie_raw'); pr = next(p for p in g.prints if p['art'] == 'wordmark')
        ink = atlas.print_alpha(pr, atlas.S / g.atlas_m)
        self.assertGreater(P.wordmark_iou(ink.point(lambda v: 255 if v > 127 else 0)), 0.92)


class Hood(unittest.TestCase):
    def test_opening_is_a_real_face_hole(self):
        rim = [G.hood_rim(t / 40) for t in range(41)]
        self.assertGreater(max(p[0] for p in rim) - min(p[0] for p in rim), 0.22)     # width
        self.assertGreater(max(p[1] for p in rim) - min(p[1] for p in rim), 0.14)     # front-to-back depth
        self.assertGreater(max(p[2] for p in rim) - min(p[2] for p in rim), 0.07)     # stands up behind

    def test_pouch_falls_back_behind_the_shoulders(self):
        pts = [G.hood_surface(t / 40, s / 20) for t in range(41) for s in range(21)]
        self.assertLess(min(p[2] for p in pts), G.TOP - 0.17)
        self.assertGreater(max(p[1] for p in pts), 0.17)

    def test_surface_starts_on_the_neckline_and_ends_on_the_rim(self):
        for k in range(11):
            t = k / 10
            self.assertLess(math.dist(G.hood_surface(t, 0.0), G.hood_neck(t)), 1e-6)
            self.assertLess(math.dist(G.hood_surface(t, 1.0), G.hood_rim(t)), 1e-6)

    def test_left_right_symmetric(self):
        a, b = G.hood_rim(0.2), G.hood_rim(0.8)
        self.assertAlmostEqual(a[0], -b[0], 6); self.assertAlmostEqual(a[2], b[2], 6)


class CargoAndFabric(unittest.TestCase):
    def test_leg_is_wide_and_long_enough_to_stack(self):
        self.assertGreaterEqual(G.width(G.HEM_Z), 0.70)
        self.assertGreaterEqual(G.width(G.CROTCH - 0.2), 0.84)
        self.assertLessEqual(G.HEM_Z, -1.08)
        self.assertGreater(G.STACK_M, 0.05)

    def test_fabrics_are_matte_cloth_not_sheen(self):
        for n in ('tee_eye', 'cargo_cage'):
            f = G.FABRIC[n]
            self.assertTrue(0.84 <= f['rough'] <= 0.92, (n, f))
            self.assertLessEqual(f['spec'], 0.08)
        self.assertEqual(G.FABRIC['cargo_cage']['weave'], 'twill')
        self.assertEqual(G.FABRIC['tee_eye']['weave'], 'jersey')

    def test_tee_cloth_is_soft_enough_to_fold(self):
        self.assertLessEqual(G.SIM['tee_eye']['bend'], 2)
        self.assertGreater(G.TEE_CUT['uax'], 0.30)


class EdgeContrast(unittest.TestCase):
    def _disc(self, rim):
        im = np.zeros((200, 200, 4), np.uint8)
        yy, xx = np.mgrid[0:200, 0:200]; r = np.hypot(xx - 100, yy - 100)
        im[r < 80] = (12, 12, 14, 255)
        im[(r < 80) & (r > 74)] = (rim, rim, rim, 255)
        return Image.fromarray(im, 'RGBA')

    def test_black_edge_on_near_black_fails_and_lit_rim_passes(self):
        self.assertLess(P.edge_contrast(self._disc(12))['median'], 1.2)
        self.assertGreater(P.edge_contrast(self._disc(70))['median'], 1.5)


if __name__ == '__main__':
    unittest.main()
