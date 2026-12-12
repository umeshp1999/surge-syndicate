# SURGE stage hero (task 53): Blender set matched to reference/stage_hero_ref.jpg.
#   python website/_render/solve_stage_camera.py                      (once, system python -> out/stage/stage_camera.json)
#   python website/_render/blender.py -b -P build_stage.py -- --mode glb|render|both [--samples 128] [--res 1600x900] [--alpha]
# World: X right, Y away from audience (booth front y=0), Z up, metres.  Every set piece is placed by unprojecting its photo
# pixel (stage_cam.STAGE_PIXELS) onto a set plane with the solved camera, so it lands on the photo by construction.
import bpy, bmesh, sys, os, math, json, time, random
import numpy as np
from mathutils import Vector, Matrix

HERE = os.getcwd()
sys.path.insert(0, HERE)
import stage_cam as sc

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
def arg(n, d=None): return argv[argv.index(n) + 1] if n in argv else d
MODE = arg('--mode', 'both')
SAMPLES = int(arg('--samples', '128'))
RES = tuple(int(v) for v in arg('--res', '1600x900').split('x'))
ALPHA = '--alpha' in argv
OUTD = os.path.join(HERE, 'out', 'stage')
GLB = os.path.normpath(os.path.join(HERE, '..', 'assets', '3d', 'stage.glb'))
CROWD = os.path.join(HERE, 'out', 'warehouse', 'crowd_lib.blend')
random.seed(53)
T0 = time.time()
report = dict(timings_s={})

cd = json.load(open(os.path.join(OUTD, 'stage_camera.json')))
CAM = sc.Camera.from_dict(cd)
YT = cd['yt']; XP = cd['xp']; TZ = cd['truss_z']
PX = sc.STAGE_PIXELS
TRUSS_H, TRUSS_D = 0.55, 0.50                  # box truss section (square-ish, 12" class)
TY = YT + TRUSS_D / 2                          # truss centre plane (front chord sits on y = YT as annotated)
TX0, TX1 = XP, 10.5                            # truss run: left post .. past the right frame edge

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.unit_settings.system = 'METRIC'

def V(p): return Vector(tuple(float(v) for v in p))
def at(uv, axis, value): return V(CAM.unproject_to_plane(uv, axis, value))

# ---------------------------------------------------------------- materials
def mat(name, base=(0.02, 0.02, 0.02), metal=0.0, rough=0.5, emit=None, emit_s=0.0, alpha=1.0, trans=0.0, ior=1.45, extra=None):
    m = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree; nt.nodes.clear()
    out = nt.nodes.new('ShaderNodeOutputMaterial'); b = nt.nodes.new('ShaderNodeBsdfPrincipled')
    nt.links.new(b.outputs['BSDF'], out.inputs['Surface'])
    b.inputs['Base Color'].default_value = (*base, 1); b.inputs['Metallic'].default_value = metal
    b.inputs['Roughness'].default_value = rough; b.inputs['IOR'].default_value = ior
    if emit is not None:
        b.inputs['Emission Color'].default_value = (*emit, 1); b.inputs['Emission Strength'].default_value = emit_s
    if trans: b.inputs['Transmission Weight'].default_value = trans
    if alpha < 1: b.inputs['Alpha'].default_value = alpha; m.blend_method = 'BLEND' if hasattr(m, 'blend_method') else None
    if extra: extra(nt, b)
    return m

def brushed(nt, b):      # anisotropic-looking streaks for anodised aluminium
    tc = nt.nodes.new('ShaderNodeTexCoord'); mp = nt.nodes.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value = (1, 90, 1)
    nz = nt.nodes.new('ShaderNodeTexNoise'); nz.inputs['Scale'].default_value = 40
    mr = nt.nodes.new('ShaderNodeMapRange'); mr.inputs['To Min'].default_value = 0.28; mr.inputs['To Max'].default_value = 0.5
    nt.links.new(tc.outputs['Object'], mp.inputs['Vector']); nt.links.new(mp.outputs['Vector'], nz.inputs['Vector'])
    nt.links.new(nz.outputs['Fac'], mr.inputs['Value']); nt.links.new(mr.outputs['Result'], b.inputs['Roughness'])

