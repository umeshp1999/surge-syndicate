// Task 70: tests for the DOM-free stage extras. Run: node --test website/assets/landing/extras-core.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import * as X from './extras-core.js';

const at = (h, m = 0) => new Date(2026, 11, 12, h, m, 0);

test('night clock: calm before 23:00, peak 23:00-04:00, dawn 04:00-07:00, then calm day', () => {
  assert.equal(X.nightPhase(at(20)).phase, 'early');
  assert.equal(X.nightPhase(at(22, 59)).phase, 'early');
  assert.equal(X.nightPhase(at(23)).phase, 'peak');
  assert.equal(X.nightPhase(at(1)).phase, 'peak');
  assert.equal(X.nightPhase(at(3, 59)).phase, 'peak');
  assert.equal(X.nightPhase(at(4)).phase, 'dawn');
  assert.equal(X.nightPhase(at(6, 59)).phase, 'dawn');
  assert.equal(X.nightPhase(at(7)).phase, 'early');
  assert.equal(X.nightPhase(at(14)).phase, 'early');
});

test('night clock: peak has the strongest beams, dawn adds a light leak that grows toward 07:00, early has none', () => {
  const e = X.nightPhase(at(21)), p = X.nightPhase(at(1)), d0 = X.nightPhase(at(4, 5)), d1 = X.nightPhase(at(6, 50));
  assert.ok(p.beams > e.beams, 'peak beams > early beams');
  assert.equal(e.leak, 0); assert.equal(p.leak, 0);
  assert.ok(d0.leak > 0 && d1.leak > d0.leak && d1.leak <= 1, 'leak grows through dawn');
  for (const x of [e, p, d0, d1]) { assert.ok(x.beams >= 0.3 && x.beams <= 1.2); assert.ok(x.haze >= 0.5 && x.haze <= 1.4); }
});

test('night key rolls over at 06:00 so a night is one key (energy meter is per night)', () => {
  assert.equal(X.nightKey(at(23, 30)), X.nightKey(new Date(2026, 11, 13, 2, 0)));
  assert.notEqual(X.nightKey(at(23, 30)), X.nightKey(new Date(2026, 11, 13, 7, 0)));
  assert.match(X.nightKey(at(1)), /^\d{4}-\d{2}-\d{2}$/);
});

test('room weather: deterministic per seed, bounded, and differs between visits', () => {
  const a = X.roomWeather(12345), a2 = X.roomWeather(12345), b = X.roomWeather(999);
  assert.deepEqual(a, a2);
  assert.notDeepEqual(a, b);
  for (let s = 1; s < 400; s++) {
    const w = X.roomWeather(s * 7919);
    assert.ok(w.haze >= 0.7 && w.haze <= 1.3, 'haze ' + w.haze);
    assert.ok(w.tempK >= 4800 && w.tempK <= 7200, 'tempK ' + w.tempK);
    assert.ok(Math.abs(w.driftPx) <= 4 && w.driftHz > 0 && w.driftHz < 0.05, 'lens drift is slight');
    assert.equal(w.tint.length, 3);
    for (const c of w.tint) assert.ok(c >= 0.94 && c <= 1.06, 'tint stays within 6 %');
  }
});

test('boot: bars then beams switch on one by one, all monotonic (no flashes), crowd last, hum follows', () => {
  const N = 5, M = 3; let prev = null;
  for (let t = 0; t <= 8; t += 0.02) {
    const b = X.bootSchedule(t);
    assert.equal(b.bars.length, N); assert.equal(b.beams.length, M);
    if (prev) {
      [...b.bars, ...b.beams, b.crowd, b.hum].forEach((v, i) => assert.ok(v >= [...prev.bars, ...prev.beams, prev.crowd, prev.hum][i] - 1e-9, 'monotonic at t=' + t));
    }
    prev = b;
  }
  const ons = [...X.bootSchedule(0).bars.map((_, i) => X.BOOT.barAt(i)), ...[0, 1, 2].map((i) => X.BOOT.beamAt(i))];
  for (let i = 1; i < ons.length; i++) assert.ok(ons[i] > ons[i - 1], 'strictly one by one');
  assert.equal(X.bootSchedule(0).bars.every((v) => v === 0), true, 'starts dark');
  const end = X.bootSchedule(8); assert.ok([...end.bars, ...end.beams, end.crowd].every((v) => v === 1));
  assert.ok(X.BOOT.barAt(0) < X.BOOT.beamAt(0) && X.BOOT.beamAt(2) < X.BOOT.crowdAt, 'rig first, crowd after');
});

