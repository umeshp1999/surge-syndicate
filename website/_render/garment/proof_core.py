"""Measurements behind the proof (no bpy): chest logo vs the client's official logo, and silhouette contrast."""
import os
import numpy as np
from PIL import Image
from scipy import ndimage

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', '..')
OFFICIAL = os.path.join(ROOT, 'reference', 'brand', 'surge_logo_client_OFFICIAL.jpg')
PAGE_BG = (8, 8, 10)


def official_wordmark():
    """'surge' (without 'Syndicate', which starts at y 588) cut from the client's JPEG, 50 % threshold, tight."""
    g = np.array(Image.open(OFFICIAL).convert('L'))[300:588, 40:810]
    m = g > 115
    ys, xs = np.nonzero(m)
    return m[ys.min():ys.max() + 1, xs.min():xs.max() + 1]


def wordmark_masks(alpha):
    """Print art registered onto the official mask (scale and offset only): a tight crop alone misaligns them, because
    the print keeps swash tails that fade below 50 % in the JPEG."""
    ref = official_wordmark()
    h, w = ref.shape; pad = 16
    canvas = np.pad(ref, pad)
    src = np.array(alpha.resize((w * 2, h * 2), Image.LANCZOS), np.float32) / 255

    def place(p):
        sx, sy, tx, ty = p
        yy, xx = np.mgrid[0:canvas.shape[0], 0:canvas.shape[1]].astype(np.float32)
        u = (xx - pad - tx) / (sx * w) * (w * 2 - 1); v = (yy - pad - ty) / (sy * h) * (h * 2 - 1)
        return ndimage.map_coordinates(src, [v, u], order=1, mode='constant') > 0.5

    def score(p):
        m = place(p); return (canvas & m).sum() / (canvas | m).sum()

    best = [1.0, 1.0, 0.0, 0.0]; top = score(best)
    for step in (0.02, 0.01, 0.005, 0.002):
        moved = True
        while moved:
            moved = False
            for i, d in ((0, step), (1, step), (2, step * 200), (3, step * 200)):
                for s in (d, -d):
                    q = list(best); q[i] += s; v = score(q)
                    if v > top: best, top, moved = q, v, True
    return canvas, place(best)


def wordmark_iou(alpha):
    ref, got = wordmark_masks(alpha)
    return float((ref & got).sum() / (ref | got).sum())


def _lum(rgb):
    c = rgb / 255.0
    c = np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)
    return c @ np.array((0.2126, 0.7152, 0.0722))


def edge_contrast(im, bg=PAGE_BG, width=4):
    """WCAG contrast of the silhouette band (outermost `width` opaque px) against the page background."""
    a = np.array(im.convert('RGBA'), np.float64)
    mask = a[..., 3] > 230
    band = mask & ~ndimage.binary_erosion(mask, iterations=width)
    L = _lum(a[..., :3][band]); Lb = float(_lum(np.array(bg, np.float64)))
    r = (np.maximum(L, Lb) + 0.05) / (np.minimum(L, Lb) + 0.05)
    return dict(median=float(np.median(r)), frac_ge_1_5=float((r >= 1.5).mean()), pixels=int(r.size))
