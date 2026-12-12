"""Pattern-maths tests for the three concept garments (no bpy). Run: python website/_render/garment/test_garment_core.py"""
import math, unittest
import garment_core as G

NAMES = ('tee_eye', 'hoodie_raw', 'cargo_cage')


def length(pts): return sum(math.dist(a, b) for a, b in zip(pts, pts[1:]))


def inside(poly, p):
    c = False
    for i in range(len(poly)):
        a, b = poly[i], poly[(i + 1) % len(poly)]
        if (a[1] > p[1]) != (b[1] > p[1]) and p[0] < (b[0] - a[0]) * (p[1] - a[1]) / (b[1] - a[1]) + a[0]: c = not c
    return c


class Pattern(unittest.TestCase):
    def test_every_panel_outline_is_a_closed_loop(self):
        for n in NAMES:
            for p in G.garment(n).panels:
                for (_, a), (_, b) in zip(p.edges, p.edges[1:] + p.edges[:1]):
                    self.assertLess(math.dist(a[-1], b[0]), 1e-6, (n, p.name))

    def test_sewn_edges_have_equal_counts_and_near_equal_length(self):
        for n in NAMES:
            g = G.garment(n)
            self.assertTrue(g.seams)
            for pa, ea, pb, eb in g.seams:
                a, b = g.panel(pa).edge(ea), g.panel(pb).edge(eb)
                self.assertEqual(len(a), len(b), (n, pa, ea, pb, eb))
                self.assertLess(abs(length(a) - length(b)) / max(length(a), length(b)), 0.10, (n, pa, ea, pb, eb, length(a), length(b)))

    def test_atlas_uvs_fit_and_panels_do_not_overlap(self):
        for n in NAMES:
            g = G.garment(n); boxes = []
            for p in g.panels:
                uv = [g.uv(p.name, *q) for q in p.outline()]
                u = [a for a, _ in uv]; v = [b for _, b in uv]
                self.assertTrue(0 <= min(u) and max(u) <= 1 and 0 <= min(v) and max(v) <= 1, (n, p.name))
                boxes.append((p.name, min(u), min(v), max(u), max(v)))
            for i, a in enumerate(boxes):
                for b in boxes[i + 1:]:
                    self.assertTrue(a[3] <= b[1] or b[3] <= a[1] or a[4] <= b[2] or b[4] <= a[2], (n, a[0], b[0]))

    def test_start_placement_keeps_pattern_lengths(self):
        """Cloth rest lengths come from the start mesh, so wrapping a panel round an arm or leg must not stretch it."""
        for n in NAMES:
            g = G.garment(n)
            for p in g.panels:
                for name, pts in p.edges:
                    l2 = length(pts); l3 = length([p.place(*q) for q in pts])
                    self.assertLess(abs(l3 - l2) / l2, 0.12, (n, p.name, name, l2, l3))

    def test_prints_lie_inside_their_panel(self):
        for n in NAMES:
            g = G.garment(n)
            for pr in g.prints:
                poly = g.panel(pr['panel']).outline()
                x, z, w, h = pr['x'], pr['z'], pr['w'], pr['h']
                for c in ((x - w / 2, z - h / 2), (x + w / 2, z - h / 2), (x - w / 2, z + h / 2), (x + w / 2, z + h / 2)):
                    self.assertTrue(inside(poly, c), (n, pr['art'], c))

    def test_brief_items_present(self):
        self.assertEqual(G.garment('tee_eye').colour, (227, 20, 31))                 # blood #e3141f
        self.assertEqual(G.garment('tee_eye').prints[0]['art'], 'eye_sigil')
        self.assertIn('wordmark', [p['art'] for p in G.garment('hoodie_raw').prints])
        self.assertIn('thorn', [p['art'] for p in G.garment('hoodie_raw').prints])
        self.assertTrue(G.garment('cargo_cage').pin)                                  # waist held, pants cannot fall


if __name__ == '__main__':
    unittest.main()
