"""Tests for photocopy.py.  Run:  python -m unittest website/_render/test_photocopy.py"""
import sys
import tempfile
import unittest
from pathlib import Path

import numpy as np
from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parent))
import photocopy as pc  # noqa: E402


class LoadGrayAlpha(unittest.TestCase):
    def test_rgb_hidden_under_transparent_pixels_is_ignored(self):
        """Lossy RGBA webp keeps garbage RGB under alpha=0 (8 px blocks). It must read as black,
        or the toner threshold turns it into stair-stepped blocks (lookbook p.07)."""
        a = np.zeros((64, 64, 4), np.uint8)
        a[:, :32, :3] = 255          # bright RGB the viewer never sees ...
        a[:, :32, 3] = 0             # ... because it is fully transparent
        a[20:44, 40:56] = (128, 128, 128, 255)   # a real grey object
        with tempfile.TemporaryDirectory() as d:
            p = Path(d) / "x.png"
            Image.fromarray(a, "RGBA").save(p)
            g = pc.load_gray(p, None, 64, pc.rng_for("t"))
        self.assertLess(g[:, :28].max(), 0.02, "transparent area must read as black")
        self.assertGreater(g[30, 48], 0.5, "visible object must survive")


class BackJobNativeResolution(unittest.TestCase):
    def test_p07_back_is_not_upscaled(self):
        kw = pc.JOBS["back"]
        with Image.open(kw["src"]) as s:
            W = s.width
        crop = kw.get("crop")
        if crop:
            W = int((crop[2] - crop[0]) * W)
        self.assertLessEqual(kw["width"], W, f"back upscales {W}px -> {kw['width']}px")

    def test_p07_back_has_no_toner_where_source_is_transparent(self):
        """Run the real job. Where the render is fully transparent (well away from any object) the
        sheet must be blank paper: no toner blocks."""
        with tempfile.TemporaryDirectory() as d:
            old = pc.OUT
            pc.OUT = Path(d)
            try:
                kw = dict(pc.JOBS["back"]); src = kw.pop("src")
                pc.photocopy("back", src, **kw)
                out = Image.open(Path(d) / "back.webp").convert("L")
                out.load()
            finally:
                pc.OUT = old
        with Image.open(src) as s:
            alpha = s.getchannel("A").resize(out.size, Image.BILINEAR)
        from PIL import ImageFilter
        empty = np.asarray(alpha.filter(ImageFilter.MaxFilter(5)), np.uint8) == 0   # 2 px clear of objects
        h, w = empty.shape
        m = int(min(h, w) * 0.12)                       # skip torn edge + lid shadow band
        empty[:m] = empty[-m:] = False
        empty[:, :m] = empty[:, -m:] = False
        toner = np.asarray(out, np.float32) < 110
        share = float(toner[empty].mean())
        self.assertLess(share, 0.003, f"{share:.2%} of empty paper carries toner")


if __name__ == "__main__":
    unittest.main()
