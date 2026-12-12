import test from 'node:test';
import assert from 'node:assert/strict';
import { Core } from '../core.js';
import { synthTrack } from '../dsp.js';

const SR = 44100;
const mk = () => new Core({ sr: SR });
function rampTrack(secs = 40, bpm = 120, firstBeat = 0) {
  const n = secs * SR, L = new Float32Array(n);
  for (let i = 0; i < n; i++) L[i] = i / n;
  return { name: 'ramp', bpm, firstBeat, sr: SR, L, R: L.slice() };
}
function toneTrack(freq, secs = 30, bpm = 120) {
  const n = secs * SR, L = new Float32Array(n);
  for (let i = 0; i < n; i++) L[i] = 0.5 * Math.sin(2 * Math.PI * freq * i / SR);
  return { name: 'tone', bpm, firstBeat: 0, sr: SR, L, R: L.slice() };
}
function freqOf(a, from, to) {
  const xs = [];
  for (let i = from + 1; i < to; i++) if (a[i - 1] < 0 && a[i] >= 0) xs.push(i - 1 + (0 - a[i - 1]) / (a[i] - a[i - 1]));
  return (xs.length - 1) * SR / (xs[xs.length - 1] - xs[0]);
}
const phaseOf = (d) => { const t = d.track; const bl = 60 / t.bpm * t.sr; const b = (d.pos - t.firstBeat * t.sr) / bl; return b - Math.floor(b); };

test('cue: paused CUE sets the point at the playhead; playing CUE returns to it exactly and pauses', () => {
  const c = mk(); c.loadTrack(1, rampTrack()); const d = c.d(1);
  c.press('d1.play'); c.render(SR); c.press('d1.play'); // pause after ~1 s (vinyl brake ramps)
  c.render(SR);
  const at = Math.round(d.pos);
  c.press('d1.cue'); c.release('d1.cue');
  assert.equal(Math.round(d.cue), at);
  c.press('d1.play'); c.render(SR / 2);
  assert.ok(d.pos > at + SR / 4);
  c.press('d1.cue'); c.release('d1.cue');
  assert.equal(Math.round(d.pos), at, 'returns to the cue sample');
  assert.equal(d.playing, false);
});

test('hot cue: first audible sample after trigger is the cue sample (sample accurate, key-lock off)', () => {
  const c = mk(); c.loadTrack(1, rampTrack()); const d = c.d(1);
  c.set('d1.master_tempo', 0);
  d.pos = 5 * SR + 123; c.press('d1.pad1'); c.release('d1.pad1'); // set hot cue A at the playhead (paused)
  assert.equal(Math.round(d.hotcues[0].pos), 5 * SR + 123);
  d.pos = 12 * SR; c.press('d1.pad1'); c.release('d1.pad1');
  const o = c.render(256);
  const tr = d.track;
  assert.ok(Math.abs(o.d1L[0] - tr.L[5 * SR + 123]) < 2e-6 * 3, `first sample ${o.d1L[0]} vs ${tr.L[5 * SR + 123]}`);
  assert.equal(d.playing, true);
});

test('manual loop: loop length is exactly out-in samples, 12 repeats, key-lock off', () => {
  const c = mk(); c.loadTrack(1, rampTrack()); const d = c.d(1);
  c.set('d1.master_tempo', 0);
  d.pos = 4 * SR; c.press('d1.play'); c.render(SR);
  c.press('d1.loop_in'); c.release('d1.loop_in');
  const inP = d.loop.in; c.render(Math.round(0.731 * SR));
  c.press('d1.loop_out'); c.release('d1.loop_out');
  const len = d.loop.out - d.loop.in; assert.ok(len > 0.7 * SR);
  const o = c.render(Math.round(len * 12 + 50));
  const wraps = []; for (let i = 1; i < o.d1L.length; i++) if (o.d1L[i] < o.d1L[i - 1] - 1e-4) wraps.push(i);
  assert.ok(wraps.length >= 11, 'wraps ' + wraps.length);
  for (let k = 1; k < wraps.length; k++) assert.equal(wraps[k] - wraps[k - 1], Math.round(len), 'period ' + (wraps[k] - wraps[k - 1]));
  assert.ok(inP >= 0);
});