M = dict(
    truss=mat('truss_steel', (0.30, 0.30, 0.31), 0.7, 0.4, extra=brushed),                # painted/galv steel tube (bright, hit by red wash)
    steel=mat('black_steel', (0.012, 0.012, 0.014), 0.9, 0.34),
    alu=mat('anodised_alu', (0.55, 0.56, 0.58), 1.0, 0.3, extra=brushed),
    caseblk=mat('flightcase_black', (0.006, 0.006, 0.007), 0.0, 0.55),
    caseedge=mat('flightcase_alu_edge', (0.62, 0.62, 0.64), 1.0, 0.28),
    gear=mat('gear_black', (0.014, 0.014, 0.016), 0.2, 0.42),
    jog=mat('cdj_jog', (0.03, 0.03, 0.035), 0.6, 0.18),
    screen=mat('cdj_screen', (0.0, 0.0, 0.0), 0.0, 0.1, emit=(0.5, 0.75, 1.0), emit_s=2.2),
    lens_on=mat('lens_lit', (0.9, 0.9, 0.95), 0.0, 0.04, emit=(1.0, 0.97, 0.92), emit_s=55.0),
    lens_off=mat('lens_unlit', (0.02, 0.02, 0.03), 0.0, 0.02, trans=0.9, ior=1.5),
    deck=mat('stage_deck', (0.012, 0.011, 0.012), 0.0, 0.32),
    drape=mat('backdrop_drape', (0.004, 0.004, 0.005), 0.0, 0.95),
    cloth=mat('table_cloth', (0.004, 0.004, 0.005), 0.0, 0.95),
    ledwhite=mat('led_hot', (1, 0.5, 0.45), 0.0, 0.3, emit=(1.0, 0.55, 0.45), emit_s=28.0),
    ledred=mat('led_red', (1, 0.02, 0.02), 0.0, 0.3, emit=(1.0, 0.02, 0.015), emit_s=14.0),
    ledrim=mat('ledbar_housing', (0.012, 0.012, 0.014), 0.8, 0.4),
    neon=mat('sign_neon_red', (1, 0.01, 0.01), 0.0, 0.2, emit=(1.0, 0.03, 0.015), emit_s=9.0),
    beam=mat('beam_cone', (1, 1, 1), 0.0, 1.0, emit=(1.0, 0.98, 0.95), emit_s=1.0, alpha=0.07),
    crowd=mat('far_fig_cloth', (0.004, 0.004, 0.005), 0.0, 0.7),
    phone=mat('phone_glass', (0.0, 0.0, 0.0), 0.0, 0.05, emit=(0.2, 0.3, 0.5), emit_s=0.5),
)

# ---------------------------------------------------------------- geometry helpers
def finish(bm, name, material, smooth=True):
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    ob = bpy.data.objects.new(name, me); scene.collection.objects.link(ob)
    me.materials.append(material)
    for p in me.polygons: p.use_smooth = smooth
    return ob

def tube(bm, a, b, r, seg=8, cap=True):
    a, b = V(a), V(b); d = b - a; L = d.length
    if L < 1e-6: return
    m = Matrix.Translation(a) @ d.to_track_quat('Z', 'Y').to_matrix().to_4x4()
    bmesh.ops.create_cone(bm, cap_ends=cap, cap_tris=False, segments=seg, radius1=r, radius2=r, depth=L,
                          matrix=m @ Matrix.Translation((0, 0, L / 2)))

def box(bm, c, size, rot=None):
    m = Matrix.Translation(V(c))
    if rot is not None: m = m @ rot.to_4x4()
    bmesh.ops.create_cube(bm, size=1.0, matrix=m @ Matrix.Diagonal((size[0], size[1], size[2], 1)))

def cyl(bm, c, axis, r, L, seg=24, r2=None):
    ax = V(axis).normalized(); q = ax.to_track_quat('Z', 'Y')
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=seg, radius1=r, radius2=r if r2 is None else r2, depth=L,
                          matrix=Matrix.Translation(V(c)) @ q.to_matrix().to_4x4())

def new_bm(): return bmesh.new()

# ---------------------------------------------------------------- stage deck + backdrop
def build_stage_shell():
    bm = new_bm()
    box(bm, (1.0, 5.0, -0.1), (22, 14.5, 0.2))        # deck top at z=0, front lip at y = -2.25
    finish(bm, 'stage_deck', M['deck'], smooth=False)
    bm = new_bm()
    box(bm, (1.0, YT + 4.2, 4.0), (24, 0.05, 11.0))   # black drape behind the truss
    finish(bm, 'backdrop', M['drape'], smooth=False)
build_stage_shell()

