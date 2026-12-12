"""Task 74: register the ChatGPT DJ edit (_chatgpt_stage/dj_chrome_v3.png) onto the original photo (reference/stage_hero_ref.jpg).
SIFT + RANSAC affine, then ECC affine refinement, both with the DJ head masked out (it is the thing that changed).
python stage_dj_register.py -> _swarm/task-74/register.json (M maps gpt px -> photo px) + reg_overlay.png / reg_diff.png
"""
import json
import numpy as np, cv2

S = r"C:/Users/User/Desktop/surge/"
EV = S + "_swarm/task-74/"
BOX = (560, 270, 1040, 640)          # crop of the photo that was sent to ChatGPT
HEAD = (785, 340, 885, 455)          # DJ head region in photo px, ignored while registering
UP = 3.0                             # work scale: photo px * UP (matches the gpt image resolution)


def warp_to_photo(gpt, M, size=(1600, 900), ss=4):
    """gpt image resampled into photo pixel space (supersampled then area-averaged, so no aliasing)."""
    big = cv2.warpAffine(gpt, (np.float32(M) * ss), (size[0] * ss, size[1] * ss), flags=cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE)
    return cv2.resize(big, size, interpolation=cv2.INTER_AREA)


if __name__ == "__main__":
    ref = cv2.imread(S + "reference/stage_hero_ref.jpg")
    gpt = cv2.imread(S + "_chatgpt_stage/dj_chrome_v3.png")
    x0, y0, x1, y1 = BOX
    crop = cv2.resize(ref[y0:y1, x0:x1], None, fx=UP, fy=UP, interpolation=cv2.INTER_CUBIC)
    a, b = cv2.cvtColor(gpt, cv2.COLOR_BGR2GRAY), cv2.cvtColor(crop, cv2.COLOR_BGR2GRAY)
    mb = np.full(b.shape, 255, np.uint8)
    cv2.rectangle(mb, (int((HEAD[0] - x0) * UP), int((HEAD[1] - y0) * UP)), (int((HEAD[2] - x0) * UP), int((HEAD[3] - y0) * UP)), 0, -1)
    sift = cv2.SIFT_create(6000, contrastThreshold=0.02)
    ka, da = sift.detectAndCompute(a, None)
    kb, db = sift.detectAndCompute(b, mb)
    good = [m for m, n in cv2.BFMatcher().knnMatch(da, db, k=2) if m.distance < 0.75 * n.distance]
    src = np.float32([ka[m.queryIdx].pt for m in good])
    dst = np.float32([kb[m.trainIdx].pt for m in good])
    A, inl = cv2.estimateAffine2D(src, dst, ransacReprojThreshold=3.0, maxIters=20000, confidence=0.999)
    inl = inl.ravel().astype(bool)
    res = np.linalg.norm(src[inl] @ A[:, :2].T + A[:, 2] - dst[inl], axis=1) / UP
    print("matches", len(good), "inliers", int(inl.sum()), "median residual photo px", float(np.median(res)))

    # ECC: refine near the DJ (shoulders, arm, tank, deck), head excluded
    roi = np.zeros(b.shape, np.uint8)
    cv2.rectangle(roi, (int((700 - x0) * UP), int((300 - y0) * UP)), (int((910 - x0) * UP), int((570 - y0) * UP)), 255, -1)
    roi &= mb
    pre = cv2.warpAffine(a, A, (b.shape[1], b.shape[0]), flags=cv2.INTER_AREA)   # SIFT fit first, so ECC works on same-size images
    W = np.eye(2, 3, dtype=np.float32)                          # template (crop) -> input (pre-warped gpt)
    cc, W = cv2.findTransformECC(b.astype(np.float32), pre.astype(np.float32), W, cv2.MOTION_AFFINE,
                                 (cv2.TERM_CRITERIA_EPS | cv2.TERM_CRITERIA_COUNT, 400, 1e-7), roi, 5)
    Wi = cv2.invertAffineTransform(W)                            # pre -> template
    A2 = Wi @ np.vstack([A, [0, 0, 1]])                          # gpt -> crop*UP
    M = A2 / UP
    M[:, 2] += [x0, y0]                                          # gpt -> photo px
    wp = warp_to_photo(gpt, M)
    d = np.abs(wp.astype(np.float32) - ref.astype(np.float32)).mean(2)
    k = np.ones((900, 1600), bool)
    k[HEAD[1]:HEAD[3], HEAD[0]:HEAD[2]] = False
    near = np.zeros_like(k); near[300:570, 700:910] = True
    json.dump(dict(M=M.tolist(), ecc_cc=float(cc), sift_inliers=int(inl.sum()), sift_median_residual_px=float(np.median(res)),
                   mean_abs_diff_near_dj=float(d[near & k].mean())), open(EV + "register.json", "w"), indent=1)
    print("ecc cc", cc, "M", np.round(M, 4).tolist(), "near-dj diff", float(d[near & k].mean()))
    cv2.imwrite(EV + "reg_overlay.png", cv2.resize((0.5 * wp + 0.5 * ref)[300:560, 700:920], None, fx=4, fy=4))
    cv2.imwrite(EV + "reg_warp.png", wp)
    cv2.imwrite(EV + "reg_diff.png", np.clip(d * 4, 0, 255).astype(np.uint8))
