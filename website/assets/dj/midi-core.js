// SURGE DJ — WebMIDI parsing, mapping table and learn mode. DOM-free (the browser wiring is in engine.js).

export function parseMidi(b) {
  if (!b || b.length < 3) return null;
  const s = b[0] & 0xF0, ch = b[0] & 0x0F;
  if (s === 0x90) return { type: 'note', ch, num: b[1], value: b[2], on: b[2] > 0 };
  if (s === 0x80) return { type: 'note', ch, num: b[1], value: b[2], on: false };
  if (s === 0xB0) return { type: 'cc', ch, num: b[1], value: b[2] };
  return null;
}

const keyOf = (e) => `${e.type}:${e.ch}:${e.num}`;

export class MidiMap {
  constructor(table = []) { this.table = table.map((e) => ({ ...e })); this.learning = null; this.down = new Set(); this.index(); }
  index() { this.byKey = new Map(this.table.map((e) => [keyOf(e), e])); }
  learn(id) { this.learning = id; }
  cancelLearn() { this.learning = null; }
  unmap(id) { this.table = this.table.filter((e) => e.id !== id); this.index(); }
  toJSON() { return this.table.map((e) => ({ ...e })); }
  static fromJSON(j) { return new MidiMap(j); }
  // returns {learned} when the message bound a control, {fired} when it drove one, or null
  handle(msg, api) {
    if (!msg) return null;
    if (this.learning) {
      const id = this.learning; this.learning = null;
      this.table = this.table.filter((e) => e.id !== id && keyOf(e) !== keyOf(msg)); this.table.push({ type: msg.type, ch: msg.ch, num: msg.num, id }); this.index();
      return { learned: id };
    }
    const e = this.byKey.get(keyOf(msg)); if (!e) return null;
    const ctl = api.find ? api.find(e.id) : null, ty = ctl ? ctl.type : 'B';
    if (ty === 'B') {
      const pressed = msg.type === 'note' ? msg.on : msg.value >= 64;
      if (pressed && !this.down.has(e.id)) { this.down.add(e.id); api.press(e.id); } else if (!pressed && this.down.has(e.id)) { this.down.delete(e.id); api.release(e.id); }
      return { fired: e.id };
    }
    if (msg.type !== 'cc') return null;
    if (ty === 'E') { const v = msg.value; const d = v < 64 ? v : v - 128; api.turn(e.id, d * (e.scale ?? 0.01)); return { fired: e.id }; }
    const unit = msg.value / 127, bipolar = /\.tempo$/.test(e.id);
    api.set(e.id, ty === 'S' ? Math.round(unit * (e.steps ?? 2)) : bipolar ? unit * 2 - 1 : unit);
    return { fired: e.id };
  }
}

// A generic, collision-free mapping of every control: deck 1 = ch1, deck 2 = ch2, everything else = ch3+.
// Buttons -> notes, knobs/faders/switches/encoders -> CC. The user re-binds with learn mode.
export function defaultMapping(controls) {
  const out = [], alloc = {};
  for (const c of controls) {
    const base = c.id.startsWith('d1.') ? 0 : c.id.startsWith('d2.') ? 1 : 2, kind = c.type === 'B' ? 'note' : 'cc';
    const a = (alloc[base + kind] ||= { ch: base, n: 0 });
    if (a.n > 127) { a.ch += 1; a.n = 0; if (a.ch > 15) throw new Error('mapping overflow'); }
    // the shared group must not reuse a (type,ch,num) already used by the other group: overflow channels are distinct per kind
    while (out.some((e) => e.type === kind && e.ch === a.ch && e.num === a.n)) { a.n++; if (a.n > 127) { a.ch++; a.n = 0; } }
    out.push({ type: kind, ch: a.ch, num: a.n++, id: c.id, ...(c.type === 'S' ? { steps: c.id.includes('bfx.select') ? 13 : 2 } : {}) });
  }
  return out;
}
