"""Task 54: split reference/stage_hero_ref.jpg into depth layers (RGBA + clean plates).
Run:  python -I website/_render/stage_layers.py   (cwd = repo root)
Masks = hand-placed polygons (no segmentation model available locally) + soft feather,
truss from a luminance key. Plates = cv2 inpaint placeholders until ChatGPT plates land in
_chatgpt_stage/plates/plate_<layer>.png (then those are used automatically, see apply_plates).
"""
import json, os, sys
import cv2, numpy as np

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
SRC = os.path.join(ROOT, 'reference', 'stage_hero_ref.jpg')
OUT = os.path.join(ROOT, 'website', 'assets', 'stage')
STAGE = os.path.join(ROOT, '_chatgpt_stage')
EV = os.path.join(ROOT, '_swarm', 'task-54')

img = cv2.imread(SRC)                      # BGR
H, W = img.shape[:2]

def poly(pts):
    m = np.zeros((H, W), np.uint8)
    cv2.fillPoly(m, [np.array(pts, np.int32)], 255)
    return m

def rect(x0, y0, x1, y1):
    return poly([(x0, y0), (x1, y0), (x1, y1), (x0, y1)])

def union(*ms):
    r = np.zeros((H, W), np.uint8)
    for m in ms: r = np.maximum(r, m)
    return r

# ---- L1 truss + fixtures ------------------------------------------------------------
lum = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY).astype(np.float32)
red = img[:, :, 2].astype(np.float32)
key = np.clip((np.maximum(lum, red * 0.55) - 60) / 40.0, 0, 1)      # bright truss tubes
truss_zone = union(rect(0, 0, W, 118), rect(0, 0, 24, 430))
truss = (key * (truss_zone > 0)).astype(np.float32)
truss = cv2.dilate(truss, np.ones((3, 3), np.uint8))
truss = cv2.GaussianBlur(truss, (0, 0), 0.8)
fixtures = union(
    rect(86, 94, 164, 130), rect(330, 104, 419, 140), rect(612, 112, 691, 144),
    rect(1108, 134, 1196, 170), rect(1379, 144, 1456, 176),                       # LED bars
    poly([(222, 108), (296, 108), (296, 186), (222, 186)]),
    poly([(480, 138), (546, 138), (546, 206), (480, 206)]),
    poly([(742, 150), (802, 150), (802, 214), (742, 214)]),
    poly([(976, 112), (1064, 112), (1064, 224), (976, 224)]),
    poly([(1213, 148), (1277, 148), (1277, 236), (1213, 236)]),
    poly([(1503, 148), (1579, 148), (1579, 242), (1503, 242)]))
# ---- people ------------------------------------------------------------------------------
L2 = union(
    poly([(278, 270), (282, 235), (300, 200), (335, 182), (370, 188), (385, 215), (392, 258), (425, 262),
          (445, 290), (450, 345), (440, 360), (400, 400), (310, 400), (290, 370), (285, 300)]),       # 23 jersey
    poly([(225, 345), (250, 340), (275, 350), (290, 385), (300, 430), (250, 470), (215, 440), (210, 390)]),
    poly([(385, 375), (420, 355), (470, 350), (520, 335), (580, 325), (610, 340), (625, 365), (650, 372),
          (690, 380), (715, 425), (722, 500), (700, 545), (545, 555), (470, 545), (420, 480), (395, 430)]),
    poly([(930, 440), (945, 395), (975, 375), (1010, 370), (1030, 365), (1065, 375), (1075, 420),
          (1085, 470), (1090, 540), (960, 540), (930, 520)]),
    poly([(1040, 300), (1045, 285), (1075, 270), (1110, 245), (1130, 240), (1165, 245), (1195, 225),
          (1230, 225), (1245, 245), (1250, 280), (1285, 300), (1300, 340), (1340, 335), (1345, 400),
          (1300, 420), (1230, 420), (1215, 380), (1180, 330), (1130, 330), (1100, 380), (1090, 400),
          (1060, 400), (1070, 340)]))
L3_parts = (
    poly([(715, 425), (718, 385), (740, 345), (770, 322), (805, 316), (812, 335), (790, 355), (780, 372),
          (803, 360), (835, 352), (865, 365), (870, 395), (885, 420), (890, 470), (885, 520), (860, 535),
          (760, 540), (745, 500), (740, 450)]),                                                    # DJ
    poly([(540, 555), (560, 546), (700, 540), (880, 535), (1090, 545), (1092, 626), (700, 630), (560, 612)]))  # booth
