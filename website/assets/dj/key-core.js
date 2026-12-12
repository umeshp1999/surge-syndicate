// Harmonic mixing: musical key -> Camelot wheel position. Accepts "F# minor", "Am", "C major" or "8A".
const PC = { C: 0, 'C#': 1, DB: 1, D: 2, 'D#': 3, EB: 3, E: 4, F: 5, 'F#': 6, GB: 6, G: 7, 'G#': 8, AB: 8, A: 9, 'A#': 10, BB: 10, B: 11 };

export function camelot(key) {
  const s = String(key || '').trim();
  const c = /^(1[0-2]|[1-9])([AB])$/i.exec(s);
  if (c) return { num: +c[1], minor: c[2].toUpperCase() === 'A' };
  const m = /^([A-G][#b]?)\s*(m|min|minor|maj|major)?$/i.exec(s);
  if (!m) return null;
  const pc = PC[m[1].toUpperCase()], minor = /^(m|min|minor)$/i.test(m[2] || '') && m[2] !== 'M';
  return { num: ((pc * 7 + (minor ? 4 : 7)) % 12) + 1, minor };
}

/** Same number (relative major/minor) or one step round the wheel in the same mode. */
export function keyCompatible(a, b) {
  const x = camelot(a), y = camelot(b);
  if (!x || !y) return false;
  if (x.num === y.num) return true;
  const d = Math.abs(x.num - y.num);
  return x.minor === y.minor && (d === 1 || d === 11);
}
