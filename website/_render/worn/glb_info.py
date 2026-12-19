# Parse GLBs without Blender: per-mesh-node world bbox (glTF Y-up metres) + vertex counts.
# python worn/glb_info.py file.glb [...]
import json, struct, sys, os
import numpy as np


def load(path):
    b = open(path, 'rb').read()
    ln = struct.unpack_from('<I', b, 12)[0]
    j = json.loads(b[20:20 + ln])
    off = 20 + ln
    binc = b''
    if off + 8 <= len(b):
        l2, t = struct.unpack_from('<II', b, off)
        binc = b[off + 8:off + 8 + l2]
    return j, binc


def node_matrix(n):
    if 'matrix' in n:
        return np.array(n['matrix'], float).reshape(4, 4).T
    m = np.eye(4)
    t = n.get('translation', [0, 0, 0]); r = n.get('rotation', [0, 0, 0, 1]); s = n.get('scale', [1, 1, 1])
    x, y, z, w = r
    R = np.array([[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
                  [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
                  [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]])
    m[:3, :3] = R * np.array(s); m[:3, 3] = t
    return m


def positions(j, binc, acc_i):
    a = j['accessors'][acc_i]; bv = j['bufferViews'][a['bufferView']]
    ct = {5126: ('f4', 4), 5123: ('u2', 2), 5121: ('u1', 1), 5120: ('i1', 1), 5122: ('i2', 2), 5125: ('u4', 4)}[a['componentType']]
    nc = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}[a['type']]
    stride = bv.get('byteStride') or ct[1] * nc
    base = bv.get('byteOffset', 0) + a.get('byteOffset', 0)
    n = a['count']
    out = np.zeros((n, nc))
    raw = np.frombuffer(binc, dtype=np.uint8)
    for i in range(nc):
        idx = base + np.arange(n) * stride + i * ct[1]
        buf = np.stack([raw[idx + k] for k in range(ct[1])], 1).copy().view(ct[0]).reshape(n)
        out[:, i] = buf
    if a.get('normalized'):
        mx = {'u1': 255, 'i1': 127, 'u2': 65535, 'i2': 32767}[ct[0]]
        out = out / mx
    return out


def world_verts(path):
    """Returns list of (node_name, mesh_name, Nx3 world verts, tri indices)."""
    j, binc = load(path)
    res = []
    scene = j['scenes'][j.get('scene', 0)]

    def walk(i, parent):
        n = j['nodes'][i]
        m = parent @ node_matrix(n)
        if 'mesh' in n:
            for prim in j['meshes'][n['mesh']]['primitives']:
                p = positions(j, binc, prim['attributes']['POSITION'])
                tri = positions(j, binc, prim['indices']).astype(int).reshape(-1) if 'indices' in prim else np.arange(len(p))
                w = (m[:3, :3] @ p.T).T + m[:3, 3]
                res.append((n.get('name', str(i)), j['meshes'][n['mesh']].get('name'), w, tri.reshape(-1, 3)))
        for c in n.get('children', []): walk(c, m)
    for r in scene['nodes']: walk(r, np.eye(4))
    return res


if __name__ == '__main__':
    for f in sys.argv[1:]:
        rows = world_verts(f)
        allv = np.concatenate([r[2] for r in rows])
        print('%s  %.2f MB  prims %d  verts %d  bbox min %s max %s' % (os.path.basename(f), os.path.getsize(f) / 1e6, len(rows), len(allv),
              np.round(allv.min(0), 3).tolist(), np.round(allv.max(0), 3).tolist()))
