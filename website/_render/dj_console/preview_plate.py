import sys
from PIL import Image
src, dst, w = sys.argv[1], sys.argv[2], int(sys.argv[3])
im = Image.open(src)
im.resize((w, int(im.height * w / im.width))).convert('RGB').save(dst, quality=85)
