"""Textures for the SURGE console (system python + PIL + numpy). Run: python make_textures.py [outdir]

top_plate.png covers the whole footprint (planar: u=(x+HW)/W, v=(y+HD)/D) and is used by the plate,
the screen pod and the button caps, so legends land exactly on their controls.
"""
import json, math, os, sys, random
import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageFilter, ImageChops
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import console_core as cc
import legend_core

HERE = os.path.dirname(os.path.abspath(__file__))
FONTS = os.path.join(HERE, '..')
LOGO = os.path.join(HERE, '..', '..', '..', 'reference', 'brand', 'surge_logo_client_OFFICIAL.jpg')
out = sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, 'tex')
os.makedirs(out, exist_ok=True)

PXMM = 5.6265
TW, TH = int(round(cc.W * PXMM)), int(round(cc.D * PXMM))
BONE, RED, GREY, DIM = (226, 222, 212), (227, 20, 31), (128, 128, 134), (72, 72, 78)
MICH = 'Michroma.ttf'
ABBR = {'PING PONG': 'PING PONG', 'SLIP ROLL': 'SLIP ROLL', 'VINYL BRAKE': 'BRAKE'}
_fc = {}


def P(x, y):
    return ((x + cc.HW) * PXMM, (cc.HD - y) * PXMM)


def font(mm):
    k = max(8, int(round(mm * PXMM)))
    if k not in _fc:
        _fc[k] = ImageFont.truetype(os.path.join(FONTS, MICH), k)
    return _fc[k]


INK_CLASSES = {BONE: 'bone', RED: 'red', GREY: 'grey', DIM: 'dim'}
CHANNELS = ('bone', 'red', 'grey', 'dim')       # print_sdf channel order (R, G, B, A)
PLATE_IMG = None
REC = []                                         # everything painted on the plate print, replayable at any scale (render_ink)


class Rec:
    """ImageDraw that remembers every call, so the same print can be painted again at 2.5x or 4x the detail."""
    def __init__(self, d):
        self._d = d

    def __getattr__(self, name):
        fn = getattr(self._d, name)

        def call(*a, **kw):
            REC.append((name, a, kw))
            return fn(*a, **kw)
        return call


def _sc(v, k):
    if isinstance(v, (list, tuple)):
        return [_sc(x, k) for x in v]
    return v * k


def _replay(d, name, a, kw, k):
    """one recorded ImageDraw call on a mask at k x the picture: coordinates, widths and radii scaled, colour -> 255."""
    kw = dict(kw)
    for key in ('fill', 'outline'):
        if kw.get(key) is not None:
            kw[key] = 255
    if 'width' in kw:
        kw['width'] = max(1, int(round(kw['width'] * k)))
    if 'radius' in kw:
        kw['radius'] *= k
    getattr(d, name)(*[_sc(x, k) if i == 0 else x for i, x in enumerate(a)], **kw)


def _ink_class(name, a, kw):
    c = kw.get('fill') if kw.get('fill') is not None else kw.get('outline')
    if c is None and name == 'line':
        c = BONE
    return INK_CLASSES.get(tuple(c)) if c is not None else None


LAST = {}   # the final layout of the last plate(): placed labels, obstacles, stats (the tests read it)
LABELS, MARKS = [], []   # legends wait for the growth pass; MARKS = what they must not run into (mm rects)


def _rect(x0, y0, x1, y1, pad=0.2):
    return (min(x0, x1) - pad, min(y0, y1) - pad, max(x0, x1) + pad, max(y0, y1) + pad)


CONDENSE = 0.72          # legends are Michroma squeezed to 72 % width: the same letterforms, 28 % less room
STROKE = 1
# shorter spellings tried when the full word cannot clear its neighbours (tier 1 only needs the name to be recognisable)
ALTS = {'QUANTIZE': ['QUANT'], 'PORTABLE': ['PORT'], 'TALKOVER': ['TALK'], 'HEADPHONES': ['PHONES'], 'VINYL SPEED ADJ': ['SPEED ADJ'],
        'JOG ADJUST': ['JOG ADJ'], 'TRACK SEARCH': ['SEARCH'], 'DIRECTION': ['DIR'], 'MASTER TEMPO': ['M.TEMPO'], 'HEADPHONES LINK': ['LINK'],
        'CROSSFADER CURVE': ['CURVE'], 'PAD MODE': ['MODE'], 'HOT CUE  [DELETE]': ['DELETE'], 'SOUND COLOR FX': ['COLOR FX'],
        'CUE/LOOP CALL': ['CALL'], 'RELOOP / EXIT': ['RELOOP']}


def text(d, x, y, s, size=1.9, fill=BONE, anchor='mm', tier=1, **kw):
    LABELS.append(dict(s=s, cx=x, cy=y, size=size, fill=fill, anchor=anchor, inside=None, tier=tier, alts=list(ALTS.get(s, [])), **kw))