L4 = union(
    poly([(150, 370), (145, 330), (170, 300), (210, 298), (240, 320), (248, 350), (240, 385), (235, 400),
          (275, 412), (310, 425), (335, 440), (325, 455), (280, 452), (250, 470), (255, 520), (260, 590),
          (245, 620), (210, 640), (120, 640), (115, 590), (130, 480), (140, 420)]),                # white tee
    poly([(345, 380), (365, 365), (395, 365), (420, 380), (430, 400), (455, 430), (470, 470), (460, 530),
          (445, 610), (420, 660), (330, 660), (300, 560), (310, 470), (330, 420)]),                # black tee
    poly([(1105, 420), (1110, 360), (1130, 330), (1155, 328), (1175, 350), (1185, 395), (1195, 400),
          (1210, 430), (1215, 500), (1180, 560), (1180, 690), (1100, 690), (1097, 580), (1085, 510),
          (1095, 460)]),
    poly([(1180, 400), (1205, 375), (1240, 368), (1262, 385), (1275, 420), (1285, 470), (1310, 540),
          (1325, 600), (1300, 640), (1260, 680), (1200, 690), (1185, 600), (1180, 500)]),
    poly([(1340, 400), (1360, 370), (1385, 350), (1410, 340), (1420, 330), (1415, 320), (1440, 325),
          (1435, 350), (1430, 380), (1450, 440), (1465, 520), (1470, 590), (1440, 650), (1390, 690),
          (1350, 690), (1345, 600), (1335, 500), (1300, 420)]))
sky = [(0, 640), (60, 610), (130, 605), (200, 625), (215, 660), (260, 700), (300, 680), (340, 630), (420, 620),
       (500, 630), (570, 660), (620, 685), (640, 660), (690, 655), (730, 675), (760, 720), (790, 650),
       (840, 625), (870, 700), (940, 680), (1000, 640), (1040, 610), (1090, 650), (1130, 700), (1230, 720),
       (1280, 690), (1340, 680), (1370, 690), (1400, 700), (1450, 740), (1500, 760), (1600, 750)]
def below(off):
    return poly([(x, y + off) for x, y in sky] + [(W, H), (0, H)])
L5_all = below(0)
L5b = below(110)                       # near audience heads
L5a = cv2.subtract(L5_all, L5b)        # far audience band

def soft(m, sig=1.6):
    return cv2.GaussianBlur(m.astype(np.float32) / 255.0, (0, 0), sig)

MATTE = os.path.join(STAGE, 'matte_people.png')   # BiRefNet (stage_matte.py); polygons are the fallback
def matted(region, booth=None, grow=15):
    """People alpha = BiRefNet matte limited to the (grown) hand region so each person lands on one layer.
    Grown region keeps hair/arm edges the polygon missed; polygon core is unioned so no hole if the model misses."""
    if not os.path.exists(MATTE):
        return soft(region)
    mt = cv2.imread(MATTE, cv2.IMREAD_GRAYSCALE).astype(np.float32) / 255.0
    reg = cv2.dilate(region, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * grow + 1, 2 * grow + 1)))
    reg = cv2.GaussianBlur(reg.astype(np.float32) / 255.0, (0, 0), 4)
    a = mt * reg
    core = cv2.erode(region, np.ones((9, 9), np.uint8))
    a = np.maximum(a, soft(core, 2.0) * np.where(mt > 0.15, 1, 0).astype(np.float32))  # fill model pinholes inside the hand core
    if booth is not None:
        a = np.maximum(a, soft(booth))
    return np.clip(a, 0, 1)
L3_DJ, L3_BOOTH = L3_parts
alpha = {
    'L1_truss':   np.maximum(truss, soft(fixtures, 1.2)),
    'L2_backrow': matted(L2), 'L3_dj': matted(L3_DJ, L3_BOOTH), 'L4_front': matted(L4),
    'L5a_aud_far': soft(L5a, 2.2), 'L5b_aud_near': soft(L5b, 2.2),
}
order = ['L1_truss', 'L2_backrow', 'L3_dj', 'L4_front', 'L5a_aud_far', 'L5b_aud_near']
depth_m = {'L0_backdrop': 30.0, 'L1_truss': 12.0, 'L2_backrow': 9.0, 'L3_dj': 7.5, 'L4_front': 6.2,
           'L5a_aud_far': 4.2, 'L5b_aud_near': 2.6}

def hole_mask(names):
    m = np.zeros((H, W), np.float32)
    for n in names: m = np.maximum(m, alpha[n])
    m = (m > 0.5).astype(np.uint8) * 255   # core only: soft fringe stays in the plate so recombination is exact
    return cv2.dilate(m, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (3, 3)))

def fill(names, tag):
    """Placeholder clean plate: original with the listed layers' areas removed + inpainted."""
    p = os.path.join(STAGE, 'plates', 'plate_%s.png' % tag)
    if os.path.exists(p):
        pl = cv2.imread(p)
        if pl is not None:
            if pl.shape[:2] != (H, W): pl = cv2.resize(pl, (W, H), interpolation=cv2.INTER_LANCZOS4)
            return pl, 'chatgpt'
    hm = hole_mask(names)
    return cv2.inpaint(img, hm, 6, cv2.INPAINT_TELEA), 'inpaint-placeholder'

