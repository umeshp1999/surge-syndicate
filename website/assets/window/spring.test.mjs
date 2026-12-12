// node --test website/assets/window/spring.test.mjs   (task 71: heavy-rig camera feel, critically damped spring)
import test from 'node:test';
import assert from 'node:assert/strict';
import { springStep } from './window-core.js';

const run = (x0, v0, tgt, w, dt, T) => { let x = x0, v = v0, path = [x]; for (let t = 0; t < T - 1e-9; t += dt) { [x, v] = springStep(x, v, tgt, w, dt); path.push(x); } return { x, v, path }; };

test('converges to the target without overshoot (zeta = 1)', () => {
  const r = run(0, 0, 1, 8, 1 / 60, 3);
  assert.ok(Math.abs(r.x - 1) < 1e-3, 'x ' + r.x);
  assert.ok(r.path.every((p) => p <= 1 + 1e-9), 'overshoot');
  for (let i = 1; i < r.path.length; i++) assert.ok(r.path[i] >= r.path[i - 1] - 1e-12, 'not monotone');
});

test('time-step independent: 1 x 0.1 s equals 100 x 1 ms (exact solution, no jitter at 30 or 144 fps)', () => {
  const a = run(0.2, 0.5, -0.3, 7, 0.1, 0.1), b = run(0.2, 0.5, -0.3, 7, 0.001, 0.1);
  assert.ok(Math.abs(a.x - b.x) < 1e-9 && Math.abs(a.v - b.v) < 1e-9, `${a.x} ${b.x}`);
});

test('inertia: a sudden target jump starts with zero acceleration kick (velocity builds smoothly, peak speed bounded)', () => {
  const r = run(0, 0, 1, 7, 1 / 60, 1);
  const d1 = r.path[1] - r.path[0], d2 = r.path[2] - r.path[1];
  assert.ok(d1 < d2, 'first step must be slower than the second (eases in)');
  const peak = Math.max(...r.path.map((p, i) => i ? (p - r.path[i - 1]) * 60 : 0));
  assert.ok(peak < 7 * 0.37 * 1.01 + 1e-6, 'peak speed ' + peak);   // critically damped peak = w/e per unit step
});

test('at rest on target nothing moves', () => {
  const [x, v] = springStep(0.5, 0, 0.5, 9, 0.016);
  assert.equal(x, 0.5); assert.equal(v, 0);
});

test('large dt is safe (tab was hidden): never NaN, never beyond the target', () => {
  const [x, v] = springStep(0, 0, 1, 9, 5);
  assert.ok(Number.isFinite(x) && Number.isFinite(v) && x <= 1 && x > 0.999);
});
