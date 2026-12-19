// SURGE DJ — five procedural techno engines (DOM-free core).
// Pure DSP: every sound is synthesised sample by sample, nothing is loaded. renderTrackData() returns
// full-length stereo Float32Arrays plus BPM, beat grid, key, name and waveform peaks, so the same code
// runs in node (tests/proof), in a Web Worker and on the page. genres.js turns the result into AudioBuffers.
export const SAMPLE_RATE = 44100;
export const GENRES = ['groove', 'hard', 'psy', 'industrial', 'dark'];
export const TARGET_LUFS = -10;
export const STEM_NAMES = ['drums', 'bass', 'melody', 'fx'];
export const CEILING = Math.pow(10, -0.5 / 20); // -0.5 dBFS sample ceiling
// intro 16 -> build 8 -> main 32 -> break 16 -> main 32 -> outro 16 = 120 bars (3:06 at 155, 3:45 at 128)
export const STRUCTURE = [['intro', 16], ['build', 8], ['main', 32], ['break', 16], ['main', 32], ['outro', 16]];
const TAU = Math.PI * 2;
const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const CAMELOT_MINOR = { 8: '1A', 3: '2A', 10: '3A', 5: '4A', 0: '5A', 7: '6A', 2: '7A', 9: '8A', 4: '9A', 11: '10A', 6: '11A', 1: '12A' };

// ---------- seeds, names, key ----------
export function hashSeed(str) {
  let h = 1779033703 ^ str.length;
  for (let i = 0; i < str.length; i++) { h = Math.imul(h ^ str.charCodeAt(i), 3432918353); h = (h << 13) | (h >>> 19); }
  h = Math.imul(h ^ (h >>> 16), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909);
  return (h ^ (h >>> 16)) >>> 0;
}
export function makeRng(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export const camelotFor = (pc) => CAMELOT_MINOR[((pc % 12) + 12) % 12];

const NAMES = {
  groove: [['VELVET', 'LATE', 'WARM', 'LOW', 'SLOW', 'BACKROOM', 'SOFT'], ['ROLL', 'SWING', 'TIDE', 'DOOR', 'HOUSE', 'PASS', 'FLOOR']],
  hard: [['IRON', 'RAW', 'HARD', 'BREAKING', 'LOCKED', 'RED', 'CRUSH'], ['CAGE', 'GATE', 'HAMMER', 'SHUTTER', 'WALL', 'PROTOCOL', 'HOUND']],
  psy: [['NEON', 'THIRD', 'SPIRAL', 'FEVER', 'TWISTED', 'ELECTRIC', 'WIRED'], ['EYE', 'SIGIL', 'THORN', 'BLOOM', 'ORBIT', 'ZAP', 'TRANCE']],
  industrial: [['RUST', 'STEEL', 'CHAIN', 'FORGED', 'SCRAP', 'COLD', 'WIRE'], ['FACTORY', 'CLANG', 'LINE', 'FURNACE', 'PRESS', 'ENGINE', 'SIREN']],
  dark: [['BLACK', 'HOLLOW', 'NO', 'BONE', 'VOID', 'SILENT', 'BLOOD'], ['KEY', 'VAULT', 'PHONES', 'INVITE', 'CHOIR', 'NIGHT', 'SYNDICATE']],
};
export function trackName(genre, seed) {
  const r = makeRng(hashSeed(`name:${genre}:${seed}`));
  const [a, b] = NAMES[genre] || NAMES.dark;
  const n = Number.isInteger(seed) ? Math.abs(seed) % 100 : hashSeed(String(seed)) % 100;
  return `${a[Math.floor(r() * a.length)]} ${b[Math.floor(r() * b.length)]} ${String(n).padStart(2, '0')}`;
}

// ---------- primitives ----------
class SVF { // Zavalishin TPT state-variable filter
  constructor() { this.i1 = 0; this.i2 = 0; this.bp = 0; this.hp = 0; this.a1 = 0; this.a2 = 0; this.a3 = 0; this.k = 1; }
  set(g, k) { this.k = k; this.a1 = 1 / (1 + g * (g + k)); this.a2 = g * this.a1; this.a3 = g * this.a2; }
  tick(x) { // returns low-pass, sets .bp (unity-peak) and .hp
    const v3 = x - this.i2, v1 = this.a1 * this.i1 + this.a2 * v3, v2 = this.i2 + this.a2 * this.i1 + this.a3 * v3;
    this.i1 = 2 * v1 - this.i1; this.i2 = 2 * v2 - this.i2;
    this.bp = v1 * this.k; this.hp = x - this.k * v1 - v2;
    return v2;
  }
}
function filterBuf(buf, mode, fc, q, sr) {
  const f = new SVF(); f.set(Math.tan(Math.PI * Math.min(fc, sr * 0.45) / sr), 1 / q);
  for (let i = 0; i < buf.length; i++) { const lp = f.tick(buf[i]); buf[i] = mode === 'lp' ? lp : mode === 'bp' ? f.bp : f.hp; }
  return buf;
}
function normalise(buf, peak = 1) {
  let m = 0; for (let i = 0; i < buf.length; i++) m = Math.max(m, Math.abs(buf[i]));
  if (m > 0) { const g = peak / m; for (let i = 0; i < buf.length; i++) buf[i] *= g; }
  return buf;
}
function fadeTail(buf, n) { for (let i = 0; i < n && i < buf.length; i++) buf[buf.length - 1 - i] *= i / n; return buf; }
const whiteNoise = (r, n) => { const o = new Float32Array(n); for (let i = 0; i < n; i++) o[i] = r() * 2 - 1; return o; };
const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);

