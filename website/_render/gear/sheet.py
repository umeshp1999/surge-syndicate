"""python gear/sheet.py <out.png> <cell_w> <cols> <img...>  : composite transparent PNGs on near-black"""
import sys
from PIL import Image, ImageDraw
out, cw, cols, files = sys.argv[1], int(sys.argv[2]), int(sys.argv[3]), sys.argv[4:]
ims = [Image.open(f).convert('RGBA') for f in files]
ch = int(cw * ims[0].height / ims[0].width); rows = (len(ims) + cols - 1) // cols
S = Image.new('RGB', (cw * cols, ch * rows), (10, 10, 12)); d = ImageDraw.Draw(S)
for i, im in enumerate(ims):
    im = im.resize((cw, ch), Image.LANCZOS); bg = Image.new('RGBA', im.size, (10, 10, 12, 255)); bg.alpha_composite(im)
    S.paste(bg.convert('RGB'), ((i % cols) * cw, (i // cols) * ch))
    d.text(((i % cols) * cw + 8, (i // cols) * ch + 6), files[i].replace('\\', '/').split('/')[-2 if files[i].endswith('hero.png') else -1], fill=(150, 150, 150))
S.save(out)
