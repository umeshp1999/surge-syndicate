// SURGE DJ — main-thread engine: AudioContext + AudioWorklet console, file decode (local only, nothing uploaded),
// crew-track manifest, recording (MediaRecorder, 60 s cap, local download), WebMIDI, event bus for visuals.
//
//   const dj = new SurgeDJ(); await dj.start();            // call from a user gesture
//   dj.press('d1.play'); dj.set('mix.crossfader', 0.3);       // every id in CONTROLS (core.js)
//   dj.on('beat' | 'kick' | 'frame' | 'bands' | 'state' | 'load' | 'rec' | 'midi', fn)
//   await dj.addTrack({name,bpm,firstBeat,L,R,sr}); dj.loadToDeck(1, index, {play:true});
//   await dj.loadFile(file); await dj.loadManifest(); dj.startRecording(); const rec = await dj.stopRecording();
import { CONTROLS } from './core.js';
import { analyze } from './dsp.js';
import { detectBpm } from './bpm-detect.js';
import { parseMidi, MidiMap, defaultMapping } from './midi-core.js';
import { resolveKey } from './suggest-core.js';

export { CONTROLS };
export const REC_LIMIT_S = 60;

export function computePeaks(L, R, buckets = 1200) {
  const p = new Float32Array(buckets), step = L.length / buckets;
  for (let b = 0; b < buckets; b++) { let m = 0; const s = Math.floor(b * step), e = Math.min(L.length, Math.floor((b + 1) * step)); for (let i = s; i < e; i += 8) { const v = Math.max(Math.abs(L[i]), Math.abs(R[i])); if (v > m) m = v; } p[b] = m; }
  return p;
}