def line(d, pts, fill=BONE, w=2):
    d.line([P(*p) for p in pts], fill=fill, width=w)
    for a, b in zip(pts, pts[1:]):
        MARKS.append(_rect(a[0], a[1], b[0], b[1]))


def rrect(d, x0, y0, x1, y1, r=2.0, outline=GREY, w=2, fill=None):
    d.rounded_rectangle([P(x0, y1), P(x1, y0)], radius=int(r * PXMM), outline=outline, width=w, fill=fill)
    MARKS.extend([_rect(x0, y0, x1, y0), _rect(x0, y1, x1, y1), _rect(x0, y0, x0, y1), _rect(x1, y0, x1, y1)])


def footprints():
    """(button caps the text may sit inside, everything a free legend must clear)."""
    caps, solid = [], []
    for c in cc.build():
        x, y, k = c['x'], c['y'], c['kind']
        if k == 'screen':
            continue
        if k in ('jog', 'jogdisp'):
            r = cc.JOG_BASE_R                    # a disc, as an octagon of three rects (a square would swallow the corner legends)
            for hx, hy in ((.92, .38), (.38, .92), (.7, .7)):
                solid.append((x - r * hx, y - r * hy, x + r * hx, y + r * hy))
            continue
        w, h = cc.kind_size(c)
        if k == 'knob':
            r = w / 2 + 3.0                      # cap and its dot ring; the lower corners stay free for the range legends
            solid.append((x - r, y - r * .62, x + r, y + r))
            solid.append((x - w / 2 - .4, y - w / 2 - .4, x + w / 2 + .4, y + w / 2 + .4))
        else:
            solid.append((x - w / 2, y - h / 2, x + w / 2, y + h / 2))
        if k in ('btn', 'btn_big', 'pad'):
            caps.append((x - w / 2 + .6, y - h / 2 + .6, x + w / 2 - .6, y + h / 2 - .6))
    return caps, solid


def _px_box(a, size, s):
    """ink box of a legend in texture pixels relative to its anchor point: (l, t, r, b), y down, condensed, stroke included."""
    l, t, r, b = font(size).getbbox(s, anchor=a['anchor'], stroke_width=STROKE)
    return l * CONDENSE, t, r * CONDENSE, b


def ink_box(a, size, s):
    """the same box in plate mm (y up) at the label's position."""
    l, t, r, b = _px_box(a, size, s)
    return (a['cx'] + l / PXMM, a['cy'] - b / PXMM, a['cx'] + r / PXMM, a['cy'] - t / PXMM)


def draw_label(img, a, scale=1.0, record=False):
    """paint one legend: Michroma into a mask, squeezed to CONDENSE width, composited in the label colour.
    scale > 1 paints the same legend (same size, same place, same stroke weight) at `scale` x the picture's detail."""
    if scale == 1.0:
        k, st = font(a['size']), STROKE
    else:
        k, st = ImageFont.truetype(os.path.join(FONTS, MICH), max(8, int(round(a['size'] * PXMM * scale)))), STROKE * scale
    s = a['s']
    l, t, r, b = k.getbbox(s, anchor=a['anchor'], stroke_width=st)
    l, t, r, b = int(math.floor(l)), int(math.floor(t)), int(math.ceil(r)), int(math.ceil(b))
    m = Image.new('L', (r - l + 2, b - t + 2), 0)
    ImageDraw.Draw(m).text((-l + 1, -t + 1), s, font=k, fill=255, anchor=a['anchor'], stroke_width=st, stroke_fill=255)
    m = m.resize((max(1, int(round(m.width * CONDENSE))), m.height), Image.LANCZOS)
    px, py = P(a['cx'], a['cy'])
    px, py = px * scale, py * scale
    pos = (int(round(px + (l - 1) * CONDENSE)), int(round(py + t - 1)))
    if isinstance(img, dict):                         # a set of class masks (render_ink)
        img[INK_CLASSES[tuple(a['fill'])]].paste(255, pos, m)
    else:
        img.paste(Image.new('RGB', m.size, a['fill']), pos, m)
    if record:
        REC.append(('label', dict(a), {}))


