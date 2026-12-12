# Stage-hero camera model + solver (task 53). Pure numpy (+ scipy in solve()), importable from Blender's python for the
# Camera class only.  World: X right, Y away from the audience (booth front face is y=0), Z up, metres, stage deck z=0.
# Image: 1600x900 photo, principal point at the centre, square pixels, no distortion.
import numpy as np

W, H = 1600, 900


def focal_mm(f_px, sensor_mm=36.0, width_px=W):
    """Blender camera lens (mm) for a focal length in px, sensor fit on the image width."""
    return f_px * sensor_mm / width_px


class Camera:
    def __init__(self, f_px, pos, yaw, pitch, roll, w=W, h=H):
        self.f_px, self.pos = float(f_px), np.asarray(pos, float)
        self.yaw, self.pitch, self.roll, self.w, self.h = yaw, pitch, roll, w, h

    def basis(self):
        """Rows = camera right, camera down, camera forward in world coordinates."""
        fwd = np.array([np.sin(self.yaw) * np.cos(self.pitch), np.cos(self.yaw) * np.cos(self.pitch), np.sin(self.pitch)])
        right = np.array([np.cos(self.yaw), -np.sin(self.yaw), 0.0])
        up = np.cross(right, fwd)
        cr, sr = np.cos(self.roll), np.sin(self.roll)   # roll > 0: horizon rotates clockwise on screen (right side lower)
        right, up = cr * right - sr * up, sr * right + cr * up
        return np.stack([right, -up, fwd])

    def project(self, xyz):
        p = self.basis() @ (np.asarray(xyz, float) - self.pos)
        return np.array([self.w / 2 + self.f_px * p[0] / p[2], self.h / 2 + self.f_px * p[1] / p[2]])

    def ray(self, uv):
        d = np.array([(uv[0] - self.w / 2) / self.f_px, (uv[1] - self.h / 2) / self.f_px, 1.0])
        d = self.basis().T @ d
        return self.pos, d / np.linalg.norm(d)

    def unproject_to_plane(self, uv, axis, value):
        """World point under pixel uv on the plane  xyz[axis] == value."""
        o, d = self.ray(uv)
        t = (value - o[axis]) / d[axis]
        return o + t * d

    def to_dict(self):
        return dict(f_px=self.f_px, pos=list(map(float, self.pos)), yaw=float(self.yaw), pitch=float(self.pitch),
                    roll=float(self.roll), w=self.w, h=self.h)

    @staticmethod
    def from_dict(d):
        return Camera(d['f_px'], d['pos'], d['yaw'], d['pitch'], d['roll'], d.get('w', W), d.get('h', H))


# ---- annotations -------------------------------------------------------------------------------------------------
# Measured by eye on reference/stage_hero_ref.jpg (1600x900), 2x crops.  The photo is an AI/graded image, so the solve is
# a best fit, not a calibration: the reprojection residuals are reported in the evidence.
BOOTH_HALF_W = 1.2        # 2 CDJs + mixer span ~2.4 m (CDJ 0.33 m = ~75 px in the photo)
BOOTH_TOP_Z = 0.80        # flight-case top rim
TRUSS_Z = 4.9             # bottom chord, stage deck = 0
PHOTO_ANNOTATIONS = dict(
    points=[((540.0, 553.0), (-BOOTH_HALF_W, 0.0, BOOTH_TOP_Z)),      # booth top-front rim, left end
            ((1090.0, 574.0), (BOOTH_HALF_W, 0.0, BOOTH_TOP_Z))],     # booth top-front rim, right end
    truss=[(50.0, 65.0), (400.0, 72.0), (800.0, 84.0), (1200.0, 96.0), (1600.0, 108.0)],   # bottom chord lower edge
    post=[(17.0, 0.0), (12.0, 150.0), (8.0, 300.0), (4.0, 400.0)],                          # left vertical truss leg
)


