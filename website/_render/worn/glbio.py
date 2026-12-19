"""Read and rewrite SURGE GLBs without Blender (task 119). Coordinates in/out are BLENDER axes (x right, y back, z up, front -y),
the file itself is glTF Y-up (x, z, -y). Node transforms are baked into the vertices on read and dropped on write.
Only POSITION / NORMAL / TEXCOORD_0 primitives are rewritten; images and materials are carried over byte for byte."""
import json, struct, copy
import numpy as np

CT = {5126: np.float32, 5125: np.uint32, 5123: np.uint16, 5121: np.uint8, 5120: np.int8, 5122: np.int16}
NC = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}


def _node_matrix(n):
    if 'matrix' in n: return np.array(n['matrix'], float).reshape(4, 4).T
    m = np.eye(4); t = n.get('translation', [0, 0, 0]); x, y, z, w = n.get('rotation', [0, 0, 0, 1]); s = n.get('scale', [1, 1, 1])
    R = np.array([[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
                  [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
                  [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]])
    m[:3, :3] = R * np.array(s); m[:3, 3] = t
    return m


def _read_acc(j, binc, i, raw_ints=False):
    a = j['accessors'][i]; bv = j['bufferViews'][a['bufferView']]
    dt = CT[a['componentType']]; nc = NC[a['type']]; isz = np.dtype(dt).itemsize
    stride = bv.get('byteStride') or isz * nc
    base = bv.get('byteOffset', 0) + a.get('byteOffset', 0); n = a['count']
    raw = np.frombuffer(binc, np.uint8)
    if stride == isz * nc:
        arr = np.frombuffer(binc, dt, n * nc, base).reshape(n, nc)
    else:
        idx = base + np.arange(n)[:, None] * stride + np.arange(nc * isz)[None, :]
        arr = raw[idx].copy().view(dt).reshape(n, nc)
    if raw_ints: return arr
    if a.get('normalized') and dt != np.float32:
        return arr.astype(np.float64) / {np.int8: 127.0, np.uint8: 255.0, np.int16: 32767.0, np.uint16: 65535.0}[dt]
    return arr.astype(np.float64) if dt == np.float32 else arr.astype(np.int64)


def to_blender(v): return np.stack([v[:, 0], -v[:, 2], v[:, 1]], 1)
def to_gltf(v): return np.stack([v[:, 0], v[:, 2], -v[:, 1]], 1)


class Prim:
    def __init__(self, node_name, mesh_name, mat, pos, nrm, uv, tri, mesh_i, prim_i, extras):
        self.node, self.mesh, self.mat = node_name, mesh_name, mat
        self.pos, self.nrm, self.uv, self.tri = pos, nrm, uv, tri
        self.mesh_i, self.prim_i, self.extras = mesh_i, prim_i, extras


class Glb:
    def __init__(self, path):
        with open(path, 'rb') as fh: b = fh.read()
        ln = struct.unpack_from('<I', b, 12)[0]
        self.j = json.loads(b[20:20 + ln]); off = 20 + ln
        l2, _ = struct.unpack_from('<II', b, off); self.bin = b[off + 8:off + 8 + l2]
        self.prims = []
        j = self.j
        def walk(i, parent):
            n = j['nodes'][i]; m = parent @ _node_matrix(n)
            if 'mesh' in n:
                for pi, pr in enumerate(j['meshes'][n['mesh']]['primitives']):
                    at = pr['attributes']
                    unknown = set(at) - {'POSITION', 'NORMAL', 'TEXCOORD_0', 'COLOR_0'}
                    if unknown: self.unsupported = getattr(self, 'unsupported', set()) | unknown   # readable, but save() refuses
                    p = _read_acc(j, self.bin, at['POSITION']); nr = _read_acc(j, self.bin, at['NORMAL']) if 'NORMAL' in at else None
                    uv = _read_acc(j, self.bin, at['TEXCOORD_0']) if 'TEXCOORD_0' in at else None
                    tri = _read_acc(j, self.bin, pr['indices']).reshape(-1, 3) if 'indices' in pr else np.arange(len(p)).reshape(-1, 3)
                    R = m[:3, :3]
                    if np.linalg.det(R) < 0: tri = tri[:, [0, 2, 1]]       # a mirrored node: baking the mirror reverses the winding
                    col = None
                    if 'COLOR_0' in at:
                        ca = j['accessors'][at['COLOR_0']]; col = (_read_acc(j, self.bin, at['COLOR_0'], True), ca['componentType'], ca['type'], ca.get('normalized', False))
                    w = (R @ p.T).T + m[:3, 3]
                    if nr is not None:
                        nr = (np.linalg.inv(R).T @ nr.T).T; nr /= np.linalg.norm(nr, axis=1, keepdims=True)
                        nr = to_blender(nr)
                    mat = j['materials'][pr['material']]['name'] if 'material' in pr else None
                    self.prims.append(Prim(n.get('name', str(i)), j['meshes'][n['mesh']].get('name'), mat, to_blender(w), nr, uv, tri.astype(np.int64), n['mesh'], pi, {'color': col, 'nrm_i8': ('NORMAL' in at and j['accessors'][at['NORMAL']]['componentType'] == 5120)}))
            for c in n.get('children', []): walk(c, m)
        for r in j['scenes'][j.get('scene', 0)]['nodes']: walk(r, np.eye(4))

    # -------------------------------------------------------------- write
    def save(self, path):
        if getattr(self, 'unsupported', None): raise ValueError('cannot rewrite attributes %s' % self.unsupported)
        j = copy.deepcopy(self.j); out = bytearray(); bvs = []; accs = []

        def pad():
            while len(out) % 4: out.append(0)

        def put(arr, dtype, typ, target, minmax=False):
            pad(); a = np.ascontiguousarray(arr.astype(dtype)); off = len(out); out.extend(a.tobytes())
            bvs.append({'buffer': 0, 'byteOffset': off, 'byteLength': a.nbytes, 'target': target})
            acc = {'bufferView': len(bvs) - 1, 'componentType': {np.float32: 5126, np.uint32: 5125, np.uint16: 5123, np.uint8: 5121}[dtype], 'count': len(a), 'type': typ}
            if minmax: acc['min'] = a.min(0).tolist(); acc['max'] = a.max(0).tolist()
            accs.append(acc); return len(accs) - 1
        # one mesh node per original node: write each primitive in the order read
        for pr in self.prims:
            jp = j['meshes'][pr.mesh_i]['primitives'][pr.prim_i]
            at = {'POSITION': put(to_gltf(pr.pos), np.float32, 'VEC3', 34962, True)}
            if pr.nrm is not None:
                if pr.extras.get('nrm_i8'):
                    nn = np.round(np.clip(to_gltf(pr.nrm), -1, 1) * 127).astype(np.int8)
                    pad(); off = len(out); a8 = np.ascontiguousarray(np.concatenate([nn, np.zeros((len(nn), 1), np.int8)], 1))   # 4-byte aligned rows
                    out.extend(a8.tobytes()); bvs.append({'buffer': 0, 'byteOffset': off, 'byteLength': a8.nbytes, 'byteStride': 4, 'target': 34962})
                    accs.append({'bufferView': len(bvs) - 1, 'componentType': 5120, 'count': len(nn), 'type': 'VEC3', 'normalized': True}); at['NORMAL'] = len(accs) - 1
                else:
                    at['NORMAL'] = put(to_gltf(pr.nrm), np.float32, 'VEC3', 34962)
            if pr.uv is not None: at['TEXCOORD_0'] = put(pr.uv, np.float32, 'VEC2', 34962)
            if pr.extras.get('color') is not None:
                carr, cct, ctype, cnorm = pr.extras['color']
                at['COLOR_0'] = put(carr, CT[cct], ctype, 34962)
                if cnorm: accs[at['COLOR_0']]['normalized'] = True
            jp['attributes'] = at
            jp['indices'] = put(pr.tri.reshape(-1, 1), np.uint16 if len(pr.pos) < 65535 else np.uint32, 'SCALAR', 34963)
        for img in j.get('images', []):
            if 'bufferView' in img:
                ob = self.j['bufferViews'][img['bufferView']]; pad(); off = len(out)
                out.extend(self.bin[ob.get('byteOffset', 0):ob.get('byteOffset', 0) + ob['byteLength']])
                bvs.append({'buffer': 0, 'byteOffset': off, 'byteLength': ob['byteLength']}); img['bufferView'] = len(bvs) - 1
        pad()
        j['bufferViews'], j['accessors'] = bvs, accs; j['buffers'] = [{'byteLength': len(out)}]
        for n in j['nodes']:
            for k in ('translation', 'rotation', 'scale', 'matrix'): n.pop(k, None)
        # flat scene: every mesh node at the root so baked world coordinates stay valid
        for n in j['nodes']: n.pop('children', None)
        j['scenes'][j.get('scene', 0)]['nodes'] = [i for i, n in enumerate(j['nodes']) if 'mesh' in n]
        js = json.dumps(j, separators=(',', ':')).encode()
        while len(js) % 4: js += b' '
        total = 12 + 8 + len(js) + 8 + len(out)
        with open(path, 'wb') as f:
            f.write(struct.pack('<III', 0x46546C67, 2, total)); f.write(struct.pack('<II', len(js), 0x4E4F534A)); f.write(js)
            f.write(struct.pack('<II', len(out), 0x004E4942)); f.write(bytes(out))


def smooth_normals(pos, tri, tol=1e-4):
    """Area-weighted vertex normals, welded by position so UV seams stay smooth."""
    key = np.round(pos / tol).astype(np.int64)
    _, inv = np.unique(key, axis=0, return_inverse=True); inv = inv.reshape(-1)
    fn = np.cross(pos[tri[:, 1]] - pos[tri[:, 0]], pos[tri[:, 2]] - pos[tri[:, 0]])
    acc = np.zeros((inv.max() + 1, 3))
    for k in range(3): np.add.at(acc, inv[tri[:, k]], fn)
    ln = np.linalg.norm(acc, axis=1, keepdims=True); ln[ln == 0] = 1
    return (acc / ln)[inv]


def update_normals(pr, new_pos):
    """Keep the original (possibly hard-edged) normals but carry over the change caused by the deformation."""
    old = smooth_normals(pr.pos, pr.tri); new = smooth_normals(new_pos, pr.tri)
    n = pr.nrm + (new - old) if pr.nrm is not None else new
    ln = np.linalg.norm(n, axis=1, keepdims=True); ln[ln == 0] = 1
    return n / ln
