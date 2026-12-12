"""Task 74 acceptance tests on the delivered photo. python test_stage_dj_v3.py  (from website/_render)
Catches: pixels touched outside head/neck/print, leftover blond hair, a red-tinted or non-chrome head, a missing or blurry tank print,
and a stale mesh texture."""
import unittest
import numpy as np, cv2
from PIL import Image

S = r"C:/Users/User/Desktop/surge/"
HEAD_BOX = (795, 345, 872, 452)      # x0 y0 x1 y1 (photo px): head + neck
PRINT_BOX = (812, 447, 862, 474)


def load(p):
    return np.asarray(Image.open(S + p).convert("RGB")).astype(np.float32)


def box(a, b):
    return a[b[1]:b[3], b[0]:b[2]]


class DjV3(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.ref = load("reference/stage_hero_ref.jpg")
        cls.out = load("website/assets/stage/photo_dj.png")

    def test_nothing_changes_outside_head_and_print(self):
        d = np.abs(self.out - self.ref).max(2)
        for b in (HEAD_BOX, PRINT_BOX):
            d[b[1]:b[3], b[0]:b[2]] = 0
        self.assertEqual(int((d > 0).sum()), 0)

    def test_blond_hair_is_gone(self):
        # hair tips beyond the chrome skull were bright in the original and are smoke now
        for x, y in ((812, 362), (858, 372), (806, 380)):
            r, o = self.ref[y - 2:y + 3, x - 2:x + 3].mean(), self.out[y - 2:y + 3, x - 2:x + 3].mean()
            self.assertLess(o, r - 15, f"hair still at {x},{y}: ref {r:.0f} out {o:.0f}")

    def test_head_is_silver_with_red_reflections(self):
        head = self.out[362:425, 815:850].reshape(-1, 3)
        chroma = np.median(head.max(1) - head.min(1))
        self.assertLess(chroma, 30, "body of the head must be neutral silver, not red")
        self.assertGreater(np.percentile(head.mean(1), 95), 160, "needs bright chrome highlights")
        rim = box(self.out, HEAD_BOX).reshape(-1, 3)
        red = (rim[:, 0] > 110) & (rim[:, 0] > 2.0 * rim[:, 1])
        self.assertGreater(int(red.sum()), 40, "needs red club reflections on the chrome")

    def test_print_is_present_and_crisp(self):
        p = box(self.out, PRINT_BOX).mean(2)
        self.assertGreater(int((p > 90).sum()), 90, "silver ink on the tank")
        gx = np.abs(np.diff(p, axis=1))
        self.assertGreater(float(np.percentile(gx, 98)), 45, "print edges must be sharp")

    def test_mesh_texture_shows_the_new_photo(self):
        web = load("website/assets/stage/mesh/photo.webp")
        self.assertLess(float(np.abs(box(web, HEAD_BOX) - box(self.out, HEAD_BOX)).mean()), 4.0)


if __name__ == "__main__":
    unittest.main(verbosity=2)
