"""Unit tests for worn_core (task 119). Run from the worn folder:  python -m unittest test_worn_core -v"""
import unittest
import numpy as np
import worn_core as W


class ArmMap(unittest.TestCase):
    def test_sleeve_start_stays_on_the_shoulder_cap(self):
        # the sleeve begins where the torso field puts the armhole (no tear between sleeve and body) ...
        c = W.SLEEVE_C_OLD
        out = W.arm_map(np.array([c]), +1)[0]
        self.assertLess(np.linalg.norm(out - W.torso_map(np.array([c]))[0]), 1e-6)

    def test_sleeve_joins_the_real_arm_by_14cm(self):
        # ... and 14 cm down the sleeve its axis is on the mannequin's measured arm centreline
        p = W.SLEEVE_C_OLD + W.OLD_AXIS * 0.20
        out = W.arm_map(np.array([p]), +1)[0]
        self.assertLess(W.dist_to_polyline(out, W.ARM_PTS), 1e-3)

    def test_radius_around_axis_is_kept(self):
        # points on a ring of radius 0.08 around the old axis at l = 0.15 stay 0.08 from the new centreline
        l, r = 0.15, 0.08
        ax, up, yy = W.OLD_AXIS, W.OLD_UP, np.array([0, 1.0, 0])
        for th in np.linspace(0, 2 * np.pi, 9)[:-1]:
            p = W.SLEEVE_C_OLD + ax * l + r * (np.cos(th) * up + np.sin(th) * yy)
            q = W.arm_map(np.array([p]), +1)[0]
            # frames are interpolated between polyline vertices, so allow 2 mm (cloth is 80 mm out)
            self.assertAlmostEqual(W.dist_to_polyline(q, W.ARM_PTS), r, delta=0.002)

    def test_left_arm_is_mirror_of_right(self):
        p = W.SLEEVE_C_OLD + W.OLD_AXIS * 0.2 + 0.05 * W.OLD_UP
        a = W.arm_map(np.array([p]), +1)[0]
        pm = p * np.array([-1, 1, 1])
        b = W.arm_map(np.array([pm]), -1)[0]
        self.assertTrue(np.allclose(a * np.array([-1, 1, 1]), b, atol=1e-9))

    def test_end_of_sleeve_follows_forearm_forward(self):
        # 0.5 m down the sleeve the new point must be well in front (-y) of the old straight axis
        p = W.SLEEVE_C_OLD + W.OLD_AXIS * 0.5
        q = W.arm_map(np.array([p]), +1)[0]
        self.assertLess(q[1], p[1] - 0.10)


class Weights(unittest.TestCase):
    def test_chest_is_torso_sleeve_middle_is_arm(self):
        chest = np.array([[0.0, 0.0, 1.30]])
        sleeve = np.array([W.SLEEVE_C_OLD + W.OLD_AXIS * 0.18 + 0.05 * W.OLD_UP])
        self.assertEqual(float(W.w_arm(chest, +1)[0]), 0.0)
        self.assertEqual(float(W.w_arm(sleeve, +1)[0]), 1.0)

    def test_above_the_shoulder_cap_is_torso(self):
        above = np.array([W.SLEEVE_C_OLD - W.OLD_AXIS * 0.10])
        self.assertEqual(float(W.w_arm(above, +1)[0]), 0.0)


class Legs(unittest.TestCase):
    def test_old_leg_axis_goes_to_new_leg_axis(self):
        for z in (0.55, 0.30, 0.12):                      # mannequin-frame heights below the crotch
            p = np.array([[W.leg_axis_old(z), 0.118, z]])
            q = W.leg_map(p)[0]
            self.assertAlmostEqual(q[0], W.leg_axis_new(z), places=6)

    def test_other_leg_is_mirrored(self):
        p = np.array([[-W.leg_axis_old(0.3), 0.118, 0.3]])
        self.assertAlmostEqual(W.leg_map(p)[0][0], -W.leg_axis_new(0.3), places=6)

    def test_waist_is_untouched_by_leg_field(self):
        p = np.array([[0.20, 0.118, 1.05]])
        self.assertTrue(np.allclose(W.leg_map(p), p))


class PushOut(unittest.TestCase):
    def test_sphere(self):
        # body = unit-ish sphere sampled densely; cloth points inside must end >= clearance outside
        n = 4000
        rng = np.random.default_rng(1)
        d = rng.normal(size=(n, 3)); d /= np.linalg.norm(d, axis=1)[:, None]
        body = W.Body(d * 0.1, d)
        pts = rng.normal(size=(300, 3)); pts = pts / np.linalg.norm(pts, axis=1)[:, None] * rng.uniform(0.05, 0.14, 300)[:, None]
        out = W.push_out(pts, body, clearance=0.004)
        r = np.linalg.norm(out, axis=1)
        self.assertGreaterEqual(r.min(), 0.1 + 0.004 - 5e-4)
        # points already outside by more than the clearance never move
        far = pts[np.linalg.norm(pts, axis=1) > 0.12]
        self.assertTrue(np.allclose(W.push_out(far, body, clearance=0.004), far))


class SleevelessTop(unittest.TestCase):
    def test_tank_armhole_is_not_dragged_onto_an_arm(self):
        # an armhole vertex of a sleeveless top lies on the old sleeve axis; with arms=False it must follow the torso field only
        p = np.array([W.SLEEVE_C_OLD - W.SHIFT_TOPS + W.OLD_AXIS * 0.12])
        self.assertTrue(np.allclose(W.fit_top(p, arms=False), W.torso_map(p + W.SHIFT_TOPS)))
        self.assertGreater(np.linalg.norm(W.fit_top(p, arms=True) - W.fit_top(p, arms=False)), 0.02)


class Head(unittest.TestCase):
    def test_neck_and_below_untouched(self):
        p = np.array([[0.05, 0.12, 1.60], [0.02, 0.10, 1.30], [0.3, 0.2, 1.0]])
        self.assertTrue(np.allclose(W.head_map(p), p))

    def test_skull_is_wider_and_deeper_but_not_taller(self):
        p = np.array([[0.076, 0.121, 1.75], [0.0, 0.047, 1.75], [0.0, 0.121, 1.86]])
        q = W.head_map(p)
        self.assertAlmostEqual(q[0][0], 0.076 * 1.14, places=4)                      # width +14 %
        self.assertAlmostEqual(q[1][1], 0.121 - (0.121 - 0.047) * 1.25, places=4)     # front moves forward (-y), depth +25 %
        self.assertAlmostEqual(q[2][2], 1.86, places=6)                              # crown stays at 1.86 m


class OpenHoodie(unittest.TestCase):
    def test_front_centre_edges_move_apart(self):
        # a front-centre vertex above the hem splits to either side; back centre does not move
        front = np.array([[0.002, 0.0, 1.20], [-0.002, 0.0, 1.20]])   # y = 0 < torso centre .118 -> front
        back = np.array([[0.002, 0.24, 1.20]])
        of = W.open_front(front, torso_y=0.118)
        ob = W.open_front(back, torso_y=0.118)
        self.assertGreater(of[0][0] - of[1][0], 0.06)
        self.assertTrue(np.allclose(ob, back))


if __name__ == '__main__':
    unittest.main()
