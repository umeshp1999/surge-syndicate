"""SURGE DJ console: bpy-free layout + control registry (task 59).

Same layout, size and control set as the XDJ-RX3, original SURGE design.
All numbers are mm in the TOP frame: x right, y back (+y = away from the DJ), z up, origin = centre of
the 728.1 x 469.5 footprint, plate surface z = 0.

Positions were MEASURED on the top-panel diagram of the official manual (p19), at 600 dpi.
Three crops were measured; L()/M()/R() turn a crop pixel into mm. Labels/behaviour: research/08.
"""

W, D = 728.1, 469.5          # outer footprint (manual p122)
H_TOTAL = 118.4              # max external height
BODY_H = 68.0                # chassis below the plate
HW, HD = W / 2, D / 2
BODY_Y1 = 145.0              # back edge of the flat top plate (the screen pod reaches further back)
# screen pod (raised, tilted): front edge, back edge, z at both, half widths
POD_Y0, POD_Y1 = 64.0, 233.0
POD_Z0, POD_Z1 = 12.0, 49.0
POD_X0, POD_X1 = -125.0, 164.0
POD_OUTLINE = [(-125, 64), (125, 64), (164, 80), (164, 196), (125, 208), (125, 233), (-125, 233)]

_S = 1.4366                  # diagram px (crop/3) per mm
_CX, _CY = 721.0, 844.5      # diagram centre of the footprint


def _xy(origin, px, py):
    return (round((origin[0] + px / 3.0 - _CX) / _S, 2), round((_CY - origin[1] - py / 3.0) / _S, 2))


def L(px, py):               # left crop: MIC + deck 1
    return _xy((190, 630), px, py)


def M(px, py):               # middle crop: screen pod + mixer
    return _xy((540, 500), px, py)


def R(px, py):               # right crop: browse side + USB + deck 2
    return _xy((870, 630), px, py)


def mm(px):                  # crop pixels -> mm
    return round(px / 3.0 / _S, 2)


SCREEN = dict(x=M(542, 450)[0], y=M(542, 450)[1], w=217.0, h=136.0)
JOG_R = 83.0                 # platter radius
JOG_BASE_R = JOG_R + 3.0
JOG_Y = L(588, 860)[1]

RED = '#e3141f'
FX14 = ['DELAY', 'ECHO', 'PING PONG', 'SPIRAL', 'REVERB', 'TRANS', 'FILTER', 'FLANGER', 'PHASER', 'PITCH',
        'SLIP ROLL', 'ROLL', 'VINYL BRAKE', 'HELIX']
FX_CH = ['A', 'B', 'MIC', 'AUX', '1', '2', 'MASTER']


def surface_z(x, y):
    """Height of the top surface at (x, y): flat plate, or the tilted screen pod."""
    if y > POD_Y0 and POD_X0 <= x <= POD_X1:
        return POD_Z0 + (min(y, POD_Y1) - POD_Y0) * (POD_Z1 - POD_Z0) / (POD_Y1 - POD_Y0)
    return 0.0


def C(id, ref, kind, zone, pos, label, size=None, dia=None, **kw):
    d = dict(id=id, ref=ref if isinstance(ref, list) else [ref], kind=kind, zone=zone,
             x=pos[0], y=pos[1], label=label, deck=0, ch=0, tag='M')
    if size:
        d['w'], d['d'] = mm(size[0]), mm(size[1])
    if dia:
        d['diam'] = mm(dia)
    d.update(kw)
    return d


