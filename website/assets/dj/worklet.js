// SURGE DJ — AudioWorklet processor: the whole console (decks, mixer, FX) runs here, sample-locked.
// Output 0 = master (stereo), output 1 = headphone cue (stereo). Input 0 = mic (optional).
import { Core } from './core.js';

class SurgeDjProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.core = new Core({ sr: sampleRate });
    const post = (t) => (d) => this.port.postMessage({ t, d });
    for (const ev of ['beat', 'kick', 'load', 'end', 'rec', 'trackmark']) this.core.on(ev, post(ev));
    let n = 0;
    this.core.on('frame', (s) => { this.port.postMessage({ t: 'frame', d: s }); if (++n % 6 === 0) this.port.postMessage({ t: 'state', d: this.core.getState() }); });
    this.port.onmessage = (e) => this.onMsg(e.data);
  }
  onMsg(m) {
    const c = this.core;
    switch (m.t) {
      case 'c': c.quiet = !!m.auto; try { c.dispatch(m.id, m.k, m.v); } finally { c.quiet = false; } break;
      case 'watch': if (m.on && !this.unwatch) this.unwatch = c.on('input', (d) => this.port.postMessage({ t: 'input', d })); else if (!m.on && this.unwatch) { this.unwatch(); this.unwatch = null; } break; // auto-mix wants to know when a person touches a control
      case 'setKey': { const tr = c.library[m.index]; if (tr) { tr.key = m.key; tr.manualKey = m.manualKey; } break; } // a person corrected a key
      case 'pcmtap': this.tap = m.on ? { L: new Float32Array(8192), R: new Float32Array(8192), n: 0 } : null; break;
      case 'addTrack': c.addTrack(m.track); break;
      case 'load': c.loadTrack(m.deck, m.index !== undefined ? c.library[m.index] : m.track, { play: !!m.play }); break;
      case 'preview': c.startPreview(m.index !== undefined ? c.library[m.index] : m.track); break;
      case 'state': this.port.postMessage({ t: 'state', d: c.getState() }); break;
      case 'ping': this.port.postMessage({ t: 'pong', d: { sr: sampleRate, t: c.t } }); break;
    }
  }
  process(inputs, outputs) {
    const m = outputs[0], h = outputs[1], n = m[0].length;
    this.core.ext.mic = inputs[0] && inputs[0][0] ? inputs[0][0] : null;
    this.core.process(m[0], m[1] || m[0], h ? h[0] : new Float32Array(n), h ? h[1] || h[0] : new Float32Array(n), n);
    const tp = this.tap; // set recorder: the master bus, in 8192-frame blocks, handed to the page (which does the 16-bit WAV, tracklist and exclusions)
    if (tp) { const r = m[1] || m[0]; for (let i = 0; i < n; i++) { tp.L[tp.n] = m[0][i]; tp.R[tp.n] = r[i]; if (++tp.n === tp.L.length) { this.port.postMessage({ t: 'pcm', d: { L: tp.L, R: tp.R } }, [tp.L.buffer, tp.R.buffer]); tp.L = new Float32Array(8192); tp.R = new Float32Array(8192); tp.n = 0; } } }
    return true;
  }
}
registerProcessor('surge-dj', SurgeDjProcessor);
