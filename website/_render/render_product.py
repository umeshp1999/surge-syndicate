# SURGE shared product render rig (Blender 5.x, Cycles/OptiX). Every product uses this so lighting and framing match.
#
# USAGE (from the repo root; one Blender job at a time, the GPU is a 6 GB RTX 4050):
#   python website/_render/blender.py -b -P render_product.py -- <product.blend> <out_dir> [options]
#
#   <product.blend>   file whose objects are rendered (every mesh/curve/text object, or --collection NAME).
#                     Units are metres; Z up; product front faces -Y (the camera looks along +Y at azimuth 0).
#   <out_dir>         gets frames/card_00..23.png (900x1125 RGBA, transparent), hero.png (1920x1200 RGBA),
#                     model.glb (web export), rig_report.json (timings, sizes, camera, bbox)
#   --collection N    only this collection from the .blend
#   --frames N        turntable frames (default 24)             --samples N   card samples (default 128)
#   --hero-samples N  hero samples (default 256)                --card WxH    card size (default 900x1125)
#   --no-glb --no-hero --no-turntable   skip a stage            --hero-az D --hero-el D  hero angle (default 32 / 12)
#   --margin F        empty border as fraction of frame (default 0.07)
#
#   then: python website/_render/convert_product.py <out_dir> <name>   -> assets/r/<name>/card_NN.webp (900x1125)
#
# THE RIG
#   * World = ../_render/hdri/surge_studio.exr (make_hdri.py), seen ONLY by glossy/camera/transmission rays, so chrome
#     reflects crisp strips and dark gaps. Diffuse light comes from area lights built from rig_defs.LIGHTS (same positions,
#     colours and radiance as the cards in the HDRI), set invisible to glossy rays so strips never reflect twice.
#   * AgX view transform, film transparent, OptiX denoise.
#   * Camera: 85 mm, fit-to-bbox. The product turns on a pivot at the centre of its bounding box; the camera distance is
#     solved numerically from the product's real vertices at every turntable angle, so the silhouette never leaves the
#     frame and always leaves --margin around it, whatever the product's size. Same rule for hero and card.
import bpy, sys, os, math, json, time
from mathutils import Vector, Matrix
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import rig_defs as RD

# ---------------- args ----------------
argv = sys.argv[sys.argv.index('--') + 1:]
pos = [a for a in argv if not a.startswith('--')]
def opt(name, default=None, cast=str):
    if name in argv:
        i = argv.index(name); v = argv[i + 1]; pos.remove(v) if v in pos else None
        return cast(v)
    return default
def flag(name): return name in argv
COLLECTION = opt('--collection'); FRAMES = opt('--frames', 24, int); SAMPLES = opt('--samples', 128, int)
HERO_SAMPLES = opt('--hero-samples', 256, int); CARD = tuple(int(x) for x in opt('--card', '900x1125').split('x'))
HERO = (1920, 1200); HERO_AZ = opt('--hero-az', 32, float); HERO_EL = opt('--hero-el', 12, float)
MARGIN = opt('--margin', 0.07, float); EL_CARD = 8.0; LENS = 85.0
LIGHTS_YAW = math.radians(opt('--lights-yaw', 0.0, float))   # rotate the whole light rig (cards + HDRI) about Z; 0 = unchanged for every other product
RIM_SCALE = opt('--rim-scale', 1.0, float)   # task 39: scales the diffuse light of the coloured strips (key_blue, kick_red) so black cloth stays black; glossy still sees the full HDRI strips
FILL = opt('--glossy-fill', 0.0, float)   # task 29: opt-in glossy-only overhead gradient strength (0 = off, every other product unchanged)
KEY_WHITE = opt('--key-white', 0.0, float)   # opt-in neutral soft key from camera-front (radiance); 0 = off. For black textiles whose face must read black, not tinted

GLB_IMAGE = opt('--glb-image', 'AUTO')   # task 17: 'JPEG' keeps jewellery GLBs under 1 MB (default AUTO = unchanged for other products)
SRC, OUT = os.path.abspath(pos[0]), os.path.abspath(pos[1])
os.makedirs(os.path.join(OUT, 'frames'), exist_ok=True)
EXR = os.path.join(HERE, 'hdri', 'surge_studio.exr')
report = dict(source=SRC, frames=FRAMES, samples=SAMPLES, hero_samples=HERO_SAMPLES, card=CARD, timings_s={})

# ---------------- scene + product ----------------
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
with bpy.data.libraries.load(SRC, link=False) as (src, dst):
    if COLLECTION: dst.collections = [COLLECTION]
    else: dst.objects = list(src.objects)