def build():
    L_ = []
    add = L_.append

    # ---- 2.1 MIC ------------------------------------------------------------
    add(C('mic_select', 'T1', 'switch3', 'mic', L(250, 183), 'MIC', size=(110, 60), positions=['OFF', 'ON', 'TALK OVER']))
    add(C('mic_indicator', 'T2', 'indicator', 'mic', L(312, 122), '', size=(8, 20), led='red'))
    for i, (n, r, lab, px) in enumerate((('mic_eq_low', 'T4', 'LOW', 455), ('mic_eq_hi', 'T3', 'HI', 585),
                                         ('mic_level_1', 'T5', 'MIC 1', 714), ('mic_level_2', 'T6', 'MIC 2', 844))):
        add(C(n, r, 'knob', 'mic', L(px, 183), lab, dia=62, h=14, rng=(-135, 135), detent=0 if i < 2 else None))

    # ---- 2.11 AUX -----------------------------------------------------------
    add(C('aux_select', 'A1', 'switch3', 'aux', M(197, 983), 'AUX', size=(72, 36), positions=['OFF', 'LINE', 'PORTABLE']))
    add(C('aux_signal', 'A2', 'indicator', 'aux', M(125, 1060), 'SIGNAL', size=(22, 8), led='red'))
    add(C('aux_trim', 'A3', 'knob', 'aux', M(197, 1103), 'TRIM', dia=64, h=14, rng=(-135, 135)))

    # ---- 2.2 browse + touch screen (on the tilted pod) ------------------------
    add(C('screen', 'T7', 'screen', 'browse', (SCREEN['x'], SCREEN['y']), '', w=SCREEN['w'], d=SCREEN['h'],
          notes='10.1in 16:10 touch screen; own plane, UV 0-1 for a canvas texture; 1280x800 [U]', tag='M/U'))
    for n, r, lab, px in (('source', 'T8', 'SOURCE', 153), ('browse', 'T9', 'BROWSE', 307), ('tag_list', 'T10', 'TAG LIST', 462),
                          ('playlist', 'T11', 'PLAYLIST', 617), ('search', 'T12', 'SEARCH', 772),
                          ('menu_utility', 'T13', 'MENU', 913)):
        add(C('br_' + n, r, 'btn', 'browse', M(px, 97), lab, size=(134, 38), h=2.6, cap_text=lab,
              alt='UTILITY' if n == 'menu_utility' else ''))
    add(C('br_back', 'T14', 'btn', 'browse', R(100, -122), 'BACK', size=(66, 70), h=3.0, cap_text='BACK'))
    add(C('br_tag_track', 'T15', 'btn', 'browse', R(180, -122), 'TAG TRACK', size=(66, 70), h=3.0, cap_text='TAG TRACK'))
    add(C('br_rotary', 'T16', 'encoder', 'browse', R(148, 6), '', dia=190, h=15, press=True))
    add(C('br_track_filter', 'T17', 'btn', 'browse', R(117, 140), 'TRACK FILTER', size=(62, 70), h=3.0, cap_text='TRACK FILTER'))
    add(C('br_shortcut', 'T18', 'btn', 'browse', R(184, 140), 'SHORTCUT', size=(62, 70), h=3.0, cap_text='SHORT CUT'))
    add(C('load_1', 'T19', 'btn', 'browse', R(122, 227), 'LOAD 1', size=(52, 42), h=3.0, led='red', cap_text='1'))
    add(C('load_2', 'T20', 'btn', 'browse', R(185, 227), 'LOAD 2', size=(52, 42), h=3.0, led='red', cap_text='2'))

    # ---- 2.3 USB ------------------------------------------------------------
    for k, px in ((1, 649), (2, 837)):
        add(C('usb_port_%d' % k, 'T%d' % (20 + k), 'jack_usb', 'usb', R(px, 130), 'USB %d' % k, size=(88, 90)))
        add(C('usb_ind_%d' % k, 'T%d' % (22 + k), 'indicator', 'usb', R(px, 196), '', size=(48, 9), led='red'))
        add(C('usb_stop_%d' % k, 'T%d' % (24 + k), 'btn', 'usb', R(px, 254), 'USB STOP', dia=44, h=3.0))
    add(C('master_rec', 'T27', 'btn', 'usb', R(998, 132), 'MASTER REC', dia=44, h=3.0, led='red', alt='WAKE UP'))
    add(C('track_mark', 'T28', 'btn', 'usb', R(998, 254), 'TRACK MARK', dia=44, h=3.0))

    # ---- 2.4-2.6 decks (identical layout, NOT mirrored) -----------------------
    # id, ref, label, alt, kind, crop-x left, crop-x right, crop-y, size (w,h) or dia, lit, cap text
    deck_ctl = [
        ('loop_in', 'D1', 'IN / 4 BEAT', 'IN ADJUST', 'btn', 236, 211, 388, 82, True, ''),
        ('loop_out', 'D2', 'OUT', 'OUT ADJUST', 'btn', 345, 320, 388, 82, True, ''),
        ('reloop', 'D3', 'RELOOP / EXIT', '', 'btn', 481, 452, 388, 60, True, ''),
        ('call_prev', 'D4a', 'CUE/LOOP CALL', '1/2X', 'btn', 665, 641, 389, 42, False, '<'),
        ('call_next', 'D4b', '', '2X', 'btn', 757, 732, 389, 42, False, '>'),
        ('delete', 'D5', 'DELETE', '', 'btn', 857, 833, 388, 60, True, ''),
        ('memory', 'D6', 'MEMORY', '', 'btn', 944, 919, 389, 42, True, ''),
        ('slip', 'D8', 'SLIP', '', 'btn', 146, 120, 527, 58, True, ''),
        ('quantize', 'D7', 'QUANTIZE', '', 'btn', 260, 234, 527, 58, True, ''),
        ('direction', 'D9', 'DIRECTION', '', 'btn', 145, 120, 642, (92, 50), True, 'REV'),
        ('track_prev', 'D10a', 'TRACK SEARCH', '', 'btn', 110, 84, 795, 54, False, '|<<'),
        ('track_next', 'D10b', '', '', 'btn', 182, 156, 795, 54, False, '>>|'),
        ('search_rev', 'D11a', 'SEARCH', '', 'btn', 110, 84, 924, 54, False, '<<'),
        ('search_fwd', 'D11b', '', '', 'btn', 182, 156, 924, 54, False, '>>'),
        ('shift', ['D12', 'P5'], '', '', 'btn', 146, 120, 1083, (88, 40), False, 'SHIFT'),
        ('cue', 'D13', '', '', 'btn_big', 173, 148, 1298, 148, True, 'CUE'),
        ('play', 'D14', 'PLAY / PAUSE', '', 'btn_big', 173, 148, 1496, 148, True, '>/||'),
        ('sync', 'D15', 'BEAT SYNC', 'INST.DOUBLES', 'btn', 988, 964, 760, (48, 48), True, 'SYNC'),
        ('master', 'D16', '', '', 'btn', 1057, 1031, 760, (48, 48), True, 'MASTER'),
        ('tempo_range', 'D17', 'TEMPO', '6/10/16/WIDE', 'btn', 1023, 998, 892, 44, True, ''),
        ('master_tempo', 'D18', 'MASTER TEMPO', '', 'btn', 1023, 998, 988, 44, True, ''),
    ]
    for deck, F, col in ((1, L, 5), (2, R, 6)):
        p = 'd%d_' % deck
        for row in deck_ctl:
            n, r, lab, alt, kind = row[:5]
            px, py, sz, lit, cap = row[col], row[7], row[8], row[9], row[10]
            kw = dict(size=sz) if isinstance(sz, tuple) else dict(dia=sz)
            add(C(p + n, r, kind, 'deck', F(px, py), lab, deck=deck, h=3.4 if kind == 'btn_big' else 3.0,
                  led='red' if lit else None, alt=alt, cap_text=cap, **kw))
        dx = 0 if deck == 1 else -28                       # right crop sits 28 px further left
        add(C(p + 'tempo', 'D19', 'fader', 'deck', F(1023 + dx, 1313), 'TEMPO', deck=deck, axis='y',
              travel=(-43.0, 43.0), cap=(mm(78), mm(85), 14), slot=(mm(10), mm(460)), home=0.0,
              notes='+ towards the deck top = faster (research/08)'))
        jog = F(588 + dx, 860)
        add(C(p + 'jog_wheel', 'J2', 'jog', 'jog', jog, 'JOG', deck=deck, diam=2 * JOG_R, h=20, touch=True,
              notes='touch top + outer ring; -REV / +FWD'))
        add(C(p + 'jog_display', 'J1', 'jogdisp', 'jog', jog, '', deck=deck, diam=56.0))
        add(C(p + 'jog_adjust', 'J3', 'knob', 'jog', F(866 + dx, 530), 'JOG ADJUST', deck=deck, dia=64, h=12, rng=(-135, 135)))
        add(C(p + 'vinyl_speed_adj', 'J4', 'btn', 'jog', F(1023 + dx, 527), 'VINYL SPEED ADJ.', deck=deck, dia=60, h=3.0, led='red'))
        add(C(p + 'jog_mode', 'J5', 'btn', 'jog', F(1023 + dx, 642), 'JOG MODE', deck=deck, size=(92, 50), h=3.0, led='red', cap_text='VINYL'))
        px_off = 0 if deck == 1 else -36
        for i, (n, r, lab, alt) in enumerate((('mode_hotcue', 'P1', 'HOT CUE', 'GATE CUE'), ('mode_beatloop', 'P2', 'BEAT LOOP', 'BEAT LOOP 2'),
                                              ('mode_sliploop', 'P3', 'SLIP LOOP', 'RELEASE FX'), ('mode_beatjump', 'P4', 'BEAT JUMP', 'BEAT JUMP 2'))):
            add(C(p + n, r, 'btn', 'pads', F(387 + 129.7 * i + px_off, 1289), '', deck=deck, size=(108, 32), h=2.6,
                  led='red', alt=alt, cap_text=lab))
        for i in range(8):
            rr, cc_ = divmod(i, 4)
            add(C(p + 'pad_%d' % (i + 1), 'P%d' % (6 + i), 'pad', 'pads', F(387 + 129 * cc_ + px_off, 1405 + 129 * rr),
                  'ABCDEFGH'[i], deck=deck, size=(100, 100), h=3.6, led='red', pad_index=i + 1))

    # ---- 2.7 channel strips ---------------------------------------------------
    for ch, x, meter_x, in_x in ((1, 392, 486, 197), (2, 693, 597, 887)):
        p = 'ch%d_' % ch
        add(C(p + 'input', 'C1', 'switch3', 'channel', M(in_x, 866), 'INPUT', ch=ch, size=(72, 36),
              positions=['DECK', 'LINE', 'PHONO']))
        for n, r, lab, py, dia, det in (('trim', 'C2', 'TRIM', 866, 64, None), ('eq_hi', 'C3', 'HI', 976, 68, 0),
                                        ('eq_mid', 'C4', 'MID', 1095, 68, 0), ('eq_low', 'C5', 'LOW', 1215, 68, 0),
                                        ('color', ['C6', 'S8'], 'COLOR', 1357, 92, 0)):
            add(C(p + n, r, 'knob', 'channel', M(x, py), lab, ch=ch, dia=dia, h=15, rng=(-135, 135), detent=det))
        add(C(p + 'cue', 'C7', 'btn', 'channel', M(x, 1459), '', ch=ch, size=(88, 40), h=3.0, led='red', cap_text='CUE'))
        add(C(p + 'meter', 'C8', 'meter', 'channel', M(meter_x, 1155), '', ch=ch, segs=11, pitch=mm(27), vertical=True, tag='M/U'))
        add(C(p + 'fader', 'C9', 'fader', 'channel', M(x, 1672), str(ch), ch=ch, axis='y', travel=(-22.0, 22.0),
              cap=(mm(90), mm(40), 13), slot=(mm(10), mm(232)), home=-22.0, notes='curve 1/2/3 (default 2)'))

    # ---- 2.8 master / crossfader -------------------------------------------------
    add(C('master_level', 'M3', 'knob', 'master', M(542, 866), 'LEVEL', dia=68, h=16, rng=(-135, 135)))
    add(C('master_meter', 'M4', 'meter', 'master', M(542, 1155), 'MASTER', segs=11, pitch=mm(27), vertical=True, tag='M/U'))
    add(C('master_clip', 'M5', 'indicator', 'master', M(542, 985), 'CLIP', size=(30, 8), led='red'))
    add(C('master_cue', 'p19', 'btn', 'master', M(542, 1459), 'MASTER', size=(88, 40), h=3.0, led='red', cap_text='CUE',
          notes='on the p19 diagram between the channel CUE buttons; not listed in research/08'))
    add(C('xf_curve', 'M2', 'switch3', 'master', M(542, 1667), 'CROSSFADER CURVE', size=(80, 44),
          positions=['THRU', 'SMOOTH', 'SHARP'], tag='M/U'))
    add(C('crossfader', 'M1', 'fader', 'master', M(542, 1937), '', axis='x', travel=(-22.0, 22.0),
          cap=(mm(45), mm(90), 14), slot=(mm(232), mm(10)), home=0.0, notes='A = deck 1, B = deck 2'))

    # ---- 2.9 sound color FX ----------------------------------------------------------
    for i, (n, lab) in enumerate((('space', 'SPACE'), ('dub_echo', 'DUB ECHO'), ('sweep', 'SWEEP'),
                                  ('noise', 'NOISE'), ('crush', 'CRUSH'), ('filter', 'FILTER'))):
        rr, cc_ = divmod(i, 3)
        add(C('scfx_' + n, 'S%d' % (i + 1), 'btn', 'scfx', M(124 + 72 * cc_, 1315 + 85 * rr), '', size=(56, 40), h=2.8,
              led='red', cap_text=lab, notes='one-of; selected blinks; press again = off'))
    add(C('scfx_param', 'S7', 'knob', 'scfx', M(197, 1500), 'PARAMETER', dia=64, h=15, rng=(-135, 135)))

    # ---- 2.10 beat FX -------------------------------------------------------------------
    add(C('beatfx_left', 'B1', 'btn', 'beatfx', M(843, 1095), 'BEAT', size=(46, 36), h=2.8, cap_text='<'))
    add(C('beatfx_right', 'B2', 'btn', 'beatfx', M(928, 1095), '', size=(46, 36), h=2.8, cap_text='>'))
    add(C('beatfx_tap', 'B3', 'btn', 'beatfx', M(887, 1176), '', dia=70, h=3.0, alt='AUTO', cap_text='TAP', led='red'))
    add(C('beatfx_select', 'B4', 'selector', 'beatfx', M(888, 1304), '', dia=64, h=13, positions=FX14, sweep=(-150, 150)))
    add(C('beatfx_channel', 'B5', 'selector', 'beatfx', M(888, 1420), '', dia=64, h=13, positions=FX_CH, sweep=(-105, 90),
          tag='M/U', notes='7 positions as drawn on p19'))
    add(C('beatfx_time', 'B6', 'knob', 'beatfx', M(888, 1547), 'TIME', dia=60, h=16, rng=(-135, 135)))
    add(C('beatfx_depth', 'B7', 'knob', 'beatfx', M(888, 1707), 'LEVEL / DEPTH', dia=66, h=15, rng=(-135, 135)))
    add(C('beatfx_onoff', 'B8', 'btn', 'beatfx', M(887, 1842), 'ON / OFF', dia=100, h=3.4, led='red', notes='blinks while on'))

    # ---- 2.11 headphones / booth -----------------------------------------------------------
    add(C('phones_cue', 'H1', 'btn', 'phones', M(122, 1613), 'LINK', size=(44, 36), h=2.8, led='red', cap_text='CUE'))
    add(C('phones_mixing', 'H2', 'knob', 'phones', M(197, 1687), 'MIXING', dia=64, h=15, rng=(-135, 135)))
    add(C('phones_level', 'H3', 'knob', 'phones', M(197, 1810), 'LEVEL', dia=64, h=15, rng=(-135, 135)))
    add(C('booth_monitor', 'K1', 'knob', 'booth', M(887, 968), 'BOOTH MONITOR', dia=68, h=15, rng=(-135, 135)))

    # ---- front + rear panel (jacks, non-interactive) -----------------------------------
    add(C('front_phones_635', 'H4', 'jack_635', 'front', (-305.0, 0.0), 'PHONES', face='front'))
    add(C('front_phones_35', 'H4', 'jack_35', 'front', (-275.0, 0.0), 'PHONES', face='front'))
    rear = [('power', 'button'), ('master1_l', 'jack_xlr'), ('master1_r', 'jack_xlr'), ('master2_l', 'jack_rca'),
            ('master2_r', 'jack_rca'), ('booth', 'jack_635'), ('kensington', 'jack_slot'), ('usb_b', 'jack_usb'),
            ('phono_l', 'jack_rca'), ('phono_r', 'jack_rca'), ('line_l', 'jack_rca'), ('line_r', 'jack_rca'),
            ('aux_line_l', 'jack_rca'), ('aux_line_r', 'jack_rca'), ('aux_portable', 'jack_35'), ('signal_gnd', 'jack_rca'),
            ('mic1', 'jack_xlr'), ('mic2', 'jack_xlr'), ('ac_in', 'jack_slot')]
    for i, (n, k) in enumerate(rear):
        add(C('rear_' + n, 'R2.12', k, 'rear', (-335.0 + 37.2 * i, BODY_Y1), n.replace('_', ' ').upper(), face='rear'))
    return L_