def main():
    os.makedirs(OUT, exist_ok=True)
    os.makedirs(os.path.join(OUT, 'plates'), exist_ok=True)
    os.makedirs(os.path.join(STAGE, 'refs'), exist_ok=True)
    layers, plate_src = [], {}
    # L0 backdrop = everything removed, then filled
    p0, src0 = fill(order, 'L0_backdrop')
    cv2.imwrite(os.path.join(OUT, 'L0_backdrop.png'), p0)
    plate_src['L0_backdrop'] = src0
    layers.append(dict(layer='L0_backdrop', file='L0_backdrop.png', plate=None, depth_m=depth_m['L0_backdrop'],
                       parallax_order=0, opaque=True, note='smoke + back wall, people/truss/fixtures removed'))
    for i, n in enumerate(order, start=1):
        a = alpha[n]
        rgba = np.dstack([img, (a * 255 + .5).astype(np.uint8)])
        cv2.imwrite(os.path.join(OUT, n + '.png'), rgba)
        # plate behind this layer = scene with this layer AND all nearer layers removed (what the camera
        # would see if this layer were absent), minus nothing farther.
        pl, src = fill(order[i - 1:], 'behind_' + n)
        cv2.imwrite(os.path.join(OUT, 'plates', 'plate_behind_%s.png' % n), pl)
        plate_src['behind_' + n] = src
        layers.append(dict(layer=n, file=n + '.png', plate='plates/plate_behind_%s.png' % n,
                           depth_m=depth_m[n], parallax_order=i, opaque=False,
                           bbox=[int(v) for v in cv2.boundingRect((a > 0.02).astype(np.uint8))]))
        # upload refs for ChatGPT: original with the hole painted magenta + the binary mask
        hm = hole_mask(order[i - 1:])
        ref = img.copy(); ref[hm > 0] = (255, 0, 255)
        cv2.imwrite(os.path.join(STAGE, 'refs', 'ref_behind_%s_holes.png' % n), ref)
        cv2.imwrite(os.path.join(STAGE, 'refs', 'ref_behind_%s_mask.png' % n), hm)
    cv2.imwrite(os.path.join(STAGE, 'refs', 'original.png'), img)
    # recombine: L0 then layers back to front, over black
    def recombine(base):
        comp = base.astype(np.float32)
        for n in order:
            a = alpha[n][:, :, None]
            comp = comp * (1 - a) + img.astype(np.float32) * a
        comp = np.clip(comp + .5, 0, 255).astype(np.uint8)
        mse = float(np.mean((comp.astype(np.float32) - img.astype(np.float32)) ** 2))
        return comp, (99.0 if mse == 0 else 10 * np.log10(255.0 ** 2 / mse))
    # decomposition fidelity: layers over the deterministic inpaint backdrop (independent of generated plates)
    ph = cv2.inpaint(img, hole_mask(order), 6, cv2.INPAINT_TELEA)
    comp_ph, psnr = recombine(ph)
    cv2.imwrite(os.path.join(EV, 'recombined.png'), comp_ph)
    # as shipped: layers over whatever L0 plate is in use (ChatGPT plate differs from the photo in the hidden areas by design)
    comp_act, psnr_act = recombine(p0)
    cv2.imwrite(os.path.join(EV, 'recombined_with_L0_plate.png'), comp_act)
    meta = dict(source='reference/stage_hero_ref.jpg', size=[W, H], units='metres from viewer (estimated)',
                layers=layers, plate_source=plate_src, recombine_psnr_db=round(float(psnr), 2),
                recombine_psnr_with_shipped_L0_db=round(float(psnr_act), 2),
                mask_method='people L2/L3/L4 = BiRefNet-general matte (rembg, 2x upscaled input) limited to grown hand regions; '
                            'booth, audience bands = hand polygons; truss = luminance key')
    json.dump(meta, open(os.path.join(OUT, 'layers.json'), 'w'), indent=2)
    print('PSNR', psnr, plate_src)
    # contact sheet: each layer over checker + alpha
    tiles = []
    chk = (np.indices((H, W)).sum(0) // 20 % 2 * 40 + 30).astype(np.uint8)
    chk = np.dstack([chk] * 3).astype(np.float32)
    for n in ['L0_backdrop'] + order:
        if n == 'L0_backdrop':
            t, al = p0.astype(np.float32), np.ones((H, W), np.float32)
        else:
            al = alpha[n]; t = img.astype(np.float32) * al[:, :, None] + chk * (1 - al[:, :, None])
        tiles.append(cv2.resize(np.clip(t * 1.6, 0, 255).astype(np.uint8), (533, 300)))
        tiles.append(cv2.cvtColor(cv2.resize((al * 255).astype(np.uint8), (533, 300)), cv2.COLOR_GRAY2BGR))
    rows = [np.hstack(tiles[i:i + 4]) for i in range(0, len(tiles), 4)]
    if len(rows[-1][0]) != len(rows[0][0]):
        pad = np.zeros((300, rows[0].shape[1] - rows[-1].shape[1], 3), np.uint8)
        rows[-1] = np.hstack([rows[-1], pad])
    cv2.imwrite(os.path.join(EV, 'contact_sheet.jpg'), np.vstack(rows), [cv2.IMWRITE_JPEG_QUALITY, 90])

if __name__ == '__main__':
    main()
