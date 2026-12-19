"""Write assets/3d/worn/manifest.json (task 119): one shared frame, then every worn piece with slot, layer, file, size, name, concept flag
and the body zones it hides. Fit numbers come from the exact Blender BVH report (measure_worn.py) when it exists.
python make_manifest.py [measure.json]"""
import os, sys, json
import numpy as np
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import glbio

A3D = os.path.normpath(os.path.join(HERE, '..', '..', 'assets', '3d')); WORN = os.path.join(A3D, 'worn')
MEASURE = sys.argv[1] if len(sys.argv) > 1 else os.path.normpath(os.path.join(HERE, '..', '..', '..', '_swarm', 'task-119', 'measure_final.json'))
TORSO = ['chest', 'back', 'belly']
# id, name, slot, layer, hides, concept, group
PIECES = [
    ('tank', 'SURGE x BAVA tank', 'top', 1, TORSO + ['shoulders'], False, None),
    ('tee_eye', 'Numbered eye tee 027/100', 'top', 1, TORSO + ['shoulders', 'upper_arms'], True, None),
    ('hoodie_raw', 'Raw-cut hoodie (closed)', 'top', 2, TORSO + ['shoulders', 'upper_arms', 'forearms', 'neck'], True, 'hoodie_raw'),
    ('hoodie_raw_open', 'Raw-cut hoodie (open)', 'top', 2, ['back', 'shoulders', 'upper_arms', 'forearms'], True, 'hoodie_raw'),
    ('cargo_cage', 'Cage cargo pants', 'bottom', 1, ['hips', 'thighs', 'shins', 'belly'], True, None),
    ('gear_boots', 'Steel-toe platform boots', 'shoes', 1, ['feet', 'shins'], True, None),
    ('gear_gloves', 'Fingerless chrome-knuckle gloves', 'gear', 1, ['hands'], True, None),
    ('gear_balaclava', 'Knit balaclava', 'headwear', 1, ['head', 'neck'], True, None),
    ('gear_visor', 'Red shield visor', 'headwear', 2, [], True, None),
    ('gear_earplug', 'Chrome earplug pendant', 'gear', 2, [], True, None),
    ('gear_harness', 'Leather chain harness', 'gear', 3, [], True, None),
    ('gear_chest_rig', 'Webbing chest rig', 'gear', 4, [], True, None),
]
PENDING = [
    dict(id='belt_chain', file='belt_chain.glb', reason='product-frame hoop, not yet re-oriented and sized to the 32 x 22 cm waist'),
    dict(id='belt_harness', file='belt_harness.glb', reason='product-frame hoop, not yet re-oriented and sized to the waist'),
    dict(id='cap_thorn', file='cap_thorn.glb', reason='product frame; needs seating on the new round head'),
    dict(id='sock_cage', file='sock_cage.glb', reason='single sock in product frame; needs a mirrored pair over the ankles, under the boots'),
    dict(id='jewel_ring', file='jewel_ring.glb', reason='product frame; needs a finger position on the mannequin hand'),
    dict(id='jewel_chain', file='jewel_chain.glb', reason='product frame; needs draping on the collarbones'),
    dict(id='jewel_cuff', file='jewel_cuff.glb', reason='product frame; ear cuff needs an ear (the mannequin has none): wrist or neck placement to decide'),
    dict(id='jewel_pendant', file='jewel_pendant.glb', reason='product frame; needs hanging from the neck chain'),
]


def piece(pid, name, slot, layer, hides, concept, group, fit):
    g = glbio.Glb(os.path.join(WORN, pid + '.glb'))
    allp = np.concatenate([p.pos for p in g.prims]); tris = sum(len(p.tri) for p in g.prims)
    d = dict(id=pid, name=name, slot=slot, layer=layer, file=pid + '.glb', bytes=os.path.getsize(os.path.join(WORN, pid + '.glb')), concept=concept,
             hides=hides, size_m=[round(float(v), 3) for v in np.ptp(allp, axis=0)], tris=int(tris),
             bbox_m=dict(min=[round(float(v), 3) for v in allp.min(0)], max=[round(float(v), 3) for v in allp.max(0)]))
    if group: d['variant_group'] = group
    d['alternatives'] = [r[0] for r in PIECES if r[2] == slot and r[3] == layer and r[0] != pid]
    if fit: d['fit'] = fit
    return d


meas = json.load(open(MEASURE)) if os.path.exists(MEASURE) else {}
out = dict(
    version=1, task=119,
    frame=dict(units='m', scale=1.0, height_m=1.86, up='Y (glTF)', front='+Z (glTF), -Y in Blender', origin='centre of the feet on the floor',
               pose='A-pose, arms 35 deg out, forearms slightly forward', mannequin='mannequin_worn.glb',
               note='Every piece shares this origin, scale and pose: load all of them at (0,0,0) with no transform. Blender axes: x right, y back, z up.'),
    layer_note='slot groups: top/bottom/shoes/headwear/gear. Higher layer = further from the skin (draw/overlap order). pieces with the same variant_group are alternatives of one product.',
    zones=['head', 'neck', 'shoulders', 'chest', 'back', 'belly', 'upper_arms', 'forearms', 'hands', 'hips', 'thighs', 'shins', 'feet'],
    pieces=[piece(*row, fit=({k: meas[row[0] + '.glb'][k] for k in ('under_skin_gt_2mm', 'worst_under_skin_mm', 'min_signed_mm', 'median_gap_mm')} if row[0] + '.glb' in meas else None)) for row in PIECES],
    pending=PENDING)
json.dump(out, open(os.path.join(WORN, 'manifest.json'), 'w'), indent=1)
print('manifest', len(out['pieces']), 'pieces', len(out['pending']), 'pending')