# --- engine ids (website/assets/dj/core.js, task 58) ---------------------------------
def engine_ids(c):
    n, k = c['id'], c['kind']
    if n.startswith(('d1_', 'd2_')):
        d, s = n[:2], n[3:]
        if s == 'jog_wheel':
            return [d + '.jog_touch', d + '.jog_turn', d + '.jog_ring']
        if s == 'jog_display':
            return []
        if s.startswith('pad_'):
            return ['%s.pad%s' % (d, s[-1])]
        s = {'direction': 'reverse', 'search_rev': 'search_back'}.get(s, s.replace('mode_', 'pm_') if s.startswith('mode_') else s)
        return ['%s.%s' % (d, s)]
    if n.startswith(('ch1_', 'ch2_')):
        return [] if k == 'meter' else ['mix.%s.%s' % (n[:3], n[4:])]
    table = {
        'crossfader': ['mix.crossfader'], 'xf_curve': ['mix.xf_curve'], 'master_level': ['mix.master_level'],
        'scfx_param': ['scfx.param'], 'beatfx_left': ['bfx.beat_left'], 'beatfx_right': ['bfx.beat_right'],
        'beatfx_tap': ['bfx.tap'], 'beatfx_select': ['bfx.select'], 'beatfx_channel': ['bfx.channel'],
        'beatfx_time': ['bfx.time'], 'beatfx_depth': ['bfx.level'], 'beatfx_onoff': ['bfx.onoff'],
        'phones_cue': ['hp.cue'], 'master_cue': ['hp.cue'], 'phones_mixing': ['hp.mixing'], 'phones_level': ['hp.level'],
        'booth_monitor': ['booth.level'], 'aux_select': ['aux.select'], 'aux_trim': ['aux.trim'],
        'mic_select': ['mic.mode'], 'mic_eq_hi': ['mic.eq_hi'], 'mic_eq_low': ['mic.eq_low'],
        'mic_level_1': ['mic.level1'], 'mic_level_2': ['mic.level2'],
        'br_menu_utility': ['br.menu'], 'br_rotary': ['br.rotary', 'br.rotary_press'],
        'load_1': ['br.load1'], 'load_2': ['br.load2'], 'master_rec': ['usb.rec'], 'track_mark': ['usb.track_mark'],
        'usb_stop_1': ['usb.stop1'], 'usb_stop_2': ['usb.stop2'],
    }
    if n in table:
        return table[n]
    if n.startswith('scfx_'):
        return ['scfx.' + n[5:]]
    if n.startswith('br_'):
        return ['br.' + n[3:]]
    return []


