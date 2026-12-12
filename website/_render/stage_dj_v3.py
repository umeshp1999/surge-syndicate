"""Task 74: DJ v3 = ORIGINAL photo + the ChatGPT chrome mannequin head+neck + the official SURGE wordmark printed on the tank.
Replaces stage_dj_v2.py (egg-shaped Blender head). Every pixel outside the head/neck mask and the print stays the original.
python stage_dj_register.py ; python stage_dj_v3.py  -> website/assets/stage/photo_dj.png
"""
import json, sys
import numpy as np, cv2
from stage_dj_register import S, EV, warp_to_photo

OUT = sys.argv[1] if len(sys.argv) > 1 else S + "website/assets/stage/photo_dj.png"
W, H, SS = 1600, 900, 4
# outlines traced on 5x zooms of (740..940, 320..540): photo = (740 + X/5, 320 + Y/5)
def pts(seq): return np.array([(740 + x / 5, 320 + y / 5) for x, y in seq], np.float32)
HAIR_HEAD = pts([(312, 300), (316, 255), (338, 220), (388, 180), (440, 162), (505, 158), (550, 172), (598, 215), (628, 268), (634, 320),
                 (620, 362), (600, 390), (595, 425), (566, 452), (548, 475), (565, 505), (578, 525), (548, 560), (505, 600), (440, 610),
                 (400, 590), (370, 545), (342, 470), (330, 420), (328, 340)])
CHROME = pts([(330, 392), (335, 328), (352, 272), (390, 228), (440, 192), (492, 188), (545, 218), (580, 268), (587, 322), (574, 366),
              (584, 388), (574, 432), (540, 455), (545, 492), (572, 520), (566, 548), (532, 580), (502, 606), (458, 611), (416, 596),
              (390, 562), (374, 540), (350, 478), (332, 430)])


def head_mask():
    m = np.zeros((H * SS, W * SS), np.uint8)
    for p in (HAIR_HEAD, CHROME):
        cv2.fillPoly(m, [(p * SS).astype(np.int32)], 255)
    m = cv2.dilate(m, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * SS + 1, 2 * SS + 1)))   # 1 px margin
    m = cv2.GaussianBlur(m.astype(np.float32) / 255, (0, 0), 0.8 * SS)                          # ~1.6 px feather
    m = cv2.resize(m, (W, H), interpolation=cv2.INTER_AREA)
    m[m < 0.004] = 0
    return m


def match_tone(src, ref, mask):
    """per-channel gain+offset so the edit's smoke/tank meets the photo's on a ring just outside the mask."""
    m = (mask > 0.01).astype(np.uint8)
    ring = (cv2.dilate(m, np.ones((15, 15), np.uint8)) - cv2.dilate(m, np.ones((3, 3), np.uint8))) > 0
    # only where the two images already agree in structure (skip misaligned hair/skin edges)
    ring &= np.abs(cv2.GaussianBlur(src - ref, (0, 0), 2)).mean(2) < 0.08
    out = src.copy()
    fit = []
    for c in range(3):
        x, y = src[..., c][ring], ref[..., c][ring]
        g = float(np.clip(y.std() / max(x.std(), 1e-3), 0.85, 1.18))
        o = float(np.median(y) - g * np.median(x))
        out[..., c] = src[..., c] * g + o
        fit.append((round(g, 3), round(o, 4)))
    return np.clip(out, 0, 1), fit, int(ring.sum())


def cool_silver(edit):
    """chrome body: neutralise the warm cast toward cool silver; strong red reflections stay exactly as they are."""
    b, g, r = edit[..., 0], edit[..., 1], edit[..., 2]
    lum = 0.114 * b + 0.587 * g + 0.299 * r
    silver = np.clip(np.stack([lum * 1.04, lum, lum * 0.97], -1), 0, 1)
    redness = (r - g) / np.maximum(r, 1e-3)                                   # saturation of the red, 0 = neutral
    w = np.clip((0.50 - redness) / 0.25, 0, 1)[..., None] * 0.8               # 1 for metal, 0 for a red reflection
    return edit * (1 - w) + silver * w


def chrome_weight():
    m = np.zeros((H * SS, W * SS), np.uint8)
    cv2.fillPoly(m, [(CHROME * SS).astype(np.int32)], 255)
    m = cv2.GaussianBlur(m.astype(np.float32) / 255, (0, 0), 0.8 * SS)
    return cv2.resize(m, (W, H), interpolation=cv2.INTER_AREA)[..., None]


