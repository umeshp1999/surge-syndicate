// SURGE DJ console camera zoom/pan maths. No DOM, no three.js (node --test).
//
// State is expressed in the NDC of the fitted view (zoom 1): the visible window is centred on (ox, oy) and is 1/z
// of the full frame. A screen point s (NDC, -1..1) therefore shows the fitted-view point  w = s / z + o.
import { VIEWS } from './stage-view-core.js';
import { FX_CH_ORDER, FX_CH_LABELS } from './bind-core.js';

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

export function createZoom({ min = 1, max = 3, rate = 14 } = {}) {
  const goal = { z: 1, ox: 0, oy: 0 }, cur = { z: 1, ox: 0, oy: 0 };
  let lo = min, hi = max;

  function fit() {
    goal.z = clamp(goal.z, lo, hi);
    const lim = 1 - 1 / goal.z;                       // the window stays inside the fitted frame
    goal.ox = clamp(goal.ox, -lim, lim);
    goal.oy = clamp(goal.oy, -lim, lim);
  }
  return {
    goal, cur,
    get min() { return lo; }, get max() { return hi; },
    setMax(m) { hi = Math.max(lo, m); fit(); },
    /** Zoom by `factor` keeping the point under screen NDC (sx, sy) where it is. */
    zoomAt(sx, sy, factor) {
      const z0 = goal.z, wx = sx / z0 + goal.ox, wy = sy / z0 + goal.oy;
      goal.z = clamp(z0 * factor, lo, hi);
      goal.ox = wx - sx / goal.z; goal.oy = wy - sy / goal.z;
      fit();
    },
    /** Drag the content by a screen-NDC delta: the content follows the finger. */
    panBy(dsx, dsy) { goal.ox -= dsx / goal.z; goal.oy -= dsy / goal.z; fit(); },
    /** Put the fitted-view point (wx, wy) in the middle of the window at zoom z. */
    centerOn(wx, wy, z = goal.z) { goal.z = z; goal.ox = wx; goal.oy = wy; fit(); },
    reset() { goal.z = 1; goal.ox = 0; goal.oy = 0; },
    jump() { Object.assign(cur, goal); },
    get atFit() { return goal.z === 1; },
    /** Glide toward the goal (exponential, frame-rate independent; zoom in log space). Returns true while moving. */
    update(dt, cut = false) {
      const k = cut ? 1 : 1 - Math.exp(-Math.min(0.1, dt) * rate);
      cur.z = Math.exp(Math.log(cur.z) + (Math.log(goal.z) - Math.log(cur.z)) * k);
      cur.ox += (goal.ox - cur.ox) * k; cur.oy += (goal.oy - cur.oy) * k;
      if (cut || (Math.abs(Math.log(goal.z / cur.z)) < 1e-4 && Math.abs(goal.ox - cur.ox) < 1e-4 && Math.abs(goal.oy - cur.oy) < 1e-4)) {
        Object.assign(cur, goal);
        return false;
      }
      return true;
    },
  };
}

/**
 * Highest zoom at which every surface stays sharp. The print (legends, marks, logos) is a distance field and has no limit; the
 * weakest surface is the jog relief, a 3072 px height map over the 172 mm platter = ~17 px/mm (`sharpPxPerMm`). The screen shows
 * fitPxPerMm device pixels per mm at zoom 1. `tolerance` > 1 allows slight softness. Clamped to [4, 5]: the owner's screen
 * (1440 css at device scale 2, ~3.9 px/mm) gets about x4.4.
 */
export function maxZoomFor({ sharpPxPerMm = 17, fitPxPerMm, tolerance = 1, floor = 4, cap = 5 }) {
  return clamp((sharpPxPerMm * tolerance) / Math.max(fitPxPerMm, 1e-6), floor, cap);
}

/**
 * Which canvas size to use for a live-drawn texture. `need` = device px the canvas is shown at (in the same unit as `steps`);
 * `cur` = what it is now. Smallest step that covers `need`, capped at the last step. Hysteresis: a bigger canvas than needed is
 * kept until it is more than 1.6 steps' worth too big (so a notch of the wheel never redraws), a too-small one always grows.
 */
export function pickRes(need, cur, steps) {
  if (!Number.isFinite(need) || need <= 0) return cur;
  const top = steps[steps.length - 1];
  const want = steps.find((s) => s >= need * 0.98) ?? top;
  if (want > cur) return want;
  if (want < cur && cur <= need * 1.6 + 1e-9) return cur;     // within the dead band: keep
  return want;
}