if COLLECTION:
    scene.collection.children.link(dst.collections[0]); objs = list(dst.collections[0].all_objects)
else:
    objs = [o for o in dst.objects if o]
    for o in objs: scene.collection.objects.link(o)
PRODUCT = [o for o in objs if o.type in {'MESH', 'CURVE', 'SURFACE', 'FONT', 'META'}]
for o in objs:
    if o.type in {'LIGHT', 'CAMERA'}: bpy.data.objects.remove(o)   # the rig brings its own
if not PRODUCT: sys.exit('no renderable objects in ' + SRC)
bpy.context.view_layer.update()

# ---------------- bbox + turntable pivot ----------------
dg = bpy.context.evaluated_depsgraph_get()
def world_points(limit=6000):
    pts = []
    for o in PRODUCT:
        eo = o.evaluated_get(dg); me = eo.to_mesh()
        mw = eo.matrix_world; step = max(1, len(me.vertices) // max(1, limit // len(PRODUCT)))
        vs = me.vertices; pts += [mw @ vs[i].co for i in range(0, len(vs), step)]
        eo.to_mesh_clear()
    return pts
P0 = world_points()
lo = Vector((min(p.x for p in P0), min(p.y for p in P0), min(p.z for p in P0)))
hi = Vector((max(p.x for p in P0), max(p.y for p in P0), max(p.z for p in P0)))
C = (lo + hi) / 2
FIT_BOX = opt('--fit-box')   # task 17 opt-in: "x0,y0,z0,x1,y1,z1" (world m). Only verts inside frame the camera and the turntable axis runs
if FIT_BOX:                  # through the box centre, so a big product (necklace) is shown as a tight crop that bleeds off the card edges.
    fb = [float(v) for v in FIT_BOX.split(',')]; blo, bhi = Vector(fb[:3]), Vector(fb[3:])
    P0 = [p for p in P0 if all(blo[k] <= p[k] <= bhi[k] for k in range(3))]; C = (blo + bhi) / 2
    report['fit_box'] = fb; report['fit_box_points'] = len(P0)
    if not P0: sys.exit('--fit-box contains no product vertices')
pivot =bpy.data.objects.new('turntable', None); scene.collection.objects.link(pivot); pivot.location = C
for o in PRODUCT:
    if o.parent is None:
        o.parent = pivot; o.matrix_parent_inverse = Matrix.Translation(-C)
report['bbox_m'] = dict(min=list(lo), max=list(hi), size=list(hi - lo))

# ---------------- render settings ----------------
scene.render.engine = 'CYCLES'
prefs = bpy.context.preferences.addons['cycles'].preferences
for dev_type in ('OPTIX', 'CUDA'):
    try:
        prefs.compute_device_type = dev_type; prefs.get_devices()
        if any(d.type == dev_type for d in prefs.devices): break
    except Exception: pass
for d in prefs.devices: d.use = d.type != 'CPU'
scene.cycles.device = 'GPU'; report['device'] = prefs.compute_device_type
scene.cycles.use_denoising = True
try: scene.cycles.denoiser = 'OPENIMAGEDENOISE' if prefs.compute_device_type == 'NONE' else 'OPTIX'
except Exception: pass
scene.cycles.max_bounces = 12; scene.cycles.glossy_bounces = 10; scene.cycles.sample_clamp_indirect = 20
scene.render.film_transparent = True
scene.render.image_settings.file_format = 'PNG'; scene.render.image_settings.color_mode = 'RGBA'
scene.render.image_settings.color_depth = '8'
scene.view_settings.view_transform = 'AgX'
try: scene.view_settings.look = 'AgX - Punchy'
except Exception: pass

# world: HDRI for glossy/camera rays only
world = bpy.data.worlds.new('rig'); scene.world = world; world.use_nodes = True
wn = world.node_tree.nodes; wl = world.node_tree.links; wn.clear()
env = wn.new('ShaderNodeTexEnvironment'); env.image = bpy.data.images.load(EXR)
if LIGHTS_YAW:
    tc = wn.new('ShaderNodeTexCoord'); mp = wn.new('ShaderNodeMapping'); mp.inputs['Rotation'].default_value[2] = -LIGHTS_YAW   # lookup vector rotates opposite to the env it samples
    wl.new(tc.outputs['Generated'], mp.inputs['Vector']); wl.new(mp.outputs['Vector'], env.inputs['Vector'])
lp = wn.new('ShaderNodeLightPath'); bg_hdr = wn.new('ShaderNodeBackground'); bg_off = wn.new('ShaderNodeBackground')
bg_off.inputs['Strength'].default_value = 0.0
mx = wn.new('ShaderNodeMixShader'); ow = wn.new('ShaderNodeOutputWorld')
# diffuse rays get the area lights only; everything else (glossy, camera, transmission) sees the HDRI.
if FILL > 0:   # opt-in (task 29, chrome figures): soft overhead-to-horizon gradient added to what glossy rays see, so a mirror body reads its form between the strips
    tcf = wn.new('ShaderNodeTexCoord'); sxyz = wn.new('ShaderNodeSeparateXYZ'); rmp = wn.new('ShaderNodeMapRange'); mxc = wn.new('ShaderNodeMix')
    wl.new(tcf.outputs['Generated'], sxyz.inputs['Vector']); wl.new(sxyz.outputs['Z'], rmp.inputs['Value'])
    rmp.inputs['From Min'].default_value = 0.2; rmp.inputs['From Max'].default_value = 1.0; rmp.inputs['To Min'].default_value = 0.0; rmp.inputs['To Max'].default_value = FILL; rmp.clamp = True
    mxc.data_type = 'RGBA'; mxc.blend_type = 'ADD'; mxc.inputs['Factor'].default_value = 1.0
    wl.new(env.outputs['Color'], mxc.inputs['A']); wl.new(rmp.outputs['Result'], mxc.inputs['B'])
    # camera-side-left soft box (long gradient across front-facing surfaces) and a dim floor bounce, both glossy-only
    nrm = wn.new('ShaderNodeVectorMath'); nrm.operation = 'NORMALIZE'; wl.new(tcf.outputs['Generated'], nrm.inputs[0])
    dot = wn.new('ShaderNodeVectorMath'); dot.operation = 'DOT_PRODUCT'; dot.inputs[1].default_value = tuple(Vector((-0.45, -0.85, 0.25)).normalized())
    wl.new(nrm.outputs['Vector'], dot.inputs[0])
    rm2 = wn.new('ShaderNodeMapRange'); rm2.clamp = True; rm2.inputs['From Min'].default_value = 0.55; rm2.inputs['From Max'].default_value = 0.97
    rm2.inputs['To Min'].default_value = 0.0; rm2.inputs['To Max'].default_value = FILL * 1.3; wl.new(dot.outputs['Value'], rm2.inputs['Value'])
    rm3 = wn.new('ShaderNodeMapRange'); rm3.clamp = True; rm3.inputs['From Min'].default_value = 0.0; rm3.inputs['From Max'].default_value = -0.4
    rm3.inputs['To Min'].default_value = 0.0; rm3.inputs['To Max'].default_value = FILL * 0.25; wl.new(sxyz.outputs['Z'], rm3.inputs['Value'])
    mx2 = wn.new('ShaderNodeMix'); mx2.data_type = 'RGBA'; mx2.blend_type = 'ADD'; mx2.inputs['Factor'].default_value = 1.0
    wl.new(mxc.outputs['Result'], mx2.inputs['A']); wl.new(rm2.outputs['Result'], mx2.inputs['B'])
    mx3 = wn.new('ShaderNodeMix'); mx3.data_type = 'RGBA'; mx3.blend_type = 'ADD'; mx3.inputs['Factor'].default_value = 1.0
    wl.new(mx2.outputs['Result'], mx3.inputs['A']); wl.new(rm3.outputs['Result'], mx3.inputs['B'])
    wl.new(mx3.outputs['Result'], bg_hdr.inputs['Color'])
else:
    wl.new(env.outputs['Color'], bg_hdr.inputs['Color'])
wl.new(lp.outputs['Is Diffuse Ray'], mx.inputs['Fac'])
if flag('--world-no-nee'):   # task 17 opt-in: with world MIS on, Cycles lights DIFFUSE surfaces from the HDRI via shadow rays (Is Diffuse Ray is
    # false for them), so dielectrics get a red+blue (magenta) wash from the HDRI cards. Off = the world is reached only by BSDF rays,
    # whose ray type the switch above reads correctly (chrome reflections unchanged). Off by default: other products keep their look.
    try: world.cycles.sampling_method = 'NONE'
    except Exception: world.cycles.sample_as_light = False
    report['world_nee'] = 'off'
wl.new(bg_hdr.outputs[0], mx.inputs[1]); wl.new(bg_off.outputs[0], mx.inputs[2]); wl.new(mx.outputs[0], ow.inputs[0])

# matching area lights (radiance = strength: power = strength * pi * area)
for L in RD.LIGHTS:
    d = Vector(RD.direction(L['az'], L['el'])); d.rotate(Matrix.Rotation(LIGHTS_YAW, 3, 'Z'))
    ld = bpy.data.lights.new(L['name'], 'AREA'); ld.shape = 'RECTANGLE'; ld.size, ld.size_y = L['size']
    ld.color = L['color']
    ld.energy = L['power'] * (3.14159265 * L['size'][0] * L['size'][1]) * (0.35 if L['feather'] else 1.0) * (RIM_SCALE if L['name'] in ('key_blue', 'kick_red') else 1.0)
    lo_ = bpy.data.objects.new(L['name'], ld); scene.collection.objects.link(lo_)
    lo_.location = d * RD.DIST; lo_.rotation_euler = (-d).to_track_quat('-Z', 'Y').to_euler()
    lo_.visible_glossy = False; lo_.visible_transmission = False   # strips come from the HDRI in reflections
    lo_.visible_camera = False
if KEY_WHITE > 0:   # neutral 5600K-ish soft box, front-right and above the camera (az 200 = camera side, el 28)
    d = Vector(RD.direction(200, 28)); ld = bpy.data.lights.new('key_white', 'AREA'); ld.shape = 'RECTANGLE'; ld.size, ld.size_y = 2.2, 2.8
    ld.color = (1.0, 0.98, 0.95); ld.energy = KEY_WHITE * 3.14159265 * 2.2 * 2.8
    lo_ = bpy.data.objects.new('key_white', ld); scene.collection.objects.link(lo_)
    lo_.location = d * RD.DIST; lo_.rotation_euler = (-d).to_track_quat('-Z', 'Y').to_euler(); lo_.visible_camera = False
    report['key_white'] = KEY_WHITE

# opt-in (task 20, black garments): two cool rim lights behind the product and a soft floor bounce, kept camera-relative
RIM_COOL = opt('--rim-cool', 0.0, float); FLOOR_BOUNCE = opt('--floor-bounce', 0.0, float)
RIMS = []   # (object, az offset from "straight behind the product", elevation)
for name_, off_, el_, sz_, col_, pw_ in (('rim_cool_l', -62, 24, (0.7, 3.4), (0.55, 0.72, 1.0), RIM_COOL), ('rim_cool_r', 62, 30, (0.7, 3.4), (0.62, 0.78, 1.0), RIM_COOL),
                                         ('floor_bounce', 180, -38, (3.0, 1.6), (0.92, 0.93, 1.0), FLOOR_BOUNCE)):
    if pw_ <= 0: continue
    ld = bpy.data.lights.new(name_, 'AREA'); ld.shape = 'RECTANGLE'; ld.size, ld.size_y = sz_; ld.color = col_
    ld.energy = pw_ * 3.14159265 * sz_[0] * sz_[1]
    lo_ = bpy.data.objects.new(name_, ld); scene.collection.objects.link(lo_); lo_.visible_camera = False; RIMS.append((lo_, off_, el_))
def aim_rims(cam_az):
    for lo_, off_, el_ in RIMS:
        d = Vector(RD.direction(off_ - cam_az, el_)); lo_.location = d * RD.DIST; lo_.rotation_euler = (-d).to_track_quat('-Z', 'Y').to_euler()

# ---------------- camera + fit-to-bbox ----------------
cd = bpy.data.cameras.new('cam'); cd.lens = LENS; cd.sensor_width = 36; cd.sensor_fit = 'HORIZONTAL'
cd.clip_start = 0.005   # task 17: jewellery is ~25 mm, so the 85 mm camera sits ~7 cm away; Blender's default 0.1 m near clip would cut it
cam = bpy.data.objects.new('cam', cd); scene.collection.objects.link(cam); scene.camera = cam

def rot_z(p, ang):
    c, s = math.cos(ang), math.sin(ang); q = p - C
    return Vector((q.x * c - q.y * s, q.x * s + q.y * c, q.z))

def frame(az_deg, el_deg, size, angles):
    """Place the camera so the product (at every rotation in `angles`) fits `size` with MARGIN. Returns solved distance."""
    w, h = size; aspect = w / h
    th = (cd.sensor_width / 2) / LENS            # tan(half horizontal fov)
    tv = th / aspect                              # tan(half vertical fov)
    az, el = math.radians(az_deg), math.radians(el_deg)
    back = Vector((math.sin(az) * math.cos(el), -math.cos(az) * math.cos(el), math.sin(el)))   # from target toward camera
    fwd = -back
    right = fwd.cross(Vector((0, 0, 1))).normalized(); up = right.cross(fwd).normalized()
    pts = [rot_z(p, a) for a in angles for p in P0]              # relative to the pivot (origin)
    target = Vector((0, 0, 0)); dist = 1.0
    for _ in range(40):
        eye = target + back * dist
        ext = [0, 0, 0, 0]
        xs, ys = [], []
        for p in pts:
            v = p - eye; depth = v.dot(fwd)
            if depth <= 1e-6: xs.append(9); ys.append(9); continue
            xs.append(v.dot(right) / depth / th); ys.append(v.dot(up) / depth / tv)
        # centre the silhouette: slide the target within the image plane, then rescale the distance
        mx_, mn_x, mx_y, mn_y = max(xs), min(xs), max(ys), min(ys)
        cx, cy = (mx_ + mn_x) / 2, (mx_y + mn_y) / 2
        ex = (mx_ - mn_x) / 2; ey = (mx_y - mn_y) / 2
        target += right * (cx * th * dist) + up * (cy * tv * dist)
        need = max(ex, ey) / (1 - 2 * MARGIN)        # NDC half-extent 1 == frame edge; want max extent = 1 - 2*margin... (margin on each side)
        dist *= need if need > 0 else 1
    cam.location = C + target + back * dist
    cam.rotation_euler = fwd.to_track_quat('-Z', 'Y').to_euler()
    return dist

def render(path, size, samples):
    scene.render.resolution_x, scene.render.resolution_y, scene.render.resolution_percentage = size[0], size[1], 100
    scene.cycles.samples = samples; scene.render.filepath = path
    t = time.time(); bpy.ops.render.render(write_still=True); return round(time.time() - t, 2)

AZ_SPAN = opt('--az-span', 360.0, float); AZ_CENTER = opt('--az-center', 0.0, float)   # task 19 opt-in: a rock of AZ_SPAN degrees about AZ_CENTER (inclusive ends) instead of a full turn; default = unchanged 360 turntable
ANG = [math.radians(360.0 * i / FRAMES) for i in range(FRAMES)] if AZ_SPAN >= 360.0 else [math.radians(AZ_CENTER + AZ_SPAN * (i / max(1, FRAMES - 1) - 0.5)) for i in range(FRAMES)]

# ---------------- turntable ----------------
if not flag('--no-turntable'):
    aim_rims(0)
    report['card_camera_dist_m'] = round(frame(0, EL_CARD, CARD, ANG), 4)
    ts = []
    for i, a in enumerate(ANG):
        pivot.rotation_euler = (0, 0, a)
        ts.append(render(os.path.join(OUT, 'frames', 'card_%02d.png' % i), CARD, SAMPLES))
        print('card', i, ts[-1], flush=True)
    report['timings_s']['card_frames'] = ts; report['timings_s']['card_total'] = round(sum(ts), 1)

# ---------------- hero still (at the hero angle the product is shown rotated, not the camera: same lights) ----------------
if not flag('--no-hero'):
    pivot.rotation_euler = (0, 0, 0)
    aim_rims(HERO_AZ)
    report['hero_camera_dist_m'] = round(frame(HERO_AZ, HERO_EL, HERO, [0.0]), 4)
    report['timings_s']['hero'] = render(os.path.join(OUT, 'hero.png'), HERO, HERO_SAMPLES)

# ---------------- web GLB ----------------
if not flag('--no-glb'):
    pivot.rotation_euler = (0, 0, 0)
    for o in bpy.data.objects: o.select_set(False)
    for o in PRODUCT: o.select_set(True)
    t = time.time()
    # export without the turntable parent offset: bake product to world with the pivot at the bbox centre, Y-up for glTF
    bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, 'model.glb'), export_format='GLB', use_selection=True,
                              export_apply=True, export_yup=True, export_image_format=GLB_IMAGE, export_image_quality=75)
    report['timings_s']['glb'] = round(time.time() - t, 2)

# ---------------- report ----------------
def sz(p): return os.path.getsize(p) if os.path.exists(p) else None
report['files'] = dict(hero=sz(os.path.join(OUT, 'hero.png')), glb=sz(os.path.join(OUT, 'model.glb')),
                       frames=len([f for f in os.listdir(os.path.join(OUT, 'frames')) if f.endswith('.png')]))
json.dump(report, open(os.path.join(OUT, 'rig_report.json'), 'w'), indent=1, default=str)
print('RIG REPORT', json.dumps(report, default=str)[:600])