// ---------- one-shots (all synthesised) ----------
function makeKick(p, r, sr) {
  const n = Math.floor(p.len * sr), o = new Float32Array(n);
  let ph = 0;
  const nz = whiteNoise(r, 400);
  for (let i = 0; i < n; i++) {
    const t = i / sr, f = p.f1 + (p.f0 - p.f1) * Math.exp(-t / p.pd);
    ph += TAU * f / sr;
    let s = Math.sin(ph) * (1 - Math.exp(-t / 0.0007)) * Math.exp(-t / p.ad);
    if (i < 400) s += (p.click || 0) * nz[i] * Math.exp(-i / 70);
    o[i] = Math.tanh(s * p.drive) / Math.tanh(p.drive);
  }
  fadeTail(o, Math.floor(0.012 * sr));
  return normalise(o, 0.95);
}
function makeHat(r, sr, decay, hp, len) {
  const n = Math.floor(len * sr), o = whiteNoise(r, n);
  filterBuf(o, 'hp', hp, 0.9, sr);
  for (let i = 0; i < n; i++) { const t = i / sr; o[i] *= Math.min(1, t / 0.0004) * Math.exp(-t / decay); }
  return normalise(fadeTail(o, 64));
}
function makeMetalHat(r, sr, decay, base, len) {
  const n = Math.floor(len * sr), o = new Float32Array(n), fr = [2, 3, 4.16, 5.43, 6.79, 8.21].map((x) => x * base), ph = fr.map(() => r());
  for (let i = 0; i < n; i++) {
    const t = i / sr; let s = 0;
    for (let k = 0; k < 6; k++) { ph[k] += fr[k] / sr; if (ph[k] >= 1) ph[k] -= 1; s += ph[k] < 0.5 ? 1 : -1; }
    o[i] = s * Math.min(1, t / 0.0003) * Math.exp(-t / decay);
  }
  filterBuf(o, 'hp', 6500, 0.8, sr);
  return normalise(fadeTail(o, 64));
}
function makeClap(r, sr) {
  const n = Math.floor(0.28 * sr), o = whiteNoise(r, n);
  filterBuf(o, 'bp', 1250, 1.3, sr);
  const burst = [0, 0.011, 0.022], dec = [0.004, 0.004, 0.004];
  for (let i = 0; i < n; i++) {
    const t = i / sr; let e = Math.exp(-Math.max(0, t - 0.032) / 0.07) * (t >= 0.032 ? 1 : 0);
    for (let b = 0; b < 3; b++) if (t >= burst[b]) e += 0.9 * Math.exp(-(t - burst[b]) / dec[b]) * (t < burst[b] + 0.011 ? 1 : 0);
    o[i] *= e;
  }
  return normalise(fadeTail(o, 128));
}
function makeSnare(r, sr, tone) {
  const n = Math.floor(0.22 * sr), o = whiteNoise(r, n);
  filterBuf(o, 'hp', 1600, 0.8, sr);
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    o[i] = o[i] * Math.exp(-t / 0.07) * 0.8 + Math.sin(TAU * tone * (1 + 0.5 * Math.exp(-t / 0.01)) * t) * Math.exp(-t / 0.045);
  }
  return normalise(fadeTail(o, 128));
}
function makeRim(r, sr) {
  const n = Math.floor(0.08 * sr), o = new Float32Array(n), nz = whiteNoise(r, n);
  for (let i = 0; i < n; i++) { const t = i / sr; o[i] = (Math.sin(TAU * 1750 * t) * 0.8 + Math.sin(TAU * 480 * t) * 0.5 + nz[i] * 0.3) * Math.exp(-t / 0.012); }
  return normalise(fadeTail(o, 64));
}
function makeTom(sr, f0, f1, decay) {
  const n = Math.floor(decay * 5 * sr), o = new Float32Array(n); let ph = 0;
  for (let i = 0; i < n; i++) { const t = i / sr; ph += TAU * (f1 + (f0 - f1) * Math.exp(-t / 0.03)) / sr; o[i] = Math.sin(ph) * Math.exp(-t / decay); }
  return normalise(fadeTail(o, 128));
}
function makeMetal(r, sr, base, decay, ratios) { // inharmonic ring (industrial hits, clangs)
  const n = Math.floor(decay * 4.5 * sr), o = new Float32Array(n), nz = whiteNoise(r, 600), ph = ratios.map(() => r() * TAU);
  for (let i = 0; i < n; i++) {
    const t = i / sr; let s = 0;
    for (let k = 0; k < ratios.length; k++) s += Math.sin(ph[k] + TAU * base * ratios[k] * t) * Math.exp(-t / (decay / (1 + k * 0.45))) / (1 + k * 0.3);
    if (i < 600) s += nz[i] * 0.9 * Math.exp(-i / 120);
    o[i] = s;
  }
  return normalise(fadeTail(o, 256));
}
function makeNoiseHit(r, sr, fc, q, len, decay) {
  const n = Math.floor(len * sr), o = whiteNoise(r, n);
  filterBuf(o, 'bp', fc, q, sr);
  for (let i = 0; i < n; i++) o[i] *= Math.exp(-(i / sr) / decay);
  return normalise(fadeTail(o, 64));
}
function makeImpact(r, sr) {
  const n = Math.floor(1.6 * sr), o = whiteNoise(r, n); let ph = 0;
  filterBuf(o, 'hp', 500, 0.7, sr);
  for (let i = 0; i < n; i++) {
    const t = i / sr; ph += TAU * (32 + 50 * Math.exp(-t / 0.18)) / sr;
    o[i] = o[i] * Math.exp(-t / 0.35) * 0.45 + Math.sin(ph) * Math.exp(-t / 0.55);
  }
  return normalise(fadeTail(o, 512), 0.9);
}
function makeRiser(r, sr, secs, f0, f1) { // returns [L, R] filtered-noise sweep, quadratic swell
  const n = Math.floor(secs * sr), out = [new Float32Array(n), new Float32Array(n)];
  for (let c = 0; c < 2; c++) {
    const f = new SVF(), o = out[c];
    for (let i = 0; i < n; i++) {
      const x = i / n, fc = f0 * Math.pow(f1 / f0, x);
      if ((i & 31) === 0) f.set(Math.tan(Math.PI * Math.min(fc, sr * 0.45) / sr), 1 / 3);
      f.tick(r() * 2 - 1);
      o[i] = f.bp * x * x;
    }
  }
  return out;
}

// ---------- note synth (bass, acid, stabs, pads, zaps) ----------
function synthNote(dst, pos, o, sr) {
  if (pos < 0 || pos >= dst.length) return;
  const rel = o.rel ?? 0.02, att = o.att ?? 0.002, len = Math.min(dst.length - pos, Math.floor((o.dur + rel) * sr));
  const wave = o.wave || 'saw', dm = Math.pow(2, (o.detune || 0) / 1200), amp = o.amp ?? 1, sub = o.sub || 0, drive = o.drive || 0, crush = o.crush || 0;
  const fc0 = o.fc ?? 8000, fcp = o.fcPeak ?? fc0, fd = o.fd || 0.1, k = 1 / (o.q || 0.8), dnorm = drive ? 1 / Math.tanh(drive) : 1;
  let p1 = o.ph || 0, p2 = (o.ph || 0) + 0.37, ps = 0, held = 0;
  const filt = new SVF();
  for (let i = 0; i < len; i++) {
    const t = i / sr;
    let fr = o.freq; if (o.glideFrom) fr += (o.glideFrom - fr) * Math.exp(-t / (o.glideT || 0.03));
    if ((i & 15) === 0) filt.set(Math.tan(Math.PI * Math.min(sr * 0.45, fc0 + (fcp - fc0) * Math.exp(-t / fd)) / sr), k);
    p1 += fr / sr; if (p1 >= 1) p1 -= 1;
    let s = wave === 'sine' ? Math.sin(TAU * p1) : wave === 'square' ? (p1 < 0.5 ? 1 : -1) : 2 * p1 - 1;
    if (dm !== 1) {
      p2 += fr * dm / sr; if (p2 >= 1) p2 -= 1;
      s = (s + (wave === 'sine' ? Math.sin(TAU * p2) : wave === 'square' ? (p2 < 0.5 ? 1 : -1) : 2 * p2 - 1)) * 0.5;
    }
    let y = filt.tick(s);
    if (sub) { ps += fr * 0.5 / sr; if (ps >= 1) ps -= 1; y += Math.sin(TAU * ps) * sub; }
    if (drive) y = Math.tanh(y * drive) * dnorm;
    if (crush > 1) { if (i % crush === 0) held = y; y = held; }
    const e = (t < att ? t / att : 1) * (t > o.dur ? Math.max(0, 1 - (t - o.dur) / rel) : 1) * (o.decay ? Math.exp(-t / o.decay) : 1);
    dst[pos + i] += y * e * amp;
  }
}

