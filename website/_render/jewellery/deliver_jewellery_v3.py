# Task 17 attempt 5: deliver only what the review changed (ring oxide, pendant v3, tight chain card). python -I deliver_jewellery_v3.py
#   cards  -> website/assets/r/card/<p>_###.webp     heroes -> website/assets/r/hero/<p>_hero.webp     GLB -> website/assets/3d/jewel_<p>.glb
#   proof  -> _swarm/task-17/: <p>_hero_v3.png, contact_sheet_v3.png (all 4 pieces, frames 0 + 6 at card size), glb_check_v3.json
import os, shutil, glob, json, struct, hashlib
from PIL import Image
HERE = os.path.dirname(os.path.abspath(__file__)); SITE = os.path.normpath(os.path.join(HERE, '..', '..')); ROOT = os.path.dirname(SITE)
PROOF = os.path.join(ROOT, '_swarm', 'task-17'); O = lambda *a: os.path.join(HERE, 'out', *a)
SRC = {  # piece: (card frames dir, hero png, glb)   unchanged pieces keep their attempt-1 sources
    'ring': (O('ring_v3', 'frames'), O('ring_v3', 'hero.png'), O('ring_v3', 'model.glb')),
    'chain': (O('chain_card', 'frames'), O('chain_hero', 'hero.png'), O('chain', 'model.glb')),
    'cuff': (O('cuff', 'frames'), O('cuff', 'hero.png'), O('cuff', 'model.glb')),
    'pendant': (O('pendant_v3', 'frames'), O('pendant_v3', 'hero.png'), O('pendant_v3', 'model.glb'))}
CHANGED = {'ring': 'all', 'chain': 'cards', 'pendant': 'all'}
ev = {}

def glb_info(p):
    b = open(p, 'rb').read(); L = struct.unpack('<I', b[12:16])[0]; js = json.loads(b[20:20 + L])
    tris = 0; col = False
    for n in js.get('nodes', []):
        if 'mesh' not in n: continue
        for pr in js['meshes'][n['mesh']]['primitives']:
            tris += js['accessors'][pr['indices']]['count'] // 3; col = col or 'COLOR_0' in pr['attributes']
    return dict(bytes=len(b), under_1MB=len(b) < 1048576, rendered_tris=tris, nodes=len(js.get('nodes', [])), meshes=len(js.get('meshes', [])),
                materials=[m.get('name') for m in js.get('materials', [])], images=len(js.get('images', [])), color_0=col,
                sha1=hashlib.sha1(b).hexdigest()[:12])

for p, (fd, hero, glb) in SRC.items():
    e = dict(changed=CHANGED.get(p, 'no'))
    if p in CHANGED:
        n = tot = 0
        for f in sorted(glob.glob(os.path.join(fd, 'card_*.png'))):
            i = int(os.path.basename(f)[5:-4]); dst = os.path.join(SITE, 'assets', 'r', 'card', '%s_%03d.webp' % (p, i))
            Image.open(f).convert('RGBA').save(dst, 'WEBP', quality=82, method=6); tot += os.path.getsize(dst); n += 1
        e.update(card_frames=n, card_bytes=tot)
    if CHANGED.get(p) == 'all':
        hd = os.path.join(SITE, 'assets', 'r', 'hero', p + '_hero.webp'); Image.open(hero).convert('RGBA').save(hd, 'WEBP', quality=88, method=6)
        shutil.copyfile(hero, os.path.join(PROOF, p + '_hero_v3.png'))
        shutil.copyfile(glb, os.path.join(SITE, 'assets', '3d', 'jewel_%s.glb' % p)); e['hero_webp_bytes'] = os.path.getsize(hd)
    e['site_cards'] = len(glob.glob(os.path.join(SITE, 'assets', 'r', 'card', p + '_[0-9][0-9][0-9].webp')))
    e['glb'] = glb_info(os.path.join(SITE, 'assets', '3d', 'jewel_%s.glb' % p)); ev[p] = e

tw, th = 450, 562; sheet = Image.new('RGB', (tw * 4, th * 2), (8, 8, 10))
for c, p in enumerate(SRC):
    for r, fi in enumerate((0, 6)):
        im = Image.open(os.path.join(SITE, 'assets', 'r', 'card', '%s_%03d.webp' % (p, fi))).convert('RGBA').resize((tw, th), Image.LANCZOS)
        bg = Image.new('RGBA', im.size, (8, 8, 10, 255)); bg.alpha_composite(im); sheet.paste(bg.convert('RGB'), (c * tw, r * th))
sheet.save(os.path.join(PROOF, 'contact_sheet_v3.png'))
json.dump(ev, open(os.path.join(PROOF, 'glb_check_v3.json'), 'w'), indent=1); print(json.dumps(ev, indent=1))
