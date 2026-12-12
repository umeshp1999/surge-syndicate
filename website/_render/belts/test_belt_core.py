# Task 19 unit tests for belt_core.py (numpy only, no Blender).   python -m unittest test_belt_core   (cwd = this folder)
import math, unittest
import numpy as np
import belt_core as bc


class TestHoop(unittest.TestCase):
    def test_perimeter_matches_dense_sampling(self):
        pts, cum = bc.hoop_path(170.0, 118.0, 4000)
        self.assertAlmostEqual(cum[-1], bc.ellipse_perimeter(170.0, 118.0), delta=0.5)
        self.assertTrue(850 < cum[-1] < 920, cum[-1])           # a real waist belt: 85-92 cm of strap

    def test_resample_is_equally_spaced(self):
        pts, cum = bc.hoop_path(170.0, 118.0, 4000)
        p = bc.resample(pts, cum, 2.0)
        d = np.linalg.norm(np.diff(p, axis=0), axis=1)
        self.assertLess(d.max() - d.min(), 0.02)
        self.assertAlmostEqual(d.mean(), 2.0, delta=0.01)


class TestProfile(unittest.TestCase):
    def test_edge_is_rounded_not_square(self):
        prof = bc.strap_profile(38.0, 4.2, 1.5, 4)
        pts = np.array([(x, z) for x, z, m in prof])
        self.assertAlmostEqual(pts[:, 0].max() - pts[:, 0].min(), 38.0, delta=1e-6)
        self.assertAlmostEqual(pts[:, 1].max() - pts[:, 1].min(), 4.2, delta=1e-6)
        e = np.roll(pts, -1, 0) - pts; ang = np.arctan2(e[:, 1], e[:, 0])
        turn = np.abs((np.roll(ang, -1) - ang + math.pi) % (2 * math.pi) - math.pi)
        self.assertLessEqual(math.degrees(turn.max()), 40.0)    # no 90 degree corner anywhere

    def test_flat_faces_are_leather_and_edge_is_paint(self):
        prof = bc.strap_profile(38.0, 4.2, 1.5, 4)
        mats = {m for _, _, m in prof}
        self.assertEqual(mats, {0, 1})
        top = [m for x, z, m in prof if abs(x) < 10 and z > 0]
        self.assertTrue(top and all(m == 0 for m in top))


class TestStrap(unittest.TestCase):
    def setUp(self):
        n = 51; self.P = np.dstack([np.linspace(0, 100, n), np.zeros(n), np.zeros(n)])[0]
        self.T = np.tile([1.0, 0, 0], (n, 1)); self.N = np.tile([0, 1.0, 0], (n, 1))
        self.prof = bc.strap_profile(38.0, 4.2, 1.5, 4)

    def test_volume_positive_and_close_to_box(self):
        s = bc.sweep_strap(self.P, self.T, self.N, np.array([0, 0, 1.0]), self.prof, uv_mm=24.0)
        v = np.asarray(s['verts']); vol = 0.0
        for f in s['faces']:                                     # signed volume from fan triangulation
            a = v[f[0]]
            for i in range(1, len(f) - 1): vol += np.dot(a, np.cross(v[f[i]], v[f[i + 1]])) / 6.0
        box = 38.0 * 4.2 * 100.0
        self.assertGreater(vol, 0.0)                             # outward-facing normals
        self.assertAlmostEqual(vol / box, 1.0, delta=0.05)

    def test_faces_have_materials_uvs_and_flat_top_tiles_grain(self):
        s = bc.sweep_strap(self.P, self.T, self.N, np.array([0, 0, 1.0]), self.prof, uv_mm=24.0)
        nf = len(s['faces']); self.assertEqual(len(s['face_mat']), nf); self.assertEqual(len(s['loop_uv']), sum(len(f) for f in s['faces']))
        self.assertEqual(set(s['face_mat']), {0, 1})
        uv = np.array(s['loop_uv']); self.assertAlmostEqual(uv[:, 0].max(), 100.0 / 24.0, delta=0.01)   # u runs along the strap, 1 tile = 24 mm

    def test_width_taper_makes_a_pointed_tail(self):
        wf = lambda s: 1.0 if s < 80 else max(0.25, 1.0 - (s - 80) / 20.0 * 0.75)
        s = bc.sweep_strap(self.P, self.T, self.N, np.array([0, 0, 1.0]), self.prof, uv_mm=24.0, width_scale=wf)
        v = np.asarray(s['verts']); self.assertLess(np.ptp(v[v[:, 0] > 99.0][:, 2]), 38.0 * 0.4)


