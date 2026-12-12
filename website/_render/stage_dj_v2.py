"""Task 71: chrome DJ v2 on the whole photo.
 - the approved chrome head (task 55 v5, website/assets/stage/dj_chrome.png) scaled 12% smaller about the chin (it was too big for his skull),
   the vacated ring rebuilt from the smoke, silver highlights lifted so it reads as polished chrome, not a dark red balloon;
 - the official SURGE wordmark (task 72) printed on the tank top: warped to the folds, multiplied in silver ink.
Output: website/assets/stage/photo_dj.png (full 1600x900 RGB, the live scene's photo) + dj_chrome_v2.png (RGBA head+print layer, for reference).
python stage_dj_v2.py [scale=0.88] [lift=1.0]
"""
import sys, json, os
import numpy as np, cv2
S = r"C:/Users/User/Desktop/surge/"
SCALE = float(sys.argv[1]) if len(sys.argv) > 1 else 0.88
LIFT = float(sys.argv[2]) if len(sys.argv) > 2 else 1.0
OUT = sys.argv[3] if len(sys.argv) > 3 else S + "website/assets/stage/photo_dj.png"

ref = cv2.imread(S + "reference/stage_hero_ref.jpg").astype(np.float32) / 255
L3 = cv2.imread(S + "website/assets/stage/dj_chrome.png", cv2.IMREAD_UNCHANGED).astype(np.float32) / 255
H, W = ref.shape[:2]
a3 = L3[..., 3:4]
after = ref * (1 - a3) + L3[..., :3] * a3                    # photo + task-55 chrome DJ layer (what the old cards showed)

# ---- head silhouette (task 55 v5 polygon, 960x740 crop coords -> full photo px: origin 560,270, scale .5)
head_e = np.array([(540, 178), (570, 185), (590, 215), (597, 250), (590, 290), (575, 315), (555, 328), (535, 330), (515, 322),
                   (500, 300), (489, 265), (487, 235), (500, 200), (520, 183)], np.float32)
poly = head_e * 0.5 + np.array([560, 270], np.float32)
SS = 4
x0, y0, x1, y1 = 770, 330, 900, 460
cw, ch = x1 - x0, y1 - y0
def mask_of(pl, grow):
    m = np.zeros((ch * SS, cw * SS), np.uint8)
    cv2.fillPoly(m, [((pl - [x0, y0]) * SS).astype(np.int32)], 255)
    m = cv2.GaussianBlur(m.astype(np.float32) / 255, (0, 0), SS * 1.6)          # round off the traced corners
    m = (np.clip((m - 0.45) / 0.10, 0, 1) * 255).astype(np.uint8)
    if grow: k = int(round(grow * SS)) * 2 + 1; m = cv2.dilate(m, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (k, k)))
    m = cv2.GaussianBlur(m, (0, 0), SS * 0.45)
    return cv2.resize(m, (cw, ch), interpolation=cv2.INTER_AREA).astype(np.float32) / 255
old = np.zeros((H, W), np.float32); old[y0:y1, x0:x1] = mask_of(poly, 1.5)
old_wide = np.zeros((H, W), np.float32); old_wide[y0:y1, x0:x1] = mask_of(poly, 5.0)
chin = np.array([poly[:, 0][np.argsort(poly[:, 1])[-3:]].mean(), poly[:, 1].max()], np.float32)   # bottom of the jaw: the anchor
print("chin anchor", chin, "poly bbox", poly.min(0), poly.max(0))

# ---- scale the head about the chin
M = np.float32([[SCALE, 0, chin[0] * (1 - SCALE)], [0, SCALE, chin[1] * (1 - SCALE)]])
head_rgb = np.where(old[..., None] > 0.02, after, 0).astype(np.float32)          # premultiplied by the mask below
hp = after * old[..., None]
hp_s = cv2.warpAffine(hp, M, (W, H), flags=cv2.INTER_AREA if SCALE < 1 else cv2.INTER_CUBIC, borderMode=cv2.BORDER_CONSTANT)
ha_s = cv2.warpAffine(old, M, (W, H), flags=cv2.INTER_AREA, borderMode=cv2.BORDER_CONSTANT)
tex = hp_s / np.maximum(ha_s[..., None], 1e-3)

