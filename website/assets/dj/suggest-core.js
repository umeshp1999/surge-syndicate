// Harmonic mixing helpers (DOM-free): which key a track really has, which tracks go next, the Camelot wheel layout.
// A key we only GUESSED from audio is never allowed to steer a suggestion unless its fit is above KEY_TRUST
// (measured: 78 % of such guesses are exact on 60 labelled clips, see _swarm/task-65/key-report.md); below it the
// suggestions fall back to tempo only and say so.
import { camelot } from './key-core.js';

export const KEY_TRUST = 0.55;
const SOURCES = [['manualKey', 'manual'], ['engineKey', 'engine'], ['rekordboxKey', 'rekordbox'], ['tagKey', 'tag'], ['key', 'tag'], ['audiusKey', 'audius']];
const SOURCE_NAMES = { manual: 'set by you', engine: 'known (SURGE engine)', rekordbox: 'from rekordbox', tag: 'from file tags', audius: 'from Audius' };

const code = (k) => (k ? `${k.num}${k.minor ? 'A' : 'B'}` : null);

/** @returns {{camelot:string|null, source:string, trusted:boolean, label:string}} */
export function resolveKey(t) {
  for (const [field, source0] of SOURCES) {
    const raw = t?.[field], v = raw && typeof raw === 'object' ? raw.camelot || raw.name : raw; // the engine hands over {name, camelot}
    const source = field === 'key' && t.genre ? 'engine' : source0; // a genre-engine track's own key is exact
    const k = camelot(v);
    if (k) return { camelot: code(k), source, trusted: true, label: `${code(k)} ${SOURCE_NAMES[source]}` };
  }
  const e = t?.keyEst, k = camelot(e?.camelot || e?.name);
  if (k) {
    if (e.confidence >= KEY_TRUST) return { camelot: code(k), source: 'estimate', trusted: true, label: `${code(k)} estimate (${Math.round(e.confidence * 100)}%)` };
    return { camelot: code(k), source: 'unsure', trusted: false, label: `${code(k)}? unsure, tempo only` };
  }
  return { camelot: null, source: 'none', trusted: false, label: 'no key' };
}

/** Camelot mixing rule between two keys, or null when they clash. */
export function relationLabel(a, b) {
  const x = camelot(a), y = camelot(b);
  if (!x || !y) return null;
  if (x.num === y.num) return x.minor === y.minor ? 'same key' : 'relative';
  const d = (y.num - x.num + 12) % 12;
  if (x.minor === y.minor) { if (d === 1 || d === 11) return 'smooth'; if (d === 2) return 'energy lift'; }
  return null;
}
const REL_RANK = { 'same key': 0, smooth: 1, relative: 2, 'energy lift': 3 };

/** Tempo distance as a fraction, folding half/double time. */
export function bpmGap(a, b) {
  if (!(a > 0) || !(b > 0)) return { gap: Infinity, octave: false };
  const direct = Math.abs(b / a - 1);
  const alt = Math.min(Math.abs(b / a * 2 - 1), Math.abs(b / a / 2 - 1));
  return alt < direct ? { gap: alt, octave: true } : { gap: direct, octave: false };
}
export const MIX_BPM_GAP = 0.06;

const same = (a, b) => (a.id !== undefined || b.id !== undefined ? a.id === b.id : a.name === b.name);

export function suggestNext(current, library, { limit = 12 } = {}) {
  const cur = resolveKey(current), pool = library.filter((t) => !same(t, current));
  const tempo = pool.map((t) => ({ t, ...bpmGap(current.bpm, t.bpm) })).filter((x) => x.gap <= MIX_BPM_GAP);
  const item = (x, k, relation) => ({ ref: x.t, id: x.t.id, name: x.t.name, bpm: x.t.bpm, camelot: k?.camelot ?? null, relation, keySource: k?.source ?? 'none', octave: x.octave, bpmGap: x.gap });
  if (!cur.trusted) {
    const items = tempo.sort((p, q) => p.gap - q.gap).slice(0, limit).map((x) => item(x, resolveKey(x.t), null));
    return { mode: 'bpm', reason: cur.camelot ? 'This track\u2019s key is only a weak guess, so the list uses tempo only.' : 'This track has no key, so the list uses tempo only.', items, skippedNoKey: 0 };
  }
  let skippedNoKey = 0; const items = [];
  for (const x of tempo) {
    const k = resolveKey(x.t);
    if (!k.trusted) { skippedNoKey++; continue; }
    const rel = relationLabel(cur.camelot, k.camelot);
    if (rel) items.push({ x, k, rel });
  }
  items.sort((p, q) => (p.x.octave - q.x.octave) || (REL_RANK[p.rel] - REL_RANK[q.rel]) || (p.x.gap - q.x.gap));
  return { mode: 'key', reason: '', items: items.slice(0, limit).map(({ x, k, rel }) => item(x, k, rel)), skippedNoKey };
}

/** Layout of the Camelot wheel: 24 slots, 1..12 clockwise from the top, B (major) outer ring, A (minor) inner. */
export function wheelGeometry(current, { size = 1, inner = 0.5, outer = 0.8 } = {}) {
  const cur = camelot(current), slots = [];
  for (let n = 1; n <= 12; n++) for (const minor of [true, false]) {
    const cam = `${n}${minor ? 'A' : 'B'}`, angle = (n - 1) * 30, rad = angle * Math.PI / 180, r = (minor ? inner : outer) * size;
    const state = !cur ? 'none' : cam === code(cur) ? 'current' : relationLabel(code(cur), cam) ? 'compatible' : 'none';
    slots.push({ camelot: cam, num: n, minor, angle, r, x: Math.sin(rad) * r, y: -Math.cos(rad) * r, state });
  }
  return { slots, current: code(cur) };
}