class TestGrain(unittest.TestCase):
    def test_height_is_tileable_and_textured(self):
        h = bc.leather_height(256, seed=3)
        self.assertEqual(h.shape, (256, 256)); self.assertGreaterEqual(h.min(), 0.0); self.assertLessEqual(h.max(), 1.0)
        self.assertGreater(h.std(), 0.12)                        # visible pebbles, not flat
        inner = np.abs(np.diff(h, axis=0)).mean(); wrap = np.abs(h[0] - h[-1]).mean()
        self.assertLess(wrap, inner * 2.0)                       # seam is no worse than any other row pair

    def test_normal_map_is_unit_and_leans(self):
        h = bc.leather_height(256, seed=3); n = bc.grain_normal(h, 3.0)
        v = n * 2 - 1; self.assertAlmostEqual(float(np.linalg.norm(v, axis=2).mean()), 1.0, delta=0.01)
        self.assertGreater(float(np.abs(v[..., 0]).mean()), 0.04)   # real relief (flat map would be ~0)
        self.assertGreater(float(v[..., 2].mean()), 0.8)

    def test_roughness_has_wear_variation(self):
        h = bc.leather_height(256, seed=3); r = bc.grain_roughness(h)
        self.assertTrue(0.25 <= r.min() and r.max() <= 0.85); self.assertGreater(r.std(), 0.03)


class TestChain(unittest.TestCase):
    def test_pitch_leaves_interlock_clearance(self):
        self.assertAlmostEqual(bc.link_pitch(22.0, 3.4, 0.5), 22.0 - 6.8 - 0.5)
        self.assertTrue(bc.link_pitch(22.0, 3.4, 0.5) > 3.4 * 2)

    def test_layout_count_and_spacing(self):
        pts, cum = bc.hoop_path(170.0, 118.0, 6000); pitch = bc.link_pitch(22.0, 3.4, 0.5)
        L = bc.chain_layout(pts, cum, pitch, gap=64.0, start_phi_deg=-90.0)
        self.assertLessEqual(len(L['centres']), 120)             # spec: <= 120 instanced links
        self.assertGreaterEqual(len(L['centres']), 40)
        c = np.array(L['centres']); d = np.linalg.norm(np.diff(c, axis=0), axis=1)
        self.assertLess(abs(d.mean() - pitch), 0.15)             # chord < arc by a hair on the bends
        T, R = np.array(L['tangents']), np.array(L['radials'])
        self.assertTrue(np.allclose(np.linalg.norm(T, axis=1), 1.0, atol=1e-6)); self.assertLess(float(np.abs((T * R).sum(1)).max()), 1e-6)
        self.assertGreater(L['gap_mm'], 40.0)                    # the clasp gap the thorn bridges


