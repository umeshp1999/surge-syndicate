# Task 18 acceptance checks for the Thorn Cap (C1) and Cage Sock (S1).   python -I check_cap_sock.py <out_json>
# Reads build stats (website/_render/headwear/out/<p>_stats.json), the delivered site assets and the proof folder.
# Exit code = number of failed checks. Prints/writes every measured value so the evidence is the same data.
import os, sys, json, glob, struct
import numpy as np
from PIL import Image
HERE = os.path.dirname(os.path.abspath(__file__)); SITE = os.path.normpath(os.path.join(HERE, '..', '..')); ROOT = os.path.dirname(SITE)
OUT = os.path.join(HERE, 'out'); PROOF = os.path.join(ROOT, '_swarm', 'task-18')
GLB = {'cap': os.path.join(SITE, 'assets', '3d', 'cap_thorn.glb'), 'sock': os.path.join(SITE, 'assets', '3d', 'sock_cage.glb')}
res = {'checks': [], 'values': {}}

def check(name, ok, val=None):
    res['checks'].append(dict(name=name, ok=bool(ok), value=val)); print(('PASS ' if ok else 'FAIL ') + name, '' if val is None else val)

def load(p):
    try: return json.load(open(p))
    except Exception: return None

def glb_info(p):
    b = open(p, 'rb').read(); L = struct.unpack('<I', b[12:16])[0]; js = json.loads(b[20:20 + L]); tris = 0
    for n in js.get('nodes', []):
        if 'mesh' in n:
            for pr in js['meshes'][n['mesh']]['primitives']: tris += js['accessors'][pr['indices']]['count'] // 3
    return dict(bytes=len(b), tris=tris, materials=[m.get('name') for m in js.get('materials', [])], images=len(js.get('images', [])))

def card_metrics(p):
    """coverage of the product, fabric tint (R-G on dark product px) and detail (mean |Laplacian| on product px) at card size"""
    a = np.asarray(Image.open(p).convert('RGBA')).astype(np.float32); al = a[..., 3] > 200; rgb = a[..., :3]
    lum = rgb @ np.array([.2126, .7152, .0722], np.float32)
    lap = np.abs(4 * lum[1:-1, 1:-1] - lum[:-2, 1:-1] - lum[2:, 1:-1] - lum[1:-1, :-2] - lum[1:-1, 2:])
    m = al[1:-1, 1:-1] & al[:-2, 1:-1] & al[2:, 1:-1] & al[1:-1, :-2] & al[1:-1, 2:]
    dark = al & (lum < 60) & (lum > 3)
    return dict(coverage=round(float(al.mean()), 4), dark_R_minus_G=round(float((rgb[..., 0] - rgb[..., 1])[dark].mean()), 2) if dark.any() else None,
                detail_lap=round(float(lap[m].mean()), 2) if m.any() else 0.0, mean_lum=round(float(lum[al].mean()), 1) if al.any() else None)

# ---- build stats: the construction the task asks for ----
cap = load(os.path.join(OUT, 'cap_stats.json')) or {}; sock = load(os.path.join(OUT, 'sock_stats.json')) or {}
res['values']['cap_stats'] = cap; res['values']['sock_stats'] = sock
check('cap: 6 crown panels', cap.get('panels') == 6, cap.get('panels'))
check('cap: 6 eyelets', cap.get('eyelets') == 6, cap.get('eyelets'))
check('cap: >= 800 stitch beads (seams, brim, arch)', cap.get('stitch_beads', 0) >= 800, cap.get('stitch_beads'))
check('cap: brim has >= 6 stitch rows', cap.get('brim_stitch_rows', 0) >= 6, cap.get('brim_stitch_rows'))
check('cap: raw brim edge (>= 150 fray strands)', cap.get('fray_strands', 0) >= 150, cap.get('fray_strands'))
check('cap: embroidery raised 0.8-2.0 mm', 0.8 <= cap.get('embroidery_height_mm', 0) <= 2.0, cap.get('embroidery_height_mm'))
check('cap: embroidery is metallic silver thread', cap.get('embroidery_material') == 'thread_silver', cap.get('embroidery_material'))
check('cap: strap + metal buckle', cap.get('strap') and cap.get('buckle_material') == 'buckle_metal', [cap.get('strap'), cap.get('buckle_material')])
bb = cap.get('bbox_mm', [0, 0, 0])
check('cap: real size (W 170-215, L 250-320, H 100-145 mm)', 170 <= bb[0] <= 215 and 250 <= bb[1] <= 320 and 100 <= bb[2] <= 145, bb)
check('sock: constant wale count 168 (knit is a stitch grid)', sock.get('wales') == 168, sock.get('wales'))
check('sock: >= 300 courses', sock.get('courses', 0) >= 300, sock.get('courses'))
check('sock: cage lattice on leg (silver 6-35 % of leg stitches)', 0.06 <= sock.get('leg_silver_frac', 0) <= 0.35, sock.get('leg_silver_frac'))
check('sock: foot stays plain black (silver < 1 %)', sock.get('foot_silver_frac', 1) < 0.01, sock.get('foot_silver_frac'))
check('sock: rib cuff >= 30 mm', sock.get('cuff_mm', 0) >= 30, sock.get('cuff_mm'))
check('sock: bone heel tab', sock.get('heel_tab_material') == 'bone_tab', sock.get('heel_tab_material'))
bb = sock.get('bbox_mm', [0, 0, 0])
check('sock: real size (foot 230-290 mm, height 220-340 mm)', 230 <= bb[1] <= 290 and 220 <= bb[2] <= 340, bb)

# ---- delivered site assets ----
for p in ('cap', 'sock'):
    cards = sorted(glob.glob(os.path.join(SITE, 'assets', 'r', 'card', p + '_[0-9][0-9][0-9].webp')))
    check(p + ': 24 card frames', len(cards) == 24, len(cards))
    hero = os.path.join(SITE, 'assets', 'r', 'hero', p + '_hero.webp'); check(p + ': hero webp', os.path.exists(hero))
    if os.path.exists(GLB[p]):
        g = glb_info(GLB[p]); res['values'][p + '_glb'] = g
        check(p + ': GLB < 1.5 MB', g['bytes'] < 1.5 * 1048576, g['bytes'])
        check(p + ': GLB has textures + >= 8k tris', g['images'] >= 2 and g['tris'] >= 8000, [g['images'], g['tris']])
    else: check(p + ': GLB exists', False, GLB[p])
    if cards:
        m = [card_metrics(c) for c in (cards[0], cards[6])]; res['values'][p + '_card_metrics'] = m
        check(p + ': product fills card (coverage >= 0.18)', min(x['coverage'] for x in m) >= 0.18, [x['coverage'] for x in m])
        check(p + ': black reads black, not maroon (dark px R-G < 6)', all(x['dark_R_minus_G'] is not None and x['dark_R_minus_G'] < 6 for x in m), [x['dark_R_minus_G'] for x in m])
        check(p + ': surface detail at card size (mean |lap| >= 3)', min(x['detail_lap'] for x in m) >= 3, [x['detail_lap'] for x in m])
check('proof: contact sheet', os.path.exists(os.path.join(PROOF, 'contact_sheet.png')))

fails = sum(not c['ok'] for c in res['checks']); res['fails'] = fails; res['total'] = len(res['checks'])
if len(sys.argv) > 1: os.makedirs(os.path.dirname(os.path.abspath(sys.argv[1])), exist_ok=True); json.dump(res, open(sys.argv[1], 'w'), indent=1)
print('FAILS', fails, 'of', len(res['checks'])); sys.exit(fails)