// ---------- fx on the "top" bus: ping-pong delay + Schroeder reverb ----------
function applyFX(L, R, sr, fx) {
  const dl = fx.delay ? Math.max(1, Math.round(fx.delay.time * sr)) : 0, rv = fx.reverb;
  const rl = new Float32Array(dl || 1), rr = new Float32Array(dl || 1);
  const dA = fx.delay ? 1 - Math.exp(-TAU * (fx.delay.lp || 4000) / sr) : 0;
  let lpL = 0, lpR = 0, w = 0;
  const scale = sr / 44100, cl = [1116, 1188, 1277, 1356, 1422, 1491].map((x) => Math.round(x * scale));
  const mk = (arr) => arr.map((n) => ({ b: new Float32Array(n), i: 0, f: 0 }));
  const combL = mk(cl), combR = mk(cl.map((x) => x + Math.round(23 * scale)));
  const apL = mk([556, 441, 341, 225].map((x) => Math.round(x * scale))), apR = mk([556, 441, 341, 225].map((x) => Math.round((x + 11) * scale)));
  const fb = rv ? rv.fb : 0, damp = rv ? rv.damp ?? 0.35 : 0;
  const n = L.length;
  for (let i = 0; i < n; i++) {
    const inL = L[i], inR = R[i]; let oL = inL, oR = inR;
    if (dl) {
      const dL = rl[w], dR = rr[w];
      lpL += (dL - lpL) * dA; lpR += (dR - lpR) * dA;
      rl[w] = inL + lpR * fx.delay.fb; rr[w] = inR + lpL * fx.delay.fb;
      if (++w >= dl) w = 0;
      oL += lpL * fx.delay.mix; oR += lpR * fx.delay.mix;
    }
    if (rv) {
      const x = (inL + inR + (oL - inL) * 0.5 + (oR - inR) * 0.5) * 0.12;
      let wl = 0, wr = 0;
      for (let c = 0; c < 6; c++) {
        let m = combL[c], y = m.b[m.i]; m.f = y * (1 - damp) + m.f * damp; m.b[m.i] = x + m.f * fb; if (++m.i >= m.b.length) m.i = 0; wl += y;
        m = combR[c]; y = m.b[m.i]; m.f = y * (1 - damp) + m.f * damp; m.b[m.i] = x + m.f * fb; if (++m.i >= m.b.length) m.i = 0; wr += y;
      }
      for (let a = 0; a < 4; a++) {
        let m = apL[a], y = m.b[m.i]; m.b[m.i] = wl + y * 0.5; wl = y - wl * 0.5; if (++m.i >= m.b.length) m.i = 0;
        m = apR[a]; y = m.b[m.i]; m.b[m.i] = wr + y * 0.5; wr = y - wr * 0.5; if (++m.i >= m.b.length) m.i = 0;
      }
      oL += wl * rv.mix; oR += wr * rv.mix;
    }
    L[i] = oL; R[i] = oR;
  }
}

// ---------- loudness (ITU-R BS.1770 K-weighting, gated) and limiter ----------
function kCoeffs(sr) {
  let K = Math.tan(Math.PI * 1681.974450955533 / sr), Q = 0.7071752369554196, Vh = Math.pow(10, 3.999843853973347 / 20), Vb = Math.pow(Vh, 0.4996667741545416);
  let a0 = 1 + K / Q + K * K;
  const s1 = { b0: (Vh + Vb * K / Q + K * K) / a0, b1: 2 * (K * K - Vh) / a0, b2: (Vh - Vb * K / Q + K * K) / a0, a1: 2 * (K * K - 1) / a0, a2: (1 - K / Q + K * K) / a0 };
  K = Math.tan(Math.PI * 38.13547087602444 / sr); Q = 0.5003270373238773; a0 = 1 + K / Q + K * K;
  const s2 = { b0: 1, b1: -2, b2: 1, a1: 2 * (K * K - 1) / a0, a2: (1 - K / Q + K * K) / a0 };
  return [s1, s2];
}
export function measureLufs(L, R, sr = SAMPLE_RATE) {
  const sub = Math.round(sr * 0.1), nsub = Math.floor(L.length / sub);
  if (nsub < 4) return -Infinity;
  const e = new Float64Array(nsub), cf = kCoeffs(sr);
  for (const ch of [L, R]) {
    const st = [[0, 0, 0, 0], [0, 0, 0, 0]];
    for (let j = 0; j < nsub; j++) {
      let acc = 0;
      for (let i = j * sub; i < (j + 1) * sub; i++) {
        let x = ch[i];
        for (let s = 0; s < 2; s++) {
          const c = cf[s], z = st[s], y = c.b0 * x + c.b1 * z[0] + c.b2 * z[1] - c.a1 * z[2] - c.a2 * z[3];
          z[1] = z[0]; z[0] = x; z[3] = z[2]; z[2] = y; x = y;
        }
        acc += x * x;
      }
      e[j] += acc / sub;
    }
  }
  const blocks = [];
  for (let j = 0; j + 4 <= nsub; j++) blocks.push((e[j] + e[j + 1] + e[j + 2] + e[j + 3]) / 4);
  const lk = (x) => -0.691 + 10 * Math.log10(x);
  const abs = blocks.filter((x) => lk(x) > -70);
  if (!abs.length) return -Infinity;
  const gate = lk(abs.reduce((a, b) => a + b, 0) / abs.length) - 10;
  const rel = abs.filter((x) => lk(x) > gate);
  return lk(rel.reduce((a, b) => a + b, 0) / rel.length);
}
export function limitInPlace(L, R, ceiling, sr = SAMPLE_RATE) {
  const N = Math.max(8, Math.round(0.005 * sr)), n = L.length, np = n + N;
  const t = new Float32Array(np).fill(1);
  for (let i = 0; i < n; i++) { const a = Math.max(Math.abs(L[i]), Math.abs(R[i])); if (a > ceiling) t[i + N] = ceiling / a; }
  const m = new Float32Array(np), dq = new Int32Array(np); let h = 0, tl = 0; // monotonic deque for sliding minimum
  for (let k = 0, j = 0; k < np; k++) {
    for (; j < Math.min(np, k + N); j++) { while (tl > h && t[dq[tl - 1]] >= t[j]) tl--; dq[tl++] = j; }
    while (dq[h] < k) h++;
    m[k] = t[dq[h]];
  }
  let sum = 0;
  for (let k = 1; k < N; k++) sum += m[k];
  for (let j = N; j < np; j++) { // s[j] = mean(m[j-N+1 .. j]) <= t[j] because every m[k] in that window covers j
    sum += m[j];
    const g = sum / N; sum -= m[j - N + 1];
    L[j - N] *= g; R[j - N] *= g;
  }
}
function softClip(x) { const a = Math.abs(x); return a <= 0.6 ? x : Math.sign(x) * (0.6 + 0.4 * Math.tanh((a - 0.6) / 0.4)); }

