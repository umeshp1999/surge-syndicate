import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const { createBeatBus, initialCalm } = createRequire(import.meta.url)('./beat-core.js');

// count "flashes" = upward crossings of a luminance-delta threshold, sampled at 120 Hz
// feed(t) is called each sample, like the page's rAF loop receiving kicks as audio time passes
function flashesPer(bus, from, to, feed, thr = 0.04) {
  const xs = []; let was = false;
  for (let t = from; t < to; t += 1 / 120) { feed(bus, t); const v = bus.level(t) > thr; if (v && !was) xs.push(t); was = v; }
  return xs;
}
const every = (period) => { let next = 0; return (bus, t) => { while (next <= t) { bus.kick(next); next += period; } }; };
const worstWindow = (xs, w = 1) => xs.reduce((m, t) => Math.max(m, xs.filter((u) => u >= t && u < t + w).length), 0);

test('138 BPM kicks pulse the bus at ~2.3 per second, never more than 3', () => {
  const bus = createBeatBus({ bpm: 138 });
  const xs = flashesPer(bus, 0, 6, every(60 / 138));
  assert.ok(xs.length >= 12 && worstWindow(xs) <= 3, 'got ' + xs.length + ' worst ' + worstWindow(xs));
});

test('flash limiter holds even when kicks are fed 20 times a second', () => {
  const bus = createBeatBus({ bpm: 138 });
  const xs = flashesPer(bus, 0, 4, every(0.05));
  assert.ok(xs.length >= 8 && worstWindow(xs) <= 3, 'got ' + xs.length + ' worst ' + worstWindow(xs));
});

test('brightness delta stays small: level never exceeds maxDelta', () => {
  const bus = createBeatBus({ bpm: 138, maxDelta: 0.22 });
  let peak = 0; const f = every(60 / 138);
  for (let t = 0; t < 3; t += 0.004) { f(bus, t); peak = Math.max(peak, bus.level(t)); }
  assert.ok(peak > 0.1 && peak <= 0.22 + 1e-9, 'peak ' + peak);
});

test('calm mode: no pulse at all', () => {
  const bus = createBeatBus({ bpm: 138 }); bus.setCalm(true);
  for (let t = 0; t < 3; t += 0.2) bus.kick(t);
  for (let t = 0; t < 3; t += 0.01) assert.equal(bus.level(t), 0);
  assert.equal(bus.calm, true);
});

test('reduced-motion users get calm by default; stored choice wins', () => {
  assert.equal(initialCalm({ reduced: true, stored: null }), true);
  assert.equal(initialCalm({ reduced: false, stored: null }), false);
  assert.equal(initialCalm({ reduced: true, stored: '0' }), false);
  assert.equal(initialCalm({ reduced: false, stored: '1' }), true);
});

test('reset(): forgets the last kick so a new clock source can start from any time', () => {
  const bus = createBeatBus({ bpm: 138 }); bus.kick(300);          // e.g. a performance.now() based clock
  assert.equal(bus.kick(40), false, 'an earlier time is rejected before reset');
  bus.reset();
  assert.equal(bus.level(40), 0);
  assert.equal(bus.kick(40), true, 'accepts a kick on a different timeline after reset');
  assert.ok(bus.level(40.01) > 0.1);
});

test('envelope decays to ~0 before the next kick', () => {
  const bus = createBeatBus({ bpm: 138 }); bus.kick(0);
  assert.ok(bus.level(0.01) > 0.1); assert.ok(bus.level(60 / 138 - 0.01) < 0.02);
});
