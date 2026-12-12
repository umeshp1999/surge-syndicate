// node --test website/assets/brand/liquidlogo-core.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRipples, pourState, loopPhase, beatGain, pickMode, signPlacement, signScale, swayAt, rectUv, LOOP_S, SIGN, SIGN_LOOK } from './liquidlogo-core.js';

test('ripples: a moving pointer adds them, a resting or jittering one does not', () => {
  const r = createRipples();
  assert.equal(r.add(0.2, 0.5, 0), true);
  assert.equal(r.add(0.2, 0.5, 1), false, 'same spot');
  assert.equal(r.add(0.205, 0.5, 2), false, 'jitter below the distance gate');
  assert.equal(r.add(0.5, 0.5, 2.05), true);
});
test('ripples: rate limited, capped, and they die', () => {
  const r = createRipples({ max: 6, minGapS: 0.14, life: 2.2 });
  let n = 0;
  for (let i = 0; i < 100; i++) n += r.add((i % 7) * 0.13, 0.3, i * 0.02) ? 1 : 0;   // 2 s of fast movement
  assert.ok(n <= 15, 'at most one per 140 ms, got ' + n);
  assert.ok(r.active(2.0).length <= 6);
  assert.equal(r.active(10).length, 0);
});
test('ripples: uniform is 6 vec4 (x, y, age, amp), amp fades to 0, never negative', () => {
  const r = createRipples();
  r.add(0.4, 0.6, 1);
  const u = r.uniform(1.1);
  assert.equal(u.length, 24);
  assert.ok(Math.abs(u[0] - 0.4) < 1e-6 && Math.abs(u[1] - 0.6) < 1e-6);
  assert.ok(Math.abs(u[2] - 0.1) < 1e-6);
  assert.ok(u[3] > 0.5 && u[3] <= 1);
  assert.ok(r.uniform(3.0)[3] >= 0 && r.uniform(3.0)[3] < 0.05);
  assert.equal(u[7], 0, 'empty slot');
});
test('pour: the fill rises monotonically to exactly full, then the metal settles', () => {
  let last = -1;
  for (let i = 0; i <= 50; i++) { const s = pourState(i / 50, 0); assert.ok(s.fill >= last - 1e-9); last = s.fill; }
  assert.equal(pourState(0, 0).fill, 0);
  assert.equal(pourState(1, 0).fill, 1);
  assert.ok(pourState(0.5, 0).agitation > 0.8, 'pouring = agitated');
  assert.ok(pourState(1, 0.1).agitation > pourState(1, 0.8).agitation);
  assert.ok(pourState(1, 2).agitation < 0.03, 'settled');
});
test('flow loop is seamless and on a circle', () => {
  const a = loopPhase(0), b = loopPhase(LOOP_S), c = loopPhase(LOOP_S * 3 + 1.5), d = loopPhase(1.5);
  assert.ok(Math.hypot(a[0] - b[0], a[1] - b[1]) < 1e-9);
  assert.ok(Math.hypot(c[0] - d[0], c[1] - d[1]) < 1e-9);
  assert.ok(Math.abs(Math.hypot(a[0], a[1]) - Math.hypot(d[0], d[1])) < 1e-9);
});
test('beat gain: tiny light swing, off in calm and reduced motion, bounded for bad input', () => {
  assert.deepEqual(beatGain({ norm: 1, calm: true }), { flow: 1, light: 1, ripple: 0 });
  assert.deepEqual(beatGain({ norm: 1, reduced: true }), { flow: 1, light: 1, ripple: 0 });
  const g = beatGain({ norm: 7 });
  assert.ok(g.light > 1 && g.light <= 1.06, 'light swing <= 6 %');
  assert.ok(g.flow <= 1.6);
  assert.deepEqual(beatGain({ norm: -3 }), { flow: 1, light: 1, ripple: 0 });
});
test('mode: reduced motion = still chrome, phones = prerendered loop, no WebGL = image', () => {
  assert.equal(pickMode({ width: 1440, webgl: true }), 'live');
  assert.equal(pickMode({ width: 1440, webgl: true, reduced: true }), 'still');
  assert.equal(pickMode({ width: 390, webgl: true }), 'loop');
  assert.equal(pickMode({ width: 390, webgl: true, reduced: true }), 'still');
  assert.equal(pickMode({ width: 1440, webgl: false }), 'image');
  assert.equal(pickMode({ width: 390, webgl: true, live: true }), 'live', 'test override');
});
test('truss sign: placed in the matched photo camera, keeps the artwork aspect, stays clear of the lit lenses', () => {
  const p = signPlacement(1556 / 774);
  assert.ok(Math.abs(p.z + SIGN.depth) < 1e-9);
  assert.ok(Math.abs(p.w / p.h - 1556 / 774) < 1e-6);
  assert.ok(Math.abs(p.w - SIGN.w / 1243.1268626397443 * SIGN.depth) < 1e-9);
  assert.ok(SIGN.depth > 16 && SIGN.depth < 21, 'behind the back row (~15 m), in front of the haze wall (>= 22 m)');
  assert.ok(SIGN.cy - SIGN.w / (1556 / 774) / 2 > 105, 'below the truss chord');
});
test('truss sign: 60-65 % of the first version (322 px), hung on visible cables under the truss chord', () => {
  assert.ok(SIGN.w >= 322 * 0.6 && SIGN.w <= 322 * 0.65, 'w ' + SIGN.w);
  const top = SIGN.cy - SIGN.w / (1556 / 774) / 2;
  assert.ok(top - 104 >= 40, 'at least 40 photo px of cable, got ' + (top - 104));
  assert.ok(SIGN.cy < 270, 'stays up in the truss, clear of the crowd');
});
test('truss sign look: drawn before the haze planes so smoke lies over it, veiled and softened like the photo behind', () => {
  assert.ok(SIGN_LOOK.renderOrder < 50, 'haze planes are renderOrder 50+');
  assert.ok(SIGN_LOOK.haze >= 0.2 && SIGN_LOOK.haze <= 0.45);
  assert.ok(SIGN_LOOK.softPx >= 0.8 && SIGN_LOOK.softPx <= 2.5, 'edge ramp in screen px');
});
test('sway is slight and still when asked', () => {
  for (let t = 0; t < 60; t += 0.37) assert.ok(Math.abs(swayAt(t).z) <= 0.014 && Math.abs(swayAt(t).y) <= 0.05);
  assert.deepEqual(swayAt(12.3, true), { z: 0, y: 0 });
});
test('pointer to logo uv: y up, may lie outside the logo (ripples still spread in)', () => {
  const r = { left: 100, top: 50, width: 400, height: 200 };
  assert.deepEqual(rectUv(100, 250, r), [0, 0]);
  assert.deepEqual(rectUv(500, 50, r), [1, 1]);
  assert.ok(rectUv(0, 0, r)[0] < 0);
});
test('phones: the truss sign is the ONLY big logo, so it keeps its size and hangs lower, below the room tools', () => {
  assert.equal(signScale(1440), 1);
  assert.ok(signScale(390) >= 0.95 && signScale(390) <= 1.15);
  const k = 1243.1268626397443, top = (p) => (-p.y * k / SIGN.depth) - p.h * k / SIGN.depth / 2 + 450;
  const desk = signPlacement(1556 / 774), phone = signPlacement(1556 / 774, 390);
  const h = phone.h * k / SIGN.depth * signScale(390), mid = -phone.y * k / SIGN.depth + 450;
  assert.ok(top(phone) > top(desk), 'lower than on a desktop');
  assert.ok(mid - h / 2 >= 222, 'clears the HUD, which ends near photo y 222 on a 360x740 screen');
  assert.ok(mid + h / 2 - h * 64 / 774 <= 312, "'Syndicate' stays above the DJ's raised hand (photo y ~315)");
});
