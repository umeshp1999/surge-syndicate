import test from 'node:test';
import assert from 'node:assert/strict';
import { createCoach, RULES, audibility } from './coach-core.js';
import { mk, run, SR } from './mix-fixture.mjs';

const mem = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };
const learn = () => createCoach({ store: mem(), mode: 'learn', simple: true });
const ids = (out) => new Set(out.filter(Boolean).map((t) => t.id));
const feedAll = (coach, secs, tweak) => run((s) => coach.feed(s), secs, tweak);

test('every rule is listed once with a trigger and a quiet scenario below', () => {
  assert.deepEqual(RULES.map((r) => r.id).sort(), ['bass-clash', 'clip', 'drift', 'ending', 'xf-stuck']);
});

test('audibility: crossfader and fader decide what you hear', () => {
  assert.equal(audibility(mk({ xf: 0 }), 1), 1);
  assert.equal(audibility(mk({ xf: 0 }), 2), 0);
  assert.equal(audibility(mk({ xf: 0.5 }), 1), 1);
  assert.equal(audibility(mk({ xf: 0.5 }), 2), 1);
  assert.equal(audibility(mk({ xf: 1, ch2: { fader: 0.5 } }), 2), 0.5);
});

// ---- bass clash
test('bass-clash: both lows open, both audible, held 4 s -> tip names the incoming channel LOW', () => {
  const { out } = feedAll(learn(), 6, (t) => mk({ t, xf: 0.5, ch1: { fader: 1 }, ch2: { fader: 0.6 } }));
  const tip = out.find((x) => x && x.id === 'bass-clash');
  assert.ok(tip, 'tip shown');
  assert.deepEqual(tip.ctl, ['ch2_eq_low']);
  assert.match(tip.text, /LOW/);
});
test('bass-clash: no alarm with one low cut, one deck silent, killed bass, or a short overlap', () => {
  const c = () => learn();
  assert.equal(ids(feedAll(c(), 30, (t) => mk({ t, ch2: { eq: [0.1, 0.5, 0.5] } })).out).size, 0, 'low cut');
  assert.equal(ids(feedAll(c(), 30, (t) => mk({ t, xf: 0 })).out).size, 0, 'deck 2 silent');
  assert.equal(ids(feedAll(c(), 30, (t) => mk({ t, ch2: { kill: [true, false, false] } })).out).size, 0, 'kill');
  assert.equal(ids(feedAll(c(), 30, (t) => mk({ t, ch2: { eq: t < 2 ? [0.5, 0.5, 0.5] : [0.1, 0.5, 0.5] } })).out).size, 0, 'short');
});

// ---- drift
test('drift: BPM gap 3 on two audible playing decks, sync off -> tip points at the tempo fader', () => {
  const { out } = feedAll(learn(), 8, (t) => mk({ t, ch2: { eq: [0.1, 0.5, 0.5] }, d1: { bpmNow: 128 }, d2: { bpmNow: 131 } }));
  const tip = out.find((x) => x && x.id === 'drift');
  assert.ok(tip);
  assert.deepEqual(tip.ctl, ['d2_tempo']);
});
test('drift: same BPM but beats half a beat apart also triggers', () => {
  const { out } = feedAll(learn(), 8, (t) => mk({ t, ch2: { eq: [0.1, 0.5, 0.5] }, d1: { pos: 0 }, d2: { pos: SR * 0.5 * 60 / 128 } }));
  assert.ok(ids(out).has('drift'));
});
test('drift: no alarm when matched, synced, or the other deck is silent', () => {
  const lowCut = { eq: [0.1, 0.5, 0.5] };
  assert.equal(ids(feedAll(learn(), 30, (t) => mk({ t, ch2: lowCut, d1: { bpmNow: 128 }, d2: { bpmNow: 128.1 } })).out).size, 0, 'matched');
  assert.equal(ids(feedAll(learn(), 30, (t) => mk({ t, ch2: lowCut, d1: { bpmNow: 128 }, d2: { bpmNow: 134, sync: true } })).out).size, 0, 'sync');
  assert.equal(ids(feedAll(learn(), 30, (t) => mk({ t, xf: 0, d2: { bpmNow: 134 } })).out).size, 0, 'silent');
});