export class SurgeDJ {
  constructor(opts = {}) {
    this.opts = opts; this.listeners = {}; this.state = null; this.library = []; this.ctx = null; this.node = null; this.midi = null; this.midiMap = null; this.rec = null; this.link = null; // link: midi-link.js (drive external DJ software)
    this.workletUrl = opts.workletUrl || new URL('./worklet.js', import.meta.url);
  }
  on(ev, fn) { (this.listeners[ev] ||= []).push(fn); return () => { this.listeners[ev] = this.listeners[ev].filter((f) => f !== fn); }; }
  emit(ev, d) { for (const f of this.listeners[ev] || []) { try { f(d); } catch (e) { console.error(e); } } }
  find(id) { return CONTROLS.find((c) => c.id === id); }
  async start() {
    if (this.ctx) { if (this.ctx.state === 'suspended') await this.ctx.resume(); return this; }
    const ctx = this.ctx = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'interactive' });
    await ctx.audioWorklet.addModule(this.workletUrl);
    const node = this.node = new AudioWorkletNode(ctx, 'surge-dj', { numberOfInputs: 1, numberOfOutputs: 2, outputChannelCount: [2, 2] });
    node.port.onmessage = (e) => this.onWorklet(e.data);
    this.master = ctx.createGain(); node.connect(this.master, 0, 0); this.master.connect(ctx.destination);
    this.analyser = ctx.createAnalyser(); this.analyser.fftSize = 1024; this.analyser.smoothingTimeConstant = 0.6; this.master.connect(this.analyser);
    this.cueDest = ctx.createMediaStreamDestination(); node.connect(this.cueDest, 1, 0); // headphone bus: routed to a chosen device by setCueDevice()
    this.recDest = ctx.createMediaStreamDestination(); this.master.connect(this.recDest);
    this.freq = new Uint8Array(this.analyser.frequencyBinCount); this.bandLoop();
    if (ctx.state === 'suspended') await ctx.resume();
    for (const t of this.library) node.port.postMessage({ t: 'addTrack', track: t._audio });
    return this;
  }
  onWorklet(m) {
    if (m.t === 'state') { this.state = m.d; this.emit('state', m.d); } else if (m.t === 'frame') { if (this.link?.external) return; // meters come from the software
      this.frame = m.d; this.emit('frame', m.d); } else this.emit(m.t, m.d);
  }
  bandLoop() {
    const run = () => { if (!this.ctx) return; this.analyser.getByteFrequencyData(this.freq); const n = 16, out = new Float32Array(n), bins = this.freq.length;
      for (let b = 0; b < n; b++) { const s = Math.floor(Math.pow(b / n, 2) * bins), e = Math.max(s + 1, Math.floor(Math.pow((b + 1) / n, 2) * bins)); let m = 0; for (let i = s; i < e; i++) m += this.freq[i]; out[b] = m / (e - s) / 255; }
      this.emit('bands', out); this.raf = requestAnimationFrame(run); };
    this.raf = requestAnimationFrame(run);
  }
  // ---- control surface (identical ids to core.js)
  send(id, k, v) { if (this.link?.intercept(id, k, v)) return; if (id === 'br.rating' && k === 'set') this.rate(...v); if (this.node) this.node.port.postMessage({ t: 'c', id, k, v }); }
  // the worklet holds its own copy of the library, so a rating is kept on both sides (_audio: re-sent on a late start)
  rate(index, stars) { const t = this.library[index]; if (!t) return; t.rating = t._audio.rating = Math.max(0, Math.min(5, stars | 0)); this.emit('library', this.library); }
  press(id) { this.send(id, 'press'); } release(id) { this.send(id, 'release'); } set(id, v) { this.send(id, 'set', v); } turn(id, d) { this.send(id, 'turn', d); }
  // auto-mix moves: same controls, tagged so the console does not count them as a person's hands
  sendAuto(id, k, v) { if (this.node) this.node.port.postMessage({ t: 'c', id, k, v, auto: true }); }
  watchInput(on) { if (this.node) this.node.port.postMessage({ t: 'watch', on: !!on }); }
  setPcmTap(on) { if (this.node) this.node.port.postMessage({ t: 'pcmtap', on: !!on }); }
  requestState() { if (this.node) this.node.port.postMessage({ t: 'state' }); }
  // ---- library
  async addTrack(t) {
    const sr = t.sr || (this.ctx && this.ctx.sampleRate) || 44100;
    if (!t.bpm) Object.assign(t, analyze(t.L, t.R, sr));
    try { const o = JSON.parse(localStorage.getItem('surge-dj-keys') || '{}'); if (o[t.name] && !t.manualKey) t.manualKey = o[t.name]; } catch { /* no storage */ }
    const rk = resolveKey(t), raw = typeof t.key === 'string' ? t.key : t.key?.name || t.key?.camelot || '';
    const key = rk.source === 'manual' ? rk.camelot : raw || (rk.trusted ? rk.camelot : ''); // the SAME KEY filter runs in the worklet; a weak audio guess is not a key
    const meta = { name: t.name, bpm: t.bpm, firstBeat: t.firstBeat, id: t.id, grid: t.grid, cues: t.cues, key, keyLabel: rk.label, keySource: rk.source, engineKey: t.engineKey, keyEst: t.keyEst, manualKey: t.manualKey, tagKey: t.tagKey, rekordboxKey: t.rekordboxKey, audiusKey: t.audiusKey, genre: t.genre, source: t.source }; // id/grid/cues: imported (rekordbox) tracks
    const entry = { ...meta, seconds: t.L.length / sr, peaks: computePeaks(t.L, t.R), _audio: { ...meta, sr, L: t.L, R: t.R, stems: t.stems } };
    this.library.push(entry); const index = this.library.length - 1;
    if (this.node) this.node.port.postMessage({ t: 'addTrack', track: entry._audio }); // structured clone: audio stays valid for re-send on late start
    this.emit('library', this.library); return index;
  }
  loadToDeck(deck, index, { play = false } = {}) { this.node.port.postMessage({ t: 'load', deck, index, play }); }
  previewTrack(index) { this.node.port.postMessage({ t: 'preview', index }); }
  async decode(arrayBuffer) {
    const ctx = this.ctx || new (window.OfflineAudioContext || window.AudioContext)(2, 1, 44100);
    const buf = await ctx.decodeAudioData(arrayBuffer.slice(0));
    return { sr: buf.sampleRate, L: Float32Array.from(buf.getChannelData(0)), R: Float32Array.from(buf.getChannelData(buf.numberOfChannels > 1 ? 1 : 0)) };
  }
  // local file (drag & drop / input): decoded in the browser, never uploaded
  async loadFile(file, deck) {
    const a = await this.decode(await file.arrayBuffer());
    Object.assign(a, analyze(a.L, a.R, a.sr, detectBpm(a.L, a.sr, { min: 90, max: 180 }).bpm));
    const i = await this.addTrack({ name: (file.name || 'local file').replace(/\.[^.]+$/, ''), ...a });
    if (deck) this.loadToDeck(deck, i); return i;
  }
  // crew tracks: assets/dj/tracks/manifest.json = {"tracks":[{"file":"x.mp3","title":"..","bpm":128,"firstBeat":0.12}]}
  async loadManifest(url = new URL('./tracks/manifest.json', import.meta.url)) {
    let man; try { const r = await fetch(url); if (!r.ok) return []; man = await r.json(); } catch { return []; }
    const out = [];
    for (const t of man.tracks || []) {
      try { const r = await fetch(new URL(t.file, url)); const a = await this.decode(await r.arrayBuffer()); out.push(await this.addTrack({ name: t.title || t.file, bpm: t.bpm, firstBeat: t.firstBeat, ...a })); } catch (e) { console.warn('crew track failed', t.file, e); }
    }
    return out;
  }
  // genre engine (genres.js, written by another task): getTrack(genre, seed) -> {left,right,sampleRate,bpm,beatgrid:{offset},name}.
  // Its BPM/grid are exact (synthesised), so analysis is skipped. Sample-rate conversion to the context rate happens in core.load().
  async addGenreTrack(genre, seed = 1, opts = {}) {
    const { getTrack } = await import('./genres.js'); const t = await getTrack(genre, seed, opts);
    const stems = t.stems && Object.fromEntries(Object.entries(t.stems).map(([k, v]) => [k, { L: v.left, R: v.right }]));
    return this.addTrack({ name: t.name, bpm: t.bpm, firstBeat: (t.beatgrid && t.beatgrid.offset) || 0, sr: t.sampleRate, L: t.left, R: t.right, engineKey: t.key && t.key.camelot, key: t.key && t.key.camelot, genre: t.genre, stems });
  }
  // any module exposing render(sampleRate) -> [{name,bpm,firstBeat,L,R}] can also be added in bulk
  async useGenres(g) { const list = typeof g.render === 'function' ? await g.render(this.ctx ? this.ctx.sampleRate : 44100) : g.tracks || []; const out = []; for (const t of list) out.push(await this.addTrack(t)); return out; }
  // ---- headphones: pick an output device for the cue bus (Chrome setSinkId)
  async setCueDevice(deviceId) {
    if (!this.cueEl) { this.cueEl = new Audio(); this.cueEl.srcObject = this.cueDest.stream; }
    if (this.cueEl.setSinkId) await this.cueEl.setSinkId(deviceId); await this.cueEl.play(); return !!this.cueEl.setSinkId;
  }
  async enableMic() { const s = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false } }); this.micStream = s; this.ctx.createMediaStreamSource(s).connect(this.node); this.set('mic.mode', 1); }
  // ---- recording (MediaRecorder on the master bus, 60 s cap, saved locally by the user)
  startRecording() {
    if (this.rec) return; const chunks = [], mime = ['audio/webm;codecs=opus', 'audio/ogg;codecs=opus', 'audio/webm'].find((m) => MediaRecorder.isTypeSupported(m));
    const mr = new MediaRecorder(this.recDest.stream, mime ? { mimeType: mime } : undefined); this.rec = { mr, chunks, t0: performance.now(), mime: mr.mimeType };
    mr.ondataavailable = (e) => e.data.size && chunks.push(e.data); mr.start(250);
    this.rec.timer = setTimeout(() => this.stopRecording(), REC_LIMIT_S * 1000); this.press('usb.rec'); this.emit('rec', { on: true });
  }
  stopRecording() {
    const r = this.rec; if (!r) return Promise.resolve(null); this.rec = null; clearTimeout(r.timer);
    return new Promise((res) => { r.mr.onstop = () => { const blob = new Blob(r.chunks, { type: r.mime }), seconds = (performance.now() - r.t0) / 1000; const out = { blob, seconds, bytes: blob.size, mime: r.mime }; this.lastRecording = out; this.press('usb.rec'); this.emit('rec', { on: false, ...out }); res(out); }; r.mr.stop(); });
  }
  downloadRecording(name = 'surge-mix') { const r = this.lastRecording; if (!r) return false; const a = document.createElement('a'); a.href = URL.createObjectURL(r.blob); a.download = `${name}.${r.mime.includes('ogg') ? 'ogg' : 'webm'}`; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000); return true; }
  // ---- WebMIDI
  async initMidi() {
    if (!navigator.requestMIDIAccess) return { ok: false, reason: 'WebMIDI not supported in this browser' };
    let saved = null; try { saved = JSON.parse(localStorage.getItem('surge-dj-midimap')); } catch { /* none */ }
    this.midiMap = new MidiMap(saved && saved.length ? saved : defaultMapping(CONTROLS));
    try { this.midi = await navigator.requestMIDIAccess(); } catch (e) { return { ok: false, reason: String(e.message || e) }; }
    const bind = () => { for (const inp of this.midi.inputs.values()) inp.onmidimessage = (e) => { if (this.link?.external) return; const m = parseMidi(e.data); if (!m) return; const r = this.midiMap.handle(m, this); if (r && r.learned) this.saveMidiMap(); this.emit('midi', { msg: m, result: r }); }; this.emit('midi-devices', [...this.midi.inputs.values()].map((i) => i.name)); };
    bind(); this.midi.onstatechange = bind; return { ok: true, inputs: [...this.midi.inputs.values()].map((i) => i.name) };
  }
  learn(id) { if (!this.midiMap) this.midiMap = new MidiMap(defaultMapping(CONTROLS)); this.midiMap.learn(id); }
  saveMidiMap() { localStorage.setItem('surge-dj-midimap', JSON.stringify(this.midiMap.toJSON())); }
  resetMidiMap() { this.midiMap = new MidiMap(defaultMapping(CONTROLS)); localStorage.removeItem('surge-dj-midimap'); }
  // test hook: feed raw MIDI bytes as if a device sent them
  injectMidi(bytes) { if (!this.midiMap) this.midiMap = new MidiMap(defaultMapping(CONTROLS)); const m = parseMidi(bytes); const r = this.midiMap.handle(m, this); this.emit('midi', { msg: m, result: r }); return r; }
  stop() { cancelAnimationFrame(this.raf); if (this.ctx) this.ctx.close(); this.ctx = null; }
}
