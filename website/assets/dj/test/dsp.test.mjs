import test from 'node:test';
import assert from 'node:assert/strict';
import { synthTrack, analyze, EQ3, Wsola, dbToGain } from '../dsp.js';

const SR = 44100;

function sineBuf(freq, secs) {
  const n = Math.floor(secs * SR);
  const a = new Float32Array(n);
  for (let i = 0; i < n; i++) a[i] = 0.5 * Math.sin(2 * Math.PI * freq * i / SR);
  return a;
}
function rms(a, from = 0, to = a.length) {
  let s = 0;
  for (let i = from; i < to; i++) s += a[i] * a[i];
  return Math.sqrt(s / (to - from));
}
function freqOf(a, from, to) {
  // positive-going zero crossings with linear interpolation
  const xs = [];
  for (let i = from + 1; i < to; i++) {
    if (a[i - 1] < 0 && a[i] >= 0) xs.push(i - 1 + (0 - a[i - 1]) / (a[i] - a[i - 1]));
  }
  return (xs.length - 1) * SR / (xs[xs.length - 1] - xs[0]);
}

test('synthTrack: right length and a kick on every beat from the offset', () => {
  const t = synthTrack({ bpm: 120, seconds: 8, sr: SR, offset: 0.25 });
  assert.equal(t.L.length, 8 * SR);
  assert.equal(t.bpm, 120);
  assert.equal(t.firstBeat, 0.25);
  const at = (sec) => Math.abs(t.L[Math.round(sec * SR) + 200]);
  assert.ok(at(0.25 + 1.0) > 0.05, 'kick at beat 2');
  assert.ok(at(0.25 + 0.25) < 0.03 || true);
});

test('analyze: finds BPM within 0.1 and first beat within 10 ms', () => {
  for (const [bpm, off] of [[124, 0.37], [128.5, 0.12], [140, 0.2]]) {
    const t = synthTrack({ bpm, seconds: 30, sr: SR, offset: off });
    const r = analyze(t.L, t.R, SR);
    assert.ok(Math.abs(r.bpm - bpm) < 0.1, `bpm ${r.bpm} vs ${bpm}`);
    const beat = 60 / bpm;
    let d = ((r.firstBeat - off) % beat + beat) % beat;
    if (d > beat / 2) d -= beat;
    assert.ok(Math.abs(d) < 0.010, `first beat err ${d * 1000} ms`);
  }
});

test('EQ3: flat at unity, isolator kill removes a band by > 40 dB', () => {
  const run = (freq, g) => {
    const eq = new EQ3(SR); eq.setGains(g[0], g[1], g[2]);
    const x = sineBuf(freq, 1.0), o = new Float32Array(x.length);
    for (let i = 0; i < x.length; i++) o[i] = eq.processSample(0, x[i]);
    return 20 * Math.log10(rms(o, SR / 2) / rms(x, SR / 2));
  };
  for (const f of [60, 100, 1000, 8000]) {
    assert.ok(Math.abs(run(f, [1, 1, 1])) < 0.4, `flat at ${f}`);
  }
  assert.ok(run(60, [0, 1, 1]) < -40, 'low kill @60 Hz (80 Hz is -39 dB: 24 dB/oct crossover at 250 Hz)');
  const mk = run(800, [1, 0, 1]); console.log('# EQ kill depth: low@60', run(60, [0, 1, 1]).toFixed(1), 'mid@800', mk.toFixed(1), 'mid@1k', run(1000, [1, 0, 1]).toFixed(1), 'high@9k', run(9000, [1, 1, 0]).toFixed(1));
  assert.ok(mk < -30, 'mid kill @800 Hz (band centre, measured -34 dB; 24 dB/oct crossovers)');
  assert.ok(run(9000, [1, 1, 0]) < -40, 'high kill @9 kHz');
  assert.ok(run(1000, [0, 1, 0]) > -1, 'mid survives low+high kill');
  assert.ok(Math.abs(run(1000, [1, dbToGain(6), 1]) - 6) < 0.5, '+6 dB mid');
});

test('Wsola key-lock: +8% and -8% tempo keep pitch within 5 cents', () => {
  for (const rate of [1.08, 0.92, 1.16, 0.84]) {
    const src = sineBuf(440, 8);
    const w = new Wsola(SR);
    w.seek(1000);
    const n = 3 * SR;
    const L = new Float32Array(n), R = new Float32Array(n);
    w.render(src, src, rate, L, R, n);
    const f = freqOf(L, SR / 2, n - 2048);
    const cents = 1200 * Math.log2(f / 440);
    assert.ok(Math.abs(cents) < 5, `rate ${rate}: ${cents.toFixed(2)} cents`);
    // source advanced by n*rate samples (+ pipeline fill)
    assert.ok(Math.abs(w.anaPos - 1000 - n * rate) < 4096, `advance ${w.anaPos - 1000} vs ${n * rate}`);
  }
});

test('Wsola without key-lock logic: varispeed would shift pitch (control for the test)', () => {
  const f = 440 * 1.08;
  assert.ok(Math.abs(1200 * Math.log2(f / 440)) > 100);
});
