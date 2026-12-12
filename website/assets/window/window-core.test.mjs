// node --test website/assets/window/window-core.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { offAxisFrustum, projectToScreen, OneEuro, Vec3Filter, headFromFace, headFromPointer, headFromGyro, clampHead, DEFAULTS } from './window-core.js';

const close = (a, b, eps = 1e-6, msg) => assert.ok(Math.abs(a - b) <= eps, `${msg || ''} ${a} vs ${b}`);

test('centred eye gives a symmetric frustum', () => {
  const f = offAxisFrustum({ x: 0, y: 0, z: 0.6 }, 0.34, 0.2125, 0.01, 100);
  close(f.left, -f.right); close(f.bottom, -f.top);
  close(f.right, 0.17 * 0.01 / 0.6);
});

test('eye to the right shifts the frustum left (asymmetric, Kooima)', () => {
  const f = offAxisFrustum({ x: 0.1, y: 0, z: 0.6 }, 0.34, 0.2125, 0.01, 100);
  close(f.left, (-0.17 - 0.1) * 0.01 / 0.6);
  close(f.right, (0.17 - 0.1) * 0.01 / 0.6);
  assert.ok(Math.abs(f.left) > Math.abs(f.right));
});

test('points on the screen plane never move; deep points follow the head', () => {
  const W = 0.34, H = 0.2125;
  for (const ex of [-0.12, -0.05, 0.05, 0.12]) {
    const eye = { x: ex, y: 0.03, z: 0.6 };
    const p0 = projectToScreen(eye, { x: 0.08, y: -0.02, z: 0 }, W, H);
    close(p0.u, 0.08 / W + 0.5, 1e-9, 'screen-plane point fixed');
  }
  // shift on screen = ex * d / (ez + d): grows with depth, -> ex at infinity
  const shift = d => projectToScreen({ x: 0.1, y: 0, z: 0.6 }, { x: 0, y: 0, z: -d }, W, H).u - 0.5;
  const s = [0, 0.2, 0.6, 1.5, 4, 1e6].map(shift);
  for (let i = 1; i < s.length; i++) assert.ok(s[i] > s[i - 1], 'monotonic in depth');
  close(s[2] * W, 0.1 * 0.6 / 1.2, 1e-9);
  close(s[5] * W, 0.1, 1e-5);
});

test('relative to the far wall, nearer objects move more (motion parallax)', () => {
  const W = 0.34, H = 0.2125, far = 6;
  const rel = d => { // displacement of an object vs the far wall when the head moves 10 cm
    const a = projectToScreen({ x: -0.05, y: 0, z: 0.6 }, { x: 0, y: 0, z: -d }, W, H).u - projectToScreen({ x: -0.05, y: 0, z: 0.6 }, { x: 0, y: 0, z: -far }, W, H).u;
    const b = projectToScreen({ x: 0.05, y: 0, z: 0.6 }, { x: 0, y: 0, z: -d }, W, H).u - projectToScreen({ x: 0.05, y: 0, z: 0.6 }, { x: 0, y: 0, z: -far }, W, H).u;
    return Math.abs(b - a);
  };
  assert.ok(rel(0.1) > rel(0.5) && rel(0.5) > rel(2) && rel(2) > rel(5));
});

test('z is clamped so the frustum never inverts', () => {
  const h = clampHead({ x: 5, y: -5, z: -1 });
  assert.ok(h.z >= DEFAULTS.minZ && Math.abs(h.x) <= DEFAULTS.maxX && Math.abs(h.y) <= DEFAULTS.maxY);
});

test('One-Euro: removes jitter at rest, follows a real move', () => {
  const f = new OneEuro({ minCutoff: 1.0, beta: 0.02 });
  let t = 0, out = 0, maxDev = 0;
  let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5);
  for (let i = 0; i < 90; i++) { t += 1 / 30; out = f.filter(0.0 + rnd() * 0.01, t); if (i > 30) maxDev = Math.max(maxDev, Math.abs(out)); }
  assert.ok(maxDev < 0.003, 'jitter of ±5 mm reduced below 3 mm: ' + maxDev);
  for (let i = 0; i < 20; i++) { t += 1 / 30; out = f.filter(0.1, t); }
  assert.ok(out > 0.09, 'reaches a 10 cm step within ~0.7 s: ' + out);
});

test('Vec3Filter filters each axis', () => {
  const f = new Vec3Filter();
  const v = f.filter({ x: 1, y: 2, z: 3 }, 0);
  assert.deepEqual(v, { x: 1, y: 2, z: 3 });
});

// face landmarks: 478 points, irises at 468 (viewer's right eye in image left) and 473
function face(cx, cy, eyePx, W = 320, H = 240) {
  const lm = Array.from({ length: 478 }, () => ({ x: cx, y: cy, z: 0 }));
  lm[468] = { x: cx - eyePx / 2 / W, y: cy, z: 0 };
  lm[473] = { x: cx + eyePx / 2 / W, y: cy, z: 0 };
  return lm;
}

test('face distance comes from inter-eye pixels + webcam FOV', () => {
  const W = 320, H = 240, fov = 60, ipd = 0.063;
  const fpx = (W / 2) / Math.tan(fov * Math.PI / 360);
  const eyePx = fpx * ipd / 0.6; // a head 60 cm away
  const h = headFromFace(face(0.5, 0.5, eyePx), { videoW: W, videoH: H, hfovDeg: fov, ipd, camOffsetY: 0 });
  close(h.z, 0.6, 1e-9); close(h.x, 0, 1e-9); close(h.y, 0, 1e-9);
  const far = headFromFace(face(0.5, 0.5, eyePx / 2), { videoW: W, videoH: H, hfovDeg: fov, ipd, camOffsetY: 0 });
  close(far.z, 1.2, 1e-9);
});

test('face to the image left (viewer moved right, unmirrored webcam) = head +x; webcam offset adds to y', () => {
  const W = 320, H = 240;
  const h = headFromFace(face(0.3, 0.4, 40), { videoW: W, videoH: H, hfovDeg: 60, ipd: 0.063, camOffsetY: 0.12 });
  assert.ok(h.x > 0, 'x>0'); assert.ok(h.y > 0.12, 'up in image = head up, plus camera height');
});

test('no face returns null', () => {
  assert.equal(headFromFace(null, { videoW: 320, videoH: 240 }), null);
  assert.equal(headFromFace([], { videoW: 320, videoH: 240 }), null);
});

test('pointer maps the canvas to a head box; reduced motion scales it down', () => {
  const r = headFromPointer(1, -1, { rangeX: 0.15, rangeY: 0.09, z: 0.6 });
  close(r.x, 0.15); close(r.y, 0.09); close(r.z, 0.6);
  const m = headFromPointer(1, 0, { rangeX: 0.15, rangeY: 0.09, z: 0.6, amp: 0.15 });
  close(m.x, 0.0225);
});

test('gyro tilt relative to baseline maps to a head offset, clamped', () => {
  const base = { beta: 45, gamma: 0 };
  const a = headFromGyro({ beta: 45, gamma: 15 }, base, { rangeX: 0.15, rangeY: 0.09, z: 0.6, tiltDeg: 30 });
  close(a.x, 0.075); close(a.y, 0);
  const b = headFromGyro({ beta: 15, gamma: 90 }, base, { rangeX: 0.15, rangeY: 0.09, z: 0.6, tiltDeg: 30 });
  close(b.x, 0.15); close(b.y, 0.09);
});
