// Musical key from audio alone (DOM-free ES module: node, worker and page).
// Chroma by Goertzel at semitone centres (C2..B6, A = 440) on frames spread over the whole track,
// then Krumhansl-Schmuckler profile correlation over the 24 keys.
const NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const MAJOR = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
const MINOR = [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];
const FRAME = 8192, MAX_FRAMES = 48;
// Temperley (1999/2005) profiles, then made harmonic-aware: a played note also puts energy on its 3rd, 5th and 6th harmonics
// (+7, +4, +7 semitones), so the "wrong" major third of a saw bass no longer flips a minor key to its parallel major.
const T_MAJOR = [5.0, 2.0, 3.5, 2.0, 4.5, 4.0, 2.0, 4.5, 2.0, 3.5, 1.5, 4.0], T_MINOR = [5.0, 2.0, 3.5, 4.5, 2.0, 4.0, 2.0, 4.5, 3.5, 2.0, 1.5, 4.0];
const HARM = [0, 0, 7, 0, 4, 7], HARM_DECAY = 0.5;
const harmonic = (p) => p.map((_, i) => { let s = 0; for (let h = 0; h < HARM.length; h++) s += HARM_DECAY ** h * p[(i - HARM[h] + 12) % 12]; return s; });

const corr = (a, b) => {
  const n = a.length; let ma = 0, mb = 0; for (let i = 0; i < n; i++) { ma += a[i]; mb += b[i]; } ma /= n; mb /= n;
  let ab = 0, aa = 0, bb = 0; for (let i = 0; i < n; i++) { const x = a[i] - ma, y = b[i] - mb; ab += x * y; aa += x * x; bb += y * y; }
  return aa && bb ? ab / Math.sqrt(aa * bb) : 0;
};

/** Pitch-class energy of a mono signal (12 values) by Goertzel at semitone centres. null for silence. */
export function chromaOf(mono, sr, { onProgress, shouldCancel, lo = 36, hi = 96, power = 0.25, frame = FRAME, maxFrames = MAX_FRAMES } = {}) {
  const frames = Math.floor((mono.length - frame) / frame);
  if (frames < 1) return null;
  const stride = Math.max(1, Math.floor(frames / maxFrames)), used = Math.ceil(frames / stride);
  const bins = [];
  for (let m = lo; m < hi; m++) { const f = 440 * 2 ** ((m - 69) / 12); if (f < sr / 2.2) bins.push({ pc: m % 12, w: 2 * Math.cos(2 * Math.PI * f / sr), f }); }
  const win = new Float32Array(frame); for (let i = 0; i < frame; i++) win[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / (frame - 1));
  const chroma = new Float64Array(12); let energy = 0, done = 0;
  for (let fr = 0; fr < frames; fr += stride) {
    if (shouldCancel?.()) throw new Error('cancelled');
    const o = fr * frame;
    for (const b of bins) {
      let s1 = 0, s2 = 0;
      for (let i = 0; i < frame; i++) { const s = mono[o + i] * win[i] + b.w * s1 - s2; s2 = s1; s1 = s; }
      const p = s1 * s1 + s2 * s2 - b.w * s1 * s2;
      chroma[b.pc] += Math.max(0, p) ** power; energy += p;
    }
    onProgress?.(++done / used);
  }
  return energy > 1e-6 ? chroma : null;
}

export const PROFILES = { ks: { MAJOR, MINOR }, temperley: { MAJOR: T_MAJOR, MINOR: T_MINOR }, harmonic: { MAJOR: harmonic(T_MAJOR), MINOR: harmonic(T_MINOR) } };

/** Best key for a chroma vector: all 24 scored, best first. */
export function rankKeys(chroma, profile = PROFILES.harmonic) {
  const scores = [];
  for (let r = 0; r < 12; r++) {
    const rot = (p) => Array.from({ length: 12 }, (_, i) => p[(i - r + 12) % 12]);
    scores.push({ r, minor: false, s: corr(chroma, rot(profile.MAJOR)) }, { r, minor: true, s: corr(chroma, rot(profile.MINOR)) });
  }
  return scores.sort((a, b) => b.s - a.s);
}
export function keyResult(a) {
  const confidence = Math.max(0, Math.min(1, a.s));
  const num = ((a.r * 7 + (a.minor ? 4 : 7)) % 12) + 1;
  return { name: `${NAMES[a.r]} ${a.minor ? 'minor' : 'major'}`, camelot: `${num}${a.minor ? 'A' : 'B'}`, root: NAMES[a.r], minor: a.minor, confidence: Math.round(confidence * 100) / 100 };
}

/**
 * @returns {{name:string, camelot:string, root:string, minor:boolean, confidence:number} | null}  null for silence.
 * confidence = how well the chroma fits the winning key profile (0..1). onProgress(0..1); shouldCancel() true throws 'cancelled'.
 */
export function detectKey(mono, sr, opts = {}) {
  const chroma = chromaOf(mono, sr, opts);
  if (!chroma) return null;
  const r = rankKeys(chroma), res = keyResult(r[0]);
  res.margin = Math.round((r[0].s - r[1].s) * 1000) / 1000; // lead over the runner-up key
  return res;
}