# ---- rebuild the vacated ring from the smoke: inpaint the wide old silhouette (above the chin) from the original photo's surroundings
ring = (old_wide > 0.05).astype(np.uint8) * 255
ring[int(chin[1] - 3):, :] = 0
base8 = (after * 255).astype(np.uint8)
inp = cv2.inpaint(base8, ring, 6, cv2.INPAINT_TELEA).astype(np.float32) / 255
inp = 0.5 * inp + 0.5 * cv2.GaussianBlur(inp, (0, 0), 1.6)
reg = ref[300:360, 1000:1060]; sig = float((reg - cv2.GaussianBlur(reg, (0, 0), 2.0)).std())
rng = np.random.default_rng(71)
gr = cv2.GaussianBlur(rng.normal(0, sig, (H, W)).astype(np.float32), (0, 0), 0.6) * 0.9
inp = np.clip(inp + gr[..., None] * 0.28, 0, 1)
rw = cv2.GaussianBlur(ring.astype(np.float32) / 255, (0, 0), 1.2)[..., None]
out = after * (1 - rw) + inp * rw

# ---- silver lift on the chrome (applies to the head texture only)
L = tex.mean(axis=2, keepdims=True)
hi = np.clip((L - 0.28) / 0.5, 0, 1); hi = hi * hi * (3 - 2 * hi)
silver = np.array([0.98, 0.96, 0.96], np.float32)[None, None, :]                  # BGR: slightly cool-white
t2 = tex ** (1.0 + 0.10 * LIFT)                                                    # deeper blacks between the strips
t2 = t2 + hi * silver * (0.50 * LIFT)                                              # brighter, whiter strips
# a thin cool rim on the lit side so the form separates from the red smoke
yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
t2 = np.clip(t2, 0, 1)
a_head = np.clip(ha_s, 0, 1)[..., None]
# soft contact shadow under the jaw
down = cv2.GaussianBlur(np.roll(ha_s, 2, axis=0), (0, 0), 1.4)
sh = np.clip(down - ha_s, 0, 1) * (yy > chin[1] - 14)
out = out * (1 - 0.55 * sh[..., None])
out = out * (1 - a_head) + t2 * a_head
head_a = a_head[..., 0]

