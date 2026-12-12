// node --test website/assets/dj/genres-core.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  GENRES, SAMPLE_RATE, hashSeed, makeRng, camelotFor, trackName,
  measureLufs, limitInPlace, renderTrackData,
} from './genres-core.js';
import { detectBpm } from './bpm-detect.js';

const SR = SAMPLE_RATE;

test('prng: same seed same stream, different seed different stream', () => {
  const a = makeRng(hashSeed('groove:1')), b = makeRng(hashSeed('groove:1')), c = makeRng(hashSeed('groove:2'));
  const sa = [a(), a(), a()], sb = [b(), b(), b()], sc = [c(), c(), c()];
  assert.deepEqual(sa, sb);
  assert.notDeepEqual(sa, sc);
  assert.ok(sa.every(v => v >= 0 && v < 1));
});

test('camelot: F minor = 4A, A minor = 8A, C# minor = 12A', () => {
  assert.equal(camelotFor(5), '4A');
  assert.equal(camelotFor(9), '8A');
  assert.equal(camelotFor(1), '12A');
});

test('trackName: deterministic, brand voice (uppercase), differs per seed', () => {
  const n1 = trackName('dark', 1), n2 = trackName('dark', 1), n3 = trackName('dark', 2);
  assert.equal(n1, n2);
  assert.notEqual(n1, n3);
  assert.equal(n1, n1.toUpperCase());
  assert.ok(n1.length >= 6 && n1.length <= 40);
});

// BS.1770 reference: 0 dBFS 997 Hz sine in ONE channel = -3.01 LUFS, in both = 0.0; 0.1 amplitude = -20 dB -> -20.0
test('loudness: stereo 997 Hz sine at 0.1 amplitude measures -20.0 LUFS (BS.1770)', () => {
  const n = SR * 6, L = new Float32Array(n), R = new Float32Array(n);
  for (let i = 0; i < n; i++) L[i] = R[i] = 0.1 * Math.sin(2 * Math.PI * 997 * i / SR);
  const lufs = measureLufs(L, R, SR);
  assert.ok(Math.abs(lufs - (-20.0)) < 0.1, 'got ' + lufs);
});

test('limiter: output never exceeds ceiling, quiet audio passes unchanged', () => {
  const n = SR, L = new Float32Array(n), R = new Float32Array(n);
  for (let i = 0; i < n; i++) { L[i] = 1.8 * Math.sin(i * 0.05); R[i] = 0.5 * Math.sin(i * 0.031); }
  limitInPlace(L, R, 0.9, SR);
  let pk = 0; for (let i = 0; i < n; i++) pk = Math.max(pk, Math.abs(L[i]), Math.abs(R[i]));
  assert.ok(pk <= 0.9 + 1e-6, 'peak ' + pk);
  const q = new Float32Array(n).fill(0.1), q2 = new Float32Array(n).fill(0.1);
  limitInPlace(q, q2, 0.9, SR);
  assert.ok(Math.abs(q[1000] - 0.1) < 1e-6);
});

test('bpm detector: finds 133.3 BPM on a synthetic kick train within 0.1', () => {
  const bpm = 133.3, n = SR * 40, x = new Float32Array(n), beat = 60 / bpm * SR;
  for (let b = 0; b * beat < n - 8000; b++) {
    const p = Math.round(b * beat);
    for (let i = 0; i < 6000; i++) x[p + i] += Math.sin(2 * Math.PI * 55 * i / SR) * Math.exp(-i / 1500);
  }
  const r = detectBpm(x, SR, { min: 120, max: 160 });
  assert.ok(Math.abs(r.bpm - bpm) < 0.1, 'detected ' + r.bpm);
});

test('GENRES lists the five engines', () => {
  assert.deepEqual([...GENRES].sort(), ['dark', 'groove', 'hard', 'industrial', 'psy']);
});

// quick structure keeps unit tests fast; full 120-bar structure is rendered by the proof script
const QUICK = [['intro', 8], ['build', 4], ['main', 8], ['break', 4], ['main', 8], ['outro', 8]];
const RANGES = { groove: [128, 132], hard: [145, 155], psy: [138, 142], industrial: [135, 140], dark: [128, 134] };

for (const g of GENRES) {
  test(`render ${g}: bpm in range, length = sections, no clipping, beatgrid + key + peaks`, () => {
    const t = renderTrackData(g, 1, { sections: QUICK });
    const [lo, hi] = RANGES[g];
    assert.ok(t.bpm >= lo && t.bpm <= hi, 'bpm ' + t.bpm);
    const bars = QUICK.reduce((s, x) => s + x[1], 0);
    assert.equal(t.left.length, t.right.length);
    assert.ok(Math.abs(t.left.length - Math.round(bars * 4 * 60 / t.bpm * SR)) <= 1);
    let pk = 0; for (let i = 0; i < t.left.length; i++) pk = Math.max(pk, Math.abs(t.left[i]), Math.abs(t.right[i]));
    assert.ok(20 * Math.log10(pk) < -0.3, 'peak dBFS ' + 20 * Math.log10(pk));
    assert.ok(pk > 0.3, 'not silent');
    assert.ok(/^[A-G]#? minor$/.test(t.key.name), t.key.name);
    assert.match(t.key.camelot, /^\d+A$/);
    assert.equal(t.beatgrid.offset, 0);
    assert.equal(t.beatgrid.beats.length, bars * 4);
    assert.equal(t.beatgrid.sections.length, QUICK.length);
    assert.ok(t.waveformPeaks.max.length > 100 && t.waveformPeaks.max.length === t.waveformPeaks.min.length);
    assert.ok(Math.abs(t.lufs - (-10)) < 1.5, 'lufs ' + t.lufs);
    assert.ok(t.name.length > 0);
  });
}

test('render is deterministic per seed and varies across seeds', () => {
  const a = renderTrackData('psy', 7, { sections: [['intro', 4], ['main', 4]] });
  const b = renderTrackData('psy', 7, { sections: [['intro', 4], ['main', 4]] });
  const c = renderTrackData('psy', 8, { sections: [['intro', 4], ['main', 4]] });
  assert.equal(a.name, b.name);
  assert.deepEqual(a.left.subarray(0, 5000), b.left.subarray(0, 5000));
  assert.notEqual(a.name, c.name);
  let diff = 0; for (let i = 0; i < 20000; i++) diff += Math.abs(a.left[i + 20000] - c.left[i + 20000]);
  assert.ok(diff > 1, 'seeds should change the audio');
});

test('detected BPM on a rendered quick track is within 0.5 of declared (all genres)', () => {
  for (const g of GENRES) {
    const t = renderTrackData(g, 3, { sections: QUICK });
    const mono = new Float32Array(t.left.length);
    for (let i = 0; i < mono.length; i++) mono[i] = (t.left[i] + t.right[i]) * 0.5;
    const r = detectBpm(mono, SR, { min: 120, max: 160 });
    assert.ok(Math.abs(r.bpm - t.bpm) <= 0.5, `${g}: declared ${t.bpm} detected ${r.bpm}`);
  }
});
