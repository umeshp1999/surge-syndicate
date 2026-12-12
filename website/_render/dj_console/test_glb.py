"""The exported console: every control is its own named node with the right pivot. Run: python test_glb.py"""
import json, os, struct, sys, unittest
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import console_core as cc

A = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..', 'assets', '3d'))
GLB, CTL = os.path.join(A, 'dj_console.glb'), os.path.join(A, 'controls.json')


def load():
    with open(GLB, 'rb') as f:
        data = f.read()
    n = struct.unpack('<I', data[12:16])[0]
    return json.loads(data[20:20 + n]), data


class G(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.g, cls.data = load()
        cls.nodes = {n.get('name'): n for n in cls.g['nodes']}
        with open(CTL, encoding='utf-8') as f:
            cls.ctl = json.load(f)

    def acc(self, i):
        return self.g['accessors'][i]

    def mats(self, name):
        m = self.g['meshes'][self.nodes[name]['mesh']]
        return [self.g['materials'][p['material']] for p in m['primitives']]

    def test_size(self):
        self.assertLess(len(self.data), 12 * 1024 * 1024)

    def test_every_control_is_a_named_mesh(self):
        missing = [c['name'] for c in cc.registry() if 'mesh' not in self.nodes.get(c['name'], {})]
        self.assertEqual(missing, [])

    def test_pivots(self):
        bad = []
        for c in cc.registry():
            if c.get('face'):
                continue
            t = self.nodes[c['name']].get('translation', [0, 0, 0])
            x, y, z = t[0] * 1000, -t[2] * 1000, t[1] * 1000
            px, py, pz = c['pos_mm']
            dy = c['motion']['home'] if c['type'] == 'fader' and c['motion']['axis'][1] else 0
            dx = c['motion']['home'] if c['type'] == 'fader' and c['motion']['axis'][0] else 0
            if abs(x - px - dx) > 0.5 or abs(y - py - dy) > 0.5 or not -1.0 <= z - pz <= 4.0:
                bad.append((c['name'], round(x - px, 2), round(y - py, 2), round(z - pz, 2)))
        self.assertEqual(bad, [])

    def test_panel_connectors_sit_on_their_panel(self):
        for c in cc.registry():
            if not c.get('face'):
                continue
            t = self.nodes[c['name']].get('translation', [0, 0, 0])
            y, z = -t[2] * 1000, t[1] * 1000
            want = -cc.HD if c['face'] == 'front' else cc.BODY_Y1
            self.assertLess(abs(y - want), 0.5, c['name'])
            self.assertLess(z, -10, c['name'] + ' must be below the top plate')

    def test_local_axes_are_unit(self):
        for c in self.ctl['controls']:
            a = c['motion'].get('axis_local_gltf')
            if a:
                self.assertAlmostEqual(sum(v * v for v in a), 1.0, delta=1e-6, msg=c['name'])

    def test_screen_uv_0_1(self):
        p = self.g['meshes'][self.nodes['screen']['mesh']]['primitives'][0]
        uv = self.acc(p['attributes']['TEXCOORD_0'])
        self.assertEqual(uv['count'], 4)
        binlen = struct.unpack('<I', self.data[12:16])[0]
        bv = self.g['bufferViews'][uv['bufferView']]
        off = 20 + binlen + 8 + bv.get('byteOffset', 0) + uv.get('byteOffset', 0)
        v = struct.unpack('<8f', self.data[off:off + 32])
        self.assertEqual((round(min(v[::2]), 3), round(max(v[::2]), 3), round(min(v[1::2]), 3), round(max(v[1::2]), 3)), (0, 1, 0, 1))

    def test_pads_and_meters_emissive(self):
        for d in (1, 2):
            for i in range(1, 9):
                m = self.mats('d%d_pad_%d' % (d, i))
                self.assertTrue(any(sum(x.get('emissiveFactor', [0, 0, 0])) > 0 or 'emissiveTexture' in x for x in m))
        self.assertEqual(len({m['name'] for m in self.mats('ch1_meter')}), 11)

    def test_controls_json(self):
        names = [c['name'] for c in self.ctl['controls']]
        self.assertEqual(sorted(names), sorted(c['name'] for c in cc.registry()))
        for c in self.ctl['controls']:
            for k in ('type', 'axis', 'range', 'label', 'zone', 'ref'):
                self.assertIn(k, c, c['name'])


if __name__ == '__main__':
    unittest.main()
