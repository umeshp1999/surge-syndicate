// SURGE DJ auto-mix (DOM-free). Picks a next track that fits (Camelot key, then tempo), loads it on the free deck,
// syncs it and blends it in over N bars with a bass swap in the middle. It only ever uses the public controls
// (the same ids a person or a MIDI controller uses) and lets go the moment a person touches any control.
import { suggestNext, bpmGap, MIX_BPM_GAP, resolveKey } from './suggest-core.js';

export const MIX_BARS = [16, 32];
export const START_RAMP_S = 0.06; // measured on Core: play pressed from rest reaches speed after losing this much time

/** Where a blend of `bars` bars should start so it ends with the outgoing track: on a 4-bar line, ending at or before the last beat. */
export function planMix(totalBeats, bars = 16) {
  if (totalBeats < bars * 4 + 4) bars = Math.max(2, Math.floor((totalBeats - 4) / 4)); // short track: blend what is there
  const startBeat = Math.max(0, Math.floor((totalBeats + 1 - bars * 4) / 16) * 16); // +1: a track is rarely a whole number of beats long
  return { startBeat, endBeat: startBeat + bars * 4, bars };
}

const same = (a, b) => a === b || (a && b && (a.id !== undefined || b.id !== undefined ? a.id === b.id : a.name === b.name));

/** The next track: key-compatible at a mixable tempo, else nearest tempo in reach, else anything unplayed. */
export function pickNext(current, library, played) {
  const pool = library.filter((t) => !played.has(t.name) && !same(t, current));
  if (!pool.length) return null;
  const s = suggestNext(current, pool);
  if (s.mode === 'key' && s.items.length) { const it = s.items[0]; return { track: it.ref, mode: 'key', relation: it.relation, camelot: it.camelot, reason: `${it.camelot} fits ${resolveKey(current).camelot} (${it.relation}), ${Math.round(it.bpm)} BPM` }; }
  const tempo = pool.map((t) => ({ t, ...bpmGap(current.bpm, t.bpm) })).filter((x) => x.gap <= MIX_BPM_GAP).sort((a, b) => a.gap - b.gap);
  if (tempo.length) return { track: tempo[0].t, mode: 'bpm', relation: null, camelot: resolveKey(tempo[0].t).camelot, reason: s.mode === 'bpm' ? s.reason : 'No other track fits the key; nearest tempo.' };
  const any = [...pool].sort((a, b) => Math.abs((a.bpm || 0) - (current.bpm || 0)) - Math.abs((b.bpm || 0) - (current.bpm || 0)))[0];
  return { track: any, mode: 'any', relation: null, camelot: resolveKey(any).camelot, reason: 'Nothing else is near in key or tempo; the closest left.' };
}

/** Adapter for a Core in this thread. Its own moves set core.quiet so they do not count as a person's. */
export function coreIO(core) {
  const quiet = (fn) => { const q = core.quiet; core.quiet = true; try { return fn(); } finally { core.quiet = q; } };
  return {
    sr: core.sr, library: core.library,
    state: () => core.getState(),
    press: (id) => quiet(() => core.press(id)), release: (id) => quiet(() => core.release(id)), set: (id, v) => quiet(() => core.set(id, v)),
    tap(id) { quiet(() => { core.press(id); core.release(id); }); },
    load: (deck, track, play = false) => quiet(() => core.loadTrack(deck, track, { play })),
    audio: (t) => (t && t.L ? { L: t.L, R: t.R, sr: t.sr || core.sr } : null),
    onInput: (cb) => core.on('input', cb),
  };
}

/** Adapter for the page: the console runs in an AudioWorklet, so state arrives ~14x a second and every move is posted tagged `auto`. */
export function engineIO(dj) {
  return {
    get sr() { return dj.ctx?.sampleRate || 44100; },
    get library() { return dj.library; },
    state: () => dj.state,
    press: (id) => dj.sendAuto(id, 'press'), release: (id) => dj.sendAuto(id, 'release'), set: (id, v) => dj.sendAuto(id, 'set', v),
    tap(id) { dj.sendAuto(id, 'press'); dj.sendAuto(id, 'release'); },
    load: (deck, track, play = false) => { const i = dj.library.indexOf(track); if (i >= 0) dj.loadToDeck(deck, i, { play }); },
    audio: (t) => (t && t._audio ? { L: t._audio.L, R: t._audio.R, sr: t._audio.sr } : null),
    onInput(cb) { dj.watchInput(true); const off = dj.on('input', cb); return () => { off(); dj.watchInput(false); }; },
  };
}

