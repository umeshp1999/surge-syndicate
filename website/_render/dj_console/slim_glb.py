"""python slim_glb.py <in.glb> <out.glb>   (task 121)

The plate/cap print and the jog relief are now drawn from print/ (distance-field atlas, grain, 3072 px height map) by
print-material.js, so the three big pictures inside the console GLB are dead weight: top_plate, jog_top_color, jog_top_normal are
replaced by 4x4 stand-ins (the shader never samples them; they keep the glTF valid). Everything else is byte-identical.
"""
import io, json, struct, sys
from PIL import Image

STAND_IN = io.BytesIO()
Image.new('RGB', (4, 4), (16, 16, 18)).save(STAND_IN, 'JPEG', quality=80)
STAND_IN = STAND_IN.getvalue()
SWAP_MATERIALS = ('plate_anodised', 'cap_print', 'jog_thorn')


def read(path):
    b = open(path, 'rb').read()
    magic, ver, total = struct.unpack('<4sII', b[:12])
    assert magic == b'glTF' and ver == 2 and total == len(b)
    jl, jt = struct.unpack('<I4s', b[12:20])
    assert jt == b'JSON'
    js = json.loads(b[20:20 + jl])
    off = 20 + jl
    bl, bt = struct.unpack('<I4s', b[off:off + 8])
    assert bt == b'BIN\x00'
    return js, b[off + 8:off + 8 + bl]


def swap_image_ids(js):
    ids = set()
    for m in js['materials']:
        if m.get('name') not in SWAP_MATERIALS:
            continue
        pbr = m.get('pbrMetallicRoughness', {})
        for t in (pbr.get('baseColorTexture'), m.get('normalTexture'), m.get('emissiveTexture')):
            if t is not None:
                ids.add(js['textures'][t['index']]['source'])
    return ids


def slim(src, dst):
    js, binc = read(src)
    ids = swap_image_ids(js)
    views = js['bufferViews']
    replace = {js['images'][i]['bufferView']: STAND_IN for i in ids}
    out, pos = bytearray(), 0
    for i, v in enumerate(views):
        data = replace.get(i, binc[v.get('byteOffset', 0):v.get('byteOffset', 0) + v['byteLength']])
        out += b'\0' * (-len(out) % 4)
        v['byteOffset'] = len(out)
        v['byteLength'] = len(data)
        out += data
    out += b'\0' * (-len(out) % 4)
    js['buffers'][0]['byteLength'] = len(out)
    for i in ids:
        js['images'][i]['mimeType'] = 'image/jpeg'
    j = json.dumps(js, separators=(',', ':')).encode()
    j += b' ' * (-len(j) % 4)
    blob = struct.pack('<4sII', b'glTF', 2, 12 + 8 + len(j) + 8 + len(out)) + struct.pack('<I4s', len(j), b'JSON') + j + struct.pack('<I4s', len(out), b'BIN\x00') + bytes(out)
    open(dst, 'wb').write(blob)
    return dict(images_swapped=sorted(ids), bytes_in=len(open(src, 'rb').read()), bytes_out=len(blob))


if __name__ == '__main__':
    print(slim(sys.argv[1], sys.argv[2]))