// ---------- section plan ----------
function planBar(sec) {
  const { name, rel, len } = sec, f = rel / len;
  const P = { name, rel, len, kick: false, hatC: 0, hatO: 0, perc: 0, clap: 0, bass: 0, open: 1, music: 0, roll: false, riser: false, second: sec.mainIndex >= 1, f };
  if (name === 'intro') { P.kick = true; P.hatC = f >= 0.25 ? 1 : 0; P.hatO = f >= 0.5 ? 1 : 0; P.perc = f >= 0.75 ? 0.6 : 0; }
  else if (name === 'build') { P.kick = true; P.hatC = 1; P.hatO = 1; P.perc = 1; P.bass = 1; P.open = 0.35 + 0.65 * (rel + 1) / len; P.music = f >= 0.5 ? 0.6 : 0; P.clap = f >= 0.5 ? 1 : 0; P.roll = rel >= len - Math.min(4, len); P.riser = true; }
  else if (name === 'main') { P.kick = true; P.hatC = 1; P.hatO = 1; P.perc = 1; P.clap = 1; P.bass = 1; P.music = 1; }
  else if (name === 'break') { P.hatC = f >= 0.5 ? 0.5 : 0; P.perc = f >= 0.5 ? 0.5 : 0; P.music = 1; P.roll = rel >= len - Math.min(2, len); P.riser = rel >= len - Math.min(4, len); P.breakMode = true; }
  else if (name === 'outro') { P.kick = true; P.hatC = f < 0.75 ? 1 : 0; P.hatO = f < 0.5 ? 1 : 0; P.perc = f < 0.5 ? 0.6 : 0; P.clap = f < 0.25 ? 1 : 0; P.bass = f < 0.25 ? 1 : 0; P.music = f < 0.1 ? 0.6 : 0; }
  return P;
}

// ---------- genre profiles ----------
const PROFILES = {
  groove: {
    bpm: [128, 132], roots: [5, 7, 9, 2, 0], swing: 0.58,
    kick: { f0: 165, f1: 50, pd: 0.032, ad: 0.2, len: 0.42, drive: 1.9, click: 0.25 },
    duck: { bass: 0.78, top: 0.6, tau: 0.11 }, master: { sat: 1.1 },
    fx: { delay: { time: 3 / 16 * 0, fb: 0.42, mix: 0.28, lp: 3500 }, reverb: { mix: 0.16, fb: 0.78, damp: 0.4 } },
  },
  hard: {
    bpm: [145, 155], roots: [4, 5, 7, 2, 9], swing: 0.5,
    kick: { f0: 250, f1: 47, pd: 0.036, ad: 0.17, len: 0.36, drive: 3.6, click: 0.4 },
    duck: { bass: 0.94, top: 0.55, tau: 0.1 }, master: { sat: 1.15 },
    fx: { delay: { time: 0, fb: 0.35, mix: 0.18, lp: 3000 }, reverb: { mix: 0.14, fb: 0.8, damp: 0.45 } },
  },
  psy: {
    bpm: [138, 142], roots: [6, 7, 9, 4, 11], swing: 0.5,
    kick: { f0: 185, f1: 52, pd: 0.028, ad: 0.19, len: 0.33, drive: 2.4, click: 0.2 },
    duck: { bass: 0.7, top: 0.5, tau: 0.075 }, master: { sat: 1.15 },
    fx: { delay: { time: 0, fb: 0.5, mix: 0.3, lp: 5000 }, reverb: { mix: 0.12, fb: 0.78, damp: 0.3 } },
  },
  industrial: {
    bpm: [135, 140], roots: [2, 4, 5, 1, 7], swing: 0.5,
    kick: { f0: 210, f1: 55, pd: 0.02, ad: 0.17, len: 0.3, drive: 3.6, click: 0.55 },
    duck: { bass: 0.8, top: 0.45, tau: 0.09 }, master: { sat: 1.35 },
    fx: { delay: { time: 0, fb: 0.4, mix: 0.2, lp: 2800 }, reverb: { mix: 0.25, fb: 0.86, damp: 0.5 } },
  },
  dark: {
    bpm: [128, 134], roots: [0, 1, 2, 9, 7], swing: 0.5,
    kick: { f0: 150, f1: 44, pd: 0.04, ad: 0.25, len: 0.46, drive: 1.35, click: 0.12 },
    duck: { bass: 0.86, top: 0.4, tau: 0.15 }, master: { sat: 1.1 },
    fx: { delay: { time: 0, fb: 0.55, mix: 0.4, lp: 1900 }, reverb: { mix: 0.5, fb: 0.9, damp: 0.5 } },
  },
};

// ---------- context ----------
function makeCtx(genre, seed, opts) {
  const sr = opts.sampleRate || SAMPLE_RATE, cfg = PROFILES[genre];
  if (!cfg) throw new Error('unknown genre ' + genre);
  const r = makeRng(hashSeed(`${genre}:${seed}`));
  const bpm = cfg.bpm[0] + Math.floor(r() * (cfg.bpm[1] - cfg.bpm[0] + 1));
  const pc = cfg.roots[Math.floor(r() * cfg.roots.length)];
  const structure = opts.sections || STRUCTURE;
  const bars = structure.reduce((s, x) => s + x[1], 0);
  const s16 = 60 / bpm / 4, N = Math.round(bars * 4 * 60 / bpm * sr);
  const secOfBar = []; let mainCount = 0; const secInfo = [];
  structure.forEach(([name, len], idx) => {
    secInfo.push({ name, index: idx, startBar: secOfBar.length, bars: len, start: secOfBar.length * 4 * 60 / bpm, end: (secOfBar.length + len) * 4 * 60 / bpm });
    for (let rel = 0; rel < len; rel++) secOfBar.push({ name, rel, len, idx, mainIndex: name === 'main' ? mainCount : mainCount - 1 });
    if (name === 'main') mainCount++;
  });
  const c = {
    r, sr, cfg, genre, bpm, pc, bars, s16, N, secOfBar, secInfo,
    master: [new Float32Array(N), new Float32Array(N)], bass: new Float32Array(N), top: [new Float32Array(N), new Float32Array(N)], kicks: [],
    at(bar, step, swing = 0.5) { return Math.round(((bar * 16 + step) * s16 + ((step & 1) ? (swing - 0.5) * 2 * s16 : 0)) * sr); },
    put(dst, src, pos, gain) { const e = Math.min(src.length, dst.length - pos); for (let i = 0; i < e; i++) dst[pos + i] += src[i] * gain; },
    stamp(src, pos, gain, pan = 0) { const a = (pan + 1) * Math.PI / 4; if (pos < 0 || pos >= N) return; c.put(c.master[0], src, pos, gain * Math.cos(a)); c.put(c.master[1], src, pos, gain * Math.sin(a)); },
    stampTop(src, pos, gain, pan = 0) { const a = (pan + 1) * Math.PI / 4; if (pos < 0 || pos >= N) return; c.put(c.top[0], src, pos, gain * Math.cos(a)); c.put(c.top[1], src, pos, gain * Math.sin(a)); },
    stereo(l, rr, pos, gain) { if (pos < 0 || pos >= N) return; c.put(c.master[0], l, pos, gain); c.put(c.master[1], rr, pos, gain); },
    kick(pos, gain = 1) { if (pos < 0 || pos >= N) return; c.stamp(c.kickS, pos, gain); c.kicks.push(pos); },
    bassNote(pos, o) { synthNote(c.bass, pos, o, sr); },
    topNote(pos, o, width = 0) { // stereo via +/- detune and different start phase
      synthNote(c.top[0], pos, { ...o, detune: (o.detune || 0) + width, ph: 0.1 }, sr);
      synthNote(c.top[1], pos, { ...o, detune: (o.detune || 0) - width, ph: 0.6 }, sr);
    },
    // chord helper: semitone list from a base MIDI note
    chordTop(pos, baseMidi, semis, o, width) { for (const s of semis) c.topNote(pos, { ...o, freq: mtof(baseMidi + s) }, width); },
  };
  return c;
}

