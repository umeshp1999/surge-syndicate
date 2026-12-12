// Independent tempo detector for the SURGE DJ (DOM-free ES module, works in node, worker and page).
// Looks only at audio: kick-band (<160 Hz) energy envelope, then the Fourier magnitude of that
// envelope at the beat frequency over a fine BPM grid. It never sees the engine's declared BPM.
export function detectBpm(mono, sr, opts = {}) {
  const min = opts.min ?? 100, max = opts.max ?? 180;
  const block = Math.max(1, Math.round(sr / 500)); // ~500 Hz envelope
  const envRate = sr / block;
  const n = Math.floor(mono.length / block);
  const env = new Float64Array(n);
  // 2-pole state variable low-pass at 160 Hz
  const g = Math.tan(Math.PI * 160 / sr), k = Math.SQRT2, a1 = 1 / (1 + g * (g + k)), a2 = g * a1, a3 = g * a2;
  let ic1 = 0, ic2 = 0, acc = 0, bi = 0, ei = 0;
  for (let i = 0; i < n * block; i++) {
    const v3 = mono[i] - ic2, v1 = a1 * ic1 + a2 * v3, v2 = ic2 + a2 * ic1 + a3 * v3;
    ic1 = 2 * v1 - ic1; ic2 = 2 * v2 - ic2;
    acc += v2 * v2;
    if (++bi === block) { env[ei++] = Math.sqrt(acc / block); acc = 0; bi = 0; }
  }
  let mean = 0; for (let i = 0; i < n; i++) mean += env[i]; mean /= n;
  // onset-ish: positive rise of the envelope, so held bass notes do not count as beats
  const on = new Float64Array(n);
  for (let i = 1; i < n; i++) on[i] = Math.max(0, env[i] - env[i - 1]);
  let om = 0; for (let i = 0; i < n; i++) om += on[i]; om /= n;
  for (let i = 0; i < n; i++) on[i] -= om;

  const score = (bpm) => {
    const w = 2 * Math.PI * (bpm / 60) / envRate;
    const cr = Math.cos(w), ci = Math.sin(w);
    let re = 1, im = 0, sr_ = 0, si = 0;
    for (let i = 0; i < n; i++) {
      sr_ += on[i] * re; si += on[i] * im;
      const nr = re * cr - im * ci; im = re * ci + im * cr; re = nr;
      if ((i & 4095) === 4095) { const m = Math.hypot(re, im); re /= m; im /= m; }
    }
    return Math.hypot(sr_, si);
  };
  let best = min, bs = -1;
  for (let b = min; b <= max; b += 0.1) { const s = score(b); if (s > bs) { bs = s; best = b; } }
  let b2 = best, s2 = bs;
  for (let b = best - 0.1; b <= best + 0.1; b += 0.005) { const s = score(b); if (s > s2) { s2 = s; b2 = b; } }
  return { bpm: Math.round(b2 * 1000) / 1000, strength: s2 };
}