# ---------------------------------------------------------------- truss
def truss_run(p0, p1, name, vertical=False):
    """Box truss between p0 and p1 (centre line of the section): 4 chords, face + plan zigzag diagonals, ladder rungs."""
    p0, p1 = V(p0), V(p1); d = p1 - p0; L = d.length; u = d.normalized()
    if vertical:
        s1 = Vector((1, 0, 0)); s2 = Vector((0, 1, 0))
        h1, h2 = TRUSS_H / 2, TRUSS_D / 2
    else:
        s1 = Vector((0, 0, 1)); s2 = Vector((0, 1, 0)); h1, h2 = TRUSS_H / 2, TRUSS_D / 2   # s1 = across height, s2 = across depth
    bm = new_bm(); rc, rd = 0.026, 0.013
    corners = [(+1, +1), (+1, -1), (-1, +1), (-1, -1)]
    for a, b in corners: tube(bm, p0 + s1 * h1 * a + s2 * h2 * b, p1 + s1 * h1 * a + s2 * h2 * b, rc, 10)
    nb = max(1, round(L / 2.0)); bay = L / nb
    for i in range(nb):
        t0, t1 = p0 + u * bay * i, p0 + u * bay * (i + 1); tm = (t0 + t1) / 2
        for sgn_b in (+1, -1):                   # front/back faces: V diagonals + end rungs
            a0, a1 = t0 + s2 * h2 * sgn_b, t1 + s2 * h2 * sgn_b; am = (a0 + a1) / 2
            tube(bm, a0 - s1 * h1, am + s1 * h1, rd, 6); tube(bm, am + s1 * h1, a1 - s1 * h1, rd, 6)
            tube(bm, a0 - s1 * h1, a0 + s1 * h1, rd, 6)
        for sgn_a in (+1, -1):                   # top/bottom faces: zigzag
            a0, a1 = t0 + s1 * h1 * sgn_a, t1 + s1 * h1 * sgn_a
            tube(bm, a0 - s2 * h2, (a0 + a1) / 2 + s2 * h2, rd, 6); tube(bm, (a0 + a1) / 2 + s2 * h2, a1 - s2 * h2, rd, 6)
    for sgn_b in (+1, -1): tube(bm, p1 + s2 * h2 * sgn_b - s1 * h1, p1 + s2 * h2 * sgn_b + s1 * h1, rd, 6)
    return finish(bm, name, M['truss'])

zc = TZ + TRUSS_H / 2 - 0.03      # chord lower edge sits on the annotated line (TZ); front chord plane y = YT
truss_run((TX0, TY, zc), (TX1, TY, zc), 'truss_top_beam')
truss_run((XP, TY, 0.0), (XP, TY, zc - 0.0), 'truss_post_left', vertical=False)
# post: box section along Z; reuse run with s1 across x -> rebuild properly (vertical run uses x/y sections)
bpy.data.objects.remove(bpy.data.objects['truss_post_left'], do_unlink=True)
def post():
    bm = new_bm(); h1, h2 = TRUSS_H / 2, TRUSS_D / 2; rc, rd = 0.026, 0.013
    zt = zc + TRUSS_H / 2
    for a in (1, -1):
        for b in (1, -1): tube(bm, (XP + a * h1, TY + b * h2, 0), (XP + a * h1, TY + b * h2, zt), rc, 10)
    nb = int(zt / 2.0) + 1; bay = zt / nb
    for i in range(nb):
        z0, z1 = bay * i, bay * (i + 1)
        for b in (1, -1):
            tube(bm, (XP - h1, TY + b * h2, z0), (XP + h1, TY + b * h2, (z0 + z1) / 2), rd, 6)
            tube(bm, (XP + h1, TY + b * h2, (z0 + z1) / 2), (XP - h1, TY + b * h2, z1), rd, 6)
    tube(bm, (XP - h1, TY - h2, 0.0), (XP + h1, TY - h2, 0.0), rd, 6)
    box(bm, (XP, TY, 0.02), (0.8, 0.8, 0.04))        # base plate
    return finish(bm, 'truss_post_left', M['truss'])
post()