// ---------- sample palette ----------
function buildPalette(c, genre) {
  const { r, sr, cfg } = c, P = {};
  c.kickS = makeKick(cfg.kick, r, sr);
  P.hatC = [0, 1, 2].map(() => makeHat(r, sr, genre === 'dark' ? 0.03 : 0.022, genre === 'hard' ? 8500 : 7200, 0.09));
  P.hatO = [0, 1].map(() => makeHat(r, sr, genre === 'hard' ? 0.1 : 0.16, 6200, 0.35));
  P.metalC = [0, 1].map((i) => makeMetalHat(r, sr, 0.03, 160 + i * 25, 0.12));
  P.metalO = [makeMetalHat(r, sr, 0.14, 175, 0.5)];
  P.clap = makeClap(r, sr); P.snare = makeSnare(r, sr, 185); P.rim = makeRim(r, sr);
  P.tomHi = makeTom(sr, 260, 175, 0.09); P.tomLo = makeTom(sr, 150, 95, 0.14); P.tomMid = makeTom(sr, 200, 130, 0.11);
  P.impact = makeImpact(r, sr);
  P.metal = [[330, [1, 1.47, 2.09, 2.56, 3.17]], [520, [1, 1.59, 2.14, 2.92, 3.6]], [880, [1, 1.38, 2.0, 2.71, 3.9]]].map(([b, rt]) => makeMetal(r, sr, b, 0.09, rt));
  P.clang = [[210, 0.9], [145, 1.3], [320, 0.7]].map(([b, d]) => makeMetal(r, sr, b, d, [1, 2.76, 5.4, 8.93, 13.34, 18.64]));
  P.noiseHit = makeNoiseHit(r, sr, 2600, 2, 0.14, 0.04);
  return P;
}

// ---------- shared drum helpers ----------
const pick = (r, a) => a[Math.floor(r() * a.length)];
function hatsStandard(c, P, b, plan, o) {
  const { r } = c, sw = c.cfg.swing;
  for (let s = 0; s < 16; s++) {
    if (plan.hatC && (s & 1) && o.closed) c.stamp(pick(r, o.closedSet), c.at(b, s, sw), o.closed * (0.7 + 0.3 * r()) * (plan.hatC === 0.5 ? 0.6 : 1), (s % 4 === 1 ? -0.25 : 0.25));
    if (plan.hatO && s % 4 === 2) c.stamp(pick(r, o.openSet), c.at(b, s, sw), o.open, 0.1);
  }
}
function snareRoll(c, P, b, plan, sample) {
  if (!plan.roll) return;
  const R = Math.min(plan.name === 'build' ? 4 : 2, plan.len), ri = plan.rel - (plan.len - R), stepSet = [];
  const dens = R === 4 ? [4, 2, 1, 1][ri] : [2, 1][ri];
  for (let s = 0; s < 16; s += dens) stepSet.push(s);
  stepSet.forEach((s, i) => c.stamp(sample, c.at(b, s), 0.22 + 0.5 * ((ri + (s / 16)) / R), (i & 1) ? 0.2 : -0.2));
}
function transitions(c, P, b, plan) {
  const bpmBar = 4 * 60 / c.bpm;
  if (plan.riser && plan.rel === plan.len - Math.min(plan.name === 'build' ? plan.len : 4, plan.len)) {
    const secs = Math.min(plan.name === 'build' ? plan.len : 4, plan.len) * bpmBar, [l, rr] = makeRiser(c.r, c.sr, secs, 260, 11000);
    c.stereo(l, rr, c.at(b, 0), 0.5);
  }
  if (plan.name === 'main' && plan.rel === 0) c.stamp(P.impact, c.at(b, 0), 0.55);
}

// ---------- genre builders (each handles one bar) ----------
function scaleSemis(mode) { return mode === 'phrygian' ? [0, 1, 3, 5, 7, 8, 10] : [0, 2, 3, 5, 7, 8, 10]; }
function bassBase(c, oct) { return oct + c.pc; } // MIDI

function seedPatterns(c, genre) { // seeded per-track patterns (made once, in a fixed order)
  const { r } = c, pat = {};
  pat.perc = Array.from({ length: 32 }, () => r() < 0.28);
  pat.bass = Array.from({ length: 4 }, () => Array.from({ length: 16 }, (_, s) => (s % 4 === 2 ? 1 : (s % 4 !== 0 && r() < 0.55 ? 1 : 0))));
  pat.deg = Array.from({ length: 16 }, () => pick(r, [0, 0, 0, 0, 0, 3, 7, 12, 10, 5]));
  pat.acid = Array.from({ length: 16 }, () => (r() < 0.78 ? pick(r, [0, 0, 0, 3, 5, 7, 10, 12, 12, 15]) : null));
  pat.slide = Array.from({ length: 16 }, () => r() < 0.3);
  pat.stab = [pick(r, [3, 6, 7]), pick(r, [10, 11, 14])];
  pat.psyOct = [[0, 0, 12], [0, 12, 0], [0, 0, 7], [0, 5, 12]];
  pat.gate = Array.from({ length: 16 }, () => r() < 0.4);
  return pat;
}

function barGroove(c, P, pat, b, plan) {
  const { r, sr, s16 } = c, sw = 0.58;
  const hs = { closed: 0.34, closedSet: P.hatC, open: 0.5, openSet: P.hatO };
  hatsStandard(c, P, b, plan, hs);
  if (plan.clap) for (const s of [4, 12]) c.stamp(P.clap, c.at(b, s), 0.62, 0.05);
  if (plan.perc) for (let s = 0; s < 16; s++) if (pat.perc[(b % 2) * 16 + s]) c.stamp([P.tomHi, P.tomMid, P.tomLo][(s + b) % 3], c.at(b, s, sw), 0.26 * plan.perc, ((s % 3) - 1) * 0.45);
  snareRoll(c, P, b, plan, P.clap);
  if (plan.bass) { // rolling bass: only off-kick 16ths, swung with the hats
    const base = bassBase(c, 36), pt = pat.bass[b % 4];
    for (let s = 0; s < 16; s++) if (pt[s]) {
      const semi = pat.deg[(s + (b % 2) * 5) % 16], fr = mtof(base + semi);
      c.bassNote(c.at(b, s, sw), { freq: fr, dur: s16 * 0.78, wave: 'saw', sub: 0.55, fc: 150 * plan.open, fcPeak: 760 * plan.open, fd: 0.07, q: 1.3, amp: 0.5, drive: 1.6, detune: 6 });
    }
  }
  if (plan.music && !plan.breakMode) { // minor-7 plucks on the offbeats, dotted-8th delay
    const st = (b % 2 === 0) ? pat.stab : [pat.stab[1]];
    for (const s of st) c.chordTop(c.at(b, s, sw), 48 + c.pc, [0, 3, 7, 10, 14].map((x) => x + (plan.second && b % 4 === 3 ? 12 : 0)), { dur: 0.1, wave: 'saw', fc: 900, fcPeak: 3200, fd: 0.09, q: 1.1, amp: 0.05 * plan.music, decay: 0.12, rel: 0.05 }, 9);
  }
  if (plan.breakMode && b % 4 === 0) padChord(c, b, [0, 3, 7, 10, 14], 48 + c.pc, 0.07, 1000, 4, 12);
}
function padChord(c, b, semis, baseMidi, amp, fc, bars, width) {
  const dur = bars * 4 * 60 / c.bpm;
  c.chordTop(c.at(b, 0), baseMidi, semis, { dur, att: Math.min(1.2, dur * 0.25), rel: 1.0, wave: 'saw', fc, q: 0.8, amp, detune: 7 }, width);
}

