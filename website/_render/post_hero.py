# Post for the warehouse hero (task 48): LED halation/bloom, film grain, mild vignette. System python (cv2 + numpy).
#   python website/_render/post_hero.py <in_16bit.png> <out_base_without_ext>   -> <out>.jpg (q92) + <out>.webp (q86)
import sys, cv2, numpy as np
src, dst = sys.argv[1], sys.argv[2]
img = cv2.imread(src, cv2.IMREAD_UNCHANGED)
if img is None: sys.exit('cannot read ' + src)
img = img[..., :3].astype(np.float32) / (65535.0 if img.dtype == np.uint16 else 255.0)
h, w = img.shape[:2]; k = w / 960.0
lum = img.max(axis=2)
hi = img * np.clip((lum - 0.72) / 0.28, 0, 1)[..., None]           # only near-clipped pixels (LED cores) bloom
bloom = np.zeros_like(img)
for sigma, wt in ((2.5, 0.45), (9, 0.30), (28, 0.22), (70, 0.12)):
    bloom += cv2.GaussianBlur(hi, (0, 0), sigma * k) * wt
out = img + bloom * 0.9
out = np.clip(out, 0, None)
out = np.where(out > 0.9, 0.9 + (1 - np.exp(-(out - 0.9) * 4)) * 0.1, out)
yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
r = np.sqrt(((xx - w / 2) / (w / 2)) ** 2 + ((yy - h / 2) / (h / 2)) ** 2)
out *= (1 - 0.22 * np.clip(r - 0.55, 0, None) ** 1.6)[..., None]
rng = np.random.default_rng(48)
grain = cv2.GaussianBlur(rng.normal(0, 1, (h, w)).astype(np.float32), (0, 0), 0.6 * k)
out += (grain * 0.016 * (0.4 + 0.6 * (1 - out.mean(axis=2))))[..., None]
out8 = (np.clip(out, 0, 1) * 255 + 0.5).astype(np.uint8)
cv2.imwrite(dst + '.jpg', out8, [cv2.IMWRITE_JPEG_QUALITY, 92])
cv2.imwrite(dst + '.webp', out8, [cv2.IMWRITE_WEBP_QUALITY, 86])
print('wrote', dst + '.jpg', dst + '.webp', out8.shape)
