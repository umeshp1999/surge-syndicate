import test from 'node:test';
import assert from 'node:assert/strict';
import { createThornDetector, createTripleTap } from './gesture-core.js';

// feed a polyline at constant speed (px/ms), 8 ms samples
function run(det, pts, speed = 0.9, t0 = 0) {
  let t = t0, hit = false;
  let [x, y] = pts[0]; if (det.feed(x, y, t)) hit = true;
  for (let i = 1; i < pts.length; i++) {
    const [nx, ny] = pts[i], d = Math.hypot(nx - x, ny - y), steps = Math.max(1, Math.ceil(d / (speed * 8)));
    for (let s = 1; s <= steps; s++) { t += d / steps / speed; if (det.feed(x + (nx - x) * s / steps, y + (ny - y) * s / steps, t)) hit = true; }
    x = nx; y = ny;
  }
  return hit;
}
const thorn = [[100, 100], [180, 160], [100, 220], [180, 280], [100, 340], [180, 400]]; // 5 diagonal strokes, alternating

test('a fast diagonal zig-zag with 4 reversals is detected', () => assert.equal(run(createThornDetector(), thorn), true));
test('a straight cursor sweep is not a thorn', () => assert.equal(run(createThornDetector(), [[0, 0], [1200, 300]]), false));
test('slow wandering through the same zig-zag path is ignored (needs speed)', () => assert.equal(run(createThornDetector(), thorn, 0.08), false));
test('tiny jitter (hand tremor, <40px strokes) is ignored', () => {
  const j = []; for (let i = 0; i < 20; i++) j.push([200 + (i % 2) * 12, 200 + i * 6]);
  assert.equal(run(createThornDetector(), j), false);
});
test('flat horizontal wiggle (no vertical travel) is not a thorn', () => {
  const w = [[100, 200], [200, 204], [100, 208], [200, 212], [100, 216], [200, 220]];
  assert.equal(run(createThornDetector(), w), false);
});
test('only 3 strokes (2 reversals) is not enough', () => assert.equal(run(createThornDetector(), thorn.slice(0, 4)), false));
test('strokes spread over more than 2.2 s do not count', () => {
  const d = createThornDetector(); let hit = false;
  // each stroke arrives 700 ms apart
  thorn.forEach(([x, y], i) => { if (d.feed(x, y, i * 700)) hit = true; });
  assert.equal(hit, false);
});
test('detector resets after firing (no double trigger from the same path)', () => {
  const d = createThornDetector(); assert.equal(run(d, thorn), true); assert.equal(run(d, thorn.slice(0, 2), 0.9, 5000), false);
});

test('three quick still taps fire', () => {
  const d = createTripleTap(); let hit = false;
  for (const t of [0, 300, 600]) { d.down(100, 100, t); if (d.up(102, 101, t + 80)) hit = true; }
  assert.equal(hit, true);
});
test('two taps do not fire', () => {
  const d = createTripleTap(); d.down(100, 100, 0); d.up(100, 100, 60); d.down(100, 100, 200); assert.equal(d.up(100, 100, 260), false);
});
test('taps spread over >1.2 s do not fire', () => {
  const d = createTripleTap(); let hit = false;
  for (const t of [0, 700, 1400]) { d.down(100, 100, t); if (d.up(100, 100, t + 60)) hit = true; }
  assert.equal(hit, false);
});
test('a swipe (moved >12 px) is not a tap and resets the count', () => {
  const d = createTripleTap(); let hit = false;
  d.down(100, 100, 0); d.up(100, 100, 50);
  d.down(100, 100, 200); d.up(100, 160, 260);        // scroll-like
  d.down(100, 100, 400); if (d.up(100, 100, 450)) hit = true;
  assert.equal(hit, false);
});
test('a long press is not a tap', () => {
  const d = createTripleTap(); let hit = false;
  for (const t of [0, 400, 800]) { d.down(100, 100, t); if (d.up(100, 100, t + 400)) hit = true; }
  assert.equal(hit, false);
});
