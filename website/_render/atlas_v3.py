# Tank v2 atlas: true-black jersey, neutral silver plastisol, knit normal, rib collar strip, double-needle hem stitch,
# shoulder + neck top-stitch. Same pattern UV space as sew_tank_v2.py / atlas.py (see atlas.py header).
# python atlas_v2.py <out_dir with ao.png from build_tank_v2.py>  -> writes assets/3d/tank_thorn_{color,orm,normal}.webp (2048)
import sys, os, math, numpy as np
from PIL import Image, ImageFilter, ImageDraw
R = os.path.dirname(os.path.abspath(__file__)); A = os.path.join(R, '..', 'assets')
OUTD = os.path.abspath(sys.argv[1]) if len(sys.argv) > 1 else os.path.join(R, 'tank_v2')
S = 4096; FINAL = 2048
PXU = S * 0.5 / 0.72; PXV = S / 0.80
FABRIC = (11, 11, 12)          # #0b0b0c true black
INK = (208, 208, 208)          # neutral silver (v1 was 206,208,212 = lavender cast)
PRINTS = [('print-silver-hd.png', 'front', 0.0, -0.085, 0.50), ('print-eye-side.png', 'back', 0.165, -0.07, 0.235)]   # unchanged: #35 re-registers
sys.path.insert(0, R)
from tank_pattern_v3 import NW, SHX, SHZ, FRONT_DROP, BACK_DROP, neck_curve
OUTD = os.path.abspath(sys.argv[1]) if len(sys.argv) > 1 else os.path.join(R, 'tank_v3')

def uv_px(x, z, side):
    u = (x + 0.36) / 0.72 * 0.5 if side == 'front' else 0.5 + (1 - (x + 0.36) / 0.72) * 0.5
    return u * S, (1 - (z + 0.74) / 0.80) * S

def place(mask, img, side, cx, top, w):
    a = img.split()[3]; h = w * img.height / img.width
    W, H = max(1, int(w * PXU)), max(1, int(h * PXV)); a = a.resize((W, H), Image.LANCZOS)
    u0 = (cx - w / 2 + 0.36) / 0.72 * 0.5 + (0.5 if side == 'back' else 0)
    m = Image.new('L', (S, S), 0); m.paste(a, (int(u0 * S), int((1 - (top + 0.74) / 0.80) * S)))
    mask[:] = np.maximum(mask, np.array(m, np.float32) / 255)
