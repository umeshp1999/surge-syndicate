// Mic / line input: error wording, the engine controls a panel setting maps to, level meter, feedback (howl) watch.
import test from 'node:test';
import assert from 'node:assert/strict';
import { micErrorMessage, micControls, peakDb, FeedbackWatch, DEFAULT_MIC } from './mic-core.js';

test('every way getUserMedia can fail gets a plain instruction', () => {
  const m = (name) => micErrorMessage({ name });
  assert.match(m('NotAllowedError'), /blocked.*address bar|allow/i);
  assert.match(m('NotFoundError'), /no .*input/i);
  assert.match(m('NotReadableError'), /another app/i);
  assert.match(m('OverconstrainedError'), /pick another/i);
  assert.match(m('NotSupportedError'), /https|localhost|this browser/i);
  assert.match(micErrorMessage(undefined), /could not open/i);
  assert.match(micErrorMessage(new Error('weird')), /could not open/i);
});

test('a muted mic sends mic.mode 0 whatever else is set; talk-over is mode 2, plain is mode 1', () => {
  const get = (s, id) => micControls({ ...DEFAULT_MIC, ...s }).find(([i]) => i === id)[1];
  assert.equal(get({ muted: true, talkover: true }, 'mic.mode'), 0);
  assert.equal(get({ muted: false, talkover: false }, 'mic.mode'), 1);
  assert.equal(get({ muted: false, talkover: true }, 'mic.mode'), 2);
});

test('level, EQ and echo map to the console controls the worklet already has', () => {
  const c = Object.fromEntries(micControls({ ...DEFAULT_MIC, muted: false, level: 0.6, hi: 0.8, lo: 0.2, echo: true }));
  assert.equal(c['mic.level1'], 0.6); assert.equal(c['mic.level2'], 0.6);
  assert.equal(c['mic.eq_hi'], 0.8); assert.equal(c['mic.eq_low'], 0.2);
  assert.equal(c['bfx.channel'], 5);          // BEAT FX on the MIC channel
  assert.equal(c['bfx.onoff'], 1);
  assert.equal(Object.fromEntries(micControls({ ...DEFAULT_MIC, echo: false }))['bfx.onoff'], 0);
});

test('the default is muted, level mid, nothing on', () => {
  assert.equal(DEFAULT_MIC.muted, true); assert.equal(DEFAULT_MIC.echo, false); assert.equal(DEFAULT_MIC.talkover, false);
  assert.ok(DEFAULT_MIC.level <= 0.5);
});

test('peakDb of a half-scale sine is about -6 dB, silence is -Infinity', () => {
  const x = Float32Array.from({ length: 1024 }, (_, i) => 0.5 * Math.sin(i / 5));
  assert.ok(Math.abs(peakDb(x) + 6.02) < 0.2);
  assert.equal(peakDb(new Float32Array(64)), -Infinity);
});

const spec = (n, floor, peaks = {}) => { const a = new Uint8Array(n).fill(floor); for (const [b, v] of Object.entries(peaks)) a[b] = v; return a; };

test('a tone that stays in one bin and sits far above its neighbours for a while is flagged as feedback', () => {
  const w = new FeedbackWatch({ frames: 8 });
  let hit = false;
  for (let i = 0; i < 12; i++) hit = w.push(spec(512, 20, { 100: 240 })) || hit;
  assert.equal(hit, true);
  assert.ok(w.frequencyBin >= 99 && w.frequencyBin <= 101);
});

test('music and speech (moving peaks, or broad energy) are not flagged', () => {
  const w = new FeedbackWatch({ frames: 8 });
  let hit = false;
  for (let i = 0; i < 40; i++) hit = w.push(spec(512, 20, { [60 + (i * 7) % 200]: 240 })) || hit;       // moving peak
  for (let i = 0; i < 40; i++) hit = w.push(spec(512, 150, { 100: 200 })) || hit;                      // broad loud noise
  for (let i = 0; i < 40; i++) hit = w.push(spec(512, 5, { 100: 60 })) || hit;                          // quiet tone
  assert.equal(hit, false);
});

test('a short beep is not feedback; reset clears the count', () => {
  const w = new FeedbackWatch({ frames: 8 });
  for (let i = 0; i < 5; i++) assert.equal(w.push(spec(512, 20, { 100: 240 })), false);
  w.reset();
  for (let i = 0; i < 5; i++) assert.equal(w.push(spec(512, 20, { 100: 240 })), false);
});
