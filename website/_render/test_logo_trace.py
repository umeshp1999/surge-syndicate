# Tests for logo_trace.py (task 72). Run: python website/_render/test_logo_trace.py
import os, sys, math, re, glob, unittest
import numpy as np
HERE = os.path.dirname(os.path.abspath(__file__))
SITE = os.path.abspath(os.path.join(HERE, '..'))
BRAND = os.path.join(SITE, 'assets', 'brand')
sys.path.insert(0, HERE)
import logo_trace as lt


def disc(n=200, r=50.0, c=100.0, ss=8):
    """Antialiased disc by supersampling."""
    y, x = (np.mgrid[0:n * ss, 0:n * ss] + 0.5) / ss
    big = ((x - c) ** 2 + (y - c) ** 2 <= r * r).astype(np.float64)
    return big.reshape(n, ss, n, ss).mean(axis=(1, 3)) * 255


class Tracer(unittest.TestCase):
    def test_contour_of_antialiased_disc_is_subpixel(self):
        cs = lt.extract_contours(disc(), level=127.5)
        self.assertEqual(len(cs), 1)
        rad = np.hypot(*(cs[0] - 100.0).T)
        self.assertLess(np.abs(rad - 50).max(), 0.2)

    def test_faint_hairline_is_traced_to_its_tip(self):
        g = np.zeros((60, 100), np.float32)
        g[20:45, 10:30] = 224                                   # solid stroke
        for i in range(50):                                     # 1 px swash leaving it, fading like the client's JPEG
            y, x = 44 - i // 3, 30 + i
            g[y, x] = 170 - 2 * i                               # 170 -> 72
        cs = lt.extract_contours(lt.lift_hairlines(g))
        self.assertGreater(max(c[:, 0].max() for c in cs), 78.0)   # tip at x = 80
        plain = lt.lift_hairlines(g[20:45, 10:30])
        self.assertTrue(np.allclose(plain[3:-3, 3:-3], g[23:42, 13:27]))   # solid areas untouched

    def test_fit_circle_is_smooth_and_accurate(self):
        t = np.linspace(0, 2 * np.pi, 400, endpoint=False)
        poly = np.c_[100 + 50 * np.cos(t), 100 + 50 * np.sin(t)]
        segs = lt.fit_closed(poly, tol=0.2)
        self.assertLessEqual(len(segs), 10)
        pts = lt.sample_segments(segs, 0.5)
        self.assertLess(np.abs(np.hypot(*(pts - 100).T) - 50).max(), 0.25)

    def test_fit_keeps_square_corners(self):
        side = np.arange(0, 100, 1.0)
        poly = np.r_[np.c_[side, side * 0], np.c_[side * 0 + 100, side], np.c_[100 - side, side * 0 + 100], np.c_[side * 0, 100 - side]]
        pts = lt.sample_segments(lt.fit_closed(poly, tol=0.3), 0.25)
        for corner in ((0, 0), (100, 0), (100, 100), (0, 100)):
            self.assertLess(np.hypot(*(pts - corner).T).min(), 0.5, corner)


class Delivered(unittest.TestCase):
    def test_svg_files_and_variants(self):
        for name in ('surge-wordmark', 'surge-lockup', 'syndicate'):
            for suffix, fill in (('', '#ebe8e1'), ('-pure-white', '#fff')):
                p = os.path.join(BRAND, name + suffix + '.svg')
                self.assertTrue(os.path.exists(p), p)
                self.assertIn('fill="%s"' % fill, open(p, encoding='utf-8').read())
            for k in (1, 2, 4):
                p = os.path.join(BRAND, '%s@%dx.png' % (name, k))
                self.assertTrue(os.path.exists(p), p)

    def test_favicon_set(self):
        for f in ('favicon.svg', 'favicon.ico', 'favicon-32.png', 'apple-touch-icon.png', 'icon-192.png', 'icon-512.png'):
            self.assertTrue(os.path.exists(os.path.join(BRAND, f)), f)

    def test_trace_matches_official_within_1_5_px(self):
        src = lt.official_contours()
        svg = os.path.join(BRAND, 'surge-lockup.svg')
        d = lt.deviation(src, lt.svg_contours(svg))
        self.assertLessEqual(d['max'], 1.5, d)

    def test_no_reference_to_old_wordmark(self):
        old = re.compile('surge-wordmark-' + 'white')
        hits = []
        for p in glob.glob(os.path.join(SITE, '**', '*'), recursive=True):
            rel = os.path.relpath(p, SITE).replace('\\', '/')
            if rel.startswith('_render/out') or not p.endswith(('.html', '.js', '.mjs', '.css', '.py', '.json', '.svg', '.webmanifest')):
                continue
            if old.search(open(p, encoding='utf-8', errors='ignore').read()):
                hits.append(rel)
        self.assertEqual(hits, [])

    def test_every_page_with_logo_has_new_favicon(self):
        for page in ('index.html', 'shop.html', 'fit.html', 'ar.html', 'provenance.html', 'lookbook.html', 'dj.html',
                     'mix-demo.html', 'dj-genres-demo.html'):
            p = os.path.join(SITE, page)
            if not os.path.exists(p):
                continue
            self.assertIn('assets/brand/favicon.svg', open(p, encoding='utf-8').read(), page)


if __name__ == '__main__':
    unittest.main(verbosity=2)
