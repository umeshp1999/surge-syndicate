// SURGE DJ — console core. DOM-free: 2 decks + mixer + FX + library behind one control registry.
// Runs identically in node (tests), the AudioWorklet and the page. Original SURGE design: it mirrors the
// *behaviour* documented in _research/08-xdj-rx3-controls.md, nothing of Pioneer's trade dress or code.
import { keyCompatible } from './key-core.js';
import { Wsola, EQ3, analyze, dbToGain, clamp } from './dsp.js';
import { ColorFx, BeatFx, COLOR_FX, BEAT_FX, BEAT_FRACTIONS } from './fx.js';

export { COLOR_FX, BEAT_FX };
export const TEMPO_RANGES = [0.06, 0.10, 0.16, 1.0];
export const TEMPO_STEPS = [0.0002, 0.0005, 0.0005, 0.005];
export const BEAT_LOOP_SIZES = [0.25, 0.5, 1, 2, 4, 8, 16, 32];
export const BEAT_LOOP2_SIZES = [0.75, 1, 1.5, 3, 5, 6, 7, 9];
export const SLIP_LOOP_SIZES = [1 / 16, 1 / 8, 1 / 4, 1 / 2, 1, 2, 1 / 3, 3 / 4]; // lower row [U] as printed in the manual
export const BEAT_JUMP = [[-1, 1, -2, 2, -4, 4, -8, 8], [-0.5, 0.5, -2, 2, -4, 4, -16, 16]];
export const RELEASE_FX = ['v_brake_short', 'b_spin_short', 'echo_out', 'mute', 'v_brake_long', 'b_spin_long', 'build_up', 'ducking'];
export const FRAME = 1 / 75; // CDJ-style frame used by loop fine adjust / pause nudge

// ------------------------------------------------------------------ control registry (every control in research 08)
export const CONTROLS = [];
const reg = (id, type, label, group, ref) => CONTROLS.push({ id, type, label, group, ref });
for (const d of ['d1', 'd2']) {
  const D = (s, ty, lb, ref) => reg(`${d}.${s}`, ty, lb, 'deck', ref);
  [['loop_in', 'B', 'LOOP IN/4 BEAT (IN ADJUST)', 'D1'], ['loop_out', 'B', 'LOOP OUT (OUT ADJUST)', 'D2'], ['reloop', 'B', 'RELOOP/EXIT', 'D3'],
    ['call_prev', 'B', 'CUE/LOOP CALL < (LOOP 1/2X)', 'D4a'], ['call_next', 'B', 'CUE/LOOP CALL > (LOOP 2X)', 'D4b'], ['delete', 'B', 'DELETE', 'D5'], ['memory', 'B', 'MEMORY', 'D6'],
    ['quantize', 'B', 'QUANTIZE', 'D7'], ['slip', 'B', 'SLIP', 'D8'], ['reverse', 'B', 'DIRECTION (REV)', 'D9'], ['track_prev', 'B', 'TRACK SEARCH <<', 'D10a'], ['track_next', 'B', 'TRACK SEARCH >>', 'D10b'],
    ['search_back', 'B', 'SEARCH <', 'D11a'], ['search_fwd', 'B', 'SEARCH >', 'D11b'], ['shift', 'B', 'SHIFT', 'D12'], ['cue', 'B', 'CUE', 'D13'], ['play', 'B', 'PLAY/PAUSE', 'D14'],
    ['sync', 'B', 'BEAT SYNC/INST.DOUBLES', 'D15'], ['master', 'B', 'MASTER', 'D16'], ['tempo_range', 'B', 'TEMPO +-6/+-10/+-16/WIDE', 'D17'], ['master_tempo', 'B', 'MASTER TEMPO', 'D18'], ['tempo', 'F', 'TEMPO slider', 'D19'],
    ['jog_touch', 'B', 'JOG top touch sensor', 'J2'], ['jog_turn', 'E', 'JOG wheel top (scratch / search)', 'J2'], ['jog_ring', 'E', 'JOG wheel outer ring (pitch bend)', 'J2'], ['jog_adjust', 'K', 'JOG ADJUST', 'J3'],
    ['vinyl_speed_adj', 'B', 'VINYL SPEED ADJ. ON/OFF', 'J4'], ['jog_mode', 'B', 'JOG MODE (VINYL)', 'J5'],
    ['pm_hotcue', 'B', 'HOT CUE/CALL (GATE CUE)', 'P1'], ['pm_beatloop', 'B', 'BEAT LOOP (BEAT LOOP 2)', 'P2'], ['pm_sliploop', 'B', 'SLIP LOOP (RELEASE FX)', 'P3'], ['pm_beatjump', 'B', 'BEAT JUMP (BEAT JUMP 2)', 'P4'],
    ...[1, 2, 3, 4, 5, 6, 7, 8].map((i) => [`pad${i}`, 'B', `PERFORMANCE PAD ${i}`, 'P6-P13']),
    ['quantize_beat', 'S', 'QUANTIZE BEAT VALUE (utility)', 'Utility'], ['auto_cue', 'B', 'AUTO CUE (touch-hold time)', 'Screen 22'], ['time_mode', 'B', 'TIME/REMAIN (touch)', 'Screen 22'],
    ['play_mode', 'S', 'PLAY MODE (utility)', 'Utility'], ['load_lock', 'B', 'LOAD LOCK (utility)', 'Utility'], ['needle', 'T', 'overall waveform needle search', 'Screen 27'],
    ['grid_shift', 'E', 'GRID ADJUST (rotary)', 'Screen 12'], ['grid_snap', 'B', 'SNAP GRID(CUE)', 'Screen'], ['grid_reset', 'B', 'GRID RESET', 'Screen'],
  ].forEach(([s, ty, lb, ref]) => D(s, ty, lb, ref));
}
for (const c of ['ch1', 'ch2']) {
  const C = (s, ty, lb, ref) => reg(`mix.${c}.${s}`, ty, lb, 'mixer', ref);
  [['input', 'S', 'INPUT SELECTOR DECK/LINE/PHONO', 'C1'], ['trim', 'K', 'TRIM', 'C2'], ['eq_hi', 'K', 'EQ/ISO HI', 'C3'], ['eq_mid', 'K', 'EQ/ISO MID', 'C4'], ['eq_low', 'K', 'EQ/ISO LOW', 'C5'],
    ['color', 'K', 'COLOR', 'C6'], ['cue', 'B', 'CUE (headphone)', 'C7'], ['fader', 'F', 'CHANNEL FADER', 'C9'], ['kill_hi', 'B', 'HI kill', 'C3'], ['kill_mid', 'B', 'MID kill', 'C4'], ['kill_low', 'B', 'LOW kill', 'C5'],
  ].forEach(([s, ty, lb, ref]) => C(s, ty, lb, ref));
}
[['mix.crossfader', 'F', 'CROSSFADER', 'M1'], ['mix.xf_curve', 'S', 'CROSSFADER CURVE THRU/SMOOTH/SHARP', 'M2'], ['mix.master_level', 'K', 'MASTER LEVEL', 'M3'], ['mix.ch_fader_curve', 'S', 'CHANNEL FADER CURVE 1/2/3', 'Utility'],
  ['mix.eq_mode', 'S', 'EQUALIZER CURVE EQ/ISOLATOR', 'Utility'], ['mix.master_attenuator', 'S', 'MASTER ATTENUATOR 0/-6/-12', 'Utility'], ['mix.booth_attenuator', 'S', 'BOOTH ATTENUATOR 0/-6/-12', 'Utility'],
  ['mix.hp_mono', 'B', 'HEADPHONES MONO SPLIT', 'Utility'],
  ['scfx.space', 'B', 'SOUND COLOR FX SPACE', 'S1'], ['scfx.dub_echo', 'B', 'SOUND COLOR FX DUB ECHO', 'S2'], ['scfx.sweep', 'B', 'SOUND COLOR FX SWEEP', 'S3'], ['scfx.noise', 'B', 'SOUND COLOR FX NOISE', 'S4'],
  ['scfx.crush', 'B', 'SOUND COLOR FX CRUSH', 'S5'], ['scfx.filter', 'B', 'SOUND COLOR FX FILTER', 'S6'], ['scfx.param', 'K', 'SOUND COLOR FX PARAMETER', 'S7'],
  ['bfx.beat_left', 'B', 'BEAT <', 'B1'], ['bfx.beat_right', 'B', 'BEAT >', 'B2'], ['bfx.tap', 'B', 'TAP (AUTO)', 'B3'], ['bfx.select', 'S', 'BEAT FX selector (14)', 'B4'], ['bfx.channel', 'S', 'BEAT FX CH SELECT 1/2/MASTER', 'B5'],
  ['bfx.time', 'K', 'TIME', 'B6'], ['bfx.level', 'K', 'LEVEL/DEPTH', 'B7'], ['bfx.onoff', 'B', 'BEAT FX ON/OFF', 'B8'], ['bfx.quantize', 'B', 'QUANTIZE (EFFECT)', 'Shortcut'],
  ['hp.cue', 'B', 'CUE (LINK) headphones', 'H1'], ['hp.mixing', 'K', 'HEADPHONES MIXING', 'H2'], ['hp.level', 'K', 'HEADPHONES LEVEL', 'H3'], ['booth.level', 'K', 'BOOTH MONITOR', 'K1'],
  ['aux.select', 'S', 'AUX OFF/LINE/PORTABLE', 'A1'], ['aux.trim', 'K', 'AUX TRIM', 'A3'],
  ['mic.mode', 'S', 'MIC OFF/ON/TALK OVER', '1'], ['mic.eq_hi', 'K', 'MIC EQ HI', '3'], ['mic.eq_low', 'K', 'MIC EQ LOW', '4'], ['mic.level1', 'K', 'MIC LEVEL 1', '5'], ['mic.level2', 'K', 'MIC LEVEL 2', '6'],
  ['br.source', 'B', 'SOURCE', '8'], ['br.browse', 'B', 'BROWSE', '9'], ['br.tag_list', 'B', 'TAG LIST', '10'], ['br.playlist', 'B', 'PLAYLIST', '11'], ['br.search', 'B', 'SEARCH', '12'], ['br.menu', 'B', 'MENU/UTILITY', '13'],
  ['br.back', 'B', 'BACK', '14'], ['br.tag_track', 'B', 'TAG TRACK/REMOVE', '15'], ['br.rotary', 'E', 'ROTARY SELECTOR (turn)', '16'], ['br.rotary_press', 'B', 'ROTARY SELECTOR (press)', '16'], ['br.track_filter', 'B', 'TRACK FILTER/EDIT', '17'],
  ['br.shortcut', 'B', 'SHORTCUT', '18'], ['br.load1', 'B', 'LOAD 1', '19'], ['br.load2', 'B', 'LOAD 2', '20'], ['br.preview', 'T', 'touch preview (waveform tap)', '3.2'],
  ['usb.rec', 'B', 'MASTER REC', '27'], ['usb.track_mark', 'B', 'TRACK MARK', '28'], ['usb.stop1', 'B', 'USB 1 STOP', '25'], ['usb.stop2', 'B', 'USB 2 STOP', '26'],
].forEach(([id, ty, lb, ref]) => reg(id, ty, lb, id.split('.')[0], ref));
// touchscreen-only settings added for RX3 screen parity. `local`: they stay on this screen (no MIDI message), and
// keeping them at the end leaves every MIDI number of the controls above unchanged.
[...['d1', 'd2'].flatMap((d) => [['grid_apply', 'B', 'SHIFT GRID', '3.3'], ['hotcue_autoload', 'B', 'HOT CUE AUTO LOAD', '3.6'], ['needle_lock', 'B', 'NEEDLE LOCK', '3.6'],
  ['cue_level', 'S', 'AUTO CUE LEVEL', '3.6'], ['vsa_mode', 'S', 'VINYL SPEED ADJUST TOUCH/RELEASE', '3.6']].map(([s, ...rest]) => [`${d}.${s}`, ...rest])),
  ...['d1', 'd2'].flatMap((d) => [['stem_drums', 'B', 'STEM DRUMS mute (SHIFT solo)', 'Stems'], ['stem_bass', 'B', 'STEM BASS mute (SHIFT solo)', 'Stems'],
    ['stem_melody', 'B', 'STEM MELODY mute (SHIFT solo)', 'Stems'], ['stem_fx', 'B', 'STEM FX mute (SHIFT solo)', 'Stems'], ['pm_stems', 'B', 'PAD MODE STEMS (pads 1-4 mute, 5-8 solo)', 'Stems']].map(([s, ...rest]) => [`${d}.${s}`, ...rest])),
  ['br.rating', 'S', 'track rating (INFO)', '3.5'], ['br.filter_bpm', 'B', 'TRACK FILTER: BPM', '3.2'], ['br.filter_key', 'B', 'TRACK FILTER: KEY', '3.2'], ['br.filter_rating', 'S', 'TRACK FILTER: RATING', '3.2'],
].forEach(([id, ty, lb, ref]) => { reg(id, ty, lb, /^d[12]/.test(id) ? 'deck' : 'br', ref); CONTROLS[CONTROLS.length - 1].local = true; });

