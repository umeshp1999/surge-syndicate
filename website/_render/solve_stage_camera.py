# Solve the stage-hero camera from the photo annotations in stage_cam.py and save out/stage/stage_camera.json.
#   python website/_render/solve_stage_camera.py   (system python: needs numpy + scipy)
import json, os, numpy as np
import stage_cam as sc

sol = sc.solve(sc.PHOTO_ANNOTATIONS)
c = sol['camera']
out = c.to_dict()
out.update(yt=sol['yt'], xp=sol['xp'], rms_px=sol['rms_px'], max_px=sol['max_px'], residuals=sol['residuals'],
           lens_mm_36=sc.focal_mm(c.f_px), pitch_deg=float(np.degrees(c.pitch)), yaw_deg=float(np.degrees(c.yaw)),
           roll_deg=float(np.degrees(c.roll)), truss_z=sc.TRUSS_Z, booth_half_w=sc.BOOTH_HALF_W, booth_top_z=sc.BOOTH_TOP_Z)
os.makedirs('out/stage', exist_ok=True)
json.dump(out, open('out/stage/stage_camera.json', 'w'), indent=1)
print(json.dumps({k: v for k, v in out.items() if k != 'residuals'}, indent=1))
