import test from 'node:test';
import assert from 'node:assert/strict';
import { createZoom, maxZoomFor, sectionAt, magnifierBox, pinchDelta, isDoubleTap, projectionShift, labelOf, valueText } from './zoom-core.js';
import { readFileSync } from 'node:fs';

const RIG = JSON.parse(readFileSync(new URL('../3d/controls.json', import.meta.url))).controls;
const byName = (n) => RIG.find((c) => c.name === n);

test('labelOf: deck/channel prefix + printed name or cleaned mesh name', () => {
  assert.equal(labelOf(byName('beatfx_select')), 'BEATFX SELECT');
  assert.match(labelOf(RIG.find((c) => c.deck === 1 && c.label)), /^DECK 1  /);
});

test('valueText names every BEAT FX position, including TRANS and PHASER (not printed for lack of room)', () => {
  const sel = byName('beatfx_select');
  assert.equal(valueText(sel, 5), 'TRANS');
  assert.equal(valueText(sel, 8), 'PHASER');
  assert.equal(valueText(sel, 0), 'DELAY');
  assert.equal(valueText(byName('beatfx_channel'), 2), 'MASTER');
  assert.equal(valueText(byName('beatfx_channel'), 3), 'A');
});

test('valueText: knobs and faders as percent of travel, tempo signed, buttons none', () => {
  const knob = RIG.find((c) => c.type === 'knob'), fader = RIG.find((c) => c.type === 'fader' && !/tempo/.test(c.engine?.[0] || ''));
  assert.equal(valueText(knob, 0.5), '50%');
  assert.equal(valueText(fader, 1), '100%');
  assert.equal(valueText({ type: 'fader', engine: ['d1.tempo'] }, -0.5), '-50%');
  assert.equal(valueText({ type: 'fader', engine: ['d1.tempo'] }, 0), '0%');
  assert.equal(valueText(RIG.find((c) => c.type === 'btn'), 1), '');
});

test('every selector and switch has a name for every position it can reach', () => {
  for (const c of RIG.filter((c) => c.type === 'selector' || c.type === 'switch3')) {
    const n = c.motion.steps || c.positions?.length || 3;
    for (let i = 0; i < n; i++) {
      const v = c.name === 'beatfx_channel' ? [3, 4, 5, 6, 0, 1, 2][i] : i;
      assert.ok(valueText(c, v), `${c.name} position ${i} has no text`);
    }
  }
});

const near = (a, b, e = 1e-9) => assert.ok(Math.abs(a - b) < e, `${a} vs ${b}`);

test('starts at fit: zoom 1, no pan', () => {
  const z = createZoom();
  assert.deepEqual(z.goal, { z: 1, ox: 0, oy: 0 });
});

test('zoom toward a point keeps the world point under that screen point fixed', () => {
  const z = createZoom({ max: 4 });
  const s = [0.5, -0.3];
  const world = (v) => [s[0] / v.z + v.ox, s[1] / v.z + v.oy];
  const before = world(z.goal);
  z.zoomAt(s[0], s[1], 2);
  near(z.goal.z, 2);
  near(world(z.goal)[0], before[0]); near(world(z.goal)[1], before[1]);
});

test('zoom is clamped to [min, max]', () => {
  const z = createZoom({ min: 1, max: 3 });
  z.zoomAt(0, 0, 100); near(z.goal.z, 3);
  z.zoomAt(0, 0, 0.001); near(z.goal.z, 1);
});

test('the window never leaves the frame: |offset| <= 1 - 1/zoom', () => {
  const z = createZoom({ max: 4 });
  z.zoomAt(0, 0, 2);
  z.panBy(-50, 50);
  near(z.goal.ox, 0.5); near(z.goal.oy, -0.5);
  z.panBy(50, -50);
  near(z.goal.ox, -0.5); near(z.goal.oy, 0.5);
});

test('zooming out re-clamps the pan', () => {
  const z = createZoom({ max: 4 });
  z.zoomAt(0.9, 0.9, 4); z.panBy(-9, -9);
  z.zoomAt(0, 0, 0.25);
  near(z.goal.z, 1); near(z.goal.ox, 0); near(z.goal.oy, 0);
});

test('drag pan moves the content with the finger', () => {
  const z = createZoom({ max: 4 });
  z.zoomAt(0, 0, 2);
  z.panBy(0.2, 0);                      // finger moves right 0.2 ndc -> content follows -> window moves left
  near(z.goal.ox, -0.1);
});

test('reset returns to fit', () => {
  const z = createZoom({ max: 4 });
  z.zoomAt(0.3, 0.3, 3); z.panBy(0.1, 0.1); z.reset();
  assert.deepEqual(z.goal, { z: 1, ox: 0, oy: 0 });
});

test('damping converges to the goal and reports moving until then', () => {
  const z = createZoom({ max: 4 });
  z.zoomAt(0, 0, 3);
  let moving = z.update(1 / 60);
  assert.ok(moving); assert.ok(z.cur.z > 1 && z.cur.z < 3);
  for (let i = 0; i < 240; i++) moving = z.update(1 / 60);
  assert.equal(moving, false); near(z.cur.z, 3);
});