# --- per-kind interaction metadata -----------------------------------------------
def normal(x, y):
    """Surface normal at (x, y) in Blender axes (tilted on the screen pod)."""
    if surface_z(x, y) == 0.0:
        return [0.0, 0.0, 1.0]
    s = (POD_Z1 - POD_Z0) / (POD_Y1 - POD_Y0)
    n = (1 + s * s) ** .5
    return [0.0, round(-s / n, 4), round(1 / n, 4)]


def motion(c):
    k = c['kind']
    up = normal(c['x'], c['y'])
    if k in ('btn', 'btn_big', 'pad'):
        return dict(type='press', axis=[-v for v in up], range=[0, 1.6 if k != 'pad' else 2.0], unit='mm')
    if k == 'selector':
        a0, a1 = c['sweep']
        return dict(type='rotate_steps', axis=up, range=[a0, a1], steps=len(c['positions']), unit='deg', clockwise_positive=True)
    if k == 'encoder':
        return dict(type='rotate_endless', axis=up, range=None, unit='deg', press=True, press_axis=[-v for v in up])
    if k == 'knob':
        return dict(type='rotate', axis=up, range=list(c['rng']), unit='deg', detent=c.get('detent'), clockwise_positive=True)
    if k == 'switch3':
        ax = c.get('axis', 'x')
        return dict(type='slide_steps', axis=[1.0, 0.0, 0.0] if ax == 'x' else [0.0, 1.0, 0.0],
                    range=[-3.0, 3.0], steps=3, positions=c['positions'], unit='mm')
    if k == 'fader':
        ax = [1.0, 0.0, 0.0] if c['axis'] == 'x' else [0.0, 1.0, 0.0]
        return dict(type='slide', axis=ax, range=list(c['travel']), unit='mm', home=c['home'])
    if k == 'jog':
        return dict(type='rotate_endless', axis=up, range=None, unit='deg', touch=True)
    if k in ('jogdisp', 'screen'):
        return dict(type='texture', axis=None, range=None, uv='0-1')
    if k in ('indicator', 'meter'):
        return dict(type='emissive', axis=None, range=[0, 1])
    return dict(type='static', axis=None, range=None)


