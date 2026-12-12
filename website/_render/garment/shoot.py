"""Render a garment with the shared rig. usage:
python shoot.py preview|final|close <name> [...]   (one Blender job at a time)
preview: hero + 3 card angles at low samples into out/<name>/preview2
final:   24 cards + hero + into out/<name>/render2 (the GLB comes from finish.py)
close:   1:1 fabric close-ups (cropped hero framing) into out/<name>/close_<tag>"""
import os, subprocess, sys

H = os.path.dirname(os.path.abspath(__file__)); R = os.path.dirname(H)
# black garments keep true-black albedo: coloured strips are scaled down, two cool rims and a floor bounce draw the edge
LOOK = {'tee_eye': ['--rim-scale', '0.12', '--key-white', '22', '--rim-cool', '30', '--floor-bounce', '3'],
        'hoodie_raw': ['--hero-az', '18', '--rim-scale', '0.12', '--key-white', '34', '--rim-cool', '900', '--floor-bounce', '40'],
        'cargo_cage': ['--rim-scale', '0.12', '--key-white', '30', '--rim-cool', '900', '--floor-bounce', '40']}
BASE = ['--lights-yaw', '74.5', '--world-no-nee', '--no-glb']
CLOSE = {   # tag: (hero azimuth, elevation, fit box x0,y0,z0,x1,y1,z1)
    'tee_eye': {'jersey': (0, 4, '-0.16,-0.3,0.09,0.16,0.3,0.36')},
    'hoodie_raw': {'hood_front': (0, 14, '-0.23,-0.3,0.34,0.23,0.35,0.72'), 'hood_34': (38, 22, '-0.23,-0.3,0.34,0.23,0.35,0.72'),
                   'raw_hem': (0, 6, '-0.19,-0.3,-0.14,0.02,0.05,0.06')},
    'cargo_cage': {'pocket': (68, 6, '0.12,-0.16,0.26,0.4,0.16,0.62'), 'twill': (0, 6, '0.02,-0.2,0.02,0.26,0.0,0.26')}}


def run(name, args, out):
    cmd = [sys.executable, os.path.join(R, 'blender.py'), '-b', '-P', os.path.join(R, 'render_product.py'), '--',
           os.path.join(H, 'out', name, 'render.blend'), out] + BASE + args + LOOK[name]
    os.makedirs(out, exist_ok=True)
    with open(os.path.join(out, 'blender.log'), 'w') as log:
        subprocess.run(cmd, check=True, stdout=log, stderr=subprocess.STDOUT)
    if not os.path.exists(os.path.join(out, 'rig_report.json')): sys.exit('render failed, see ' + out)
    print('done', name, out, flush=True)


mode = sys.argv[1]
for n in sys.argv[2:]:
    if mode == 'preview':
        run(n, ['--frames', '4', '--samples', '40', '--card', '450x563', '--hero-samples', '64'], os.path.join(H, 'out', n, 'preview2'))
    elif mode == 'final':
        run(n, ['--frames', '24', '--samples', '96', '--hero-samples', '192'], os.path.join(H, 'out', n, 'render2'))
    else:
        for tag, (az, el, box) in CLOSE[n].items():
            run(n, ['--no-turntable', '--hero-samples', '160', '--hero-az', str(az), '--hero-el', str(el), '--fit-box', box, '--margin', '0.02'],
                os.path.join(H, 'out', n, 'close_' + tag))
