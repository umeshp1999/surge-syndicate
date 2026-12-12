# Task 19 deliver: python -I deliver_belts.py
#   cards  -> website/assets/r/card/belt_<p>_###.webp (24, a +-35 deg rock of the buckle zone macro, NOT a 360 turn: the hoop would orbit the pivot)   hero -> website/assets/r/hero/belt_<p>_hero.webp (macro) + belt_<p>_whole.webp (whole belt)
#   GLB    -> website/assets/3d/belt_<p>.glb (whole belt; images re-encoded smaller when the render_product export is > 1.2 MB)
#   proof  -> _swarm/task-19/<p>_hero.png, <p>_whole.png, contact_sheet.png, glb_check.json
import os, shutil, glob, json, struct, io
from PIL import Image
HERE = os.path.dirname(os.path.abspath(__file__)); SITE = os.path.normpath(os.path.join(HERE, '..', '..')); ROOT = os.path.dirname(SITE)
PROOF = os.path.join(ROOT, '_swarm', 'task-19'); O = lambda *a: os.path.join(HERE, 'out', *a)
# attempt 2 renders (v2/v3 folders sit next to the attempt-1 ones, which are kept)
SRC = {'harness': ('belt_harness', O('harness_full_v4'), O('harness_whole_v3'), 0.3, O('harness_full_v4')), 'chain': ('belt_chain', O('chain_full_v3'), O('chain_whole_v2'), 1.0, O('chain_full_v3'))}


def shrink_glb(src, dst, scale, quality=80):
    """re-encode every embedded image as JPEG at `scale` of its size (normal/rough maps carry no alpha)"""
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
    return dict(bytes=len(b), tris=tris, materials=[m.get('name') for m in js.get('materials', [])], images=len(js.get('images', [])), meshes=len(js.get('meshes', [])), nodes=len(js.get('nodes', [])))


ev = {}
for p, (name, d, dw, scale, dc) in SRC.items():
    e = {}; tot = n = 0
    for f in sorted(glob.glob(os.path.join(dc, 'frames', 'card_*.png'))):
        i = int(os.path.basename(f)[5:-4]); dst = os.path.join(SITE, 'assets', 'r', 'card', '%s_%03d.webp' % (name, i))
        Image.open(f).convert('RGBA').save(dst, 'WEBP', quality=82, method=6); tot += os.path.getsize(dst); n += 1
    e.update(card_frames=n, card_bytes=tot)
    for src, suf in ((os.path.join(d, 'hero.png'), 'hero'), (os.path.join(dw, 'hero.png'), 'whole')):
        hd = os.path.join(SITE, 'assets', 'r', 'hero', '%s_%s.webp' % (name, suf)); os.makedirs(os.path.dirname(hd), exist_ok=True)
        Image.open(src).convert('RGBA').save(hd, 'WEBP', quality=88, method=6); e[suf + '_webp_bytes'] = os.path.getsize(hd)
        shutil.copyfile(src, os.path.join(PROOF, '%s_%s.png' % (p, suf)))
    g = os.path.join(d, 'model.glb'); dst = os.path.join(SITE, 'assets', '3d', name + '.glb'); e['glb_raw_bytes'] = os.path.getsize(g)
    if os.path.getsize(g) > 1.2 * 1048576: shrink_glb(g, dst, scale)
    else: shutil.copyfile(g, dst)
    e['glb'] = glb_info(dst); ev[p] = e

tw, th = 300, 375; sheet = Image.new('RGB', (tw * 8, th * 3), (8, 8, 10))
for r, p in enumerate(SRC):
    for c, fi in enumerate(range(0, 24, 3)):
        im = Image.open(os.path.join(SITE, 'assets', 'r', 'card', '%s_%03d.webp' % (SRC[p][0], fi))).convert('RGBA').resize((tw, th), Image.LANCZOS)
        bg = Image.new('RGBA', im.size, (8, 8, 10, 255)); bg.alpha_composite(im); sheet.paste(bg.convert('RGB'), (c * tw, r * th))
x = 0
for p in SRC:
    for suf in ('hero', 'whole'):
        im = Image.open(os.path.join(SITE, 'assets', 'r', 'hero', '%s_%s.webp' % (SRC[p][0], suf))).convert('RGBA'); w = tw * 2; im = im.resize((w, int(w * im.height / im.width)), Image.LANCZOS)
        bg = Image.new('RGBA', im.size, (8, 8, 10, 255)); bg.alpha_composite(im); sheet.paste(bg.convert('RGB'), (x, th * 2)); x += w
sheet.save(os.path.join(PROOF, 'contact_sheet.png'))
json.dump(ev, open(os.path.join(PROOF, 'glb_check.json'), 'w'), indent=1); print(json.dumps(ev, indent=1))
