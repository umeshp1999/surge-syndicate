// Key detection from audio alone (chroma + Krumhansl-Schmuckler). Fixtures are synthesised chords with harmonics.
import test from 'node:test';
import assert from 'node:assert/strict';
import { detectKey } from './key-detect.js';

const SR = 22050;
const hz = (midi) => 440 * 2 ** ((midi - 69) / 12);
/** progression: list of chords (midi note lists), each held `beat` seconds, 3 harmonics per note. */
function render(chords, seconds = 24, beat = 0.5) {
  const out = new Float32Array(SR * seconds);
  for (let i = 0; i < out.length; i++) {
    const t = i / SR, chord = chords[Math.floor(t / beat) % chords.length];
    let s = 0;
    for (const n of chord) for (let h = 1; h <= 3; h++) s += Math.sin(2 * Math.PI * hz(n) * h * t) / h;
    out[i] = s * 0.1;
  }
  return out;
}
const triad = (root, minor) => [root, root + (minor ? 3 : 4), root + 7];

test('A minor progression (Am, Dm, Am, E) reads as A minor = 8A', () => {
  const k = detectKey(render([triad(57, true), triad(50, true), triad(57, true), [52, 56, 59]]), SR);
  assert.equal(k.name, 'A minor');
  assert.equal(k.camelot, '8A');
});

test('C major progression (C, F, C, G) reads as C major = 8B', () => {
  const k = detectKey(render([triad(48, false), triad(53, false), triad(48, false), triad(55, false)]), SR);
  assert.equal(k.name, 'C major');
  assert.equal(k.camelot, '8B');
});

test('F# minor transposes correctly (11A) and reports a confidence', () => {
  const r = 54; // F#3: F#m, Bm (iv), F#m, C# major (V)
  const k = detectKey(render([triad(r, true), triad(r + 5, true), triad(r, true), triad(r + 7, false)]), SR);
  assert.equal(k.name, 'F# minor');
  assert.equal(k.camelot, '11A');
  assert.ok(k.confidence > 0.5 && k.confidence <= 1, `confidence ${k.confidence}`);
});

test('silence has no key and says so', () => {
  const k = detectKey(new Float32Array(SR * 5), SR);
  assert.equal(k, null);
});

test('progress is reported and cancel stops early', () => {
  const x = render([triad(57, true)], 30);
  const seen = []; detectKey(x, SR, { onProgress: (f) => seen.push(f) });
  assert.ok(seen.length > 3 && seen.at(-1) <= 1 && seen.every((f, i) => i === 0 || f >= seen[i - 1]));
  let calls = 0;
  assert.throws(() => detectKey(x, SR, { shouldCancel: () => ++calls > 2 }), /cancel/i);
});