class TestThornHook(unittest.TestCase):
    RING_R, WIRE_R = 9.4, 2.6

    def setUp(self):
        self.tB = 30.6; self.h = bc.thorn_hook(-23.0, self.tB, root_r=6.5)

    def test_thorn_crosses_the_ring_plane_through_the_hole(self):
        p = self.h['pts']; r = p[:, 1]; k = int(np.argmin(r)); i = k + int(np.argmax(r[k:] >= 0.0))   # first sample back on the outer side after the dip
        self.assertGreater(i, 0); self.assertLess(r[0] + 1e-9, 0.5)
        tc = float(np.interp(0.0, r[i - 1:i + 1], p[i - 1:i + 1, 0]))
        self.assertLess(abs(tc - self.tB), 2.5)                                 # crosses R=0 inside the ring's hole (ring centre +-2.5 mm)
        self.assertLess(abs(p[i, 2]), 1e-9)                                     # in the hoop plane, on the ring's axis of symmetry

    def test_thorn_clears_the_ring_wire_and_tapers_to_a_point(self):
        p = self.h['pts']; rad = self.h['radius']; a = np.linspace(0, 2 * math.pi, 360, endpoint=False)
        ring = np.stack([self.tB + self.RING_R * np.cos(a), np.zeros_like(a), self.RING_R * np.sin(a)], 1)    # ring B: plane (T, Z), hole axis = radial
        d = np.linalg.norm(p[:, None, :] - ring[None, :, :], axis=2).min(1) - rad - self.WIRE_R
        self.assertGreater(float(d[len(p) // 4:].min()), 0.25)                  # past the weld: never touches the ring wire
        self.assertAlmostEqual(float(rad[0]), 6.5, delta=0.01); self.assertLess(float(rad[-1]), 0.9)

    def test_thorn_hooks_outward_at_the_tip(self):
        p = self.h['pts']; t = p[-1] - p[-4]; t /= np.linalg.norm(t)
        self.assertGreater(float(t[1]), 0.35)                                    # heading has a clear outward (+R) component = a hook, not a straight spike


class TestClaspHook(unittest.TestCase):
    """attempt 2: the thorn is a working hook clasp. It lies over the near wire of a stadium receiving link, drops into its window and
    curls back under that wire, so the wire is captured (hook end + matching receiver), instead of a horn that merely pokes at a ring."""
    LO, WO, D = 24.0, 16.0, 3.6

    def setUp(self):
        self.tB = 30.6; self.h = bc.thorn_hook_j(-30.6 + 10.2, self.tB, self.LO, self.WO, self.D, root_r=6.5)

    def test_stadium_matches_outer_dimensions(self):
        s = bc.stadium_pts(self.LO, self.WO, self.D, 200)
        self.assertAlmostEqual(s[:, 0].max() - s[:, 0].min() + self.D, self.LO, delta=0.3)
        self.assertAlmostEqual(s[:, 1].max() - s[:, 1].min() + self.D, self.WO, delta=0.3)

    def test_hook_starts_at_the_weld_and_tapers(self):
        self.assertAlmostEqual(float(self.h['pts'][0, 0]), -30.6 + 10.2, delta=1e-6)
        self.assertAlmostEqual(float(self.h['radius'][0]), 6.5, delta=0.01)
        self.assertLess(float(self.h['radius'][-1]), 1.5); self.assertGreater(float(self.h['radius'][-1]), 0.6)

    def test_hook_clears_the_receiver_wire_everywhere(self):
        p = self.h['pts']; rad = self.h['radius']; s = bc.stadium_pts(self.LO, self.WO, self.D, 400)
        wire = np.stack([self.tB + s[:, 0], np.zeros(len(s)), s[:, 1]], 1)          # receiver in plane (T, Z), hole axis = radial
        d = np.linalg.norm(p[:, None, :] - wire[None], axis=2).min(1) - rad - self.D / 2
        self.assertGreater(float(d[len(p) // 4:].min()), 0.25)

    def test_hook_wraps_the_near_wire_and_points_back(self):
        p = self.h['pts']; wt = self.tB - (self.LO / 2 - self.D / 2)               # near wire (the one facing the gap), at r = 0
        i_over = int(np.argmin(np.abs(p[:, 0] - wt) + (p[:, 1] < 0) * 99)); self.assertGreater(float(p[i_over, 1]), 2.0)   # passes OVER it
        self.assertLess(float(p[:, 1].min()), -2.0)                                  # and goes UNDER it: captured
        t = p[-1] - p[-4]; t /= np.linalg.norm(t); self.assertLess(float(t[0]), -0.5)   # tip points back toward the weld = a hook, not a spike
        k = int(np.argmin(p[:, 1] + (p[:, 0] < wt) * 99)); self.assertGreater(float(p[k, 0]), wt)    # the drop into the window is on the receiver side of its wire


class TestArchStrap(unittest.TestCase):
    """the narrow second strap rises off the belt face in a smooth arch so the barrel cage ring can sit on it"""
    def test_arch_shape(self):
        u = np.linspace(-80, 80, 321); o = bc.arch_offsets(u, 0.0, 28.0, 3.8, 16.0)
        self.assertAlmostEqual(float(o[np.argmin(np.abs(u))]), 3.8 + 16.0, delta=1e-6)           # apex
        self.assertAlmostEqual(float(o[0]), 3.8, delta=1e-9); self.assertAlmostEqual(float(o[-1]), 3.8, delta=1e-9)   # flat legs lie on the belt face
        self.assertLessEqual(float(np.abs(np.gradient(o, u)).max()), 1.2)                         # never steeper than ~50 degrees: leather can bend that
        self.assertTrue(np.allclose(o, o[::-1], atol=1e-9))                                       # symmetric

    def test_flat_legs_start_where_the_arch_ends(self):
        u = np.array([-28.0, -28.5, 28.0, 40.0]); o = bc.arch_offsets(u, 0.0, 28.0, 3.8, 16.0)
        self.assertTrue(np.allclose(o, 3.8, atol=1e-9))


class TestStitch(unittest.TestCase):
    def test_stitch_spacing_and_count(self):
        pts = np.dstack([np.linspace(0, 100, 11), np.zeros(11), np.zeros(11)])[0]
        sp = bc.stitch_positions(pts, 3.2)
        d = np.linalg.norm(np.diff(np.array([p for p, _ in sp]), axis=0), axis=1)
        self.assertLess(abs(d.mean() - 3.2), 0.01); self.assertGreaterEqual(len(sp), 30)


if __name__ == '__main__':
    unittest.main()
