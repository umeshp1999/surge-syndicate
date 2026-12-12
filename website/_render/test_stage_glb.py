# Tests on the exported stage GLB (task 53).  python -m unittest test_stage_glb   (from website/_render)
# Parses the .glb JSON chunk only (no three.js, no Blender) and projects mesh bounds through the solved camera.
import json, os, struct, unittest
import numpy as np
import stage_cam as sc

HERE = os.path.dirname(os.path.abspath(__file__))
GLB = os.path.normpath(os.path.join(HERE, '..', 'assets', '3d', 'stage.glb'))


def load():
    b = open(GLB, 'rb').read()
    assert b[:4] == b'glTF'
    n = struct.unpack('<I', b[12:16])[0]
    return json.loads(b[20:20 + n]), len(b)


def mesh_bounds(g, name):
    """World bbox (Blender Z-up) of the mesh node called `name`: glTF (x,y,z) -> blender (x,-z,y)."""
    for node in g['nodes']:
        if node.get('name') == name and 'mesh' in node:
            lo, hi = np.full(3, 1e9), np.full(3, -1e9)
            for p in g['meshes'][node['mesh']]['primitives']:
                a = g['accessors'][p['attributes']['POSITION']]
                lo, hi = np.minimum(lo, a['min']), np.maximum(hi, a['max'])
            t = np.array(node.get('translation', [0, 0, 0]))
            lo, hi = lo + t, hi + t
            c = (lo + hi) / 2
            return np.array([c[0], -c[2], c[1]])
    return None


def tris(g):
    n = 0
    for m in g['meshes']:
        for p in m['primitives']:
            if 'indices' in p:
                n += g['accessors'][p['indices']]['count'] // 3
    return n


class StageGlb(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.g, cls.size = load()
        cls.names = {n.get('name') for n in cls.g['nodes'] if 'mesh' in n}
        d = json.load(open(os.path.join(HERE, 'out', 'stage', 'stage_camera.json')))
        cls.cam = sc.Camera.from_dict(d)

    def test_size_under_15mb(self):
        self.assertLess(self.size, 15 * 1024 * 1024)

    def test_named_set_meshes_present(self):
        need = ['stage_deck', 'backdrop', 'truss_top_beam', 'truss_post_left', 'booth_table', 'booth_case_L', 'booth_case_C',
                'booth_case_R', 'cdj_1', 'cdj_2', 'mixer', 'mic_stand', 'sign_surge_tubes', 'sign_surge_backing']
        need += [f'head_{i}_{p}' for i in range(1, 7) for p in ('base', 'yoke', 'body', 'lens')]
        need += [f'ledbar_{i}' for i in range(1, 6)]
        miss = [n for n in need if n not in self.names]
        self.assertEqual(miss, [])

    def test_beams_are_separate_cone_meshes_for_the_three_lit_heads(self):
        beams = sorted(n for n in self.names if n.startswith('beam_'))
        self.assertEqual(beams, ['beam_head_2', 'beam_head_3', 'beam_head_5'])

    def test_far_background_figures(self):
        figs = [n for n in self.names if n.startswith('far_fig_')]
        self.assertGreaterEqual(len(figs), 6)

    def test_triangle_budget(self):
        self.assertLess(tris(self.g), 450000)

    def test_led_bars_and_lenses_land_on_photo_pixels(self):
        worst = 0.0
        for i, px in sc.STAGE_PIXELS['bars'].items():
            uv = self.cam.project(mesh_bounds(self.g, f'ledbar_{i}'))
            worst = max(worst, float(np.hypot(*(uv - np.array(px)))))
        for i, px in sc.STAGE_PIXELS['heads'].items():
            uv = self.cam.project(mesh_bounds(self.g, f'head_{i}_lens'))
            worst = max(worst, float(np.hypot(*(uv - np.array(px)))))
        self.assertLess(worst, 4.0, worst)

    def test_cdjs_and_mixer_land_on_photo_pixels(self):
        for name, px in [('cdj_1', sc.STAGE_PIXELS['cdj'][1]), ('cdj_2', sc.STAGE_PIXELS['cdj'][2]), ('mixer', sc.STAGE_PIXELS['mixer'])]:
            uv = self.cam.project(mesh_bounds(self.g, name))
            self.assertLess(float(np.hypot(*(uv - np.array(px)))), 9.0, (name, uv))

    def test_sign_tubes_follow_the_official_wordmark(self):
        # task 72: the LED sign is bent from the client's letterforms, not from a fallback blackletter font
        from scipy.spatial import cKDTree
        import logo_trace as lt
        b = open(GLB, 'rb').read()
        jlen = struct.unpack('<I', b[12:16])[0]
        blob = b[20 + jlen + 8:]
        node = next(n for n in self.g['nodes'] if n.get('name') == 'sign_surge_tubes')
        pts = []
        for p in self.g['meshes'][node['mesh']]['primitives']:
            a = self.g['accessors'][p['attributes']['POSITION']]
            v = self.g['bufferViews'][a['bufferView']]
            assert v.get('byteStride', 12) == 12
            pts.append(np.frombuffer(blob, np.float32, a['count'] * 3, v.get('byteOffset', 0) + a.get('byteOffset', 0)).reshape(-1, 3))
        m = np.vstack(pts)[:, :2].astype(float) * (1, -1)             # glTF x, y-up -> x, y-down like the SVG
        art = np.vstack(lt.svg_contours(os.path.join(HERE, '..', 'assets', 'brand', 'surge-wordmark.svg')))
        norm = lambda q: (q - q.min(0)) / np.ptp(q[:, 0])
        m, art = norm(m), norm(art)
        self.assertAlmostEqual(np.ptp(m[:, 1]), np.ptp(art[:, 1]), delta=0.02)          # same aspect
        self.assertLess(np.percentile(cKDTree(art).query(m)[0], 99), 0.015)             # no tube off the art
        self.assertLess(np.percentile(cKDTree(m).query(art)[0], 99), 0.015)             # no part of the art missing

    def test_glb_camera_matches_solve(self):
        cams = self.g.get('cameras', [])
        self.assertTrue(cams, 'no camera exported')
        yfov = cams[0]['perspective']['yfov']
        expect = 2 * np.arctan(450 / self.cam.f_px)
        self.assertAlmostEqual(yfov, expect, delta=0.005)


if __name__ == '__main__':
    unittest.main()
