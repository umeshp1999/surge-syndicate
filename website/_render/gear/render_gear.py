"""python gear/render_gear.py <preview|full> [item ...]   (run by absolute path; drives render_product.py, one Blender job at a time)
full = 24 card frames + hero from <item>_show.blend, then the GLB from <item>_fit.blend (both through render_product.py)"""
import subprocess, sys, os, shutil
HERE = os.path.dirname(os.path.abspath(__file__)); RENDER = os.path.dirname(HERE)
BLEND = os.path.join(RENDER, 'blender.py'); OUT = os.path.join(HERE, 'out')
BASE = ['--lights-yaw', '74.5', '--rim-scale', '0.12', '--key-white', '40', '--glossy-fill', '0.7', '--world-no-nee', '--margin', '0.05', '--glb-image', 'JPEG']
ITEMS = {
    'balaclava': ['--hero-az', '24', '--hero-el', '7'],
    'visor': ['--hero-az', '28', '--hero-el', '8'],
    'gloves': ['--hero-az', '14', '--hero-el', '8'],
    'chest_rig': ['--hero-az', '22', '--hero-el', '8'],
    'harness': ['--hero-az', '24', '--hero-el', '8'],
    'boots': ['--hero-az', '34', '--hero-el', '14'],
    'earplug': ['--hero-az', '18', '--hero-el', '6', '--fit-box', '-0.028,-0.20,1.268,0.028,0.20,1.362'],
}


def run(blend, out, extra):
    log = os.path.join(out, 'render.log'); os.makedirs(out, exist_ok=True)
    with open(log, 'a') as f:
        rc = subprocess.call([sys.executable, BLEND, '-b', '-P', 'render_product.py', '--', blend, out] + extra, stdout=f, stderr=f)
    ok = rc == 0 and 'RIG REPORT' in open(log, errors='ignore').read()
    print(os.path.basename(out), 'rc', rc, 'ok' if ok else 'FAILED (see %s)' % log, flush=True)
    return ok


mode = sys.argv[1]; names = sys.argv[2:] or list(ITEMS)
for n in names:
    show = os.path.join(OUT, n + '_show.blend'); fit = os.path.join(OUT, n + '_fit.blend')
    if mode == 'preview':
        out = os.path.join(OUT, 'preview', n)
        run(show, out, BASE + ITEMS[n] + ['--no-turntable', '--no-glb', '--hero-samples', '48'])
    else:
        out = os.path.join(OUT, n)
        if run(show, out, BASE + ITEMS[n] + ['--no-glb', '--samples', '128', '--hero-samples', '256']):
            glb = os.path.join(out, 'glb')
            if run(fit, glb, BASE + ['--no-turntable', '--no-hero']):
                shutil.copyfile(os.path.join(glb, 'model.glb'), os.path.join(out, 'model.glb'))
