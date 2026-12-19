# python sheet.py out.jpg label_prefix img1 img2 ...   (puts the images side by side, scaled to height H)
import sys
from PIL import Image, ImageDraw
out = sys.argv[1]; H = int(sys.argv[2]); files = sys.argv[3:]
ims = []
for f in files:
    im = Image.open(f).convert('RGB'); w = int(im.width * H / im.height); ims.append(im.resize((w, H), Image.LANCZOS))
sheet = Image.new('RGB', (sum(i.width for i in ims), H), (10, 10, 12)); x = 0
d = ImageDraw.Draw(sheet)
for f, im in zip(files, ims):
    sheet.paste(im, (x, 0)); d.text((x + 8, 6), f.replace('\\', '/').split('/')[-1], fill=(200, 200, 200)); x += im.width
sheet.save(out, quality=88); print(out, sheet.size)
