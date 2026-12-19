// node --test website/assets/room/room-core.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { ROOMS, CONCEPTS, roomMode, createOrbit, VIEWS, frameDistance, soundRecipe, stockLine, fitDistance, extentFill } from './room-core.js';

const site = fileURLToPath(new URL('../../', import.meta.url));
const has = (p) => existsSync(site + p);

test('the tank and every concept product have a room whose GLB exists', () => {
  assert.ok(ROOMS.thorn);
  // the eye tank has no baked 3D print texture yet (tank.glb alone is a bare blank): it must not get a live room that shows no print
  assert.equal(ROOMS.eye, undefined, 'eye keeps the Cycles frames until its print texture exists');
  assert.equal(ROOMS.thorn.skin, 'tank', 'thorn room applies the tank print textures');
  for (const f of ['color', 'orm', 'normal']) assert.ok(has(`assets/3d/tank_thorn_${f}.webp`), f);
  assert.ok(CONCEPTS.length >= 3);
  for (const c of CONCEPTS) assert.ok(ROOMS[c.id], `no room for ${c.id}`);
  for (const [id, r] of Object.entries(ROOMS)) assert.ok(has(r.glb), `${id}: missing ${r.glb}`);
});

test('every concept has card frames for the fallback and is priced in rupees with sizes', () => {
  for (const c of CONCEPTS) {
    for (const i of ['000', '006', '012', '023']) assert.ok(has(`assets/r/card/${c.id}_${i}.webp`), `${c.id}_${i}`);
    assert.ok(c.price > 0 && c.name && c.desc && c.spec.length >= 2);
    assert.ok(Object.values(c.sizes).some((n) => n > 0), `${c.id} has nothing to add to cart`);
  }
});

const hue = (hex) => { const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn; if (!d) return { h: 0, s: 0, l: mx };
  const h = mx === r ? ((g - b) / d + 6) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return { h: h * 60, s: d / (1 - Math.abs(mx + mn - 1) || 1), l: (mx + mn) / 2 }; };

