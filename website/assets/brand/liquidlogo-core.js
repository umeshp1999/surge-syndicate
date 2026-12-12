// SURGE liquid-metal logo (task 73): DOM-free rules shared by the DOM placements and the truss sign.
import { PHOTO } from '../landing/stage-core.js';

export const LOOP_S = 8;                              // one seamless turn of the molten flow
export const SIGN = { cx: 796, cy: 248, cyPhone: 270, w: 202, depth: 18.0 };   // truss sign in matched-photo pixels (1600x900) and photo metres; phones hang it lower
// how it sits in the room: drawn before the haze planes (50+), veiled like the truss behind it, edges softened to the photo's depth of field (screen px)
export const SIGN_LOOK = { renderOrder: 49, haze: 0.3, softPx: 1.5, glow: 0.07, shadow: 0.22 };
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));

/** Pointer ripples: at most `max` alive, spawned only by real movement and never faster than `minGapS`. */
export function createRipples({ max = 6, minGapS = 0.14, minDist = 0.03, life = 2.2 } = {}) {
  let list = [], last = null;
  const alive = (t) => list.filter((r) => t - r.t < life);
  return {
    add(x, y, t) {
      if (last && (t - last.t < minGapS || Math.hypot(x - last.x, y - last.y) < minDist)) return false;
      last = { x, y, t };
      list = [...alive(t), last].slice(-max);
      return true;
    },
    active(t) { return alive(t).map((r) => ({ x: r.x, y: r.y, age: t - r.t })); },
    /** `max` x vec4(x, y, age s, amplitude 0..1) for the shader; empty slots are zero */
    uniform(t, out = new Float32Array(max * 4)) {
      out.fill(0);
      list.forEach((r, i) => {
        const age = t - r.t; if (age < 0 || age >= life) return;
        const k = 1 - age / life; out.set([r.x, r.y, age, k * k], i * 4);
      });
      return out;
    },
  };
}

/** Intro pour. k = load progress 0..1, since = seconds after it became full. */
export function pourState(k, since = 0) {
  const c = clamp(k), fill = c * c * (3 - 2 * c);
  const agitation = c < 1 ? 1 : Math.exp(-Math.max(0, since) * 2.4);
  return { fill, agitation };
}

export function loopPhase(t, period = LOOP_S) {
  const a = ((t % period) / period) * Math.PI * 2;
  return [Math.cos(a), Math.sin(a)];
}

/** Beat bus -> logo. The bus already limits kicks to <= 3/s; the light swing here stays within 6 %. */
export function beatGain({ norm = 0, calm = false, reduced = false } = {}) {
  const n = calm || reduced ? 0 : clamp(norm);
  return { flow: 1 + 0.6 * n, light: 1 + 0.06 * n, ripple: 0.35 * n };
}

export function pickMode({ width, webgl, reduced = false, live = false }) {
  if (!webgl) return 'image';
  if (reduced) return 'still';
  if (width < 700 && !live) return 'loop';
  return 'live';
}

/** The sign in photo space (metres from the matched photo camera). */
export function signPlacement(aspect, width = 1440) {
  const k = SIGN.depth / PHOTO.fpx, w = SIGN.w * k, cy = width < 700 ? SIGN.cyPhone : SIGN.cy;
  return { x: (SIGN.cx - PHOTO.w / 2) * k, y: -(cy - PHOTO.h / 2) * k, z: -SIGN.depth, w, h: w / aspect };
}

/** On a phone this sign is the only big logo (the hero title is hidden there). */
export function signScale(width) { return width < 700 ? 0.95 : 1; }

/** Very slow hang-and-sway of a sign on two cables. */
export function swayAt(t, still = false) {
  if (still) return { z: 0, y: 0 };
  return { z: 0.009 * Math.sin(t * 0.71) + 0.004 * Math.sin(t * 1.37 + 2), y: 0.04 * Math.sin(t * 0.43 + 1) };
}

/** Client point -> logo uv (y up). Not clamped: a pointer beside the logo still sends ripples into it. */
export function rectUv(clientX, clientY, rect) {
  return [(clientX - rect.left) / rect.width, 1 - (clientY - rect.top) / rect.height];
}