# Where each set piece sits in the photo (px, 1600x900).  build_stage.py unprojects these onto the set planes with the solved
# camera, so the set lands on the photo by construction; test_stage_glb.py projects the exported meshes back and checks.
STAGE_PIXELS = dict(
    heads={1: (257, 152), 2: (500, 178), 3: (773, 186), 4: (1017, 178), 5: (1252, 212), 6: (1540, 190)},   # lens centres
    heads_lit=[2, 3, 5],
    head_aim_px={2: (330, 300), 3: (773, 340), 5: (1420, 320)},                                           # where the beam points
    bars={1: (125, 112), 2: (375, 121), 3: (651, 127), 4: (1150, 150), 5: (1417, 160)},                  # LED bar centres
    bars_kind={1: 'stripe', 2: 'grid', 3: 'stripe', 4: 'grid', 5: 'stripe'},
    bar_size_px=(75, 30),
    cdj={1: (752, 542), 2: (920, 542)}, mixer=(836, 547), stand_base=(786, 548),
    sign_box=(600, 205, 975, 335),     # px x0,y0,x1,y1 of the blackletter sign on the backdrop plane
)


def synthetic_annotations(cam, yt=3.0, xp=-7.5):
    pts = [(tuple(cam.project(w)), w) for w in [(-BOOTH_HALF_W, 0.0, BOOTH_TOP_Z), (BOOTH_HALF_W, 0.0, BOOTH_TOP_Z)]]
    truss = [tuple(cam.project((x, yt, TRUSS_Z))) for x in (-6.0, -3.0, 0.0, 3.0, 6.0)]
    post = [tuple(cam.project((xp, yt, z))) for z in (4.5, 3.5, 2.5, 1.5)]
    return dict(points=pts, truss=truss, post=post)


def _line_dist(cam, a, b, uvs):
    pa, pb = cam.project(a), cam.project(b)
    d = (pb - pa) / np.linalg.norm(pb - pa)
    n = np.array([-d[1], d[0]])
    return [float(np.dot(np.asarray(uv) - pa, n)) for uv in uvs]


def solve(ann):
    """Least squares over f, camera pos, yaw/pitch/roll and the two unknown truss placements (depth yt, post x)."""
    from scipy.optimize import least_squares

    def unpack(p):
        return Camera(p[0], p[1:4], p[4], p[5], p[6]), p[7], p[8]

    def res(p, detail=False):
        cam, yt, xp = unpack(p)
        r, names = [], []
        for uv, w in ann['points']:
            e = cam.project(w) - np.asarray(uv)
            r += list(e); names += [f'pt{uv}:u', f'pt{uv}:v']
        for e, uv in zip(_line_dist(cam, (-30, yt, TRUSS_Z), (30, yt, TRUSS_Z), ann['truss']), ann['truss']):
            r.append(e); names.append(f'truss{uv}')
        for e, uv in zip(_line_dist(cam, (xp, yt, -3.0), (xp, yt, 12.0), ann['post']), ann['post']):
            r.append(e); names.append(f'post{uv}')
        if detail:
            return r, names
        # weak priors so the under-determined directions stay sane (units: px-equivalents)
        pri = [(p[0] - 1570.0) / 250.0 * 3, (p[3] - 1.7) / 0.8 * 3, p[4] / np.radians(6) * 3, (p[7] - 3.0) / 2.0 * 3, (p[8] + 7.5) / 3.0 * 3]
        return np.array(r + pri)

    p0 = np.array([1570.0, 0.0, -7.0, 1.7, 0.0, np.radians(4.0), 0.0, 3.0, -7.5])
    s = least_squares(res, p0, method='lm', max_nfev=4000)
    cam, yt, xp = unpack(s.x)
    r, names = res(s.x, detail=True)
    r = np.array(r)
    return dict(camera=cam, yt=float(yt), xp=float(xp), rms_px=float(np.sqrt(np.mean(r ** 2))), max_px=float(np.abs(r).max()),
                residuals={n: round(float(v), 2) for n, v in zip(names, r)})
