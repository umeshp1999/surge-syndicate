// SURGE stage hero (task 56): DOM-free maths for the layered photo + 3D set seen through the head-tracked window.
// Photo space: metres from the matched photo camera (f = 1243 px at 1600x900, task 53). Window space: metres,
// glass at z = 0, eye at (0, 0, eyeZ), scene at z < 0. One scale s (window m per photo m) maps one to the other.
export const PHOTO = { w: 1600, h: 900, fpx: 1243.1268626397443 };
export const TAN_HALF_W = (PHOTO.w / 2) / PHOTO.fpx;       // 0.6436
export const TAN_HALF_H = (PHOTO.h / 2) / PHOTO.fpx;       // 0.3620
export const PHOTO_ASPECT = PHOTO.w / PHOTO.h;

// Subtle travel (owner, round 9b): eye range in metres from the neutral head position. One mapper for pointer, gyro and webcam.
// Task 71 (owner round 10: "tiny parallax, a heavy ARRI rig"): research 11 caps screen travel at 1-2 % of the width. With the glass at 5 photo-m the
// far wall moves ~+17 px and the nearest heads ~-23 px at the extreme (see pxShift), i.e. <= 1.5 % of 1600.
export const SAFE = { x: 0.0095, y: 0.006, z: 0.02 };
export const PAD = 1.12;                                    // shell / haze cards are this much larger than the frame; mirrored texels fill the margin
// Zero-parallax plane. At 1.6 m every layer moved the same way (relief was a 12 px difference); at 5 m (about the DJ riser's near edge) near heads and the far
// wall move in OPPOSITE directions, which is what makes the depth mesh read as relief at a very small total travel.
export const GLASS_PHOTO_M = 5.0;                           // the glass sits this far in front of the photo camera, in photo metres

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

/** Smooth saturating limit: |out| < lim always, ~identity near 0, so tracked heads can never pull the scene far. */
export function softLimit(v, lim) { return lim * Math.tanh(v / lim); }

/** The one safe-motion mapper: any head offset (from pointer, gyro or webcam) -> a bounded offset. */
export function safeHead(h, lim = SAFE) {
  return { x: softLimit(h.x, lim.x), y: softLimit(h.y, lim.y), z: softLimit(h.z, lim.z) };
}

/** Window metres: glass width that makes the window frustum equal the matched photo camera. */
export function windowGeometry(eyeZ = 0.6) {
  const W = 2 * eyeZ * TAN_HALF_W;
  return { eyeZ, W, H: 2 * eyeZ * TAN_HALF_H, s: eyeZ / GLASS_PHOTO_M };
}

/** Where a layer of photo depth `depthM` sits, and how big its card is so that it fills the frame at the neutral eye. */
export function cardPlacement(depthM, { eyeZ = 0.6, pad = PAD, cover = 1 } = {}) {
  const g = windowGeometry(eyeZ), dist = depthM * g.s;       // metres in front of the eye, window units
  const width = 2 * dist * TAN_HALF_W * pad * cover, height = 2 * dist * TAN_HALF_H * pad * cover;
  return { z: eyeZ - dist, dist, width, height };
}

/** `cover` factor for a viewport that is taller/narrower than 16:9: scale cards so the frame height is still covered. */
export function coverFor(aspect) { return Math.max(1, PHOTO_ASPECT / Math.max(0.2, aspect)); }

/** Fraction of the frame (per side, at the worst edge) that would be OUTSIDE the card for a given eye offset, dolly and viewport aspect.
 *  <= 0 means no card edge can show. Positive = the card edge is visible by that fraction of half-width. */
export function edgeExposure({ depthM, ex, ey, dolly = 0, aspect = PHOTO_ASPECT, eyeZ = 0.6, pad = PAD }) {
  const g = windowGeometry(eyeZ), cover = coverFor(aspect), dist = depthM * g.s - dolly;
  if (dist <= 0) return -1;                                    // already behind the glass: faded out
  const W = g.W, H = W / aspect, r = dist / eyeZ;
  const card = cardPlacement(depthM, { eyeZ, pad, cover });
  const hw = card.width / 2 * (dist / (depthM * g.s)), hh = card.height / 2 * (dist / (depthM * g.s));
  let worst = -1;
  for (const sx of [-1, 1]) worst = Math.max(worst, (Math.abs(ex + (sx * W / 2 - ex) * r) - hw) / hw);
  for (const sy of [-1, 1]) worst = Math.max(worst, (Math.abs(ey + (sy * H / 2 - ey) * r) - hh) / hh);
  return worst;
}

/** Fade of a thing at photo depth `depthM` when the eye flies in by `dolly` window-m (only the "step to the decks" lean now; the scroll walk-in is gone):
 *  1 while the eye is >= 0.08 window-m short of it, 0 once the eye reaches it. Independent of where the glass sits. */
export function layerFade(depthM, dolly, eyeZ = 0.6) {
  const g = windowGeometry(eyeZ), ahead = depthM * g.s - dolly - 0.08;     // window metres between the (moved) eye and the thing, minus a margin
  const t = clamp(ahead / 0.22, 0, 1);
  return t * t * (3 - 2 * t);
}

/* ------------------------------------------------------------------------------------------------------------------------------------------
 * Whole-photo depth mesh (task 71). One continuous grid over the photo, every vertex at its own depth, so nothing is ever cut out.
 * grid.bin = uint16 of 1/z (metres^-1) on a STEP px lattice that extends PADX / PADY px beyond the photo (replicated edge depth).
 * ---------------------------------------------------------------------------------------------------------------------------------------- */