test('beat loop pad (4 beats) keeps the right length with key-lock on (avg error < 2 samples) and off (exact)', () => {
  for (const kl of [0, 1]) {
    const c = mk(); const t = synthTrack({ bpm: 120, seconds: 60, sr: SR, offset: 0 }); c.loadTrack(1, t); const d = c.d(1);
    c.set('d1.master_tempo', kl); c.set('d1.tempo', 0);
    d.pos = 8 * SR; c.press('d1.play'); c.render(2 * SR);
    c.press('d1.pm_beatloop'); c.release('d1.pm_beatloop'); c.press('d1.pad5'); c.release('d1.pad5'); // 4 beats
    assert.ok(d.loop.on); const len = d.loop.out - d.loop.in; assert.equal(Math.round(len), 4 * 0.5 * SR);
    // the playhead stays inside [in,out) and wraps average once per loop length
    const seconds = 12, n = seconds * SR; let wraps = 0, last = d.pos;
    for (let i = 0; i < n / 128; i++) { const ob = c.render(128); for (let j = 0; j < 128; j += 9) assert.ok(Number.isFinite(ob.L[j]) && Number.isFinite(ob.d1L[j]), 'NaN in output at loop wrap (fractional loop points)'); const p = d.pos; if (p < last - len / 2) wraps++; last = p; assert.ok(p >= d.loop.in - 4096 && p <= d.loop.out + 4096); }
    assert.ok(Math.abs(wraps - seconds / 2) <= 1, `wraps ${wraps} kl=${kl}`);
  }
});

test('key-lock: +6% tempo keeps pitch within 5 cents through the whole engine; key-lock off shifts it', () => {
  for (const [kl, expectShift] of [[1, false], [0, true]]) {
    const c = mk(); c.loadTrack(1, toneTrack(440)); const d = c.d(1);
    c.set('d1.master_tempo', kl); c.set('d1.tempo', 1); // +6 % (range 6)
    assert.ok(Math.abs(d.ratio() - 1.06) < 1e-3, 'ratio ' + d.ratio());
    c.press('d1.play'); c.render(SR); const o = c.render(3 * SR);
    const cents = 1200 * Math.log2(freqOf(o.d1L, 4096, o.d1L.length - 4096) / 440);
    if (expectShift) assert.ok(Math.abs(cents - 101) < 3, 'varispeed ' + cents); else assert.ok(Math.abs(cents) < 5, 'keylock ' + cents.toFixed(2));
  }
});

