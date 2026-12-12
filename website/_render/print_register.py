# Task #35: register the owner's ChatGPT flat prints to the REAL tank (cut front panel photo, v4 hanger frame)
# and render them into the tank atlas (pattern UV space, see atlas_v3.py / sew_tank_v3.py).
#   python print_register.py            -> tank_v3/print_mask_reg.png (4096 L, both prints, atlas space)
#                                          print_registration.json, ../assets/print-front-reg.png, print-eye-reg.png
# Coordinates: "pattern view" (xv, z) in metres per panel as the viewer sees that face: xv + = viewer's right,
# z = 0 at the shoulder neck point, down negative, hem -0.72. Front xv = world x; back xv = -world x (atlas back half is
# stored as seen from behind, so it is pasted unmirrored).
import os, sys, json, math
import numpy as np, cv2
from PIL import Image
R = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, R)
from tank_pattern_v3 import NW, SHX, SHZ, UAX, UAZ, HEM, FRONT_DROP, BACK_DROP
CP = os.path.abspath(os.path.join(R, '..', '..', '_chatgpt_print'))
V4 = os.path.abspath(os.path.join(R, '..', '..', 'surge_x_bava', 'source', 'v4_9s.mp4'))
S = 4096
INK = (206, 206, 206)          # neutral silver plastisol (R=G=B, no lavender)
LENGTH = -HEM                  # 0.72 neck point -> hem

# ---------------- front: real panel photo (ref_flat_panel_crop.jpg, 740x800) ----------------
# outline points read off 3x gridded zooms (_swarm/task-35/work/z_corners.png, z_neck.png) -> pattern points
PANEL_OUTLINE = {   # name: (photo x, y), (pattern xv, z)
    'neck_L': ((292, 37), (-NW, 0.0)), 'neck_R': ((518, 25), (NW, 0.0)), 'neck_bottom': ((378, 141), (0.0, -FRONT_DROP)),
    'shoulder_L': ((22, 125), (-SHX, SHZ)), 'shoulder_R': ((736, 107), (SHX, SHZ)),
    'underarm_L': ((27, 390), (-UAX, UAZ)), 'underarm_R': ((668, 370), (UAX, UAZ)),
    'hem_L': ((22, 712), (-UAX, HEM)), 'hem_R': ((596, 692), (UAX, HEM)),
}
# landmarks: name -> (region, rule, photo window, png window). rule: top/bottom/left/right = extreme ink pixel, centroid = ink centroid
FRONT_LM = {
    'top_star_tip':        ('centre', 'top',      (340, 200, 400, 250),  (500, 190, 580, 260)),
    'wordmark_centre':     ('centre', 'centroid', (295, 288, 432, 328),  (415, 360, 670, 425)),
    'centre_spike_top':    ('centre', 'top',      (350, 343, 366, 362),  (515, 470, 575, 510)),
    'centre_spike_bottom': ('centre', 'bottom',   (321, 585, 331, 625),  (535, 1080, 556, 1130)),
    'left_spike_top':      ('left',   'top',      (150, 270, 210, 320),  (190, 330, 240, 400)),
    'left_web_tip':        ('left',   'top',      (60, 425, 95, 455),    (30, 650, 70, 690)),
    'left_web_low_inner':  ('left',   'bottom',   (290, 595, 321, 625),  (500, 1080, 540, 1115)),
    'left_claw_bottom':    ('left',   'bottom',   (112, 620, 142, 655),  (150, 1100, 200, 1150)),
    'right_spike_top':     ('right',  'top',      (530, 240, 580, 290),  (820, 320, 870, 400)),
    'right_web_tip':       ('right',  'top',      (612, 395, 648, 425),  (1020, 640, 1060, 680)),
    'right_web_low_inner': ('right',  'bottom',   (331, 595, 365, 625),  (551, 1080, 590, 1115)),
    'right_claw_bottom':   ('right',  'bottom',   (508, 595, 538, 630),  (880, 1100, 930, 1150)),
}
PNG_LEFT_MAX, PNG_RIGHT_MIN = 440, 645     # component centroid x -> region (centre spike sparkles sit at 480-600)
PHOTO_INK_BOX = (66, 200, 645, 660)        # print search box in the photo (keeps the concrete armhole notches out)
PHOTO_THR = 0.38                           # fabric reads ~.15, ink .6-.9, the thin tapered tips fade to ~.4