test('damping is frame-rate independent', () => {
  const a = createZoom({ max: 4 }), b = createZoom({ max: 4 });
  a.zoomAt(0, 0, 3); b.zoomAt(0, 0, 3);
  for (let i = 0; i < 30; i++) a.update(1 / 60);
  for (let i = 0; i < 15; i++) b.update(1 / 30);
  near(a.cur.z, b.cur.z, 1e-6);
});

test('reduced motion cuts instead of gliding', () => {
  const z = createZoom({ max: 4 });
  z.zoomAt(0, 0, 3);
  assert.equal(z.update(1 / 60, true), false);
  near(z.cur.z, 3);
});

test('lowering the max zoom pulls an over-zoomed goal back', () => {
  const z = createZoom({ max: 4 });
  z.zoomAt(0, 0, 4); z.setMax(2);
  near(z.goal.z, 2);
});

test('max zoom keeps print sharp: texels per device px >= 1/tolerance, within [2, 4]', () => {
  // 1440 css wide, dpr 1: ~1.8 px/mm at fit, plate 5.6 px/mm -> ~3.1x
  const m = maxZoomFor({ texPxPerMm: 5.6, fitPxPerMm: 1.8, tolerance: 1 });
  assert.ok(m > 3 && m < 3.2, m);
  // dpr 2 doubles device density -> clamps at the floor, never below 2
  assert.equal(maxZoomFor({ texPxPerMm: 5.6, fitPxPerMm: 3.6, tolerance: 1 }), 2);
  // a tiny console on screen cannot zoom past the cap
  assert.equal(maxZoomFor({ texPxPerMm: 5.6, fitPxPerMm: 0.5, tolerance: 1 }), 4);
});

test('pinchDelta: spread = zoom in about the midpoint, midpoint travel = pan', () => {
  const d = pinchDelta([{ x: 100, y: 100 }, { x: 200, y: 100 }], [{ x: 80, y: 110 }, { x: 220, y: 110 }]);
  near(d.factor, 1.4); near(d.mid.x, 150); near(d.mid.y, 110); near(d.dx, 0); near(d.dy, 10);
});

test('pinchDelta ignores two fingers on top of each other', () => {
  const d = pinchDelta([{ x: 100, y: 100 }, { x: 100, y: 100 }], [{ x: 100, y: 100 }, { x: 140, y: 100 }]);
  assert.equal(d.factor, 1);
});

test('sectionAt names the console section under a plate point (mm, y away from the DJ)', () => {
  assert.equal(sectionAt(-250, 0), 'deck1');
  assert.equal(sectionAt(250, 0), 'deck2');
  assert.equal(sectionAt(0, 0), 'mixer');
  assert.equal(sectionAt(20, 150), 'screen');
  assert.equal(sectionAt(500, 0), null);
});

test('double tap: two taps close in time and place on empty plate', () => {
  assert.ok(isDoubleTap({ t: 1000, x: 10, y: 10 }, { t: 1250, x: 14, y: 12 }));
  assert.ok(!isDoubleTap({ t: 1000, x: 10, y: 10 }, { t: 1500, x: 10, y: 10 }));
  assert.ok(!isDoubleTap({ t: 1000, x: 10, y: 10 }, { t: 1200, x: 80, y: 10 }));
  assert.ok(!isDoubleTap(null, { t: 1, x: 0, y: 0 }));
});

test('magnifier sits above the finger, never under it, and stays on screen', () => {
  const vw = 800, vh = 600, w = 160, h = 190, finger = { x: 400, y: 400 };
  let b = magnifierBox({ finger, w, h, vw, vh });
  assert.ok(b.y + h <= finger.y - 30, 'box bottom clears the fingertip');
  assert.ok(b.x >= 0 && b.x + w <= vw);
  // near the top edge: it cannot go above, so it moves sideways, still not covering the finger
  b = magnifierBox({ finger: { x: 400, y: 60 }, w, h, vw, vh });
  const covers = finger2 => finger2.x > b.x - 30 && finger2.x < b.x + w + 30 && finger2.y > b.y - 30 && finger2.y < b.y + h + 30;
  assert.ok(!covers({ x: 400, y: 60 }), 'finger not covered');
  assert.ok(b.y >= 0);
  // near the left edge it clamps
  b = magnifierBox({ finger: { x: 5, y: 500 }, w, h, vw, vh });
  assert.ok(b.x >= 0);
});

test('projectionShift: neutral at zoom 1 / no pan, otherwise scale + clip shift', () => {
  assert.deepEqual(projectionShift({ z: 1, ox: 0, oy: 0 }), { sx: 1, sy: 1, tx: 0, ty: 0 });
  assert.deepEqual(projectionShift({ z: 2, ox: 0.25, oy: -0.5 }), { sx: 2, sy: 2, tx: -0.5, ty: 1 });
});

test('centerOn puts a world point at the middle of the window, clamped', () => {
  const z = createZoom({ max: 4 });
  z.centerOn(0.3, -0.2, 2);
  near(z.goal.z, 2); near(z.goal.ox, 0.3); near(z.goal.oy, -0.2);
  z.centerOn(0.9, 0, 2);
  near(z.goal.ox, 0.5);
});
