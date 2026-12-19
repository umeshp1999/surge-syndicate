"""Write worn/mannequin_worn.glb: the shop mannequin with a rounder display-mannequin head (task 119). mannequin.glb is not touched.
python make_mannequin_worn.py"""
import os, sys, json
import numpy as np
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import glbio, worn_core as W

A3D = os.path.normpath(os.path.join(HERE, '..', '..', 'assets', '3d')); WORN = os.path.join(A3D, 'worn')
os.makedirs(WORN, exist_ok=True)
g = glbio.Glb(os.path.join(A3D, 'mannequin.glb'))
rep = {}
for pr in g.prims:
    new = W.head_map(pr.pos)
    pr.nrm = glbio.update_normals(pr, new)
    head = pr.pos[:, 2] > 1.70
    rep['before'] = dict(width=float(np.ptp(pr.pos[head, 0])), depth=float(np.ptp(pr.pos[head, 1])), top=float(pr.pos[:, 2].max()))
    pr.pos = new
    rep['after'] = dict(width=float(np.ptp(new[head, 0])), depth=float(np.ptp(new[head, 1])), top=float(new[:, 2].max()))
out = os.path.join(WORN, 'mannequin_worn.glb'); g.save(out)
rep['bytes'] = os.path.getsize(out)
print(json.dumps(rep))
