// SURGE DJ — DSP primitives. DOM-free ES module (runs in node tests, the AudioWorklet and the page).
// Own code, no dependencies, no third-party licences: Biquad/LR4, 3-band EQ, WSOLA time-stretcher,
// BPM/beat-grid analysis, synthetic test tracks.

export const dbToGain = (db) => Math.pow(10, db / 20);
export const gainToDb = (g) => 20 * Math.log10(Math.max(g, 1e-9));
export const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);

// ---------------------------------------------------------------- biquads
export function biquadCoefs(type, fc, q, sr, gainDb = 0) {
  const w0 = 2 * Math.PI * Math.min(fc, sr * 0.49) / sr;
  const cos = Math.cos(w0), sin = Math.sin(w0), alpha = sin / (2 * q);
  let b0, b1, b2, a0, a1, a2;
  switch (type) {
    case 'lp': b0 = (1 - cos) / 2; b1 = 1 - cos; b2 = b0; a0 = 1 + alpha; a1 = -2 * cos; a2 = 1 - alpha; break;
    case 'hp': b0 = (1 + cos) / 2; b1 = -(1 + cos); b2 = b0; a0 = 1 + alpha; a1 = -2 * cos; a2 = 1 - alpha; break;
    case 'bp': b0 = alpha; b1 = 0; b2 = -alpha; a0 = 1 + alpha; a1 = -2 * cos; a2 = 1 - alpha; break;
    case 'ap': b0 = 1 - alpha; b1 = -2 * cos; b2 = 1 + alpha; a0 = 1 + alpha; a1 = -2 * cos; a2 = 1 - alpha; break;
    case 'peak': {
      const A = Math.pow(10, gainDb / 40);
      b0 = 1 + alpha * A; b1 = -2 * cos; b2 = 1 - alpha * A; a0 = 1 + alpha / A; a1 = -2 * cos; a2 = 1 - alpha / A; break;
    }
    default: throw new Error('biquad type ' + type);
  }
  return [b0 / a0, b1 / a0, b2 / a0, a1 / a0, a2 / a0];
}

// Stereo-capable biquad: state per channel (0/1).
export class Biquad {
  constructor(type, fc, q, sr, gainDb = 0) { this.z = new Float64Array(4); this.set(type, fc, q, sr, gainDb); }
  set(type, fc, q, sr, gainDb = 0) { [this.b0, this.b1, this.b2, this.a1, this.a2] = biquadCoefs(type, fc, q, sr, gainDb); }
  tick(ch, x) {
    const z = this.z, o = ch * 2;
    const y = this.b0 * x + z[o];
    z[o] = this.b1 * x - this.a1 * y + z[o + 1];
    z[o + 1] = this.b2 * x - this.a2 * y;
    return y;
  }
  reset() { this.z.fill(0); }
}

// 4th-order Linkwitz-Riley = two cascaded Butterworth 2nd order sections.
export class LR4 {
  constructor(type, fc, sr) { this.a = new Biquad(type, fc, Math.SQRT1_2, sr); this.b = new Biquad(type, fc, Math.SQRT1_2, sr); }
  tick(ch, x) { return this.b.tick(ch, this.a.tick(ch, x)); }
}

// 3-band EQ: split 250 Hz / 2.5 kHz, flat when all gains are 1 (allpass-matched high band).
export class EQ3 {
  constructor(sr, f1 = 250, f2 = 2500) {
    this.lp2 = new LR4('lp', f2, sr); this.hp2 = new LR4('hp', f2, sr);
    this.lp1 = new LR4('lp', f1, sr); this.hp1 = new LR4('hp', f1, sr);
    this.ap1l = new LR4('lp', f1, sr); this.ap1h = new LR4('hp', f1, sr);
    this.g = [1, 1, 1]; this.t = [1, 1, 1];
    this.k = 1 - Math.exp(-1 / (0.004 * sr)); // 4 ms smoothing
  }
  setGains(lo, mid, hi) { this.t[0] = lo; this.t[1] = mid; this.t[2] = hi; }
  processSample(ch, x) {
    const g = this.g, t = this.t, k = this.k;
    if (ch === 0) { g[0] += (t[0] - g[0]) * k; g[1] += (t[1] - g[1]) * k; g[2] += (t[2] - g[2]) * k; }
    const lm = this.lp2.tick(ch, x), hi = this.hp2.tick(ch, x);
    const lo = this.lp1.tick(ch, lm), mid = this.hp1.tick(ch, lm);
    const hiAp = this.ap1l.tick(ch, hi) + this.ap1h.tick(ch, hi);
    return lo * g[0] + mid * g[1] + hiAp * g[2];
  }
}