/** Decode grid.bin -> Float32 inverse depth (1/m). */
export function decodeInvGrid(u16, meta) {
  const out = new Float32Array(u16.length), k = (meta.inv1 - meta.inv0) / 65535;
  for (let i = 0; i < u16.length; i++) out[i] = meta.inv0 + u16[i] * k;
  return out;
}
/** Bilinear depth in metres at photo pixel (px, py) from the inverse-depth lattice. */
export function zAt(inv, meta, px, py) {
  const fx = (px + meta.padx) / meta.step, fy = (py + meta.pady) / meta.step;
  const x0 = clamp(Math.floor(fx), 0, meta.nx - 2), y0 = clamp(Math.floor(fy), 0, meta.ny - 2), tx = clamp(fx - x0, 0, 1), ty = clamp(fy - y0, 0, 1);
  const a = inv[y0 * meta.nx + x0], b = inv[y0 * meta.nx + x0 + 1], c = inv[(y0 + 1) * meta.nx + x0], d = inv[(y0 + 1) * meta.nx + x0 + 1];
  return 1 / ((a * (1 - tx) + b * tx) * (1 - ty) + (c * (1 - tx) + d * tx) * ty);
}
/** Mesh arrays for a lattice sub-sampled by `stride`. Positions are photo space (metres from the matched camera: x right, y up, z = -depth),
 *  uv = the photo pixel / size (the texture repeats mirrored in the pad), aInv = 1/z, aStr = the biggest 1/z jump to a lattice neighbour. */
export function buildMesh(inv, meta, stride = 1, photo = PHOTO) {
  const nxs = Math.floor((meta.nx - 1) / stride) + 1, nys = Math.floor((meta.ny - 1) / stride) + 1, n = nxs * nys;
  const pos = new Float32Array(n * 3), uv = new Float32Array(n * 2), aInv = new Float32Array(n), aStr = new Float32Array(n);
  const at = (ix, iy) => inv[iy * stride * meta.nx + ix * stride];
  for (let iy = 0; iy < nys; iy++) for (let ix = 0; ix < nxs; ix++) {
    const i = iy * nxs + ix, v = at(ix, iy), z = 1 / v;
    const px = ix * stride * meta.step - meta.padx, py = iy * stride * meta.step - meta.pady;
    pos[i * 3] = (px - photo.w / 2) / photo.fpx * z; pos[i * 3 + 1] = -(py - photo.h / 2) / photo.fpx * z; pos[i * 3 + 2] = -z;
    uv[i * 2] = px / photo.w; uv[i * 2 + 1] = 1 - py / photo.h;
    aInv[i] = v;
    let s = 0;
    if (ix > 0) s = Math.max(s, Math.abs(v - at(ix - 1, iy)));
    if (ix < nxs - 1) s = Math.max(s, Math.abs(v - at(ix + 1, iy)));
    if (iy > 0) s = Math.max(s, Math.abs(v - at(ix, iy - 1)));
    if (iy < nys - 1) s = Math.max(s, Math.abs(v - at(ix, iy + 1)));
    aStr[i] = s;
  }
  const idx = new Uint32Array((nxs - 1) * (nys - 1) * 6);
  let k = 0;
  for (let iy = 0; iy < nys - 1; iy++) for (let ix = 0; ix < nxs - 1; ix++) {
    const a = iy * nxs + ix, b = a + 1, c = a + nxs, d = c + 1;
    idx[k++] = a; idx[k++] = c; idx[k++] = b; idx[k++] = b; idx[k++] = c; idx[k++] = d;
  }
  return { nxs, nys, pos, uv, aInv, aStr, idx };
}
/** Screen shift in photo pixels (of 1600) of a point at photo depth `zM` when the eye is `eyeOffsetM` window-m off neutral (glass plane at GLASS_PHOTO_M). */
export function pxShift(zM, eyeOffsetM, eyeZ = 0.6) { return eyeOffsetM / eyeZ * PHOTO.fpx * (zM - GLASS_PHOTO_M) / zM; }
/** How far a depth-edge triangle is stretched on screen (photo px) for a 1/z jump `dInv` and an eye offset of `eyeOffsetM` window-m. */
export function stretchPx(dInv, eyeOffsetM, eyeZ = 0.6) { return Math.abs(dInv) * eyeOffsetM / eyeZ * PHOTO.fpx * GLASS_PHOTO_M; }
/** Opacity of a stretched triangle: solid up to 0.7 px of smear, gone by 3 px (the clean shell behind shows through instead of a smeared texture). */
export function stretchFade(px) { const t = clamp((px - 0.7) / 2.3, 0, 1); return 1 - t * t * (3 - 2 * t); }

/** Limit how fast a light gain may move per frame, so a consumer can never add flashes on top of the beat bus. */
export function stepLimit(prev, target, maxStep) { return prev + clamp(target - prev, -maxStep, maxStep); }

/** Beat -> light gains. level/norm come from SURGE_BEAT (already <= 3/s, capped). All gains are small: no full-frame change. */
export function lightGains(level, still) {
  const l = still ? 0 : clamp(level, 0, 1);
  return { bars: 1 + 0.9 * l, beams: 1 + 0.5 * l, wash: 1 + 0.10 * l, sign: 1 + 0.35 * l };
}

/** Which depth layers bob (micro-motion), amplitude in screen pixels at 1600 px width (owner: 1-3 px eq.). */
export const BOB_PX = { L5b_aud_near: 3.0, L5a_aud_far: 2.4, L4_front: 1.6, L2_backrow: 1.2, L3_dj: 0.8 };

/** Pixels -> card-UV displacement for a layer, for a viewport of `width` css px (so 3 px at 1600 stays 0.19 % of the width everywhere). */
export function pxToUv(px) { return px / PHOTO.h; }
