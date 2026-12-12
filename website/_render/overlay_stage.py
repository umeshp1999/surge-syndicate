# Overlay proof for task 53: render vs photo.  python overlay_stage.py <outdir>   (system python: numpy, cv2)
# Writes overlay_50.png, sidebyside.png, edges_overlay.png and alignment.json (LED-bar centroid error render-vs-photo).
import sys, json, os
import numpy as np, cv2
import stage_cam as sc

out = sys.argv[1]
os.makedirs(out, exist_ok=True)
photo = cv2.imread(os.path.join('..', '..', 'reference', 'stage_hero_ref.jpg'))
ren = cv2.imread(os.path.join('out', 'stage', 'stage_cycles.png'))
assert photo.shape[:2] == ren.shape[:2] == (900, 1600), (photo.shape, ren.shape)
cv2.imwrite(os.path.join(out, 'overlay_50.png'), cv2.addWeighted(photo, 0.5, ren, 0.5, 0))
cv2.imwrite(os.path.join(out, 'sidebyside.png'), cv2.resize(np.hstack([photo, ren]), (1600, 450)))

# edge overlay: photo edges (cyan) on top of render, render edges (yellow) on photo darkened
def edges(im):
    g = cv2.cvtColor(im, cv2.COLOR_BGR2GRAY); g = cv2.createCLAHE(3.0, (8, 8)).apply(g)
    return cv2.Canny(cv2.GaussianBlur(g, (0, 0), 1.6), 40, 110)
ep, er = edges(photo), edges(ren)
vis = (photo * 0.35).astype(np.uint8)
vis[er > 0] = (0, 255, 255)            # render edges = yellow
vis[(ep > 0) & (er == 0)] = (255, 200, 0)   # photo edges = cyan-ish
cv2.imwrite(os.path.join(out, 'edges_overlay.png'), vis)

def centroid(im, c, half=(55, 34)):
    x, y = int(c[0]), int(c[1]); x0, x1, y0, y1 = x - half[0], x + half[0], y - half[1], y + half[1]
    w = im[y0:y1, x0:x1].astype(float); r, g, b = w[..., 2], w[..., 1], w[..., 0]
    m = (r > 190) & (r - b > 90)
    if m.sum() < 30: return None
    ys, xs = np.nonzero(m)
    return (xs.mean() + x0, ys.mean() + y0, int(m.sum()))

res = {}
for i, c in sc.STAGE_PIXELS['bars'].items():
    p, r = centroid(photo, c), centroid(ren, c)
    res[f'ledbar_{i}'] = dict(target=c, photo=p and [round(v, 1) for v in p[:2]], render=r and [round(v, 1) for v in r[:2]],
                              err_px=None if not (p and r) else round(float(np.hypot(p[0] - r[0], p[1] - r[1])), 1))
# truss bottom-chord line: lowest bright horizontal red run per column band, photo vs render
def chord_y(im, x):
    col = im[0:200, x - 6:x + 6].astype(float).mean(axis=1); sc_ = col[:, 2] - 0.5 * col[:, 1] - 0.5 * col[:, 0]
    sc_[:30] = 0
    ys = np.arange(len(sc_)); m = sc_ > 0.6 * sc_.max()
    return float(ys[m].max()) if m.any() else None
res['truss_chord_y'] = {str(x): dict(photo=chord_y(photo, x), render=chord_y(ren, x)) for x in (150, 450, 800, 1150, 1450)}
json.dump(res, open(os.path.join(out, 'alignment.json'), 'w'), indent=1)
print(json.dumps(res, indent=1))
