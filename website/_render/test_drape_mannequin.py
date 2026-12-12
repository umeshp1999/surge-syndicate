# Acceptance for the task-29 drape test: Tank v3 on the mannequin collider hangs on the shoulders, no pass-through.
# python test_drape_mannequin.py <out_dir with drape_report.json>
import json, os, sys, unittest

OUT = sys.argv.pop(1) if len(sys.argv) > 1 else os.path.join(os.path.dirname(__file__), 'mannequin', 'drape_test')


class Drape(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.r = json.load(open(os.path.join(OUT, 'drape_report.json')))

    def test_sewn(self):
        self.assertGreater(self.r['sew_edges'], 60)

    def test_did_not_fall_off(self):
        # hem starts at TOP+HEM = -0.135; a tank resting on the shoulders stays within a few cm of that
        self.assertGreater(self.r['tank_z'][0], -0.25)
        self.assertGreater(self.r['tank_z'][1], 0.50)          # neck/shoulder still up at shoulder height

    def test_hangs_on_shoulders(self):
        self.assertLess(self.r['shoulder_gap_median_m'], 0.02)  # shoulder seam band rests on the body

    def test_no_pass_through(self):
        self.assertLess(self.r['inside_pct'], 1.0)
        self.assertLess(self.r['max_penetration_m'], 0.006)

    def test_renders(self):
        for v in ('front', '34', 'side'):
            p = os.path.join(OUT, 'drape_%s.png' % v)
            self.assertTrue(os.path.exists(p) and os.path.getsize(p) > 20000, p)


if __name__ == '__main__':
    unittest.main(verbosity=2)
