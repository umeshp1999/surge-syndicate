# Look checks for the task-17 review fixes (attempt 2). Run with system python: python -I check_look.py [out.json]
#  1 pendant hero: bone thorn is ivory not pink: mean(R-G) < 6 and mean(R-B) < 15 (8-bit sRGB) over the thorn below the bail
#  2 ring hero: recesses are blackened: >= 5 % of the opaque ring pixels are near-black (max channel < 30)
#  3 chain card: tight frame: link length (14 mm) >= 70 px at card size, computed from the solved camera distance
#  4 pendant: number recess exists: the engraved GLB mesh has >= 1500 more vertices than the un-engraved thorn would (checked from blend stats json)
import json, os, sys
import numpy as np
from PIL import Image
HERE = os.path.dirname(os.path.abspath(__file__)); OUT = os.path.join(HERE, 'out'); fails = []; res = {}
OUTJSON = sys.argv[1] if len(sys.argv) > 1 else None

# 1 pendant colour
im = np.asarray(Image.open(os.path.join(OUT, 'pendant', 'hero.png')).convert('RGBA')).astype(float)
crop = im[560:, :, :]; m = crop[..., 3] > 250
px = crop[m][:, :3]
rg, rb = float((px[:, 0] - px[:, 1]).mean()), float((px[:, 0] - px[:, 2]).mean())
res['pendant_mean_rgb'] = [round(float(v), 1) for v in px.mean(0)]; res['pendant_R-G'] = round(rg, 2); res['pendant_R-B'] = round(rb, 2); res['pendant_px'] = int(m.sum())
if not (rg < 6 and rb < 15): fails.append('pendant bone not ivory: R-G=%.1f (need <6) R-B=%.1f (need <15)' % (rg, rb))

# 2 ring oxide
im = np.asarray(Image.open(os.path.join(OUT, 'ring', 'hero.png')).convert('RGBA')).astype(float)
m = im[..., 3] > 250; dark = (im[..., :3].max(-1) < 30) & m
frac = float(dark.sum() / max(1, m.sum())); res['ring_dark_fraction'] = round(frac, 4)
if frac < 0.05: fails.append('ring recesses not near-black: %.1f %% dark pixels (need >= 5 %%)' % (100 * frac))

# 3 chain card scale
p = os.path.join(OUT, 'chain_card', 'rig_report.json')
if not os.path.exists(p): fails.append('chain_card not rendered')
else:
    d = json.load(open(p))['card_camera_dist_m']; pxmm = (85 / 36 * 900) / (d * 1000); res['chain_card_px_per_mm'] = round(pxmm, 2); res['chain_link_px'] = round(14 * pxmm, 1)
    if 14 * pxmm < 70: fails.append('chain link only %.0f px long at card size (need >= 70)' % (14 * pxmm))

# 4 pendant engraving
p = os.path.join(HERE, 'blends', 'pendant_stats.json')
if os.path.exists(p):
    s = json.load(open(p)); res['pendant_engrave'] = s.get('engrave_verts_added')
    if not s.get('engrave_verts_added', 0) >= 1500: fails.append('pendant engraving missing/too small: %s verts added' % s.get('engrave_verts_added'))
else: fails.append('pendant_stats.json missing')
res['fails'] = fails
if OUTJSON: json.dump(res, open(OUTJSON, 'w'), indent=1)
print(json.dumps(res, indent=1)); print('FAILS:', len(fails))
for f in fails: print(' -', f)
sys.exit(1 if fails else 0)
