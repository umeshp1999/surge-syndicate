// SURGE DJ — effects: 6 Sound Colour FX (per channel) and 14 Beat FX (shared unit). DOM-free.
import { clamp } from './dsp.js';

export const COLOR_FX = ['space', 'dub_echo', 'sweep', 'noise', 'crush', 'filter'];
export const BEAT_FX = ['delay', 'echo', 'ping_pong', 'spiral', 'reverb', 'trans', 'filter', 'flanger', 'phaser', 'pitch', 'slip_roll', 'roll', 'vinyl_brake', 'helix'];
export const BEAT_FRACTIONS = [1 / 16, 1 / 8, 1 / 4, 1 / 2, 3 / 4, 1, 2, 4, 8, 16, 32, 64];

// ---- helpers
class Ring {
  constructor(n) { this.b = new Float32Array(n); this.n = n; this.w = 0; }
  write(x) { this.b[this.w] = x; this.w = (this.w + 1) % this.n; }
  read(d) { // d samples back, linear interpolation
    let p = this.w - 1 - d; while (p < 0) p += this.n;
    const i = Math.floor(p), f = p - i; return this.b[i % this.n] * (1 - f) + this.b[(i + 1) % this.n] * f;
  }
}
class Svf { // TPT state-variable filter (stereo state)
  constructor() { this.s = new Float64Array(4); this.lp = 0; this.bp = 0; this.hp = 0; this.fc = -1; this.q = -1; }
  tick(ch, x, fc, q, sr) {
    if (fc !== this.fc || q !== this.q) {
      this.fc = fc; this.q = q; const g = Math.tan(Math.PI * clamp(fc, 10, sr * 0.45) / sr), k = 1 / q;
      this.a1 = 1 / (1 + g * (g + k)); this.a2 = g * this.a1; this.a3 = g * this.a2; this.k = k;
    }
    const o = ch * 2, v3 = x - this.s[o + 1];
    const v1 = this.a1 * this.s[o] + this.a2 * v3, v2 = this.s[o + 1] + this.a2 * this.s[o] + this.a3 * v3;
    this.s[o] = 2 * v1 - this.s[o]; this.s[o + 1] = 2 * v2 - this.s[o + 1];
    this.lp = v2; this.bp = v1; this.hp = x - this.k * v1 - v2;
  }
}
class Freeverb {
  constructor(sr, spread = 0) {
    const k = sr / 44100, ct = [1116, 1188, 1277, 1356].map((n) => Math.round((n + spread) * k)), at = [556, 441].map((n) => Math.round((n + spread) * k));
    this.c = ct.map((n) => ({ b: new Float32Array(n), i: 0, s: 0 })); this.a = at.map((n) => ({ b: new Float32Array(n), i: 0 }));
  }
  tick(x, fb = 0.84, damp = 0.3) {
    let o = 0;
    for (const c of this.c) {
      const y = c.b[c.i]; c.s = y * (1 - damp) + c.s * damp; c.b[c.i] = x * 0.15 + c.s * fb; c.i = (c.i + 1) % c.b.length; o += y;
    }
    for (const a of this.a) { const y = a.b[a.i]; a.b[a.i] = o + y * 0.5; a.i = (a.i + 1) % a.b.length; o = y - o; }
    return o;
  }
}

