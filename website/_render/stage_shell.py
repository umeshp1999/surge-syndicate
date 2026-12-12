"""Task 71: delivery textures for the whole-photo depth mesh.
python stage_shell.py [depth_dir]
 - assets/stage/mesh/photo.webp : the photo with the chrome DJ composite (photo_dj.png), q92, what the mesh shows
 - assets/stage/mesh/shell.webp : the people-free background BEHIND the mesh. The old per-layer plates cannot be stacked (each plate still holds the
                                  people behind it: stacking them ghosts silhouettes), so the shell is a depth-weighted push-pull fill of the photo: only
                                  FAR pixels (z > ~11 m: smoke, truss, LED bars, back wall) contribute, blurred at 3 scales so every hole is filled from
                                  the surrounding smoke. Disocclusion / stretched triangles at depth edges show this instead of a smear.
 - assets/stage/mesh/mesh.json  : sizes
"""
import os, sys, json
import numpy as np, cv2
from PIL import Image

S = r"C:/Users/User/Desktop/surge/website/assets/stage/"
DD = sys.argv[1] if len(sys.argv) > 1 else r"C:/Users/User/Desktop/surge/_swarm/task-71/depth1"
OUT = S + "mesh/"
os.makedirs(OUT, exist_ok=True)
photo = Image.open(S + "photo_dj.png").convert("RGB")
photo.save(OUT + "photo.webp", quality=92, method=6)

fit = json.load(open(DD + "/depth_fit.json"))["coef"]
g = np.load(DD + "/depth_guided.npy")
z = 1.0 / np.maximum(fit[0] + fit[1] * g, 1 / 40.0)
w = np.clip((z - 9.0) / 4.0, 0, 1).astype(np.float32)           # 0 below 9 m, 1 above 13 m
w = cv2.erode(w, np.ones((9, 9), np.uint8))                     # keep person edge halos out of the sources
img = np.asarray(photo).astype(np.float32)
out = np.zeros_like(img); acc = np.zeros(w.shape, np.float32)
for sig in (5, 16, 48):                                          # fine fill first, wider only where the finer one had no support
    num = cv2.GaussianBlur(img * w[..., None], (0, 0), sig); den = cv2.GaussianBlur(w, (0, 0), sig)
    ok = np.clip(den / 0.25, 0, 1) * (1 - acc)
    out += (num / np.maximum(den, 1e-4)[..., None]) * ok[..., None]; acc += ok
# anything still unfilled: very wide
num = cv2.GaussianBlur(img * w[..., None], (0, 0), 140); den = cv2.GaussianBlur(w, (0, 0), 140)
out += (num / np.maximum(den, 1e-4)[..., None]) * (1 - acc)[..., None]
# where the photo itself is far background keep it exactly (the shell is only ever seen through gaps, but keep it honest)
keep = cv2.GaussianBlur((w > 0.99).astype(np.float32), (0, 0), 2)[..., None]
shell = np.clip(out * (1 - keep) + img * keep, 0, 255).astype(np.uint8)
Image.fromarray(shell).save(OUT + "shell.webp", quality=88, method=6)
meta = dict(photo_bytes=os.path.getsize(OUT + "photo.webp"), shell_bytes=os.path.getsize(OUT + "shell.webp"), size=list(photo.size))
json.dump(meta, open(OUT + "mesh.json", "w"), indent=1)
print(meta)
