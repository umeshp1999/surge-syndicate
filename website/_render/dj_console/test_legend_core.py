"""python test_legend_core.py  -  the legend growth pass never collides and makes text bigger where there is room."""
import unittest
import legend_core as L


def lab(cx, cy, chars, size, anchor='mm', inside=None):
    return dict(cx=cx, cy=cy, uw=chars * 0.8, uh=0.75, size=size, anchor=anchor, inside=inside)


class Grow(unittest.TestCase):
    def test_free_label_grows_to_the_target(self):
        a = lab(0, 0, 4, 1.6)
        L.grow([a], [], target=4.4)
        self.assertAlmostEqual(a['size'], 4.4, places=1)

    def test_growth_stops_at_an_obstacle(self):
        a = lab(0, 0, 4, 1.6)                      # box half width = size * 1.6
        L.grow([a], [(4.0, -5, 8, 5)], target=4.4, pad=0.3)
        self.assertLess(L.box(a)[2], 4.0 - 0.29)
        self.assertGreater(a['size'], 1.9)

    def test_neighbouring_labels_never_touch(self):
        a, b = lab(0, 0, 5, 1.5), lab(10, 0, 5, 1.5)
        L.grow([a, b], [], target=5.0, pad=0.3)
        self.assertLessEqual(L.box(a)[2] + 0.29, L.box(b)[0])
        self.assertGreater(a['size'], 1.5)

    def test_grown_neighbours_keep_a_word_gap(self):
        a, b = lab(0, 0, 5, 1.5), lab(16, 0, 5, 1.5)
        L.grow([a, b], [], target=5.4)
        self.assertGreaterEqual(L.box(b)[0] - L.box(a)[2], 0.25 * a['size'])

    def test_cap_text_stays_inside_its_cap(self):
        a = lab(0, 0, 4, 1.5, inside=(-6, -3, 6, 3))
        L.grow([a], [(-6, -3, 6, 3)], target=5.0)
        x0, y0, x1, y1 = L.box(a)
        self.assertTrue(x0 >= -6 and x1 <= 6 and y0 >= -3 and y1 <= 3, L.box(a))
        self.assertGreater(a['size'], 2.5)

    def test_a_label_is_never_shrunk(self):
        a = lab(0, 0, 20, 2.0, inside=(-4, -1, 4, 1))
        L.grow([a], [], target=4.4)
        self.assertEqual(a['size'], 2.0)

    def test_side_anchors(self):
        self.assertEqual(L.box(lab(0, 0, 1, 10, 'lm'))[0], 0)
        self.assertEqual(L.box(lab(0, 0, 1, 10, 'rm'))[2], 0)


if __name__ == '__main__':
    unittest.main()
