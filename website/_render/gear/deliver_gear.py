"""python gear/deliver_gear.py : out/<item> renders -> website/assets (webp, GLB) + _swarm/task-34 (contact sheet, evidence.json)"""
import os, sys, glob, json, struct, shutil
from PIL import Image, ImageDraw
HERE = os.path.dirname(os.path.abspath(__file__)); RENDER = os.path.dirname(HERE); SITE = os.path.dirname(RENDER); ROOT = os.path.dirname(SITE)
sys.path.insert(0, HERE)
import glb_pack
PROOF = os.path.join(ROOT, '_swarm', 'task-34'); OUT = os.path.join(HERE, 'out')
ITEMS = ['balaclava', 'visor', 'gloves', 'chest_rig', 'harness', 'boots', 'earplug']
os.makedirs(PROOF, exist_ok=True)


def glb_info(p):
    b = open(p, 'rb').read(); js = json.loads(b[20:20 + struct.unpack('<I', b[12:16])[0]])
    tris = sum(js['accessors'][pr['indices']]['count'] // 3 for m in js['meshes'] for pr in m['primitives'])
    return dict(bytes=len(b), tris=tris, materials=len(js.get('materials', [])), images=len(js.get('images', [])))


PAIRS = {'gloves': ('glove_L', 'glove_R', ()), 'boots': ('boot_L', 'boot_R', ('boot_mark',))}   # right side = mirrored instance of the left
LEATHER = ('glv_leather', 'boot_leather', 'boot_cap', 'har_leather')
LIMIT = 1450000


def pack(item, raw):
    """quantise, instance the mirrored side, WebP textures: leather normals stay 1024 px, the rest steps down until the GLB fits"""
    b = glb_pack.quantise(raw)
    if item in PAIRS:
        L, R, own = PAIRS[item]
        b = glb_pack.instance_mirror(b, L, R, own=own)
    elif item != 'harness' and len(b) < LIMIT:
        return b, 'jpeg as rendered'
    for maps, rest, q in ((1024, 512, 86), (768, 384, 82), (512, 384, 80), (512, 256, 76), (512, 192, 68)):
        sizes = {m + k: maps for m in LEATHER for k in ('_col', '_rm')}
        sizes.update({m + '_nrm': 1024 for m in LEATHER})
        out = glb_pack.webp_textures(b, sizes, default=rest, quality=q)
        if len(out) < LIMIT:
            break
    return out, 'webp: leather nrm 1024, leather col/rm %d, others <= %d, q%d' % (maps, rest, q)


build = json.load(open(os.path.join(OUT, 'build_report.json')))
ev = dict(task=34, worker='w2 (Claude Sonnet), continuing w1', logo='assets/brand/surge-wordmark@2x.png (official)', git='project folder is not a git repo: no branch or commits', items={})
for n in ITEMS:
    d = os.path.join(OUT, n); rep = json.load(open(os.path.join(d, 'rig_report.json')))
    frames = sorted(glob.glob(os.path.join(d, 'frames', 'card_*.png'))); total = 0
    for f in frames:
        i = int(os.path.basename(f)[5:-4]); dst = os.path.join(SITE, 'assets', 'r', 'card', 'gear_%s_%03d.webp' % (n, i))
        Image.open(f).convert('RGBA').save(dst, 'WEBP', quality=82, method=4); total += os.path.getsize(dst)
    hero = os.path.join(SITE, 'assets', 'r', 'hero', 'gear_%s_hero.webp' % n)
    Image.open(os.path.join(d, 'hero.png')).convert('RGBA').save(hero, 'WEBP', quality=88, method=4)
    shutil.copyfile(os.path.join(d, 'hero.png'), os.path.join(PROOF, n + '_hero.png'))
    src = os.path.join(d, 'model.glb'); dst = os.path.join(SITE, 'assets', '3d', 'gear_%s.glb' % n)
    out, tex = pack(n, open(src, 'rb').read())
    open(dst, 'wb').write(out)
    ev['items'][n] = dict(card_frames=len(frames), card_bytes=total, hero_bytes=os.path.getsize(hero), glb_raw_bytes=os.path.getsize(src),
                          glb=glb_info(dst), glb_textures=tex, render_s=rep['timings_s'], build=build[n])

tw, th = 250, 312
sheet = Image.new('RGB', (tw * 4 + tw * 8, th * len(ITEMS)), (10, 10, 12)); dr = ImageDraw.Draw(sheet)
for r, n in enumerate(ITEMS):
    h = Image.open(os.path.join(SITE, 'assets', 'r', 'hero', 'gear_%s_hero.webp' % n)).convert('RGBA')
    h = h.crop(h.getchannel('A').point(lambda v: 255 if v > 40 else 0).getbbox()); h.thumbnail((tw * 4 - 20, th - 30), Image.LANCZOS)
    bg = Image.new('RGBA', h.size, (10, 10, 12, 255)); bg.alpha_composite(h); sheet.paste(bg.convert('RGB'), ((tw * 4 - h.width) // 2, r * th + 24 + (th - 24 - h.height) // 2))
    for c, i in enumerate(range(0, 24, 3)):
        im = Image.open(os.path.join(SITE, 'assets', 'r', 'card', 'gear_%s_%03d.webp' % (n, i))).convert('RGBA').resize((tw, th), Image.LANCZOS)
        bg = Image.new('RGBA', im.size, (10, 10, 12, 255)); bg.alpha_composite(im); sheet.paste(bg.convert('RGB'), (tw * 4 + c * tw, r * th))
    dr.text((8, r * th + 6), '%s  %.0f kB GLB  %d tris' % (n, ev['items'][n]['glb']['bytes'] / 1000, ev['items'][n]['glb']['tris']), fill=(190, 190, 185))
sheet.save(os.path.join(PROOF, 'contact_sheet.png'))
json.dump(ev, open(os.path.join(PROOF, 'evidence.json'), 'w'), indent=1)
for n, e in ev['items'].items():
    print(n, e['card_frames'], e['glb_raw_bytes'], e['glb']['bytes'], e['glb']['tris'], e['glb_textures'])