/** Two-finger gesture between two frames: zoom factor, the new midpoint and how far the midpoint travelled (px). */
export function pinchDelta(prev, next) {
  const d0 = Math.hypot(prev[0].x - prev[1].x, prev[0].y - prev[1].y), d1 = Math.hypot(next[0].x - next[1].x, next[0].y - next[1].y);
  const m0 = { x: (prev[0].x + prev[1].x) / 2, y: (prev[0].y + prev[1].y) / 2 }, mid = { x: (next[0].x + next[1].x) / 2, y: (next[0].y + next[1].y) / 2 };
  return { factor: d0 > 8 && d1 > 8 ? d1 / d0 : 1, mid, dx: mid.x - m0.x, dy: mid.y - m0.y };
}

/**
 * Two fingers that landed together, a0/b0 -> a1/b1 (px since landing): is it a pinch, two controls being played, or too early to tell?
 * A pinch = the distance along the line between the fingers changes clearly, and more than the sideways travel.
 * Both fingers sliding the same way (two faders, two jogs) keeps the distance and is play.
 */
export function classifyPair(a0, b0, a1, b1, { min = 10, give = 28 } = {}) {
  const da = { x: a1.x - a0.x, y: a1.y - a0.y }, db = { x: b1.x - b0.x, y: b1.y - b0.y };
  const la = Math.hypot(da.x, da.y), lb = Math.hypot(db.x, db.y);
  if (Math.max(la, lb) < min) return 'wait';
  let ux = b0.x - a0.x, uy = b0.y - a0.y;
  const L = Math.hypot(ux, uy);
  if (L < 8) { ux = b1.x - a1.x; uy = b1.y - a1.y; const L1 = Math.hypot(ux, uy); if (L1 < 1e-6) return 'play'; ux /= L1; uy /= L1; }
  else { ux /= L; uy /= L; }
  const pa = da.x * ux + da.y * uy, pb = db.x * ux + db.y * uy;
  const change = Math.abs(pb - pa), lateral = Math.abs(da.x * uy - da.y * ux) + Math.abs(db.x * uy - db.y * ux);
  if (change >= min && change >= 1.5 * lateral && change >= 0.6 * (la + lb)) return 'pinch';
  return Math.max(la, lb) >= give ? 'play' : 'wait';
}

/** Which console section a plate point (mm, x right, y away from the DJ) belongs to, or null. */
export function sectionAt(x, y) {
  for (const name of ['screen', 'deck1', 'deck2', 'mixer']) {
    const [x0, x1, y0, y1] = VIEWS[name];
    if (x >= x0 && x <= x1 && y >= y0 && y <= y1) return name;
  }
  return null;
}

export const isDoubleTap = (a, b, ms = 320, px = 30) => !!a && b.t - a.t <= ms && Math.hypot(b.x - a.x, b.y - a.y) <= px;

/** Top-left of the touch magnifier: above the fingertip; when there is no room above, beside it (never under it). */
export function magnifierBox({ finger, w, h, vw, vh, gap = 30, side = 56 }) {
  let x = finger.x - w / 2, y = finger.y - gap - h;
  if (y < 0) {                                         // no room above: go beside the finger
    y = finger.y - h / 2;
    x = finger.x + side + w / 2 <= vw ? finger.x + side : finger.x - side - w;
  }
  return { x: clamp(x, 0, Math.max(0, vw - w)), y: clamp(y, 0, Math.max(0, vh - h)) };
}

/** Hover / magnifier name of a control: deck or channel prefix + printed name (or the cleaned mesh name). */
export function labelOf(cfg) {
  const d = cfg.deck ? `DECK ${cfg.deck}  ` : cfg.channel ? `CH ${cfg.channel}  ` : '';
  return d + (cfg.label || cfg.name.replace(/^(d\d|ch\d)_/, '').replace(/_/g, ' ').toUpperCase());
}

/** Current value as text for the hover label and the touch magnifier ('' when a control has no value to show). */
export function valueText(cfg, v) {
  if (cfg.type === 'selector' || cfg.type === 'switch3') {
    const ch = cfg.name === 'beatfx_channel';
    const i = ch ? Math.max(0, FX_CH_ORDER.indexOf(v)) : v | 0;
    return (ch ? FX_CH_LABELS : cfg.positions)?.[i] ?? `${i + 1}/${cfg.motion?.steps || '?'}`;
  }
  if (cfg.type === 'knob' || cfg.type === 'fader') {
    const p = Math.round(v * 100) + 0;
    return /\.tempo$/.test(cfg.engine?.[0] || '') && p > 0 ? `+${p}%` : `${p}%`;
  }
  return '';
}

/** Clip-space scale and shift that realise the window on top of the camera's projection. */
export const projectionShift = ({ z, ox, oy }) => ({ sx: z, sy: z, tx: -z * ox + 0, ty: -z * oy + 0 });
