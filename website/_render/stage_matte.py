"""Task 54 attempt 2: BiRefNet matte of the people in reference/stage_hero_ref.jpg (rembg, MIT/Apache).
Run: python -I website/_render/stage_matte.py   -> _chatgpt_stage/matte_people.png (8-bit alpha, full res)
Model is downloaded once by rembg to ~/.u2net (birefnet-general, ~170 MB, owner approved 12 Dec).
Upscales 2x before matting (photo is 1600x900) so hair edges get more model resolution, then downsizes.
"""
import os, sys
import cv2, numpy as np
from PIL import Image
from rembg import new_session, remove

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
SRC = os.path.join(ROOT, 'reference', 'stage_hero_ref.jpg')
OUT = os.path.join(ROOT, '_chatgpt_stage', 'matte_people.png')
model = sys.argv[1] if len(sys.argv) > 1 else 'birefnet-general'

im = Image.open(SRC).convert('RGB')
W, H = im.size
sess = new_session(model)
big = im.resize((W * 2, H * 2), Image.LANCZOS)
a = remove(big, session=sess, only_mask=True)
a = np.array(a.resize((W, H), Image.LANCZOS))
cv2.imwrite(OUT, a)
print(model, a.shape, 'mean', a.mean(), 'frac>128', (a > 128).mean())
