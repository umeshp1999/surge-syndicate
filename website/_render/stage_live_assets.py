"""Task 56: web-ready assets for the live stage hero (assets/stage/live/*.webp + live.json).
Run:  python -I website/_render/stage_live_assets.py   (cwd = repo root; run stage_layers.py first)

  L0_rest   : photo where NO layer covers it (so the live scene equals the reference photo at rest), ChatGPT clean plate where
              layers hide it (what the parallax reveals). Feathered across the hole edge.
  P1..P5b   : ChatGPT clean plate behind layer k, alpha = layer k alpha dilated by DIL px (covers the largest reveal) and softened.
  L1..L5b   : the photo layers (RGBA).  L3 uses dj_chrome.png (chrome head) when present, so that file stays swappable.
WebP keeps 1600x900 x 14 images ~ 3 MB instead of 28 MB of PNG.
"""
import json, os, sys
import cv2, numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import stage_layers as S            # module-level: photo, polygons, alpha maps (main() is not run)

ROOT = S.ROOT
STG = os.path.join(ROOT, 'website', 'assets', 'stage')
OUT = os.path.join(STG, 'live')
os.makedirs(OUT, exist_ok=True)
DIL = 3     # plate mask = layer core ERODED by this many px (a dilated mask painted a thin generated-plate outline round every person)

def save(path, arr_bgr_or_rgba, q=90):
    a = arr_bgr_or_rgba
    if a.shape[2] == 4:
        im = Image.fromarray(cv2.cvtColor(a, cv2.COLOR_BGRA2RGBA), 'RGBA')
    else:
        im = Image.fromarray(cv2.cvtColor(a, cv2.COLOR_BGR2RGB), 'RGB')
    im.save(path, 'WEBP', quality=q, method=6, exact=True)
    return os.path.getsize(path)

H, W = S.H, S.W
img = S.img
order = S.order
sizes = {}
p0 = cv2.imread(os.path.join(STG, 'L0_backdrop.png'))
hole = S.hole_mask(order)
# ERODED hole: the generated plate only fills the deep inside of what the layers hide; at the layer edge the photo stays (no halo at rest)
w = cv2.GaussianBlur(cv2.erode(hole, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (11, 11))).astype(np.float32) / 255.0, (0, 0), 3)[:, :, None]
rest = np.clip(img.astype(np.float32) * (1 - w) + p0.astype(np.float32) * w + 0.5, 0, 255).astype(np.uint8)
sizes['L0_rest'] = save(os.path.join(OUT, 'L0_rest.webp'), rest, 92)
cv2.imwrite(os.path.join(OUT, '_L0_rest_check.png'), rest)

kern = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * DIL + 1, 2 * DIL + 1))
layers = []
for i, n in enumerate(order, start=1):
    a = S.alpha[n]
    src = os.path.join(STG, n + '.png')
    if n == 'L3_dj' and os.path.exists(os.path.join(STG, 'dj_chrome.png')):
        src = os.path.join(STG, 'dj_chrome.png')
    rgba = cv2.imread(src, cv2.IMREAD_UNCHANGED)
    sizes[n] = save(os.path.join(OUT, n + '.webp'), rgba, 90)
    plate = cv2.imread(os.path.join(STG, 'plates', 'plate_behind_%s.png' % n))
    # the plate may only show where the layer's own core (alpha > .5) sits: that is exactly what parallax can uncover. A wider mask would
    # paint the generated plate over photo-accurate L0_rest pixels beside the people (grey ghosts at rest).
    m = cv2.erode((a > 0.5).astype(np.uint8) * 255, kern)
    m = cv2.GaussianBlur(m, (0, 0), 1.5)
    pa = np.dstack([plate, m])
    sizes['P_' + n] = save(os.path.join(OUT, 'P_' + n + '.webp'), pa, 88)
    layers.append(dict(layer=n, file='live/' + n + '.webp', plate='live/P_' + n + '.webp'))

meta = json.load(open(os.path.join(STG, 'layers.json')))
d = {l['layer']: l['depth_m'] for l in meta['layers']}
for l in layers:
    l['depth_m'] = d[l['layer']]
json.dump(dict(size=[W, H], base='live/L0_rest.webp', base_depth_m=d['L0_backdrop'], plate_dilate_px=DIL, layers=layers, bytes=sizes),
          open(os.path.join(OUT, 'live.json'), 'w'), indent=1)
print(sizes, 'total', sum(sizes.values()))