def local_axis(c, m):
    """Axis in the control node's OWN frame after glTF export (node local +Y = surface normal)."""
    t = m['type']
    if t in ('press',):
        return [0.0, -1.0, 0.0]
    if t.startswith('rotate'):
        return [0.0, 1.0, 0.0]
    if t.startswith('slide'):
        return [1.0, 0.0, 0.0] if m['axis'][0] else [0.0, 0.0, -1.0]
    return None


def to_gltf_vec(v):
    """Blender (x, y, z) -> glTF/three.js (x, z, -y)."""
    if v is None:
        return None
    return [v[0], v[2], -v[1] + 0.0]


def kind_size(c):
    if 'w' in c:
        return [c['w'], c['d']]
    if 'diam' in c:
        return [c['diam'], c['diam']]
    if c['kind'] == 'fader':
        return [c['cap'][0], c['cap'][1]]
    return [8.0, 8.0]


def registry():
    out = []
    for c in build():
        e = dict(name=c['id'], ref=c['ref'], label=c['label'] or c.get('cap_text', ''), alt=c.get('alt', ''), type=c['kind'],
                 zone=c['zone'], deck=c['deck'] or None, channel=c['ch'] or None, engine=engine_ids(c),
                 pos_mm=[c['x'], c['y'], round(surface_z(c['x'], c['y']), 2)], size_mm=kind_size(c), tag=c['tag'],
                 motion=motion(c), led=c.get('led'), notes=c.get('notes', ''))
        if c.get('face'):
            e['face'] = c['face']
            e['motion'] = dict(type='static', axis=None, range=None)
        e['axis'] = e['motion'].get('axis')
        e['range'] = e['motion'].get('range')
        e['motion']['axis_gltf'] = to_gltf_vec(e['motion'].get('axis'))
        e['motion']['axis_local_gltf'] = local_axis(c, e['motion']) if e['motion'].get('axis') else None
        if 'positions' in c:
            e['positions'] = c['positions']
        if c['kind'] == 'fader':
            e['slot_mm'] = list(c['slot'])
            e['cap_mm'] = list(c['cap'])
        if 'pad_index' in c:
            e['pad_index'] = c['pad_index']
        out.append(e)
    return out


_P19 = lambda x0, y0, x1, y1: (round((x0 - _CX) / _S, 1), round((_CY - y1) / _S, 1), round((x1 - _CX) / _S, 1), round((_CY - y0) / _S, 1))
ZONE_RECTS = {   # the red zone boxes of p19, (x0, y0, x1, y1) mm
    '1 MIC': _P19(242, 652, 503, 720), '2 BROWSE + SCREEN': _P19(542, 508, 957, 752), '3 USB': _P19(1060, 645, 1229, 727),
    '5 PADS 1': _P19(295, 1039, 476, 1175), '5 PADS 2': _P19(969, 1039, 1150, 1175),
    '7 AUX': _P19(570, 801, 636, 891), '8 HEADPHONES': _P19(570, 1020, 632, 1132), '9 SOUND COLOR FX': _P19(567, 923, 641, 1015),
    '11 BEAT FX': _P19(804, 847, 865, 1139),
}
