"""Checks on the delivered worn/ files (task 119). python -m unittest test_worn_outputs -v  (run from this folder; needs worn/ built)"""
import os, json, unittest
import numpy as np
import glbio, worn_core as W, exact_dist

A3D = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'assets', '3d'))
WORN = os.path.join(A3D, 'worn')
MAN = json.load(open(os.path.join(WORN, 'manifest.json'))) if os.path.exists(os.path.join(WORN, 'manifest.json')) else None
REQ = {'id', 'name', 'slot', 'layer', 'file', 'bytes', 'concept', 'hides', 'size_m'}
ZONES = {'head', 'neck', 'shoulders', 'chest', 'back', 'belly', 'upper_arms', 'forearms', 'hands', 'hips', 'thighs', 'shins', 'feet'}


class Manifest(unittest.TestCase):
    def setUp(self):
        self.assertIsNotNone(MAN, 'worn/manifest.json missing')

    def test_shared_frame_is_declared(self):
        f = MAN['frame']
        self.assertEqual(f['units'], 'm'); self.assertEqual(f['scale'], 1.0)
        self.assertAlmostEqual(f['height_m'], 1.86, places=2)
        self.assertEqual(f['mannequin'], 'mannequin_worn.glb')

    def test_every_piece_is_complete_and_exists(self):
        for p in MAN['pieces']:
            self.assertTrue(REQ <= set(p), (p['id'], REQ - set(p)))
            path = os.path.join(WORN, p['file'])
            self.assertTrue(os.path.exists(path), p['file'])
            self.assertEqual(os.path.getsize(path), p['bytes'], p['file'])
            self.assertTrue(set(p['hides']) <= ZONES, (p['id'], set(p['hides']) - ZONES))
            self.assertIsInstance(p['concept'], bool)

    def test_only_the_bava_tank_is_not_a_concept(self):
        real = [p['id'] for p in MAN['pieces'] if not p['concept']]
        self.assertEqual(real, ['tank'])

    def test_pieces_in_the_same_slot_and_layer_are_declared_alternatives(self):
        # tank and tee are both a base top: they exclude each other, and the manifest must say so
        for p in MAN['pieces']:
            same = {q['id'] for q in MAN['pieces'] if q['slot'] == p['slot'] and q['layer'] == p['layer'] and q['id'] != p['id']}
            self.assertEqual(set(p['alternatives']), same, p['id'])

    def test_hoodie_comes_closed_and_open(self):
        ids = {p['id'] for p in MAN['pieces']}
        self.assertTrue({'hoodie_raw', 'hoodie_raw_open'} <= ids)
        o = next(p for p in MAN['pieces'] if p['id'] == 'hoodie_raw_open'); c = next(p for p in MAN['pieces'] if p['id'] == 'hoodie_raw')
        self.assertEqual(o['variant_group'], c['variant_group'])
        self.assertTrue(set(o['hides']) < set(c['hides']))       # open leaves the chest and belly visible

    def test_first_set_is_under_6_MB(self):
        by = {p['id']: p for p in MAN['pieces']}
        total = os.path.getsize(os.path.join(WORN, MAN['frame']['mannequin'])) + sum(by[i]['bytes'] for i in ('tank', 'cargo_cage', 'gear_boots'))
        self.assertLess(total, 6_000_000, total)

    def test_pending_list_names_what_is_left(self):
        self.assertIn('pending', MAN)


class Fit(unittest.TestCase):
    """Independent of the Blender BVH report: nearest-vertex signed distance on the delivered mannequin_worn.glb."""
    @classmethod
    def setUpClass(cls):
        m = glbio.Glb(os.path.join(WORN, 'mannequin_worn.glb')).prims[0]
        cls.body = exact_dist.Mesh(m.pos, m.tri, m.nrm)      # exact point-to-triangle distance (matches Blender's BVH report to 0.01 mm)

    def test_no_skin_through_any_piece(self):
        self.assertIsNotNone(MAN)
        for p in MAN['pieces']:
            g = glbio.Glb(os.path.join(WORN, p['file']))
            allp = np.concatenate([pr.pos for pr in g.prims])
            d = self.body.signed(allp)
            self.assertGreaterEqual(d.min(), -0.002, '%s: %d verts more than 2 mm under the skin (worst %.1f mm)' % (p['id'], int((d < -0.002).sum()), -d.min() * 1000))

    def test_head_is_rounder(self):
        m = glbio.Glb(os.path.join(WORN, 'mannequin_worn.glb')).prims[0]
        head = m.pos[:, 2] > 1.70
        w, dpt, h = np.ptp(m.pos[head, 0]), np.ptp(m.pos[head, 1]), m.pos[:, 2].max() - 1.62
        self.assertGreater(w / h, 0.68)            # was .63 (15 cm wide on a 24 cm head)
        self.assertGreater(dpt / h, 0.75)
        self.assertAlmostEqual(m.pos[:, 2].max(), 1.86, places=2)

    def test_neck_and_body_below_the_jaw_are_unchanged(self):
        a = glbio.Glb(os.path.join(A3D, 'mannequin.glb')).prims[0].pos; b = glbio.Glb(os.path.join(WORN, 'mannequin_worn.glb')).prims[0].pos
        low = a[:, 2] < 1.64
        self.assertLess(np.abs(a[low] - b[low]).max(), 1e-6)



class Review30(unittest.TestCase):
    """Fixes from the #20 review listed in #30 that live in the material data."""
    def _mats(self, f):
        g = glbio.Glb(os.path.join(WORN, f)); return g, {m['name']: m for m in g.j['materials']}

    def test_cargo_twill_normal_is_three_times_weaker(self):
        _, m = self._mats('cargo_cage.glb')
        for k in ('cargo_cage_fabric', 'shell'): self.assertLessEqual(m[k]['normalTexture']['scale'], 0.55 / 3 + 1e-6, k)

    def test_black_garments_are_neutral(self):
        for f, names in (('cargo_cage.glb', ('rib', 'shell', 'webbing')), ('hoodie_raw.glb', ('rib', 'shell', 'webbing', 'black_thread')), ('hoodie_raw_open.glb', ('rib', 'shell', 'webbing', 'black_thread'))):
            _, m = self._mats(f)
            for k in names:
                r, g_, b, _a = m[k]['pbrMetallicRoughness']['baseColorFactor']
                self.assertLess(abs(b - r) / r, 0.02, '%s/%s' % (f, k))
        for f, k in (('cargo_cage.glb', 'cargo_cage_fabric'), ('hoodie_raw.glb', 'hoodie_raw_fabric')):
            _, m = self._mats(f); fac = m[k]['pbrMetallicRoughness'].get('baseColorFactor', [1, 1, 1, 1])
            self.assertLess(fac[2], 0.93, f)         # the base texture is 12 % blue-heavy (17/17/19): the factor takes it out


if __name__ == '__main__':
    unittest.main()
