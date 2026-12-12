# Copy the rendered jewellery set into the site (task 17). Run with plain python (PIL): python -I deliver_jewellery.py
#   out/<p>/frames/card_NN.png -> website/assets/r/card/<p>_###.webp (900x1125 RGBA, alpha kept)
#   out/<p>/hero.png (chain: out/chain_hero) -> website/assets/r/hero/<p>_hero.webp
#   out/<p>/model.glb -> website/assets/3d/jewel_<p>.glb
#   contact sheet of frame 0 + frame 6 of each piece at card size -> _swarm/task-17/contact_sheet.png
import os, shutil, glob, json
from PIL import Image
HERE = os.path.dirname(os.path.abspath(__file__)); SITE = os.path.normpath(os.path.join(HERE, '..', '..'))
ROOT = os.path.normpath(os.path.join(SITE, '..'))
PIECES = ['ring', 'chain', 'cuff', 'pendant']; ev = {}
os.makedirs(os.path.join(SITE, 'assets', 'r', 'card'), exist_ok=True); os.makedirs(os.path.join(SITE, 'assets', 'r', 'hero'), exist_ok=True)
for p in PIECES:
    out = os.path.join(HERE, 'out', p); tot = 0; n = 0
    for f in sorted(glob.glob(os.path.join(out, 'frames', 'card_*.png'))):
        i = int(os.path.basename(f)[5:-4]); dst = os.path.join(SITE, 'assets', 'r', 'card', '%s_%03d.webp' % (p, i))
        Image.open(f).convert('RGBA').save(dst, 'WEBP', quality=82, method=6); tot += os.path.getsize(dst); n += 1
    hero_src = os.path.join(HERE, 'out', 'chain_hero' if p == 'chain' else p, 'hero.png')
    hd = os.path.join(SITE, 'assets', 'r', 'hero', p + '_hero.webp'); Image.open(hero_src).convert('RGBA').save(hd, 'WEBP', quality=88, method=6)
    gd = os.path.join(SITE, 'assets', '3d', 'jewel_%s.glb' % p); shutil.copyfile(os.path.join(out, 'model.glb'), gd)
    ev[p] = dict(card_frames=n, card_bytes=tot, hero_bytes=os.path.getsize(hd), hero_px=Image.open(hd).size, glb_bytes=os.path.getsize(gd))
# contact sheet at card size (each tile 450x562 = the 900x1125 card at half scale), frames 0 and 6 of every piece on near-black
tw, th = 450, 562; sheet = Image.new('RGB', (tw * 4, th * 2), (8, 8, 10))
for c, p in enumerate(PIECES):
    for r, fi in enumerate((0, 6)):
        im = Image.open(os.path.join(SITE, 'assets', 'r', 'card', '%s_%03d.webp' % (p, fi))).convert('RGBA').resize((tw, th), Image.LANCZOS)
        bg = Image.new('RGBA', im.size, (8, 8, 10, 255)); bg.alpha_composite(im); sheet.paste(bg.convert('RGB'), (c * tw, r * th))
cs = os.path.join(ROOT, '_swarm', 'task-17', 'contact_sheet.png'); os.makedirs(os.path.dirname(cs), exist_ok=True); sheet.save(cs)
ev['_contact_sheet'] = cs; print(json.dumps(ev, indent=1))
