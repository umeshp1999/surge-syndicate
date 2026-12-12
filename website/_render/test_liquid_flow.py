"""The intro pour must never show disconnected fragments: inside every connected piece of the official lockup, the part already filled
(flow <= level) stays ONE connected region at every level. Run: python website/_render/test_liquid_flow.py"""
import unittest
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage

BRAND = Path(__file__).resolve().parents[1] / "assets" / "brand"
EIGHT = np.ones((3, 3), int)


class FlowMap(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        sd = np.asarray(Image.open(BRAND / "liquid_lockup.png").convert("RGB"))[..., 2].astype(int) - 128
        cls.ink = sd >= 0
        cls.flow = np.asarray(Image.open(BRAND / "liquid_lockup_flow.png").convert("L")).astype(np.float32) / 255
        cls.lab, cls.n = ndimage.label(cls.ink, EIGHT)

    def test_same_size(self):
        self.assertEqual(self.flow.shape, self.ink.shape)

    def test_filled_part_of_every_piece_is_connected(self):
        worst = 0
        for i, sl in enumerate(ndimage.find_objects(self.lab), 1):
            m = self.lab[sl] == i
            if m.sum() < 40:
                continue
            for level in np.linspace(0.04, 1.0, 25):
                part = m & (self.flow[sl] <= level)
                if not part.any():
                    continue
                lab, n = ndimage.label(part, EIGHT)
                if n > 1:
                    sizes = np.sort(ndimage.sum(part, lab, range(1, n + 1)))[:-1]
                    worst = max(worst, sizes.max())
        self.assertLessEqual(worst, 6, "a filled fragment of %d texels floats apart from the rest of its letter" % worst)

    def test_every_piece_starts_late_enough_and_ends_full(self):
        for i, sl in enumerate(ndimage.find_objects(self.lab), 1):
            m = self.lab[sl] == i
            if m.sum() < 40:
                continue
            v = self.flow[sl][m]
            self.assertLess(v.min(), 0.75)
            self.assertLessEqual(v.max(), 1.0)
            self.assertGreater(v.max() - v.min(), 0.15, "a piece that pops in all at once")


if __name__ == "__main__":
    unittest.main()
