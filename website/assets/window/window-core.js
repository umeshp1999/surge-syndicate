// SURGE window viewer — DOM-free maths (unit-tested with node --test).
// Coordinate frame ("window space", metres): the canvas is a physical rectangle
// on the plane z = 0, centred on the origin, x right, y up, the viewer at z > 0,
// the scene behind the glass at z < 0. The eye is the head position.

export const DEFAULTS = {
  screenWidth: 0.34,   // m, a 15-16" laptop panel; the canvas is mapped to this width
  eyeZ: 0.6,           // m, typical laptop viewing distance (research 05: 50-60 cm)
  ipd: 0.063,          // m, adult mean inter-pupil distance
  hfovDeg: 60,         // horizontal FOV of a typical built-in webcam
  minZ: 0.15, maxZ: 2.0, maxX: 0.5, maxY: 0.4,
};

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

// Optional extra limit (task 56, subtle travel): smooth saturation of the head offset from neutral, ~identity near 0, never beyond +-lim.
export const softLimit = (v, lim) => lim * Math.tanh(v / lim);

/** Critically damped spring (zeta = 1), exact solution so it is time-step independent (no jitter at any frame rate, safe after a hidden tab).
 *  x'' = -2w v - w^2 (x - target); stiffness k = w^2 (research 11: k 50-100 -> w 7-10). Returns [x, v]. A heavy cinema head: eases in, never overshoots. */
export function springStep(x, v, target, w, dt) {
  const d = x - target, e = Math.exp(-w * dt), t = v + w * d;
  const nx = target + (d + t * dt) * e;
  return [Math.abs(nx - target) < 1e-12 && Math.abs(v) < 1e-12 ? target : nx, (v - w * t * dt) * e];
}

export function clampHead(h, d = DEFAULTS) {
  return { x: clamp(h.x, -d.maxX, d.maxX), y: clamp(h.y, -d.maxY, d.maxY), z: clamp(h.z, d.minZ, d.maxZ) };
}

// Generalised (Kooima) perspective for a screen-aligned window: the camera keeps
// a fixed orientation (looking down -z, never rotated) and the frustum is made
// asymmetric so its edges pass through the screen edges. Returns the near-plane
// extents for THREE.Camera.projectionMatrix.makePerspective(l, r, t, b, n, f).
export function offAxisFrustum(eye, W, H, near, far) {
  const k = near / eye.z;
  return {
    left: (-W / 2 - eye.x) * k, right: (W / 2 - eye.x) * k,
    bottom: (-H / 2 - eye.y) * k, top: (H / 2 - eye.y) * k,
    near, far,
  };
}

// Where a window-space point lands on the glass, as canvas fractions (u right, v down).
export function projectToScreen(eye, p, W, H) {
  const t = eye.z / (eye.z - p.z);
  const x = eye.x + (p.x - eye.x) * t, y = eye.y + (p.y - eye.y) * t;
  return { u: x / W + 0.5, v: 0.5 - y / H };
}

// One-Euro filter (Casiez et al. 2012): low lag on fast moves, low jitter at rest.
export class OneEuro {
  constructor({ minCutoff = 1.2, beta = 1.5, dCutoff = 1.0 } = {}) {
    Object.assign(this, { minCutoff, beta, dCutoff }); this.reset();
  }
  reset() { this.x = null; this.dx = 0; this.t = null; }
  static alpha(cutoff, dt) { const tau = 1 / (2 * Math.PI * cutoff); return 1 / (1 + tau / dt); }
  filter(x, t) {
    if (this.x === null || this.t === null || t <= this.t) { this.x = x; this.t = t; return x; }
    const dt = Math.min(t - this.t, 0.5);
    const dx = (x - this.x) / dt;
    this.dx += OneEuro.alpha(this.dCutoff, dt) * (dx - this.dx);
    const cutoff = this.minCutoff + this.beta * Math.abs(this.dx);
    this.x += OneEuro.alpha(cutoff, dt) * (x - this.x);
    this.t = t;
    return this.x;
  }
}

export class Vec3Filter {
  constructor(o) { this.f = [new OneEuro(o), new OneEuro(o), new OneEuro(o)]; }
  reset() { this.f.forEach(f => f.reset()); }
  filter(v, t) { return { x: this.f[0].filter(v.x, t), y: this.f[1].filter(v.y, t), z: this.f[2].filter(v.z, t) }; }
}

// MediaPipe FaceLandmarker landmarks (normalised to the raw, unmirrored video
// frame) -> head position in window space. Distance from the apparent iris
// separation and the webcam focal length; x/y back-projected at that distance.
// camOffsetY: how far the webcam sits above the canvas centre (m).
export function headFromFace(lm, { videoW, videoH, hfovDeg = DEFAULTS.hfovDeg, ipd = DEFAULTS.ipd, camOffsetY = 0 } = {}) {
  if (!lm || !lm.length) return null;
  const [a, b] = lm.length >= 478 ? [lm[468], lm[473]] : [lm[33], lm[263]]; // iris centres, else outer eye corners
  if (!a || !b) return null;
  const fpx = (videoW / 2) / Math.tan(hfovDeg * Math.PI / 360);
  const dpx = Math.hypot((b.x - a.x) * videoW, (b.y - a.y) * videoH);
  if (!(dpx > 1)) return null;
  const z = fpx * ipd / dpx;
  const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
  return {
    x: (0.5 - mx) * videoW * z / fpx,          // the webcam sees you mirrored: image-left = your right
    y: (0.5 - my) * videoH * z / fpx + camOffsetY,
    z,
  };
}

// Pointer (mouse/touch) fallback: nx, ny in [-1, 1] over the canvas (ny down).
export function headFromPointer(nx, ny, { rangeX, rangeY, z, amp = 1 }) {
  return { x: clamp(nx, -1, 1) * rangeX * amp, y: -clamp(ny, -1, 1) * rangeY * amp, z };
}

// Phone gyro: tilt relative to the pose when gyro was enabled. Tilting the right
// edge down (gamma +) moves the virtual head right; tilting the top away (beta -) moves it up.
export function headFromGyro(o, base, { rangeX, rangeY, z, tiltDeg = 30, amp = 1 }) {
  const dg = (o.gamma ?? 0) - (base.gamma ?? 0), db = (o.beta ?? 0) - (base.beta ?? 0);
  return { x: clamp(dg / tiltDeg, -1, 1) * rangeX * amp, y: clamp(-db / tiltDeg, -1, 1) * rangeY * amp, z };
}