// ---------------------------------------------------------------- Sound Colour FX
export class ColorFx {
  constructor(sr) {
    this.sr = sr;
    this.f = [new Svf(), new Svf()]; this.f2 = [new Svf(), new Svf()];
    this.dl = [new Ring(sr * 2), new Ring(sr * 2)]; this.fbf = [new Svf(), new Svf()];
    this.rv = [new Freeverb(sr, 0), new Freeverb(sr, 23)]; this.rvf = [new Svf(), new Svf()];
    this.hold = [0, 0]; this.hc = [0, 0]; this.env = [0, 0]; this.gate = [1, 1]; this.seed = 22222;
  }
  noise() { this.seed = (this.seed * 1664525 + 1013904223) >>> 0; return this.seed / 2147483648 - 1; }
  // type: index into COLOR_FX or -1; amt: -1..1 (colour knob around centre); param: 0..1
  tick(ch, x, type, amt, param, beatSec) {
    const a = Math.abs(amt); if (type < 0 || a < 0.02) { if (type === 1) this.dl[ch].write(x); return x; }
    const sr = this.sr;
    switch (type) {
      case 5: { // FILTER: CCW low-pass, CW high-pass, param = resonance
        const q = 0.7 + param * 5;
        if (amt < 0) { const fc = 18000 * Math.pow(60 / 18000, a); this.f[ch].tick(ch, x, fc, q, sr); return this.f[ch].lp; }
        const fc = 20 * Math.pow(9000 / 20, a); this.f[ch].tick(ch, x, fc, q, sr); return this.f[ch].hp;
      }
      case 4: { // CRUSH: CCW heavier crush, CW crush through high-pass; param = wet level
        const bits = 16 - a * 12, step = Math.pow(2, bits - 1), dsf = 1 + Math.floor(a * a * 24);
        if (++this.hc[ch] >= dsf) { this.hc[ch] = 0; this.hold[ch] = Math.round(x * step) / step; }
        const wet = 0.4 + 0.6 * param; let c = this.hold[ch];
        if (amt > 0) { this.f[ch].tick(ch, c, 100 * Math.pow(40, a), 0.7, sr); c = this.f[ch].hp; }
        return x * (1 - wet * a) + c * wet * a * 1.0;
      }
      case 3: { // NOISE: filtered white noise; CCW lower cutoff, CW higher; param = noise volume
        const fc = amt < 0 ? 300 + 3000 * (1 - a) : 1500 + 8000 * a; this.f[ch].tick(ch, this.noise(), fc, 0.9, sr);
        const nz = amt < 0 ? this.f[ch].lp : this.f[ch].hp; return x + nz * (0.04 + 0.5 * param) * a;
      }
      case 2: { // SWEEP: CCW gate, CW band-pass narrowing; param = level
        if (amt < 0) {
          const ax = Math.abs(x); this.env[ch] += (ax - this.env[ch]) * (ax > this.env[ch] ? 0.01 : 0.0005);
          const thr = a * (0.05 + 0.25 * param); const tg = this.env[ch] > thr ? 1 : 1 - 0.9 * a;
          this.gate[ch] += (tg - this.gate[ch]) * 0.002; return x * this.gate[ch];
        }
        const fc = 600 * Math.pow(8, a * 0.5), q = 0.7 + a * 7; this.f[ch].tick(ch, x, fc, q, sr);
        return x * (1 - a) + this.f[ch].bp * (0.5 + 0.8 * param) * (1 + a * 2) * a + x * 0;
      }
      case 1: { // DUB ECHO: decaying echo; CCW mids, CW highs; param = feedback
        const t = clamp(beatSec * 0.75, 0.05, 1.9) * sr, tap = this.dl[ch].read(t);
        if (amt < 0) { this.fbf[ch].tick(ch, tap, 900, 0.8, sr); this.fbf[ch].lp = this.fbf[ch].bp; } else this.fbf[ch].tick(ch, tap, 2500, 0.7, sr);
        const w = amt < 0 ? this.fbf[ch].lp : this.fbf[ch].hp;
        this.dl[ch].write(x + w * (0.25 + 0.65 * param)); return x + w * a * 1.2;
      }
      case 0: { // SPACE: reverb; CCW mids+highs, CW mids+lows; param = feedback
        const rv = this.rv[ch].tick(x, 0.7 + 0.27 * param, 0.35);
        if (amt < 0) { this.rvf[ch].tick(ch, rv, 350, 0.7, sr); return x * (1 - a * 0.3) + this.rvf[ch].hp * a * 2.2; }
        this.rvf[ch].tick(ch, rv, 3500, 0.7, sr); return x * (1 - a * 0.3) + this.rvf[ch].lp * a * 2.2;
      }
    }
    return x;
  }
}