# ---------------- back: v4 hanger frame at 1.0 s (back square to camera, neck to hem in frame) ----------------
# measured on _swarm/task-35/work/g_back10.png / z_back1.png: centre-back x 145 (hanger hook / neck centre),
# back neck centre y 193 (= z -BACK_DROP), hem y 752 (= z HEM), side seam at the hem x 387 (= xv UAX).
FRAME = dict(t=1.0, cb_x=145.0, neck_y=193.0, hem_y=752.0, seam_x=387.0)
EYE_LM = {   # name: (band, frame xy (manual), png rule, png window or fixed xy)
    'claw_top_tip':   ('upper', (290, 245), 'top',    (560, 10, 640, 60)),
    'small_star':     ('upper', (281, 411), 'fixed',  (508, 632)),
    'big_star':       ('upper', (325, 431), 'fixed',  (632, 686)),
    'big_star_top':   ('upper', (325, 370), 'top',    (610, 400, 660, 470)),
    'upper_left_claw':('upper', (161, 431), 'left',   (120, 640, 200, 700)),
    'pupil':          ('both',  (267, 532), 'fixed',  (480, 945)),
    'pupil_ray_L':    ('both',  (177, 529), 'left',   (110, 925, 200, 965)),
    'pupil_ray_R':    ('both',  (371, 514), 'right',  (740, 925, 830, 965)),
    'left_claw_tip':  ('lower', (152, 601), 'left',   (60, 1220, 130, 1280)),
    'right_claw_edge':('lower', (371, 645), 'right',  (760, 1280, 840, 1360)),
    'bottom_tip':     ('lower', (246, 732), 'bottom', (460, 1700, 520, 1774)),
}


def clean_mask(path, lo=0.42, hi=0.58, min_area=40, pad=16):
    """ChatGPT white-on-black PNG -> crisp float alpha: tight luminance ramp, no border-touching frame, no specks."""
    L = np.asarray(Image.open(path).convert('L'), np.float32) / 255
    t = np.clip((L - lo) / (hi - lo), 0, 1); a = t * t * (3 - 2 * t)
    n, lab, st, _ = cv2.connectedComponentsWithStats((a > 0.5).astype(np.uint8), connectivity=8)
    H, W = a.shape; keep = np.zeros(n, bool)
    for i in range(1, n):
        x, y, w, h, ar = st[i]
        touches = x <= pad or y <= pad or x + w >= W - pad or y + h >= H - pad
        keep[i] = ar >= min_area and not (touches and (w > W * 0.5 or h > H * 0.5 or ar < 400))
    # half-alpha edge pixels belong to the component they touch: dilate the kept set by 2 px
    km = cv2.dilate(keep[lab].astype(np.uint8), np.ones((5, 5), np.uint8)) > 0
    a = a * km
    a[:pad] = 0; a[-pad:] = 0; a[:, :pad] = 0; a[:, -pad:] = 0
    return a


def snap(mask, win, rule):
    x0, y0, x1, y1 = win; m = mask[y0:y1, x0:x1] > 0.5
    ys, xs = np.nonzero(m)
    if len(xs) == 0: raise ValueError(f'no ink in window {win}')
    if rule == 'centroid': return float(xs.mean() + x0), float(ys.mean() + y0)
    k = {'top': np.argmin(ys), 'bottom': np.argmax(ys), 'left': np.argmin(xs), 'right': np.argmax(xs)}[rule]
    sel = {'top': ys == ys[k], 'bottom': ys == ys[k], 'left': xs == xs[k], 'right': xs == xs[k]}[rule]
    return float(xs[sel].mean() + x0), float(ys[sel].mean() + y0)


