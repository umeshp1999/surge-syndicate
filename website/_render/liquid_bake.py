"""Bake the liquid-metal logo inputs (task 73).

brand/liquid_{lockup,wordmark}.png : R+G = 16-bit height (rounded bevel), B = signed distance to the official
    letter edge (0.5 = edge, +-SDF_R texels). Cut from the official-vector renders (@4x PNG alpha, task 72).
brand/liquid_env.jpg : 1024x512 equirect chrome environment made from the stage clean plate
    (red haze + white beams) plus compact studio strips.
Run: python website/_render/liquid_bake.py
"""
import json
from pathlib import Path

import cv2
import numpy as np
from PIL import Image
from scipy import ndimage
from skimage.graph import MCP_Geometric

SITE = Path(__file__).resolve().parents[1]
BRAND = SITE / "assets" / "brand"
TEX_W = 1428            # texels across the artwork (2 per viewBox unit)
PAD = 64                # texels of empty margin (AA, glow, tilted side walls)
SDF_R = 16.0            # texel range of the stored signed distance
BEVEL = 46.0            # texel radius of the rounded edge


def bake(name, src):
    a = np.asarray(Image.open(BRAND / src))[..., 3].astype(np.float32) / 255.0
    k = TEX_W * 2 / a.shape[1]                      # distances are computed at 2x the texture, then averaged down
    hi = cv2.resize(a, None, fx=k, fy=k, interpolation=cv2.INTER_CUBIC)
    hi = np.pad(hi, PAD * 2)
    hi = hi[: hi.shape[0] // 2 * 2, : hi.shape[1] // 2 * 2]
    inside = (hi >= 0.5).astype(np.uint8)
    din = cv2.distanceTransform(inside, cv2.DIST_L2, cv2.DIST_MASK_PRECISE)
    dout = cv2.distanceTransform(1 - inside, cv2.DIST_L2, cv2.DIST_MASK_PRECISE)
    sd = np.where(inside > 0, din - 0.5, -(dout - 0.5)) / 2.0      # texture texels, + inside
    size = (hi.shape[1] // 2, hi.shape[0] // 2)
    ridge = cv2.resize(cv2.dilate(sd.astype(np.float32), np.ones((2, 2))), size, interpolation=cv2.INTER_NEAREST)
    sd = cv2.resize(sd, size, interpolation=cv2.INTER_AREA)
    sd = np.maximum(sd, np.minimum(ridge, 0.45))          # hairlines thinner than a texel must not average away

    d = np.clip(sd, 0, None)
    t = np.clip(d / BEVEL, 0, 1)
    h = np.sqrt(np.clip(1 - (1 - t) ** 2, 0, 1)) * 0.86 + 0.14 * np.clip(d / 70.0, 0, 1)   # round edge + a slow dome
    h = cv2.GaussianBlur(h.astype(np.float32), (0, 0), 6.0)          # no creases along the medial axis in the reflections
    q = np.clip(h * 65535.0 / 1.0, 0, 65535)
    # linear-filter safe packing: value = R + G/255, both channels interpolate linearly
    v = q / 65535.0 * 255.0
    r = np.floor(v)
    g = np.round((v - r) * 255.0)
    b = np.clip(128 + sd / SDF_R * 127.0, 0, 255).round()
    img = np.dstack([r, g, b]).astype(np.uint8)
    Image.fromarray(img, "RGB").save(BRAND / f"liquid_{name}.png", optimize=True)
    if name == "lockup":
        flow(b >= 128, BRAND / f"liquid_{name}_flow.png")
    H, W = sd.shape
    return {"w": W, "h": H, "pad": PAD, "sdfR": SDF_R, "artW": TEX_W}


def flow(ink, out):
    """Intro pour: geodesic distance from one foot of every piece of the lettering, 0..1 per piece. A level set of it is always one
    connected blob of metal that runs along the strokes, so the pour can never show floating fragments. Small pieces start late."""
    lab, n = ndimage.label(ink, np.ones((3, 3)))
    boxes = ndimage.find_objects(lab)
    sizes = [int((lab[sl] == i).sum()) for i, sl in enumerate(boxes, 1)]
    big = max(sizes)
    res = np.zeros(ink.shape, np.float32)
    for i, sl in enumerate(boxes, 1):
        m = lab[sl] == i
        ys, xs = np.nonzero(m)
        foot = np.flatnonzero(ys >= ys.max() - 2)
        j = foot[np.argsort(xs[foot])[len(foot) // 2]]                   # one single seed, at the lowest point
        d = MCP_Geometric(np.where(m, 1.0, np.inf)).find_costs([(ys[j], xs[j])])[0]
        yy, xx = np.mgrid[: m.shape[0], : m.shape[1]]
        e = np.hypot(yy - ys[j], xx - xs[j])
        d = np.where(d <= 1.09 * e, e, d)                              # straight runs use the true (round) distance, bends stay geodesic
        d = np.where(m, d, 0.0)
        w = ndimage.gaussian_filter(m.astype(np.float32), 4.0)
        d = np.where(m, ndimage.gaussian_filter(d.astype(np.float32), 4.0) / np.maximum(w, 1e-6), 0.0)      # round the fronts: the grid metric is octagonal
        d = d - float(d[m].min())
        d = d / max(float(d[m].max()), 1.0)
        start = 0.0 if sizes[i - 1] > 0.06 * big else 0.6
        res[sl][m] = start + (1 - start) * d[m]
    _, (iy, ix) = ndimage.distance_transform_edt(~ink, return_indices=True)   # outside the ink: the nearest ink value (soft edges read right)
    res = res[iy, ix]
    Image.fromarray((np.clip(res, 0, 1) * 255).round().astype(np.uint8), "L").save(out, optimize=True)


def env():
    """Chrome environment designed from the stage's lights: cool silver room, a dark horizon, ONE broad red floor band, compact white
    beam strips. No photo content: the plate's blotches turned into leopard spots on the letters."""
    W, H = 1024, 512
    u = (np.arange(W) + 0.5) / W                     # 0.5 = straight back at the viewer
    v = 1 - (np.arange(H) + 0.5) / H                 # 1 = up
    U, V = np.meshgrid(u, v)

    def band(centre, sig):
        return np.exp(-((V - centre) / sig) ** 2)

    def ramp(a, b):
        t = np.clip((V - a) / (b - a), 0, 1)
        return t * t * (3 - 2 * t)

    def strip(cu, cv_, su, sv, amp):
        du = (U - cu + 0.5) % 1.0 - 0.5
        return amp * np.exp(-(((du / su) ** 2 + ((V - cv_) / sv) ** 2) ** 2.0))

    silver = np.array([0.80, 0.88, 1.0], np.float32)
    # the red of the stage: the strongest reds of the photo's own light
    plate = np.asarray(Image.open(SITE / "assets" / "stage" / "live" / "L0_rest.webp").convert("RGB")).astype(np.float32) / 255.0
    hot = plate[(plate[..., 0] > 0.6) & (plate[..., 1] < 0.3)]
    red = np.clip(np.median(hot, axis=0) * np.array([1.05, 0.8, 0.8]), 0, 1)

    sky = ramp(0.46, 0.62) * (1 - 0.35 * ramp(0.86, 1.0))
    c = silver * (0.10 + 0.52 * sky)[..., None]                                       # cool silver room, darker floor
    c *= (1 - 0.6 * band(0.455, 0.03))[..., None]                                     # hard dark horizon = chrome contrast
    swell = 0.9 + 0.1 * np.cos((U - 0.5) * 2 * np.pi)
    c += red * (band(0.33, 0.07) * 0.62 * swell)[..., None]                           # ONE broad red floor band, continuous
    c += red * (band(0.19, 0.05) * 0.16)[..., None]
    for cu, cv_, su, sv, amp in [(0.50, 0.73, 0.16, 0.028, 1.15), (0.36, 0.68, 0.012, 0.17, 1.0), (0.64, 0.70, 0.016, 0.18, 0.95),
                                 (0.18, 0.64, 0.02, 0.12, 0.8), (0.83, 0.63, 0.014, 0.13, 0.75), (0.02, 0.70, 0.05, 0.05, 0.7)]:
        c += silver * strip(cu, cv_, su, sv, amp)[..., None]                          # the moving heads: thin white strips
    c += np.array([0.18, 0.36, 1.0], np.float32) * strip(0.10, 0.55, 0.035, 0.18, 0.5)[..., None]   # blue key, lighting only
    c = 1 - np.exp(-c * 1.35)                                                          # soft shoulder, never a hard clip
    Image.fromarray((np.clip(c, 0, 1) * 255).round().astype(np.uint8)).save(BRAND / "liquid_env.jpg", quality=92)


if __name__ == "__main__":
    meta = {"lockup": bake("lockup", "surge-lockup@4x.png"), "wordmark": bake("wordmark", "surge-wordmark@4x.png")}
    env()
    (BRAND / "liquid_meta.json").write_text(json.dumps(meta))
    print(json.dumps(meta))
    for f in ("liquid_lockup.png", "liquid_wordmark.png", "liquid_env.jpg"):
        print(f, (BRAND / f).stat().st_size)