test('boot: every light ramps in >= 0.25 s, so there is no red flash and <= 3 transitions per second per light', () => {
  for (let i = 0; i < 5; i++) assert.ok(X.BOOT.ramp >= 0.25);
  const ons = [0, 1, 2, 3, 4].map((i) => X.BOOT.barAt(i)).concat([0, 1, 2].map((i) => X.BOOT.beamAt(i)));
  for (let i = 1; i < ons.length; i++) assert.ok(ons[i] - ons[i - 1] >= 1 / 3 - 1e-9, 'on-events at most 3 per second');
});

test('skipped when still (reduced motion / calm): everything is on at t=0', () => {
  const b = X.bootSchedule(0, true);
  assert.ok([...b.bars, ...b.beams, b.crowd].every((v) => v === 1));
});

test('drop code: stencil code normalises and matches, wrong codes do not', () => {
  assert.equal(X.CODE.length >= 5 && X.CODE.length <= 10, true);
  assert.ok(X.checkCode(X.CODE)); assert.ok(X.checkCode(X.CODE.toLowerCase())); assert.ok(X.checkCode(' ' + X.CODE.replace('-', '') + ' '));
  assert.ok(!X.checkCode('SRG-0139')); assert.ok(!X.checkCode('')); assert.ok(!X.checkCode(null));
});

test('drop code reveal: unreadable at the neutral view, readable only from part of the head range', () => {
  const rows = [-1, -0.75, -0.5, -0.25, 0, 0.25, 0.5, 0.75, 1].map((hx) => [hx, X.codeReveal(hx)]);
  const legible = rows.filter(([, v]) => v >= 0.8).map(([hx]) => hx);
  assert.ok(X.codeReveal(0) <= 0.12, 'neutral view must not read');
  assert.ok(legible.length >= 1 && legible.length <= 4, 'legible from some positions only: ' + legible);
  assert.ok(legible.every((hx) => hx > 0), 'revealed by moving right');
  assert.ok(X.codeReveal(1) >= 0.95 && X.codeReveal(-1) <= 0.05);
  for (let hx = -1.2; hx <= 1.2; hx += 0.05) { const v = X.codeReveal(hx); assert.ok(v >= 0 && v <= 1); }
});

test('head normalisation: eye offset / SAFE range, clamped', () => {
  assert.equal(X.headNorm(0, 0.035), 0); assert.equal(X.headNorm(0.035, 0.035), 1); assert.equal(X.headNorm(0.5, 0.035), 1.2);
  assert.equal(X.headNorm(-0.5, 0.035), -1.2);
});

