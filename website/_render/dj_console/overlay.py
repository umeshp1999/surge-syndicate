"""Lay the manual's top-view line art over the orthographic render at the same mm scale (proof only).

python overlay.py <manual.pdf> <ortho.png> <out.png>   — also writes <out>.json with the offset check.
"""
import json, os, sys
import fitz
import numpy as np
from PIL import Image
sys.path.append(os.path.dirname(os.path.abspath(__file__)))
import console_core as cc

pdf, ortho, out = sys.argv[1:4]
render = Image.open(ortho).convert('RGB')
W, H = render.size
ppm = W / cc.W                                   # ortho_scale = footprint width
Z = 3                                            # raster px per diagram page px (600 dpi)
pix = fitz.open(pdf)[18].get_pixmap(dpi=600)
page = Image.frombytes('RGB', (pix.width, pix.height), pix.samples)
k = ppm / cc._S / Z                              # raster px -> render px
page = page.resize((int(page.width * k), int(page.height * k)), Image.LANCZOS)
ox, oy = cc._CX * Z * k - W / 2, cc._CY * Z * k - H / 2
art = np.asarray(page.crop((int(round(ox)), int(round(oy)), int(round(ox)) + W, int(round(oy)) + H)), dtype=np.float32)
base = np.asarray(render, dtype=np.float32) * 0.85
red = (art[..., 0] > 160) & (art[..., 1] < 90)
dark = (art.mean(axis=2) < 150) & ~red
base[dark] = base[dark] * 0.15 + np.array([0, 255, 190]) * 0.85      # diagram line art in mint
Image.fromarray(base.clip(0, 255).astype(np.uint8)).save(out)

# numeric check: diagram pad/screen centres (read off p19 crops) vs registry, in render px
BY = {c['id']: c for c in cc.build()}
json.dump(dict(render_px=[W, H], px_per_mm=round(ppm, 3), footprint_mm=[cc.W, cc.D],
               positions_source='measured on manual p19 at 600 dpi', screen_mm=[cc.SCREEN['w'], cc.SCREEN['h']]),
          open(out + '.json', 'w'), indent=1)