def photo_ink(path):
    im = np.asarray(Image.open(path).convert('L'), np.float32) / 255
    poly = np.array([PANEL_OUTLINE[k][0] for k in ('neck_L', 'neck_bottom', 'neck_R', 'shoulder_R', 'underarm_R', 'hem_R', 'hem_L', 'underarm_L', 'shoulder_L')], np.int32)
    inside = np.zeros(im.shape, np.uint8); cv2.fillPoly(inside, [poly], 1); inside = cv2.erode(inside, np.ones((9, 9), np.uint8))
    box = np.zeros_like(inside); x0, y0, x1, y1 = PHOTO_INK_BOX; box[y0:y1, x0:x1] = 1
    box[510:, 588:] = 0; box[440:, 616:] = 0   # concrete / seam edge where the real side seam curves inside the straight outline
    ink = ((im > PHOTO_THR) & (inside > 0) & (box > 0)).astype(np.uint8)   # low threshold: the tapered tips fade to ~.4
    n, lab, st, _ = cv2.connectedComponentsWithStats(ink, connectivity=8)
    keep = np.zeros(n, bool); keep[1:] = st[1:, 4] >= 6
    return keep[lab].astype(np.float32)


def apply_h(H, pts):
    p = cv2.perspectiveTransform(np.asarray(pts, np.float64).reshape(-1, 1, 2), H); return p.reshape(-1, 2)


def similarity(src, dst):
    """least-squares s*R*src + t (Umeyama, no reflection). src/dst Nx2 -> 2x3 matrix."""
    src, dst = np.asarray(src, float), np.asarray(dst, float)
    ms, md = src.mean(0), dst.mean(0); a, b = src - ms, dst - md
    U, D, Vt = np.linalg.svd(b.T @ a / len(src)); d = np.sign(np.linalg.det(U @ Vt))
    Sg = np.diag([1, d]); Rm = U @ Sg @ Vt; s = np.trace(np.diag(D) @ Sg) / (a ** 2).sum(1).mean()
    return np.hstack([s * Rm, (md - s * Rm @ ms)[:, None]])


def affine(src, dst):
    src, dst = np.asarray(src, float), np.asarray(dst, float)
    A = np.hstack([src, np.ones((len(src), 1))]); M, *_ = np.linalg.lstsq(A, dst, rcond=None); return M.T


def tf(M, pts): pts = np.asarray(pts, float); return pts @ M[:, :2].T + M[:, 2]
def inv(M): A = np.vstack([M, [0, 0, 1]]); return np.linalg.inv(A)[:2]
def down(p): p = np.asarray(p, float).copy(); p[..., 1] *= -1; return p       # pattern (xv, z) <-> (xv, -z) image-like


def atlas_px(xv, z, back):
    return ((xv + 0.36) / 0.72 * 0.5 + (0.5 if back else 0.0)) * S, (1 - (z - HEM + 0.02) / 0.80) * S


