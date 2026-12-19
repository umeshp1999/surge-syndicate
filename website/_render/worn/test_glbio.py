"""Round-trip tests for glbio (task 119). python -m unittest test_glbio -v  (run from this folder)"""
import os, tempfile, unittest
import numpy as np
import glbio

A3D = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'assets', '3d'))


class RoundTrip(unittest.TestCase):
    def test_cargo_roundtrip_keeps_geometry_and_images(self):
        # cargo has node translations: they must be baked into the vertices, not lost
        g = glbio.Glb(os.path.join(A3D, 'cargo_cage.glb'))
        before = [p.pos.copy() for p in g.prims]
        tmp = os.path.join(tempfile.mkdtemp(), 'x.glb'); g.save(tmp)
        h = glbio.Glb(tmp)
        self.assertEqual(len(g.prims), len(h.prims))
        for a, p in zip(before, h.prims): self.assertLess(np.abs(a - p.pos).max(), 1e-5)
        self.assertEqual(len(h.j.get('images', [])), len(g.j.get('images', [])))
        self.assertFalse(any(k in n for n in h.j['nodes'] for k in ('translation', 'rotation', 'scale', 'matrix')))
        # file stays within 3% of the source size
        self.assertLess(abs(os.path.getsize(tmp) - os.path.getsize(os.path.join(A3D, 'cargo_cage.glb'))) / os.path.getsize(os.path.join(A3D, 'cargo_cage.glb')), 0.03)

    def test_edit_is_written(self):
        g = glbio.Glb(os.path.join(A3D, 'tank.glb'))
        g.prims[0].pos = g.prims[0].pos + np.array([0.0, 0.0, 0.5])
        tmp = os.path.join(tempfile.mkdtemp(), 'y.glb'); g.save(tmp)
        h = glbio.Glb(tmp)
        self.assertAlmostEqual(h.prims[0].pos[:, 2].mean(), g.prims[0].pos[:, 2].mean(), places=5)

    def test_normals_follow_a_rotation(self):
        g = glbio.Glb(os.path.join(A3D, 'tank.glb'))
        pr = g.prims[0]
        flipped = pr.pos * np.array([-1, -1, 1])   # a true rotation (180 deg about z, winding kept): front and back swap
        n = glbio.update_normals(pr, flipped)
        # the mean y-normal of the original is negative (front faces -y) for the front half: after the turn it must be positive
        front = pr.pos[:, 1] < pr.pos[:, 1].mean()
        self.assertLess(pr.nrm[front, 1].mean(), 0)
        self.assertGreater(n[front, 1].mean(), 0)


    def test_mirrored_boot_keeps_outward_faces_and_colour(self):
        # boot_R is an instance with node scale -1: baking the mirror must flip the winding, else the boot renders inside out
        g = glbio.Glb(os.path.join(A3D, 'gear_boots.glb'))
        tmp = os.path.join(tempfile.mkdtemp(), 'b.glb'); g.save(tmp); h = glbio.Glb(tmp)
        vols = []
        for p in h.prims:
            if p.nrm is None or len(p.tri) < 200: continue
            a, b, c = (p.pos[p.tri[:, k]] for k in range(3))
            vols.append(np.einsum('ij,ij->i', a, np.cross(b, c)).sum() / 6)
        self.assertGreater(sum(v > 0 for v in vols), 0.8 * len(vols))
        self.assertTrue(any(p.extras.get('color') is not None for p in h.prims))


if __name__ == '__main__':
    unittest.main()
