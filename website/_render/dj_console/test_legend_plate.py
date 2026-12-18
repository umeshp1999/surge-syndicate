"""python test_legend_plate.py  -  on the REAL top plate no legend touches another legend, a control, a rule line or a logo.

Independent of the layout code's own boxes: every placed legend is painted alone on a black canvas and its box is read back
from the PIXELS (bbox of what is lit), plate stroke and condensing included, then projected to mm and intersected with
every other legend and every obstacle (button caps / knob rings / jog / faders, rule lines, frames, logos).
"""
import os, sys, tempfile, unittest

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
TMP = tempfile.mkdtemp(prefix='legend_plate_')
_argv0 = sys.argv[0]
sys.argv = [_argv0, TMP]
import make_textures as T      # noqa: E402  (reads sys.argv[1] as the output dir)
sys.argv = [_argv0]
import legend_core as L        # noqa: E402
from PIL import Image          # noqa: E402

surge, synd = T.logo_alpha()
T.plate(surge, synd)
LAB, OBS, STATS = T.LAST['labels'], T.LAST['obstacles'], T.LAST['stats']


def pixel_box(a):
    """mm box (x0, y0, x1, y1) of the lit pixels of one legend painted alone."""
    img = Image.new('RGB', (T.TW, T.TH), (0, 0, 0))
    px, py = T.P(a['cx'], a['cy'])
    # paint into a small window only (the whole plate per label would be slow): shift the label into a 600x300 canvas
    win = Image.new('RGB', (600, 300), (0, 0, 0))
    a2 = dict(a, fill=(255, 255, 255))
    ox, oy = px - 300, py - 150
    T.draw_label(win, dict(a2, cx=a['cx'] - ox / T.PXMM, cy=a['cy'] + oy / T.PXMM))
    bb = win.convert('L').point(lambda v: 255 if v > 40 else 0).getbbox()
    x0, y0, x1, y1 = (bb[0] + ox) / T.PXMM - T.cc.HW, T.cc.HD - (bb[3] + oy) / T.PXMM, (bb[2] + ox) / T.PXMM - T.cc.HW, T.cc.HD - (bb[1] + oy) / T.PXMM
    del img
    return (x0, y0, x1, y1)


BOXES = [pixel_box(a) for a in LAB]
CLEAR = 0.4      # mm of bare plate between any two legends, or a legend and a control (about 2 texture px, 0.6 screen px at the 1440 full view)


def own(a, o):
    return a['inside'] and o[0] <= a['cx'] <= o[2] and o[1] <= a['cy'] <= o[3]


class Plate(unittest.TestCase):
    def test_every_primary_legend_found_room(self):
        self.assertEqual(STATS['failed_primary'], [])

    def test_no_legend_overlaps_another_legend(self):
        bad = [(LAB[i]['s'], LAB[j]['s']) for i in range(len(LAB)) for j in range(i + 1, len(LAB)) if L.hits(BOXES[i], BOXES[j], CLEAR)]
        self.assertEqual(bad, [])

    def test_no_legend_overlaps_a_control_line_or_logo(self):
        bad = [(a['s'], round(a['cx']), round(a['cy'])) for a, b in zip(LAB, BOXES) for o in OBS if L.hits(b, o, CLEAR) and not own(a, o)]
        self.assertEqual(bad, [])

    def test_cap_legends_stay_inside_their_cap(self):
        bad = [a['s'] for a, b in zip(LAB, BOXES) if a['inside'] and not (b[0] >= a['inside'][0] - .05 and b[1] >= a['inside'][1] - .05 and b[2] <= a['inside'][2] + .05 and b[3] <= a['inside'][3] + .05)]
        self.assertEqual(bad, [])

    def test_primary_legends_are_big_enough_to_read(self):
        prim = [a for a in LAB if a['tier'] == 1]
        self.assertGreaterEqual(min(a['size'] for a in prim), 1.6)
        self.assertGreaterEqual(STATS['primary_median_mm'], 2.8)

    def test_secondary_legends_mostly_survive(self):
        self.assertLessEqual(len(STATS['dropped_secondary']), 3)


if __name__ == '__main__':
    unittest.main()