// ---- clip
test('clip: master clipping for 1 s -> tip says lower MASTER or the channel trim', () => {
  const { out } = feedAll(learn(), 3, (t) => mk({ t, xf: 0, clip: true }));
  const tip = out.find((x) => x && x.id === 'clip');
  assert.ok(tip);
  assert.ok(tip.ctl.includes('master_level'));
});
test('clip: a single flicker of the clip lamp is not a tip', () => {
  assert.equal(ids(feedAll(learn(), 20, (t) => mk({ t, xf: 0, clip: t >= 5 && t < 5.25 })).out).size, 0);
});

// ---- ending
test('ending: audible deck 15 s from its end with nothing waiting -> tip says start the other deck', () => {
  const { out } = feedAll(learn(), 2, (t) => mk({ t, xf: 0, d1: { pos: SR * 225 }, d2: { playing: false } }));
  const tip = out.find((x) => x && x.id === 'ending');
  assert.ok(tip);
  assert.deepEqual(tip.ctl, ['d2_play']);
  assert.match(tip.text, /15 s|14 s|16 s/);
});
test('ending: no alarm with time left, a loop running, or the next deck already playing in', () => {
  assert.equal(ids(feedAll(learn(), 10, (t) => mk({ t, xf: 0, d1: { pos: SR * 100 }, d2: { playing: false } })).out).size, 0, 'time left');
  assert.equal(ids(feedAll(learn(), 10, (t) => mk({ t, xf: 0, d1: { pos: SR * 225, loop: { on: true } }, d2: { playing: false } })).out).size, 0, 'loop');
  assert.equal(ids(feedAll(learn(), 10, (t) => mk({ t, xf: 0.5, ch2: { eq: [0.1, 0.5, 0.5] }, d1: { pos: SR * 225 }, d2: { pos: SR * 30 } })).out).size, 0, 'handover');
  assert.equal(ids(feedAll(learn(), 10, (t) => mk({ t, xf: 1, d1: { pos: SR * 225 }, d2: { pos: SR * 30 } })).out).size, 0, 'deck 1 already out');
});

// ---- crossfader stuck
test('xf-stuck: crossfader parked at 0.3 with both decks playing for 10 s -> tip', () => {
  const { out } = feedAll(learn(), 14, (t) => mk({ t, xf: 0.3, ch2: { eq: [0.1, 0.5, 0.5] } }));
  const tip = out.find((x) => x && x.id === 'xf-stuck');
  assert.ok(tip);
  assert.deepEqual(tip.ctl, ['crossfader']);
});
test('xf-stuck: no alarm at centre, at the ends, while moving, or with one deck stopped', () => {
  const lc = { eq: [0.1, 0.5, 0.5] };
  assert.equal(ids(feedAll(learn(), 40, (t) => mk({ t, xf: 0.5, ch2: lc })).out).size, 0, 'centre');
  assert.equal(ids(feedAll(learn(), 40, (t) => mk({ t, xf: 0.02, ch2: lc })).out).size, 0, 'end');
  assert.equal(ids(feedAll(learn(), 40, (t) => mk({ t, xf: 0.2 + 0.2 * ((t / 4) % 1), ch2: lc })).out).size, 0, 'moving');
  assert.equal(ids(feedAll(learn(), 40, (t) => mk({ t, xf: 0.3, d2: { playing: false } })).out).size, 0, 'deck 2 stopped');
});

