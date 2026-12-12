"""Lightmap renders -> the two textures the GLB carries (system python + numpy + PIL).

surface.jpg: baked surface with a soft vignette that dies into the page colour, so no plane edge ever shows.
glow.jpg:    R = deck 1 spill, G = screen spill, B = deck 2 spill (grey intensities; colour is applied live).
"""
import os
import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, 'out')
BG = np.array([7, 7, 10], np.float32)                 # #07070a, the page colour
SIZE = 2.4

img = np.asarray(Image.open(os.path.join(OUT, 'surface_raw.png')).convert('RGB'), np.float32)
n = img.shape[0]
c = (np.arange(n, dtype=np.float32) + 0.5) / n * SIZE - SIZE / 2
# elliptical falloff round the console (wider than deep); 0 before the plane edge
r = np.sqrt((c[None, :] / 1.12) ** 2 + (c[:, None] / 1.02) ** 2)
k = np.clip((r - 0.34) / (1.0 - 0.34), 0, 1)
k = (k * k * (3 - 2 * k))[..., None]
out = img * (1 - k) + BG * k
out += np.random.default_rng(62).triangular(-1, 0, 1, out.shape[:2])[..., None]   # dither: no banding in the dark
out = np.clip(out + 0.5, 0, 255).astype(np.uint8)
assert all(np.abs(e.astype(int) - BG).max() <= 2 for e in (out[0], out[-1], out[:, 0], out[:, -1])), 'edge shows'
Image.fromarray(out).save(os.path.join(OUT, 'surface.jpg'), quality=86, optimize=True, progressive=True)

ch = [np.asarray(Image.open(os.path.join(OUT, 'glow_%s.png' % z)).convert('L'), np.float32) for z in ('d1', 'screen', 'd2')]
g = np.stack(ch, -1)
m = g.shape[0]
e = np.minimum(np.arange(m), np.arange(m)[::-1]) / (m * 0.08)
win = np.clip(np.minimum(e[None, :], e[:, None]), 0, 1)[..., None]
g = np.clip(g * win + 0.5, 0, 255).astype(np.uint8)
Image.fromarray(g).save(os.path.join(OUT, 'glow.jpg'), quality=92, subsampling=0)
print('surface', out.shape, 'mean', out.mean().round(2), '| glow peaks R G B', g.reshape(-1, 3).max(0).tolist())
for f in ('surface.jpg', 'glow.jpg'):
    print(f, os.path.getsize(os.path.join(OUT, f)))
