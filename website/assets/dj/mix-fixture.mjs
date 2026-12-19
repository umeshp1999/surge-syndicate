// Test helper: builds engine-shaped states (same fields as core.js getState) for the coach and game tests. Not a test file.
export const SR = 44100;
/** s = mk({ t, xf, master, clip, d1:{...}, d2:{...}, ch1:{...}, ch2:{...} }) */
export function mk(o = {}) {
  const deck = (n, p = {}) => {
    const bpm = p.bpm ?? 128, len = p.len ?? SR * 240;
    return { n, name: `Track ${n}`, bpm, firstBeat: 0, bpmNow: p.bpmNow ?? bpm, pos: 0, len, seconds: len / SR, time: (p.pos ?? 0) / SR, cue: 0, playing: true,
      loop: { on: false }, sync: false, range: 0.06, tempoPos: 0, ...p };
  };
  const ch = (p = {}) => ({ input: 0, trim: 0.5, eq: [0.5, 0.5, 0.5], kill: [false, false, false], color: 0.5, cue: false, fader: 1, meter: 0.4, ...p });
  return { t: o.t ?? 0, master: 1, decks: [deck(1, o.d1), deck(2, o.d2)],
    mixer: { ch: [ch(o.ch1), ch(o.ch2)], xf: o.xf ?? 0.5, master: o.master ?? 0.7, clip: !!o.clip } };
}
/** Feed the same state shape for `secs` seconds at `dt`, letting `tweak(state, t)` change it each tick. Returns the last non-null result of fn. */
export function run(fn, secs, tweak, dt = 0.25, t0 = 0) {
  let last = null, out = [];
  for (let t = t0; t <= t0 + secs + 1e-9; t += dt) { const s = tweak(t); const r = fn(s); out.push(r); if (r) last = r; }
  return { last, out };
}