test('every accent is on brand: blood red, steel or bone white, or the blue key (no yellow, green or violet)', () => {
  const a = Object.values(ROOMS).map((r) => r.accent);
  for (const x of a) {
    assert.match(x, /^#[0-9a-f]{6}$/);
    const { h, s } = hue(x);
    const red = h <= 14 || h >= 346, blue = h >= 205 && h <= 235, neutral = s < 0.3;
    assert.ok(red || blue || neutral, `${x} (hue ${Math.round(h)}) is off brand`);
  }
  assert.ok(new Set(a).size >= 4, 'rooms still differ from each other');
  assert.equal(ROOMS.thorn.accent, '#3a6bff', 'the real tank keeps the blue key');
});

test('concept pieces never show a stock count; they say concept, not in production', () => {
  for (const c of CONCEPTS) {
    assert.equal(c.left, undefined, `${c.id} has no stock to count`);
    assert.equal(c.of, undefined);
    assert.equal(stockLine(c), 'Concept, not in production');
    assert.ok(!c.spec.some(([a, b]) => /out of|left/i.test(a + b)), `${c.id} spec mentions stock`);
    assert.ok(Object.values(c.sizes).length >= 1);
  }
  assert.equal(stockLine({ left: 14, of: 40 }), '14 of 40 left · numbered');
  assert.equal(stockLine({ left: 5, of: 30, locked: 'x', members: true }), 'Members only · 5 of 30 left');
});

test('fitDistance frames the real vertices to the requested share of the stage at the worst yaw', () => {
  // a flat 0.4 x 0.06 x 0.1 strip (visor-like) and a 0.3 m hoop in the xz plane
  const strip = [], hoop = [];
  for (let i = 0; i <= 20; i++) for (const y of [-0.03, 0.03]) for (const z of [-0.05, 0.05]) strip.push(-0.2 + 0.02 * i, y, z);
  for (let i = 0; i < 90; i++) { const a = i / 90 * 2 * Math.PI; hoop.push(0.15 * Math.cos(a), 0, 0.15 * Math.sin(a)); }
  for (const [pts, aspect] of [[strip, 0.75], [hoop, 0.75], [strip, 1.6]]) {
    const fill = 0.74, d = fitDistance(new Float32Array(pts), 30, aspect, fill, 8);
    const worst = extentFill(new Float32Array(pts), 30, aspect, d, 8);
    assert.ok(worst <= fill + 0.01, `never over the stage: ${worst}`);
    assert.ok(worst >= fill - 0.03, `fills the stage: ${worst}`);
    assert.ok(worst >= 0.65 && worst <= 0.8);
  }
});

test('real 3D only on a wide screen with WebGL and a model', () => {
  const desk = { hasModel: true, width: 1440, coarse: false, webgl: true, saveData: false };
  assert.equal(roomMode(desk), '3d');
  assert.equal(roomMode({ ...desk, width: 390, coarse: true }), 'frames');
  assert.equal(roomMode({ ...desk, width: 844, coarse: true }), 'frames');   // phone in landscape
  assert.equal(roomMode({ ...desk, width: 800 }), 'frames');
  assert.equal(roomMode({ ...desk, webgl: false }), 'frames');
  assert.equal(roomMode({ ...desk, saveData: true }), 'frames');
  assert.equal(roomMode({ ...desk, hasModel: false }), 'frames');
});

const settle = (o) => { for (let i = 0; i < 400; i++) o.step(1 / 60); };

test('Front / Side / Back turn the product to 0, 90 and 180 degrees by the short way', () => {
  const o = createOrbit({ reduce: false });
  for (const [name, deg] of [['front', 0], ['side', 90], ['back', 180]]) {
    o.setView(name); settle(o);
    assert.ok(Math.abs((((o.yaw - deg) % 360) + 540) % 360 - 180) < 0.5, `${name}: ${o.yaw}`);
  }
  assert.deepEqual(VIEWS, { front: 0, side: 90, back: 180 });
  o.setView('front'); settle(o);
  o.drag(1000, 0, 800);                       // spin more than a full turn away
  const from = o.yaw; o.setView('front'); settle(o);
  assert.ok(Math.abs(o.yaw - from) <= 180.5, 'short way round');
});

test('dragging orbits; pitch and zoom are clamped', () => {
  const o = createOrbit({ reduce: false });
  o.drag(200, 0, 800); settle(o); assert.ok(o.yaw > 40);
  o.drag(0, 5000, 800); settle(o); assert.ok(o.pitch <= 35.01);
  o.drag(0, -9000, 800); settle(o); assert.ok(o.pitch >= -20.01);
  o.zoomBy(100); settle(o); assert.ok(o.zoom <= 1.9);
  o.zoomBy(0.001); settle(o); assert.ok(o.zoom >= 0.8);
});

test('idle turn starts after a pause, never with reduced motion or calm', () => {
  const o = createOrbit({ reduce: false }); const y0 = o.yaw;
  settle(o); assert.ok(o.yaw > y0 + 1, 'turns on its own');
  const r = createOrbit({ reduce: true }); settle(r); assert.equal(r.yaw, 0);
  const c = createOrbit({ reduce: false }); c.calm = true; settle(c); assert.equal(c.yaw, 0);
  r.setView('back'); r.step(1 / 60); assert.equal(r.yaw, 180, 'reduced motion jumps straight to the view');
});

test('the product fits the stage at every yaw', () => {
  const size = { x: 1, y: 0.2, z: 3 }, fov = 30;
  const d = frameDistance(size, fov, 16 / 10, 0.8);
  const t = Math.tan((fov / 2) * Math.PI / 180), R = Math.hypot(size.x, size.z) / 2;
  assert.ok(R / ((d - R) * t * 1.6) <= 0.8 + 1e-6, 'width fits');
  assert.ok((size.y / 2) / ((d - R) * t) <= 0.8 + 1e-6, 'height fits');
  assert.ok(frameDistance(size, fov, 0.8, 0.8) > d, 'narrower stage, further back');
});

test('room ambience is short, quiet and different per room', () => {
  const seen = new Set();
  for (const id of Object.keys(ROOMS)) {
    const s = soundRecipe(id);
    assert.ok(s.dur > 0.8 && s.dur <= 3.5 && s.gain <= 0.12);
    assert.ok(s.tones.every((hz) => hz > 30 && hz < 2000));
    seen.add(s.tones.join(','));
  }
  assert.equal(seen.size, Object.keys(ROOMS).length);
});