test('dot matrix: glyphs for every code/handle character, scroll offset moves once and finishes', () => {
  for (const ch of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-@._ ') assert.ok(X.glyph(ch).length === 5, 'glyph ' + ch);
  const cols = X.textColumns('SRG-0138');
  assert.equal(cols.length, 8 * 6 - 1);
  assert.ok(cols.every((c) => c >= 0 && c < 128));
  const s = X.scrollState(X.textColumns('@NIGHT.SHIFT'), 24, 0), s2 = X.scrollState(X.textColumns('@NIGHT.SHIFT'), 24, 99);
  assert.ok(s.offset === 24 && !s.done); assert.ok(s2.done);
  let prev = 1e9; for (let t = 0; t < 30; t += 0.1) { const o = X.scrollState(X.textColumns('@NIGHT.SHIFT'), 24, t).offset; assert.ok(o <= prev); prev = o; }
});

test('beam aim: steering is clamped to +-0.14 rad and eased, centre = 0', () => {
  assert.equal(X.aimAngle(0), 0);
  for (const v of [-5, -1, -0.3, 0.3, 1, 5]) assert.ok(Math.abs(X.aimAngle(v)) <= X.AIM_MAX + 1e-9);
  assert.ok(X.aimAngle(1) > X.aimAngle(0.3) && X.aimAngle(-1) < 0);
  assert.equal(X.AIM_MAX, 0.14);
});

test('energy meter: per night, only goes up, capped, labelled', () => {
  let e = X.newEnergy('2026-12-12');
  assert.equal(e.v, 0);
  const a = X.bumpEnergy(e, 'dwell', 10), b = X.bumpEnergy(a, 'beam'), c = X.bumpEnergy(b, 'hotspot');
  assert.ok(a.v > e.v && b.v > a.v && c.v > b.v);
  let big = e; for (let i = 0; i < 500; i++) big = X.bumpEnergy(big, 'beam');
  assert.equal(big.v, 1);
  assert.equal(X.energyLabel(0), 'Warming up'); assert.equal(X.energyLabel(0.5), 'Packed'); assert.equal(X.energyLabel(1), 'Full send');
  assert.deepEqual(X.loadEnergy(JSON.stringify({ night: '2026-12-11', v: 0.9 }), '2026-12-12'), X.newEnergy('2026-12-12'), 'a new night starts empty');
  assert.equal(X.loadEnergy(JSON.stringify({ night: '2026-12-12', v: 0.4 }), '2026-12-12').v, 0.4);
  assert.equal(X.loadEnergy('not json', '2026-12-12').v, 0);
});

test('hotspots: 3-5 people, each maps to a real shop product, positions inside the photo', () => {
  assert.ok(X.HOTSPOTS.length >= 3 && X.HOTSPOTS.length <= 5);
  for (const h of X.HOTSPOTS) {
    assert.ok(['thorn', 'eye', 'unlisted', 'caged'].includes(h.product), h.id);
    assert.ok(h.px > 0 && h.px < 1600 && h.py > 0 && h.py < 900 && h.depth > 2);
    assert.equal(X.shopHref(h.product), 'shop.html?open=' + h.product);
  }
  assert.equal(new Set(X.HOTSPOTS.map((h) => h.id)).size, X.HOTSPOTS.length);
});

test('set-time playlist: genre per night phase, section energy, beat crossing', () => {
  assert.equal(X.setPlan('early').genre, 'groove'); assert.equal(X.setPlan('peak').genre, 'psy'); assert.equal(X.setPlan('dawn').genre, 'dark');
  assert.ok(['groove', 'hard', 'psy', 'industrial', 'dark'].includes(X.setPlan('nonsense').genre));
  assert.ok(X.sectionEnergy('main') > X.sectionEnergy('break') && X.sectionEnergy('main') === 1 && X.sectionEnergy('zzz') > 0);
  const secs = [{ name: 'intro', start: 0, end: 10 }, { name: 'main', start: 10, end: 30 }];
  assert.equal(X.sectionAt(secs, 5).name, 'intro'); assert.equal(X.sectionAt(secs, 12).name, 'main'); assert.equal(X.sectionAt(secs, 99).name, 'main');
  const g = { offset: 0, beatLength: 0.5 };
  assert.equal(X.beatsCrossed(g, 0.9, 1.1), 1); assert.equal(X.beatsCrossed(g, 0.1, 0.4), 0); assert.equal(X.beatsCrossed(g, 0, 2.01), 4); assert.equal(X.beatsCrossed(g, 2, 1), 0);
});

test('invite link carries the member code only when one exists; handle falls back to a masked code', () => {
  assert.equal(X.inviteLink('abc12345', 'https://x.test/index.html'), 'https://x.test/index.html?invite=ABC12345');
  assert.equal(X.inviteLink(null, 'https://x.test/index.html'), 'https://x.test/index.html');
  assert.equal(X.memberHandle({ code: 'abc12345', handle: '@floor.cat' }), '@FLOOR.CAT');
  assert.equal(X.memberHandle({ code: 'abc12345' }), '@ABC1…');
  assert.equal(X.memberHandle(null), null);
  assert.equal(X.parseInvite('?invite=zz99xx11'), 'ZZ99XX11'); assert.equal(X.parseInvite('?invite=<b>'), null); assert.equal(X.parseInvite(''), null);
});
