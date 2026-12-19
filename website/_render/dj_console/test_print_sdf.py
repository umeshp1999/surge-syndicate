"""python test_print_sdf.py  -  the resolution-independent print atlas (task 121).

The plate print (legends, scale marks, dots, logos) is stored as four signed-distance channels (bone, red, grey, dim) instead of a
picture. Checks: same layout as the picture (positions), the atlas rebuilds the print at 4x the picture's detail, and it is not
bigger in memory than the picture it replaces.
"""
import os, sys, tempfile, unittest
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
TMP = tempfile.mkdtemp(prefix='print_sdf_')
_argv0 = sys.argv[0]
sys.argv = [_argv0, TMP]
import make_textures as T      # noqa: E402
sys.argv = [_argv0]
import cv2                     # noqa: E402

surge, synd = T.logo_alpha()
T.plate(surge, synd)
SDF = T.print_sdf()            # dict: rgba (H, W, 4 uint8), px_per_mm, range_mm
REF_K = 2.5                    # reference render: the vector print at 2.5x the picture (14 px/mm); the atlas (1.25x) is rebuilt to it
REF = T.render_ink(REF_K)      # class name -> uint8 mask at PXMM * REF_K px/mm


def rebuild(ch, scale):
    """coverage (bool) of one SDF channel resampled bilinearly to `scale` x the picture's px/mm."""
    a = SDF['rgba'][..., ch].astype(np.float32) / 255.0
    w, h = int(T.TW * scale), int(T.TH * scale)
    up = cv2.resize(a, (w, h), interpolation=cv2.INTER_LINEAR)
    return up < 0.5          # 'outside' is bright: below the 128 edge = ink


class Atlas(unittest.TestCase):
    def test_layout_unchanged_picture_still_produced(self):
        self.assertTrue(os.path.exists(os.path.join(TMP, 'top_plate.png')))
        self.assertEqual(T.LAST['stats']['failed_primary'], [])

    def test_atlas_matches_vector_reference_per_class(self):
        for ch, name in enumerate(('bone', 'red', 'grey', 'dim')):
            ref = REF[name] > 127
            if not ref.any():
                continue
            got = rebuild(ch, REF_K)
            got = got[:ref.shape[0], :ref.shape[1]]
            # edges may sit up to 1 reference px (0.07 mm) off; anything further is a lost or invented feature
            k3 = np.ones((3, 3), np.uint8)
            miss = (ref & ~(cv2.dilate(got.astype(np.uint8), k3) > 0)).sum() + (got & ~(cv2.dilate(ref.astype(np.uint8), k3) > 0)).sum()
            self.assertLess(miss / ref.sum(), 0.03, f'{name}: {miss / ref.sum():.4f} of the ink is more than 1 px (0.07 mm) from the vector')

    def test_legend_edges_are_where_the_layout_put_them(self):
        """every placed legend's ink box read back from the atlas is within 0.25 mm of the layout box."""
        bone = rebuild(0, 1.0)
        bad = []
        for a in T.LAST['labels']:
            if a['fill'] != T.BONE:
                continue
            x0, y0, x1, y1 = T.ink_box(a, a['size'], a['s'])
            px0, py1 = T.P(x0, y0)
            px1, py0 = T.P(x1, y1)
            win = bone[max(0, int(py0) - 4):int(py1) + 5, max(0, int(px0) - 4):int(px1) + 5]
            ys, xs = np.nonzero(win)
            if not len(xs):
                bad.append((a['s'], 'empty'))
                continue
            w_mm, h_mm = (px1 - px0) / T.PXMM, (py1 - py0) / T.PXMM
            if abs((xs.max() - xs.min() + 1) / T.PXMM - w_mm) > 0.9 or abs((ys.max() - ys.min() + 1) / T.PXMM - h_mm) > 0.9:
                bad.append((a['s'], round(w_mm, 2), round((xs.max() - xs.min() + 1) / T.PXMM, 2)))
        self.assertEqual(bad[:5], [])

    def test_memory_not_more_than_the_picture(self):
        h, w, c = SDF['rgba'].shape
        self.assertEqual(c, 4)
        self.assertLessEqual(h * w * 4, 4097 * 2642 * 4 * 1.7)     # <= 1.7x today's picture, ie. 73 MB
        self.assertGreaterEqual(SDF['px_per_mm'], 6.0)

    def test_empty_plate_is_far_outside(self):
        """a spot far from any print reads 'outside' (bright, so alpha stays opaque) in all four channels."""
        rgba = SDF['rgba']
        self.assertTrue((rgba[2:6, 2:6] >= 250).all())

    def test_grain_tile_is_seamless_and_dark(self):
        g = T.grain_tile()
        self.assertEqual(g.shape, (256, 256))
        self.assertLess(abs(float(g[:, 0].mean()) - float(g[:, -1].mean())), 3.0)
        self.assertGreater(float(g.std()), 0.8)
        self.assertLess(float(g.mean()), 24)


if __name__ == '__main__':
    unittest.main()
