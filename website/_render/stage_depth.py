"""Task 71: Depth Anything V2 Small (Apache-2.0) on the whole stage photo -> an edge-aware depth grid for the depth mesh.
python stage_depth.py <photo.png> <out_dir>
Writes: depth_raw.npy (DA output, 1600x900 float), depth_guided.npy, depth_fit.json (disparity -> metres fit against the
layer depths of task 56), depth_preview.png.
"""
import sys, os, json
import numpy as np, cv2, torch
from PIL import Image
from transformers import AutoImageProcessor, AutoModelForDepthEstimation

S = r"C:/Users/User/Desktop/surge/"
photo_path, out_dir = sys.argv[1], sys.argv[2]
os.makedirs(out_dir, exist_ok=True)
img = Image.open(photo_path).convert("RGB")
W, H = img.size

repo = "depth-anything/Depth-Anything-V2-Small-hf"
proc = AutoImageProcessor.from_pretrained(repo)
model = AutoModelForDepthEstimation.from_pretrained(repo).eval()
dev = "cuda" if torch.cuda.is_available() else "cpu"
model.to(dev)
print("device", dev)

def run(w, h):
    inp = img.resize((w, h), Image.LANCZOS)
    x = proc(images=inp, return_tensors="pt", do_resize=False, size={"height": h, "width": w})
    with torch.no_grad():
        d = model(pixel_values=x["pixel_values"].to(dev)).predicted_depth
    d = torch.nn.functional.interpolate(d[:, None], size=(H, W), mode="bicubic", align_corners=False)[0, 0]
    return d.float().cpu().numpy()

# two scales, averaged in disparity: 1036x588 (fine detail) and 518x294 (global order); both multiples of 14
d1 = run(1036, 588); d2 = run(518, 294)
def norm(d): lo, hi = np.percentile(d, [0.5, 99.5]); return np.clip((d - lo) / (hi - lo), 0, 1)
disp = 0.65 * norm(d1) + 0.35 * norm(d2)
np.save(out_dir + "/depth_raw.npy", disp.astype(np.float32))

# ---- edge-aware smoothing: guided filter (He et al.) with the photo as guide; box filters only
def box(a, r): return cv2.boxFilter(a, -1, (2 * r + 1, 2 * r + 1), normalize=True, borderType=cv2.BORDER_REFLECT)
def guided(p, I, r, eps):
    mI, mp = box(I, r), box(p, r)
    cov = box(I * p, r) - mI * mp; var = box(I * I, r) - mI * mI
    a = cov / (var + eps); b = mp - a * mI
    return box(a, r) * I + box(b, r)
guide = cv2.cvtColor(np.array(img), cv2.COLOR_RGB2GRAY).astype(np.float32) / 255
# the photo is dark red: stretch the guide so its edges count
guide = np.clip(guide * 2.2, 0, 1)
g = disp.copy()
g = guided(g, guide, 8, 4e-3)
g = guided(g, guide, 3, 1e-3)
g = np.clip(g, 0, 1)
np.save(out_dir + "/depth_guided.npy", g.astype(np.float32))

# ---- disparity -> metres: fit 1/z = a + b*disp against the layer depths (task 56 live.json)
live = json.load(open(S + "website/assets/stage/live/live.json"))
rows = []
cover = np.zeros((H, W), bool)
for L in live["layers"]:
    a = np.array(Image.open(S + "website/assets/stage/%s.png" % L["layer"]).convert("RGBA"))[..., 3] > 200
    a = cv2.erode(a.astype(np.uint8), np.ones((5, 5), np.uint8)) > 0
    if a.sum() < 500: continue
    cover |= a
    rows.append((L["layer"], L["depth_m"], float(np.median(g[a])), int(a.sum())))
base = ~cv2.dilate(cover.astype(np.uint8), np.ones((9, 9), np.uint8)).astype(bool)
rows.append(("L0_rest", live["base_depth_m"], float(np.median(g[base])), int(base.sum())))
for r in rows: print(r)
z = np.array([r[1] for r in rows]); dm = np.array([r[2] for r in rows]); w = np.sqrt([r[3] for r in rows])
A = np.vstack([np.ones_like(dm), dm]).T
coef = np.linalg.lstsq(A * w[:, None], (1 / z) * w, rcond=None)[0]
pred = 1 / (A @ coef)
print("fit 1/z = %.5f + %.5f*d" % tuple(coef), "pred", np.round(pred, 2), "true", z)
json.dump(dict(coef=[float(coef[0]), float(coef[1])], layers=[dict(layer=r[0], depth_m=r[1], median_disp=r[2], px=r[3], fit_m=float(p)) for r, p in zip(rows, pred)]),
          open(out_dir + "/depth_fit.json", "w"), indent=1)
pv = (np.clip(g, 0, 1) * 255).astype(np.uint8)
cv2.imwrite(out_dir + "/depth_preview.png", cv2.applyColorMap(pv, cv2.COLORMAP_TURBO))
cv2.imwrite(out_dir + "/depth_raw_preview.png", (disp * 255).astype(np.uint8))