// ---------------------------------------------------------------- Beat FX (one unit, applied to CH1, CH2 or MASTER)
export class BeatFx {
  constructor(sr) {
    this.sr = sr; const n = Math.floor(sr * 6);
    this.ring = [new Ring(n), new Ring(n)]; this.ring2 = [new Ring(n), new Ring(n)];
    this.type = 0; this.timeSec = 0.5; this.level = 0.5; this.on = false; this.act = 0;
    this.f = [new Svf(), new Svf()]; this.fb = [new Svf(), new Svf()];
    this.rv = [new Freeverb(sr, 0), new Freeverb(sr, 23)];
    this.t = 0; this.gate = 1; this.ap = [new Float64Array(8), new Float64Array(8)];
    this.roll = [new Float32Array(sr * 4), new Float32Array(sr * 4)]; this.rollLen = 0; this.rp = 0; this.speed = 1; this.bp = 0; this.gph = 0;
    this.prevOn = false; this.oL = 0; this.oR = 0; this.fbL = 0; this.fbR = 0;
  }
  tick(xl, xr) {
    const k = 1 / (0.005 * this.sr);
    this.act += ((this.on ? 1 : 0) - this.act) * k * 4;
    if (this.act < 0.0005 && !this.on) { this.ring[0].write(xl); this.ring[1].write(xr); this.oL = xl; this.oR = xr; this.prevOn = false; this.rollLen = 0; return; }
    this._run(xl, xr);
    const a = Math.min(1, this.act); this.oL = xl * (1 - a) + this.oL * a; this.oR = xr * (1 - a) + this.oR * a;
  }
  _run(xl, xr) {
    const sr = this.sr;
    const edgeOn = this.on && !this.prevOn; this.prevOn = this.on;
    const lvl = this.level, T = clamp(this.timeSec, 0.001, 4), D = T * sr, ty = this.type;
    this.t += 1 / sr;
    const ml = this.ring[0], mr = this.ring[1];
    let wl = 0, wr = 0, mix = lvl, full = false;
    switch (ty) {
      case 0: case 1: { // DELAY / ECHO
        const tl = ml.read(D), tr = mr.read(D), fb = ty === 0 ? 0.35 : 0.6;
        if (ty === 1) { this.fb[0].tick(0, tl, 4000, 0.7, sr); this.fb[1].tick(1, tr, 4000, 0.7, sr); wl = this.fb[0].lp; wr = this.fb[1].lp; } else { wl = tl; wr = tr; }
        ml.write(xl + wl * fb); mr.write(xr + wr * fb); this.oL = xl * (1 - mix) + wl * mix * 1.2; this.oR = xr * (1 - mix) + wr * mix * 1.2; return;
      }
      case 2: { // PING PONG
        const tl = ml.read(D), tr = mr.read(D), mid = 0.5 * (xl + xr);
        ml.write(mid + tr * 0.55); mr.write(tl); this.oL = xl * (1 - mix) + tl * mix * 1.2; this.oR = xr * (1 - mix) + tr * mix * 1.2; return;
      }
      case 3: { // SPIRAL: swirling modulated feedback delay
        const m = 1 + 0.012 * Math.sin(2 * Math.PI * 0.35 * this.t), tl = ml.read(D * m), tr = mr.read(D * (2 - m));
        this.fb[0].tick(0, tl, 600, 0.7, sr); this.fb[1].tick(1, tr, 600, 0.7, sr);
        ml.write(xl + this.fb[0].hp * 0.6); mr.write(xr + this.fb[1].hp * 0.6);
        this.oL = xl * (1 - mix) + tl * mix * 1.2; this.oR = xr * (1 - mix) + tr * mix * 1.2; return;
      }
      case 4: { // REVERB (time = decay)
        const fb = 0.7 + 0.28 * clamp(T / 4, 0, 1), rl = this.rv[0].tick(0.5 * (xl + xr), fb, 0.3), rr = this.rv[1].tick(0.5 * (xl + xr), fb, 0.3);
        ml.write(xl); mr.write(xr); this.oL = xl * (1 - mix * 0.5) + rl * mix * 2.5; this.oR = xr * (1 - mix * 0.5) + rr * mix * 2.5; return;
      }
      case 5: { // TRANS: beat-length gate
        const ph = (this.t / Math.max(T, 0.01)) % 1, tg = ph < 0.5 ? 1 : 0; this.gate += (tg - this.gate) * 0.01;
        ml.write(xl); mr.write(xr); const g = 1 - mix + mix * this.gate; this.oL = xl * g; this.oR = xr * g; return;
      }
      case 6: { // FILTER: cyclic resonant low-pass sweep (period = time)
        const lfo = 0.5 + 0.5 * Math.sin(2 * Math.PI * this.t / Math.max(T, 0.05)), fc = 250 * Math.pow(32, lfo);
        this.f[0].tick(0, xl, fc, 3, sr); this.f[1].tick(1, xr, fc, 3, sr); ml.write(xl); mr.write(xr);
        this.oL = xl * (1 - mix) + this.f[0].lp * mix; this.oR = xr * (1 - mix) + this.f[1].lp * mix; return;
      }
      case 7: { // FLANGER
        const lfo = 0.5 + 0.5 * Math.sin(2 * Math.PI * this.t / Math.max(T * 2, 0.1)), d = (0.0008 + 0.004 * lfo) * sr;
        const tl = ml.read(d), tr = mr.read(d); ml.write(xl + tl * 0.55); mr.write(xr + tr * 0.55);
        this.oL = xl * (1 - mix * 0.4) + tl * mix; this.oR = xr * (1 - mix * 0.4) + tr * mix; return;
      }
      case 8: { // PHASER: 4 swept first-order all-passes
        const lfo = 0.5 + 0.5 * Math.sin(2 * Math.PI * this.t / Math.max(T * 2, 0.1)), fc = 250 * Math.pow(12, lfo);
        const g = (Math.tan(Math.PI * fc / sr) - 1) / (Math.tan(Math.PI * fc / sr) + 1); ml.write(xl); mr.write(xr);
        const run = (ch, x) => { let y = x + this.ap[ch][7] * 0.4; for (let s = 0; s < 4; s++) { const v = g * y + this.ap[ch][s]; this.ap[ch][s] = y - g * v; y = v; } this.ap[ch][7] = y; return y; };
        const pl = run(0, xl), pr = run(1, xr); this.oL = xl * (1 - mix * 0.5) + pl * mix; this.oR = xr * (1 - mix * 0.5) + pr * mix; return;
      }
      case 9: { // PITCH: granular shifter, ratio 0.5 .. 2.0 from LEVEL (centre ~ 1/3 = unity)
        const ratio = 0.5 + 1.5 * lvl, G = 0.06 * sr; this.gph += (1 - ratio) / G; this.gph -= Math.floor(this.gph);
        const p1 = this.gph, p2 = (this.gph + 0.5) % 1, w1 = Math.sin(Math.PI * p1) ** 2, w2 = Math.sin(Math.PI * p2) ** 2;
        ml.write(xl); mr.write(xr);
        this.oL = ml.read(p1 * G) * w1 + ml.read(p2 * G) * w2; this.oR = mr.read(p1 * G) * w1 + mr.read(p2 * G) * w2; return;
      }
      case 10: case 11: { // SLIP ROLL / ROLL: capture the last `time` of input and loop it
        if (edgeOn || this.rollLen === 0) {
          this.rollLen = Math.min(Math.floor(D), this.roll[0].length); this.rp = 0;
          for (let i = 0; i < this.rollLen; i++) { this.roll[0][i] = ml.read(this.rollLen - 1 - i); this.roll[1][i] = mr.read(this.rollLen - 1 - i); }
        }
        wl = this.roll[0][this.rp]; wr = this.roll[1][this.rp]; this.rp = (this.rp + 1) % this.rollLen;
        ml.write(xl); mr.write(xr);
        const m = ty === 11 ? 1 : Math.max(mix, 0.5); this.oL = xl * (1 - m) + wl * m; this.oR = xr * (1 - m) + wr * m; return;
      }
      case 12: { // VINYL BRAKE: playback speed of the delayed signal falls to 0 over `time` (LEVEL = final speed)
        if (edgeOn || this.rollLen === 0) { this.rollLen = 1; this.speed = 1; this.bp = 0; }
        this.speed = Math.max(lvl * 0.2, this.speed - 1 / Math.max(D * 1.0, 1)); this.bp += 1 - this.speed; // samples behind real time
        const d = Math.min(this.bp, ml.n - 4);
        wl = ml.read(d); wr = mr.read(d); ml.write(xl); mr.write(xr); this.oL = wl; this.oR = wr; return;
      }
      case 13: { // HELIX: overlaid, slowly rotating taps
        const t1 = D, t2 = D * (1.5 + 0.2 * Math.sin(2 * Math.PI * 0.2 * this.t));
        const al = ml.read(t1), bl = ml.read(t2), ar = mr.read(t1), br = mr.read(t2);
        ml.write(xl + (al + bl) * 0.35); mr.write(xr + (ar + br) * 0.35);
        this.oL = xl * (1 - mix * 0.5) + (al * 0.8 + bl * 0.6) * mix; this.oR = xr * (1 - mix * 0.5) + (ar * 0.6 + br * 0.8) * mix; return;
      }
    }
  }
}