test('beat sync: different BPMs lock; phase error stays < 2 ms over 64 bars (key-lock on and off)', () => {
  for (const kl of [1, 0]) {
    const c = mk();
    c.loadTrack(1, synthTrack({ bpm: 128, seconds: 150, sr: SR, offset: 0.3, name: 'A' }));
    c.loadTrack(2, synthTrack({ bpm: 124, seconds: 150, sr: SR, offset: 0.11, name: 'B' }));
    c.set('d1.master_tempo', kl); c.set('d2.master_tempo', kl);
    c.d(1).pos = 2 * SR; c.d(2).pos = 9 * SR + 5000;
    c.press('d1.play'); c.render(SR); c.press('d2.play'); c.press('d2.sync'); c.release('d2.sync');
    assert.equal(c.d(2).sync, true); assert.equal(c.masterDeck.n, 1);
    const bar = 4 * 60 / 128, total = 64 * bar; // 120 s
    const warm = 6; let worst = 0, t = 0;
    while (t < total + warm) { c.render(128); t += 128 / SR; if (t > warm) { let e = phaseOf(c.d(1)) - phaseOf(c.d(2)); e -= Math.round(e); worst = Math.max(worst, Math.abs(e) * 60 / 128 * 1000); } }
    console.log(`# sync kl=${kl}: worst position-domain beat-phase error over ${total}s = ${worst.toFixed(4)} ms`);
    assert.ok(worst < 2, `kl=${kl} worst phase error ${worst.toFixed(3)} ms`);
    // audio domain: kick onsets of both decks in the next 4 s must coincide (key-lock adds WSOLA grain jitter, so report both)
    const o = c.render(4 * SR), onsets = (a) => { const r = []; let last = -1e9; for (let i = 1; i < a.length; i++) if (Math.abs(a[i]) > 0.25 && Math.abs(a[i - 1]) <= 0.25 && i - last > 0.2 * SR) { r.push(i); last = i; } return r; };
    const a1 = onsets(o.d1L), a2 = onsets(o.d2L); let aw = 0; for (const x of a1) { const m = Math.min(...a2.map((y) => Math.abs(y - x))); aw = Math.max(aw, m); }
    console.log(`# sync kl=${kl}: audio-domain worst kick offset ${(aw / SR * 1000).toFixed(3)} ms over ${a1.length} kicks`);
    assert.ok(a1.length >= 6 && aw / SR * 1000 < (kl ? 8 : 2), `audio kick offset ${(aw / SR * 1000).toFixed(2)} ms`);
    assert.ok(Math.abs(c.d(2).bpmNow() - 128) < 0.05, 'bpm ' + c.d(2).bpmNow());
  }
});

test('mixer: EQ kill, channel fader, crossfader curves and cue bus', () => {
  const c = mk(); c.loadTrack(1, toneTrack(1000)); c.set('d1.master_tempo', 0);
  c.press('d1.play'); c.render(SR / 4);
  const rms = (a) => { let s = 0; for (const x of a) s += x * x; return Math.sqrt(s / a.length); };
  let base = rms(c.render(SR / 2).L);
  assert.ok(base > 0.05);
  c.set('mix.ch1.fader', 0); c.render(SR / 4); assert.ok(rms(c.render(SR / 2).L) < 1e-4, 'fader 0 = silence');
  c.set('mix.ch1.fader', 1); c.set('mix.crossfader', 1); // all the way to deck 2
  c.render(SR / 4); assert.ok(rms(c.render(SR / 2).L) < 1e-3, 'xfader hard to B mutes ch1');
  c.set('mix.xf_curve', 0); c.render(SR / 4); assert.ok(rms(c.render(SR / 2).L) > 0.05, 'THRU bypasses crossfader');
  c.set('mix.xf_curve', 1); c.set('mix.crossfader', 0.5);
  c.set('mix.ch1.cue', 1); c.set('mix.ch1.fader', 0); c.render(SR / 4);
  const o = c.render(SR / 2); assert.ok(rms(o.cueL) > 0.05 && rms(o.L) < 1e-3, 'cue is pre-fader');
});

test('key-lock + loop: fractional loop points (tempo != 1, odd BPM) never produce NaN/Infinity and stay audible', () => {
  const c = mk(); c.loadTrack(1, synthTrack({ bpm: 127.3, seconds: 60, sr: SR, offset: 0.173 })); const d = c.d(1);
  c.set('d1.master_tempo', 1); c.set('d1.tempo', 0.37); d.pos = 8 * SR + 0.5; c.press('d1.play'); c.render(2 * SR);
  c.press('d1.pm_beatloop'); c.release('d1.pm_beatloop'); c.press('d1.pad3'); c.release('d1.pad3'); assert.ok(d.loop.on);
  let peak = 0; for (let i = 0; i < 40; i++) { const o = c.render(SR / 4); for (let j = 0; j < o.L.length; j++) { assert.ok(Number.isFinite(o.L[j]) && Number.isFinite(o.R[j]), `non-finite sample at block ${i}`); peak = Math.max(peak, Math.abs(o.L[j])); } }
  assert.ok(peak > 0.1, 'audible ' + peak);
});