# ---------------------------------------------------------------- moving heads
heads, beams_meta = {}, {}
for i, uv in PX['heads'].items():
    lens_c = at(uv, 1, TY)
    lit = i in PX['heads_lit']
    if lit:
        tgt = at(PX['head_aim_px'][i], 1, TY - 2.0)
        aim = (tgt - lens_c).normalized()
    else:                                          # unlit heads park: tilted down and toward the audience
        aim = Vector((0.0, -0.45, -0.89)).normalized()
    s = aim.cross(Vector((0, 0, 1)))
    s = Vector((1, 0, 0)) if s.length < 1e-3 else s.normalized()      # pivot axis
    body_len, body_r = 0.40, 0.17
    bc = lens_c - aim * (body_len / 2)
    up = Vector((0, 0, 1))
    # body (barrel) + back cap
    bm = new_bm(); cyl(bm, bc, aim, body_r, body_len, 28); cyl(bm, bc - aim * (body_len * 0.55), aim, body_r * 0.8, 0.12, 24)
    finish(bm, f'head_{i}_body', M['gear'])
    # lens (glass disc, recessed slightly)
    bm = new_bm(); cyl(bm, lens_c - aim * 0.01, aim, body_r * 0.86, 0.03, 32)
    finish(bm, f'head_{i}_lens', M['lens_on'] if lit else M['lens_off'])
    # yoke: two arms either side of the barrel rising to a bridge under the base
    bridge_z = max(bc.z + 0.42, bc.z + 0.3)
    bm = new_bm()
    for sg in (+1, -1):
        tube(bm, bc + s * (body_r + 0.05) * sg, Vector((bc.x, bc.y, bridge_z)) + s * (body_r + 0.05) * sg, 0.022, 12)
        cyl(bm, bc + s * (body_r + 0.03) * sg, s, 0.06, 0.04, 20)       # pivot motor caps
    tube(bm, Vector((bc.x, bc.y, bridge_z)) + s * (body_r + 0.05), Vector((bc.x, bc.y, bridge_z)) - s * (body_r + 0.05), 0.022, 12)
    finish(bm, f'head_{i}_yoke', M['steel'])
    # base: pan housing + omega clamp up to the truss chord
    bm = new_bm()
    top = Vector((bc.x, bc.y, bridge_z))
    cyl(bm, top + up * 0.06, up, 0.14, 0.12, 24)
    cz = TZ                                        # chord lower edge
    tube(bm, top + up * 0.12, Vector((bc.x, TY, cz + 0.02)), 0.035, 10)
    box(bm, (bc.x, TY, cz + 0.06), (0.16, 0.08, 0.04))
    finish(bm, f'head_{i}_base', M['alu'])
    heads[i] = dict(lens=lens_c, aim=aim, lit=lit)

# ---------------------------------------------------------------- LED bars
bw = 0.75; bh = 0.30; bd = 0.12
for i, uv in PX['bars'].items():
    c = at(uv, 1, TY - 0.05)
    bm = new_bm(); box(bm, c, (bw + 0.04, bd, bh + 0.04)); housing = finish(bm, f'ledbar_{i}', M['ledrim'], smooth=False)
    # face panel with emissive LEDs on its own material slot, same object (joined later by export)
    kind = PX['bars_kind'][i]
    bm = new_bm(); fy = c.y - bd / 2 - 0.004
    if kind == 'stripe':
        for k in (+1, -1): box(bm, (c.x, fy, c.z + k * bh * 0.24), (bw * 0.92, 0.01, bh * 0.36))
        led = finish(bm, f'ledbar_{i}_face', M['ledred'], smooth=False)
    else:
        for r in range(4):
            for q in range(8):
                cyl(bm, (c.x + (q - 3.5) * bw * 0.115, fy, c.z + (r - 1.5) * bh * 0.22), (0, 1, 0), 0.018, 0.01, 10)
        led = finish(bm, f'ledbar_{i}_face', M['ledwhite'], smooth=False)
    bm = new_bm()
    for sg in (+1, -1):
        tube(bm, (c.x + sg * bw * 0.35, TY - 0.05, c.z + bh / 2 + 0.02), (c.x + sg * bw * 0.35, TY - 0.05, TZ + 0.02), 0.015, 8)
    finish(bm, f'ledbar_{i}_hang', M['steel'])

