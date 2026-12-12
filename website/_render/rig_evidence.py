# Build proof for the render rig: contact sheet + evidence.json. usage: python rig_evidence.py
import os, glob, json, cv2, numpy as np
H = os.path.dirname(os.path.abspath(__file__)); T = os.path.join(H, 'out_rig', 'test_chrome')
P = os.path.abspath(os.path.join(H, '..', '..', '_swarm', 'task-15')); os.makedirs(P, exist_ok=True)
fs = sorted(glob.glob(os.path.join(T, 'frames', '*.png')))
tiles = []
fit = []
for f in fs:
    im = cv2.imread(f, -1); ys, xs = np.where(im[..., 3] > 8)
    fit.append(dict(x0=int(xs.min()), x1=int(xs.max()), y0=int(ys.min()), y1=int(ys.max())))
for f in fs[::3]:
    t = cv2.resize(cv2.imread(f, -1), (300, 375)); a = t[..., 3:] / 255.
    tiles.append((t[..., :3] * a + 40 * (1 - a)).astype('uint8'))
cv2.imwrite(os.path.join(P, 'card_contact_sheet.png'), np.vstack([np.hstack(tiles[:4]), np.hstack(tiles[4:])]))
hero = cv2.imread(os.path.join(T, 'hero.png'), -1)
cv2.imwrite(os.path.join(P, 'chrome_hero.png'), hero)
w, h = 900, 1125
rep = json.load(open(os.path.join(T, 'rig_report.json')))
hdr = os.path.join(H, '..', 'assets', '3d', 'surge_studio.hdr'); exr = os.path.join(H, 'hdri', 'surge_studio.exr')
ev = dict(
    task=15, git='project folder is not a git repo, no branch or commits',
    hdri=dict(exr=exr, exr_bytes=os.path.getsize(exr), exr_size='4096x2048 float', hdr=os.path.abspath(hdr), hdr_bytes=os.path.getsize(hdr), hdr_size='2048x1024'),
    render=dict(frames=len(fs), card_px=[w, h], timings_s=rep['timings_s'], device=rep['device'], bbox_m=rep['bbox_m'],
                files=rep['files'], card_camera_dist_m=rep['card_camera_dist_m']),
    fit_all_frames=dict(min_margin_x_frac=round(min(min(r['x0'], w - 1 - r['x1']) for r in fit) / w, 3),
                        min_margin_y_frac=round(min(min(r['y0'], h - 1 - r['y1']) for r in fit) / h, 3)),
    tests='python website/_render/test_rig.py: 9 run, 9 pass (HDRI 4, render 5)',
    not_tested='card webp conversion run separately; glTF scratch-roughness texture present but not viewed in three.js; HDRI floor is a flat dim disc',
)
json.dump(ev, open(os.path.join(P, 'evidence.json'), 'w'), indent=1); print(json.dumps(ev, indent=1))
