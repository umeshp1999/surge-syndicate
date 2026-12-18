// Musical key from audio alone (DOM-free ES module: node, worker and page).
// Chroma by Goertzel at semitone centres (C2..B6, A = 440) on frames spread over the whole track,
// then Krumhansl-Schmuckler profile correlation over the 24 keys.
const NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const MAJOR = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
const MINOR = [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];
const FRAME = 8192, MAX_FRAMES = 48;

const corr = (a, b) => {
  const n = a.length; let ma = 0, mb = 0; for (let i = 0; i < n; i++) { ma += a[i]; mb += b[i]; } ma /= n; mb /= n;
  let ab = 0, aa = 0, bb = 0; for (let i = 0; i < n; i++) { const x = a[i] - ma, y = b[i] - mb; ab += x * y; aa += x * x; bb += y * y; }
  return aa && bb ? ab / Math.sqrt(aa * bb) : 0;
};

/**
 * @returns {{name:string, camelot:string, root:string, minor:boolean, confidence:number} | null}  null for silence.
 * confidence = how far the best key leads the runner-up (0..1). onProgress(0..1); shouldCancel() true throws 'cancelled'.
 */
export function detectKey(mono, sr, { onProgress, shouldCancel, lo = 36, hi = 96, power = 0.5 } = {}) {
  const frames = Math.floor((mono.length - FRAME) / FRAME);
  if (frames < 1) return null;
  const stride = Math.max(1, Math.floor(frames / MAX_FRAMES)), used = Math.ceil(frames / stride);
  const bins = []; // 12 pitch classes x 5 octaves
  for (let m = lo; m < hi; m++) { const f = 440 * 2 ** ((m - 69) / 12); if (f < sr / 2.2) bins.push({ pc: m % 12, w: 2 * Math.cos(2 * Math.PI * f / sr), f }); }
  const win = new Float32Array(FRAME); for (let i = 0; i < FRAME; i++) win[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / (FRAME - 1));
  const chroma = new Float64Array(12); let energy = 0, done = 0;
  for (let fr = 0; fr < frames; fr += stride) {
    if (shouldCancel?.()) throw new Error('cancelled');
    const o = fr * FRAME;
    for (const b of bins) {
      let s1 = 0, s2 = 0;
      for (let i = 0; i < FRAME; i++) { const s = mono[o + i] * win[i] + b.w * s1 - s2; s2 = s1; s1 = s; }
      const p = s1 * s1 + s2 * s2 - b.w * s1 * s2; // power
      chroma[b.pc] += Math.max(0, p) ** power; energy += p;
    }
    onProgress?.(++done / used);
  }
  if (!(energy > 1e-6)) return null;
  const scores = [];
  for (let r = 0; r < 12; r++) {
    const rot = (p) => Array.from({ length: 12 }, (_, i) => p[(i - r + 12) % 12]);
    scores.push({ r, minor: false, s: corr(chroma, rot(MAJOR)) }, { r, minor: true, s: corr(chroma, rot(MINOR)) });
  }
  scores.sort((a, b) => b.s - a.s);
  // confidence = how well the chroma fits the winning key profile (0..1). A lead over the runner-up is not
  // used: noisy, inharmonic music (industrial) gets a clear but wrong lead, so it would overstate itself.
  const [a] = scores, confidence = Math.max(0, Math.min(1, a.s));
  const num = ((a.r * 7 + (a.minor ? 4 : 7)) % 12) + 1;
  return { name: `${NAMES[a.r]} ${a.minor ? 'minor' : 'major'}`, camelot: `${num}${a.minor ? 'A' : 'B'}`, root: NAMES[a.r], minor: a.minor, confidence: Math.round(confidence * 100) / 100 };
}