function barHard(c, P, pat, b, plan) {
  const { r, s16 } = c;
  hatsStandard(c, P, b, plan, { closed: 0.3, closedSet: P.hatC, open: 0.72, openSet: P.hatO });
  if (plan.clap) { for (const s of [4, 12]) { c.stamp(P.snare, c.at(b, s), 0.52); c.stamp(P.clap, c.at(b, s), 0.4); } if (plan.second && b % 4 === 3) c.stamp(P.rim, c.at(b, 15), 0.45); }
  if (plan.perc) for (const s of [7, 15]) if (r() < 0.45 * plan.perc) c.stamp(P.rim, c.at(b, s), 0.32, s === 7 ? -0.3 : 0.3);
  snareRoll(c, P, b, plan, P.snare);
  if (plan.bass) { // rumble: a saturated sub swell on the three 16ths after every kick; the sidechain shapes it
    const f = mtof(24 + 12 + c.pc - 12 + (c.pc < 5 ? 12 : 0));
    for (let beat = 0; beat < 4; beat++) c.bassNote(c.at(b, beat * 4 + 1), { freq: f, dur: s16 * 3.1, wave: 'saw', sub: 0.9, fc: 170 * (0.5 + 0.5 * plan.open), q: 0.8, amp: 0.6, drive: 2.4, att: 0.012, rel: 0.03, detune: 5 });
  }
  if (plan.music && !plan.breakMode && (b % 2 === 0 || plan.second)) { // screech: distorted resonant lead, phrygian
    const sc = scaleSemis('phrygian'), s0 = [3, 7, 11][(b >> 1) % 3];
    for (const [i, s] of (plan.second ? [s0, s0 + 4] : [s0]).entries()) {
      const semi = sc[(b + i * 2) % 7], fr = mtof(60 + c.pc + semi + (i ? 12 : 0));
      c.topNote(c.at(b, s), { freq: fr, glideFrom: fr * 1.12, glideT: 0.04, dur: s16 * 1.7, wave: 'saw', fc: 1100, fcPeak: 4200, fd: 0.16, q: 4.5, amp: 0.1, drive: 3.2, detune: 14, rel: 0.05 }, 5);
    }
  }
  if (plan.breakMode && b % 4 === 0) padChord(c, b, [0, 1, 7, 12], 36 + c.pc, 0.09, 800, 4, 10);
}

function barPsy(c, P, pat, b, plan) {
  const { r, sr, s16 } = c;
  hatsStandard(c, P, b, plan, { closed: 0.26, closedSet: P.hatC, open: 0.55, openSet: P.hatO });
  if (plan.clap) { c.stamp(P.clap, c.at(b, 12), 0.45, 0.05); if (b % 4 === 3) c.stamp(P.rim, c.at(b, 7), 0.28, -0.3); }
  if (plan.perc) for (let s = 0; s < 16; s++) if (pat.perc[(b % 2) * 16 + s] && s % 4) c.stamp(P.tomHi, c.at(b, s), 0.18 * plan.perc, ((s % 3) - 1) * 0.5);
  snareRoll(c, P, b, plan, P.clap);
  const base = bassBase(c, c.pc < 7 ? 48 : 36);
  if (plan.bass) { // rolling psy bass: three plucks after every kick, octave-jumping, resonant filter
    const oc = pat.psyOct[((b >> 1) + (b % 8 === 7 ? 1 : 0)) % 4];
    for (let beat = 0; beat < 4; beat++) for (let k = 1; k <= 3; k++) {
      c.bassNote(c.at(b, beat * 4 + k), { freq: mtof(base + oc[k - 1]), dur: s16 * 0.74, wave: 'saw', sub: 0.4, fc: 130 * plan.open, fcPeak: 1650 * plan.open, fd: 0.045, q: 3.2, amp: 0.47, drive: 1.5, att: 0.001, rel: 0.012 });
    }
  }
  if (plan.music && !plan.breakMode) { // acid line with slides, slowly opening cutoff
    const lfo = 0.5 + 0.5 * Math.sin(TAU * (b + 0.0) / 8), prev = (s) => pat.acid[(s + 15) % 16];
    for (let s = 0; s < 16; s++) {
      const d = pat.acid[s]; if (d === null) continue;
      const semi = d, fr = mtof(base + 24 + semi), pd = prev(s);
      const sl = pat.slide[s] && pd !== null ? mtof(base + 24 + pd) : 0;
      c.topNote(c.at(b, s), { freq: fr, glideFrom: sl, glideT: 0.035, dur: s16 * (pat.slide[s] ? 1.15 : 0.7), wave: 'saw', fc: 260 + 600 * lfo, fcPeak: 1100 + 2600 * lfo * plan.music, fd: 0.13, q: 8, amp: 0.1 * (s % 4 === 0 ? 1.35 : 1), drive: 2.2, rel: 0.02 });
    }
    if (r() < 0.35) { // zap
      const s = Math.floor(r() * 16);
      c.topNote(c.at(b, s), { freq: 420, glideFrom: 3300, glideT: 0.07, dur: 0.16, wave: 'sine', fc: 9000, q: 0.7, amp: 0.07, rel: 0.05 }, 0);
    }
  }
  if (plan.breakMode) { // arpeggiated plucks + pad
    const arp = [0, 7, 12, 15, 19, 15, 12, 7];
    for (let s = 0; s < 16; s += 2) if (plan.rel >= 2) c.topNote(c.at(b, s), { freq: mtof(base + 24 + arp[(s / 2 + b) % 8]), dur: s16 * 1.3, wave: 'saw', fc: 700, fcPeak: 3600, fd: 0.09, q: 2.5, amp: 0.07, decay: 0.2, rel: 0.05 }, 8);
    if (b % 4 === 0) padChord(c, b, [0, 7, 12, 15], base + 12, 0.06, 1100, 4, 14);
  }
}

