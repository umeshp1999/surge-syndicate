# Tests for the stage-hero camera solve (task 53).  python -I -m unittest test_stage_cam   (from website/_render)
import json, os, unittest
import numpy as np
import stage_cam as sc

HERE = os.path.dirname(os.path.abspath(__file__))


class ProjectionTests(unittest.TestCase):
    def cam(self):
        return sc.Camera(f_px=1570.0, pos=(0.3, -7.0, 1.7), yaw=np.radians(2.0), pitch=np.radians(4.5), roll=np.radians(-1.5))

    def test_unproject_to_plane_roundtrip(self):
        c = self.cam()
        for w in [(-1.2, 0.0, 0.8), (3.0, 3.0, 4.9), (-6.0, 3.0, 2.0)]:
            uv = c.project(w)
            back = c.unproject_to_plane(uv, axis=1, value=w[1])   # plane y = const
            np.testing.assert_allclose(back, w, atol=1e-6)
        uv = c.project((1.0, 0.5, 0.8))
        np.testing.assert_allclose(c.unproject_to_plane(uv, axis=2, value=0.8), (1.0, 0.5, 0.8), atol=1e-6)

    def test_principal_point_is_image_centre(self):
        c = sc.Camera(f_px=1000.0, pos=(0, -5, 0), yaw=0, pitch=0, roll=0)
        np.testing.assert_allclose(c.project((0, 5, 0)), (800, 450), atol=1e-9)

    def test_blender_focal_mm(self):
        self.assertAlmostEqual(sc.focal_mm(1600.0, 36.0, 1600), 36.0)


class SolveTests(unittest.TestCase):
    def test_solver_recovers_synthetic_camera(self):
        truth = sc.Camera(f_px=1500.0, pos=(0.2, -7.2, 1.6), yaw=np.radians(1.0), pitch=np.radians(4.0), roll=np.radians(-1.8))
        ann = sc.synthetic_annotations(truth)
        sol = sc.solve(ann)
        self.assertLess(sol['rms_px'], 0.5)
        self.assertAlmostEqual(sol['camera'].f_px, truth.f_px, delta=60)
        self.assertAlmostEqual(np.degrees(sol['camera'].roll), -1.8, delta=0.4)

    def test_real_photo_reprojection_error_small(self):
        sol = sc.solve(sc.PHOTO_ANNOTATIONS)
        self.assertLess(sol['rms_px'], 4.0, sol['residuals'])
        self.assertLess(sol['max_px'], 8.0, sol['residuals'])
        # plausible lens: 24-60 mm full-frame equivalent
        eq = sc.focal_mm(sol['camera'].f_px, 36.0, 1600)
        self.assertTrue(24 <= eq <= 60, eq)

    def test_saved_json_matches_solver(self):
        p = os.path.join(HERE, 'out', 'stage', 'stage_camera.json')
        self.assertTrue(os.path.exists(p), 'run solve_stage_camera.py first')
        d = json.load(open(p))
        sol = sc.solve(sc.PHOTO_ANNOTATIONS)
        self.assertAlmostEqual(d['f_px'], sol['camera'].f_px, places=3)


if __name__ == '__main__':
    unittest.main()
