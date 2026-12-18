// SURGE DJ library analysis of ONE decoded track (DOM-free: node tests, the scan worker, the page).
// tempo (kick-band Fourier, bpm-detect.js) + first beat (dsp.js) + key (key-detect.js) + a 600-bucket waveform.
import { detectBpm } from './bpm-detect.js';
import { analyze } from './dsp.js';
import { detectKey } from './key-detect.js';

export const PEAK_BUCKETS = 600;

/** How far a measured tempo is from the truth, and whether it is a half/double-time reading. */
export function bpmError(measured, truth) {
  if (!(measured > 0) || !(truth > 0)) return { abs: Math.abs((measured || 0) - truth), pct: 100, octave: 'miss' };
  const r = (x) => Math.round(x * 100) / 100;
  const direct = Math.abs(measured - truth);
  if (direct / truth < 0.02) return { abs: r(direct), pct: r(direct / truth * 100), octave: 'ok' };
  for (const [k, octave] of [[0.5, 'half'], [2, 'double']]) {
    const e = Math.abs(measured - truth * k);
    if (e / (truth * k) < 0.02) return { abs: r(e), pct: r(e / (truth * k) * 100), octave };
  }
  return { abs: r(direct), pct: r(direct / truth * 100), octave: 'miss' };
}

/** @returns {{bpm:number, firstBeat:number, key:object|null, seconds:number, peaks:Float32Array}} */
export function analyseAudio(L, R, sr, { onProgress, shouldCancel } = {}) {
  const tick = (f) => { if (shouldCancel?.()) throw new Error('cancelled'); onProgress?.(Math.min(1, f)); };
  tick(0);
  const peaks = new Float32Array(PEAK_BUCKETS), step = L.length / PEAK_BUCKETS;
  let top = 0;
  for (let b = 0; b < PEAK_BUCKETS; b++) {
    let m = 0; const s = Math.floor(b * step), e = Math.min(L.length, Math.floor((b + 1) * step));
    for (let i = s; i < e; i += 4) { const v = Math.max(Math.abs(L[i]), Math.abs(R[i])); if (v > m) m = v; }
    peaks[b] = m; if (m > top) top = m;
  }
  const seconds = L.length / sr;
  tick(0.1);
  if (top < 1e-4) { tick(1); return { bpm: 0, firstBeat: 0, key: null, seconds, peaks }; } // silence
  const t = detectBpm(L, sr, { min: 90, max: 180 });
  tick(0.5);
  const g = analyze(L, R, sr, t.bpm);
  tick(0.65);
  const mid = new Float32Array(L.length); for (let i = 0; i < mid.length; i++) mid[i] = 0.5 * (L[i] + R[i]);
  const key = detectKey(mid, sr, { shouldCancel, onProgress: (f) => onProgress?.(0.65 + 0.35 * f) });
  tick(1);
  return { bpm: g.bpm, firstBeat: g.firstBeat, key, seconds, peaks };
}