# ---------------------------------------------------------------- DJ booth
def booth():
    px = PX
    x0 = at((540, 560), 1, 0.0).x; x1 = at((1090, 574), 1, 0.0).x
    bm = new_bm(); box(bm, ((x0 + x1) / 2, 0.45, 0.31), (x1 - x0 + 0.1, 0.95, 0.62)); finish(bm, 'booth_table', M['cloth'], smooth=False)
    cases = {'L': (540, 606), 'C': (708, 855), 'R': (970, 1090)}
    for k, (a, b) in cases.items():
        xa, xb = at((a, 570), 1, 0.0).x, at((b, 570), 1, 0.0).x
        w = xb - xa; cx = (xa + xb) / 2
        bm = new_bm(); box(bm, (cx, 0.32, 0.71), (w, 0.62, 0.18)); finish(bm, f'booth_case_{k}', M['caseblk'], smooth=False)
        # aluminium edge extrusions + butterfly latches (flight-case look)
        bm = new_bm(); ez = 0.71
        for dz in (-0.09, +0.09): box(bm, (cx, 0.0, ez + dz), (w + 0.01, 0.025, 0.03))
        for dx in (-w / 2, w / 2): box(bm, (cx + dx, 0.0, ez), (0.03, 0.025, 0.18))
        for dx in (-0.3 * w, 0.3 * w): box(bm, (cx + dx, -0.015, ez), (0.07, 0.02, 0.05))
        finish(bm, f'booth_case_{k}_edges', M['caseedge'], smooth=False)
    bm = new_bm(); box(bm, ((x0 + x1) / 2, 0.40, 0.805), (x1 - x0, 0.78, 0.02)); finish(bm, 'booth_deck', M['caseblk'], smooth=False)
    zg = 0.815 + 0.045
    for k, uv in px['cdj'].items():
        c = at(uv, 2, zg + 0.04)
        bm = new_bm(); box(bm, c, (0.325, 0.43, 0.09)); body = finish(bm, f'cdj_{k}', M['gear'], smooth=False)
        bm = new_bm(); cyl(bm, (c.x, c.y + 0.02, c.z + 0.047), (0, 0, 1), 0.105, 0.012, 40)
        finish(bm, f'cdj_{k}_jog', M['jog'])
        bm = new_bm(); box(bm, (c.x, c.y + 0.16, c.z + 0.046), (0.24, 0.1, 0.006)); finish(bm, f'cdj_{k}_screen', M['screen'], smooth=False)
    c = at(px['mixer'], 2, zg + 0.04)
    bm = new_bm(); box(bm, c, (0.32, 0.40, 0.085)); finish(bm, 'mixer', M['gear'], smooth=False)
    bm = new_bm()
    for q in range(4):
        for r in range(3): cyl(bm, (c.x - 0.11 + q * 0.073, c.y - 0.08 + r * 0.06, c.z + 0.05), (0, 0, 1), 0.012, 0.012, 10)
    for q in range(4): box(bm, (c.x - 0.11 + q * 0.073, c.y - 0.12, c.z + 0.046), (0.018, 0.07, 0.006))   # channel faders
    finish(bm, 'mixer_knobs', M['alu'])
    # mic / phone stand: base, pole, boom, phone clamp
    b0 = at(px['stand_base'], 2, 0.815 + 0.0)
    bm = new_bm(); cyl(bm, b0 + Vector((0, 0, 0.01)), (0, 0, 1), 0.08, 0.02, 24); cyl(bm, b0 + Vector((0, 0, 0.19)), (0, 0, 1), 0.009, 0.36, 10)
    tube(bm, b0 + Vector((0, 0, 0.36)), b0 + Vector((0.07, -0.1, 0.4)), 0.006, 8)
    finish(bm, 'mic_stand', M['steel'])
    bm = new_bm(); box(bm, b0 + Vector((0.07, -0.11, 0.43)), (0.075, 0.01, 0.15)); finish(bm, 'mic_stand_phone', M['phone'], smooth=False)
    # cable bundle hanging over the front of the deck
    bm = new_bm()
    for k in range(5):
        xs = x0 + 0.5 + k * 0.28
        pts = [(xs, 0.5, 0.82), (xs + 0.02, 0.1, 0.8), (xs + 0.05, -0.12, 0.55), (xs + 0.04, -0.1, 0.2)]
        for a, b in zip(pts, pts[1:]): tube(bm, a, b, 0.008, 6)
    finish(bm, 'booth_cables', M['steel'])
booth()

