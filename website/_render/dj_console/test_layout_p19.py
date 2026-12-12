"""Layout facts read off the manual's top-view diagram (p19). Run: python test_layout_p19.py"""
import json, os, re, sys, unittest
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import console_core as cc

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..', '..'))
BY = {c['id']: c for c in cc.build()}


def engine_hw_ids():
    """Engine control ids (task 58 core.js) that are physical hardware, not screen settings."""
    with open(os.path.join(ROOT, 'website', 'assets', 'dj', 'core.js'), encoding='utf-8') as fh:
        src = fh.read()
    deck = ('loop_in loop_out reloop call_prev call_next delete memory quantize slip reverse track_prev track_next '
            'search_back search_fwd shift cue play sync master tempo_range master_tempo tempo jog_touch jog_turn jog_ring '
            'jog_adjust vinyl_speed_adj jog_mode pm_hotcue pm_beatloop pm_sliploop pm_beatjump pad1 pad2 pad3 pad4 pad5 '
            'pad6 pad7 pad8').split()
    ids = {'d%d.%s' % (d, n) for d in (1, 2) for n in deck}
    ids |= {'mix.ch%d.%s' % (c, n) for c in (1, 2) for n in ('input', 'trim', 'eq_hi', 'eq_mid', 'eq_low', 'color', 'cue', 'fader')}
    ids |= set(re.findall(r"\['((?:scfx|bfx|hp|booth|aux|mic|br|usb)\.[a-z0-9_]+)'", src))
    ids |= {'mix.crossfader', 'mix.xf_curve', 'mix.master_level'}
    ids -= {'bfx.quantize', 'br.preview'}   # touch-screen functions, no physical control
    return ids


class P19(unittest.TestCase):
    def test_decks_not_mirrored(self):
        for d in (1, 2):
            p = 'd%d_' % d
            for a, b in (('loop_in', 'loop_out'), ('call_prev', 'call_next'), ('delete', 'memory'), ('slip', 'quantize'),
                         ('track_prev', 'track_next'), ('search_rev', 'search_fwd'), ('sync', 'master')):
                self.assertLess(BY[p + a]['x'], BY[p + b]['x'], p + a)
            jog = BY[p + 'jog_wheel']
            self.assertGreater(BY[p + 'tempo']['x'], jog['x'] + jog['diam'] / 2, 'tempo right of jog')
            self.assertLess(BY[p + 'cue']['x'], BY[p + 'pad_1']['x'], 'CUE left of pads')
            self.assertLess(BY[p + 'play']['y'], BY[p + 'cue']['y'])
            self.assertGreaterEqual(BY[p + 'cue']['diam'], 30)

    def test_deck_offset_is_constant(self):
        off = [BY['d2_' + k[3:]]['x'] - c['x'] for k, c in BY.items() if k.startswith('d1_')]
        self.assertLess(max(off) - min(off), 4.0, (min(off), max(off)))

    def test_mic_order(self):
        xs = [BY[i]['x'] for i in ('mic_select', 'mic_eq_low', 'mic_eq_hi', 'mic_level_1', 'mic_level_2')]
        self.assertEqual(xs, sorted(xs))

    def test_screen_is_10_1_inch(self):
        s = BY['screen']
        self.assertAlmostEqual((s['w'] ** 2 + s['d'] ** 2) ** .5, 10.1 * 25.4, delta=6)
        self.assertAlmostEqual(s['w'] / s['d'], 1.6, delta=0.05)

    def test_pads_and_jog_size(self):
        self.assertAlmostEqual(BY['d1_pad_1']['w'], 23, delta=2)
        self.assertAlmostEqual(BY['d1_jog_wheel']['diam'], 166, delta=6)

    def test_master_column(self):
        self.assertEqual(BY['master_cue']['x'], BY['master_level']['x'])
        self.assertTrue(BY['master_meter']['vertical'])
        self.assertGreater(BY['xf_curve']['y'], BY['crossfader']['y'] + 30)
        self.assertLess(abs(BY['xf_curve']['x']), 2)
        self.assertEqual(len(BY['beatfx_channel']['positions']), 7)

    def test_surface(self):
        self.assertEqual(cc.surface_z(0, 0), 0.0)
        self.assertGreater(cc.surface_z(0, cc.SCREEN['y']), 15)
        self.assertEqual(cc.surface_z(-300, 190), 0.0)
        top = cc.surface_z(0, cc.POD_Y1) + cc.BODY_H
        self.assertAlmostEqual(top, cc.H_TOTAL, delta=4)

    def test_engine_ids_mapped(self):
        have = {e for r in cc.registry() for e in r['engine']}
        self.assertEqual(sorted(engine_hw_ids() - have), [])
        self.assertEqual(sorted(have - engine_hw_ids()), [], 'mapping points at unknown engine ids')

    def test_labels_and_zones(self):
        txt = json.dumps([(c['label'], c.get('alt')) for c in cc.build()]).lower()
        for bad in ('pioneer', 'alphatheta', 'rekordbox', 'serato', 'rx3', 'xdj'):
            self.assertNotIn(bad, txt)


if __name__ == '__main__':
    unittest.main()
