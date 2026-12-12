# Task 18 deliver: python -I deliver_cap_sock.py
#   cards  -> website/assets/r/card/<p>_###.webp (24)     hero -> website/assets/r/hero/<p>_hero.webp
#   GLB    -> website/assets/3d/cap_thorn.glb, sock_cage.glb (textures re-encoded smaller when the render_product export is > 1.2 MB)
#   proof  -> _swarm/task-18/<p>_hero.png, contact_sheet.png
import os, shutil, glob, json, struct, io
from PIL import Image
HERE = os.path.dirname(os.path.abspath(__file__)); SITE = os.path.normpath(os.path.join(HERE, '..', '..')); ROOT = os.path.dirname(SITE)
PROOF = os.path.join(ROOT, '_swarm', 'task-18'); O = lambda *a: os.path.join(HERE, 'out', *a)
SRC = {'cap': (O('cap_full'), 'cap_thorn.glb', 1.0), 'sock': (O('sock_full'), 'sock_cage.glb', 0.6)}


def shrink_glb(src, dst, scale, quality=80):
    """re-encode every embedded image as JPEG at `scale` of its size (normal/rm maps too: they carry no alpha)"""
    b = open(src, 'rb').read(); jl = struct.unpack('<I', b[12:16])[0]; js = json.loads(b[20:20 + jl]); bo = 20 + jl; bl = struct.unpack('<I', b[bo:bo + 4])[0]; binc = b[bo + 8:bo + 8 + bl]
    views = js['bufferViews']; imgv = {im['bufferView']: i for i, im in enumerate(js.get('images', []))}; chunks = []; pos = 0
    for vi, v in enumerate(views):
        data = binc[v.get('byteOffset', 0):v.get('byteOffset', 0) + v['byteLength']]
        if vi in imgv:
            im = Image.open(io.BytesIO(data)).convert('RGB')
            if scale != 1.0: im = im.resize((max(16, int(im.width * scale)), max(16, int(im.height * scale))), Image.LANCZOS)
            o = io.BytesIO(); im.save(o, 'JPEG', quality=quality, optimize=True); data = o.getvalue(); js['images'][imgv[vi]]['mimeType'] = 'image/jpeg'
        pad = (-pos) % 4; chunks.append(b'\0' * pad); pos += pad; v['byteOffset'] = pos; v['byteLength'] = len(data); chunks.append(data); pos += len(data)
    nb = b''.join(chunks); nb += b'\0' * ((-len(nb)) % 4); js['buffers'][0]['byteLength'] = len(nb)
    jb = json.dumps(js, separators=(',', ':')).encode(); jb += b' ' * ((-len(jb)) % 4)
    out = struct.pack('<4sII', b'glTF', 2, 12 + 8 + len(jb) + 8 + len(nb)) + struct.pack('<I4s', len(jb), b'JSON') + jb + struct.pack('<I4s', len(nb), b'BIN\0') + nb
    open(dst, 'wb').write(out); return len(out)


def glb_info(p):
    b = open(p, 'rb').read(); L = struct.unpack('<I', b[12:16])[0]; js = json.loads(b[20:20 + L]); tris = 0
    for n in js.get('nodes', []):
        if 'mesh' in n:
            for pr in js['meshes'][n['mesh']]['primitives']: tris += js['accessors'][pr['indices']]['count'] // 3
    return dict(bytes=len(b), tris=tris, materials=[m.get('name') for m in js.get('materials', [])], images=len(js.get('images', [])),
                image_px=[[im.get('name')] for im in js.get('images', [])])


ev = {}
for p, (d, glbname, scale) in SRC.items():
    e = {}; n = tot = 0
    for f in sorted(glob.glob(os.path.join(d, 'frames', 'card_*.png'))):
        i = int(os.path.basename(f)[5:-4]); dst = os.path.join(SITE, 'assets', 'r', 'card', '%s_%03d.webp' % (p, i))
        Image.open(f).convert('RGBA').save(dst, 'WEBP', quality=82, method=6); tot += os.path.getsize(dst); n += 1
    e.update(card_frames=n, card_bytes=tot)
    hd = os.path.join(SITE, 'assets', 'r', 'hero', p + '_hero.webp'); os.makedirs(os.path.dirname(hd), exist_ok=True)
    Image.open(os.path.join(d, 'hero.png')).convert('RGBA').save(hd, 'WEBP', quality=88, method=6); e['hero_webp_bytes'] = os.path.getsize(hd)
    shutil.copyfile(os.path.join(d, 'hero.png'), os.path.join(PROOF, p + '_hero.png'))
    g = os.path.join(d, 'model.glb'); dst = os.path.join(SITE, 'assets', '3d', glbname); e['glb_raw_bytes'] = os.path.getsize(g)
    if os.path.getsize(g) > 1.2 * 1048576: shrink_glb(g, dst, scale)
    else: shutil.copyfile(g, dst)
    e['glb'] = glb_info(dst); ev[p] = e

tw, th = 300, 375; sheet = Image.new('RGB', (tw * 8, th * 3), (8, 8, 10))
for r, p in enumerate(SRC):
    for c, fi in enumerate(range(0, 24, 3)):
        im = Image.open(os.path.join(SITE, 'assets', 'r', 'card', '%s_%03d.webp' % (p, fi))).convert('RGBA').resize((tw, th), Image.LANCZOS)
        bg = Image.new('RGBA', im.size, (8, 8, 10, 255)); bg.alpha_composite(im); sheet.paste(bg.convert('RGB'), (c * tw, r * th))
for r, p in enumerate(SRC):
    pass
hs = Image.new('RGB', (tw * 8, th), (8, 8, 10)); x = 0
for p in SRC:
    im = Image.open(os.path.join(SITE, 'assets', 'r', 'hero', p + '_hero.webp')).convert('RGBA'); im = im.resize((tw * 4, int(tw * 4 * im.height / im.width)), Image.LANCZOS)
    bg = Image.new('RGBA', im.size, (8, 8, 10, 255)); bg.alpha_composite(im); hs.paste(bg.convert('RGB'), (x, 0)); x += tw * 4
sheet.paste(hs, (0, th * 2)); sheet.save(os.path.join(PROOF, 'contact_sheet.png'))
json.dump(ev, open(os.path.join(PROOF, 'glb_check.json'), 'w'), indent=1); print(json.dumps(ev, indent=1))
