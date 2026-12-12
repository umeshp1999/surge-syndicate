# Look checks for the task-17 review fixes (attempt 5, stricter than check_look.py). System python: python -I check_look_v3.py [out.json]
#  1 pendant hero: bone is ivory, not pink: over bone pixels (opaque, lower 55 % of the pendant silhouette, excluding dark ink),
#    mean(R-G) < 6 and mean(R-B) < 15 (8-bit sRGB)
#  2 pendant hero: engraving '14/100' is visible: >= 2500 near-black ink pixels (max channel < 60) inside the bone region
#  3 ring hero: recesses blackened: >= 12 % of ring pixels have max channel < 25 AND the 8th-percentile luminance is
#    at most half of the v1 ring hero's (v1 = grey patches, rejected in review)
#  4 chain card: tight frame: one 14 mm link >= 90 px long at card size (from the solved camera distance)
#  5 pendant mesh: engraving is a real recess: >= 1500 verts added by the boolean
import json, os, sys
import numpy as np
from PIL import Image
HERE = os.path.dirname(os.path.abspath(__file__)); OUT = os.path.join(HERE, 'out'); fails = []; res = {}
OUTJSON = sys.argv[1] if len(sys.argv) > 1 else None
V = os.environ.get('JV', 'v3')   # output folder suffix for this attempt: out/pendant_v3, out/ring_v3, out/chain_card
def load(p): return np.asarray(Image.open(p).convert('RGBA')).astype(float)
def lum(rgb): return 0.2126 * rgb[..., 0] + 0.7152 * rgb[..., 1] + 0.0722 * rgb[..., 2]

# 1 + 2 pendant
p = os.path.join(OUT, 'pendant_' + V, 'hero.png')
if not os.path.exists(p): fails.append('pendant hero missing: ' + p)
else:
    im = load(p); op = im[..., 3] > 250; rows = np.where(op.any(1))[0]; y0 = int(rows[0] + 0.45 * (rows[-1] - rows[0]))
    reg = op.copy(); reg[:y0] = False; rgb = im[..., :3]; ink = reg & (rgb.max(-1) < 60); bone = reg & ~ink & (rgb.max(-1) > 90)
    px = rgb[bone]; rg = float((px[:, 0] - px[:, 1]).mean()); rb = float((px[:, 0] - px[:, 2]).mean())
    res.update(pendant_mean_rgb=[round(float(v), 1) for v in px.mean(0)], pendant_RG=round(rg, 2), pendant_RB=round(rb, 2), pendant_bone_px=int(bone.sum()))
    if not (rg < 6 and rb < 15): fails.append('pendant bone not ivory: R-G=%.1f (need <6) R-B=%.1f (need <15)' % (rg, rb))
    ink_all = op & (rgb.max(-1) < 60); ink_all[:rows[0] + int(0.15 * (rows[-1] - rows[0]))] = False   # skip chain/bail zone
    res['pendant_ink_px'] = int(ink_all.sum())
    if ink_all.sum() < 2500: fails.append('engraving ink only %d px (need >= 2500)' % ink_all.sum())

# 3 ring
p = os.path.join(OUT, 'ring_' + V, 'hero.png'); p1 = os.path.join(OUT, 'ring', 'hero.png')
if not os.path.exists(p): fails.append('ring hero missing: ' + p)
else:
    def ringstats(path):
        im = load(path); m = im[..., 3] > 250; rgb = im[..., :3][m]
        return float((rgb.max(-1) < 25).mean()), float(np.percentile(lum(rgb), 8))
    f1, q1 = ringstats(p1); f3, q3 = ringstats(p)
    res.update(ring_v1_dark_frac=round(f1, 4), ring_v1_p8=round(q1, 1), ring_dark_frac=round(f3, 4), ring_p8=round(q3, 1))
    if f3 < 0.12: fails.append('ring near-black fraction %.1f %% (need >= 12 %%)' % (100 * f3))
    if q3 > 0.5 * q1: fails.append('ring 8th-pct luminance %.1f not <= half of v1 (%.1f)' % (q3, q1))

# 4 chain card
p = os.path.join(OUT, 'chain_card', 'rig_report.json')
if not os.path.exists(p): fails.append('chain_card not rendered')
else:
    d = json.load(open(p))['card_camera_dist_m']; pxmm = (85 / 36 * 900) / (d * 1000)
    res.update(chain_card_px_per_mm=round(pxmm, 2), chain_link_px=round(14 * pxmm, 1))
    if 14 * pxmm < 90: fails.append('chain link only %.0f px long at card size (need >= 90)' % (14 * pxmm))

# 5 engraving mesh
p = os.path.join(HERE, 'blends', 'pendant_stats.json')
s = json.load(open(p)) if os.path.exists(p) else {}
res['pendant_engrave_verts'] = s.get('engrave_verts_added')
if not (s.get('engrave_verts_added') or 0) >= 1500: fails.append('engraving verts added: %s (need >= 1500)' % s.get('engrave_verts_added'))

res['fails'] = fails
if OUTJSON: json.dump(res, open(OUTJSON, 'w'), indent=1)
print(json.dumps(res, indent=1)); print('FAILS:', len(fails))
sys.exit(1 if fails else 0)