// ------------------------------------------------------------------ Deck
export const STEM_KEYS = ['drums', 'bass', 'melody', 'fx'];
const SLIP_ACTIONS = ['touch', 'loop', 'reverse', 'pause', 'pad', 'rfx'];
// imported tracks carry an id (two can share a name); everything else is known by name
const sameTrack = (a, b) => !!b && (a.id !== undefined || b.id !== undefined ? a.id === b.id : a.name === b.name);
class Deck {
  constructor(core, n) {
    this.core = core; this.n = n; this.sr = core.sr; this.name = 'd' + n;
    this.track = null; this.pos = 0; this.cue = 0; this.playing = false; this.sp = 0; this.spTarget = 0;
    this.hotcues = new Array(8).fill(null); this.memory = []; this.memIdx = -1;
    this.loop = { on: false, in: 0, out: 0 }; this.loopDef = null; this.inAdjust = false; this.outAdjust = false; this.loopInPress = -1;
    this.tempoPos = 0; this.range = 0; this.keylock = true; this.sync = false; this.quantize = false; this.quantBeat = 1;
    this.slip = false; this.reverse = false; this.vinyl = true; this.vinylAdj = true; this.jogWeight = 0.5; this.touching = false; this.pending = 0; this.bend = 0; this.bendT = 0;
    this.scan = 0; this.shift = false; this.padMode = 'hotcue'; this.pmPress = {}; this.down = {}; this.callMode = false; this.heldRatio = 0;
    this.ghost = 0; this.ghostOn = false; this.slipReasons = new Set(); this.reverseBeats = 0; this.slipLoopHeld = -1; this.cueHold = false; this.cueLatched = false;
    this.gateHold = -1; this.gateLatched = false; this.rfx = null; this.gain = 1; this.gainT = 1; this.autoCue = true; this.timeRemain = false; this.playMode = 'single'; this.loadLock = false;
    this.hotcueAutoload = true; this.needleLock = false; this.cueLevel = 0; this.vsaMode = 'touch_release'; this.lastJump = 0; this.jumpAt = -1e9;
    this.w = new Wsola(this.sr); this.inW = false; this.syncRatio = 1; this.syncCorr = 0; this.meter = 0; this.gridShiftSamples = 0; this.endFlag = false;
    this.resetStems();
  }
  // ---- stems (drums / bass / melody / fx). Plain playback reads track.L/R untouched; a mute or solo rebuilds a mix buffer
  // from the stems a chunk per block, starting at the playhead, so the change is heard at once and the whole track follows.
  resetStems() { const z = () => ({ drums: false, bass: false, melody: false, fx: false }); this.stm = { mute: z(), solo: z() }; this.mixL = this.mixR = null; this.mixCursor = 0; this.mixLeft = 0; this.mixStart = -1; this.mixOn = false; }
  stemsAvailable() { return !!(this.track && this.track.stems); }
  stemGain(k) { const s = this.stm; return STEM_KEYS.some((x) => s.solo[x]) ? (s.solo[k] ? 1 : 0) : (s.mute[k] ? 0 : 1); }
  stemsPlain() { return STEM_KEYS.every((k) => this.stemGain(k) === 1); }
  stemState() { return { available: this.stemsAvailable(), mute: { ...this.stm.mute }, solo: { ...this.stm.solo }, building: this.mixLeft > 0 }; }
  stemToggle(k, solo) {
    if (!this.stemsAvailable()) return;
    if (solo) this.stm.solo[k] = !this.stm.solo[k]; else this.stm.mute[k] = !this.stm.mute[k];
    const t = this.track, len = t.L.length;
    if (!this.mixL) { this.mixL = t.L.slice(); this.mixR = t.R.slice(); }
    this.mixOn = true; this.mixLeft = len; this.mixCursor = Math.floor(clamp(this.pos, 0, len - 1)); this.mixStart = this.mixCursor;
  }
  stemPump() {
    if (!this.mixOn || this.mixLeft <= 0) return;
    const t = this.track, len = t.L.length, n = Math.min(65536, this.mixLeft), st = STEM_KEYS.map((k) => t.stems[k]), g = STEM_KEYS.map((k, q) => this.stemGain(k) * (st[q].L instanceof Int16Array ? 1 / 32768 : 1)); // 16-bit stems come from the genre engine
    const mL = this.mixL, mR = this.mixR; let idx = this.mixCursor;
    for (let j = 0; j < n; j++) {
      let l = 0, r = 0; for (let q = 0; q < 4; q++) if (g[q]) { l += g[q] * st[q].L[idx]; r += g[q] * st[q].R[idx]; }
      if (this.mixStart >= 0) { const rel = (idx - this.mixStart + len) % len; if (rel < 512) { const f = (rel + 1) / 512; l = mL[idx] * (1 - f) + l * f; r = mR[idx] * (1 - f) + r * f; } }
      mL[idx] = l; mR[idx] = r; if (++idx >= len) idx = 0;
    }
    this.mixCursor = idx; this.mixLeft -= n;
    if (this.mixLeft <= 0 && this.stemsPlain()) { this.mixOn = false; this.mixL = this.mixR = null; } // everything back on: exact original again
  }
  // ---- track / grid helpers
  // imported grids can change tempo: the segment under the playhead supplies BPM and downbeat
  segment() { const g = this.track && this.track.grid; if (!g || g.length < 2) return null; let s = g[0]; for (const m of g) if (m.t * this.sr <= this.pos) s = m; return s; }
  get bpm() { const s = this.segment(); return s ? s.bpm : this.track && this.track.bpm ? this.track.bpm : 120; }
  get fb() { const s = this.segment(); return (s ? s.down : (this.track && this.track.firstBeat) || 0) * this.sr + this.gridShiftSamples; }
  beatLen() { return 60 / this.bpm * this.sr; }
  beatPos(p = this.pos) { return (p - this.fb) / this.beatLen(); }
  phase() { const b = this.beatPos(); return b - Math.floor(b); }
  snap(p, unit = this.quantBeat) { if (!this.quantize || !this.track) return p; const u = this.beatLen() * unit; return this.fb + Math.round((p - this.fb) / u) * u; }
  ratio() {
    if (this.sync && this.core.syncSource(this)) return this.syncRatio;
    const r = 1 + this.tempoPos * TEMPO_RANGES[this.range];
    if (this.heldRatio) { // tempo kept after sync-off until the slider crosses it
      if ((r - this.heldRatio) * (this.heldSide || 1) <= 0) this.heldRatio = 0; else return this.heldRatio;
    }
    const step = TEMPO_STEPS[this.range]; return Math.max(0, 1 + Math.round(this.tempoPos * TEMPO_RANGES[this.range] / step) * step);
  }
  bpmNow() { return this.bpm * (this.sync && this.core.syncSource(this) ? this.syncBase : this.ratio()); }
  seekTo(p, smooth = false) {
    this.pos = clamp(p, 0, this.track ? this.track.L.length - 1 : 0);
    if (this.mixOn && this.mixLeft > 0) { this.mixCursor = Math.floor(this.pos); this.mixLeft = this.track.L.length; this.mixStart = -1; }
    if (this.inW) { if (smooth) this.w.jump(this.pos); else this.w.seek(this.pos); }
  }
  // ---- load
  load(track, opts = {}) {
    const c = this.core;
    if (track.sr && track.sr !== this.sr) track = c.resample(track);
    if (!track.bpm) Object.assign(track, analyze(track.L, track.R, this.sr));
    this.track = track; this.resetStems(); this.playing = false; this.sp = 0; this.spTarget = 0; this.loop = { on: false, in: 0, out: 0 }; this.loopDef = null; this.inAdjust = this.outAdjust = false;
    this.hotcues = (track.hotcues || new Array(8).fill(null)).map((h) => (h ? { ...h } : null)); this.memory = (track.memory || []).map((m) => ({ ...m })); this.memIdx = -1;
    if (track.cues) { // imported cues are in seconds; the deck works in its own samples
      const at = (q) => { const pos = Math.round(q.t * this.sr); return q.end ? { pos, loop: { in: pos, out: Math.round(q.end * this.sr) } } : { pos }; };
      this.hotcues = track.cues.hot.map((q) => q && at(q)); this.memory = track.cues.mem.map(at);
    }
    if (!this.hotcueAutoload) this.hotcues = new Array(8).fill(null);
    this.sync = false; this.heldRatio = 0; this.slipReasons.clear(); this.ghostOn = false; this.reverse = false; this.rfx = null; this.gain = this.gainT = 1; this.gridShiftSamples = 0;
    this.w.loop = null; this.inW = false; this.endFlag = false;
    let first = 0; const L = track.L, th = this.cueLevel ? Math.pow(10, this.cueLevel / 20) : 0.001; while (first < L.length && Math.abs(L[first]) < th) first++;
    this.cue = this.autoCue ? first : 0;
    if (!this.cueLevel && this.memory.length && (track.cues || this.autoCue)) this.cue = Math.min(this.memory[0].pos, L.length - 1); // MEMORY: cue at the first memory cue
    this.pos = this.cue; this.w.seek(this.pos);
    c.emit('load', { deck: this.n, name: track.name, bpm: track.bpm, firstBeat: track.firstBeat, len: L.length });
    if (opts.play) this.press('play');
  }
  // ---- slip bookkeeping
  slipAdd(r, force = false) { this.slipReasons.add(r); if ((this.slip || force) && !this.ghostOn) { this.ghostOn = true; this.ghost = this.pos; } if (force) this.forcedSlip = true; }
  slipDel(r) { this.slipReasons.delete(r); if (this.ghostOn && this.slipReasons.size === 0) { this.ghostOn = false; this.forcedSlip = false; this.seekTo(this.ghost, true); } }
  slipOff() { this.slipReasons.clear(); if (this.ghostOn) { this.ghostOn = false; this.forcedSlip = false; this.seekTo(this.ghost, true); } }
  // ---- loops
  setLoop(i, o, on = true) {
    if (o <= i + 8) return; this.loop = { on, in: i, out: o }; this.loopDef = { in: i, out: o };
    if (on) { this.slipAdd('loop'); if (this.pos >= o) this.seekTo(i + ((this.pos - i) % (o - i)), true); }
  }
  exitLoop() { if (!this.loop.on) return; this.loop.on = false; if (this.inW) this.w.loop = null; this.inAdjust = this.outAdjust = false; this.slipDel('loop'); }
  halveDouble(f) {
    if (!this.loop.on) return; const len = (this.loop.out - this.loop.in) * f; if (len < 64) return;
    this.loop.out = this.loop.in + len; this.loopDef = { in: this.loop.in, out: this.loop.out };
    if (this.pos >= this.loop.out) this.seekTo(this.loop.in + ((this.pos - this.loop.in) % len), true);
  }
  // ---- buttons
  press(n) {
    const c = this.core, T = c.t; this.down[n] = T;
    if (n === 'shift') { this.shift = true; return; }
    if (/^pad\d$/.test(n)) return this.padPress(+n.slice(3) - 1);
    if (!this.track && !/^(tempo_range|master_tempo|quantize_beat|play_mode|load_lock|hotcue_autoload|needle_lock|auto_cue|time_mode|vinyl_speed_adj|jog_mode|slip|quantize|pm_)/.test(n)) return;
    switch (n) {
      case 'play': return this.pressPlay();
      case 'cue': return this.pressCue();
      case 'loop_in': {
        if (this.loop.on) { if (this.shift) { this.seekTo(this.loop.in, true); return; } this.inAdjust = !this.inAdjust; this.outAdjust = false; return; }
        this.loopInPress = this.snap(this.pos); this.cue = this.loopInPress; this.loopInSet = this.loopInPress; return;
      }
      case 'loop_out': {
        if (this.loop.on) { this.outAdjust = !this.outAdjust; this.inAdjust = false; return; }
        if (this.loopInSet !== undefined) { const o = this.snap(this.pos); if (o > this.loopInSet + 8) this.setLoop(this.loopInSet, o); } return;
      }
      case 'reloop': if (this.loop.on) this.exitLoop(); else if (this.loopDef) { this.setLoop(this.loopDef.in, this.loopDef.out); this.seekTo(this.loopDef.in, true); } return;
      case 'call_prev': case 'call_next': {
        if (this.loop.on) { this.halveDouble(n === 'call_prev' ? 0.5 : 2); return; }
        if (!this.memory.length) return; const dir = n === 'call_prev' ? -1 : 1;
        this.memIdx = clamp(this.memIdx < 0 ? (dir > 0 ? 0 : this.memory.length - 1) : this.memIdx + dir, 0, this.memory.length - 1);
        const m = this.memory[this.memIdx]; this.cue = m.pos; if (m.loop) { this.loopDef = { ...m.loop }; this.setLoop(m.loop.in, m.loop.out, false); } this.seekTo(m.pos, true); return;
      }
      case 'delete': if (this.memIdx >= 0 && this.memory[this.memIdx]) { this.memory.splice(this.memIdx, 1); this.memIdx = Math.min(this.memIdx, this.memory.length - 1); } return;
      case 'memory': {
        const m = this.loop.on ? { pos: this.loop.in, loop: { in: this.loop.in, out: this.loop.out } } : { pos: this.cue };
        if (!this.memory.some((x) => Math.abs(x.pos - m.pos) < 2)) { this.memory.push(m); this.memory.sort((a, b) => a.pos - b.pos); } return;
      }
      case 'quantize': this.quantize = !this.quantize; return;
      case 'slip': this.slip = !this.slip; if (!this.slip) this.slipOff(); else if (this.slipReasons.size) { this.ghostOn = true; this.ghost = this.pos; } return;
      case 'reverse': this.reverse = !this.reverse; this.reverseBeats = 0; if (this.reverse) this.slipAdd('reverse'); else this.slipDel('reverse'); return;
      case 'track_prev': if (this.pos > 0.5 * this.sr + this.cue && false) return; if (this.pos > this.sr * 1.0) { this.seekTo(0); this.cue = 0; } else c.loadRelative(this.n, -1); return;
      case 'track_next': c.loadRelative(this.n, +1); return;
      case 'search_back': this.scan = -1; return;
      case 'search_fwd': this.scan = 1; return;
      case 'sync': return;
      case 'master': c.setMaster(this.n); return;
      case 'tempo_range': this.range = (this.range + 1) % 4; return;
      case 'master_tempo': this.keylock = !this.keylock; return;
      case 'jog_touch': this.touching = true; if (this.vinyl) { this.slipAdd('touch'); } return;
      case 'vinyl_speed_adj': this.vinylAdj = !this.vinylAdj; return;
      case 'jog_mode': this.vinyl = !this.vinyl; return;
      case 'pm_hotcue': this.hotBtn = true; return;
      case 'pm_beatloop': this.padMode = this.padMode === 'beatloop' ? 'beatloop2' : 'beatloop'; return;
      case 'pm_sliploop': this.padMode = this.padMode === 'sliploop' ? 'releasefx' : 'sliploop'; return;
      case 'pm_stems': this.padMode = 'stems'; return;
      case 'stem_drums': case 'stem_bass': case 'stem_melody': case 'stem_fx': this.stemToggle(n.slice(5), this.shift); return;
      case 'pm_beatjump': this.padMode = this.padMode === 'beatjump' ? 'beatjump2' : 'beatjump'; return;
      case 'quantize_beat': return;
      case 'auto_cue': this.autoCue = !this.autoCue; return;
      case 'time_mode': this.timeRemain = !this.timeRemain; return;
      case 'load_lock': this.loadLock = !this.loadLock; return;
      case 'grid_snap': this.gridShiftSamples = this.cue - (this.fb - this.gridShiftSamples); return;
      case 'grid_reset': this.gridShiftSamples = 0; return;
      case 'grid_apply': { // SHIFT GRID: write the jogged offset into the grid, so the deck reads in phase with the master
        const m = c.syncSource(this); if (!m) return; let e = this.phase() - m.phase(); e -= Math.round(e); this.gridShiftSamples += e * this.beatLen(); return;
      }
      case 'hotcue_autoload': this.hotcueAutoload = !this.hotcueAutoload; return;
      case 'needle_lock': this.needleLock = !this.needleLock; return;
    }
  }
  release(n) {
    const c = this.core, held = (c.t - (this.down[n] ?? c.t)) / this.sr;
    if (n === 'shift') { this.shift = false; return; }
    if (/^pad\d$/.test(n)) return this.padRelease(+n.slice(3) - 1);
    switch (n) {
      case 'cue': if (this.cueHold) { this.cueHold = false; if (!this.cueLatched) { this.playing = false; this.sp = 0; this.spTarget = 0; this.seekTo(this.cue); this.slipDel('pad'); } this.cueLatched = false; } return;
      case 'loop_in': if (!this.loop.on && this.loopInPress >= 0 && held >= 0.5) { const i = this.loopInPress; this.setLoop(i, i + 4 * this.beatLen()); this.loopInSet = i; } this.loopInPress = -1; return;
      case 'search_back': case 'search_fwd':
        if (!this.playing && held < 0.15 && this.track) this.seekTo(this.pos + (n === 'search_fwd' ? 1 : -1) * 0.5 * FRAME * this.sr);
        if (this.inAdjust || this.outAdjust) this.adjustLoop((n === 'search_fwd' ? 1 : -1) * 1);
        this.scan = 0; return;
      case 'jog_touch': this.touching = false; this.slipDel('touch'); return;
      case 'sync': {
        if (held >= 0.5) this.core.instantDouble(this.n); else this.toggleSync(); return;
      }
      case 'pm_hotcue': {
        this.hotBtn = false; if (held >= 0.5) { this.callMode = false; return; }
        this.padMode = this.padMode === 'hotcue' ? 'gatecue' : 'hotcue'; return;
      }
    }
  }
  held(n) { return (this.core.t - (this.down[n] ?? this.core.t)) / this.sr; }
  adjustLoop(frames) {
    const d = frames * FRAME * this.sr * 1; if (!this.loop.on) return;
    if (this.inAdjust) this.loop.in = clamp(this.loop.in + d, 0, this.loop.out - 64); else if (this.outAdjust) this.loop.out = Math.max(this.loop.in + 64, this.loop.out + d);
    this.loopDef = { in: this.loop.in, out: this.loop.out };
  }
  toggleSync() {
    if (this.sync) { // turning off: keep the synced tempo until the slider is moved past it
      const r = this.syncBase || this.ratio(); this.sync = false;
      const slider = 1 + this.tempoPos * TEMPO_RANGES[this.range];
      if (Math.abs(slider - r) > 1e-4) { this.heldRatio = r; this.heldSide = Math.sign(slider - r) || 1; }
      return;
    }
    this.sync = true; this.heldRatio = 0; this.core.ensureMaster(this.n);
  }
  pressPlay() {
    if (this.cueHold) { this.cueLatched = true; return; }
    if (this.gateHold >= 0) { this.gateLatched = true; return; }
    if (this.playing) { this.playing = false; this.spTarget = 0; this.slipAdd('pause'); this.endFlag = false; }
    else {
      if (this.pos >= this.track.L.length - 2) { this.seekTo(this.cue); }
      this.slipDel('pause'); this.playing = true; this.spTarget = this.reverse ? -1 : 1; this.core.autoMaster(this.n);
    }
  }
  pressCue() {
    if (this.playing) { this.playing = false; this.sp = 0; this.spTarget = 0; this.slipOff(); this.seekTo(this.cue); return; }
    this.slipDel('pause');
    if (Math.abs(this.pos - this.cue) > 2) this.cue = this.snap(this.pos);
    this.seekTo(this.cue); this.cueHold = true; this.cueLatched = false; this.playing = true; this.sp = 1; this.spTarget = 1; this.slipAdd('pad'); this.core.autoMaster(this.n);
  }
  // ---- pads
  padPress(i) {
    const c = this.core; if (!this.track) return;
    switch (this.padMode) {
      case 'hotcue': case 'gatecue': {
        if (this.callMode) { if (this.hotcues[i]) this.cue = this.hotcues[i].pos; return; }
        if (this.shift) { this.hotcues[i] = null; return; }
        let hc = this.hotcues[i];
        if (!hc) { hc = this.hotcues[i] = this.loop.on ? { pos: this.loop.in, loop: { in: this.loop.in, out: this.loop.out } } : { pos: this.snap(this.pos) }; return; }
        if (this.padMode === 'gatecue' && this.playing === false) { this.gateHold = i; this.gateLatched = false; }
        this.exitLoop(); this.seekTo(hc.pos); this.cue = this.padMode === 'gatecue' ? this.cue : this.cue;
        this.playing = true; this.sp = 1; this.spTarget = this.reverse ? -1 : 1; this.slipAdd('pad'); this.hcStart = c.t; c.autoMaster(this.n);
        if (hc.loop) this.setLoop(hc.loop.in, hc.loop.out); return;
      }
      case 'stems': this.stemToggle(STEM_KEYS[i % 4], i >= 4 || this.shift); return;
      case 'beatloop': case 'beatloop2': {
        const beats = (this.padMode === 'beatloop' ? BEAT_LOOP_SIZES : BEAT_LOOP2_SIZES)[i];
        if (this.loop.on && Math.abs((this.loop.out - this.loop.in) - beats * this.beatLen()) < 4) { this.exitLoop(); return; }
        const inP = this.loop.on ? this.loop.in : this.snap(this.pos); this.setLoop(inP, inP + beats * this.beatLen()); this.loopInSet = inP; this.padLoop = i; return;
      }
      case 'sliploop': {
        const beats = SLIP_LOOP_SIZES[i]; this.slipAdd('pad', true); const inP = this.pos; this.setLoop(inP, inP + beats * this.beatLen()); this.slipLoopHeld = i; return;
      }
      case 'releasefx': this.startRfx(i); return;
      case 'beatjump': case 'beatjump2': {
        const b = BEAT_JUMP[this.padMode === 'beatjump' ? 0 : 1][i], d = b * this.beatLen();
        if (this.loop.on) { this.loop.in += d; this.loop.out += d; this.loopDef = { in: this.loop.in, out: this.loop.out }; this.seekTo(this.pos + d, true); } else this.seekTo(this.pos + d, true);
        this.lastJump = b; this.jumpAt = c.t; return;
      }
    }
  }
  padRelease(i) {
    switch (this.padMode) {
      case 'gatecue': if (this.gateHold === i) { this.gateHold = -1; if (!this.gateLatched) { this.playing = false; this.sp = 0; this.spTarget = 0; this.seekTo(this.hotcues[i].pos); } this.slipDel('pad'); } return;
      case 'hotcue': this.slipDel('pad'); return;
      case 'sliploop': if (this.slipLoopHeld === i) { this.slipLoopHeld = -1; this.exitLoop(); this.slipDel('pad'); } return;
      case 'releasefx': if (this.rfx && this.rfx.i === i && !this.rfx.latched) this.endRfx(); return;
    }
  }
  startRfx(i) {
    if (this.rfx && this.rfx.latched && this.rfx.i === i) { this.endRfx(); return; }
    if (this.rfx) this.endRfx();
    this.rfx = { i, t0: this.core.t, latched: this.shift }; this.slipAdd('rfx', true);
    const bl = this.beatLen();
    if (i === 2) { this.setLoop(this.pos, this.pos + bl); } if (i === 6) { this.rfx.len = 1; this.setLoop(this.pos, this.pos + bl); }
  }
  endRfx() { const r = this.rfx; this.rfx = null; if (r && (r.i === 2 || r.i === 6)) this.exitLoop(); this.gainT = 1; this.slipDel('rfx'); }
  // ---- continuous controls
  set(n, v) {
    switch (n) {
      case 'tempo': { const nv = clamp(v, -1, 1); if (this.heldRatio) { /* slider moved: crossing is checked in ratio() */ } this.tempoPos = nv; return; }
      case 'jog_adjust': this.jogWeight = clamp(v, 0, 1); return;
      case 'quantize_beat': this.quantBeat = v; return;
      case 'play_mode': this.playMode = v; return;
      case 'cue_level': this.cueLevel = v; return;
      case 'vsa_mode': this.vsaMode = v; return;
      case 'needle': if (this.needleLock && this.playing && !this.touching) return; if (this.track) this.seekTo(clamp(v, 0, 1) * (this.track.L.length - 1)); return;
    }
  }
  turn(n, d) {
    if (!this.track) return;
    if (n === 'jog_ring') { this.bend = clamp(d * 6, -0.3, 0.3); this.bendT = 0.12 * this.sr; return; }
    if (n === 'grid_shift') { this.gridShiftSamples += d * 0.005 * this.sr; return; }
    if (n === 'jog_turn') {
      if (this.inAdjust || this.outAdjust) { this.adjustLoop(d * 40); return; }
      const scrubbing = (!this.playing && !this.rfx) || (this.touching && this.vinyl) || this.sp === 0;
      if (scrubbing) { this.pending += d * 1.8 * this.sr; if (!this.playing) this.slipAdd('pause'); this.scrubT = 0.25 * this.sr; }
      else { this.bend = clamp(d * 6, -0.3, 0.3); this.bendT = 0.12 * this.sr; }
    }
  }
  // ---- render (control-rate prep is in prep())
  prep(nb) {
    const t = this.track, c = this.core; if (!t) return;
    this.callMode = !!this.hotBtn && (c.t - this.down.pm_hotcue) / this.sr >= 0.5;
    // rate target
    this.base = this.ratio();
    if (this.bendT > 0) { this.bendT -= nb; if (this.bendT <= 0) this.bend = 0; }
    // slip ghost after reverse 8 beats
    if (this.reverse && this.slip && this.ghostOn) { this.reverseBeats += nb * Math.abs(this.sp) / this.beatLen(); if (this.reverseBeats >= 8) { this.reverse = false; this.slipDel('reverse'); this.spTarget = this.playing ? 1 : 0; } }
    // hot-cue slip auto end after 4 beats
    if (this.slip && this.slipReasons.has('pad') && this.hcStart !== undefined && this.hotHeld()) { if ((c.t - this.hcStart) / this.beatLen() / this.base > 4 && this.gateHold < 0) { this.hcStart = undefined; this.slipDel('pad'); } }
    // sp target
    let tgt = this.playing ? (this.reverse ? -1 : 1) : 0;
    if (this.touching && this.vinyl) tgt = 0;
    if (this.scan && this.track) tgt = this.scan * (this.shift ? 40 : 8) / Math.max(this.base, 0.1);
    const r = this.rfx;
    if (r) {
      const s = (c.t - r.t0) / this.sr, bl = this.beatLen() / this.sr;
      switch (r.i) {
        case 0: tgt = this.playing ? Math.max(0, 1 - s / 0.5) : 0; this.sp = tgt; break;
        case 4: tgt = this.playing ? Math.max(0, 1 - s / 2) : 0; this.sp = tgt; break;
        case 1: tgt = this.playing ? -3 * Math.pow(Math.max(0, 1 - s / 0.8), 2) : 0; this.sp = tgt; break;
        case 5: tgt = this.playing ? -3 * Math.pow(Math.max(0, 1 - s / 2.5), 2) : 0; this.sp = tgt; break;
        case 2: this.gainT = Math.exp(-s / (bl * 1.5)); break;
        case 3: this.gainT = 0; break;
        case 6: { const k = Math.min(4, Math.floor(s / bl)); if (k !== r.len) { r.len = k; const len = this.beatLen() / Math.pow(2, k); this.loop.out = this.loop.in + len; if (this.pos >= this.loop.out) this.seekTo(this.loop.in + ((this.pos - this.loop.in) % len), true); } break; }
        case 7: { const ph = ((c.t - this.fb) / this.beatLen()) % 1; this.gainT = 0.12 + 0.88 * Math.pow((ph + 1) % 1, 2); break; }
      }
    }
    this.spTarget = tgt;
    const braking = !this.playing || tgt === 0, slow = this.vinyl && this.vinylAdj && this.vsaMode !== (braking ? 'release' : 'touch');
    const ramp = braking ? (slow ? 0.35 : 0.02) : (slow ? 0.12 : 0.01);
    this.kSp = 1 / Math.max(1, ramp * this.sr);
    // decide path
    const wOk = this.keylock && this.sp === this.spTarget && this.spTarget === 1 && !this.touching && Math.abs(this.pending) < 1 && this.scan === 0 && !this.reverse && !r;
    const wOk2 = wOk || (this.keylock && this.spTarget === 1 && this.sp === 1 && !this.touching && Math.abs(this.pending) < 1 && this.scan === 0 && !this.reverse && r && r.i >= 2);
    if (wOk2 && !this.inW) { this.inW = true; this.w.seek(this.pos); this.w.jump(this.pos); }
    else if (!wOk2 && this.inW) { this.pos = this.w.pos; this.inW = false; }
    if (this.inW) { this.w.loop = this.loop.on ? { in: Math.round(this.loop.in), out: Math.max(Math.round(this.loop.out), Math.round(this.loop.in) + 2) } : null; } // integer bounds: array indices must be integral
  }
  activePad() {
    if (this.rfx) return this.rfx.i;
    if (this.slipLoopHeld >= 0) return this.slipLoopHeld;
    if (!this.loop.on || !this.padMode.startsWith('beatloop')) return -1;
    const beats = (this.loop.out - this.loop.in) / this.beatLen();
    return (this.padMode === 'beatloop' ? BEAT_LOOP_SIZES : BEAT_LOOP2_SIZES).findIndex((b) => Math.abs(b - beats) < 0.01);
  }
  hotHeld() { return this.gateHold < 0 && this.padMode === 'hotcue'; }
  render(nb, outL, outR) {
    const t = this.track;
    if (!t) { outL.fill(0, 0, nb); outR.fill(0, 0, nb); return; }
    this.stemPump();
    const L = this.mixOn ? this.mixL : t.L, R = this.mixOn ? this.mixR : t.R, len = L.length, lp = this.loop, rate0 = this.base * (1 + this.bend);
    const kg = 1 / (0.01 * this.sr);
    if (this.inW) {
      const w = this.w; if (this.sp !== 1) this.sp = 1;
      w.render(L, R, rate0, outL, outR, nb);
      this.pos = w.pos;
      if (this.ghostOn) this.ghost += nb * this.base;
      if (!lp.on && this.pos >= len - 2) this.hitEnd();
    } else {
      let pos = this.pos, sp = this.sp, k = this.kSp, tg = this.spTarget, pend = this.pending, ghost = this.ghost;
      const jogK = 1 / ((0.002 + 0.012 * this.jogWeight) * this.sr), lpOn = lp.on, li = lp.in, lo = lp.out, ll = lo - li;
      for (let i = 0; i < nb; i++) {
        if (pend !== 0) { const st = pend * jogK; pend -= st; pos += st; if (Math.abs(pend) < 0.01) { pend = 0; } if (lpOn && pos >= lo) pos = li + (pos - lo) % ll; }
        // sample read first, then advance
        const ip = Math.floor(pos);
        if (pos >= 0 && ip < len - 1) { const f = pos - ip; outL[i] = L[ip] * (1 - f) + L[ip + 1] * f; outR[i] = R[ip] * (1 - f) + R[ip + 1] * f; } else { outL[i] = 0; outR[i] = 0; }
        if (sp === 0 && pend === 0 && tg === 0) { outL[i] = 0; outR[i] = 0; } // platter at rest is silent (no DC)
        if (sp !== tg) { const d = tg - sp; if (Math.abs(d) <= k * 4 * Math.max(1, Math.abs(tg))) sp = tg; else sp += Math.sign(d) * k * Math.max(1, Math.abs(tg - sp)) * (tg === 0 || this.touching ? 1 : 1); if (Math.abs(sp) < 1e-3 && tg === 0) sp = 0; }
        if (this.touching && this.vinyl) sp = 0;
        const adv = sp * rate0; pos += adv;
        if (this.ghostOn) ghost += this.base;
        if (lpOn) { if (adv > 0 && pos >= lo) pos = li + (pos - lo) % ll; else if (adv < 0 && pos < li) pos = lo - (li - pos) % ll; }
      }
      this.pos = pos; this.sp = sp; this.pending = pend; this.ghost = ghost;
      if (this.reverse && this.pos <= 0) { this.pos = 0; this.reverse = false; this.slipDel('reverse'); this.playing = false; this.spTarget = 0; this.sp = 0; }
      if (this.playing && this.pos >= len - 2) this.hitEnd();
    }
    if (this.scrubT > 0) { this.scrubT -= nb; if (this.scrubT <= 0 && !this.playing && !this.touching) this.slipDel('pause'); }
    // deck gain (release FX)
    this.gain += (this.gainT - this.gain) * Math.min(1, nb * kg);
    if (Math.abs(this.gain - 1) > 1e-4) for (let i = 0; i < nb; i++) { outL[i] *= this.gain; outR[i] *= this.gain; }
  }
  hitEnd() {
    const pm = this.playMode; this.endFlag = true;
    if (pm === 'repeat') { this.seekTo(this.cue); return; }
    if (pm === 'continue' || pm === 'all_repeat') { this.playing = false; this.spTarget = 0; this.sp = 0; this.core.loadRelative(this.n, +1, true); return; }
    this.playing = false; this.sp = 0; this.spTarget = 0; this.pos = this.track.L.length - 2; if (this.inW) this.w.seek(this.pos); this.core.emit('end', { deck: this.n });
  }
}