# ---------------------------------------------------------------- SURGE blackletter LED sign
def sign():
    x0, y0, x1, y1 = PX['sign_box']
    SY = YT + 2.6
    a = at((x0, y1), 1, SY); b = at((x1, y0), 1, SY)       # lower-left / upper-right in world
    wd, ht = b.x - a.x, b.z - a.z
    # task 72: tubes are bent along the client's OFFICIAL letterforms (logo_trace.py SVG), not a fallback font
    from svg_glyphs import parse_wordmark
    loops = [c for cs in parse_wordmark(os.path.join(HERE, '..', 'assets', 'brand', 'surge-wordmark.svg'), step=3.0).values() for c in cs]
    xs = [p[0] for c in loops for p in c]; ys = [p[1] for c in loops for p in c]
    s = min(wd / (max(xs) - min(xs)), ht / (max(ys) - min(ys)))
    mx, my = (max(xs) + min(xs)) / 2, (max(ys) + min(ys)) / 2
    cu = bpy.data.curves.new('surge_txt', 'CURVE'); cu.dimensions = '3D'; cu.bevel_depth = 0.022; cu.bevel_resolution = 1
    for c in loops:
        sp = cu.splines.new('POLY'); sp.points.add(len(c) - 2); sp.use_cyclic_u = True
        for k, p in enumerate(c[:-1]):
            sp.points[k].co = ((a.x + b.x) / 2 + (p[0] - mx) * s, SY - 0.05, (a.z + b.z) / 2 + (p[1] - my) * s, 1.0)
    ob = bpy.data.objects.new('surge_txt', cu); scene.collection.objects.link(ob)
    ob.data.materials.append(M['neon'])
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(ob.evaluated_get(dg), preserve_all_data_layers=True, depsgraph=dg)
    bpy.data.objects.remove(ob, do_unlink=True)
    so = bpy.data.objects.new('sign_surge_tubes', me); scene.collection.objects.link(so)
    for p in me.polygons: p.use_smooth = True
    # backing plate (dark aluminium composite) + two hangers up to the truss
    bm = new_bm(); cx, cz = (a.x + b.x) / 2, (a.z + b.z) / 2
    box(bm, (cx, SY, cz), (wd * 1.08, 0.04, ht * 1.18)); finish(bm, 'sign_surge_backing', M['steel'], smooth=False)
    bm = new_bm()
    for sx in (-0.42, 0.42):
        tube(bm, (cx + wd * sx, SY - 0.02, cz + ht * 0.59), (cx + wd * sx, SY - 0.02, TZ + TRUSS_H), 0.012, 6)
    finish(bm, 'sign_surge_hangers', M['steel'])
    return dict(centre=[cx, SY, cz], width_m=wd, height_m=ht, px_to_m=s, loops=len(loops))
report['sign'] = sign()

# ---------------------------------------------------------------- beam cone meshes (for web; hidden in Cycles)
BEAM_ANGLE = math.radians(6.0)
for i, h in heads.items():
    if not h['lit']: continue
    L = 9.0
    bm = new_bm(); r = L * math.tan(BEAM_ANGLE)
    cyl(bm, h['lens'] + h['aim'] * (L / 2), h['aim'], 0.02, L, 32, r2=r)
    ob = finish(bm, f'beam_head_{i}', M['beam']); ob.hide_render = True
    ob.visible_shadow = False

# ---------------------------------------------------------------- far background figures (MPFB crowd library, dark)
def far_figures():
    if not os.path.exists(CROWD): report['figures'] = 'crowd lib missing'; return
    with bpy.data.libraries.load(CROWD) as (df, dt): dt.meshes = [n for n in df.meshes if n.startswith('fig_')]
    figs = sorted(dt.meshes, key=lambda m: m.name)
    spots = [(-5.6, 2.8), (-3.9, 4.6), (-2.5, 3.2), (-0.9, 5.4), (0.9, 4.2), (2.4, 5.6), (3.9, 3.4), (5.5, 4.8), (7.0, 3.0), (-7.2, 8.0), (1.6, 7.2), (-2.2, 7.0)]
    n = 0
    for k, (x, y) in enumerate(spots):
        me = figs[k % len(figs)].copy(); me.materials.clear(); me.materials.append(M['crowd'])
        ob = bpy.data.objects.new(f'far_fig_{k:02d}', me); scene.collection.objects.link(ob)
        ob.location = (x, y, 0.0); ob.rotation_euler[2] = random.uniform(-0.5, 0.5)
        n += 1
    report['figures'] = n
far_figures()

# ---------------------------------------------------------------- camera
cam = bpy.data.objects.new('stage_cam', bpy.data.cameras.new('stage_cam')); scene.collection.objects.link(cam); scene.camera = cam
cam.data.sensor_fit = 'HORIZONTAL'; cam.data.sensor_width = 36.0
cam.data.lens = sc.focal_mm(CAM.f_px, 36.0, sc.W); cam.data.clip_start = 0.1; cam.data.clip_end = 200
B = CAM.basis(); right, down, fwd = B[0], B[1], B[2]
R = Matrix(((right[0], -down[0], -fwd[0]), (right[1], -down[1], -fwd[1]), (right[2], -down[2], -fwd[2])))   # columns: x=right, y=up, z=-fwd
cam.matrix_world = Matrix.Translation(V(CAM.pos)) @ R.to_4x4()
scene.render.resolution_x, scene.render.resolution_y = sc.W, sc.H

