# Geometry/units check for the 4 SURGE jewellery GLBs (task 17). Plain python, no deps. Run with `python -I check_jewellery.py [glb_dir] [out.json]`.
# Writes the measured data (tri counts, bbox in mm, sizes) as JSON and exits 1 if any spec fails.
import json, struct, sys, os

GLB_DIR = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'assets', '3d')
OUT = sys.argv[2] if len(sys.argv) > 2 else None

# name -> (max bbox extent per axis in mm [min,max] of the LARGEST extent, tri range, what it is)
SPEC = {
    'jewel_ring':    dict(largest_mm=(30, 48),   tris=(3000, 90000),  note='ring ~20 mm ID, thorns out'),
    'jewel_chain':   dict(largest_mm=(150, 520), tris=(3000, 90000),  note='necklace, 20 in = 510 mm'),
    'jewel_cuff':    dict(largest_mm=(12, 30),   tris=(1500, 90000),  note='ear cuff'),
    'jewel_pendant': dict(largest_mm=(38, 120),  tris=(1500, 90000),  note='bone thorn 38 mm + bail + chain'),
}
MAX_BYTES = 1_000_000


def read_glb(path):
    d = open(path, 'rb').read()
    magic, ver, length = struct.unpack('<4sII', d[:12])
    assert magic == b'glTF' and length == len(d), 'bad glb header'
    off, js = 12, None
    while off < len(d):
        clen, ctype = struct.unpack('<I4s', d[off:off + 8])
        if ctype == b'JSON':
            js = json.loads(d[off + 8:off + 8 + clen])
        off += 8 + clen + 0
    return js, len(d)


def _mat(n):
    """4x4 (row-major lists) from a glTF node's matrix or TRS."""
    if 'matrix' in n:
        m = n['matrix']; return [[m[c * 4 + r] for c in range(4)] for r in range(4)]
    t = n.get('translation', [0, 0, 0]); q = n.get('rotation', [0, 0, 0, 1]); s = n.get('scale', [1, 1, 1])
    x, y, z, w = q
    R = [[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
         [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
         [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]]
    return [[R[r][c] * s[c] for c in range(3)] + [t[r]] for r in range(3)] + [[0, 0, 0, 1]]


def _mul(a, b): return [[sum(a[r][k] * b[k][c] for k in range(4)) for c in range(4)] for r in range(4)]


def measure(js):
    """Rendered tri count (every node instance counted), unique-mesh tri count, and the world bbox in mm from POSITION min/max corners
    under the full node transforms (rotations included: chain links are rotated instances)."""
    acc = js['accessors']; nodes = js.get('nodes', []); tris = 0; seen = {}
    lo = [1e9] * 3; hi = [-1e9] * 3; inst = 0
    def walk(i, M):
        nonlocal tris, inst
        n = nodes[i]; M = _mul(M, _mat(n))
        if 'mesh' in n:
            inst += 1
            for pi, p in enumerate(js['meshes'][n['mesh']]['primitives']):
                t = acc[p['indices']]['count'] // 3 if 'indices' in p else acc[p['attributes']['POSITION']]['count'] // 3
                tris += t; seen[(n['mesh'], pi)] = t
                a = acc[p['attributes']['POSITION']]
                for cx in (a['min'][0], a['max'][0]):
                    for cy in (a['min'][1], a['max'][1]):
                        for cz in (a['min'][2], a['max'][2]):
                            for k in range(3):
                                v = M[k][0] * cx + M[k][1] * cy + M[k][2] * cz + M[k][3]; lo[k] = min(lo[k], v); hi[k] = max(hi[k], v)
        for c in n.get('children', []): walk(c, M)
    I = [[1, 0, 0, 0], [0, 1, 0, 0], [0, 0, 1, 0], [0, 0, 0, 1]]
    for r in js['scenes'][0]['nodes']: walk(r, I)
    return tris, [round((hi[k] - lo[k]) * 1000, 2) for k in range(3)], sum(seen.values()), inst


results, fails = {}, []
for name, sp in SPEC.items():
    p = os.path.join(GLB_DIR, name + '.glb')
    if not os.path.exists(p):
        fails.append(name + ': missing ' + p); continue
    js, size = read_glb(p); tris, ext, utris, inst = measure(js)
    big = max(ext)
    results[name] = dict(bytes=size, tris=tris, unique_mesh_tris=utris, mesh_nodes=inst, extent_mm=ext, vertex_colour=any('COLOR_0' in pr['attributes'] for m in js['meshes'] for pr in m['primitives']), textures=len(js.get('textures', [])), materials=len(js.get('materials', [])), note=sp['note'])
    if size > MAX_BYTES: fails.append('%s: %d bytes > 1 MB' % (name, size))
    if not sp['tris'][0] <= tris <= sp['tris'][1]: fails.append('%s: %d tris outside %s' % (name, tris, sp['tris']))
    if not sp['largest_mm'][0] <= big <= sp['largest_mm'][1]: fails.append('%s: largest extent %.1f mm outside %s (units must be metres)' % (name, big, sp['largest_mm']))
if OUT: json.dump(dict(results=results, fails=fails), open(OUT, 'w'), indent=1)
print(json.dumps(results, indent=1)); print('FAILS:', len(fails))
for f in fails: print(' -', f)
sys.exit(1 if fails else 0)
