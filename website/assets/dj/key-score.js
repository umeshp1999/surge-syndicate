// Scoring a key estimate against a known key (DOM-free). Used by the benchmark and by the tests.
// Classes follow the usual MIREX-style "close" relations, all read off the Camelot wheel:
//   exact    same number, same letter
//   relative same number, other letter (A minor <-> C major)
//   fifth    one step round the wheel, same letter (A minor <-> E minor / D minor)
//   parallel same tonic, other mode (A minor <-> A major)
import { camelot } from './key-core.js';

export function keyRelation(estimate, truth) {
  const a = camelot(estimate), b = camelot(truth);
  if (!a || !b) return 'none';
  if (a.num === b.num) return a.minor === b.minor ? 'exact' : 'relative';
  const d = Math.min(Math.abs(a.num - b.num), 12 - Math.abs(a.num - b.num));
  if (d === 1 && a.minor === b.minor) return 'fifth';
  // parallel: same tonic. Tonic number = (camelot num -> pitch class) differs by mode
  const pc = (k) => (((k.num - 1 - (k.minor ? 4 : 7)) * 7) % 12 + 12) % 12; // inverse of num = pc*7+off (7 is its own inverse mod 12)
  if (pc(a) === pc(b)) return 'parallel';
  return 'wrong';
}

/** @param {{estimate:string, truth:string}[]} rows */
export function scoreKeys(rows) {
  const n = rows.length, count = { exact: 0, relative: 0, fifth: 0, parallel: 0, wrong: 0, none: 0 };
  for (const r of rows) count[keyRelation(r.estimate, r.truth)]++;
  const pct = (x) => (n ? Math.round(1000 * x / n) / 10 : 0);
  return {
    n, count,
    exact: pct(count.exact),
    relative: pct(count.relative),
    fifth: pct(count.fifth),
    compatible: pct(count.exact + count.relative + count.fifth), // would still be a legal harmonic mix
  };
}