// ---------------------------------------------------------------- WSOLA key-lock time stretch
// Streaming, pitch-preserving tempo change. Grain 2048, hop 1024, +-256 search with
// normalised cross-correlation against the natural continuation of the previous grain.
export class Wsola {
  constructor(sr) {
    this.sr = sr; this.N = 2048; this.H = 1024; this.W = 128;
    this.loop = null; // {in,out}: the source is read as if the loop region repeated forever (sample-accurate loops)
    const N = this.N, H = this.H;
    this.win = new Float32Array(N); this.winFirst = new Float32Array(N);
    for (let i = 0; i < N; i++) this.win[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / N);
    for (let i = 0; i < N; i++) this.winFirst[i] = i < H ? 1 : this.win[i];
    this.olaL = new Float32Array(N); this.olaR = new Float32Array(N);
    this.qL = new Float32Array(H); this.qR = new Float32Array(H);
    this.qi = H; this.qNom = 0; this.qRate = 1;
    this.anaPos = 0; this.prevStart = -1;
  }
  seek(p) { this.anaPos = p; this.prevStart = -1; this.olaL.fill(0); this.olaR.fill(0); this.qi = this.H; this.qNom = p; }
  // keep the previous grain's continuation: the correlation search stitches the new position in without a click
  jump(p) { this.anaPos = p; this.qi = Math.min(this.qi, this.H); }
  wrap(p) { const lp = this.loop; return lp && p >= lp.out ? lp.in + ((p - lp.in) % (lp.out - lp.in)) : p; }
  get pos() { return this.wrap(this.qi >= this.H ? this.anaPos : this.qNom + this.qi * this.qRate); }
  _step(sL, sR, rate) {
    const N = this.N, H = this.H, W = this.W, len = sL.length, lp = this.loop;
    const ll = lp ? lp.out - lp.in : 0;
    // index -> source index, repeating the loop region when a loop is active
    const ix = lp ? (i) => (i >= lp.out ? lp.in + ((i - lp.in) % ll) : i) : (i) => i;
    let nominal = Math.round(this.anaPos), start = nominal;
    if (this.prevStart >= 0 && len > N + 2 * W) {
      const tgt = this.prevStart + H;
      const score = (s) => {
        let dot = 0, e = 1e-6;
        for (let k = 0; k < H; k += 4) {
          const a = ix(s + k), b = ix(tgt + k);
          const x = (a >= 0 && a < len) ? sL[a] : 0, y = (b >= 0 && b < len) ? sL[b] : 0;
          dot += x * y; e += x * x;
        }
        return dot / Math.sqrt(e);
      };
      let best = -1e30, bd = 0;
      for (let d = -W; d <= W; d += 3) { const sc = score(nominal + d); if (sc > best) { best = sc; bd = d; } }
      for (let d = bd - 2; d <= bd + 2; d++) { if (d < -W || d > W) continue; const sc = score(nominal + d); if (sc > best) { best = sc; bd = d; } }
      start = nominal + bd;
    }
    const win = this.prevStart < 0 ? this.winFirst : this.win;
    const oL = this.olaL, oR = this.olaR;
    for (let i = 0; i < N; i++) {
      const a = ix(start + i);
      if (a >= 0 && a < len) { oL[i] += sL[a] * win[i]; oR[i] += sR[a] * win[i]; }
    }
    this.qL.set(oL.subarray(0, H)); this.qR.set(oR.subarray(0, H));
    oL.copyWithin(0, H); oR.copyWithin(0, H); oL.fill(0, N - H); oR.fill(0, N - H);
    this.qi = 0; this.qNom = this.anaPos; this.qRate = rate;
    this.prevStart = start; this.anaPos += H * rate;
  }
  // render n samples at tempo `rate` into outL/outR starting at index o (overwrites)
  render(sL, sR, rate, outL, outR, n, o = 0) {
    for (let i = 0; i < n; i++) {
      if (this.qi >= this.H) this._step(sL, sR, rate);
      outL[o + i] = this.qL[this.qi]; outR[o + i] = this.qR[this.qi]; this.qi++;
    }
  }
}

