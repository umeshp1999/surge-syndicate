# Downscaled preview on near-black for quick look checks: python -I preview.py <src.png> <dst.jpg> [width] [crop x0,y0,x1,y1]
import sys
from PIL import Image
src, dst = sys.argv[1], sys.argv[2]; w = int(sys.argv[3]) if len(sys.argv) > 3 else 600
im = Image.open(src).convert('RGBA')
if len(sys.argv) > 4: im = im.crop(tuple(int(v) for v in sys.argv[4].split(',')))
bg = Image.new('RGBA', im.size, (8, 8, 10, 255)); bg.alpha_composite(im)
h = round(im.size[1] * w / im.size[0]); bg.convert('RGB').resize((w, h), Image.LANCZOS).save(dst, quality=88)
print(im.size, '->', (w, h))
