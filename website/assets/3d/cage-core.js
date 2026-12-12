// DOM-free logic for the hero tank's Cage Zoom hotspots and Thorn Growth (consumed by tank3d.js, tested by cage-core.test.mjs).
// All positions are fractions of garment height h, origin at the geometry centre (+x screen-right at yaw 0, +z toward the viewer = front).

export const HOTSPOTS = [
  { id: 'chest', label: 'Chest print', title: 'Thorn print, front', local: [0.0, 0.1, 0.175], normal: [0, 0, 1], yaw: 0.0, pitch: 0.04, zoom: 2.5,
    specs: [['Method', 'Screen print, silver plastisol'], ['Underbase', 'White, one pass under the silver'], ['Placement', 'Lower chest, from the pattern UVs'], ['Cotton', 'Heavy blank, true black']] },
  { id: 'sigil', label: 'Back eye sigil', title: 'Eye sigil, back', local: [-0.21, -0.09, -0.18], normal: [0, 0, -1], yaw: Math.PI, pitch: 0.04, zoom: 3.3,
    specs: [['Method', 'Screen print, silver plastisol'], ['Placement', "Down the viewer's right of the back"], ['Reads as', 'The watching eye of the syndicate'], ['Edition', 'Numbered, see the neck tag']] },
  { id: 'armhole', label: 'Raw armhole', title: 'Raw-cut armhole', local: [0.37, 0.22, 0.0], normal: [1, 0, 0], yaw: -0.95, pitch: 0.1, zoom: 2.7,
    specs: [['Finish', 'Raw edge, left to curl'], ['Cut', 'Sleeve scooped from the flat pattern panel'], ['Stitch', 'Single-needle shoulder seam'], ['Why', 'No hem to trap the print in the wash']] },
  { id: 'tag', label: 'Neck tag', title: 'Woven neck tag', local: [0.0, 0.4, -0.07], normal: [0, 0.45, 0.9], yaw: 0.0, pitch: 0.75, zoom: 3.4,
    specs: [['Tag', 'Woven black, stitched border'], ['Rim', 'Chrome-edged'], ['Mark', 'surge Syndicate lockup'], ['Number', 'No. ___ / 40 (placeholder)']] },
];

const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };

export const HOLD_MIN_MS = 350, HOLD_RAMP_MS = 1000;
/** Where the thorns want to be, 0..1. `scrollFrac` = how far the hero has been scrolled through; `holdMs` = press held without dragging; `toggle` = keyboard/button. */
export function growthTarget({ scrollFrac = 0, holdMs = 0, toggle = false, override = null } = {}) {
  if (override !== null && override !== undefined) return clamp(override);
  const hold = holdMs < HOLD_MIN_MS ? 0 : clamp((holdMs - HOLD_MIN_MS) / HOLD_RAMP_MS);
  return Math.max(clamp(scrollFrac), hold, toggle ? 1 : 0);
}

/** Scroll -> growth: rises over the first 45% of a screen, recedes by 95% so the Details frame shows the clean print. */
export function heroScrollFrac(scrollY, vh) {
  const y = scrollY / vh;
  if (y <= 0) return 0; if (y <= 0.45) return sstep(0, 0.45, y);
  return 1 - sstep(0.45, 0.95, y);
}

/** Exponential ease toward the target: monotone, no overshoot, ~0.45 s time constant. Reduced motion follows the target directly. */
export function stepGrowth(cur, target, dt, { reduce = false } = {}) {
  if (reduce) return target;
  return cur + (target - cur) * (1 - Math.exp(-dt * 2.2));
}

/** Per-thorn growth 0..1 for a seed 0..1 (also written in GLSL in tank3d.js: keep both identical). Thorns start at staggered thresholds so the field ripples in. */
export function instanceGrow(amount, seed) {
  if (amount <= 0) return 0; if (amount >= 1) return 1;
  return sstep(seed * 0.6, seed * 0.6 + 0.4, amount);
}

/** z component of the hotspot normal after the pivot yaws: >0 faces the camera. */
export function facing(normal, yaw) { return -normal[0] * Math.sin(yaw) + normal[2] * Math.cos(yaw); }

/** Where on screen (px) the zoomed hotspot is parked: left of centre on desktop (spec card on the right), upper third on mobile (card below). */
export function screenAnchor(w, h, mobile) { return mobile ? { x: w * 0.5, y: h * 0.36 } : { x: w * 0.38, y: h * 0.5 }; }

const easeIO = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
export const FLY_IN = 0.9, FLY_OUT = 0.7, SWITCH = 0.6;
/** idle -> in -> open -> out -> idle. `p` is the eased fly progress, `blend` eases between two hotspots when you switch while zoomed. */
export function createZoom() {
  const z = { state: 'idle', id: null, fromId: null, t: 0, p: 0, blend: 1,
    open(id) {
      if (!HOTSPOTS.some((h) => h.id === id)) return;
      if (z.state === 'idle' || z.state === 'out') { if (z.state === 'idle') z.fromId = null; z.id = id; z.state = 'in'; z.blend = 1; return; }
      if (id !== z.id) { z.fromId = z.id; z.id = id; z.blend = 0; }
    },
    close() { if (z.state === 'idle' || z.state === 'out') return; z.state = 'out'; },
    tick(dt, reduce = false) {
      if (z.state === 'in') { z.t = reduce ? 1 : Math.min(1, z.t + dt / FLY_IN); if (z.t >= 1) z.state = 'open'; }
      else if (z.state === 'out') { z.t = reduce ? 0 : Math.max(0, z.t - dt / FLY_OUT); if (z.t <= 0) { z.state = 'idle'; z.id = null; z.fromId = null; } }
      if (z.blend < 1) z.blend = reduce ? 1 : Math.min(1, z.blend + dt / SWITCH);
      z.p = easeIO(z.t);
    },
  };
  return z;
}