# ---------------------------------------------------------------- GLB export (before render-only lights/haze are added)
if MODE in ('glb', 'both'):
    for o in scene.objects:
        if o.type == 'MESH': o.select_set(False)
    for o in scene.objects: o.select_set(True)
    # apply transforms so node translations are identity and bounds are world bounds
    bpy.ops.object.select_all(action='DESELECT')
    for o in scene.objects:
        if o.type == 'MESH':
            o.select_set(True)
    bpy.context.view_layer.objects.active = [o for o in scene.objects if o.type == 'MESH'][0]
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    # one mesh per named piece: merge the part pieces into the names the web layer expects
    def merge(prefix_new, parts):
        objs = [bpy.data.objects[p] for p in parts if p in bpy.data.objects]
        return objs
    bpy.ops.object.select_all(action='SELECT')
    os.makedirs(os.path.dirname(GLB), exist_ok=True)
    kw = dict(filepath=GLB, export_format='GLB', use_selection=False, export_cameras=True, export_lights=False,
              export_apply=True, export_yup=True, export_image_format='JPEG', use_visible=True)
    try: bpy.ops.export_scene.gltf(**kw)
    except TypeError:
        for k in ('use_visible', 'export_image_format'): kw.pop(k, None)
        bpy.ops.export_scene.gltf(**kw)
    report['glb_bytes'] = os.path.getsize(GLB)
    report['timings_s']['glb'] = round(time.time() - T0, 1)

# ---------------------------------------------------------------- render-only: lights, haze, Cycles
def lights_and_haze():
    # world: near-black with a cool-red ambient so the drape/deck read as haze-lit not void
    w = bpy.data.worlds.new('w'); scene.world = w; w.use_nodes = True
    bg = w.node_tree.nodes['Background']; bg.inputs['Color'].default_value = (0.012, 0.002, 0.003, 1); bg.inputs['Strength'].default_value = 0.03
    # red wash: area lights on the truss shining down/forward + sidelights
    def area(name, loc, rot, size, power, col):
        d = bpy.data.lights.new(name, 'AREA'); d.energy = power; d.color = col; d.size = size[0]; d.size_y = size[1]; d.shape = 'RECTANGLE'
        o = bpy.data.objects.new(name, d); scene.collection.objects.link(o); o.location = loc; o.rotation_euler = rot
        return o
    for k, x in enumerate((-6, -2.5, 1, 4.5, 8)):
        area(f'wash_red_{k}', (x, TY - 0.4, TZ - 0.3), (math.radians(-110), 0, 0), (1.4, 0.5), 420, (1.0, 0.04, 0.025))
    area('wash_red_front_L', (-5, -5.5, 3.0), (math.radians(80), 0, math.radians(-15)), (1.5, 1.0), 35, (1.0, 0.05, 0.03))
    area('wash_red_front_R', (6, -5.5, 3.0), (math.radians(80), 0, math.radians(15)), (1.5, 1.0), 35, (1.0, 0.05, 0.03))
    area('back_kick', (0, YT + 4.0, 3.0), (math.radians(-90), 0, 0), (5, 2), 600, (1.0, 0.03, 0.02))      # lights the drape + sign surround
    area('truss_kick', (0.0, -3.0, TZ + 1.6), (math.radians(98), 0, 0), (16, 0.6), 2200, (1.0, 0.03, 0.02))
    area('booth_fill', (0, -1.5, 2.2), (math.radians(65), 0, 0), (1.2, 0.6), 45, (1.0, 0.08, 0.05))
    # beams: real spots from the lit heads (volumetric)
    for i, h in heads.items():
        if not h['lit']: continue
        d = bpy.data.lights.new(f'spot_head_{i}', 'SPOT'); d.energy = 30000; d.spot_size = 2 * BEAM_ANGLE; d.spot_blend = 0.35
        d.color = (1.0, 0.97, 0.93); d.shadow_soft_size = 0.02
        o = bpy.data.objects.new(d.name, d); scene.collection.objects.link(o)
        o.location = h['lens'] + h['aim'] * 0.05
        o.rotation_euler = (-h['aim']).to_track_quat('Z', 'Y').to_euler()
    # haze: one big volume with drifting noise density (static frame here; animation lives in the web layer)
    bm = new_bm(); box(bm, (1.0, 4.0, 3.2), (26, 20, 7.0)); hz = finish(bm, 'haze', bpy.data.materials.new('haze'), smooth=False)
    hm = hz.data.materials[0]; hm.use_nodes = True; nt = hm.node_tree; nt.nodes.clear()
    out = nt.nodes.new('ShaderNodeOutputMaterial'); vs = nt.nodes.new('ShaderNodeVolumeScatter')
    tc = nt.nodes.new('ShaderNodeTexCoord'); nz = nt.nodes.new('ShaderNodeTexNoise'); nz.inputs['Scale'].default_value = 0.35
    nz.inputs['Detail'].default_value = 5; nz.inputs['Roughness'].default_value = 0.62
    mr = nt.nodes.new('ShaderNodeMapRange'); mr.inputs['From Min'].default_value = 0.30; mr.inputs['From Max'].default_value = 0.78
    mr.inputs['To Min'].default_value = 0.0; mr.inputs['To Max'].default_value = 0.012
    mp = nt.nodes.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value = (1, 1, 2.2)
    nt.links.new(tc.outputs['Object'], mp.inputs['Vector']); nt.links.new(mp.outputs['Vector'], nz.inputs['Vector'])
    nt.links.new(nz.outputs['Fac'], mr.inputs['Value']); nt.links.new(mr.outputs['Result'], vs.inputs['Density'])
    vs.inputs['Anisotropy'].default_value = 0.35; vs.inputs['Color'].default_value = (0.9, 0.85, 0.85, 1)
    nt.links.new(vs.outputs['Volume'], out.inputs['Volume'])
    hz.display_type = 'WIRE'; hz.visible_shadow = False
    # cameras / camera visible to the volume only
    hz.visible_camera = True

