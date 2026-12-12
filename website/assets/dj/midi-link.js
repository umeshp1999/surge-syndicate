// SURGE DJ — the mode switch. 'internal' = the built-in engine plays; 'external' = every control is sent out as
// MIDI (loopMIDI on Windows, IAC Driver on macOS) and the console LEDs / meters follow what the software sends
// back. It hooks into SurgeDJ.send(), so the 3D console, the phone layout and the keyboard are all covered.
import { buildChart, chartById, Encoder, VU, IND, FB_CH } from './midi-chart.js';
import { parseMidi } from './midi-core.js';
import { CONTROLS } from './core.js';

const KEY = 'surge-dj-midilink';
const store = () => { try { return globalThis.localStorage || null; } catch { return null; } };

export class MidiLink {
  /** rig = controls.json "controls": which LED belongs to which engine control. */
  constructor({ dj, rig = [], access = null }) {
    this.dj = dj; this.mode = 'internal'; this.access = null; this.out = null; this.inp = null;
    this.chart = buildChart(CONTROLS); this.byId = chartById(this.chart); this.encoder = new Encoder(this.chart);
    this.byNote = new Map(this.chart.filter((e) => e.kind === 'note').map((e) => [`${e.ch}:${e.num}`, e.id]));
    this.setRig(rig);
    this.held = new Set(); this.listeners = [];
    this.onData = (ev) => this.onMessage(ev.data);
    this.clearFeedback();
    dj.link = this;
    if (access) this.useAccess(access);
  }
  setRig(rig) {
    this.ledNames = {};
    for (const r of rig) if (r.engine?.[0]) (this.ledNames[r.engine[0]] ||= []).push(r.name);
  }
  get external() { return this.mode === 'external'; }
  on(fn) { this.listeners.push(fn); }
  emit(type, d) { for (const f of this.listeners) f(type, d); }

  // ---- ports
  async connect() {
    if (this.access) return { ok: true };
    if (!globalThis.navigator?.requestMIDIAccess) return { ok: false, reason: 'This browser has no Web MIDI. Use Chrome or Edge on a computer.' };
    try { this.useAccess(await navigator.requestMIDIAccess()); } catch (e) { return { ok: false, reason: String(e.message || e) }; }
    return { ok: true };
  }
  useAccess(access) {
    this.access = access;
    access.onstatechange = () => this.emit('ports');
    let saved = null; try { saved = JSON.parse(store()?.getItem(KEY)); } catch { /* none */ }
    const byName = (list, name) => [...list.values()].find((p) => p.name === name)?.id;
    if (saved?.out) this.selectOut(byName(access.outputs, saved.out) ?? null);
    if (saved?.in) this.selectIn(byName(access.inputs, saved.in) ?? null);
    this.emit('ports');
  }
  outputs() { return this.access ? [...this.access.outputs.values()] : []; }
  inputs() { return this.access ? [...this.access.inputs.values()] : []; }
  selectOut(id) { this.releaseHeld(); this.out = (id && this.access?.outputs.get(id)) || null; this.save(); this.emit('change'); }
  selectIn(id) {
    this.inp?.removeEventListener('midimessage', this.onData);
    this.inp = (id && this.access?.inputs.get(id)) || null;
    this.inp?.addEventListener('midimessage', this.onData);
    this.inp?.open?.();
    this.save(); this.emit('change');
  }
  save() { if (this.out || this.inp) store()?.setItem(KEY, JSON.stringify({ out: this.out?.name, in: this.inp?.name })); }
  get warning() {
    return this.out && this.inp && this.out.name === this.inp.name ? 'OUT and IN are the same port: your own messages will echo back. Make two ports.' : '';
  }

  // ---- mode
  setMode(mode) {
    if (mode === this.mode) return;
    if (mode === 'external') {
      for (const d of this.dj.state?.decks || []) if (d.playing) this.dj.send(`d${d.n}.play`, 'press'); // silence the internal engine
    } else this.releaseHeld();
    this.mode = mode;
    this.clearFeedback();
    this.emit('change');
  }

  // ---- console -> software. True = handled here, the internal engine must not see it.
  intercept(id, kind, v) {
    if (!this.external) return false;
    for (const bytes of this.encoder.encode(id, kind, v)) this.transmit(id, bytes);
    return true;
  }
  transmit(id, bytes) {
    if (!this.out) return;
    this.out.send(bytes);
    if (bytes[0] >> 4 === 9) bytes[2] ? this.held.add(id) : this.held.delete(id);
    this.emit('out', { id, bytes });
  }
  /** Send one control once (for the software's MIDI Learn), whatever the mode. */
  sendTest(id) {
    const e = this.byId[id];
    const steps = e.kind === 'note' ? [['press'], ['release']] : e.kind === 'rel' ? [['turn', /\.jog_/.test(id) ? 1 / 512 : 1]]
      : e.kind === 'cc14' ? [['set', -1], ['set', 1]] : (e.values || [0, 1]).map((v) => ['set', v]);
    for (const [kind, v] of steps) for (const bytes of this.encoder.encode(id, kind, v)) this.transmit(id, bytes);
  }
  releaseHeld() {
    for (const id of [...this.held]) { const e = this.byId[id]; this.transmit(id, [0x90 | e.ch, e.num, 0]); }
    this.held.clear();
  }

  // ---- software -> console
  clearFeedback() {
    this.fb = { notes: new Set(), ind: new Set(), meters: { ch1: 0, ch2: 0, master: [0, 0], clip: false } };
    if (this.dj) this.dj.frame = { meters: this.fb.meters };
  }
  onMessage(data) {
    if (!this.external) return;
    const m = parseMidi(data);
    if (!m) return;
    if (m.ch === FB_CH) {
      if (m.type === 'cc') {
        const k = Object.keys(VU).find((key) => VU[key] === m.num);
        if (!k) return;
        const v = m.value / 127, mt = this.fb.meters;
        if (k === 'masterL') mt.master[0] = v; else if (k === 'masterR') mt.master[1] = v; else mt[k] = v;
        this.dj.frame = { meters: mt };
      } else {
        const name = Object.keys(IND).find((key) => IND[key] === m.num);
        if (!name) return;
        m.on ? this.fb.ind.add(name) : this.fb.ind.delete(name);
      }
    } else {
      const id = m.type === 'note' && this.byNote.get(`${m.ch}:${m.num}`);
      if (!id) return;
      m.on ? this.fb.notes.add(id) : this.fb.notes.delete(id);
    }
    this.emit('in', { bytes: [...data] });
    this.emit('change');
  }
  /** The state the console should draw: in external mode, lit LEDs and play states come from the software. */
  state(base) {
    if (!this.external) return base;
    const ext = {};
    for (const id of this.fb.notes) for (const name of this.ledNames[id] || []) ext[name] = { level: 1 };
    for (const name of this.fb.ind) ext[name] = { level: 1 };
    const decks = base.decks.map((d) => ({ ...d, playing: this.fb.notes.has(`d${d.n}.play`) }));
    return { ...base, decks, ext };
  }
}
