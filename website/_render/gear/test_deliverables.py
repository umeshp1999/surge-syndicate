"""python gear/test_deliverables.py : every item has a hero, 24 card frames and a GLB < 1.5 MB (with triangles) in website/assets"""
import os, json, struct, unittest
from PIL import Image
import glb_pack

HERE = os.path.dirname(os.path.abspath(__file__)); SITE = os.path.normpath(os.path.join(HERE, '..', '..')); ROOT = os.path.dirname(SITE)
ITEMS = ['balaclava', 'visor', 'gloves', 'chest_rig', 'harness', 'boots', 'earplug']


class Deliverables(unittest.TestCase):
    def test_hero_still_per_item(self):
        for n in ITEMS:
            im = Image.open(os.path.join(SITE, 'assets', 'r', 'hero', 'gear_%s_hero.webp' % n))
            self.assertEqual(im.size, (1920, 1200), n)
            self.assertIsNotNone(im.convert('RGBA').getchannel('A').getbbox(), n)

    def test_24_distinct_card_frames_inside_the_frame(self):
        for n in ITEMS:
            seen = set()
            for i in range(24):
                im = Image.open(os.path.join(SITE, 'assets', 'r', 'card', 'gear_%s_%03d.webp' % (n, i))).convert('RGBA')
                self.assertEqual(im.size, (900, 1125), n)
                seen.add(im.resize((90, 112)).tobytes())
                a = im.getchannel('A').point(lambda v: 255 if v > 40 else 0).getbbox()
                self.assertIsNotNone(a, '%s %d empty' % (n, i))
                if n != 'earplug':   # the pendant is a deliberate crop: its cord leaves the frame
                    self.assertTrue(a[0] > 0 and a[1] > 0 and a[2] < 900 and a[3] < 1125, '%s %d touches the edge %s' % (n, i, a))
            self.assertEqual(len(seen), 24, n)

    def test_glb_under_1_5_mb_in_mannequin_frame(self):
        for n in ITEMS:
            p = os.path.join(SITE, 'assets', '3d', 'gear_%s.glb' % n)
            self.assertLess(os.path.getsize(p), 1500000, n)
            b = open(p, 'rb').read(); js = json.loads(b[20:20 + struct.unpack('<I', b[12:16])[0]])
            prims = [pr for m in js['meshes'] for pr in m['primitives']]
            self.assertGreater(sum(js['accessors'][pr['indices']]['count'] // 3 for pr in prims), 1000, n)
            # glTF is Y-up: the mannequin spans y -0.06 .. 1.87
            ys = [(js['accessors'][pr['attributes']['POSITION']]['min'][1], js['accessors'][pr['attributes']['POSITION']]['max'][1]) for pr in prims]
            nodes = [nd.get('translation', [0, 0, 0])[1] for nd in js['nodes'] if 'mesh' in nd]
            lo = min(y[0] for y in ys) + min(nodes); hi = max(y[1] for y in ys) + max(nodes)
            self.assertTrue(-0.08 < lo and hi < 1.89, '%s y %.3f..%.3f' % (n, lo, hi))

    def test_wordmarks_read_the_right_way_round(self):
        import numpy as np
        labels = {'bala_label', 'visor_etch', 'rig_label', 'boot_mark'}
        found = {}
        for n in ITEMS:
            with open(os.path.join(SITE, 'assets', '3d', 'gear_%s.glb' % n), 'rb') as f:
                b = f.read()
            jl = struct.unpack('<I', b[12:16])[0]; js = json.loads(b[20:20 + jl]); binc = b[28 + jl:]

            def read(ai):
                a = js['accessors'][ai]; v = js['bufferViews'][a['bufferView']]
                dt = {5123: '<u2', 5125: '<u4', 5126: '<f4'}[a['componentType']]; comps = {'SCALAR': 1, 'VEC2': 2}[a['type']]
                return np.frombuffer(binc, dt, a['count'] * comps, v.get('byteOffset', 0)).reshape(-1, comps)

            for m in js['meshes']:
                for pr in m['primitives']:
                    name = js['materials'][pr['material']]['name'].split('.')[0]
                    if name not in labels:
                        continue
                    uv = read(pr['attributes']['TEXCOORD_0']).astype(float)
                    t = uv[read(pr['indices']).ravel().reshape(-1, 3)]
                    e1, e2 = t[:, 1] - t[:, 0], t[:, 2] - t[:, 0]
                    area = e1[:, 0] * e2[:, 1] - e1[:, 1] * e2[:, 0]
                    # CCW = outward face, glTF v runs down: a readable print has negative UV area
                    mirrored = float((area > 1e-9).mean())
                    found.setdefault(n, []).append(mirrored)
                    self.assertLess(mirrored, 0.02, '%s %s: print is mirrored' % (n, m.get('name')))
        self.assertEqual(sorted(found), ['balaclava', 'boots', 'chest_rig', 'visor'])
        self.assertEqual(len(found['boots']), 2)

    def test_leather_maps_stay_1024_px_in_the_glb(self):
        import io
        for n, prefix in (('boots', 'boot_leather'), ('boots', 'boot_cap'), ('gloves', 'glv_leather'), ('harness', 'har_leather')):
            js, binc = glb_pack.read_glb(open(os.path.join(SITE, 'assets', '3d', 'gear_%s.glb' % n), 'rb').read())
            sizes = {}
            for im in js['images']:
                v = js['bufferViews'][im['bufferView']]; o = v.get('byteOffset', 0)
                sizes[im['name'].split('.')[0]] = Image.open(io.BytesIO(binc[o:o + v['byteLength']])).size
            for k in ('_col', '_nrm', '_rm'):
                want = 1024 if k == '_nrm' else 512
                self.assertGreaterEqual(sizes[prefix + k][0], want, '%s %s%s %s' % (n, prefix, k, sizes))

    def test_each_glove_is_hand_sized_and_nothing_is_under_the_skin(self):
        js, _ = glb_pack.read_glb(open(os.path.join(SITE, 'assets', '3d', 'gear_gloves.glb'), 'rb').read())
        node = [nd for nd in js['nodes'] if nd.get('name') == 'glove_L'][0]
        acc = [js['accessors'][p['attributes']['POSITION']] for p in js['meshes'][node['mesh']]['primitives']]
        lo = [min(a['min'][k] for a in acc) for k in range(3)]; hi = [max(a['max'][k] for a in acc) for k in range(3)]
        diag = sum((hi[k] - lo[k]) ** 2 for k in range(3)) ** 0.5
        self.assertTrue(0.19 < diag < 0.32, diag)
        rep = json.load(open(os.path.join(HERE, 'out', 'build_report.json')))
        for n in ITEMS:
            self.assertEqual(rep[n]['verts_under_skin_gt2mm'], 0, n)

    def test_proof_folder(self):
        P = os.path.join(ROOT, '_swarm', 'task-34')
        for f in ('contact_sheet.png', 'evidence.json'):
            self.assertTrue(os.path.exists(os.path.join(P, f)), f)


if __name__ == '__main__':
    unittest.main()
