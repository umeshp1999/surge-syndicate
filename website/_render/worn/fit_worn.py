"""Fit the SURGE garments to the chrome mannequin and write worn versions (task 119).
python website/_render/worn/fit_worn.py [tank tee_eye hoodie_raw hoodie_raw_open cargo_cage]
Reads  assets/3d/<name>.glb (never modified), writes assets/3d/worn/<name>.glb + _swarm/task-119/fit_<name>.json
"""
import os, sys, json
import numpy as np
from scipy import sparse

HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import worn_core as W
import glbio

A3D = os.path.normpath(os.path.join(HERE, '..', '..', 'assets', '3d'))
WORN = os.path.join(A3D, 'worn')
PROOF = os.path.normpath(os.path.join(HERE, '..', '..', '..', '_swarm', 'task-119'))
CLEAR = 0.004          # metres of air between skin and cloth after the push

PIECES = {   # name -> (source glb, kind)
    'tank': ('tank', 'top'), 'tee_eye': ('tee_eye', 'top'), 'hoodie_raw': ('hoodie_raw', 'top'),
    'hoodie_raw_open': ('hoodie_raw', 'top_open'), 'cargo_cage': ('cargo_cage', 'pants'),
    'gear_balaclava': ('gear_balaclava', 'head'), 'gear_visor': ('gear_visor', 'head')}
COPY = ['gear_boots', 'gear_earplug']      # fitted to this body in task 34, already >= 0.2 mm off the skin: copied byte for byte (the boots share one mesh between both feet)
for _n in ('gear_harness', 'gear_chest_rig', 'gear_gloves'): PIECES[_n] = (_n, 'static')   # only a 0.6 mm skin clearance is enforced


def body():
    g = glbio.Glb(os.path.join(WORN, 'mannequin_worn.glb')); p = g.prims[0]
    return W.Body(p.pos, p.nrm)


def weld_graph(pos, tri):
    key = np.round(pos / 1e-4).astype(np.int64)
    _, inv = np.unique(key, axis=0, return_inverse=True); inv = inv.reshape(-1)
    n = inv.max() + 1
    e = np.concatenate([tri[:, [0, 1]], tri[:, [1, 2]], tri[:, [2, 0]]]); e = inv[e]
    e = e[e[:, 0] != e[:, 1]]
    A = sparse.coo_matrix((np.ones(len(e)), (e[:, 0], e[:, 1])), shape=(n, n)).tocsr(); A = ((A + A.T) > 0).astype(float)
    return inv, A


def relax(pos, tri, mask, iters=3, a=0.5):
    """Laplacian relax of the masked verts (welded, so seams stay closed); caller pushes out again afterwards."""
    inv, A = weld_graph(pos, tri)
    deg = np.asarray(A.sum(1)).ravel(); deg[deg == 0] = 1
    wm = np.zeros(inv.max() + 1, bool); wm[inv[mask]] = True
    # dilate two rings so the relax blends into the untouched cloth
    for _ in range(2): wm = wm | (A @ wm.astype(float) > 0)
    p = pos.copy()
    for _ in range(iters):
        nw = np.zeros((inv.max() + 1, 3)); cnt = np.zeros(inv.max() + 1)
        np.add.at(nw, inv, p); np.add.at(cnt, inv, 1); nw /= cnt[:, None]
        avg = (A @ nw) / deg[:, None]
        tgt = nw * (1 - a) + avg * a
        p = np.where(wm[inv][:, None], tgt[inv], p)
    return p


EASE = {'tank': (0.84, 0.96), 'tee_eye': (0.90, 1.00), 'hoodie_raw': (0.93, 1.03), 'hoodie_raw_open': (0.93, 1.03)}   # (width, depth) scale of the torso


def fit_prim(pr, kind, bd, tags=None, ease=(0.8, 0.95), pr_is_tank=False):
    p0 = pr.pos
    if kind.startswith('top'):
        p1 = W.fit_top(p0, *ease, arms=not pr_is_tank)
        if kind == 'top_open' and tags is not None: p1 = W.open_front(p1, sgn=tags)
    elif kind == 'head':
        p1 = W.head_map(p0)
    elif kind == 'static':
        p1 = p0.copy()
    else:
        p1 = W.fit_pants(p0)
    p2 = W.push_out(p1, bd, {'head': 0.002, 'static': 0.0006}.get(kind, CLEAR))
    moved = np.linalg.norm(p2 - p1, axis=1) > 0.0005
    if moved.any():
        p3 = relax(p2, pr.tri, moved)
        p2 = W.push_out(p3, bd, {'head': 0.002, 'static': 0.0006}.get(kind, CLEAR))
    return p2, int(moved.sum())


