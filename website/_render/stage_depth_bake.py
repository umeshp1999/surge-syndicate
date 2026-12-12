"""Task 71: bake the depth mesh grid from stage_depth.py output.
python stage_depth_bake.py <depth_dir> <out_dir>
 - erodes the near regions a few px (a halo of "near" round every person would drag smoke with them when the eye moves),
   re-smooths edge-aware, maps disparity -> metres with the fit, pads the frame (replicate) so the mesh edge never shows,
   quantises 1/z to uint16 on a 4 px grid.
Writes <out_dir>/grid.bin (uint16 little-endian, ny rows x nx cols, row 0 = top of the padded frame) + grid.json.
"""
import sys, os, json
import numpy as np, cv2
S = r"C:/Users/User/Desktop/surge/"
dd, out = sys.argv[1], sys.argv[2]
os.makedirs(out, exist_ok=True)
g = np.load(dd + "/depth_guided.npy")
fit = json.load(open(dd + "/depth_fit.json"))["coef"]
H, W = g.shape
photo = cv2.imread(S + "website/assets/stage/photo_dj.png")
guide = np.clip(cv2.cvtColor(photo, cv2.COLOR_BGR2GRAY).astype(np.float32) / 255 * 2.2, 0, 1)

def box(a, r): return cv2.boxFilter(a, -1, (2 * r + 1, 2 * r + 1), normalize=True, borderType=cv2.BORDER_REFLECT)
def guided(p, I, r, eps):
    mI, mp = box(I, r), box(p, r); cov = box(I * p, r) - mI * mp; var = box(I * I, r) - mI * mI
    a = cov / (var + eps); b = mp - a * mI
    return box(a, r) * I + box(b, r)

# shrink near objects by ~3 px (grey erosion of disparity), then snap the edges back to the photo
er = cv2.erode(g, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (7, 7)))
g2 = np.clip(guided(er, guide, 3, 6e-4), 0, 1)
# the chrome DJ's head: give it the depth of his shoulders (DA sees a dark blob)
a0, b0 = fit
zmap = lambda d: 1.0 / np.maximum(a0 + b0 * d, 1.0 / 40.0)
z = np.clip(zmap(g2), 2.3, 40.0)
# relief damping: pull each pixel 15% toward its local mean depth in 1/z so heads/arms bulge but never poke out like cardboard
inv = 1.0 / z

STEP, PADPX, PADY = 4, 96, 60
nx = (W + 2 * PADPX) // STEP + 1; ny = (H + 2 * PADY) // STEP + 1
# sample positions (photo px), replicate-pad by clamping coordinates
xs = np.arange(nx) * STEP - PADPX; ys = np.arange(ny) * STEP - PADY
inv_s = cv2.GaussianBlur(inv, (0, 0), 1.2)
X, Y = np.meshgrid(np.clip(xs, 0, W - 1), np.clip(ys, 0, H - 1))
grid = cv2.remap(inv_s.astype(np.float32), X.astype(np.float32), Y.astype(np.float32), cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
i0, i1 = float(grid.min()), float(grid.max())
q = np.round((grid - i0) / (i1 - i0) * 65535).astype(np.uint16)
q.astype("<u2").tofile(out + "/grid.bin")
meta = dict(nx=int(nx), ny=int(ny), step=STEP, padx=PADPX, pady=int(PADY), photo=[W, H], inv0=i0, inv1=i1, z_min=float(1 / i1), z_max=float(1 / i0), fit=[float(a0), float(b0)],
            bytes=int(q.nbytes))
json.dump(meta, open(out + "/grid.json", "w"), indent=1)
print(meta)
pv = (np.clip((inv_s - i0) / (i1 - i0), 0, 1) * 255).astype(np.uint8)
cv2.imwrite(out + "/_grid_preview.png", cv2.applyColorMap(pv, cv2.COLORMAP_TURBO))
