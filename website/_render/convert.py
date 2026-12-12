# Convert Blender PNG frames into web WebP sequences.
import sys, os, glob
from PIL import Image
R = os.path.dirname(os.path.abspath(__file__)); OUT = os.path.join(R, '..', 'assets', 'r')
jobs = [('frames/hero/*.png', 'hero', (1600, 1000), 80), ('frames/card/*.png', 'card', (720, 900), 82),
        ('frames/macro/*.png', '.', (1600, 1000), 84), ('frames/layers/*.png', 'layers', (1000, 1000), 82)]
for pat, sub, size, q in jobs:
    fs = sorted(glob.glob(os.path.join(R, pat)))
    if not fs: print('none for', pat); continue
    os.makedirs(os.path.join(OUT, sub), exist_ok=True); tot = 0
    for f in fs:
        im = Image.open(f).convert('RGBA'); im.thumbnail(size, Image.LANCZOS)
        name = 'macro.webp' if 'macro' in pat else os.path.basename(f)[:-4] + '.webp'
        if 'macro' in pat:  # opaque: composite on black
            bg = Image.new('RGBA', im.size, (0, 0, 0, 255)); bg.alpha_composite(im); im = bg.convert('RGB')
        p = os.path.join(OUT, sub, name); im.save(p, 'WEBP', quality=q, method=6); tot += os.path.getsize(p)
    print(sub, len(fs), 'frames', round(tot / 1e6, 2), 'MB')
