/* SURGE hidden-gesture detection. DOM-free so it can be unit-tested (node --test gesture-core.test.mjs).

   THORN (mouse/pen): the cursor draws a fast diagonal zig-zag. Rule, all of it required:
     - a turning point is confirmed when x reverses by >= REV px against the current direction;
     - the stroke between two turning points must travel >= MIN_DX px sideways AND >= MIN_DY px
       vertically (a thorn is diagonal; a flat wiggle or straight sweep is not) at >= MIN_SPEED px/ms
       (a deliberate flick; idle wandering is slower);
     - 4 consecutive valid strokes (= 4 reversals, the 5th stroke already under way) inside WINDOW ms;
     - any invalid stroke throws the history away. After firing the detector resets.
   The page only feeds it pointer moves with no button held, so dragging the 3D tank never counts,
   and wheel/touch scrolling produces no mouse moves at all.

   TRIPLE TAP (touch): 3 taps on the hero tank, each <= TAP_MS long and moving <= TAP_MOVE px, within
   TAP_WINDOW ms of the first, all within TAP_NEAR px of each other. A swipe, long press or slow tap resets. */
export const THORN = { REV: 30, MIN_DX: 40, MIN_DY: 15, MIN_SPEED: 0.3, NEED: 4, WINDOW: 2200 };

export function createThornDetector(opt = {}) {
  const C = { ...THORN, ...opt };
  let tp, dir, ext;
  const reset = (x, y, t) => { tp = [{ x, y, t }]; dir = 0; ext = { x, y, t }; };
  reset(0, 0, 0);
  let primed = false;
  return {
    reset: () => { primed = false; },
    feed(x, y, t) {
      if (!primed || t - ext.t > C.WINDOW) { primed = true; reset(x, y, t); return false; }
      if (dir === 0) {
        if (Math.abs(x - tp[0].x) >= C.REV) { dir = Math.sign(x - tp[0].x); ext = { x, y, t }; }
        return false;
      }
      if (dir * (x - ext.x) > 0) { ext = { x, y, t }; return false; }
      if (dir * (ext.x - x) < C.REV) return false;
      // reversal confirmed at ext: judge the stroke tp[last] -> ext
      const a = tp[tp.length - 1], dx = Math.abs(ext.x - a.x), dy = Math.abs(ext.y - a.y), dt = Math.max(1, ext.t - a.t);
      const ok = dx >= C.MIN_DX && dy >= C.MIN_DY && Math.hypot(dx, dy) / dt >= C.MIN_SPEED;
      if (!ok) { reset(ext.x, ext.y, ext.t); dir = -dir; dir = Math.sign(x - ext.x); ext = { x, y, t }; return false; }
      tp.push(ext);
      while (tp.length > 1 && ext.t - tp[0].t > C.WINDOW) tp.shift();
      dir = -dir; ext = { x, y, t };
      if (tp.length - 1 >= C.NEED) { primed = false; return true; }
      return false;
    },
  };
}

export const TAP = { TAP_MS: 250, TAP_MOVE: 12, TAP_WINDOW: 1200, TAP_NEAR: 60, NEED: 3 };

export function createTripleTap(opt = {}) {
  const C = { ...TAP, ...opt };
  let taps = [], d = null;
  return {
    down(x, y, t) { d = { x, y, t }; },
    up(x, y, t) {
      if (!d) return false;
      const ok = t - d.t <= C.TAP_MS && Math.hypot(x - d.x, y - d.y) <= C.TAP_MOVE; d = null;
      if (!ok) { taps = []; return false; }
      taps = taps.filter((p) => t - p.t <= C.TAP_WINDOW && Math.hypot(x - p.x, y - p.y) <= C.TAP_NEAR);
      taps.push({ x, y, t });
      if (taps.length >= C.NEED) { taps = []; return true; }
      return false;
    },
    cancel() { taps = []; d = null; },
  };
}
