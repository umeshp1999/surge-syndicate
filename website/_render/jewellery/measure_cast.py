# Mean colour of bright opaque pixels in a region: python -I measure_cast.py <png> y0 y1 [minmax]
import sys
import numpy as np
from PIL import Image
im = np.asarray(Image.open(sys.argv[1]).convert('RGBA')).astype(float)
y0, y1 = int(sys.argv[2]), int(sys.argv[3]); lo = float(sys.argv[4]) if len(sys.argv) > 4 else 120
r = im[y0:y1]; m = (r[..., 3] > 250) & (r[..., :3].max(-1) > lo); px = r[..., :3][m]
mu = px.mean(0); print('px', int(m.sum()), 'mean', [round(float(v), 1) for v in mu], 'R-G', round(float(mu[0] - mu[1]), 1), 'B-G', round(float(mu[2] - mu[1]), 1))
