// SURGE DJ set recorder (DOM-free). Records the master bus to 16-bit WAV and writes the tracklist as it goes:
// a track is listed when it becomes audible (deck playing and its fader x crossfader gain above a floor), so the list is
// what the room heard, not what was loaded. Audius audio is never written (silence + a note) until the owner clears the rights.
import { xfGains } from './core.js';

export const AUDIBLE = 0.1;          // gain at which a deck counts as "in the mix"
export const SOLID = 0.3;            // gain that counts towards the minimum play time
export const MIN_PLAY_S = 20;        // shorter than this is a preview, not a track in the set
export const EXCLUDED_SOURCES = new Set(['audius']);

export function wavHeader(sr, frames) {
  const buf = new ArrayBuffer(44), v = new DataView(buf), tag = (o, s) => { for (let i = 0; i < 4; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  const bytes = frames * 4;
  tag(0, 'RIFF'); v.setUint32(4, 36 + bytes, true); tag(8, 'WAVE'); tag(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 2, true);
  v.setUint32(24, sr, true); v.setUint32(28, sr * 4, true); v.setUint16(32, 4, true); v.setUint16(34, 16, true); tag(36, 'data'); v.setUint32(40, bytes, true);
  return buf;
}

export function stamp(sec) { const s = Math.floor(sec), h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60); return `${h}:${String(m).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`; }

export class SetRecorder {
  /** @param {{sr:number, lookup?:(name:string)=>object, maxSeconds?:number}} o  lookup(name) -> {key, source, artist...} for a track name */
  constructor({ sr, lookup = () => ({}), maxSeconds = 3600 } = {}) {
    this.sr = sr; this.lookup = lookup; this.maxFrames = Math.round(maxSeconds * sr);
    this.reset();
  }
  reset() { this.chunks = []; this.frames = 0; this.on = false; this.truncated = false; this.excludedFrames = 0; this.active = new Map(); this.entries = []; this.marks = []; this.muting = false; this.lastAudible = []; }
  start() { this.reset(); this.on = true; }
  get seconds() { return this.frames / this.sr; }

  /** Call with Core.getState() a few times a second. */
  observe(s) {
    if (!this.on) return;
    const now = this.seconds, dt = Math.max(0, Math.min(1, now - (this.prevObs ?? now))) || 0.07; this.prevObs = now; const { xf, xfCurve, ch } = s.mixer, xg = xfGains(xf, xfCurve), seen = new Set(); let mute = false; this.lastAudible = [];
    s.decks.forEach((d, i) => {
      if (!d.name || !d.playing) return;
      const gain = (ch[i].fader ?? 1) * xg[i];
      if (gain < AUDIBLE) return;
      const info = this.lookup(d.name) || {}, key = `${i}:${d.name}`; seen.add(key);
      let e = this.active.get(key);
      if (!e) { e = { name: d.name, deck: d.n, bpm: d.bpm, key: info.key, source: info.source, artist: info.artist, start: now, end: now, solid: 0, excluded: false }; this.active.set(key, e); this.entries.push(e); }
      e.end = now; if (gain >= SOLID) e.solid += dt; e.bpm = d.bpm || e.bpm;
      this.lastAudible.push(e);
      if (EXCLUDED_SOURCES.has(info.source)) { e.excluded = true; mute = true; }
    });
    for (const key of [...this.active.keys()]) if (!seen.has(key)) this.active.delete(key); // stopped being audible: a later return is a new line
    this.muting = mute;
  }

  push(L, R) {
    if (!this.on) return;
    let n = Math.min(L.length, this.maxFrames - this.frames);
    if (n < L.length) this.truncated = true;
    if (n <= 0) return;
    const out = new Int16Array(n * 2), mute = this.muting, q = (x) => { const v = x * 32767; return v > 32767 ? 32767 : v < -32767 ? -32767 : Math.round(v); };
    if (!mute) for (let i = 0; i < n; i++) { out[2 * i] = q(L[i]); out[2 * i + 1] = q(R[i]); } else this.excludedFrames += n;
    this.chunks.push(out); this.frames += n;
  }

  mark(label) { const a = this.lastAudible[0]; this.marks.push({ at: this.seconds, name: label || (a ? a.name : ''), n: this.marks.length + 1 }); }

  stop() {
    this.on = false;
    const list = this.entries.filter((e) => e.solid >= MIN_PLAY_S || e.end - e.start >= MIN_PLAY_S * 2).sort((a, b) => a.start - b.start).map((e, i) => ({ n: i + 1, ...e }));
    for (const e of list) e.end = Math.min(e.end + 0.1, this.seconds);
    return { sr: this.sr, frames: this.frames, seconds: this.seconds, pcm: this.chunks, wavParts: [wavHeader(this.sr, this.frames), ...this.chunks], tracklist: list, marks: this.marks.slice(), truncated: this.truncated, excludedSeconds: this.excludedFrames / this.sr };
  }
}

export function tracklistTxt(list, { title = 'SURGE set', sr, date } = {}) {
  const lines = [`${title}${date ? ` - ${date}` : ''}`, ''];
  for (const t of list) {
    const bits = [t.bpm ? `${Math.round(t.bpm)} BPM` : '', t.key || '', `deck ${t.deck}`].filter(Boolean).join(' / ');
    lines.push(`${String(t.n).padStart(2, '0')}  ${stamp(t.start)}  ${t.name}${t.artist ? ` - ${t.artist}` : ''}  [${bits}]${t.excluded ? '  (Audius track, not recorded)' : ''}`);
  }
  lines.push('', 'Recorded with SURGE DJ.' + (list.some((t) => t.excluded) ? ' Audius tracks are listed but their audio is left out of the recording.' : ''));
  return lines.join('\n') + '\n';
}

export function cueSheet(list, wavName, { title = 'SURGE set' } = {}) {
  const clean = (s) => String(s).replace(/"/g, "'");
  const idx = (sec) => { const f = Math.floor((sec % 1) * 75), s = Math.floor(sec), m = Math.floor(s / 60); return `${String(m).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}:${String(f).padStart(2, '0')}`; };
  const out = [`TITLE "${clean(title)}"`, `FILE "${clean(wavName)}" WAVE`];
  for (const t of list) out.push(`  TRACK ${String(t.n).padStart(2, '0')} AUDIO`, `    TITLE "${clean(t.name)}"`, ...(t.artist ? [`    PERFORMER "${clean(t.artist)}"`] : []), `    INDEX 01 ${idx(t.start)}`);
  return out.join('\n') + '\n';
}
