"""SURGE photocopy pipeline: turns product frames/renders into riso/photocopy prints.

PIL + numpy only. Deterministic: every job is seeded from its name.
Run from anywhere:  python website/_render/photocopy.py [job ...]
Outputs webp (<=200 KB each) to website/assets/lookbook/.

Look: hard-thresholded / halftone toner, grain, dropouts, roller streaks, lid-edge
darkening, an optional blood-red second pass with misregistration, and bleed / taped /
torn edge variants on bone or black paper.
"""
import hashlib
import io
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter, ImageOps, ImageDraw

ROOT = Path(__file__).resolve().parent.parent          # website/
OUT = ROOT / "assets" / "lookbook"
REPO = ROOT.parent
BONE = np.array([235, 232, 225], np.float32)
BLACK = np.array([9, 9, 10], np.float32)
BLOOD = np.array([227, 20, 31], np.float32)
MAX_BYTES = 200 * 1024


# ---------------------------------------------------------------- helpers
def rng_for(name):
    return np.random.default_rng(int(hashlib.sha1(name.encode()).hexdigest()[:8], 16))


def smooth_noise(rng, h, w, scale):
    """Low-frequency noise 0..1 (random grid, bicubic upscaled)."""
    gh, gw = max(2, h // scale + 2), max(2, w // scale + 2)
    g = rng.random((gh, gw)).astype(np.float32)
    im = Image.fromarray((g * 255).astype(np.uint8)).resize((w, h), Image.BICUBIC)
    return np.asarray(im, np.float32) / 255


def grain(rng, h, w, blur=0.6):
    n = rng.random((h, w)).astype(np.float32)
    im = Image.fromarray((n * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(blur))
    a = np.asarray(im, np.float32) / 255
    return (a - a.mean()) / (a.std() + 1e-6)


def halftone_pattern(h, w, cell, angle_deg):
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    a = np.deg2rad(angle_deg)
    u = xx * np.cos(a) + yy * np.sin(a)
    v = -xx * np.sin(a) + yy * np.cos(a)
    k = 2 * np.pi / cell
    return (np.cos(u * k) + np.cos(v * k) + 2) / 4          # 0..1, 1 at dot centres


def load_gray(src, crop, width, rng, rot=0, flip=False):
    im = Image.open(src)
    if im.mode in ("RGBA", "LA", "P"):
        # Lossy RGBA webp keeps garbage RGB under alpha=0 in 8 px blocks; a plain convert("RGB")
        # exposes it and the toner threshold turns it into stair-steps (lookbook p.07). Flatten on black.
        im = im.convert("RGBA")
        flat = Image.new("RGBA", im.size, (0, 0, 0, 255))
        im = Image.alpha_composite(flat, im)
    im = im.convert("RGB")
    if crop:                                                 # fractions l,t,r,b
        W, H = im.size
        im = im.crop((int(crop[0] * W), int(crop[1] * H), int(crop[2] * W), int(crop[3] * H)))
    if flip:
        im = ImageOps.mirror(im)
    if rot:
        im = im.rotate(rot, Image.BICUBIC, expand=True, fillcolor=(0, 0, 0))
    h = round(im.height * width / im.width)
    im = im.resize((width, h), Image.LANCZOS)
    g = np.asarray(ImageOps.autocontrast(im.convert("L"), cutoff=1), np.float32) / 255
    return g


# ---------------------------------------------------------------- core
def make_ink(g, rng, lo, hi, cell, angle, invert, wobble):
    """Return ink coverage 0..1 (1 = toner). Hard threshold when lo~hi, dot screen between."""
    h, w = g.shape
    # rough toner edges: thresholds wobble with blurred noise
    edge_noise = grain(rng, h, w, 1.2) * wobble
    gg = g + edge_noise
    if invert:                                    # toner on highlights (print shows on black paper)
        gg = 1 - gg
    t = np.clip((gg - lo) / max(hi - lo, 1e-3), 0, 1)
    if cell > 0:
        pat = halftone_pattern(h, w, cell, angle)
        # ink where tone is darker than the dot profile
        ink = (t < pat * 0.98 + 0.01).astype(np.float32)
        ink[t <= 0.02] = 1
        ink[t >= 0.98] = 0
    else:
        ink = (t < 0.5).astype(np.float32)
    im = Image.fromarray((ink * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(0.55))
    return np.asarray(im, np.float32) / 255


def toner_texture(ink, rng, streaks):
    h, w = ink.shape
    dens = 0.80 + 0.20 * np.clip(0.5 + grain(rng, h, w, 0.8) * 0.35, 0, 1)
    dens *= 0.90 + 0.10 * smooth_noise(rng, h, w, 90)
    drop = rng.random((h, w)) > 0.985                        # pin-hole dropouts inside ink
    dens = np.where(drop & (ink > 0.5), 0.45, dens)
    return ink * dens


def paper_and_streaks(rng, h, w, black_paper, streaks, lid):
    """Returns (paper RGB float, extra darkening 0..1 over paper)."""
    base = BLACK if black_paper else BONE
    fib = 1 + grain(rng, h, w, 0.9) * (0.012 if black_paper else 0.022)
    fib *= 1 + (smooth_noise(rng, h, w, 140) - 0.5) * 0.05
    paper = base[None, None, :] * fib[..., None]
    dark = np.zeros((h, w), np.float32)
    if streaks:
        # vertical copier streaks: a few thin lines, a few wide faint bands
        col = np.zeros(w, np.float32)
        for _ in range(streaks):
            x = rng.integers(0, w)
            wd = rng.integers(1, 4)
            col[x:x + wd] += rng.uniform(0.18, 0.45)
        for _ in range(max(1, streaks // 2)):
            x = rng.integers(0, w)
            wd = rng.integers(20, 90)
            col[x:x + wd] += rng.uniform(0.03, 0.08)
        fade = np.clip(smooth_noise(rng, h, w, 260) * 2.0 - 0.5, 0, 1)
        dark += col[None, :] * fade
        # soft horizontal roller bands
        rows = smooth_noise(rng, h, 1, 70)[:, 0]
        dark += np.clip(rows - 0.62, 0, 1)[:, None] * 0.20
    if lid:
        yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
        d = np.minimum.reduce([xx, w - 1 - xx, yy, h - 1 - yy])
        depth = lid * min(h, w)
        edge = np.clip(1 - d / depth, 0, 1) ** 2.2
        edge *= 0.55 + 0.9 * smooth_noise(rng, h, w, 40)
        dark += edge * 0.95
    return paper, np.clip(dark, 0, 1)


def red_layer(ink, g, rng, mode, dx, dy):
    """Second-colour coverage 0..1, misregistered by (dx,dy)."""
    h, w = ink.shape
    if mode == "offset":                                      # ghost of the black plate in red
        m = ink.copy()
    elif mode == "blob":                                      # flat red field behind the highlights
        m = Image.fromarray((ink * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(max(6, w // 90)))
        m = (np.asarray(m, np.float32) / 255 > 0.22).astype(np.float32)
    elif mode == "band":                                      # horizontal blood bar
        m = np.zeros((h, w), np.float32)
        y0 = int(h * 0.58)
        m[y0:y0 + int(h * 0.09), :] = 1
    elif mode == "disc":                                      # registration-sun
        yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
        r = min(h, w) * 0.30
        m = (((xx - w * 0.52) ** 2 + (yy - h * 0.46) ** 2) < r * r).astype(np.float32)
    else:
        return None
    m = np.roll(m, (dy, dx), (0, 1))
    m *= 0.80 + 0.2 * np.clip(0.5 + grain(rng, h, w, 0.8) * 0.4, 0, 1)
    m[rng.random((h, w)) > 0.975] *= 0.4
    return np.clip(m, 0, 1)


def compose(ink, red, paper, dark, black_paper, red_amt=0.3):
    inkc = BONE if black_paper else BLACK
    img = paper.copy()
    if red is not None:
        # red multiplies on bone; on black paper it reads as lit red toner
        if black_paper:
            img = img * (1 - red[..., None] * red_amt) + BLOOD[None, None, :] * red_amt * red[..., None]
        else:
            img = img * (1 - red[..., None] * red_amt) + (img * BLOOD[None, None, :] / 255) * red[..., None] * red_amt
    k = ink[..., None]
    img = img * (1 - k) + inkc[None, None, :] * k
    if not black_paper:
        img = img * (1 - dark[..., None] * 0.92)             # toner dirt on paper, lid shadow
    else:
        img = img + dark[..., None] * np.array([70, 68, 64], np.float32)[None, None, :] * 0.5 \
            - 0  # black paper: streaks read as faint grey toner
    # stray toner specks
    return np.clip(img, 0, 255)


# ---------------------------------------------------------------- edge variants
def torn_alpha(rng, w, h, depth):
    """Irregular torn edge on all sides, soft white fibre rim returned separately."""
    a = np.ones((h, w), np.float32)
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)

    def prof(n, amp):
        x = np.linspace(0, 1, n)
        p = np.zeros(n)
        for f, wgt in ((3, 1.0), (9, 0.5), (27, 0.35), (90, 0.2)):
            p += wgt * np.sin(x * f * np.pi * 2 + rng.uniform(0, 6.28))
        return (p / 2.05 + 1) * 0.5 * amp

    top, bot = prof(w, depth), prof(w, depth)
    lef, rig = prof(h, depth), prof(h, depth)
    a *= (yy > top[None, :]) & (yy < h - 1 - bot[None, :]) & (xx > lef[:, None]) & (xx < w - 1 - rig[:, None])
    im = Image.fromarray((a * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(0.8))
    return np.asarray(im, np.float32) / 255


def finish_edges(img, rng, edge, black_paper, pad=0.06):
    """img: HxWx3 float. Returns RGBA uint8 (edge taped/torn) or RGB (bleed)."""
    h, w, _ = img.shape
    if edge == "bleed":
        return Image.fromarray(img.astype(np.uint8), "RGB")
    if edge == "torn":
        a = torn_alpha(rng, w, h, min(w, h) * 0.035)
        # lighter fibre rim along the tear
        rim = np.clip(a - np.asarray(Image.fromarray((a * 255).astype(np.uint8)).filter(
            ImageFilter.GaussianBlur(4)), np.float32) / 255 * 0.9, 0, 1)
        rim = np.clip(rim * 3.0, 0, 1)[..., None]
        img = img * (1 - rim * 0.55) + BONE[None, None, :] * rim * 0.55
        rgba = np.dstack([img, a * 255]).astype(np.uint8)
        return Image.fromarray(rgba, "RGBA")
    if edge == "taped":
        ang = rng.uniform(-3.2, 3.2)
        padpx = int(max(w, h) * pad)
        canvas = Image.new("RGBA", (w + 2 * padpx, h + 2 * padpx), (0, 0, 0, 0))
        sheet = Image.fromarray(img.astype(np.uint8), "RGB").convert("RGBA")
        canvas.paste(sheet, (padpx, padpx))
        canvas = canvas.rotate(ang, Image.BICUBIC, expand=False)
        # tape strips at two corners + one mid-edge
        d = ImageDraw.Draw(canvas, "RGBA")
        tw, th = int(w * 0.22), int(w * 0.055)
        tapes = []
        for (cx, cy, a) in ((padpx + w * 0.06, padpx + h * 0.01, -28 + ang), (padpx + w * 0.94, padpx + h * 0.02, 31 + ang),
                            (padpx + w * 0.5, padpx + h * 0.995, rng.uniform(-6, 6) + ang)):
            tp = Image.new("RGBA", (tw, th), (0, 0, 0, 0))
            tg = np.asarray(tp).copy().astype(np.float32)
            n = grain(rng, th, tw, 0.9)
            col = np.array([214, 208, 190], np.float32)
            tg[..., :3] = col * (1 + n[..., None] * 0.04)
            tg[..., 3] = 150 + n * 14
            # zig-zag torn ends
            tg[:, :3, 3] = 0
            tg[::4, 3:6, 3] = 0
            tg[2::4, tw - 6:tw - 3, 3] = 0
            tp = Image.fromarray(np.clip(tg, 0, 255).astype(np.uint8), "RGBA").rotate(a, Image.BICUBIC, expand=True)
            tapes.append((tp, int(cx - tp.width / 2), int(cy - tp.height / 2)))
        for tp, x, y in tapes:
            canvas.alpha_composite(tp, (max(0, x), max(0, y))) if x >= 0 and y >= 0 else canvas.paste(tp, (x, y), tp)
        return canvas
    raise ValueError(edge)


# ---------------------------------------------------------------- save
def save_webp(im, path, max_bytes=MAX_BYTES):
    """Largest quality that fits; shrinks 8% steps if even q=40 is too big."""
    path.parent.mkdir(parents=True, exist_ok=True)
    cur = im
    while True:
        for q in (82, 74, 66, 58, 50, 42):
            buf = io.BytesIO()
            cur.save(buf, "WEBP", quality=q, method=6)
            if buf.tell() <= max_bytes:
                path.write_bytes(buf.getvalue())
                return buf.tell(), q, cur.size
        cur = cur.resize((int(cur.width * 0.92), int(cur.height * 0.92)), Image.LANCZOS)


def photocopy(name, src, width=1400, crop=None, lo=0.30, hi=0.62, cell=3.4, angle=45, invert=False,
              wobble=0.05, black_paper=False, red=None, red_shift=(5, -4), edge="bleed", streaks=5, lid=0.05,
              rot=0, flip=False, contrast=1.0, red_amt=None):
    rng = rng_for(name)
    g = load_gray(src, crop, width, rng, rot, flip)
    if contrast != 1.0:
        g = np.clip((g - 0.5) * contrast + 0.5, 0, 1)
    h, w = g.shape
    ink = make_ink(g, rng, lo, hi, cell, angle, invert, wobble)
    ink = toner_texture(ink, rng, streaks)
    paper, dark = paper_and_streaks(rng, h, w, black_paper, streaks, lid)
    rl = red_layer(ink if red == "offset" else ink, g, rng, red, *red_shift) if red else None
    if red_amt is None:
        red_amt = 0.9 if red in ('band', 'disc') else 0.3
    img = compose(ink, rl, paper, dark, black_paper, red_amt)
    # stray speckle on paper
    sp = rng.random((h, w)) > 0.9993
    img[sp] = img[sp] * 0.35
    im = finish_edges(img, rng, edge, black_paper)
    return save_webp(im, OUT / f"{name}.webp")


# ---------------------------------------------------------------- jobs
V4 = ROOT / "_render" / "v4"
SW = REPO / "_swarm" / "task-28" / "frames"
JOBS = {
    # all frames from the 464x832 clip are kept at <=1.3x (width <= 600). Fabric reads black/toner-grey,
    # print reads bone/silver; red is only a 30% misregistered second plate.
    "cover":    dict(src=V4 / "v4_6.0.jpg", width=600, lo=.34, hi=.60, cell=2.2, red="offset", red_shift=(6, -5),
                     edge="bleed", crop=(0, 0.05, 1, 0.95)),
    "pulled":   dict(src=SW / "f4.5.jpg", width=600, lo=.28, hi=.66, cell=2.4, red="offset", red_shift=(-6, 5),
                     edge="taped", crop=(0.0, 0.18, 1, 0.98)),
    # eye flat print: torn bone paper, true black toner (inverted so the eye is toner), red disc plate
    "numbered": dict(src=REPO / "_chatgpt_print" / "print_eye_flat.png", width=887, lo=.30, hi=.5, cell=0, red="disc",
                     red_shift=(14, -10), red_amt=.55, edge="torn", invert=True, streaks=2, lid=0.015),
    # front flat print, lower thorn half at native 1086 px, bone toner on black paper
    "floor":    dict(src=REPO / "_chatgpt_print" / "print_front_flat.png", width=1086, crop=(0, 0.42, 1, 1), lo=.30, hi=.55,
                     cell=0, black_paper=True, invert=True, edge="bleed", red="offset", red_shift=(8, -6), lid=0.05),
    # eye sigil on the tank (v4 0.5 s), small and taped
    "eye":      dict(src=V4 / "v4_0.5.jpg", width=520, lo=.30, hi=.64, cell=2.2, red="offset", red_shift=(-5, 4),
                     edge="taped", crop=(0.15, 0.2, 1, 0.9)),
    "macro":    dict(src=ROOT / "assets/r/macro.webp", width=1500, lo=.20, hi=.52, cell=3.0, angle=30,
                     edge="bleed", red="offset", red_shift=(8, 6), lid=0.06),
    # crown render: black toner on bone paper, torn
    "back":     dict(src=ROOT / "assets/r/hero/thorn_014.webp", width=1400, lo=.30, hi=.58, cell=3.2, invert=True,
                     edge="torn", red="offset", red_shift=(10, -6), streaks=2, lid=0.015),
    "hung":     dict(src=SW / "f8.5.jpg", width=600, lo=.22, hi=.70, cell=2.4, angle=15, red="offset",
                     red_shift=(-5, -5), edge="bleed", crop=(0, 0, 1, 1)),
    "flat":     dict(src=REPO / "_chatgpt_print" / "print_front_flat.png", width=1000, lo=.28, hi=.5, cell=0,
                     invert=True, edge="taped", red="offset", red_shift=(8, 8)),
    "sleeve":   dict(src=SW / "f3.0.jpg", width=600, lo=.30, hi=.62, cell=2.2, angle=60, edge="taped", red="offset",
                     red_shift=(-5, 4), crop=(0, 0.0, 1, 0.9)),
    # eye sigil flat print, bone paper taped, black toner
    "side":     dict(src=REPO / "_chatgpt_print" / "print_eye_flat.png", width=800, lo=.30, hi=.5, cell=0, edge="taped",
                     red="offset", red_shift=(7, -5), invert=True),
}
# p.07 v2 (task 36): same crown render, regenerated after the alpha-flatten fix in load_gray.
# 1600 px source -> 1400 px (downscale only, LANCZOS). back.webp (v1, blocky) is kept for comparison.
JOBS["back_v2"] = dict(JOBS["back"])


def main(argv):
    names = argv or list(JOBS)
    for n in names:
        kw = dict(JOBS[n])
        src = kw.pop("src")
        size, q, dim = photocopy(n, src, **kw)
        print(f"{n:10s} {dim[0]}x{dim[1]}  q{q}  {size/1024:.0f} KB")


if __name__ == "__main__":
    main(sys.argv[1:])