def render():
    lights_and_haze()
    scene.render.engine = 'CYCLES'
    prefs = bpy.context.preferences.addons['cycles'].preferences
    for dev_type in ('OPTIX', 'CUDA', 'HIP'):
        try:
            prefs.compute_device_type = dev_type; prefs.get_devices()
            if any(d.type == dev_type for d in prefs.devices): break
        except Exception: pass
    for d in prefs.devices: d.use = d.type != 'CPU'
    gpu = any(d.type != 'CPU' for d in prefs.devices)
    scene.cycles.device = 'GPU' if gpu else 'CPU'; report['device'] = prefs.compute_device_type if gpu else 'CPU'
    cy = scene.cycles
    cy.samples = SAMPLES; cy.use_denoising = True
    try: cy.denoiser = 'OPENIMAGEDENOISE'
    except Exception: pass
    cy.max_bounces = 8; cy.volume_bounces = 2; cy.sample_clamp_indirect = 10; cy.volume_step_rate = 1.0; cy.volume_max_steps = 256
    scene.view_settings.view_transform = 'AgX'
    try: scene.view_settings.look = 'AgX - Medium High Contrast'
    except Exception: pass
    scene.view_settings.exposure = float(arg('--exposure', '0.0'))
    scene.render.resolution_x, scene.render.resolution_y = RES; scene.render.resolution_percentage = 100
    scene.render.film_transparent = ALPHA
    scene.render.image_settings.file_format = 'PNG'; scene.render.image_settings.color_mode = 'RGBA' if ALPHA else 'RGB'
    scene.render.image_settings.color_depth = '16'
    out = os.path.join(OUTD, 'stage_cycles_rgba.png' if ALPHA else 'stage_cycles.png')
    scene.render.filepath = out
    t = time.time(); bpy.ops.render.render(write_still=True); report['timings_s']['render'] = round(time.time() - t, 1)
    report['render'] = out; report['samples'] = SAMPLES; report['res'] = RES

if MODE in ('render', 'both'):
    if '--save-blend' in argv: bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUTD, 'stage.blend'))
    render()

# ---------------------------------------------------------------- report: scene camera vs solve
from bpy_extras.object_utils import world_to_camera_view
chk = {}
for name, uv in [(f'head_{i}_lens', PX['heads'][i]) for i in PX['heads']] + [(f'ledbar_{i}', PX['bars'][i]) for i in PX['bars']] + [('mixer', PX['mixer'])]:
    ob = bpy.data.objects.get(name)
    if not ob: continue
    c = sum((ob.matrix_world @ Vector(v) for v in ob.bound_box), Vector()) / 8
    p = world_to_camera_view(scene, cam, c)
    px = (p.x * sc.W, (1 - p.y) * sc.H)
    chk[name] = dict(target=uv, blender=[round(px[0], 2), round(px[1], 2)], err_px=round(math.hypot(px[0] - uv[0], px[1] - uv[1]), 2))
report['camera_check'] = chk
report['camera'] = dict(lens_mm=cam.data.lens, loc=list(cam.location), euler_deg=[math.degrees(a) for a in cam.rotation_euler])
report['objects'] = sorted(o.name for o in scene.objects if o.type == 'MESH')
report['timings_s']['total'] = round(time.time() - T0, 1)
json.dump(report, open(os.path.join(OUTD, 'build_report%s.json' % ('_alpha' if ALPHA else '')), 'w'), indent=1, default=str)
print('DONE', json.dumps({k: v for k, v in report.items() if k not in ('objects', 'camera_check')}, default=str))
