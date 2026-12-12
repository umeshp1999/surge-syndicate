# Task #35 tests: ChatGPT flat prints registered to the real panel / hanger frame.
# python -m unittest website/_render/test_print_register.py -v   (stdlib only; pytest isn't installed)
import os, sys, json, unittest
import numpy as np
from PIL import Image
R = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, R)
import print_register as pr

PANEL_W = 2 * 0.31            # chest width of the front pattern (metres): the "panel width" for the 2% rule


class CleanMask(unittest.TestCase):
    def test_front_mask_is_crisp_and_frameless(self):
        a = pr.clean_mask(os.path.join(pr.CP, 'print_front_flat.png'))
        mid = ((a > 0.02) & (a < 0.98)).mean()
        self.assertLess(mid, 0.01, 'more than 1% of pixels are half-alpha: not a crisp mask')
        b = np.concatenate([a[:12].ravel(), a[-12:].ravel(), a[:, :12].ravel(), a[:, -12:].ravel()])
        self.assertEqual(float(b.max()), 0.0, 'stray frame/background left at the border')
        self.assertGreater(a.mean(), 0.03, 'mask lost the artwork')

    def test_eye_mask_is_crisp_and_frameless(self):
        a = pr.clean_mask(os.path.join(pr.CP, 'print_eye_flat.png'))
        self.assertLess(((a > 0.02) & (a < 0.98)).mean(), 0.01)
        self.assertEqual(float(np.concatenate([a[:12].ravel(), a[-12:].ravel(), a[:, :12].ravel(), a[:, -12:].ravel()]).max()), 0.0)

    def test_ink_is_neutral_silver(self):
        r, g, b = pr.INK
        self.assertEqual(r, g); self.assertEqual(g, b)


class FrontRegistration(unittest.TestCase):
    @classmethod
    def setUpClass(cls): cls.reg = pr.register_front()

    def test_at_least_10_landmarks_per_image(self):
        self.assertGreaterEqual(len(self.reg['landmarks']), 10)

    def test_every_landmark_within_2pct_of_panel_width(self):
        for name, err in self.reg['errors_m'].items():
            self.assertLess(err, 0.02 * PANEL_W, f'{name}: {err*1000:.1f} mm off')

    def test_three_regions_fitted_separately(self):
        self.assertEqual(sorted(self.reg['regions']), ['centre', 'left', 'right'])

    def test_fractions_atlas_vs_panel_within_3pct(self):
        f = self.reg['fractions']
        for k in ('wordmark_below_neck', 'print_width_of_chest', 'web_bottom_above_hem'):
            real, ours = f[k]['panel'], f[k]['atlas']
            self.assertLess(abs(ours - real) / real, 0.03, f'{k}: panel {real:.4f} vs atlas {ours:.4f}')


class EyeRegistration(unittest.TestCase):
    @classmethod
    def setUpClass(cls): cls.reg = pr.register_eye()

    def test_at_least_8_landmarks(self):
        self.assertGreaterEqual(len(self.reg['landmarks']), 8)

    def test_every_landmark_within_2pct_of_back_width(self):
        for name, err in self.reg['errors_m'].items():
            self.assertLess(err, 0.02 * PANEL_W, f'{name}: {err*1000:.1f} mm off')

    def test_eye_on_viewers_right_of_back(self):
        self.assertGreater(self.reg['box']['x0'], -0.05)          # starts at / right of centre back
        self.assertGreater(self.reg['box']['x1'], 0.2)            # reaches toward the side seam

    def test_fractions_atlas_vs_frame_within_3pct(self):
        f = self.reg['fractions']
        for k in ('height_of_back_length', 'width_of_half_back', 'top_below_neck'):
            real, ours = f[k]['frame'], f[k]['atlas']
            self.assertLess(abs(ours - real) / real, 0.03, f'{k}: frame {real:.4f} vs atlas {ours:.4f}')
        self.assertLess(abs(f['gap_to_side_seam']['atlas'] - f['gap_to_side_seam']['frame']), 0.03)


class AtlasOutput(unittest.TestCase):
    def test_color_atlas_has_ink_where_registration_put_it(self):
        reg = json.load(open(os.path.join(R, 'print_registration.json')))
        im = np.asarray(Image.open(os.path.join(R, '..', 'assets', '3d', 'tank_thorn_color.webp')).convert('L'), np.float32)
        S = im.shape[0]
        for key in ('front', 'eye'):
            bx = reg[key]['box_atlas_px']                         # [u0, v0, u1, v1] at 4096
            k = S / 4096; u0, v0, u1, v1 = (int(round(c * k)) for c in bx)
            ink = im[v0:v1, u0:u1] > 120
            ys, xs = np.nonzero(ink)
            self.assertGreater(len(xs), 1000, f'{key}: no ink in its box')
            w = u1 - u0
            self.assertLess(abs((xs.min()) / w), 0.02, f'{key}: ink starts late in box')
            self.assertLess(abs((w - 1 - xs.max()) / w), 0.02, f'{key}: ink ends early in box')
            sat = np.asarray(Image.open(os.path.join(R, '..', 'assets', '3d', 'tank_thorn_color.webp')).convert('RGB'), np.int16)[v0:v1, u0:u1][ink]
            self.assertLess(np.abs(sat[:, 2] - sat[:, 0]).mean(), 3, f'{key}: ink not neutral (blue/red cast)')


if __name__ == '__main__':
    unittest.main()
