// SURGE DJ console stage: camera framing and LED spill levels. No DOM, no three.js (node --test).
// Coordinates are the console GLB's: metres, x right, y up, z toward the DJ (controls.json y = -z).

export const SURFACE_Y = -0.077;          // the console feet rest here
export const SURFACE_SIZE = 2.4;          // square plane, covers a phone-portrait frame
export const FOV = 16;                    // long lens: reads orthographic, keeps a little depth
export const TILT_DEG = 34;
const BOTTOM = -0.068, TOP = 0.055;

// console-millimetre rectangles [x0, x1, y0, y1], y = away from the DJ
export const VIEWS = {
  all: [-364, 364, -235, 233],
  deck1: [-364, -124, -235, 145],
  mixer: [-132, 132, -235, 145],
  deck2: [124, 364, -235, 145],
  screen: [-126, 168, 40, 233],
};

export function viewCorners(view) {
  const [x0, x1, y0, y1] = VIEWS[view];
  const out = [];
  for (const x of [x0, x1]) for (const h of [BOTTOM, TOP]) for (const y of [y0, y1]) out.push([x / 1000, h, -y / 1000]);
  return out;
}

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const basis = tilt => {
  const t = tilt ? TILT_DEG * Math.PI / 180 : 0;
  return {right: [1, 0, 0], up: [0, Math.sin(t), -Math.cos(t)], back: [0, Math.cos(t), Math.sin(t)]};
};

export function project(p, cam, aspect) {
  const {right, up, back} = basis(cam.tilt);
  const q = [0, 1, 2].map(i => p[i] - cam.position[i]);
  const z = -dot(q, back), t = Math.tan(cam.fov * Math.PI / 360);
  return [dot(q, right) / (z * t * aspect), dot(q, up) / (z * t)];
}

/** Camera that frames a view with `margin` (fraction of the half-frame) free on the tightest side. */
export function fitCamera(view, aspect, {tilt = false, margin = 0.09} = {}) {
  const pts = viewCorners(view);
  const {right, up, back} = basis(tilt);
  const tanV = Math.tan(FOV * Math.PI / 360), tanH = tanV * aspect, keep = 1 - margin;
  const target = [0, 1, 2].map(i => pts.reduce((s, p) => s + p[i], 0) / pts.length);
  let cam;
  for (let pass = 0; pass < 12; pass++) {
    let d = 0;
    for (const p of pts) {
      const q = [0, 1, 2].map(i => p[i] - target[i]);
      const zc = dot(q, back);
      d = Math.max(d, zc + Math.abs(dot(q, right)) / (tanH * keep), zc + Math.abs(dot(q, up)) / (tanV * keep));
    }
    cam = {position: target.map((v, i) => v + back[i] * d), target: [...target], up, fov: FOV, tilt, distance: d};
    const ndc = pts.map(p => project(p, cam, aspect));
    const mid = axis => (Math.max(...ndc.map(n => n[axis])) + Math.min(...ndc.map(n => n[axis]))) / 2;
    const mx = mid(0), my = mid(1);
    if (pass === 11 || Math.abs(mx) + Math.abs(my) < 1e-4) break;
    for (let i = 0; i < 3; i++) target[i] += right[i] * mx * d * tanH + up[i] * my * d * tanV;
  }
  return cam;
}

const clamp01 = v => Math.min(1, Math.max(0, v));

/** Intensity of the three LED spill pools from the console state (pads 0..1 each, screen 0..1). */
export function glowLevels({d1Pads = [], d2Pads = [], screen = 0.6} = {}) {
  const bank = pads => clamp01(0.25 + 0.75 * pads.reduce((s, v) => s + clamp01(v), 0) / 8);
  return {d1: bank(d1Pads), screen: clamp01(screen), d2: bank(d2Pads)};
}
