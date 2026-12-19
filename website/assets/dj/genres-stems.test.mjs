// Stems: the genre engines render drums / bass / melody / fx separately and they add back up to the mix.
import test from 'node:test';
import assert from 'node:assert/strict';
import { renderTrackData, STEM_NAMES, quantiseStems } from './genres-core.js';

const SECTIONS = [['intro', 4], ['main', 8]];
const SR = 44100;
const rms = (a, s, e) => { let x = 0; for (let i = s; i < e; i++) x += a[i] * a[i]; return Math.sqrt(x / Math.max(1, e - s)); };
// one-pole low-pass energy share (below ~300 Hz)
function lowShare(a) { let y = 0, lo = 0, all = 0; const k = 1 - Math.exp(-2 * Math.PI * 300 / SR); for (let i = 0; i < a.length; i++) { y += (a[i] - y) * k; lo += y * y; all += a[i] * a[i]; } return lo / Math.max(all, 1e-12); }

for (const genre of ['groove', 'industrial']) {
  test(`${genre}: stems are off by default and four named stems when asked`, () => {
    assert.deepEqual(STEM_NAMES, ['drums', 'bass', 'melody', 'fx']);
    assert.equal(renderTrackData(genre, 1, { sections: SECTIONS }).stems, undefined);
    const t = renderTrackData(genre, 1, { sections: SECTIONS, stems: true });
    assert.deepEqual(Object.keys(t.stems), STEM_NAMES);
    for (const n of STEM_NAMES) { assert.equal(t.stems[n].left.length, t.left.length); assert.equal(t.stems[n].right.length, t.left.length); }
  });

  test(`${genre}: the four stems add back up to the finished mix`, () => {
    const t = renderTrackData(genre, 1, { sections: SECTIONS, stems: true });
    let worst = 0, peak = 0;
    for (let i = 0; i < t.left.length; i++) {
      let l = 0, r = 0; for (const n of STEM_NAMES) { l += t.stems[n].left[i]; r += t.stems[n].right[i]; }
      worst = Math.max(worst, Math.abs(l - t.left[i]), Math.abs(r - t.right[i])); peak = Math.max(peak, Math.abs(t.left[i]));
    }
    assert.ok(worst < 0.003, `stems vs mix worst error ${worst.toFixed(5)} (peak ${peak.toFixed(2)})`);
  });

  test(`${genre}: each stem holds what its name says`, () => {
    const t = renderTrackData(genre, 1, { sections: SECTIONS, stems: true }), S = t.stems;
    assert.ok(lowShare(S.bass.left) > 0.7, 'bass stem is low');
    assert.ok(rms(S.drums.left, 0, S.drums.left.length) > 0.02, 'drums stem has level');
    assert.ok(rms(S.melody.left, 0, S.melody.left.length) > 0.002, 'melody stem has level');
    // muting the drums stem takes the kick out of the mix: the first 40 ms after each kick lose most of their sub-bass energy
    const lp = (x) => { const o = new Float32Array(x.length); let y = 0; const k = 1 - Math.exp(-2 * Math.PI * 150 / SR); for (let i = 0; i < x.length; i++) { y += (x[i] - y) * k; o[i] = y; } return o; };
    const noDrums = new Float32Array(t.left.length); for (let i = 0; i < noDrums.length; i++) noDrums[i] = t.left[i] - S.drums.left[i];
    const A = lp(t.left), B = lp(noDrums), beat = Math.round(60 / t.bpm * SR); let withKick = 0, without = 0;
    for (let b = 20; b < 44; b++) { withKick += rms(A, b * beat, b * beat + 1800); without += rms(B, b * beat, b * beat + 1800); }
    assert.ok(without < 0.6 * withKick, `kick-band energy with ${withKick.toFixed(2)} vs drums muted ${without.toFixed(2)}`);
    assert.ok(rms(S.drums.left, 0, S.drums.left.length) > rms(S.melody.left, 0, S.melody.left.length), 'drums stem is the loud one');
  });
}

test('16-bit stems (what the deck stores) still add up to the mix', () => {
  const t = renderTrackData('dark', 1, { sections: SECTIONS, stems: true }), q = quantiseStems(t.stems);
  assert.ok(q.bass.left instanceof Int16Array && q.drums.right instanceof Int16Array);
  let worst = 0;
  for (let i = 0; i < t.left.length; i += 3) { let l = 0; for (const n of STEM_NAMES) l += q[n].left[i] / 32768; worst = Math.max(worst, Math.abs(l - t.left[i])); }
  assert.ok(worst < 0.004, `int16 sum error ${worst}`);
});