// ------------------------------------------------------------------ Core (mixer, FX, library, events)
const FADER_CURVES = [(f) => Math.pow(f, 2.6), (f) => Math.pow(f, 1.7), (f) => Math.min(1, Math.pow(f, 0.8) * 1.15) * (f < 0.03 ? f / 0.03 : 1)];
export function xfGains(x, curve) {
  if (curve === 0) return [1, 1];
  if (curve === 1) return [Math.min(1, Math.SQRT2 * Math.cos(x * Math.PI / 2)), Math.min(1, Math.SQRT2 * Math.sin(x * Math.PI / 2))];
  return [x < 0.9 ? 1 : (1 - x) / 0.1, x > 0.1 ? 1 : x / 0.1];
}
export class Core {
  constructor({ sr = 44100 } = {}) {
    this.sr = sr; this.t = 0; this.decks = [new Deck(this, 1), new Deck(this, 2)]; this.master = 0; this.manualMaster = false;
    this.listeners = {}; this.library = []; this.history = []; this.lib = { cursor: 0, tags: [], query: '', view: 'browse', stack: [], filter: false, menu: false };
    this.mix = {
      ch: [0, 1].map(() => ({ input: 0, trim: 0.5, eq: [0.5, 0.5, 0.5], kill: [false, false, false], color: 0.5, cue: false, fader: 1, g: 0, eq3: new EQ3(sr), cfx: new ColorFx(sr), meter: 0, pre: [0, 0] })),
      xf: 0.5, xfCurve: 1, master: 0.8, faderCurve: 2, eqMode: 0, masterAtt: 0, boothAtt: 0, hpMono: false, scfx: -1, scParam: 0.5,
      hpCue: false, hpMix: 0, hpLevel: 0.7, booth: 0.7, auxSel: 0, auxTrim: 0.5, mic: { mode: 0, hi: 0.5, lo: 0.5, l1: 0.5, l2: 0.5 }, clip: 0, masterMeter: [0, 0], duck: 1,
    };
    this.bfx = { fx: new BeatFx(sr), select: 0, channel: 2, frac: 5, timeMs: -1, level: 0.5, on: false, quant: false, bpmTap: 0, taps: [], pending: null, clock: 0 };
    this.micEq = new EQ3(sr, 100, 10000); this.tapOn = false; this.tmp = [0, 1].map(() => [new Float32Array(128), new Float32Array(128)]);
    this.kick = { env: 0, lp: 0, armed: true, last: -1e9, low: 0, mid: 0, high: 0, lp3: 0 }; this.lastBeat = -1; this.frameCount = 0; this.rec = { on: false, marks: 0, stopped: [false, false] };
    this.preview = null; this.ext = {}; this.quiet = false;
    this.updateFxParams();
  }
  on(ev, fn) { (this.listeners[ev] ||= []).push(fn); return () => { this.listeners[ev] = this.listeners[ev].filter((f) => f !== fn); }; }
  emit(ev, data) { const l = this.listeners[ev]; if (l) for (const f of l) f(data); }
  d(n) { return this.decks[n - 1]; }
  get masterDeck() { return this.decks[this.master]; }
  resample(tr) {
    const r = tr.sr / this.sr, n = Math.floor(tr.L.length / r), L = new Float32Array(n), R = new Float32Array(n);
    for (let i = 0; i < n; i++) { const p = i * r, a = Math.floor(p), f = p - a, b = Math.min(a + 1, tr.L.length - 1); L[i] = tr.L[a] * (1 - f) + tr.L[b] * f; R[i] = tr.R[a] * (1 - f) + tr.R[b] * f; }
    let stems; if (tr.stems) { stems = {}; for (const k of STEM_KEYS) { const o = {}; for (const ch of ['L', 'R']) { const src = tr.stems[k][ch], dst = new Float32Array(n), sc = src instanceof Int16Array ? 1 / 32768 : 1; for (let i = 0; i < n; i++) { const p = i * r, a = Math.floor(p), f = p - a, b = Math.min(a + 1, src.length - 1); dst[i] = (src[a] * (1 - f) + src[b] * f) * sc; } o[ch] = dst; } stems[k] = o; } }
    return { ...tr, L, R, stems, sr: this.sr };
  }
  // ---- library / loading
  addTrack(tr) { this.library.push(tr); return this.library.length - 1; }
  loadTrack(n, tr, opts) { const d = this.d(n); if (d.loadLock && d.playing) return false; d.load(tr, opts); return true; }
  loadRelative(n, dir, autoplay = false) {
    if (!this.library.length) return; const d = this.d(n), cur = this.library.findIndex((t) => sameTrack(t, d.track));
    const i = ((cur < 0 ? 0 : cur + dir) % this.library.length + this.library.length) % this.library.length; d.load(this.library[i], { play: autoplay });
  }
  visibleLibrary() {
    const q = this.lib.query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    let list = this.lib.view === 'tag_list' ? this.lib.tags.map((i) => this.library[i]).filter(Boolean) : this.library.slice();
    if (q.length) list = list.filter((t) => q.every((w) => (t.name || '').toLowerCase().includes(w)));
    if (this.lib.sort === 'history') list = list.filter((t) => this.history.includes(this.library.indexOf(t)));
    else if (this.lib.sort === 'bpm') list.sort((a, b) => a.bpm - b.bpm);
    else if (this.lib.sort === 'name') list.sort((a, b) => String(a.name || '').localeCompare(String(b.name || '')));
    else if (this.lib.sort === 'key') list.sort((a, b) => String(a.key || '').localeCompare(String(b.key || '')));
    if (this.lib.filter) {
      const md = this.masterDeck, mb = md.track ? md.bpmNow() : 0, mk = md.track ? md.track.key : '';
      if (mb && this.lib.filterBpm !== false) list = list.filter((t) => Math.abs(t.bpm - mb) <= 6);
      if (mk && this.lib.filterKey) list = list.filter((t) => keyCompatible(mk, t.key));
      if (this.lib.minRating) list = list.filter((t) => (t.rating || 0) >= this.lib.minRating);
    }
    return list;
  }
  // ---- master / sync
  setMaster(n) { this.master = n - 1; this.manualMaster = true; }
  autoMaster(n) { const m = this.decks[this.master]; if (!this.manualMaster && (!m.playing || m.n === n || !m.track)) this.master = n - 1; else if (!m.playing && !m.track) this.master = n - 1; }
  ensureMaster(n) { const m = this.decks[this.master]; if (m.n === n) { const o = this.decks[2 - n]; if (o.playing || !this.manualMaster) { /* keep: master itself syncing is a no-op */ } } }
  syncSource(d) { const m = this.decks[this.master]; return m !== d && m.track ? m : null; }
  instantDouble(n) {
    const d = this.d(n), o = this.d(3 - n); if (!o.track) return; d.load(o.track); d.pos = o.pos; d.cue = o.cue; d.hotcues = o.hotcues.map((h) => (h ? { ...h } : null)); d.seekTo(o.pos);
    d.tempoPos = o.tempoPos; d.range = o.range; if (o.playing) { d.playing = true; d.sp = 1; d.spTarget = 1; }
  }
  updateSync(nb) {
    for (const d of this.decks) {
      if (!d.sync || !d.track) continue; const m = this.syncSource(d); if (!m) { d.syncBase = d.ratio(); continue; }
      d.syncBase = (m.bpmNow()) / d.bpm;
      let corr = 0;
      if (d.playing && m.playing && d.spTarget === 1 && !d.touching) { let e = d.phase() - m.phase(); e -= Math.round(e); corr = clamp(-0.45 * e, -0.06, 0.06); }
      d.syncCorr = corr; d.syncRatio = clamp(d.syncBase * (1 + corr), 0.05, 4);
    }
  }
  // ---- control surface
  find(id) { return CONTROLS.find((c) => c.id === id); }
  press(id) { this.dispatch(id, 'press'); }
  release(id) { this.dispatch(id, 'release'); }
  set(id, v) { this.dispatch(id, 'set', v); }
  turn(id, dv) { this.dispatch(id, 'turn', dv); }
  dispatch(id, kind, v) {
    if (!this.quiet) this.emit('input', { id, kind }); // a person (or MIDI) touched a control; auto-mix sets `quiet` for its own moves
    const m = /^d([12])\.(.+)$/.exec(id);
    if (m) {
      const d = this.d(+m[1]), n = m[2];
      if (kind === 'press') d.press(n); else if (kind === 'release') d.release(n);
      else if (kind === 'turn') d.turn(n, v);
      else { const ty = (this.find(id) || {}).type; if (n === 'master_tempo') d.keylock = !!v; else if (n === 'quantize') d.quantize = !!v; else if (n === 'slip') { if (!!v !== d.slip) d.press('slip'); } else if (n === 'reverse') { if (!!v !== d.reverse) d.press('reverse'); } else if (ty === 'B') { v ? d.press(n) : d.release(n); } else d.set(n, v); }
      return;
    }
    const mx = this.mix, ch = /^mix\.ch([12])\.(.+)$/.exec(id);
    const tog = (obj, k) => { obj[k] = !obj[k]; };
    if (ch) {
      const c = mx.ch[+ch[1] - 1], n = ch[2];
      if (n === 'cue') { if (kind === 'press') c.cue = !c.cue; else if (kind === 'set') c.cue = !!v; return; }
      if (/^kill_/.test(n)) { const i = { low: 0, mid: 1, hi: 2 }[n.slice(5)]; if (kind === 'press') c.kill[i] = !c.kill[i]; else if (kind === 'set') c.kill[i] = !!v; return; }
      if (kind !== 'set') return;
      if (n === 'input') c.input = v; else if (n === 'trim') c.trim = v; else if (n === 'color') c.color = v; else if (n === 'fader') c.fader = v;
      else if (n === 'eq_low') c.eq[0] = v; else if (n === 'eq_mid') c.eq[1] = v; else if (n === 'eq_hi') c.eq[2] = v; return;
    }
    const b = this.bfx, lib = this.lib;
    switch (id) {
      case 'mix.crossfader': if (kind === 'set') mx.xf = clamp(v, 0, 1); return;
      case 'mix.xf_curve': mx.xfCurve = v; return;
      case 'mix.master_level': mx.master = v; return;
      case 'mix.ch_fader_curve': mx.faderCurve = clamp(v, 1, 3) | 0; return;
      case 'mix.eq_mode': mx.eqMode = v; return;
      case 'mix.master_attenuator': mx.masterAtt = [0, -6, -12][v | 0] ?? 0; return;
      case 'mix.booth_attenuator': mx.boothAtt = [0, -6, -12][v | 0] ?? 0; return;
      case 'mix.hp_mono': if (kind === 'press') tog(mx, 'hpMono'); else if (kind === 'set') mx.hpMono = !!v; return;
      case 'scfx.param': mx.scParam = v; return;
      case 'hp.cue': if (kind === 'press') tog(mx, 'hpCue'); else if (kind === 'set') mx.hpCue = !!v; return;
      case 'hp.mixing': mx.hpMix = v; return;
      case 'hp.level': mx.hpLevel = v; return;
      case 'booth.level': mx.booth = v; return;
      case 'aux.select': mx.auxSel = v; return;
      case 'aux.trim': mx.auxTrim = v; return;
      case 'mic.mode': mx.mic.mode = v; return;
      case 'mic.eq_hi': mx.mic.hi = v; return;
      case 'mic.eq_low': mx.mic.lo = v; return;
      case 'mic.level1': mx.mic.l1 = v; return;
      case 'mic.level2': mx.mic.l2 = v; return;
      case 'bfx.select': b.select = clamp(v | 0, 0, 13); this.updateFxParams(); return;
      case 'bfx.channel': b.channel = clamp(v | 0, 0, 6); return;
      case 'bfx.time': if (kind === 'set') { b.timeMs = 1 + clamp(v, 0, 1) * 3999; this.updateFxParams(); } return;
      case 'bfx.level': if (kind === 'set') { b.level = clamp(v, 0, 1); this.updateFxParams(); } return;
      case 'bfx.beat_left': case 'bfx.beat_right': if (kind === 'press') { b.frac = clamp(b.frac + (id.endsWith('left') ? -1 : 1), 0, BEAT_FRACTIONS.length - 1); b.timeMs = -1; this.updateFxParams(); } return;
      case 'bfx.tap': if (kind === 'press') this.tapTempo(); return;
      case 'bfx.onoff': if (kind === 'press') this.fxToggle(); else if (kind === 'set') { if (!!v !== (b.pending ?? b.on)) this.fxToggle(); } return;
      case 'bfx.quantize': if (kind === 'press') tog(b, 'quant'); return;
    }
    if (id.startsWith('scfx.') && kind === 'press') { const i = COLOR_FX.indexOf(id.slice(5)); mx.scfx = mx.scfx === i ? -1 : i; return; }
    if (id === 'usb.rec' && kind === 'press') { this.rec.on = !this.rec.on; this.emit('rec', { on: this.rec.on }); return; }
    if (id === 'usb.track_mark' && kind === 'press') { this.rec.marks = (this.rec.marks || 0) + 1; this.emit('trackmark', { n: this.rec.marks }); return; }
    if (id.startsWith('usb.stop')) { if (kind === 'press') { const i = id.endsWith('2') ? 1 : 0; this.rec.stopped[i] = !this.rec.stopped[i]; } return; }
    if (id.startsWith('br.')) return this.browse(id.slice(3), kind, v);
  }
  browse(n, kind, v) {
    const lib = this.lib, list = () => this.visibleLibrary();
    if (n === 'rotary' && kind === 'turn') { lib.cursor = clamp(lib.cursor + Math.round(v), 0, Math.max(0, list().length - 1)); return; }
    if (n === 'sort') { lib.sort = v; lib.cursor = 0; return; }
    if (kind === 'set') {
      if (n === 'rating') { const t = this.library[v[0]]; if (t) t.rating = clamp(v[1] | 0, 0, 5); return; }
      if (n === 'filter_rating') { lib.minRating = clamp(v | 0, 0, 5); lib.cursor = 0; return; }
      if (n === 'filter_bpm') { lib.filterBpm = !!v; lib.cursor = 0; return; }
      if (n === 'filter_key') { lib.filterKey = !!v; lib.cursor = 0; return; }
    }
    if (kind !== 'press' && !(n === 'search' && kind === 'set') && !(n === 'preview')) return;
    const cur = () => list()[lib.cursor];
    switch (n) {
      case 'source': case 'browse': case 'playlist': lib.stack = []; lib.view = n; lib.cursor = 0; lib.menu = false; return;
      case 'tag_list': lib.stack.push(lib.view); lib.view = 'tag_list'; lib.cursor = 0; return;
      case 'search': if (kind === 'set') { lib.query = String(v || ''); lib.cursor = 0; } else { lib.stack.push(lib.view); lib.view = 'search'; } return;
      case 'menu': lib.menu = !lib.menu; return;
      case 'back': if (lib.stack.length) { lib.view = lib.stack.pop(); lib.cursor = 0; } else lib.query = ''; return;
      case 'tag_track': { const t = cur(); if (!t) return; const i = this.library.indexOf(t); const k = lib.tags.indexOf(i); if (k >= 0) lib.tags.splice(k, 1); else if (lib.tags.length < 100) lib.tags.push(i); return; }
      case 'rotary_press': lib.menu = !lib.menu; return;
      case 'track_filter': lib.filter = !lib.filter; lib.cursor = 0; return;
      case 'filter_bpm': lib.filterBpm = lib.filterBpm === false; lib.cursor = 0; return;
      case 'filter_key': lib.filterKey = !lib.filterKey; lib.cursor = 0; return;
      case 'shortcut': lib.shortcut = !lib.shortcut; return;
      case 'load1': case 'load2': { const t = cur(); if (t) { const dn = n === 'load1' ? 1 : 2, d = this.d(dn), pl = this.d(dn); if (d.track === t && d.playing) this.instantDouble(dn === 1 ? 1 : 2); else this.loadTrack(dn, t); } return; }
      case 'preview': { const t = typeof v === 'number' ? this.library[v] : cur(); if (t) this.startPreview(t); return; }
    }
  }
  startPreview(t) { this.preview = { t: t.sr !== this.sr ? this.resample(t) : t, pos: Math.max(0, (t.firstBeat || 0) * this.sr + 32 * 60 / (t.bpm || 120) * this.sr) }; if (this.preview.pos > this.preview.t.L.length - this.sr * 5) this.preview.pos = 0; }
  // ---- beat fx glue
  fxBpm() { return this.bfx.bpmTap || (this.masterDeck.track ? this.masterDeck.bpmNow() : 120); }
  updateFxParams() {
    const b = this.bfx, f = b.fx, bpm = this.fxBpm(), beat = 60 / bpm;
    f.type = b.select; f.level = b.level;
    f.timeSec = b.timeMs > 0 ? b.timeMs / 1000 : BEAT_FRACTIONS[b.frac] * beat;
  }
  tapTempo() {
    const b = this.bfx, now = this.t / this.sr; if (b.taps.length && now - b.taps[b.taps.length - 1] > 2) b.taps = []; b.taps.push(now);
    if (b.taps.length >= 2) { const iv = []; for (let i = 1; i < b.taps.length; i++) iv.push(b.taps[i] - b.taps[i - 1]); b.bpmTap = 60 / (iv.reduce((a, c) => a + c) / iv.length); b.frac = 5; b.timeMs = -1; this.updateFxParams(); }
  }
  fxToggle() {
    const b = this.bfx, want = !(b.pending ?? b.on);
    if (b.quant) b.pending = want; else { b.on = want; b.pending = null; b.fx.on = b.on; }
  }
  // ---- audio
  render(n) {
    const o = { L: new Float32Array(n), R: new Float32Array(n), cueL: new Float32Array(n), cueR: new Float32Array(n), d1L: new Float32Array(n), d1R: new Float32Array(n), d2L: new Float32Array(n), d2R: new Float32Array(n) };
    this.tapOut = o; this.tapOn = true; this.process(o.L, o.R, o.cueL, o.cueR, n); this.tapOn = false; this.tapOut = null; return o;
  }
  process(oL, oR, cL, cR, n, off = 0) {
    for (let s = 0; s < n; s += 128) this.block(oL, oR, cL, cR, Math.min(128, n - s), off + s, s);
  }
  block(oL, oR, cL, cR, nb, o, rel) {
    const sr = this.sr, mx = this.mix, kc = 1 - Math.exp(-1 / (0.003 * sr));
    this.updateSync(nb);
    if (mx.scfx >= 0 || true) this.updateFxParams();
    for (const d of this.decks) { d.prep(nb); d.render(nb, this.tmp[d.n - 1][0], this.tmp[d.n - 1][1]); if (this.tapOn) { this.tapOut['d' + d.n + 'L'].set(this.tmp[d.n - 1][0].subarray(0, nb), rel); this.tapOut['d' + d.n + 'R'].set(this.tmp[d.n - 1][1].subarray(0, nb), rel); } }
    for (const d of this.decks) {
      if (!d.track || !d.playing) continue;
      if (d.playedTrack !== d.track) { d.playedTrack = d.track; d.played = 0; }
      d.played += nb;
      if (d.played >= 60 * sr) { const i = this.library.indexOf(d.track); if (i >= 0 && !this.history.includes(i) && this.history.length < 999) this.history.push(i); }
    }
    // quantised fx on/off
    const b = this.bfx;
    if (b.pending !== null) { const md = this.masterDeck, bp = md.track ? md.beatPos() : this.t / sr * this.fxBpm() / 60; const idx = Math.floor(bp); if (b.clock !== idx) { b.clock = idx; b.on = b.pending; b.pending = null; b.fx.on = b.on; } }
    const beatSec = 60 / this.fxBpm();
    // master tempo-aware gains
    const cf = xfGains(mx.xf, mx.xfCurve), fc = FADER_CURVES[mx.faderCurve - 1], aGain = dbToGain(mx.masterAtt), micOn = mx.mic.mode > 0;
    const gl = [0, 0].map((_, i) => fc(mx.ch[i].fader) * cf[i]);
    const eqTarget = mx.ch.map((c) => c.eq.map((e, k) => { if (c.kill[k]) return 0; const db = e < 0.5 ? (mx.eqMode ? -80 : -26) * (1 - e / 0.5) : 6 * (e - 0.5) / 0.5; return mx.eqMode && e < 0.02 ? 0 : dbToGain(db); }));
    mx.ch.forEach((c, i) => c.eq3.setGains(eqTarget[i][0], eqTarget[i][1], eqTarget[i][2]));
    const tg = [0, 1].map((i) => dbToGain(-18 + 36 * mx.ch[i].trim));
    const colorAmt = mx.ch.map((c) => { const a = (c.color - 0.5) * 2; return Math.abs(a) < 0.03 ? 0 : a; });
    const px = this.preview; const hpOn = true;
    const mg = mx.master * aGain, auxG = mx.auxSel ? dbToGain(-24 + 24 * mx.auxTrim) : 0, hpG = mx.hpLevel * mx.hpLevel * 1.4, bG = mx.booth * dbToGain(mx.boothAtt);
    const k = this.kick, mic = this.ext.mic; this.micEq.setGains(dbToGain((mx.mic.lo - 0.5) * 24), 1, dbToGain((mx.mic.hi - 0.5) * 24));
    let duckT = 1; if (mx.mic.mode === 2 && mic) { let pk = 0; for (let i = 0; i < nb; i++) pk = Math.max(pk, Math.abs(mic[i] || 0)); if (pk * (mx.mic.l1 + mx.mic.l2) >= 0.316) duckT = dbToGain(-24); }
    let peakL = 0, peakR = 0;
    for (let i = 0; i < nb; i++) {
      let pL = 0, pR = 0, cueL = 0, cueR = 0;
      const post = [[0, 0], [0, 0]];
      for (let c = 0; c < 2; c++) {
        const ch = mx.ch[c];
        let xl, xr;
        if (ch.input === 0) { xl = this.tmp[c][0][i]; xr = this.tmp[c][1][i]; } else { const e = this.ext[ch.input === 1 ? 'line' + (c + 1) : 'phono' + (c + 1)]; xl = e ? (e[0][i] || 0) : 0; xr = e ? (e[1] ? e[1][i] || 0 : xl) : 0; }
        xl *= tg[c]; xr *= tg[c];
        const eq = ch.eq3; xl = eq.processSample(0, xl); xr = eq.processSample(1, xr);
        xl = ch.cfx.tick(0, xl, mx.scfx, colorAmt[c], mx.scParam, beatSec); xr = ch.cfx.tick(1, xr, mx.scfx, colorAmt[c], mx.scParam, beatSec);
        const pk = Math.max(Math.abs(xl), Math.abs(xr)); ch.meter = pk > ch.meter ? pk : ch.meter * 0.99995;
        if (ch.cue) { cueL += xl; cueR += xr; }
        ch.g += (gl[c] - ch.g) * kc; post[c][0] = xl * ch.g; post[c][1] = xr * ch.g;
      }
      const bf = b.fx;
      if (b.channel === 0 || b.channel === 3) { bf.tick(post[0][0], post[0][1]); post[0][0] = bf.oL; post[0][1] = bf.oR; } else if (b.channel === 1 || b.channel === 4) { bf.tick(post[1][0], post[1][1]); post[1][0] = bf.oL; post[1][1] = bf.oR; }
      pL = post[0][0] + post[1][0]; pR = post[0][1] + post[1][1];
      mx.duck += (duckT - mx.duck) * 0.0005; pL *= mx.duck; pR *= mx.duck;
      if (micOn && mic) { let mv = this.micEq.processSample(0, (mic[i] || 0)) * (mx.mic.l1 + mx.mic.l2); if (b.channel === 5) { bf.tick(mv, mv); mv = 0.5 * (bf.oL + bf.oR); } pL += mv; pR += mv; }
      if (auxG && this.ext.aux) { let aL = (this.ext.aux[0][i] || 0) * auxG, aR = (this.ext.aux[1] ? this.ext.aux[1][i] || 0 : this.ext.aux[0][i] || 0) * auxG; if (b.channel === 6) { bf.tick(aL, aR); aL = bf.oL; aR = bf.oR; } pL += aL; pR += aR; }
      if (b.channel === 2) { bf.tick(pL, pR); pL = bf.oL; pR = bf.oR; }
      pL *= mg; pR *= mg;
      let aL = Math.abs(pL), aR = Math.abs(pR); if (aL > 1 || aR > 1) { mx.clip = 0.5 * sr; pL = clamp(pL, -1, 1); pR = clamp(pR, -1, 1); }
      peakL = Math.max(peakL, aL); peakR = Math.max(peakR, aR);
      oL[o + i] = pL; oR[o + i] = pR;
      // headphones
      let hL = cueL * (1 - mx.hpMix) + pL * mx.hpMix, hR = cueR * (1 - mx.hpMix) + pR * mx.hpMix;
      if (px && mx.hpCue) { const ip = px.pos | 0; if (ip < px.t.L.length - 1) { hL += px.t.L[ip] * 0.7; hR += px.t.R[ip] * 0.7; px.pos += 1; } else this.preview = null; }
      if (mx.hpMono) { const m = 0.5 * (hL + hR); hL = hR = m; }
      cL[o + i] = hL * hpG; cR[o + i] = hR * hpG;
      // analysis
      const mono = 0.5 * (pL + pR); k.lp += (mono - k.lp) * 0.0187; k.lp3 += (mono - k.lp3) * 0.3;
      const lo = Math.abs(k.lp), mi = Math.abs(k.lp3 - k.lp), hi = Math.abs(mono - k.lp3);
      k.low += (lo - k.low) * (lo > k.low ? 0.05 : 0.0008); k.mid += (mi - k.mid) * (mi > k.mid ? 0.05 : 0.002); k.high += (hi - k.high) * (hi > k.high ? 0.05 : 0.003);
      k.env = k.low;
    }
    mx.clip = Math.max(0, mx.clip - nb);
    mx.masterMeter[0] = Math.max(peakL, mx.masterMeter[0] * 0.9); mx.masterMeter[1] = Math.max(peakR, mx.masterMeter[1] * 0.9);
    const nk = clamp(k.env * 3, 0, 1);
    if (k.armed && nk > 0.28 && this.t - k.last > 0.09 * sr) { k.armed = false; k.last = this.t; this.emit('kick', { env: nk, t: this.t / sr }); } else if (!k.armed && nk < 0.12) k.armed = true;
    // beat events from the master deck
    const md = this.masterDeck;
    if (md.track && md.playing) { const idx = Math.floor(md.beatPos()); if (idx !== this.lastBeat && idx >= 0) { this.lastBeat = idx; this.emit('beat', { deck: md.n, beat: ((idx % 4) + 4) % 4, bar: Math.floor(idx / 4), bpm: md.bpmNow(), t: this.t / sr }); } }
    this.t += nb; this.frameCount += nb;
    if (this.frameCount >= 512) { this.frameCount = 0; this.emit('frame', this.snapshotLite()); }
  }
  snapshotLite() {
    const k = this.kick, mx = this.mix;
    return { t: this.t / this.sr, kick: clamp(k.env * 3, 0, 1), bands: { low: clamp(k.low * 3, 0, 1), mid: clamp(k.mid * 4, 0, 1), high: clamp(k.high * 6, 0, 1) },
      meters: { ch1: mx.ch[0].meter, ch2: mx.ch[1].meter, master: mx.masterMeter.slice(), clip: mx.clip > 0 }, decks: this.decks.map((d) => ({ pos: d.pos, playing: d.playing, bpm: d.track ? d.bpmNow() : 0, loop: d.loop.on, sync: d.sync })) };
  }
  getState() {
    const mx = this.mix, b = this.bfx;
    return {
      t: this.t / this.sr, master: this.master + 1, decks: this.decks.map((d) => ({
        n: d.n, name: d.track && d.track.name, bpm: d.track ? d.bpm : 0, firstBeat: d.track ? d.fb / this.sr : 0, bpmNow: d.track ? d.bpmNow() : 0, pos: d.pos, len: d.track ? d.track.L.length : 0, cue: d.cue, playing: d.playing, hotcues: d.hotcues, memory: d.memory, loop: { ...d.loop },
        tempoPos: d.tempoPos, range: TEMPO_RANGES[d.range], ratio: d.track ? d.ratio() : 1, keylock: d.keylock, sync: d.sync, quantize: d.quantize, slip: d.slip, ghost: d.ghostOn ? d.ghost : null, reverse: d.reverse, vinyl: d.vinyl, padMode: d.padMode,
        touching: d.touching, phase: d.track ? d.phase() : 0, autoCue: d.autoCue, timeRemain: d.timeRemain, playMode: d.playMode,
        hotcueAutoload: d.hotcueAutoload, needleLock: d.needleLock, cueLevel: d.cueLevel, vsaMode: d.vsaMode, jumpBeats: this.t - d.jumpAt < 1.5 * this.sr ? d.lastJump : 0,
        stems: d.stemState(), shift: d.shift, jogWeight: d.jogWeight, vinylAdj: d.vinylAdj, loadLock: d.loadLock, quantBeat: d.quantBeat, scan: d.scan, bend: d.bend,
        gridShift: d.gridShiftSamples, padActive: d.activePad(), seconds: d.track ? d.track.L.length / this.sr : 0, time: d.pos / this.sr, trackNo: d.track ? this.library.findIndex((t) => sameTrack(t, d.track)) + 1 : 0, id: d.track ? d.track.id : undefined,
      })),
      mixer: { ch: mx.ch.map((c) => ({ input: c.input, trim: c.trim, eq: c.eq.slice(), kill: c.kill.slice(), color: c.color, cue: c.cue, fader: c.fader, meter: c.meter })), xf: mx.xf, xfCurve: mx.xfCurve, master: mx.master, scfx: mx.scfx, scParam: mx.scParam, hpMix: mx.hpMix, hpLevel: mx.hpLevel, hpCue: mx.hpCue, booth: mx.booth, clip: mx.clip > 0, mic: { ...mx.mic }, faderCurve: mx.faderCurve, eqMode: mx.eqMode, masterAtt: mx.masterAtt, boothAtt: mx.boothAtt, hpMono: mx.hpMono, auxSel: mx.auxSel, auxTrim: mx.auxTrim },
      bfx: { select: b.select, name: BEAT_FX[b.select], channel: b.channel, on: b.on, pending: b.pending, level: b.level, timeSec: b.fx.timeSec, bpm: this.fxBpm(), quant: b.quant, frac: b.frac, timeMs: b.timeMs, tapped: b.bpmTap > 0 }, lib: { ...this.lib, size: this.library.length, visible: this.visibleLibrary().map((t) => this.library.indexOf(t)), history: this.history.slice() },
      rec: { on: this.rec.on, marks: this.rec.marks, stopped: this.rec.stopped.slice() }, preview: !!this.preview,
    };
  }
}
