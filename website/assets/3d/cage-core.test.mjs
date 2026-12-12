// node --test assets/3d/cage-core.test.mjs   (DOM-free logic for Cage Zoom + Thorn Growth in tank3d.js)
import test from 'node:test';
import assert from 'node:assert/strict';
import { HOTSPOTS, growthTarget, stepGrowth, instanceGrow, facing, createZoom, screenAnchor, heroScrollFrac } from './cage-core.js';

test('heroScrollFrac: 0 at rest, full by 45% of a screen, gone again before the Details frame (clean print there), never negative', () => {
  const vh = 900;
  assert.equal(heroScrollFrac(0, vh), 0);
  assert.equal(heroScrollFrac(-40, vh), 0, 'overscroll bounce');
  assert.ok(Math.abs(heroScrollFrac(0.45 * vh, vh) - 1) < 1e-9);
  assert.ok(heroScrollFrac(0.2 * vh, vh) > 0.2 && heroScrollFrac(0.2 * vh, vh) < 0.8);
  assert.ok(heroScrollFrac(0.7 * vh, vh) > 0 && heroScrollFrac(0.7 * vh, vh) < 1);
  assert.equal(heroScrollFrac(0.95 * vh, vh), 0); assert.equal(heroScrollFrac(5 * vh, vh), 0);
  let prev = 0; for (let y = 0; y <= 0.45 * vh; y += 10) { const v = heroScrollFrac(y, vh); assert.ok(v >= prev); prev = v; }
});

test('four hotspots: chest print, back eye sigil, raw armhole, neck tag, each with a spec card', () => {
  assert.deepEqual(HOTSPOTS.map((h) => h.id), ['chest', 'sigil', 'armhole', 'tag']);
  for (const h of HOTSPOTS) {
    assert.ok(h.label && h.title, h.id + ' needs label + title');
    assert.ok(h.specs.length >= 3 && h.specs.every(([k, v]) => k && v), h.id + ' needs >=3 spec rows');
    assert.ok(Math.abs(h.local[0]) < 0.45 && Math.abs(h.local[1]) <= 0.5 && Math.abs(h.local[2]) < 0.25, h.id + ' inside the garment bbox (fractions of height)');
    assert.ok(h.zoom > 1.5, h.id + ' must zoom in');
  }
});

test('growthTarget: scroll through the hero drives 0..1, hold and toggle each reach 1, sources combine by max, clamped', () => {
  assert.equal(growthTarget({}), 0);
  assert.equal(growthTarget({ scrollFrac: 1 }), 1);
  assert.equal(growthTarget({ scrollFrac: 5 }), 1);
  assert.equal(growthTarget({ scrollFrac: -2 }), 0);
  assert.ok(Math.abs(growthTarget({ scrollFrac: 0.5 }) - 0.5) < 1e-9);
  assert.equal(growthTarget({ toggle: true }), 1);
  assert.equal(growthTarget({ holdMs: 0 }), 0);
  assert.equal(growthTarget({ holdMs: 200 }), 0, 'a short press is a click/drag, not a hold');
  assert.equal(growthTarget({ holdMs: 3000 }), 1);
  const mid = growthTarget({ holdMs: 900 }); assert.ok(mid > 0 && mid < 1);
  assert.equal(growthTarget({ scrollFrac: 0.3, holdMs: 3000 }), 1);
  assert.equal(growthTarget({ scrollFrac: 0.3, override: 0.7 }), 0.7, 'override (test/debug) wins');
});

test('stepGrowth: eases toward target, never overshoots, and is reversible', () => {
  let a = 0; const trace = [];
  for (let i = 0; i < 300; i++) { a = stepGrowth(a, 1, 1 / 60); trace.push(a); }
  assert.ok(trace.every((v, i) => v >= (trace[i - 1] ?? 0) && v <= 1), 'monotone up, no overshoot');
  assert.ok(a > 0.99, 'reaches the target within 5 s');
  for (let i = 0; i < 300; i++) a = stepGrowth(a, 0, 1 / 60);
  assert.ok(a < 0.01, 'grows back in again (reversible)');
  assert.ok(stepGrowth(0, 1, 1 / 60) < 0.1, 'subtle: one frame never jumps');
  assert.equal(stepGrowth(0.2, 0.9, 0.016, { reduce: true }), 0.9, 'reduced motion: tied directly to the target, no animation');
});