const smooth = (p) => p * p * (3 - 2 * p);
const rmsOf = (a, from, n) => { let s = 0, c = 0; for (let i = Math.max(0, from | 0); i < Math.min(a.length, (from + n) | 0); i += 2) { s += a[i] * a[i]; c++; } return Math.sqrt(s / Math.max(1, c)); };

export class AutoMix {
  /** @param io adapter (coreIO or the page's engine adapter)  @param opts {bars, smartFader, mixes} */
  constructor(io, { bars = 16, smartFader = false, mixes = Infinity } = {}) {
    this.io = io; this.bars = bars; this.smart = !!smartFader; this.maxMixes = mixes;
    this.phase = 'idle'; this.history = []; this.mixIndex = 0; this.progress = 0; this.listeners = []; this.leadDeck = 1; this.incomingDeck = 2; this.plan = null; this.next = null;
    this.off = io.onInput?.((e) => this.touched(e));
  }
  on(fn) { this.listeners.push(fn); return () => { this.listeners = this.listeners.filter((f) => f !== fn); }; }
  emit(type, data = {}) { const e = { type, ...data }; for (const f of this.listeners) f(e); }
  get active() { return ['arming', 'waiting', 'mixing'].includes(this.phase); }
  dispose() { this.off?.(); this.off = null; }

  // a person touched a control: let go, leave everything exactly where it is
  touched(e) {
    if (!this.active) return;
    const during = this.phase; this.phase = 'manual';
    this.emit('handover', { id: e.id, during, progress: this.progress });
  }
  abort() { if (this.active) { this.phase = 'manual'; this.emit('handover', { id: null, during: 'abort', progress: this.progress }); } }

  start() {
    if (this.active) return;
    const st = this.io.state(); let lead = st.decks.find((d) => d.n === st.master && d.playing) || st.decks.find((d) => d.playing);
    this.history = []; this.mixIndex = 0; this.progress = 0;
    if (!lead) {
      const first = this.io.library[0]; if (!first) { this.phase = 'finished'; this.emit('done', { reason: 'empty library' }); return; }
      this.io.load(1, first, true); lead = { n: 1, name: first.name };
    }
    this.leadDeck = lead.n; this.incomingDeck = 3 - lead.n;
    this.history.push({ name: lead.name, deck: lead.n }); this.phase = 'arming'; this.emit('start', { deck: lead.n, name: lead.name });
    this.io.press(`d${lead.n}.master`);
  }

  deckBeat(d) { const sr = d.len / d.seconds; return (d.pos / sr - d.firstBeat) * d.bpm / 60; }