def paint_labels(img, target=3.6):
    """Fit every legend into the free room around it (no label touches another label or a control), then paint."""
    caps, solid = footprints()
    for a in LABELS:
        a['inside'] = next((r for r in caps if r[0] < a['cx'] < r[2] and r[1] < a['cy'] < r[3]), None)
    before = [a['size'] for a in LABELS]
    obstacles = solid + MARKS
    legend_core.fit(LABELS, obstacles, ink_box, max_size=target, pad=0.7, gap=1.0)
    for a in LABELS:
        if a['placed']:
            draw_label(img, a, record=True)
    # independent check of the result: ink boxes of the placed legends vs every other legend and every control / rule / logo
    # (a legend inside its own button cap is allowed to overlap that cap, nothing else)
    live = [a for a in LABELS if a['placed']]
    boxes = [ink_box(a, a['size'], a['s']) for a in live]
    pairs = [(live[i]['s'], live[j]['s']) for i in range(len(live)) for j in range(i + 1, len(live)) if legend_core.hits(boxes[i], boxes[j], 0.05)]
    own = lambda a, o: a['inside'] and o[0] <= a['cx'] <= o[2] and o[1] <= a['cy'] <= o[3]
    vs_obst = [(a['s'], k) for a, b in zip(live, boxes) for k, o in enumerate(obstacles) if legend_core.hits(b, o, 0.05) and not own(a, o)]
    failed = [a['s'] for a in legend_core.failed(LABELS)]
    after = [a['size'] for a in live if a['tier'] == 1]
    med = lambda v: sorted(v)[len(v) // 2] if v else 0
    stats = dict(labels=len(LABELS), placed=len(live), dropped_secondary=[a['s'] for a in LABELS if not a['placed'] and a['tier'] == 2],
                 failed_primary=failed, label_label_overlaps=len(pairs), label_obstacle_overlaps=len(vs_obst),
                 primary_median_mm=round(med(after), 2), primary_min_mm=round(min(after), 2) if after else 0,
                 rows=[dict(text=a['s'], tier=a['tier'], placed=a['placed'], mm=a.get('size'), cx=round(a['cx'], 2), cy=round(a['cy'], 2),
                            box=[round(v, 2) for v in ink_box(a, a['size'], a['s'])] if a['placed'] else None) for a in LABELS])
    LAST.update(labels=list(live), obstacles=list(obstacles), stats=stats)
    with open(os.path.join(out, 'legends.json'), 'w', encoding='utf-8') as f:
        json.dump(stats, f, indent=1)
    print('legends', ascii({k: v for k, v in stats.items() if k != 'rows'}))
    LABELS.clear()
    MARKS.clear()


def logo_alpha():
    """Official wordmark as alpha masks ('surge', 'Syndicate') from the client's JPEG."""
    g = Image.open(LOGO).convert('L')
    lut = [0 if v < 70 else 255 if v > 190 else int((v - 70) * 255 / 120) for v in range(256)]
    out_ = []
    for box in ((55, 318, 790, 585), (290, 586, 505, 642)):
        a = g.crop(box).point(lut)
        a = a.resize((a.width * 4, a.height * 4), Image.LANCZOS)
        out_.append(a.crop(a.getbbox()))
    return out_


def paste_logo(img, mask, x, y, width_mm, fill=BONE, ppm=PXMM, center=None):
    w = int(width_mm * ppm)
    h = int(mask.height * w / mask.width)
    m = mask.resize((w, h), Image.LANCZOS)
    cx, cy = center if center else P(x, y)
    img.paste(Image.new('RGB', m.size, fill), (int(cx - w / 2), int(cy - h / 2)), m)
    if img is PLATE_IMG:
        REC.append(('logo', dict(mask=mask, cx=cx, cy=cy, w=w, fill=fill), {}))


def dots(d, x, y, r, n=11, a0=-135, a1=135, centre_red=False):
    for i in range(n):
        a = math.radians(a0 + (a1 - a0) * i / (n - 1))
        px, py = P(x + r * math.sin(a), y + r * math.cos(a))
        big = i in (0, n - 1) or (centre_red and i == n // 2)
        rr = (0.62 if big else 0.42) * PXMM
        d.ellipse([px - rr, py - rr, px + rr, py + rr], fill=RED if (centre_red and i == n // 2) else BONE)


def plate(surge, synd):
    rng = np.random.default_rng(7)
    streak = rng.normal(0, 1, (TH, 1)).astype(np.float32).repeat(TW, 1) * 1.3 + rng.normal(0, 0.7, (TH, TW)).astype(np.float32)
    arr = np.clip(13 + streak, 0, 255).astype(np.uint8)
    img = Image.fromarray(np.dstack([arr, arr, np.clip(arr.astype(np.int16) + 1, 0, 255).astype(np.uint8)]))
    global PLATE_IMG
    PLATE_IMG = img
    REC.clear()
    d = Rec(ImageDraw.Draw(img))
    C = {c['id']: c for c in cc.build()}

    # section titles / frames
    y_mic = C['mic_select']['y'] + 17
    line(d, [(-338, y_mic), (-262, y_mic)], DIM)
    line(d, [(-240, y_mic), (-168, y_mic)], DIM)
    text(d, -251, y_mic, 'MIC', 2.4)
    for a, b, lab in (('mic_eq_low', 'mic_eq_hi', 'EQ'), ('mic_level_1', 'mic_level_2', 'LEVEL')):
        text(d, (C[a]['x'] + C[b]['x']) / 2, C[a]['y'] + 13.2, lab, 2.0)
    for deck in (1, 2):
        p = 'd%d_' % deck
        a, b = C[p + 'mode_hotcue'], C[p + 'mode_beatjump']
        yy = a['y'] + 9.4
        mid = (a['x'] + b['x']) / 2
        for x0, x1 in ((a['x'] - 12, mid - 15), (mid + 15, b['x'] + 12)):
            line(d, [(x0, yy), (x1, yy)], DIM)
        text(d, mid, yy, 'PAD MODE', 1.9)
        yb = C[p + 'pad_5']['y'] - 15.5
        for x0, x1 in ((a['x'] - 12, mid - 21), (mid + 21, b['x'] + 12)):
            line(d, [(x0, yb), (x1, yb)], DIM)
        text(d, mid, yb, 'HOT CUE  [DELETE]', 1.7, GREY, tier=2)
        jog = C[p + 'jog_wheel']
        jx, jy = P(jog['x'], jog['y'])
        rr = (cc.JOG_BASE_R + 1.5) * PXMM
        d.ellipse([jx - rr, jy - rr, jx + rr, jy + rr], outline=DIM, width=2)
        text(d, jog['x'] - 70, jog['y'] - 66, '- REV', 2.0)
        text(d, jog['x'] + 70, jog['y'] - 66, 'FWD +', 2.0)
        text(d, jog['x'], jog['y'] + cc.JOG_BASE_R + 4.5, 'DECK %d' % deck, 2.4, RED)
        cl = C[p + 'call_prev']
        text(d, (cl['x'] + C[p + 'call_next']['x']) / 2, cl['y'], 'CALL', 1.6)
        text(d, (cl['x'] + C[p + 'call_next']['x']) / 2, cl['y'] - 7.4, 'LOOP', 1.6, RED)
        line(d, [(C[p + 'loop_in']['x'] + 11, cl['y']), (C[p + 'loop_out']['x'] - 11, cl['y'])], GREY)
        line(d, [(C[p + 'delete']['x'] + 7, cl['y']), (C[p + 'memory']['x'] - 5, cl['y'])], GREY)
        for n0, n1 in (('track_prev', 'track_next'), ('search_rev', 'search_fwd')):
            a_, b_ = C[p + n0], C[p + n1]
            rrect(d, a_['x'] - 7.6, a_['y'] - 7.6, b_['x'] + 7.6, b_['y'] + 7.6, r=7.6, outline=GREY)
        s_, m_ = C[p + 'sync'], C[p + 'master']
        rrect(d, s_['x'] - 7, s_['y'] - 7.2, m_['x'] + 7, m_['y'] + 7.2, r=1.5)

    for i, c in enumerate(cc.build()):
        if c.get('face') or c['kind'] in ('screen', 'jog', 'jogdisp'):
            continue
        x, y, k, lab, alt, cap = c['x'], c['y'], c['kind'], c['label'], c.get('alt', ''), c.get('cap_text', '')
        w, h = cc.kind_size(c)
        if k == 'knob':
            r = w / 2 + 2.6
            dots(d, x, y, r, centre_red=c.get('detent') is not None)
            if lab:
                text(d, x, y + r + 2.8, lab, 1.9)
            ends = {'trim': ('-∞', '+9'), 'eq_hi': ('-26', '+6'), 'eq_mid': ('-26', '+6'), 'eq_low': ('-26', '+6'),
                    'color': ('LOW', 'HI'), 'level_1': ('-∞', '0'), 'level_2': ('-∞', '0'), 'phones_mixing': ('CUE', 'MASTER'),
                    'phones_level': ('-∞', '0'), 'booth_monitor': ('-∞', '0'), 'beatfx_depth': ('MIN', 'MAX'),
                    'aux_trim': ('-∞', '+9'), 'master_level': ('-∞', '+5'), 'jog_adjust': ('LIGHT', 'HEAVY'),
                    'mic_eq_hi': ('-12', '+12'), 'mic_eq_low': ('-12', '+12')}
            for suf, (a, b) in sorted(ends.items(), key=lambda kv: -len(kv[0])):
                if c['id'].endswith(suf):
                    for s, ang in ((a, -147), (b, 147)):
                        t = math.radians(ang)
                        text(d, x + (r + 1.6) * math.sin(t) * 1.15, y + (r + 1.2) * math.cos(t), s, 1.35, GREY, tier=2)
                    break
        elif k == 'selector':
            n = len(c['positions'])
            a0, a1 = c['sweep']
            for j, s in enumerate(c['positions']):
                a = math.radians(a0 + (a1 - a0) * j / (n - 1))
                r = w / 2
                line(d, [(x + (r + .8) * math.sin(a), y + (r + .8) * math.cos(a)), (x + (r + 2.2) * math.sin(a), y + (r + 2.2) * math.cos(a))])
                anchor = 'mm' if abs(math.sin(a)) < .12 else ('rm' if math.sin(a) < 0 else 'lm')
                text(d, x + (r + 3.1) * math.sin(a), y + (r + 3.1) * math.cos(a), ABBR.get(s, s), 1.22, anchor=anchor, tier=2, min_size=0.95, max_nudge=2.4)
        elif k == 'fader':
            sl = c['slot'][1] if c['axis'] == 'y' else c['slot'][0]
            trav = sl / 2
            n = 21 if c['axis'] == 'y' else 9
            for j in range(n):
                t = -trav + sl * j / (n - 1)
                major = j in (0, (n - 1) // 2, n - 1)
                off0 = 3.0 if c['axis'] == 'y' else 6.5
                ln = 6.5 if major else 4.0
                for sgn in (-1, 1):
                    if c['axis'] == 'y':
                        line(d, [(x + sgn * off0, y + t), (x + sgn * (off0 + ln), y + t)], BONE if major else GREY)
                    else:
                        line(d, [(x + t, y + sgn * off0), (x + t, y + sgn * (off0 + ln * .7))], BONE if major else GREY)
            if c['id'].endswith('tempo'):
                rrect(d, x - 12, y - trav - 6, x + 12, y + trav + 6, r=4)
                text(d, x, y - trav - 9.5, 'TEMPO', 2.0)
                text(d, x - 9.5, y + trav + 2.5, '+', 2.4, RED)
                text(d, x - 9.5, y - trav - 2.5, '–', 2.4)
            if c['axis'] == 'x':
                text(d, x - 33, y, '< A', 2.6)
                text(d, x + 33, y, 'B >', 2.6)
            if c['ch']:
                text(d, x, y + trav + 8.5, lab, 5.0)
        elif k in ('btn', 'btn_big', 'pad'):
            if k == 'pad':
                rrect(d, x - w / 2 - 1.2, y - h / 2 - 1.2, x + w / 2 + 1.2, y + h / 2 + 1.2, r=2, outline=DIM)
                continue
            top = y + h / 2 + 2.9
            bot = y - h / 2 - 2.6
            if c['zone'] in ('pads',):
                if alt:
                    text(d, x, bot, alt, 1.45, RED, tier=2)
            elif c['id'].startswith('load_'):
                pass
            elif c['id'].startswith('br_') and c['zone'] == 'browse':
                if alt:
                    text(d, x, top, alt, 1.5, RED, tier=2)
            else:
                if lab:
                    dx = (C[c['id'].replace('call_prev', 'call_next').replace('track_prev', 'track_next').replace('search_rev', 'search_fwd').replace('sync', 'master')]['x'] - x) / 2 \
                        if c['deck'] and c['id'][3:] in ('call_prev', 'track_prev', 'search_rev', 'sync') else 0
                    text(d, x + dx, top + (0.9 if c['id'][3:] in ('call_prev', 'track_prev', 'search_rev', 'sync') else 0), lab, 1.65)
                if alt:
                    text(d, x, bot, alt, 1.4, RED, tier=2)
            if cap:
                size = 4.6 if k == 'btn_big' else (2.6 if len(cap) <= 3 else 2.0 if len(cap) <= 6 else 1.55)
                if len(cap) >= 6 and w < 13:
                    size = 1.45
                if c['zone'] in ('pads', 'scfx', 'browse'):
                    size = 1.55
                if c['zone'] == 'browse' and not c['id'].startswith('load_'):
                    size = 2.0 if h < 12 else 1.5
                if ' ' in cap and (c['zone'] == 'scfx' or (c['zone'] == 'browse' and h >= 12)):
                    a, b = cap.split(' ', 1)
                    text(d, x, y + 2.0, a, size)
                    text(d, x, y - 2.0, b, size)
                elif cap == '>/||':
                    px, py = P(x, y)
                    u = PXMM
                    d.polygon([(px - 6 * u, py - 4 * u), (px - 6 * u, py + 4 * u), (px - .5 * u, py)], fill=BONE)
                    for bx in (2.0, 4.6):
                        d.rectangle([px + bx * u, py - 4 * u, px + (bx + 1.4) * u, py + 4 * u], fill=BONE)
                else:
                    text(d, x, y, cap, size, anchor='mm')
        elif k == 'switch3':
            pos = c['positions']
            for j, s in enumerate(pos):
                text(d, x + (j - 1) * 9.0, y + h / 2 + (6.2 if j == 1 else 2.6), s, 1.35, anchor='mm', tier=2)
                px, py = P(x + (j - 1) * 3.0, y + h / 2 + .7)
                d.ellipse([px - 2, py - 2, px + 2, py + 2], fill=BONE)
            text(d, x, y - h / 2 - 3.6 if c['id'] == 'xf_curve' else y + h / 2 + 11.0, lab, 1.7)
        elif k == 'indicator':
            if lab:
                text(d, x, y + (-2.8 if c['id'] == 'aux_signal' else 3.0), lab, 1.3)

    # meter legends between the two channel meters
    m = C['ch1_meter']
    vals = ['15', '12', '9', '6', '3', '0', '-3', '-6', '-9', '-15', '-24']
    for j, v in enumerate(vals):
        yy = m['y'] + (5 - j) * m['pitch']
        for xx in (C['ch1_meter']['x'] + 5.6, C['ch2_meter']['x'] - 5.6):
            text(d, xx, yy, v, 1.25, GREY, tier=2)
    top = m['y'] + 6 * m['pitch']
    for s, xx in (('CH1', C['ch1_meter']['x']), ('MASTER', 0 + C['master_meter']['x']), ('CH2', C['ch2_meter']['x'])):
        text(d, xx, top + 9.2, s, 1.45)
    for xx in (C['ch1_meter']['x'] - 4.5, C['ch2_meter']['x'] + 4.5):
        line(d, [(xx, m['y'] - 6 * m['pitch']), (xx, top + 2)], DIM)
    # section names
    s1, s4 = C['scfx_space'], C['scfx_noise']
    text(d, C['scfx_param']['x'], (s1['y'] + s4['y']) / 2, 'SOUND COLOR FX', 1.9)
    text(d, C['phones_mixing']['x'], C['phones_cue']['y'] + 11.0, 'HEADPHONES', 1.8)
    text(d, C['usb_port_1']['x'], C['usb_port_1']['y'] + 14.6, 'USB 1', 1.9)
    text(d, C['usb_port_2']['x'], C['usb_port_2']['y'] + 14.6, 'USB 2', 1.9)
    text(d, C['load_1']['x'] + 7.3, C['load_1']['y'] + 7.6, 'LOAD', 1.7)

    # SURGE: official wordmark (client), mixer foot + right-hand shoulder
    for cx_, cy_, w_, m_ in ((0, cc.M(542, 1826)[1], 34, surge), (cc.M(888, 1975)[0], cc.M(888, 1975)[1], 24, synd), (cc.R(432, 135)[0], cc.R(432, 135)[1], 62, surge)):
        h_ = w_ * m_.height / m_.width
        MARKS.append((cx_ - w_ / 2, cy_ - h_ / 2, cx_ + w_ / 2, cy_ + h_ / 2))
    paste_logo(img, surge, 0, cc.M(542, 1826)[1], 34)
    paste_logo(img, synd, cc.M(888, 1975)[0], cc.M(888, 1975)[1], 24)
    lx, ly = cc.R(432, 135)
    paste_logo(img, surge, lx, ly, 62)
    paste_logo(img, synd, lx + 6, ly - 17.5, 26)
    line(d, [(lx - 30, ly - 25), (lx + 30, ly - 25)], RED, 3)
    paint_labels(img)
    img.save(os.path.join(out, 'top_plate.png'), optimize=True)


def render_ink(k):
    """the plate print painted again at k x the picture's detail, one 'L' mask per ink colour (255 = ink): {bone, red, grey, dim}."""
    from PIL import ImageChops
    size = (int(round(TW * k)), int(round(TH * k)))
    masks = {n: Image.new('L', size, 0) for n in CHANNELS}
    draws = {n: ImageDraw.Draw(m) for n, m in masks.items()}
    for name, a, kw in REC:
        if name == 'label':
            draw_label(masks, a, scale=k)
        elif name == 'logo':
            w = max(1, int(round(a['w'] * k)))
            h = max(1, int(round(a['mask'].height * w / a['mask'].width)))
            m = a['mask'].resize((w, h), Image.LANCZOS)
            masks[INK_CLASSES[tuple(a['fill'])]].paste(255, (int(a['cx'] * k - w / 2), int(a['cy'] * k - h / 2)), m)
        else:
            c = _ink_class(name, a, kw)
            if c is not None:
                _replay(draws[c], name, a, kw, k)
    return {n: np.asarray(m) for n, m in masks.items()}


SDF_RANGE_MM = 0.7        # distances are stored clamped to +-0.7 mm; 127/255 steps over that = 0.0055 mm per grey level


def _signed_distance(mask, band=1024, margin=24):
    """signed distance in px to the edge of a boolean mask (>0 outside), by horizontal bands with a margin (distances are clamped anyway)."""
    import cv2
    h = mask.shape[0]
    out = np.empty(mask.shape, np.float32)
    for y0 in range(0, h, band):
        a, b = max(0, y0 - margin), min(h, y0 + band + margin)
        m = mask[a:b]
        if not m.any():
            out[y0:min(h, y0 + band)] = 1e3
            continue
        mu = m.astype(np.uint8)
        d_out = cv2.distanceTransform(1 - mu, cv2.DIST_L2, cv2.DIST_MASK_PRECISE)
        d_in = cv2.distanceTransform(mu, cv2.DIST_L2, cv2.DIST_MASK_PRECISE)
        sd = np.where(m, -(d_in - 0.5), d_out - 0.5).astype(np.float32)
        out[y0:min(h, y0 + band)] = sd[y0 - a:y0 - a + min(band, h - y0)]
    return out


def print_sdf(k=2.5):
    """The plate print as four signed-distance channels (bone, red, grey, dim = R, G, B, A), 'outside' bright, 128 = the edge.
    Painted at k x the picture, distance-transformed there, then halved by 2x2 area: k/2 x the picture's px/mm."""
    masks = render_ink(k)
    hi_px_mm = PXMM * k
    r_px = SDF_RANGE_MM * hi_px_mm
    chans = []
    for n in CHANNELS:
        sd = _signed_distance(masks[n] > 127)
        H, W = sd.shape[0] // 2 * 2, sd.shape[1] // 2 * 2
        sd = sd[:H, :W].reshape(H // 2, 2, W // 2, 2).mean(axis=(1, 3))
        chans.append(np.clip(np.rint(255 * (0.5 + sd / (2 * r_px))), 0, 255).astype(np.uint8))
        masks[n] = None
    return dict(rgba=np.dstack(chans), px_per_mm=hi_px_mm / 2, range_mm=SDF_RANGE_MM)


def grain_tile(n=256, seed=11):
    """seamless brushed-metal tile: horizontal streaks at three scales + fine noise, mean ~13/255 like the plate it replaces."""
    rng = np.random.default_rng(seed)

    def rows(scale, amp):
        v = rng.normal(0, 1, n)
        if scale > 1:
            v = sum(np.roll(v, i) for i in range(scale)) / scale          # circular box blur: the tile still wraps
            v /= max(v.std(), 1e-6)
        return (v * amp)[:, None]
    g = 13 + rows(1, 0.9) + rows(4, 0.8) + rows(16, 0.6) + rng.normal(0, 0.55, (n, n))
    return np.clip(np.rint(g), 0, 255).astype(np.uint8)


def jog_top(n=1024, height_only=False):
    """Thorn-engraved platter: two vines with thorns where the RX3 has its grip dimples."""
    rng = random.Random(59)
    u = n / 1024.0                                   # every pixel measure below is for 1024; the same art at any n
    W = lambda w: max(1, int(round(w * u)))
    hgt = Image.new('L', (n, n), 0)
    d = ImageDraw.Draw(hgt)
    c, R = n / 2, n / 2
    for r in np.linspace(0.36, 0.62, 9):
        d.ellipse([c - r * R, c - r * R, c + r * R, c + r * R], outline=60, width=W(2))

    def vine(r0, amp, waves, phase, width, nth, ln):
        pts = []
        for i in range(721):
            a = math.radians(i / 2)
            r = (r0 + amp * math.sin(waves * a + phase)) * R
            pts.append((c + r * math.cos(a), c + r * math.sin(a)))
        d.line(pts, fill=255, width=W(width), joint='curve')
        for i in range(0, 720, nth):
            x, y = pts[i]
            dx, dy = pts[(i + 1) % 720][0] - x, pts[(i + 1) % 720][1] - y
            L = math.hypot(dx, dy) or 1
            tx, ty = dx / L, dy / L
            sg = 1 if (i // nth) % 2 else -1
            l = rng.uniform(*ln) * u
            d.polygon([(x - tx * 7 * u, y - ty * 7 * u), (x + tx * 7 * u, y + ty * 7 * u), (x - sg * ty * l + tx * 14 * u, y + sg * tx * l + ty * 14 * u)], fill=255)

    vine(0.79, 0.045, 16, 0.0, 8, 17, (24, 40))
    vine(0.79, -0.045, 16, 0.0, 5, 23, (18, 30))
    for r, w in ((0.93, 4), (0.66, 4)):
        d.ellipse([c - r * R, c - r * R, c + r * R, c + r * R], outline=170, width=W(w))
    hgt = hgt.filter(ImageFilter.GaussianBlur(1.1 * u))
    if height_only:
        return hgt
    h = np.asarray(hgt, dtype=np.float32) / 255
    gy, gx = np.gradient(h)
    k = 3.4
    nrm = np.dstack([-gx * k, gy * k, np.ones_like(h)])
    nrm /= np.linalg.norm(nrm, axis=2, keepdims=True)
    Image.fromarray(((nrm * .5 + .5) * 255).astype(np.uint8)).save(os.path.join(out, 'jog_top_normal.png'))
    col = np.full((n, n, 3), (26, 26, 29), np.float32) + h[..., None] * np.array([168, 168, 174], np.float32)
    yy, xx = np.mgrid[0:n, 0:n]
    rr = np.hypot(xx - c, yy - c) / R
    col[(rr > 0.958) & (rr < 0.978)] = RED
    Image.fromarray(np.clip(col, 0, 255).astype(np.uint8)).save(os.path.join(out, 'jog_top_color.png'))


def screen_ui(surge, w=1280, hh=800):
    im = Image.new('RGB', (w, hh), (6, 7, 9))
    d = ImageDraw.Draw(im)
    f = ImageFont.truetype(os.path.join(FONTS, MICH), 18)
    f2 = ImageFont.truetype(os.path.join(FONTS, MICH), 26)
    d.rectangle([0, 0, w, 56], fill=(16, 17, 20))
    paste_logo(im, surge, 0, 0, 1, ppm=110, center=(84, 28))
    d.text((w / 2, 28), 'PERFORMANCE', font=f, fill=GREY, anchor='mm')
    d.text((w - 20, 28), '-02:14', font=f2, fill=RED, anchor='rm')
    rng = np.random.default_rng(3)
    for row, (y0, col, hi) in enumerate(((66, (50, 112, 214), (170, 205, 255)), (366, (206, 22, 34), (255, 170, 150)))):
        d.text((16, y0 + 18), '%d   CHROME ROSARY' % (row + 1), font=f, fill=BONE, anchor='lm')
        d.text((w - 16, y0 + 18), '128.0 BPM   8A   +0.0%', font=f, fill=BONE, anchor='rm')
        beat = np.arange(0, w, 3)
        env = 0.34 + 0.5 * np.exp(-((beat % 74) / 16.0)) + rng.random(len(beat)) * 0.18
        env *= 0.75 + 0.25 * np.sin(beat / 170.0 + row)
        for x, e in zip(beat, env):
            a, b = int(e * 96), int(e * 46)
            d.line([(int(x), y0 + 140 - a), (int(x), y0 + 140 + a)], fill=col, width=2)
            d.line([(int(x), y0 + 140 - b), (int(x), y0 + 140 + b)], fill=hi, width=2)
        for x in range(20, w, 74):
            d.line([(x, y0 + 36), (x, y0 + 48)], fill=GREY, width=2)
        d.line([(w // 2, y0 + 36), (w // 2, y0 + 244)], fill=(255, 255, 255), width=3)
        d.rectangle([16, y0 + 252, w - 16, y0 + 284], fill=(18, 19, 24))
        for x in range(20, int(w * .58), 4):
            a = int(3 + rng.random() * 11)
            d.line([(x, y0 + 268 - a), (x, y0 + 268 + a)], fill=col, width=2)
        for j, ch in enumerate('ABCD'):
            x = 200 + j * 190
            d.polygon([(x, y0 + 250), (x + 16, y0 + 250), (x + 8, y0 + 262)], fill=(227, 20, 31) if j % 2 else BONE)
            d.text((x + 24, y0 + 252), ch, font=f, fill=BONE, anchor='lm')
    d.rectangle([0, 670, w, hh], fill=(14, 15, 18))
    for i, (s, v) in enumerate((('MASTER', '128.0'), ('QUANTIZE', '1'), ('BEAT FX', 'ECHO 3/4'), ('KEY', '8A'), ('TIME', '02:14'))):
        x = 16 + i * 252
        d.rounded_rectangle([x, 690, x + 236, 780], radius=8, outline=(70, 70, 78), width=2)
        d.text((x + 16, 712), s, font=f, fill=GREY, anchor='lm')
        d.text((x + 16, 752), v, font=f2, fill=BONE, anchor='lm')
    im.save(os.path.join(out, 'screen_ui.png'))


def jog_display(surge, n=512):
    im = Image.new('RGB', (n, n), (4, 4, 6))
    d = ImageDraw.Draw(im)
    c = n // 2
    d.ellipse([8, 8, n - 8, n - 8], outline=(60, 60, 66), width=6)
    d.arc([22, 22, n - 22, n - 22], -90, 130, fill=RED, width=16)
    f = ImageFont.truetype(os.path.join(FONTS, MICH), 72)
    f2 = ImageFont.truetype(os.path.join(FONTS, MICH), 28)
    d.text((c, 160), '02:14', font=f2, fill=BONE, anchor='mm')
    d.text((c, c - 8), '128.0', font=f, fill=BONE, anchor='mm')
    paste_logo(im, surge, 0, 0, 1, ppm=240, center=(c, 372))
    im.save(os.path.join(out, 'jog_display.png'))


if __name__ == '__main__':
    surge_, synd_ = logo_alpha()
    plate(surge_, synd_)
    # task 121: the print as distance fields (resolution-independent), a tiling grain, the jog relief as a 3072 px height map
    sdf = print_sdf()
    Image.fromarray(sdf['rgba'], 'RGBA').save(os.path.join(out, 'print_sdf.webp'), lossless=True, quality=100, method=6, exact=True)
    with open(os.path.join(out, 'print_sdf.json'), 'w') as f:
        json.dump(dict(width=int(sdf['rgba'].shape[1]), height=int(sdf['rgba'].shape[0]), px_per_mm=sdf['px_per_mm'], range_mm=sdf['range_mm'],
                       plate_mm=[cc.W, cc.D], channels=list(CHANNELS), colors={INK_CLASSES[c]: list(c) for c in INK_CLASSES}, grain_mm=32.0), f, indent=1)
    Image.fromarray(grain_tile(), 'L').save(os.path.join(out, 'grain.png'), optimize=True)
    jog_top(3072, height_only=True).save(os.path.join(out, 'jog_height.png'), optimize=True)
    jog_top()
    screen_ui(surge_)
    jog_display(surge_)
    a = Image.new('RGBA', surge_.size, (226, 222, 212, 0))
    a.putalpha(surge_)
    a.resize((640, int(640 * a.height / a.width)), Image.LANCZOS).save(os.path.join(out, 'front_logo.png'))
    for fn in sorted(os.listdir(out)):
        print(fn, os.path.getsize(os.path.join(out, fn)))