// ---------------------------------------------------------------- analysis (BPM + first beat)
export function analyze(L, R, sr, hint) {
  const hop = 128, n = Math.floor(L.length / hop);
  // kick band: one-pole low-pass ~200 Hz then block energy
  const a = Math.exp(-2 * Math.PI * 200 / sr); let y = 0;
  const e = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let s = 0;
    for (let k = 0; k < hop; k++) { const x = 0.5 * (L[i * hop + k] + R[i * hop + k]); y = (1 - a) * x + a * y; s += y * y; }
    e[i] = Math.sqrt(s / hop);
  }
  const on = new Float32Array(n);
  for (let i = 1; i < n; i++) on[i] = Math.max(0, e[i] - e[i - 1]);
  const hz = sr / hop;
  // coarse tempo by autocorrelation 70..180 BPM
  const lagMin = Math.floor(60 / 175 * hz), lagMax = Math.ceil(60 / 90 * hz); // 90..175 BPM (resolves the half/double octave)
  const ac = new Float64Array(lagMax * 2 + 2);
  for (let l = lagMin; l <= lagMax * 2; l++) { let s = 0; for (let i = l; i < n; i++) s += on[i] * on[i - l]; ac[l] = s; }
  let bestL = lagMin, bs = -1;
  for (let l = lagMin; l <= lagMax; l++) { const s = ac[l] + 0.5 * ac[2 * l]; if (s > bs * 1.0001) { bs = s; bestL = l; } }
  const bpm0 = hint || 60 * hz / bestL; // hint: a tempo already measured by bpm-detect.js
  // fine tempo + phase: fold onset times modulo the beat period, score the sharpest bin
  const BINS = 64;
  let best = { score: -1, bpm: bpm0, phase: 0 };
  for (let bpm = bpm0 - 1.2; bpm <= bpm0 + 1.2; bpm += 0.01) {
    const period = 60 / bpm * hz; // in env frames
    const h = new Float64Array(BINS);
    for (let i = 0; i < n; i++) if (on[i] > 0) { const ph = ((i % period) + period) % period; h[Math.floor(ph / period * BINS) % BINS] += on[i]; }
    for (let b = 0; b < BINS; b++) {
      const s = h[b] + 0.5 * (h[(b + 1) % BINS] + h[(b + BINS - 1) % BINS]);
      if (s > best.score) best = { score: s, bpm, phase: (b + 0.5) / BINS * period, period, b, h };
    }
  }
  // sub-bin phase: centroid of the peak neighbourhood
  const h = best.h, B = best.b;
  const wl = h[(B + BINS - 1) % BINS], wc = h[B], wr = h[(B + 1) % BINS];
  const off = (wr - wl) / Math.max(wl + wc + wr, 1e-9);
  const phaseFrames = best.phase + off * best.period / BINS;
  const beatSec = 60 / best.bpm;
  let firstBeat = phaseFrames / hz;
  firstBeat = ((firstBeat % beatSec) + beatSec) % beatSec;
  return { bpm: Math.round(best.bpm * 100) / 100, firstBeat };
}

// ---------------------------------------------------------------- synthetic tracks (tests, debug page, fallback)
export function synthTrack({ bpm = 128, seconds = 60, sr = 44100, offset = 0, name = 'synth', note = 55, hats = true } = {}) {
  const n = Math.floor(seconds * sr), L = new Float32Array(n), R = new Float32Array(n);
  const beat = 60 / bpm; let seed = 12345;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296 * 2 - 1; };
  for (let k = 0; ; k++) {
    const t0 = offset + k * beat, s0 = Math.round(t0 * sr);
    if (s0 >= n) break;
    // kick: 0.28 s sine sweep 150 -> 48 Hz, 1 ms attack
    const kl = Math.min(Math.floor(0.28 * sr), n - s0); let ph = 0;
    for (let i = 0; i < kl; i++) {
      const t = i / sr, f = 48 + 102 * Math.exp(-t * 30); ph += 2 * Math.PI * f / sr;
      const env = Math.min(1, t / 0.001) * Math.exp(-t * 11);
      const v = 0.9 * Math.sin(ph) * env; L[s0 + i] += v; R[s0 + i] += v;
    }
    if (hats) { // off-beat closed hat
      const s1 = Math.round((t0 + beat / 2) * sr), hl = Math.min(Math.floor(0.03 * sr), n - s1);
      for (let i = 0; i < hl && s1 >= 0; i++) { const v = 0.12 * rnd() * Math.exp(-i / sr * 120); L[s1 + i] += v; R[s1 + i] += v * 0.9; }
    }
  }
  // rolling bass note under the kicks (mid band content for EQ/kill demos)
  const f = 440 * Math.pow(2, (note - 69) / 12);
  for (let i = 0; i < n; i++) {
    const t = i / sr, bt = ((t - offset) % beat + beat) % beat;
    const v = 0.18 * Math.sin(2 * Math.PI * f * 4 * t) * Math.exp(-bt * 6) * (bt > beat * 0.25 ? 1 : 0.2);
    L[i] += v; R[i] += v;
  }
  return { name, bpm, firstBeat: offset, sr, L, R };
}