function barIndustrial(c, P, pat, b, plan) {
  const { r, s16 } = c;
  const hs = { closed: 0.3, closedSet: P.metalC, open: 0.42, openSet: P.metalO };
  hatsStandard(c, P, b, plan, hs);
  if (plan.clap) { for (const s of [4, 12]) c.stamp(P.snare, c.at(b, s), 0.55); if (b % 2 === 1) c.stamp(P.rim, c.at(b, 10), 0.3, 0.3); }
  if (plan.perc) for (let s = 0; s < 16; s++) if (pat.perc[(b % 2) * 16 + s]) c.stamp(P.metal[(s + b) % 3], c.at(b, s), 0.34 * plan.perc, (((s * 7) % 5) - 2) * 0.28);
  if (plan.music && !plan.breakMode) {
    for (let s = 0; s < 16; s++) if (pat.gate[s] && s % 4) c.stampTop(P.noiseHit, c.at(b, s), 0.2, (s % 2 ? -0.5 : 0.5));
    if (b % 4 === 0) c.stampTop(P.clang[b % 3], c.at(b, 0), 0.34, (b % 8 === 0 ? -0.4 : 0.4));
    if (plan.second && b % 8 === 6) c.stampTop(P.clang[(b + 1) % 3], c.at(b, 10), 0.3, 0.2);
  }
  snareRoll(c, P, b, plan, P.snare);
  if (plan.bass) { // distorted bit-crushed stabs on the off-8ths
    const base = bassBase(c, 36 + (c.pc < 4 ? 12 : 0));
    for (const s of [2, 6, 10, 14, ...(b % 4 === 3 ? [15] : [])]) {
      const semi = pat.deg[(s + b) % 16] % 13;
      c.bassNote(c.at(b, s), { freq: mtof(base + semi), dur: s16 * 1.5, wave: 'square', sub: 0.4, fc: 330 * plan.open, fcPeak: 2100 * plan.open, fd: 0.09, q: 2.2, amp: 0.3, drive: 5, crush: 3, detune: 14, att: 0.002, rel: 0.02 });
    }
  }
  if (plan.breakMode) { // machine drone + sparse clangs
    if (b % 4 === 0) {
      const base = mtof(24 + c.pc), dur = 4 * 4 * 60 / c.bpm * 0.25 * 4;
      c.topNote(c.at(b, 0), { freq: base * 2, dur, att: 0.8, rel: 1.2, wave: 'saw', fc: 380, fcPeak: 380, q: 3, amp: 0.1, drive: 2.2, detune: 9 }, 12);
      c.stampTop(P.clang[(b >> 2) % 3], c.at(b, 0), 0.34, 0);
    }
    if (b % 4 === 2 && plan.rel > 3) c.stampTop(P.metal[b % 3], c.at(b, 6), 0.4, 0.3);
  }
}

function barDark(c, P, pat, b, plan) {
  const { r, s16 } = c, bpmBar = 4 * 60 / c.bpm;
  if (plan.hatC) for (const s of [2, 6, 10, 14]) c.stamp(pick(r, P.hatC), c.at(b, s), (s === 10 && b % 4 === 3 ? 0.4 : 0.26) * (plan.hatC === 0.5 ? 0.6 : 1), s % 8 === 2 ? -0.2 : 0.2);
  if (plan.hatO && b % 4 === 3) c.stamp(P.hatO[0], c.at(b, 10), 0.34, 0.15);
  if (plan.clap && b % 4 === 3) { c.stamp(P.rim, c.at(b, 12), 0.4, -0.2); c.stampTop(P.rim, c.at(b, 12), 0.2, 0.2); }
  if (plan.perc) for (let s = 0; s < 16; s++) if (pat.perc[(b % 2) * 16 + s] && s % 2 === 1 && r() < 0.55) c.stamp(P.tomLo, c.at(b, s), 0.2 * plan.perc, (s % 4 === 1 ? -0.4 : 0.4));
  snareRoll(c, P, b, plan, P.clap);
  if (plan.bass) { // deep rumble, soft and long
    const f = mtof(24 + c.pc + (c.pc < 5 ? 12 : 0));
    for (let beat = 0; beat < 4; beat++) c.bassNote(c.at(b, beat * 4 + 1), { freq: f, dur: s16 * 3.2, wave: 'saw', sub: 1.0, fc: 120 * (0.5 + 0.5 * plan.open), q: 0.7, amp: 0.55, drive: 1.8, att: 0.014, rel: 0.04, detune: 4 });
  }
  const minorStab = [0, 3, 7, 12, 15];
  if (plan.music && !plan.breakMode) {
    if (b % 2 === 0 && (b % 8 !== 6)) c.chordTop(c.at(b, pat.stab[b % 4 === 0 ? 0 : 1]), 48 + c.pc, minorStab, { dur: 0.3, att: 0.004, rel: 0.25, wave: 'saw', fc: 380, fcPeak: 1500, fd: 0.18, q: 1.5, amp: 0.05, detune: 6 }, 16);
    if (b % 4 === 0) padChord(c, b, [0, 7, 12, 19], 36 + c.pc, 0.035 * plan.music, 520, 4, 12);
  }
  if (plan.breakMode) {
    if (b % 4 === 0) { padChord(c, b, [0, 3, 7, 10], 36 + c.pc, 0.08, 650, 4, 14); c.bassNote(c.at(b, 0), { freq: mtof(24 + c.pc), dur: bpmBar * 4 * 0.98, wave: 'sine', amp: 0.38, att: 0.6, rel: 0.8, fc: 200 }); }
    if (plan.rel >= 8 && b % 2 === 1) c.chordTop(c.at(b, 6), 60 + c.pc, [0, 3, 7], { dur: 0.25, rel: 0.3, wave: 'saw', fc: 500, fcPeak: 1800, fd: 0.2, q: 1.4, amp: 0.045, detune: 7 }, 14);
  }
}

const BUILDERS = { groove: barGroove, hard: barHard, psy: barPsy, industrial: barIndustrial, dark: barDark };