test('instanceGrow: 0 grows nothing, 1 grows everything, staggered in between, monotone in amount', () => {
  const seeds = Array.from({ length: 50 }, (_, i) => i / 49);
  assert.ok(seeds.every((s) => instanceGrow(0, s) === 0));
  assert.ok(seeds.every((s) => instanceGrow(1, s) === 1));
  const half = seeds.map((s) => instanceGrow(0.5, s));
  assert.ok(new Set(half.map((v) => v.toFixed(3))).size > 10, 'thorns do not all grow in lockstep');
  const mean = half.reduce((x, y) => x + y, 0) / half.length; assert.ok(mean > 0.15 && mean < 0.85, 'mean at 50% is mid: ' + mean);
  for (const s of seeds) { let prev = 0; for (let a = 0; a <= 1.0001; a += 0.05) { const g = instanceGrow(Math.min(a, 1), s); assert.ok(g >= prev - 1e-12); prev = g; } }
});

test('facing: front hotspots face the camera at yaw 0, back ones at yaw PI', () => {
  const chest = HOTSPOTS.find((h) => h.id === 'chest'), sigil = HOTSPOTS.find((h) => h.id === 'sigil');
  assert.ok(facing(chest.normal, 0) > 0.9); assert.ok(facing(chest.normal, Math.PI) < -0.9);
  assert.ok(facing(sigil.normal, Math.PI) > 0.9); assert.ok(facing(sigil.normal, 0) < -0.9);
});

test('screenAnchor: macro lands left of centre on desktop (card on the right), upper third on mobile (card below)', () => {
  const d = screenAnchor(1440, 900, false), m = screenAnchor(390, 844, true);
  assert.ok(d.x < 1440 / 2 && d.x > 1440 * 0.25 && Math.abs(d.y - 450) < 120);
  assert.ok(Math.abs(m.x - 195) < 20 && m.y < 844 * 0.45);
});

test('zoom machine: open -> in -> open(p=1) -> close -> out -> idle; switch hotspot without dropping out; unknown id ignored', () => {
  const z = createZoom();
  assert.equal(z.state, 'idle'); assert.equal(z.p, 0); assert.equal(z.id, null);
  z.open('nope'); assert.equal(z.state, 'idle', 'unknown id ignored');
  z.close(); assert.equal(z.state, 'idle', 'close while idle is a no-op');
  z.open('chest'); assert.equal(z.state, 'in'); assert.equal(z.id, 'chest');
  z.tick(0.3); assert.ok(z.p > 0 && z.p < 1 && z.state === 'in');
  z.tick(2); assert.equal(z.state, 'open'); assert.equal(z.p, 1);
  z.open('sigil'); assert.equal(z.id, 'sigil'); assert.equal(z.p, 1, 'switching keeps you zoomed in'); assert.ok(z.blend < 1, 'but blends the pose');
  z.tick(2); assert.equal(z.blend, 1);
  z.close(); assert.equal(z.state, 'out');
  z.tick(0.3); assert.ok(z.p > 0 && z.p < 1);
  z.tick(2); assert.equal(z.state, 'idle'); assert.equal(z.p, 0); assert.equal(z.id, null);
});

test('zoom machine: closing mid-fly returns from where it is, and reduced motion jumps straight there', () => {
  const z = createZoom(); z.open('tag'); z.tick(0.3); const mid = z.p; z.close(); assert.equal(z.state, 'out'); assert.ok(Math.abs(z.p - mid) < 1e-9, 'no pop');
  const r = createZoom(); r.open('armhole'); r.tick(0.001, true); assert.equal(r.state, 'open'); assert.equal(r.p, 1);
  r.close(); r.tick(0.001, true); assert.equal(r.state, 'idle');
});