def pattern_grid(back):
    """pattern (xv, -z) coords of every atlas pixel in that half: returns (u_px offset, X, Zdown)."""
    u0 = S // 2 if back else 0
    px = np.arange(S // 2, dtype=np.float32) + 0.5 + u0; py = np.arange(S, dtype=np.float32) + 0.5
    xv = (px / S - (0.5 if back else 0.0)) * 2 * 0.72 - 0.36; z = (1 - py / S) * 0.80 + HEM - 0.02
    X, Z = np.meshgrid(xv, -z); return u0, X.astype(np.float32), Z.astype(np.float32)


def remap(alpha, Minv_list, weights, X, Z):
    """alpha (png space) sampled at pattern grid through blended inverse maps (pattern-down -> png px). Lanczos, then crisp."""
    mx = np.zeros_like(X); my = np.zeros_like(X)
    for M, w in zip(Minv_list, weights):
        mx += w * (M[0, 0] * X + M[0, 1] * Z + M[0, 2]); my += w * (M[1, 0] * X + M[1, 1] * Z + M[1, 2])
    out = cv2.remap(alpha.astype(np.float32), mx, my, cv2.INTER_LANCZOS4, borderMode=cv2.BORDER_CONSTANT, borderValue=0)
    t = np.clip((out - 0.3) / 0.4, 0, 1); return t * t * (3 - 2 * t)     # re-crisp the upsampled edge, keep 1-2 px AA


# ---------------- FRONT ----------------
TPS_LAMBDA_FRONT = 1e-5


def register_front(refine=True, tps=True):
    photo = os.path.join(CP, 'ref_flat_panel_crop.jpg')
    ink = photo_ink(photo); a = clean_mask(os.path.join(CP, 'print_front_flat.png'))
    names = list(PANEL_OUTLINE); src = [PANEL_OUTLINE[k][0] for k in names]; dst = down([PANEL_OUTLINE[k][1] for k in names])
    H, _ = cv2.findHomography(np.float64(src), np.float64(dst), 0)
    outline_res = {k: float(np.hypot(*(apply_h(H, [PANEL_OUTLINE[k][0]])[0] - down([PANEL_OUTLINE[k][1]])[0]))) for k in names}

    # Our pattern is not the real panel to the mm (LS outline residuals 1-4 cm), so the print is transferred RELATIVE to
    # the real outline: vertical by neckline bottom -> hem, horizontal by the underarm (chest) line. That keeps the brief's
    # three placement fractions (wordmark below neck, width of chest, web bottom above hem) equal on the 3D tank.
    hz = lambda k: -apply_h(H, [PANEL_OUTLINE[k][0]])[0][1]
    nb, hem = hz('neck_bottom'), (hz('hem_L') + hz('hem_R')) / 2
    uaL, uaR = apply_h(H, [PANEL_OUTLINE['underarm_L'][0], PANEL_OUTLINE['underarm_R'][0]])[:, 0]
    sx, sz = 2 * UAX / (uaR - uaL), (-FRONT_DROP - HEM) / (nb - hem)
    NRM = np.array([[sx, 0, -sx * (uaL + uaR) / 2], [0, sz, FRONT_DROP + nb * sz]])     # real-panel down coords -> ours
    def to_ours(pd): return tf(NRM, [pd])[0].tolist()
    lm = {}
    for k, (reg, rule, wph, wpng) in FRONT_LM.items():
        p_ph = snap(ink, wph, rule); p_png = snap(a, wpng, rule); hd = apply_h(H, [p_ph])[0]
        lm[k] = dict(region=reg, photo=p_ph, png=p_png, h_down=hd.tolist(), pattern_down=to_ours(hd))

    # per-region similarity png px -> pattern-down metres
    n, lab, st, cen = cv2.connectedComponentsWithStats((a > 0.5).astype(np.uint8), connectivity=8)
    comp_reg = np.array(['none'] + ['left' if cen[i][0] < PNG_LEFT_MAX else 'right' if cen[i][0] > PNG_RIGHT_MIN else 'centre' for i in range(1, n)])
    lab_d = cv2.dilate(lab.astype(np.float32), np.ones((5, 5), np.uint8)).astype(np.int32)   # AA fringe follows its component
    regions, errors = {}, {}
    for reg in ('centre', 'left', 'right'):
        ks = [k for k in lm if lm[k]['region'] == reg]
        Mr = similarity([lm[k]['png'] for k in ks], [lm[k]['h_down'] for k in ks])   # shape-true fit on the real panel
        M = np.hstack([NRM[:, :2] @ Mr[:, :2], (NRM[:, :2] @ Mr[:, 2] + NRM[:, 2])[:, None]])   # then panel -> our pattern
        for k in ks:
            p = tf(M, [lm[k]['png']])[0]; lm[k]['fitted_down'] = p.tolist()
            errors[k] = float(np.hypot(*(p - np.array(lm[k]['pattern_down']))))
        regions[reg] = dict(M=M.tolist(), scale_mm_per_px=float(np.hypot(M[0, 0], M[1, 0]) * 1000),
                            rot_deg=float(math.degrees(math.atan2(M[1, 0], M[0, 0]))), mask=(comp_reg[lab_d] == reg))

    if refine:   # dense ECC refinement per region against the real ink rectified into our pattern space
        RES = 1500.0; gw, gh = int(0.72 * RES), int(0.80 * RES)
        G2P = np.array([[1 / RES, 0, -0.36], [0, 1 / RES, -0.06]])     # grid px -> pattern-down m (x from -.36, zdown from -.06)
        gy, gxx = np.mgrid[0:gh, 0:gw].astype(np.float64)
        pdn = tf(G2P, np.stack([gxx.ravel(), gy.ravel()], 1))
        real_dn = tf(inv(NRM), pdn); ph = apply_h(np.linalg.inv(H), real_dn).astype(np.float32)
        Lp = np.asarray(Image.open(photo).convert('L'), np.float32) / 255
        rect = cv2.remap(Lp, ph[:, 0].reshape(gh, gw), ph[:, 1].reshape(gh, gw), cv2.INTER_LINEAR, borderValue=0)
        inkr = cv2.remap(ink.astype(np.float32), ph[:, 0].reshape(gh, gw), ph[:, 1].reshape(gh, gw), cv2.INTER_LINEAR, borderValue=0)
        real_t = np.clip((rect - 0.15) / 0.55, 0, 1) * (cv2.dilate((inkr > 0.3).astype(np.uint8), np.ones((5, 5), np.uint8)) > 0)
        P2G = inv(G2P)
        for reg, d in regions.items():
            M = np.array(d['M']); Mg = np.hstack([P2G[:, :2] @ M[:, :2], (P2G[:, :2] @ M[:, 2] + P2G[:, 2])[:, None]])   # png -> grid
            ours = cv2.warpAffine((a * d['mask']).astype(np.float32), Mg, (gw, gh), flags=cv2.INTER_LINEAR)
            win = cv2.dilate((ours > 0.2).astype(np.uint8), np.ones((41, 41), np.uint8)).astype(np.float32)   # ~2.7 cm search band
            tmpl = (real_t * win).astype(np.float32)
            Wm = inv(Mg).astype(np.float32)                                                                   # grid -> png
            try:
                _, Wm = cv2.findTransformECC(tmpl, (a * d['mask']).astype(np.float32), Wm, cv2.MOTION_AFFINE,
                                             (cv2.TERM_CRITERIA_EPS | cv2.TERM_CRITERIA_COUNT, 300, 1e-6), None, 7)
            except cv2.error as e:
                print('ECC failed', reg, e); continue
            Mg2 = inv(Wm.astype(np.float64)); M2 = np.hstack([G2P[:, :2] @ Mg2[:, :2], (G2P[:, :2] @ Mg2[:, 2] + G2P[:, 2])[:, None]])
            ks = [k for k in lm if lm[k]['region'] == reg]
            for k in ks:
                p = tf(M2, [lm[k]['png']])[0]; lm[k]['fitted_down'] = p.tolist(); errors[k] = float(np.hypot(*(p - np.array(lm[k]['pattern_down']))))
            d['M'] = M2.tolist(); d['refined'] = 'ECC affine'
            # ECC fits the web bodies but ChatGPT drew some tips too long (right arm/spike +2 cm): pin the landmarks with a
            # thin-plate spline anchored to the ECC affine on a 3 cm lattice >= 4 cm from any landmark.
            if tps:
                tg = np.array([lm[k]['pattern_down'] for k in ks]); pg = np.array([lm[k]['png'] for k in ks])
                o2 = cv2.warpAffine((a * d['mask']).astype(np.float32), inv(Wm.astype(np.float64)), (gw, gh)) > 0.3
                o2 = cv2.dilate(o2.astype(np.uint8), np.ones((31, 31), np.uint8))
                st = int(0.03 * RES); ly, lx = np.mgrid[st // 2:gh:st, st // 2:gw:st]; sel = o2[ly, lx] > 0
                anc = tf(G2P, np.stack([lx[sel], ly[sel]], 1)).astype(float)
                anc = anc[np.min(np.hypot(anc[:, None, 0] - tg[None, :, 0], anc[:, None, 1] - tg[None, :, 1]), 1) >= 0.04]
                Minv = inv(M2); ctrl = np.vstack([tg, anc]); val = np.vstack([pg, tf(Minv, anc)])
                d['tps'] = tps_fit(ctrl, val, TPS_LAMBDA_FRONT); d['n_anchors'] = int(len(anc))
                m_per_px = math.sqrt(abs(np.linalg.det(M2[:, :2])))
                for k, rr in zip(ks, tps_eval(d['tps'], tg) - pg):
                    errors[k] = float(np.hypot(*rr) * m_per_px)
                fwd = tps_fit(val, ctrl, TPS_LAMBDA_FRONT / m_per_px ** 2)
                for k, f in zip(ks, tps_eval(fwd, pg)): lm[k]['fitted_down'] = f.tolist()
                d['refined'] = 'ECC affine + landmark TPS'
    u0, X, Z = pattern_grid(False); out = np.zeros_like(X)
    for reg, d in regions.items():
        if 'tps' in d:
            mp = tps_eval(d['tps'], np.stack([X.ravel(), Z.ravel()], 1)).astype(np.float32)
            r = cv2.remap((a * d['mask']).astype(np.float32), mp[:, 0].reshape(X.shape), mp[:, 1].reshape(X.shape), cv2.INTER_LANCZOS4, borderValue=0)
            t = np.clip((r - 0.3) / 0.4, 0, 1); out = np.maximum(out, t * t * (3 - 2 * t))
        else:
            out = np.maximum(out, remap(a * d['mask'], [inv(np.array(d['M']))], [1.0], X, Z))

    # ---- fractions: real panel (photo through H) vs atlas (measured on the rendered mask) ----
    ys, xs = np.nonzero(ink > 0); P = apply_h(H, np.stack([xs, ys], 1)); px_, pz_ = P[:, 0], -P[:, 1]
    g = lambda k: apply_h(H, [PANEL_OUTLINE[k][0]])[0] * [1, -1]
    real = dict(neck_bottom=g('neck_bottom')[1], neck_pt=(g('neck_L')[1] + g('neck_R')[1]) / 2, hem=(g('hem_L')[1] + g('hem_R')[1]) / 2,
                chest=g('underarm_R')[0] - g('underarm_L')[0], wm=-lm['wordmark_centre']['pattern_down'][1],
                x0=px_.min(), x1=px_.max(), low=pz_.min())
    oy, ox = np.nonzero(out > 0.5); oxv = X[0, ox]; oz = -Z[oy, 0]
    wm_win = tf(np.array(regions['centre']['M']), [[FRONT_LM['wordmark_centre'][3][0], FRONT_LM['wordmark_centre'][3][1]], [FRONT_LM['wordmark_centre'][3][2], FRONT_LM['wordmark_centre'][3][3]]])
    sel = (oxv >= wm_win[:, 0].min()) & (oxv <= wm_win[:, 0].max()) & (-oz >= wm_win[:, 1].min()) & (-oz <= wm_win[:, 1].max())
    ours = dict(neck_bottom=-FRONT_DROP, neck_pt=0.0, hem=HEM, chest=2 * UAX, wm=float(oz[sel].mean()), x0=oxv.min(), x1=oxv.max(), low=oz.min())
    def fr(d): Ln = d['neck_pt'] - d['hem']; return dict(wordmark_below_neck=(d['neck_bottom'] - d['wm']) / Ln,
                                                        print_width_of_chest=(d['x1'] - d['x0']) / d['chest'],
                                                        web_bottom_above_hem=(d['low'] - d['hem']) / Ln)
    fp, fa = fr(real), fr(ours)
    fractions = {k: dict(panel=float(fp[k]), atlas=float(fa[k]), rel_diff=float(abs(fa[k] - fp[k]) / fp[k])) for k in fp}
    au0, av0 = atlas_px(ours['x0'], ours['low'], False); au1, av1 = atlas_px(ours['x1'], max(oz), False)
    return dict(H=H.tolist(), outline_residual_m=outline_res, landmarks=lm, errors_m=errors, regions=regions, mask=out, u0=u0,
                fractions=fractions, measures=dict(panel={k: float(v) for k, v in real.items()}, atlas={k: float(v) for k, v in ours.items()}),
                box_atlas_px=[float(au0), float(av1), float(au1), float(av0)], alpha_png=a, photo_ink=ink)


# ---------------- BACK EYE ----------------
def frame_to_pattern(xy):
    f = FRAME; x, y = np.asarray(xy, float).T
    xv = (x - f['cb_x']) / (f['seam_x'] - f['cb_x']) * UAX
    z = -BACK_DROP - (y - f['neck_y']) / (f['hem_y'] - f['neck_y']) * (-BACK_DROP - HEM)
    return np.stack([xv, z], -1)


def tps_fit(src, dst, lam):
    src, dst = np.asarray(src, float), np.asarray(dst, float); n = len(src)
    r = np.hypot(*(src[:, None] - src[None]).transpose(2, 0, 1)); K = np.where(r > 0, r * r * np.log(r + 1e-12), 0)
    P = np.hstack([np.ones((n, 1)), src]); A = np.zeros((n + 3, n + 3)); A[:n, :n] = K + lam * np.eye(n); A[:n, n:] = P; A[n:, :n] = P.T
    sol = np.linalg.solve(A, np.vstack([dst, np.zeros((3, 2))])); return src, sol


def tps_eval(model, pts):
    src, sol = model; pts = np.asarray(pts, float); n = len(src); out = np.empty_like(pts)
    for i in range(0, len(pts), 1 << 20):
        p = pts[i:i + (1 << 20)]; r = np.hypot(p[:, None, 0] - src[None, :, 0], p[:, None, 1] - src[None, :, 1])
        K = np.where(r > 0, r * r * np.log(r + 1e-12), 0)
        out[i:i + len(p)] = K @ sol[:n] + sol[n] + p @ sol[n + 1:]
    return out


EYE_TPS_LAMBDA = 2e-4   # regularised: landmarks read off a draped hanger frame (+-3 px) should pull, not pin, the warp


def register_eye(lam=EYE_TPS_LAMBDA):
    a = clean_mask(os.path.join(CP, 'print_eye_flat.png'))
    lm = {}
    for k, (band, fxy, rule, w) in EYE_LM.items():
        p_png = tuple(map(float, w)) if rule == 'fixed' else snap(a, w, rule)
        lm[k] = dict(band=band, frame=fxy, png=p_png, pattern_down=down(frame_to_pattern([fxy]))[0].tolist())
    ks = list(lm); tgt = np.array([lm[k]['pattern_down'] for k in ks]); png = np.array([lm[k]['png'] for k in ks])
    # ChatGPT drift is local (stars sit high, eye ~7% too tall for its width, lower-right claws short), so one similarity or
    # affine left 15-28 mm misses. Thin-plate spline (inverse: pattern -> png) through every landmark, regularised.
    model = tps_fit(tgt, png, lam); A = affine(png, tgt); m_per_px = math.sqrt(abs(np.linalg.det(A[:, :2])))
    fwd = tps_fit(png, tgt, lam * (1 / m_per_px) ** 2)                 # forward twin, only for reporting ours on the frame
    errors = {}
    res = tps_eval(model, tgt) - png
    for k, rr, f in zip(ks, res, tps_eval(fwd, png)):
        errors[k] = float(np.hypot(*rr) * m_per_px); lm[k]['fitted_down'] = f.tolist()
    u0, X, Z = pattern_grid(True)
    mp = tps_eval(model, np.stack([X.ravel(), Z.ravel()], 1)).astype(np.float32)
    out = cv2.remap(a.astype(np.float32), mp[:, 0].reshape(X.shape), mp[:, 1].reshape(X.shape), cv2.INTER_LANCZOS4, borderValue=0)
    t = np.clip((out - 0.3) / 0.4, 0, 1); out = t * t * (3 - 2 * t)
    bands = dict(tps_lambda=lam, affine_part=A.tolist())
    oy, ox = np.nonzero(out > 0.5); oxv = X[0, ox]; oz = -Z[oy, 0]
    fx = np.array([v['pattern_down'] for v in lm.values()]) * [1, -1]
    real = dict(x0=fx[:, 0].min(), x1=fx[:, 0].max(), top=fx[:, 1].max(), bot=fx[:, 1].min())
    ours = dict(x0=oxv.min(), x1=oxv.max(), top=oz.max(), bot=oz.min())
    BL = -BACK_DROP - HEM
    def fr(d): return dict(height_of_back_length=(d['top'] - d['bot']) / BL, width_of_half_back=(d['x1'] - d['x0']) / UAX,
                           top_below_neck=(-BACK_DROP - d['top']) / BL, gap_to_side_seam=(UAX - d['x1']) / UAX)
    ff, fa = fr(real), fr(ours)
    fractions = {k: dict(frame=float(ff[k]), atlas=float(fa[k]), rel_diff=float(abs(fa[k] - ff[k]) / abs(ff[k]))) for k in ff}
    au0, av0 = atlas_px(ours['x0'], ours['bot'], True); au1, av1 = atlas_px(ours['x1'], ours['top'], True)
    return dict(landmarks=lm, errors_m=errors, warp=bands, mask=out, u0=u0,
                box=dict(x0=float(ours['x0']), x1=float(ours['x1']), top=float(ours['top']), bot=float(ours['bot'])),
                fractions=fractions, measures=dict(frame={k: float(v) for k, v in real.items()}, atlas={k: float(v) for k, v in ours.items()}),
                box_atlas_px=[float(au0), float(av1), float(au1), float(av0)], alpha_png=a)


def main():
    fr, ey = register_front(), register_eye()
    full = np.zeros((S, S), np.float32)
    full[:, fr['u0']:fr['u0'] + S // 2] = fr['mask']; full[:, ey['u0']:ey['u0'] + S // 2] = np.maximum(full[:, ey['u0']:ey['u0'] + S // 2], ey['mask'])
    os.makedirs(os.path.join(R, 'tank_v3'), exist_ok=True)
    Image.fromarray((full * 255).round().astype(np.uint8)).save(os.path.join(R, 'tank_v3', 'print_mask_reg.png'))
    for name, d in (('print-front-reg.png', fr), ('print-eye-reg.png', ey)):
        al = (d['alpha_png'] * 255).round().astype(np.uint8); rgb = np.full(al.shape + (3,), 255, np.uint8)
        Image.fromarray(np.dstack([rgb, al])).save(os.path.join(R, '..', 'assets', name))
    strip = lambda d: {k: v for k, v in d.items() if k not in ('mask', 'alpha_png', 'photo_ink', 'u0')}
    fr_j = strip(fr); fr_j['regions'] = {k: {kk: vv for kk, vv in v.items() if kk not in ('mask', 'tps')} for k, v in fr['regions'].items()}
    json.dump(dict(front=fr_j, eye=strip(ey), ink=INK, frame=FRAME), open(os.path.join(R, 'print_registration.json'), 'w'), indent=1)
    print('front errors mm', {k: round(v * 1000, 1) for k, v in fr['errors_m'].items()})
    print('front fractions', json.dumps(fr['fractions'], indent=0))
    print('eye errors mm', {k: round(v * 1000, 1) for k, v in ey['errors_m'].items()})
    print('eye fractions', json.dumps(ey['fractions'], indent=0))
    print('outline residual mm', {k: round(v * 1000, 1) for k, v in fr['outline_residual_m'].items()})


if __name__ == '__main__':
    main()
