import json, os, re, sys, unittest
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import console_core as cc

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..', '..'))
SPEC = os.path.join(ROOT, '_research', '08-xdj-rx3-controls.md')


def ids_in_08():
    """Every control id in the numbered tables of section 2 of 08 (ranges expanded)."""
    txt = open(SPEC, encoding='utf-8').read()
    sec = txt.split('## 2. Control table')[1].split('### SHIFT functions')[0]
    ids = set()
    for line in sec.splitlines():
        m = re.match(r'^\|([^|]+)\|', line)
        if not m:
            continue
        t = m.group(1).strip()
        if t in ('#', '---') or t.startswith('-') or t.startswith('('):
            continue
        r = re.match(r'^([A-Z])(\d+)-[A-Z]?(\d+)$', t)
        if r:
            for n in range(int(r.group(2)), int(r.group(3)) + 1):
                ids.add('%s%d' % (r.group(1), n))
            continue
        if re.match(r'^\d+$', t):
            ids.add('T' + t)
        elif re.match(r'^[A-Z]\d+[ab]?$', t):
            ids.add(t)
    return ids


class T(unittest.TestCase):
    def test_08_ids_parse(self):
        ids = ids_in_08()
        self.assertGreaterEqual(len(ids), 100, len(ids))
        for need in ('T1', 'T28', 'D19', 'J5', 'P13', 'C9', 'M5', 'S8', 'B8', 'H4', 'K1', 'A3', 'D4a', 'D11b'):
            self.assertIn(need, ids)

    def test_coverage(self):
        have = {r for c in cc.build() for r in c['ref']}
        missing = sorted(ids_in_08() - have)
        self.assertEqual(missing, [], 'controls missing from registry')

    def test_unique_names(self):
        names = [c['id'] for c in cc.build()]
        self.assertEqual(len(names), len(set(names)))

    def test_per_deck_counts(self):
        for d in (1, 2):
            deck = [c for c in cc.build() if c['deck'] == d]
            self.assertEqual(len([c for c in deck if c['kind'] in ('btn', 'btn_big') and c['zone'] == 'deck']), 21)
            self.assertEqual(len([c for c in deck if c['kind'] == 'pad']), 8)
            self.assertEqual(len([c for c in deck if c['zone'] == 'pads' and c['kind'] == 'btn']), 4)  # p19: one SHIFT per deck = D12 and P5
            self.assertEqual(len([c for c in deck if c['kind'] == 'fader']), 1)

    def test_inside_plate_and_no_overlap(self):
        cs = [c for c in cc.build() if not c.get('face')]
        boxes = []
        for c in cs:
            sz = cc.kind_size(c)
            if c['kind'] in ('jog', 'jogdisp', 'screen'):
                continue
            w, d = sz
            if c['kind'] == 'fader':
                w, d = c['slot']
                w = max(w, c['cap'][0]) if c['axis'] == 'y' else w
                d = max(d, c['cap'][1]) if c['axis'] == 'x' else d
                if c['axis'] == 'y':
                    d = c['slot'][1]
                else:
                    w = c['slot'][0]
            if c['kind'] == 'meter':
                if c.get('vertical'):
                    w, d = 6, c['segs'] * c['pitch']
                else:
                    w, d = c['segs'] * c['pitch'], 4
            x0, x1, y0, y1 = c['x'] - w / 2, c['x'] + w / 2, c['y'] - d / 2, c['y'] + d / 2
            self.assertGreater(x0, -cc.HW + 4, c['id'])
            self.assertLess(x1, cc.HW - 4, c['id'])
            self.assertGreater(y0, -cc.HD + 4, c['id'])
            self.assertLess(y1, cc.HD - 4, c['id'])
            boxes.append((c['id'], x0, y0, x1, y1))
        bad = []
        for i, a in enumerate(boxes):
            for b in boxes[i + 1:]:
                if a[1] < b[3] - 0.5 and b[1] < a[3] - 0.5 and a[2] < b[4] - 0.5 and b[2] < a[4] - 0.5:
                    bad.append((a[0], b[0]))
        self.assertEqual(bad, [], 'overlapping footprints')

    def test_jog_vs_neighbours(self):
        # jog base disc must clear buttons / pads / slider of the same deck
        for c in cc.build():
            if c['deck'] and c['kind'] in ('btn', 'btn_big', 'pad', 'fader') and c['id'].split('_', 1)[1] not in ('tempo',):
                jx = {j['deck']: j['x'] for j in cc.build() if j['kind'] == 'jog'}[c['deck']]
                dx = max(abs(c['x'] - jx) - cc.kind_size(c)[0] / 2, 0)
                dy = max(abs(c['y'] - cc.JOG_Y) - cc.kind_size(c)[1] / 2, 0)
                self.assertGreater(math.hypot(dx, dy) if False else (dx * dx + dy * dy) ** .5, cc.JOG_BASE_R - 0.1, c['id'])

    def test_registry_json(self):
        r = cc.registry()
        json.dumps(r)
        self.assertTrue(all(e['motion']['type'] for e in r))
        sl = [e for e in r if e['type'] == 'fader']
        self.assertEqual(len(sl), 5)
        for e in sl:
            self.assertLess(e['motion']['range'][0], e['motion']['range'][1])


if __name__ == '__main__':
    unittest.main()