def split_front(pr, tol=0.0065):
    """Cut a prim along the centre front (x = 0, y < -.03, garment frame). Returns the per-vertex side tag (+1/-1)."""
    pos, tri = pr.pos.copy(), pr.tri
    front_v = pos[:, 1] < -0.03
    snap = front_v & (np.abs(pos[:, 0]) < tol)
    pos[snap, 0] = 0.0
    cen = pos[tri].mean(1)
    is_front = cen[:, 1] < -0.03
    side = np.where(cen[:, 0] >= 0, 1, -1)
    used = {1: set(), -1: set()}
    for s in (1, -1):
        used[s] = set(np.unique(tri[is_front & (side == s)]))
    both = sorted(used[1] & used[-1])
    n0 = len(pos)
    clone = {v: n0 + k for k, v in enumerate(both)}
    newpos = np.concatenate([pos, pos[both]]) if both else pos
    newuv = np.concatenate([pr.uv, pr.uv[both]]) if pr.uv is not None and both else pr.uv
    newn = np.concatenate([pr.nrm, pr.nrm[both]]) if pr.nrm is not None and both else pr.nrm
    tri2 = tri.copy()
    for ti in np.nonzero(is_front & (side == -1))[0]:
        tri2[ti] = [clone.get(v, v) for v in tri[ti]]
    tags = np.where(newpos[:, 0] >= 0, 1.0, -1.0)
    for v in both: tags[v] = 1.0; tags[clone[v]] = -1.0
    only_minus = used[-1] - used[1]
    for v in only_minus: tags[v] = -1.0
    only_plus = used[1] - used[-1]
    for v in only_plus: tags[v] = 1.0
    pr.pos, pr.tri, pr.uv, pr.nrm = newpos, tri2, newuv, newn
    return tags


def fix_materials(g, name):
    """#30 review (d): cargo twill normal 3x weaker. (e): black garments neutral (the colours were 12-16 % blue heavy)."""
    for m in g.j.get('materials', []):
        pb = m.setdefault('pbrMetallicRoughness', {})
        if name == 'cargo_cage' and 'normalTexture' in m: m['normalTexture']['scale'] = round(m['normalTexture']['scale'] / 3.2, 3)
        if name.startswith('hoodie') or name == 'cargo_cage':
            if m['name'] in ('rib', 'shell', 'webbing', 'black_thread') and 'baseColorFactor' in pb:
                r, _, _, a = pb['baseColorFactor']; pb['baseColorFactor'] = [r, r, r, a]
            if m['name'].endswith('_fabric') and 'baseColorTexture' in pb: pb['baseColorFactor'] = [1.0, 1.0, 0.89, 1.0]


def fit(name):
    src, kind = PIECES[name]
    sp = os.path.join(WORN, 'src', src + '.glb')      # finish.py SURGE_FIX=1 output (#30 geometry fixes) when present
    g = glbio.Glb(sp if os.path.exists(sp) else os.path.join(A3D, src + '.glb')); bd = body()
    rep = dict(name=name, source=src + '.glb', kind=kind, prims=[])
    for pr in g.prims:
        tags = None
        if kind == 'top_open' and ((pr.mat or '').endswith('fabric') or pr.mesh == 'collar' or pr.mat in ('shell', 'black_thread')):
            tags = split_front(pr)
        old_pos = pr.pos
        newp, nmoved = fit_prim(pr, kind, bd, tags, EASE.get(name, (0.8, 0.95)), name == 'tank')
        rep['prims'].append(dict(node=pr.node, material=pr.mat, verts=len(newp), pushed_verts=nmoved))
        if pr.nrm is not None: pr.nrm = glbio.update_normals(pr, newp)
        pr.pos = newp
    fix_materials(g, name)
    os.makedirs(WORN, exist_ok=True); os.makedirs(PROOF, exist_ok=True)
    out = os.path.join(WORN, name + '.glb'); g.save(out)
    rep['bytes'] = os.path.getsize(out)
    json.dump(rep, open(os.path.join(PROOF, 'fit_%s.json' % name), 'w'), indent=1)
    print(name, 'prims', len(g.prims), 'bytes', rep['bytes'], 'pushed', sum(p['pushed_verts'] for p in rep['prims']))
    return out


def copy(name):
    import shutil
    os.makedirs(WORN, exist_ok=True); shutil.copyfile(os.path.join(A3D, name + '.glb'), os.path.join(WORN, name + '.glb'))
    print(name, 'copied', os.path.getsize(os.path.join(WORN, name + '.glb')))


if __name__ == '__main__':
    todo = sys.argv[1:] or list(PIECES) + COPY
    for n in todo: (copy if n in COPY else fit)(n)
