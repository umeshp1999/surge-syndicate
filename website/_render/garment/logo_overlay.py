"""Overlay of the printed chest wordmark on the client's official logo. usage: python logo_overlay.py <out.png> [atlas_color.png]
white = both, red = official only, blue = print only."""
import os, sys
import numpy as np
from PIL import Image
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import atlas, proof_core as P

ref, got = P.wordmark_masks(atlas.art_alpha('wordmark'))
rgb = np.zeros(ref.shape + (3,), np.uint8)
rgb[ref & got] = (235, 232, 225); rgb[ref & ~got] = (255, 40, 40); rgb[got & ~ref] = (60, 120, 255)
Image.fromarray(rgb).resize((ref.shape[1] * 2, ref.shape[0] * 2), Image.NEAREST).save(sys.argv[1])
print('IoU %.3f' % ((ref & got).sum() / (ref | got).sum()), 'ref', ref.shape, 'print', atlas.art_alpha('wordmark').size)
