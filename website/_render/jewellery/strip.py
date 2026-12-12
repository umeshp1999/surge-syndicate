# Side-by-side strip of card frames on near-black: python -I strip.py <frames_dir> <dst.jpg> <tile_w> i1 i2 ...
import sys, os
from PIL import Image
d, dst, tw = sys.argv[1], sys.argv[2], int(sys.argv[3]); idx = [int(a) for a in sys.argv[4:]]
tiles = []
for i in idx:
    im = Image.open(os.path.join(d, 'card_%02d.png' % i)).convert('RGBA'); th = round(im.size[1] * tw / im.size[0])
    bg = Image.new('RGBA', im.size, (8, 8, 10, 255)); bg.alpha_composite(im); tiles.append(bg.convert('RGB').resize((tw, th), Image.LANCZOS))
out = Image.new('RGB', (tw * len(tiles) + 4 * (len(tiles) - 1), tiles[0].size[1]), (40, 40, 40))
for k, t in enumerate(tiles): out.paste(t, (k * (tw + 4), 0))
out.save(dst, quality=88); print(out.size)