mask = np.zeros((S, S), np.float32)
for fn, side, cx, top, w in PRINTS: place(mask, Image.open(os.path.join(A, fn)).convert('RGBA'), side, cx, top, w)
mask = np.array(Image.fromarray((mask * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(S / 4096 * 0.8)), np.float32) / 255
rng = np.random.default_rng(3); grain = rng.normal(0, 1, (S // 4, S // 4)).astype(np.float32)
grain = np.array(Image.fromarray(((grain * 18) + 128).clip(0, 255).astype(np.uint8)).resize((S, S), Image.BILINEAR), np.float32) / 255 - 0.5

# ---- stitch layer: dashed top-stitch lines drawn at atlas scale ----
stitch = Image.new('L', (S, S), 0); dr = ImageDraw.Draw(stitch)
def dashed(pts, period=7.0, on=4.6, width=3):
    d = 0.0
    for (x0, y0), (x1, y1) in zip(pts[:-1], pts[1:]):
        L = math.hypot(x1 - x0, y1 - y0)
        if L == 0: continue
        t = 0.0
        while t < L:
            ph = (d + t) % period
            if ph < on:
                e = min(L, t + (on - ph)); dr.line([(x0 + (x1 - x0) * t / L, y0 + (y1 - y0) * t / L), (x0 + (x1 - x0) * e / L, y0 + (y1 - y0) * e / L)], fill=255, width=width)
            t += ((period - ph) if ph >= on else (on - ph)) + 1e-4   # +eps: float rounding otherwise stalls t forever
        d += L
for side in ('front', 'back'):
    for dz in (0.022, 0.029):                 # double needle, 7 mm apart, on the folded hem
        z = -0.72 + dz
        dashed([uv_px(-0.31, z, side), uv_px(0.31, z, side)])
    for sgn in (1, -1):                       # shoulder top-stitch 7 mm below the seam
        dashed([uv_px(sgn * (NW + 0.004), -0.008, side), uv_px(sgn * (SHX - 0.004), SHZ - 0.008, side)])
    pts = neck_curve(FRONT_DROP if side == 'front' else BACK_DROP, 40, True)   # neck top-stitch where the rib joins, 8 mm below the edge
    for sgn in (1, -1): dashed([uv_px(sgn * x, z - 0.009, side) for x, z in pts])
stitch = np.array(stitch.filter(ImageFilter.GaussianBlur(0.8)), np.float32) / 255

yy, xx = np.mgrid[0:S, 0:S].astype(np.float32)
# ---- rib collar strip (atlas v .905-.995, ridges run across the band, repeat along u) ----
vtop = 1 - 0.995; vbot = 1 - 0.905
rib_m = ((yy >= vtop * S) & (yy <= vbot * S)).astype(np.float32)
ridge = 0.5 + 0.5 * np.cos(xx * (2 * np.pi * 190 / S))        # 190 ridges around ~0.55 m of neck: ~2.9 mm pitch 1x1 rib
rib_h = (ridge ** 1.4) * rib_m
# ---- hem fold: raised band 0..3.5 cm above the cut edge ----
hem_v0, hem_v1 = (-0.72 + 0.74) / 0.8, (-0.685 + 0.74) / 0.8
hem_m = ((yy >= (1 - hem_v1) * S) & (yy <= (1 - hem_v0) * S)).astype(np.float32)
hem_m = np.array(Image.fromarray((hem_m * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(S / 4096 * 3)), np.float32) / 255
knit = 0.5 + 0.5 * np.sin(xx * (2 * np.pi / (S / 4096 * 3.2))) * (0.6 + 0.4 * np.sin(yy * (2 * np.pi / (S / 4096 * 4.4))))

fab = np.array(FABRIC, np.float32); ink = np.array(INK, np.float32); thread = np.array((26, 26, 27), np.float32)
col = fab[None, None] * (1 + grain[..., None] * 0.25) * (1 - mask[..., None]) + ink[None, None] * (1 + grain[..., None] * 0.18) * mask[..., None]
col = col * (1 - stitch[..., None] * 0.9) + thread[None, None] * stitch[..., None] * 0.9
col = np.where(rib_m[..., None] > 0, fab[None, None] * 0.85 * (0.75 + 0.25 * ridge[..., None]), col)   # rib dyed same black, slightly deeper in the valleys
# v3: plastisol is a satin, mostly dielectric ink: high roughness + low metal so the blue/red rim lights don't mirror
# into it (v2 .38 rough / .55 metal turned the print blue-violet on the left and red on the right in the browser).
rough = 0.93 - mask * 0.33 + grain * 0.06; rough = np.where(rib_m > 0, 0.97, rough)
metal = mask * 0.18
hg = np.array(Image.fromarray((mask * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(S / 4096 * 1.6)), np.float32) / 255
hgt = hg * 3.0 + knit * 0.12 * (1 - mask) * (1 - rib_m) + grain * 0.15 + hem_m * 0.5 - stitch * 0.9 + rib_h * 1.4
gy, gx = np.gradient(hgt); nx, ny = -gx * 2.2, gy * 2.2; nz = np.ones_like(nx); ln = np.sqrt(nx * nx + ny * ny + nz * nz)
nrm = np.dstack([nx / ln, ny / ln, nz / ln]) * 0.5 + 0.5

ao = np.array(Image.open(os.path.join(OUTD, 'ao.png')).convert('L').resize((S, S), Image.BILINEAR), np.float32) / 255
ao = np.clip(0.25 + 0.75 * ao, 0, 1)
orm = np.dstack([ao, rough.clip(0, 1), metal])
def save(arr, name, q):
    im = Image.fromarray((arr * 255 if arr.max() <= 1.001 else arr).clip(0, 255).astype(np.uint8)).resize((FINAL, FINAL), Image.LANCZOS)
    p = os.path.join(A, '3d', name); im.save(p, 'WEBP', quality=q, method=6); print(name, os.path.getsize(p))
    return im
save(col / 255, 'tank_thorn_color.webp', 86); save(orm, 'tank_thorn_orm.webp', 80); save(nrm, 'tank_thorn_normal.webp', 90)
Image.fromarray((stitch * 255).astype(np.uint8)).resize((1024, 1024)).save(os.path.join(OUTD, 'stitch_mask.png'))
print('ATLAS v2 done')
