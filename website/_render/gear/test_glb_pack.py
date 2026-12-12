"""python gear/test_glb_pack.py : NORMAL -> byte, COLOR_0 -> ubyte, decoded values unchanged within quantisation error"""
import json, struct, unittest
import numpy as np
import glb_pack as P


def make_glb(nrm, col):
    n = len(nrm); pos = np.arange(n * 3, dtype='<f4'); idx = np.arange(n, dtype='<u2')
    blobs = [pos.tobytes(), np.asarray(nrm, '<f4').tobytes(), np.asarray(col, '<f4').tobytes(), idx.tobytes()]
    views, off, binc = [], 0, b''
    for bl in blobs:
        views.append(dict(buffer=0, byteOffset=off, byteLength=len(bl))); binc += bl + b'\0' * (-len(bl) % 4); off = len(binc)
    acc = [dict(bufferView=0, componentType=5126, count=n, type='VEC3', min=[0, 1, 2], max=[1, 2, 3]),
           dict(bufferView=1, componentType=5126, count=n, type='VEC3'), dict(bufferView=2, componentType=5126, count=n, type='VEC3'),
           dict(bufferView=3, componentType=5123, count=n, type='SCALAR')]
    js = dict(asset=dict(version='2.0'), buffers=[dict(byteLength=len(binc))], bufferViews=views, accessors=acc,
              meshes=[dict(primitives=[dict(attributes=dict(POSITION=0, NORMAL=1, COLOR_0=2), indices=3)])])
    return P.write_glb(js, binc)


def read(glb, attr):
    js, binc = P.read_glb(glb)
    a = js['accessors'][js['meshes'][0]['primitives'][0]['attributes'][attr]]; v = js['bufferViews'][a['bufferView']]
    dt = {5120: np.int8, 5121: np.uint8, 5126: np.float32}[a['componentType']]
    comps = 3 if a['type'] == 'VEC3' else 4
    stride = v.get('byteStride', comps * np.dtype(dt).itemsize) // np.dtype(dt).itemsize
    raw = np.frombuffer(binc[v['byteOffset']:v['byteOffset'] + v['byteLength']], dt).reshape(a['count'], stride)[:, :comps].astype(float)
    return js, a, raw / {5120: 127.0, 5121: 255.0, 5126: 1.0}[a['componentType']]


class Quantise(unittest.TestCase):
    def setUp(s):
        rng = np.random.default_rng(1)
        n = rng.normal(size=(300, 3)); s.n = n / np.linalg.norm(n, axis=1, keepdims=True); s.c = rng.random((300, 3))
        s.src = make_glb(s.n, s.c); s.out = P.quantise(s.src)

    def test_normals_and_colours_decode_close(s):
        _, a, n = read(s.out, 'NORMAL')
        s.assertEqual((a['componentType'], a['normalized']), (5120, True)); np.testing.assert_allclose(n, s.n, atol=1 / 127)
        _, a, c = read(s.out, 'COLOR_0')
        s.assertEqual((a['componentType'], a['type']), (5121, 'VEC4')); np.testing.assert_allclose(c[:, :3], s.c, atol=1 / 255)
        np.testing.assert_allclose(c[:, 3], 1.0)

    def test_declares_the_extension_and_shrinks(s):
        js, _ = P.read_glb(s.out)
        s.assertIn('KHR_mesh_quantization', js['extensionsRequired']); s.assertIn('KHR_mesh_quantization', js['extensionsUsed'])
        s.assertLess(len(s.out), len(s.src) - 300 * 14)
        s.assertEqual(struct.unpack('<I', s.out[8:12])[0], len(s.out))
        for v in js['bufferViews']:
            s.assertEqual(v['byteOffset'] % 4, 0)


if __name__ == '__main__':
    unittest.main()