// ---- behaviour: one at a time, cooldown, resolve, off switches
test('one tip at a time: clip and bass-clash together show the clip tip only, bass-clash waits', () => {
  const { out } = feedAll(learn(), 8, (t) => mk({ t, xf: 0.5, clip: true }));
  const shown = out.filter(Boolean);
  assert.ok(shown.length > 0);
  assert.equal(shown[0].id, 'clip');
  assert.ok(out.every((x) => !x || x.id === 'clip' || x.id === 'bass-clash'));
});
test('tip clears when the player fixes it, and the same tip does not come straight back', () => {
  const c = learn();
  const { out } = feedAll(c, 40, (t) => mk({ t, xf: 0.5, ch2: { fader: 0.6, eq: t < 8 ? [0.5, 0.5, 0.5] : [0.1, 0.5, 0.5] } }));
  assert.ok(ids(out).has('bass-clash'));
  assert.equal(out[out.length - 1], null);
  const later = out.slice(out.findIndex((x, i) => i > 40 && !x)).filter(Boolean);
  assert.equal(later.length, 0);
});
test('cooldown: after the player dismisses a tip the same rule stays quiet for 2 minutes, even if the cause remains', () => {
  const c = learn();
  const bad = (t) => mk({ t, xf: 0.5 });
  let t = 0, tip = null;
  for (; t < 10; t += 0.25) tip = c.feed(bad(t)) || tip;
  assert.equal(tip.id, 'bass-clash');
  c.dismiss();
  assert.equal(c.feed(bad(t)), null);
  const seen = [];
  for (t += 0.25; t < 100; t += 0.25) seen.push(c.feed(bad(t)));
  assert.equal(seen.filter(Boolean).length, 0);
  for (; t < 160; t += 0.25) seen.push(c.feed(bad(t)));
  assert.ok(seen.filter(Boolean).some((x) => x.id === 'bass-clash'), 'comes back after cooldown');
});
test('a tip names a control id and says what to do', () => {
  for (const r of RULES) assert.ok(r.tip && typeof r.hold === 'number');
  const { out } = feedAll(learn(), 6, (t) => mk({ t, xf: 0.5 }));
  const tip = out.find(Boolean);
  assert.ok(tip.ctl.length >= 1 && /^[a-z0-9_]+$/.test(tip.ctl[0]));
  assert.ok(tip.text.length > 20 && tip.text.length < 160);
});

test('PROFESSIONAL mode: the coach is fully off, even when switched on before', () => {
  const store = mem();
  const c = createCoach({ store, mode: 'learn', simple: true });
  c.setEnabled(true);
  c.setMode('pro');
  assert.equal(c.active, false);
  assert.equal(c.available, false);
  const { out } = feedAll(c, 20, (t) => mk({ t, xf: 0.5, clip: true }));
  assert.equal(ids(out).size, 0);
  c.setEnabled(true);
  assert.equal(c.active, false, 'enabling in PRO does nothing');
  c.setMode('learn');
  assert.equal(c.active, true);
});
test('default: on in LEARN beginner (simple) mode, off in the full console, the choice is remembered', () => {
  assert.equal(createCoach({ store: mem(), mode: 'learn', simple: true }).active, true);
  assert.equal(createCoach({ store: mem(), mode: 'learn', simple: false }).active, false);
  const store = mem();
  const c = createCoach({ store, mode: 'learn', simple: false });
  c.setEnabled(true);
  assert.equal(createCoach({ store, mode: 'learn', simple: false }).active, true);
  c.setEnabled(false);
  assert.equal(createCoach({ store, mode: 'learn', simple: true }).active, false, 'explicit off beats the default');
});
test('off means no tips', () => {
  const c = learn(); c.setEnabled(false);
  assert.equal(ids(feedAll(c, 20, (t) => mk({ t, xf: 0.5, clip: true })).out).size, 0);
});

test('no coach tip uses jargon like "clog the low end"', () => {
  const src = RULES.map((r) => String(r.tip)).join('\n');
  assert.doesNotMatch(src, /clog/i);
});