def tank_print(img):
    """official wordmark as screen-printed silver ink: rendered 10x from the vector export, bent over the chest, shaded by the cloth."""
    wm = cv2.imread(S + "website/assets/brand/surge-wordmark@4x.png", cv2.IMREAD_UNCHANGED)[..., 3].astype(np.float32) / 255
    ys, xs = np.where(wm > 0.2)
    wm = wm[ys.min():ys.max() + 1, xs.min():xs.max() + 1]
    wm = cv2.copyMakeBorder(wm, 60, 60, 60, 60, cv2.BORDER_CONSTANT, value=0)
    cx, cy, pw = 837.0, 461.0, 44.0                                     # right of the phone bracket, below the collar
    ph = pw * wm.shape[0] / wm.shape[1]
    X0, Y0, X1, Y1 = 805, 440, 870, 485
    k = 10
    Xg, Yg = np.meshgrid(np.arange((X1 - X0) * k) / k + X0, np.arange((Y1 - Y0) * k) / k + Y0)
    a = np.radians(4.0)                                                 # the chest leans with the collar
    dx, dy = Xg - cx, Yg - cy
    u = (np.cos(a) * dx + np.sin(a) * dy) / pw
    v = (-np.sin(a) * dx + np.cos(a) * dy) / ph
    u = np.arcsin(np.clip(u * 1.2, -1, 1)) / 1.2                        # wraps round the ribcage
    v = v + 0.06 * np.cos(u * 3.0) - 0.06 + 0.02 * np.sin(u * 17.0)     # sag between chest and a small fold
    warp = cv2.remap(wm, ((u + 0.5) * wm.shape[1]).astype(np.float32), ((v + 0.5) * wm.shape[0]).astype(np.float32),
                     cv2.INTER_LINEAR, borderMode=cv2.BORDER_CONSTANT, borderValue=0)
    pm = np.zeros((H, W), np.float32)
    pm[Y0:Y1, X0:X1] = cv2.resize(warp, (X1 - X0, Y1 - Y0), interpolation=cv2.INTER_AREA)
    pm = np.clip((pm - 0.04) * 1.25, 0, 1)                              # keep the blackletter edges hard at 1x
    gray = img.mean(2)
    pm *= 1 - np.clip((cv2.GaussianBlur(gray, (0, 0), 0.8) - 0.28) / 0.15, 0, 1)   # behind the phone bracket / skin: no ink
    cloth = cv2.GaussianBlur(gray, (0, 0), 1.0) / np.maximum(cv2.GaussianBlur(gray, (0, 0), 6.0), 1e-3)
    shade = np.clip(cloth, 0.72, 1.25)[..., None]                       # multiply by the folds
    across = np.clip((np.arange(W, dtype=np.float32) - (cx - pw / 2)) / pw, 0, 1)[None, :, None]
    silver = np.array([0.72, 0.72, 0.76], np.float32) + across * np.array([-0.04, 0.0, 0.10], np.float32)   # BGR: red light from his left
    ink = np.clip(silver * shade, 0, 1)
    op = pm[..., None] * 0.94
    return img * (1 - op) + ink * op, pm


if __name__ == "__main__":
    ref = cv2.imread(S + "reference/stage_hero_ref.jpg").astype(np.float32) / 255
    gpt = cv2.imread(S + "_chatgpt_stage/dj_chrome_v3.png")
    M = np.array(json.load(open(EV + "register.json"))["M"], np.float32)
    edit = warp_to_photo(gpt, M).astype(np.float32) / 255
    mask = head_mask()
    matched, fit, ring_px = match_tone(edit, ref, mask)
    cw = chrome_weight()
    edit = matched * (1 - cw) + cool_silver(edit) * cw       # smoke around the head meets the photo; the metal stays silver
    sharp = np.clip(edit + 0.45 * (edit - cv2.GaussianBlur(edit, (0, 0), 1.0)), 0, 1)       # nose/brow/jaw read at 1x
    out = ref * (1 - mask[..., None]) + sharp * mask[..., None]
    out, pm = tank_print(out)
    u8 = (np.clip(out, 0, 1) * 255 + 0.5).astype(np.uint8)
    cv2.imwrite(OUT, u8)
    json.dump(dict(tone_gain_offset_bgr=fit, ring_px=ring_px, head_px=int((mask > 0.5).sum()), print_px=int((pm > 0.3).sum()),
                   changed_px=int((np.abs(u8.astype(int) - cv2.imread(S + "reference/stage_hero_ref.jpg").astype(int)).max(2) > 0).sum())),
              open(EV + "composite.json", "w"), indent=1)
    print(open(EV + "composite.json").read())
