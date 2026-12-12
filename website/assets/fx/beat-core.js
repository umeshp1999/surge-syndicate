/* SURGE beat bus core: DOM-free so it can be unit-tested (node --test beat-core.test.mjs).
   One shared kick envelope drives every visual (three.js uniforms, CSS vars, lattice).
   Flash safety (WCAG 2.3.1) is enforced HERE, not by each consumer:
   - at most `maxFlashes` accepted kicks per second (min gap 1/maxFlashes + 10 ms),
   - level() never exceeds `maxDelta` (a small luminance step, 0..1 of the full effect),
   - calm mode returns 0 always (no pulse, no strobe). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(); else root.SURGE_BEAT_CORE = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  function createBeatBus(opts) {
    const o = Object.assign({ bpm: 138, maxFlashes: 3, maxDelta: 0.22, tau: 0.09 }, opts || {});
    const minGap = 1 / o.maxFlashes + 0.01;
    let lastKick = -Infinity, calm = false;
    return {
      bpm: o.bpm,
      get calm() { return calm; },
      setCalm(v) { calm = !!v; },
      /** forget the last kick (the clock source changed, e.g. audio time to performance time) */
      reset() { lastKick = -Infinity; },
      /** register a kick at audio time t (seconds). Returns true if it became a visual pulse. */
      kick(t) { if (calm || t - lastKick < minGap) return false; lastKick = t; return true; },
      /** shared envelope 0..maxDelta at time t */
      level(t) {
        if (calm || t < lastKick) return 0;
        const v = o.maxDelta * Math.exp(-(t - lastKick) / o.tau);
        return v < 1e-4 ? 0 : v;
      },
      /** same envelope normalised 0..1 (for consumers that scale it themselves) */
      norm(t) { return this.level(t) / o.maxDelta; },
      maxDelta: o.maxDelta,
    };
  }
  /** calm default: a stored choice wins; otherwise prefers-reduced-motion users start calm */
  function initialCalm({ reduced, stored }) {
    if (stored === '1') return true; if (stored === '0') return false; return !!reduced;
  }
  return { createBeatBus, initialCalm };
});
