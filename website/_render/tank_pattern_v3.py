# Shared flat-pattern numbers for Tank v3 (sew_tank_v3.py, build_tank_v3.py, atlas_v3.py) so neck, shoulder and
# armhole stay in sync between the sim, the geometry pass and the stitch/print atlas. Metres, size L,
# x = half-width from centre front, z = down from the neck point (0) to the hem.
# v3 vs v2 (review 10 Dec): wider, lower crew neck (v2 read as a stand-up mock collar), visible shoulder slope
# (~22 deg, v2 read square), deeper scooped raw-cut armhole (v4_0.5).
NW = 0.125            # half neck width at the shoulder seam (v2 .10) -> ~25 cm opening before the rib
FRONT_DROP = 0.105    # centre-front neck drop (v2 .095)
BACK_DROP = 0.05      # centre-back neck drop (v2 .025); deeper so the back neck reads as a curve, not a straight top line
SHX, SHZ = 0.275, -0.06   # shoulder end; pattern slope 21.8 deg, settles to ~17 deg (v2 15 deg -> read square; -0.07 slid off sideways)
UAX, UAZ = 0.31, -0.37    # underarm; armhole depth 37 cm from the neck point (v2 -.30)
HEM = -0.72
ARM_C1, ARM_C2 = (0.255, -0.15), (0.25, -0.30)   # armhole bezier controls: scoops in to ~25 cm then out to the side seam


def bez(p0, p1, p2, p3, n, closed_end=False):
    out = []
    for i in range(n + (1 if closed_end else 0)):
        t = i / n; u = 1 - t
        out.append(tuple(u**3 * a + 3 * u * u * t * b + 3 * u * t * t * c + t**3 * d for a, b, c, d in zip(p0, p1, p2, p3)))
    return out


def neck_curve(drop, n, closed_end=False):
    """centre (0,-drop) -> shoulder neck point (NW, 0)."""
    return bez((0, -drop), (0.075, -drop), (NW - 0.004, -0.035), (NW, 0), n, closed_end)


def arm_curve(n, closed_end=False):
    return bez((SHX, SHZ), ARM_C1, ARM_C2, (UAX, UAZ), n, closed_end)