# ---- SURGE wordmark printed on the tank (official logo, task 72); warped to the folds, multiplied, silver ink
wm = cv2.imread(S + "website/assets/brand/surge-wordmark-white@4x.png", cv2.IMREAD_UNCHANGED).astype(np.float32) / 255
pr = wm[..., 3] if wm.ndim == 3 and wm.shape[2] == 4 else wm.mean(axis=2)
ys, xs = np.where(pr > 0.2); pr = pr[ys.min():ys.max() + 1, xs.min():xs.max() + 1]
print("wordmark", pr.shape)
PX0, PY0, PW, PH = 818, 452, 44, 62                 # chest panel right of the phone stand (front is the viewer side): x0 y0 w h
canvas = np.zeros((int(PH * 10), int(PW * 10)), np.float32)
tw = int(canvas.shape[1] * 0.80); th = int(tw * pr.shape[0] / pr.shape[1])
w_img = cv2.resize(pr, (tw, th), interpolation=cv2.INTER_AREA)
cy0 = int(canvas.shape[0] * 0.20); cx0 = (canvas.shape[1] - tw) // 2
canvas[cy0:cy0 + th, cx0:cx0 + tw] = w_img
Yg, Xg = np.mgrid[0:H, 0:W].astype(np.float32)
CX = PX0 + PW / 2
xn = (Xg - CX) / (PW / 2); yn = (Yg - PY0) / PH
gray = ref.mean(axis=2); gs = cv2.GaussianBlur(gray, (0, 0), 3.0)
gx = cv2.Sobel(gs, cv2.CV_32F, 1, 0, ksize=3); gy = cv2.Sobel(gs, cv2.CV_32F, 0, 1, ksize=3)
kc = 0.85
u = np.arcsin(np.clip(xn * kc, -1, 1)) / np.arcsin(kc)
fold = np.sin(Yg * 0.21 + Xg * 0.05) * 0.012 + np.sin(Xg * 0.17) * 0.01
u = u + fold + gx * 0.9
v = yn + 0.02 * np.sin(xn * 2.0) + fold * 0.6 + gy * 0.9
mapx = ((u + 1) / 2 * (canvas.shape[1] - 1)).astype(np.float32); mapy = (v * (canvas.shape[0] - 1)).astype(np.float32)
warp = cv2.remap(canvas, mapx, mapy, cv2.INTER_AREA, borderMode=cv2.BORDER_CONSTANT, borderValue=0)
warp = cv2.GaussianBlur(warp, (0, 0), 0.55)
mx = ref.max(axis=2); dark = 1 - np.clip((cv2.GaussianBlur(mx, (0, 0), 0.8) - 0.42) / 0.2, 0, 1)      # only on the dark cloth
dev = np.zeros_like(dark); cv2.rectangle(dev, (776, 452), (822, 505), 1.0, -1); dev = cv2.GaussianBlur(dev, (0, 0), 1.2)   # not on the phone stand
tank = np.zeros_like(dark); cv2.fillPoly(tank, [np.array([[806, 446], [858, 445], [856, 512], [800, 512], [798, 466]], np.int32)], 1.0); tank = cv2.GaussianBlur(tank, (0, 0), 1.0)
rg = np.random.default_rng(7)
breakup = np.clip(1 - 0.35 * (cv2.GaussianBlur(rg.random((H, W)).astype(np.float32), (0, 0), 0.7) > 0.62) * 0.9 - 0.12 * rg.random((H, W)).astype(np.float32), 0.45, 1)
pm = warp * dark * (1 - dev) * tank * breakup
light = cv2.GaussianBlur(ref, (0, 0), 6)
detail = cv2.GaussianBlur(gray, (0, 0), 1.2) - cv2.GaussianBlur(gray, (0, 0), 7.0)
shade = np.clip(1.15 + detail * 5.0, 0.6, 1.45)[..., None]
ink = np.clip(np.stack([0.36 + 1.1 * light[..., 0], 0.40 + 1.3 * light[..., 1], 0.52 + 1.6 * light[..., 2]], -1) * shade, 0, 0.95)
ink = ink * 0.78                                    # screen-printed ink on black cotton: matte, not a sticker
op = 0.82
out = out * (1 - pm[..., None] * op) + (out * 0.35 + ink * 0.65) * (pm[..., None] * op)

res = np.clip(out, 0, 1)
cv2.imwrite(OUT, (res * 255 + 0.5).astype(np.uint8))
# head+print layer for reference
lay = np.dstack([res, np.clip(np.maximum(head_a, pm), 0, 1)])
cv2.imwrite(OUT.replace("photo_dj", "dj_chrome_v2"), (lay * 255 + 0.5).astype(np.uint8))
json.dump(dict(scale=SCALE, lift=LIFT, chin=[float(chin[0]), float(chin[1])], head_px=int((head_a > 0.5).sum()), print_px=int((pm > 0.3).sum()),
               old_head_px=int((old > 0.5).sum()), wordmark_src=list(pr.shape), grain_sigma=sig), open(OUT + ".json", "w"), indent=1)
print("ok head px", int((head_a > 0.5).sum()), "old", int((old > 0.5).sum()), "print px", int((pm > 0.3).sum()))