  tick() {
    if (!this.active) return;
    const io = this.io, st = io.state(), lead = st.decks[this.leadDeck - 1], inc = st.decks[this.incomingDeck - 1], L = this.leadDeck, I = this.incomingDeck;
    if (this.phase === 'arming') {
      const cur = io.library.find((t) => t.name === lead.name) || { name: lead.name, bpm: lead.bpm };
      const played = new Set(this.history.map((h) => h.name)), pick = pickNext(cur, io.library, played);
      if (!pick) { this.phase = 'finished'; this.emit('done', { reason: 'no track left' }); return; }
      this.next = pick; io.load(I, pick.track, false);
      io.set(`mix.ch${I}.eq_low`, 0); io.set(`mix.ch${L}.eq_low`, 0.5); io.set(`mix.ch${I}.trim`, 0.5);
      io.set('mix.crossfader', L === 1 ? 0 : 1);
      if (this.smart) io.set('mix.xf_curve', 1);
      io.press(`d${L}.master`); io.tap(`d${I}.sync`);
      const total = lead.len / (lead.len / lead.seconds) * lead.bpm / 60; // beats in the leader
      const now = this.deckBeat(lead); this.plan = planMix(total, this.bars);
      if (now > this.plan.startBeat) { const s = Math.ceil(now / 4) * 4, bars = Math.max(2, Math.floor((total - s - 2) / 4)); this.plan = { startBeat: s, endBeat: s + bars * 4, bars }; }
      if (this.smart) this.trimIncoming(cur, pick.track);
      this.phase = 'waiting'; this.emit('next', { name: pick.track.name, mode: pick.mode, relation: pick.relation, camelot: pick.camelot, reason: pick.reason, plan: this.plan });
      return;
    }
    const beat = this.deckBeat(lead), p = Math.max(0, Math.min(1, (beat - this.plan.startBeat) / (this.plan.bars * 4)));
    if (this.phase === 'waiting') {
      if (!lead.playing) return; // paused by a person who has not touched a control we watch: just wait
      if (beat >= this.plan.startBeat) {
        // the tick lands a little after the blend point: start the incoming deck that far INTO its track, so its first beat and the leader's line up
        const late = beat - this.plan.startBeat, sr = inc.len / inc.seconds, ratio = lead.bpmNow / inc.bpm || 1;
        // plus the platter's start-up ramp (measured: a deck pressed from rest loses 60 ms against real time), so the first beats line up
        if (inc.len) io.set(`d${I}.needle`, Math.min(1, (inc.firstBeat * sr + late * 60 / inc.bpm * sr + START_RAMP_S * sr * ratio) / (inc.len - 1)));
        io.tap(`d${I}.play`); this.swapped = false; this.phase = 'mixing'; this.emit('mix-start', { from: lead.name, to: this.next.track.name, bars: this.plan.bars }); }
      return;
    }
    // mixing
    this.progress = p; this.lastXf ??= null;
    const e = this.smart ? smooth(p) : p, x = L === 1 ? e : 1 - e;
    if (this.lastXf === null || Math.abs(x - this.lastXf) > 0.002) { io.set('mix.crossfader', x); this.lastXf = x; }
    if (!this.swapped && beat >= this.plan.startBeat + this.plan.bars * 2) { io.set(`mix.ch${I}.eq_low`, 0.5); io.set(`mix.ch${L}.eq_low`, 0); this.swapped = true; this.emit('bass-swap', { beat }); }
    if (p >= 1 || !lead.playing) this.finishMix(lead, inc);
  }

  trimIncoming(cur, next) {
    const a = this.io.audio?.(this.io.library.find((t) => t.name === cur.name)), b = this.io.audio?.(next);
    if (!a || !b) return;
    const beatsA = this.plan.bars * 4, la = rmsOf(a.L, this.plan.startBeat * 60 / (cur.bpm || 120) * a.sr, beatsA * 60 / (cur.bpm || 120) * a.sr), lb = rmsOf(b.L, 0, beatsA * 60 / (next.bpm || 120) * b.sr);
    if (!(la > 1e-5) || !(lb > 1e-5)) return;
    const db = Math.max(-6, Math.min(6, 20 * Math.log10(la / lb))); this.io.set(`mix.ch${this.incomingDeck}.trim`, 0.5 + db / 36);
  }

  finishMix(lead) {
    const io = this.io, L = this.leadDeck, I = this.incomingDeck;
    io.set('mix.crossfader', L === 1 ? 1 : 0); this.lastXf = null;
    io.set(`mix.ch${L}.eq_low`, 0.5); io.set(`mix.ch${L}.trim`, 0.5); io.set(`mix.ch${I}.eq_low`, 0.5);
    if (lead.playing) io.tap(`d${L}.play`);
    io.press(`d${I}.master`);
    this.history.push({ name: this.next.track.name, deck: I, mode: this.next.mode }); this.mixIndex++; this.progress = 0;
    this.emit('mix-end', { to: this.next.track.name, index: this.mixIndex });
    if (this.mixIndex >= this.maxMixes) { this.phase = 'finished'; this.emit('done', { reason: 'planned mixes done' }); return; }
    this.leadDeck = I; this.incomingDeck = L; this.phase = 'arming';
  }
}
