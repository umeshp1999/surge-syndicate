// SURGE DJ mic / line input: the DOM-free parts (node-tested). The page glue is mic-input.js.

export const DEFAULT_MIC = { muted: true, level: 0.5, hi: 0.5, lo: 0.5, echo: false, talkover: false };

/** Plain-words reason for a getUserMedia failure. */
export function micErrorMessage(err) {
  switch (err?.name) {
    case 'NotAllowedError': case 'SecurityError': return 'Microphone blocked. Allow it with the lock icon in the browser address bar, then press ENABLE again.';
    case 'NotFoundError': case 'DevicesNotFoundError': return 'No audio input found. Plug in a microphone or line-in device and press ENABLE.';
    case 'NotReadableError': case 'AbortError': return 'That input is busy. Another app may be using it: close it, then try again.';
    case 'OverconstrainedError': return 'That input is not available right now. Pick another from the list.';
    case 'NotSupportedError': return 'This browser cannot open an audio input here. It needs https or localhost.';
    default: return 'Could not open the audio input.';
  }
}

/** Panel settings -> [id, value] pairs for the console controls the worklet already implements. */
export function micControls(s) {
  return [
    ['mic.mode', s.muted ? 0 : s.talkover ? 2 : 1],
    ['mic.level1', s.level], ['mic.level2', s.level],   // the worklet sums both
    ['mic.eq_hi', s.hi], ['mic.eq_low', s.lo],
    ['bfx.select', 0], ['bfx.channel', 5],              // DELAY on the MIC channel
    ['bfx.onoff', s.echo ? 1 : 0],
  ];
}

export function peakDb(x) {
  let m = 0; for (let i = 0; i < x.length; i++) { const v = Math.abs(x[i]); if (v > m) m = v; }
  return m > 0 ? 20 * Math.log10(m) : -Infinity;
}

/**
 * Howl detector for the microphone. Feed it analyser byte spectra (one per animation frame).
 * Feedback is ONE narrow peak that stays in the same bin, is loud, and stands far above its surroundings.
 */
export class FeedbackWatch {
  constructor({ frames = 20, loud = 200, lead = 90, span = 12 } = {}) { Object.assign(this, { frames, loud, lead, span }); this.reset(); }
  reset() { this.count = 0; this.frequencyBin = -1; }
  push(spec) {
    let bin = 0, max = 0;
    for (let i = 1; i < spec.length; i++) if (spec[i] > max) { max = spec[i]; bin = i; }
    let sum = 0, n = 0;
    for (let i = Math.max(0, bin - this.span); i <= Math.min(spec.length - 1, bin + this.span); i++) if (Math.abs(i - bin) > 2) { sum += spec[i]; n++; }
    const around = n ? sum / n : 0;
    if (max >= this.loud && max - around >= this.lead && (this.frequencyBin < 0 || Math.abs(bin - this.frequencyBin) <= 1)) { this.count++; this.frequencyBin = bin; } else { this.count = 0; this.frequencyBin = max >= this.loud && max - around >= this.lead ? bin : -1; if (this.frequencyBin >= 0) this.count = 1; }
    return this.count >= this.frames;
  }
}
