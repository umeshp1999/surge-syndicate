"""bpy-free GLB repacking: quantise normals / vertex colours (KHR_mesh_quantization) and re-encode textures. No geometry is removed."""
import io, json, struct
import numpy as np


def read_glb(b):
    jl = struct.unpack('<I', b[12:16])[0]; js = json.loads(b[20:20 + jl]); bo = 20 + jl
    return js, b[bo + 8:bo + 8 + struct.unpack('<I', b[bo:bo + 4])[0]]


def write_glb(js, binc):
    binc += b'\0' * (-len(binc) % 4); js['buffers'][0]['byteLength'] = len(binc)
    jb = json.dumps(js, separators=(',', ':')).encode(); jb += b' ' * (-len(jb) % 4)
    return struct.pack('<4sII', b'glTF', 2, 28 + len(jb) + len(binc)) + struct.pack('<I4s', len(jb), b'JSON') + jb + struct.pack('<I4s', len(binc), b'BIN\0') + binc


def _rebuild(js, binc, new_data):
    """new_data: {bufferView index: replacement bytes}"""
    out, pos = [], 0
    for i, v in enumerate(js['bufferViews']):
        data = new_data.get(i)
        if data is None:
            data = binc[v.get('byteOffset', 0):v.get('byteOffset', 0) + v['byteLength']]
        pad = -pos % 4; out.append(b'\0' * pad + data); pos += pad
        v['byteOffset'] = pos; v['byteLength'] = len(data); pos += len(data)
    return write_glb(js, b''.join(out))


def quantise(b):
    js, binc = read_glb(b); acc = js['accessors']; new = {}; done = set()
    for m in js['meshes']:
        for p in m['primitives']:
            for name, ai in p['attributes'].items():
                if ai in done or not (name == 'NORMAL' or name.startswith('COLOR_')):
                    continue
                done.add(ai); a = acc[ai]; v = js['bufferViews'][a['bufferView']]
                if a['componentType'] != 5126 or v.get('byteStride') or a.get('byteOffset'):
                    continue
                comps = {'VEC3': 3, 'VEC4': 4}[a['type']]
                x = np.frombuffer(binc, '<f4', a['count'] * comps, v.get('byteOffset', 0)).reshape(-1, comps)
                if name == 'NORMAL':
                    q = np.zeros((a['count'], 4), np.int8); q[:, :3] = np.rint(np.clip(x, -1, 1) * 127)
                    a['componentType'] = 5120
                else:
                    q = np.full((a['count'], 4), 255, np.uint8); q[:, :comps] = np.rint(np.clip(x, 0, 1) * 255)
                    a['componentType'] = 5121; a['type'] = 'VEC4'
                a['normalized'] = True; a.pop('min', None); a.pop('max', None)
                v['byteStride'] = 4; new[a['bufferView']] = q.tobytes()
    if new:
        for k in ('extensionsUsed', 'extensionsRequired'):
            js[k] = sorted(set(js.get(k, [])) | {'KHR_mesh_quantization'})
    return _rebuild(js, binc, new)


def _gc(js, binc):
    """drop accessors and buffer views no primitive / image uses any more, then repack the buffer"""
    used_a = sorted({a for m in js['meshes'] for p in m['primitives'] for a in list(p['attributes'].values()) + [p['indices']]})
    used_v = sorted({js['accessors'][a]['bufferView'] for a in used_a} | {im['bufferView'] for im in js.get('images', [])})
    va = {old: i for i, old in enumerate(used_v)}; aa = {old: i for i, old in enumerate(used_a)}
    datas = [binc[v.get('byteOffset', 0):v.get('byteOffset', 0) + v['byteLength']] for v in (js['bufferViews'][i] for i in used_v)]
    js['bufferViews'] = [js['bufferViews'][i] for i in used_v]
    js['accessors'] = [js['accessors'][i] for i in used_a]
    for a in js['accessors']:
        a['bufferView'] = va[a['bufferView']]
    for m in js['meshes']:
        for p in m['primitives']:
            p['attributes'] = {k: aa[v] for k, v in p['attributes'].items()}; p['indices'] = aa[p['indices']]
    for im in js.get('images', []):
        im['bufferView'] = va[im['bufferView']]
    return _rebuild(js, b'', dict(enumerate(datas)))


def instance_mirror(b, src, dst, own=()):
    """node `dst` (an X-mirrored copy of node `src`) becomes an instance of src's mesh with scale [-1,1,1].
    Primitives whose material is in `own` (printed wordmarks: mirroring would reverse them) stay separate, un-scaled nodes on both sides"""
    js, binc = read_glb(b)
    nodes = {n.get('name'): n for n in js['nodes']}
    ns, nd = nodes[src], nodes[dst]
    mats = js.get('materials', [])
    keep = {}
    for node in (ns, nd):
        prims = js['meshes'][node['mesh']]['primitives']
        mine = [p for p in prims if mats and mats[p['material']]['name'].split('.')[0] in own]
        keep[node['name']] = (mine, [p for p in prims if p not in mine])
    scene = js['scenes'][js.get('scene', 0)]
    meshes = [m for i, m in enumerate(js['meshes']) if i not in (ns['mesh'], nd['mesh'])]
    index = {id(m): i for i, m in enumerate(meshes)}
    for node in js['nodes']:
        if 'mesh' in node and node is not ns and node is not nd:
            node['mesh'] = index[id(js['meshes'][node['mesh']])]
    meshes.append(dict(name=src, primitives=keep[src][1]))
    ns['mesh'] = nd['mesh'] = len(meshes) - 1
    nd['scale'] = [-1, 1, 1]
    if 'translation' in ns:
        t = ns['translation']; nd['translation'] = [-t[0], t[1], t[2]]
    for node in (ns, nd):
        for p in keep[node['name']][0]:
            name = '%s_%s' % (node['name'], mats[p['material']]['name'].split('.')[0])
            meshes.append(dict(name=name, primitives=[p]))
            scene['nodes'].append(len(js['nodes'])); js['nodes'].append(dict(name=name, mesh=len(meshes) - 1))
    js['meshes'] = meshes
    return _gc(js, binc)


def webp_textures(b, sizes, default=512, quality=82):
    """every image -> WebP (EXT_texture_webp), longest side capped at sizes[name] (else `default`); normal maps get a higher quality"""
    from PIL import Image
    js, binc = read_glb(b); new = {}
    for im_js in js.get('images', []):
        v = js['bufferViews'][im_js['bufferView']]
        im = Image.open(io.BytesIO(binc[v.get('byteOffset', 0):v.get('byteOffset', 0) + v['byteLength']]))
        alpha = im.mode in ('RGBA', 'LA') and im.getchannel('A').getextrema()[0] < 250
        im = im.convert('RGBA' if alpha else 'RGB')
        name = im_js.get('name', '').split('.')[0]
        k = sizes.get(name, default) / max(im.size)
        if k < 1:
            im = im.resize((max(16, int(im.width * k)), max(16, int(im.height * k))), Image.LANCZOS)
        o = io.BytesIO(); im.save(o, 'WEBP', quality=max(quality, 90) if name.endswith('nrm') else quality, method=6)
        new[im_js['bufferView']] = o.getvalue(); im_js['mimeType'] = 'image/webp'
    for t in js.get('textures', []):
        if 'source' in t:
            t['extensions'] = dict(t.get('extensions', {}), EXT_texture_webp=dict(source=t.pop('source')))
    for k in ('extensionsUsed', 'extensionsRequired'):
        js[k] = sorted(set(js.get(k, [])) | {'EXT_texture_webp'})
    return _rebuild(js, binc, new)
