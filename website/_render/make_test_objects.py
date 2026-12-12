# Chrome test scene for the shared rig: a chrome sphere + a bevelled chrome torus (hex section) with a
# scratch/smudge roughness IMAGE (an image, not nodes, so it survives glTF export).
# usage: python website/_render/blender.py -b -P make_test_objects.py
# writes: test/chrome_test.blend (collection "chrome_test"), test/scratch_rough.png
import bpy, os, math, random
import numpy as np
HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, 'test'); os.makedirs(OUT, exist_ok=True)

def scratch_map(path, n=1024, seed=7):
    """Roughness map: base 0.05, soft low-frequency smudges, plus thin bright (rougher) scratch lines."""
    rng = np.random.default_rng(seed)
    f = np.fft.fft2(rng.standard_normal((n, n)))
    fx = np.fft.fftfreq(n)[:, None]; fy = np.fft.fftfreq(n)[None, :]
    lp = np.exp(-(fx ** 2 + fy ** 2) / (2 * 0.012 ** 2))
    sm = np.real(np.fft.ifft2(f * lp)); sm = (sm - sm.min()) / (np.ptp(sm) + 1e-9)
    img = 0.05 + 0.07 * sm ** 2                       # smudges: 0.05 .. 0.12
    for _ in range(150):                              # scratches
        x0, y0 = rng.uniform(0, n, 2); a = rng.uniform(0, math.pi); L = rng.uniform(30, 260)
        t = np.linspace(0, L, int(L * 2))
        xs = ((x0 + t * math.cos(a)) % n).astype(int); ys = ((y0 + t * math.sin(a)) % n).astype(int)
        img[ys, xs] = np.maximum(img[ys, xs], rng.uniform(0.18, 0.40))
    g = (np.clip(img, 0, 1) * 255).astype(np.uint8)                   # linear data, Non-Color
    rgba = np.zeros((n, n, 4), np.float32); rgba[..., :3] = (g[..., None] / 255.0); rgba[..., 3] = 1
    im = bpy.data.images.new('scratch_rough', n, n, alpha=False, float_buffer=False)
    im.colorspace_settings.name = 'Non-Color'
    im.pixels.foreach_set(rgba.ravel()); im.filepath_raw = path; im.file_format = 'PNG'; im.save()
    return im

bpy.ops.wm.read_factory_settings(use_empty=True)
img = scratch_map(os.path.join(OUT, 'scratch_rough.png'))
img.pack()

mat = bpy.data.materials.new('chrome_scratched'); mat.use_nodes = True
nt = mat.node_tree; bsdf = nt.nodes['Principled BSDF']
bsdf.inputs['Base Color'].default_value = (0.91, 0.91, 0.93, 1)   # chrome tint #e8e8ee, linear-ish
bsdf.inputs['Metallic'].default_value = 1.0
tex = nt.nodes.new('ShaderNodeTexImage'); tex.image = img
tc = nt.nodes.new('ShaderNodeTexCoord'); mp = nt.nodes.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value = (2, 2, 2)
nt.links.new(tc.outputs['UV'], mp.inputs['Vector']); nt.links.new(mp.outputs[0], tex.inputs['Vector'])
nt.links.new(tex.outputs['Color'], bsdf.inputs['Roughness'])

col = bpy.data.collections.new('chrome_test'); bpy.context.scene.collection.children.link(col)

def add(obj):
    for c in obj.users_collection: c.objects.unlink(obj)
    col.objects.link(obj); obj.data.materials.append(mat)

bpy.ops.mesh.primitive_uv_sphere_add(radius=0.32, segments=96, ring_count=48, location=(-0.42, 0, 0.32))
sp = bpy.context.object; sp.name = 'chrome_sphere'; bpy.ops.object.shade_smooth(); add(sp)

bpy.ops.mesh.primitive_torus_add(major_radius=0.30, minor_radius=0.095, major_segments=96, minor_segments=6,
                                 location=(0.42, 0, 0.42), rotation=(math.radians(72), 0, math.radians(20)))
to = bpy.context.object; to.name = 'chrome_torus_bevel'
bv = to.modifiers.new('Bevel', 'BEVEL'); bv.width = 0.012; bv.segments = 4; bv.limit_method = 'ANGLE'; bv.angle_limit = math.radians(25)
sd = to.modifiers.new('Subsurf', 'SUBSURF'); sd.levels = 1; sd.render_levels = 2
bpy.ops.object.shade_smooth(); to.data.polygons.foreach_set('use_smooth', [True] * len(to.data.polygons)); add(to)
for o in (sp, to):
    o.data.update()

bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, 'chrome_test.blend'))
print('SAVED', os.path.join(OUT, 'chrome_test.blend'))
