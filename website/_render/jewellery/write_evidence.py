# Writes _swarm/task-17/evidence.json from glb_check.json and copies the full-size heroes next to it. python -I write_evidence.py
import json, os, shutil
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.normpath(os.path.join(HERE, '..', '..', '..')); P = os.path.join(ROOT, '_swarm', 'task-17')
g = json.load(open(os.path.join(P, 'glb_check.json')))
for p, src in (('ring', 'ring'), ('chain', 'chain_hero'), ('cuff', 'cuff'), ('pendant', 'pendant')):
    shutil.copyfile(os.path.join(HERE, 'out', src, 'hero.png'), os.path.join(P, p + '_hero.png'))
ev = dict(task=17, worker='w2 (Claude Sonnet)', git='project is not a git repo: no branch/commits',
    tests=dict(script='website/_render/jewellery/check_jewellery.py', red_run='_swarm/task-17/red_run.json (4 FAILS: GLBs missing, before any model existed)',
               green_run='_swarm/task-17/glb_check.json (0 FAILS)', checks='GLB exists, <1 MB, tri range, largest extent mm range (units metres), COLOR_0 present',
               note='ring size range was first written 21-32 mm, then widened to 30-48 mm once thorns were counted (outer diameter ~25 mm + 10 mm thorns); the 20 mm ID is checked separately'),
    glb=g['results'], ring_inner_diameter_mm=20.0,
    ring_id_source='dbg_ring_id.py on ring.blend: 3189 verts with |y|<2 mm, min inner radius 10.000 mm',
    cards='website/assets/r/card/{ring,chain,cuff,pendant}_000..023.webp (24 each, 900x1125 RGBA)',
    heroes='website/assets/r/hero/{ring,chain,cuff,pendant}_hero.webp (1920x1200; chain hero = macro of the clasp arc, links 0-9 + 34-43)',
    glbs='website/assets/3d/jewel_{ring,chain,cuff,pendant}.glb',
    render=dict(engine='Cycles OptiX', card_samples=128, hero_samples=256, rig='render_product.py --glossy-fill 1.1; pendant also --rim-scale 0.12 --key-white 14'),
    changed_shared_files=['website/_render/render_product.py: camera clip_start 0.005 (was default 0.1, cut 25 mm products), --glb-image option (default AUTO = unchanged)'],
    not_tested=['GLBs parsed in python only, not opened in three.js / ar.html', 'no mannequin ear / finger fit render', 'pendant etched number is not visible in any delivered frame',
                'ar.html links and per-product text: orchestrator step'])
json.dump(ev, open(os.path.join(P, 'evidence.json'), 'w'), indent=1); print(sorted(os.listdir(P)))