// ---------- mixdown ----------
function sidechainMix(c) {
  const { N, sr, kicks } = c, d = c.cfg.duck, L = c.master[0], R = c.master[1], bass = c.bass, tl = c.top[0], tr = c.top[1];
  const att = Math.round(0.002 * sr), dec = Math.exp(-1 / (d.tau * sr));
  let ki = -1, env = 0, since = 1e9;
  kicks.sort((a, b) => a - b);
  for (let i = 0; i < N; i++) {
    while (ki + 1 < kicks.length && kicks[ki + 1] - att <= i) { ki++; since = 0; env = 1; }
    let e = 0;
    if (ki >= 0) {
      const rampIn = Math.min(1, (i - (kicks[ki] - att)) / att);
      e = Math.exp(-Math.max(0, i - kicks[ki]) / (d.tau * sr)) * rampIn;
    }
    const gb = 1 - d.bass * e, gt = 1 - d.top * e;
    const b = bass[i] * gb;
    L[i] += b + tl[i] * gt; R[i] += b + tr[i] * gt;
  }
}
/** 16-bit copy of the stems (what a deck holds: half the memory, ~160 MB for a 3:45 track). Divide by 32768 to read. */
export function quantiseStems(stems) {
  const q = (a) => { const o = new Int16Array(a.length); for (let i = 0; i < a.length; i++) { const v = a[i] * 32767; o[i] = v > 32767 ? 32767 : v < -32767 ? -32767 : Math.round(v); } return o; };
  const out = {};
  for (const n of STEM_NAMES) { out[n] = { left: q(stems[n].left), right: q(stems[n].right) }; }
  return out;
}
// Same ducking as sidechainMix, but each part stays on its own: drums (everything stamped on the master bus, kick included),
// bass (mono), melody (the dry top bus) and fx (delay + reverb of the top bus). Returns pre-filter stereo arrays.
function stemParts(c, drums, dry, wet) {
  const { N, sr, kicks } = c, d = c.cfg.duck, att = Math.round(0.002 * sr);
  const bassGain = new Float32Array(N), topGain = new Float32Array(N); let ki = -1;
  for (let i = 0; i < N; i++) {
    while (ki + 1 < kicks.length && kicks[ki + 1] - att <= i) ki++;
    let e = 0; if (ki >= 0) e = Math.exp(-Math.max(0, i - kicks[ki]) / (d.tau * sr)) * Math.min(1, (i - (kicks[ki] - att)) / att);
    bassGain[i] = 1 - d.bass * e; topGain[i] = 1 - d.top * e;
  }
  const bass = new Float32Array(N); for (let i = 0; i < N; i++) bass[i] = c.bass[i] * bassGain[i];
  const duck = (src) => { const o = new Float32Array(N); for (let i = 0; i < N; i++) o[i] = src[i] * topGain[i]; return o; };
  return {
    drums: [drums[0], drums[1]], bass: [bass, bass],
    melody: [duck(dry[0]), duck(dry[1])], fx: [duck(wet[0]), duck(wet[1])],
  };
}
function highpass(buf, fc, sr) { const f = new SVF(); f.set(Math.tan(Math.PI * fc / sr), Math.SQRT2); for (let i = 0; i < buf.length; i++) { f.tick(buf[i]); buf[i] = f.hp; } }
function finalise(c, parts) {
  const { sr } = c, L = c.master[0], R = c.master[1], N = L.length;
  highpass(L, 26, sr); highpass(R, 26, sr);
  let preL = null, preR = null;
  if (parts) { // the master filter is linear, so each stem is filtered alone; the saturator/limiter are not, so keep the pre-sat sum
    for (const n of STEM_NAMES) { const [a, b] = parts[n]; highpass(a, 26, sr); if (b !== a) highpass(b, 26, sr); }
    preL = L.slice(); preR = R.slice();
  }
  const sat = c.cfg.master.sat;
  if (sat > 1) for (let i = 0; i < N; i++) { L[i] = Math.tanh(L[i] * sat) / Math.tanh(sat); R[i] = Math.tanh(R[i] * sat) / Math.tanh(sat); }
  const fi = Math.floor(0.03 * sr); for (let i = 0; i < fi; i++) { const g = i / fi; L[N - 1 - i] *= g; R[N - 1 - i] *= g; } // end fade
  let gainDb = TARGET_LUFS - measureLufs(L, R, sr), out = null, lufs = 0;
  for (let it = 0; it < 6; it++) {
    const g = Math.pow(10, gainDb / 20), oL = new Float32Array(N), oR = new Float32Array(N);
    for (let i = 0; i < N; i++) { oL[i] = softClip(L[i] * g); oR[i] = softClip(R[i] * g); }
    limitInPlace(oL, oR, CEILING, sr);
    lufs = measureLufs(oL, oR, sr); out = [oL, oR];
    const err = TARGET_LUFS - lufs;
    if (Math.abs(err) < 0.2) break;
    gainDb += err * 0.9;
  }
  let stems;
  if (parts) { // stem = filtered part x (final / pre-sat sum) per sample, so the four add back to the mix
    stems = {}; for (const n of STEM_NAMES) stems[n] = { left: new Float32Array(N), right: new Float32Array(N) };
    const ratio = (pre, fin, ch) => {
      let g = 1; const eps = 1e-5;
      for (let i = 0; i < N; i++) {
        if (Math.abs(pre[i]) > eps) g = fin[i] / pre[i];
        for (const n of STEM_NAMES) { const side = ch ? 'right' : 'left'; stems[n][side][i] = parts[n][ch][i] * g; }
      }
    };
    ratio(preL, out[0], 0); ratio(preR, out[1], 1);
  }
  return { left: out[0], right: out[1], lufs, stems };
}

function waveformPeaks(L, R, sr) {
  const per = 50, win = Math.floor(sr / per), n = Math.ceil(L.length / win);
  const mn = new Float32Array(n), mx = new Float32Array(n), low = new Float32Array(n), f = new SVF(); f.set(Math.tan(Math.PI * 160 / sr), Math.SQRT2);
  for (let w = 0; w < n; w++) {
    let lo = 0, hi = 0, e = 0; const a = w * win, z = Math.min(L.length, a + win);
    for (let i = a; i < z; i++) { const m = (L[i] + R[i]) * 0.5; if (m < lo) lo = m; if (m > hi) hi = m; const y = f.tick(m); e += y * y; }
    mn[w] = lo; mx[w] = hi; low[w] = Math.sqrt(e / Math.max(1, z - a));
  }
  return { perSecond: sr / win, min: mn, max: mx, low };
}

// ---------- public ----------
export function renderTrackData(genre, seed = 1, opts = {}) {
  const c = makeCtx(genre, seed, opts), P = buildPalette(c, genre), pat = seedPatterns(c, genre), build = BUILDERS[genre];
  for (let b = 0; b < c.bars; b++) {
    const plan = planBar(c.secOfBar[b]);
    if (plan.kick) for (let s = 0; s < 16; s += 4) { if (plan.name === 'build' && plan.rel === plan.len - 1 && s === 12) continue; c.kick(c.at(b, s)); }
    transitions(c, P, b, plan);
    build(c, P, pat, b, plan);
    if (opts.onProgress && (b & 3) === 0) opts.onProgress(b / c.bars * 0.8);
  }
  const dry = opts.stems ? [c.top[0].slice(), c.top[1].slice()] : null, drums = opts.stems ? [c.master[0].slice(), c.master[1].slice()] : null;
  applyFX(c.top[0], c.top[1], c.sr, { delay: { ...c.cfg.fx.delay, time: c.s16 * 3 }, reverb: c.cfg.fx.reverb });
  if (opts.onProgress) opts.onProgress(0.85);
  let parts = null;
  if (opts.stems) { const wet = [c.top[0].map((v, i) => v - dry[0][i]), c.top[1].map((v, i) => v - dry[1][i])]; parts = stemParts(c, drums, dry, wet); }
  sidechainMix(c);
  const { left, right, lufs, stems } = finalise(c, parts);
  if (opts.onProgress) opts.onProgress(0.97);
  let pk = 0; for (let i = 0; i < left.length; i++) pk = Math.max(pk, Math.abs(left[i]), Math.abs(right[i]));
  const beats = new Float64Array(c.bars * 4); for (let i = 0; i < beats.length; i++) beats[i] = i * 60 / c.bpm;
  const key = { root: NOTE_NAMES[c.pc], pc: c.pc, mode: 'minor', name: `${NOTE_NAMES[c.pc]} minor`, camelot: camelotFor(c.pc) };
  return {
    genre, seed, name: trackName(genre, seed), bpm: c.bpm, key, sampleRate: c.sr, duration: left.length / c.sr,
    left, right, lufs, stems, peakDb: 20 * Math.log10(pk),
    beatgrid: { bpm: c.bpm, offset: 0, beatLength: 60 / c.bpm, barLength: 240 / c.bpm, beatsPerBar: 4, phraseBars: 8, bars: c.bars, beats, sections: c.secInfo },
    waveformPeaks: waveformPeaks(left, right, c.sr),
  };
}
