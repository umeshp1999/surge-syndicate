# Build the tank texture atlas from the flat prints, in the pattern UV space set by sew_tank.py.
# u_front = (x+.36)/.72*.5 ; u_back = .5 + (1-(x+.36)/.72)*.5 (seen from behind) ; v = (z+.74)/.80, z = 0 at neck point
# python atlas.py <variant> <size>   -> tank/<variant>_{color,orm,normal,mask}.png
import sys, os, numpy as np
from PIL import Image, ImageFilter
R = os.path.dirname(os.path.abspath(__file__)); A = os.path.join(R, '..', 'assets')
VAR = sys.argv[1] if len(sys.argv) > 1 else 'thorn'; S = int(sys.argv[2]) if len(sys.argv) > 2 else 4096
PXU = S * 0.5 / 0.72; PXV = S / 0.80                      # px per metre, horizontal / vertical
PRINTS = {
  'thorn': dict(fabric=(11, 11, 12), ink=(206, 208, 212), metal=0.55, prints=[
      ('print-silver-hd.png', 'front', 0.0, -0.085, 0.50), ('print-eye-side.png', 'back', 0.165, -0.07, 0.235)]),
  'blood': dict(fabric=(11, 11, 12), ink=(150, 12, 18), metal=0.0, prints=[
      ('print-lockup.png', 'front', 0.0, -0.12, 0.11), ('print-eye-side.png', 'back', 0.165, -0.07, 0.235)]),
}[VAR]
def place(mask, img, side, cx, top, w):
    """cx: metres from centre as seen on that face (back: + = viewer's right), top: z of print top edge."""
    a = img.split()[3]; h = w * img.height / img.width
    W, H = max(1, int(w * PXU)), max(1, int(h * PXV))
    a = a.resize((W, H), Image.LANCZOS)
    u0 = (cx - w / 2 + 0.36) / 0.72 * 0.5 + (0.5 if side == 'back' else 0)
    v_top = (top + 0.74) / 0.80
    x0, y0 = int(u0 * S), int((1 - v_top) * S)
    m = Image.new('L', (S, S), 0); m.paste(a, (x0, y0)); mask[:] = np.maximum(mask, np.array(m, np.float32) / 255)
mask = np.zeros((S, S), np.float32)
for fn, side, cx, top, w in PRINTS['prints']:
    place(mask, Image.open(os.path.join(A, fn)).convert('RGBA'), side, cx, top, w)
# plastisol: slight edge softening + grain
mask = np.array(Image.fromarray((mask * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(S / 4096 * 0.8)), np.float32) / 255
rng = np.random.default_rng(3); grain = rng.normal(0, 1, (S // 4, S // 4)).astype(np.float32)
grain = np.array(Image.fromarray(((grain * 18) + 128).clip(0, 255).astype(np.uint8)).resize((S, S), Image.BILINEAR), np.float32) / 255 - 0.5
fab = np.array(PRINTS['fabric'], np.float32); ink = np.array(PRINTS['ink'], np.float32)
col = fab[None, None] * (1 + grain[..., None] * 0.25) * (1 - mask[..., None]) + ink[None, None] * (1 + grain[..., None] * 0.18) * mask[..., None]
Image.fromarray(col.clip(0, 255).astype(np.uint8)).save(os.path.join(R, 'tank', f'{VAR}_color.png'))
# ORM: R = AO (filled by bake later, 1 for now), G = roughness, B = metallic
rough = 0.93 - mask * 0.55 + grain * 0.06; metal = mask * PRINTS['metal']
orm = np.dstack([np.ones_like(mask), rough.clip(0, 1), metal]) * 255
Image.fromarray(orm.astype(np.uint8)).save(os.path.join(R, 'tank', f'{VAR}_orm.png'))
# normal: print relief from the mask height + jersey knit rows
hgt = np.array(Image.fromarray((mask * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(S / 4096 * 1.6)), np.float32) / 255
yy, xx = np.mgrid[0:S, 0:S].astype(np.float32)
knit = 0.5 + 0.5 * np.sin(xx * (2 * np.pi / (S / 4096 * 3.2))) * (0.6 + 0.4 * np.sin(yy * (2 * np.pi / (S / 4096 * 4.4))))
hgt_all = hgt * 3.0 + knit * 0.12 * (1 - mask) + grain * 0.15
gy, gx = np.gradient(hgt_all)
nx, ny = -gx * 2.2, gy * 2.2; nz = np.ones_like(nx); ln = np.sqrt(nx * nx + ny * ny + nz * nz)
nrm = np.dstack([nx / ln, ny / ln, nz / ln]) * 0.5 + 0.5
Image.fromarray((nrm * 255).astype(np.uint8)).save(os.path.join(R, 'tank', f'{VAR}_normal.png'))
Image.fromarray((mask * 255).astype(np.uint8)).save(os.path.join(R, 'tank', f'{VAR}_mask.png'))
print('ATLAS', VAR, S)
