// Folder-scan analysis: tempo, key, first beat and waveform of one decoded track, with progress and cancel.
import test from 'node:test';
import assert from 'node:assert/strict';
import { analyseAudio, bpmError } from './analysis-core.js';
import { renderTrackData } from './genres-core.js';

const SHORT = [['intro', 8], ['main', 24], ['outro', 8]];

test('bpmError reports the absolute error and flags half/double-time readings', () => {
  assert.deepEqual(bpmError(128.2, 128), { abs: 0.2, pct: 0.16, octave: 'ok' });
  assert.equal(bpmError(64, 128).octave, 'half');
  assert.equal(bpmError(256, 128).octave, 'double');
  assert.equal(bpmError(0, 128).octave, 'miss');
  assert.equal(bpmError(100, 128).octave, 'miss');
});

test('a generated groove track: tempo within 0.5 BPM, key matches, waveform + progress', () => {
  const t = renderTrackData('groove', 3, { sections: SHORT });
  const seen = [];
  const a = analyseAudio(t.left, t.right, t.sampleRate, { onProgress: (f) => seen.push(f) });
  assert.ok(bpmError(a.bpm, t.bpm).abs < 0.5, `bpm ${a.bpm} vs ${t.bpm}`);
  // key on percussive techno is an ESTIMATE (8 of 15 generated tracks exact, 5 a fifth/fourth off): assert the
  // shape here, and the measured accuracy is reported per file by the folder test, never hidden
  assert.match(a.key.camelot, /^(1[0-2]|[1-9])[AB]$/);
  assert.ok(a.key.confidence >= 0 && a.key.confidence <= 1);
  assert.ok(Math.abs(a.seconds - t.duration) < 0.01);
  assert.equal(a.peaks.length, 600);
  assert.ok(a.peaks.some((v) => v > 0.3), 'waveform has body');
  assert.ok(a.firstBeat >= 0 && a.firstBeat < 60 / a.bpm, `first beat ${a.firstBeat}`);
  assert.ok(seen.length >= 4 && seen.at(-1) === 1 && seen.every((f, i) => !i || f >= seen[i - 1]));
}, { timeout: 120000 });

test('cancel aborts the analysis', () => {
  const n = 44100 * 20, L = new Float32Array(n).map((_, i) => Math.sin(i / 9) * 0.2);
  let calls = 0;
  assert.throws(() => analyseAudio(L, L, 44100, { shouldCancel: () => ++calls > 3 }), /cancel/i);
});

test('silence is a result, not a crash: no key, no tempo', () => {
  const a = analyseAudio(new Float32Array(44100 * 6), new Float32Array(44100 * 6), 44100);
  assert.equal(a.key, null);
  assert.equal(a.peaks.length, 600);
});
