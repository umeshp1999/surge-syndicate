# Convert a render_product.py output folder into web WebP cards.
# usage: python website/_render/convert_product.py <render_out_dir> <name> [quality]
#   <out_dir>/frames/card_NN.png (900x1125 RGBA) -> ../assets/r/<name>/card_NN.webp (alpha kept)
import sys, os, glob
from PIL import Image
src, name = os.path.abspath(sys.argv[1]), sys.argv[2]
q = int(sys.argv[3]) if len(sys.argv) > 3 else 82
dst = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'assets', 'r', name)
os.makedirs(dst, exist_ok=True); tot = 0; n = 0
for f in sorted(glob.glob(os.path.join(src, 'frames', 'card_*.png'))):
    p = os.path.join(dst, os.path.basename(f)[:-4] + '.webp')
    Image.open(f).convert('RGBA').save(p, 'WEBP', quality=q, method=6); tot += os.path.getsize(p); n += 1
print(name, n, 'frames', round(tot / 1e6, 2), 'MB ->', os.path.normpath(dst))
