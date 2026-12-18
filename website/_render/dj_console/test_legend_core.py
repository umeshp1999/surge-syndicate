"""python test_legend_core.py  -  the legend fit pass: no label ever touches another label or a control (task 75, attempt 5)."""
import unittest
import legend_core as L


def measure(a, size, s):
    """toy font: width = 0.6 * size per char, cap height = 0.72 * size (what condensed Michroma is close to)."""
    w, h = 0.6 * size * len(s), 0.72 * size
    x0 = a['cx'] - (w / 2 if a['anchor'] == 'mm' else w if a['anchor'] == 'rm' else 0)
    return (x0, a['cy'] - h / 2, x0 + w, a['cy'] + h / 2)


def lab(s, cx, cy, size=1.6, tier=1, anchor='mm', inside=None, **kw):
    return dict(s=s, cx=cx, cy=cy, size=size, tier=tier, anchor=anchor, inside=inside, alts=[], **kw)


def clash(boxes, pad=0.0):
    return [(i, j) for i, a in enumerate(boxes) for j, b in enumerate(boxes) if i < j and L.hits(a, b, pad)]


class Fit(unittest.TestCase):
    def run_fit(self, labels, obstacles=(), **kw):
        L.fit(labels, list(obstacles), measure, **kw)
        return [measure(a, a['size'], a['s']) for a in labels if a['placed']]

    def test_free_label_grows_to_its_target(self):
        a = lab('SYNC', 0, 0, 1.6)
        self.run_fit([a], max_size=3.0)
        self.assertAlmostEqual(a['size'], 3.0, places=1)
        self.assertTrue(a['placed'])

    def test_label_shrinks_to_clear_an_obstacle(self):
        a = lab('QUANTIZE', 0, 0, 1.6)
        obs = [(3.0, -5, 9, 5)]
        boxes = self.run_fit([a], obs, max_size=3.0, pad=0.3)
        self.assertFalse(L.hits(boxes[0], obs[0], 0.29))
        self.assertLess(a['size'], 3.0)

    def test_overlapping_neighbours_end_with_zero_intersections(self):
        a, b = lab('SLIP', 0, 0, 2.2), lab('QUANTIZE', 5, 0, 2.2)      # they overlap at their design size
        boxes = self.run_fit([a, b], max_size=3.0)
        self.assertEqual(len(boxes), 2)
        self.assertEqual(clash(boxes, 0.2), [])

    def test_primary_labels_get_the_room_before_secondary_ones(self):
        sec, pri = lab('-12', 0, 0, 1.4, tier=2), lab('LOW', 0, 0, 1.4, tier=1)
        self.run_fit([sec, pri], max_size=3.0)
        self.assertTrue(pri['placed'])
        self.assertGreater(pri['size'], 2.5)

    def test_alt_text_used_when_the_name_cannot_fit(self):
        a = lab('PORTABLE', 0, 0, 1.6, min_size=1.5)
        a['alts'] = ['PORT']
        obs = [(-3.2, -5, -2.2, 5), (2.2, -5, 3.2, 5)]                  # a 4.4 mm slot
        boxes = self.run_fit([a], obs, max_size=3.0)
        self.assertEqual(a['s'], 'PORT')
        self.assertFalse(any(L.hits(boxes[0], o, 0.19) for o in obs))

    def test_label_nudges_sideways_off_a_blocked_spot(self):
        a = lab('EQ', 0, 0, 1.6, min_size=1.6, max_nudge=3.0)
        obs = [(-1.5, -2, 1.5, 2)]
        boxes = self.run_fit([a], obs, max_size=1.8)
        self.assertTrue(a['placed'] and (a['cx'], a['cy']) != (0, 0))
        self.assertFalse(L.hits(boxes[0], obs[0], 0.19))

    def test_secondary_is_dropped_but_primary_failure_is_reported(self):
        sec, pri = lab('-26', 0, 0, 1.4, tier=2, min_size=1.2), lab('MASTER', 20, 0, 1.6, tier=1, min_size=1.6)
        block = [(-9, -9, 9, 9), (14, -9, 26, 9)]
        L.fit([sec, pri], block, measure, max_size=3.0)
        self.assertFalse(sec['placed'])
        self.assertFalse(pri['placed'])
        self.assertEqual([a['s'] for a in L.failed([sec, pri])], ['MASTER'])

    def test_cap_text_stays_inside_its_cap(self):
        cap = (-6, -3, 6, 3)
        a = lab('PLAY', 0, 0, 1.5, inside=cap)
        self.run_fit([a], [cap], max_size=5.0)
        x0, y0, x1, y1 = measure(a, a['size'], a['s'])
        self.assertTrue(x0 >= -6 and x1 <= 6 and y0 >= -3 and y1 <= 3)
        self.assertGreater(a['size'], 3.0)

    def test_two_cap_labels_never_leave_their_own_cap(self):
        c1, c2 = (-14, -3, -2, 3), (2, -3, 14, 3)
        a, b = lab('CUE', -8, 0, 1.5, inside=c1), lab('PLAY', 8, 0, 1.5, inside=c2)
        boxes = self.run_fit([a, b], [c1, c2], max_size=5.0)
        self.assertEqual(clash(boxes, 0.2), [])

    def test_side_anchors(self):
        self.assertEqual(measure(lab('A', 0, 0, 10, anchor='lm'), 10, 'A')[0], 0)
        self.assertEqual(measure(lab('A', 0, 0, 10, anchor='rm'), 10, 'A')[2], 0)


if __name__ == '__main__':
    unittest.main()
