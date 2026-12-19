import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveKey, suggestNext, wheelGeometry, relationLabel, KEY_TRUST } from './suggest-core.js';

test('known keys win over estimates, in a fixed source order', () => {
  const est = { camelot: '3B', name: 'Ab major', confidence: 0.9 };
  assert.deepEqual(pick({ manualKey: '8A', key: '5A', engineKey: '1A', keyEst: est }), ['8A', 'manual', true]);
  assert.deepEqual(pick({ engineKey: '1A', tagKey: '5A', keyEst: est }), ['1A', 'engine', true]);
  assert.deepEqual(pick({ rekordboxKey: 'Am', tagKey: '5A' }), ['8A', 'rekordbox', true]);
  assert.deepEqual(pick({ tagKey: 'F#m' }), ['11A', 'tag', true]);
  assert.deepEqual(pick({ audiusKey: 'C major' }), ['8B', 'audius', true]);
  function pick(t) { const r = resolveKey(t); return [r.camelot, r.source, r.trusted]; }
});

test('a key object from the genre engine is read, and counts as known', () => {
  const r = resolveKey({ genre: 'dark', key: { name: 'D minor', camelot: '7A' } });
  assert.deepEqual([r.camelot, r.source, r.trusted], ['7A', 'engine', true]);
  assert.equal(resolveKey({ key: { name: 'A minor' } }).camelot, '8A');
});

test('an audio estimate is only trusted above the measured threshold, and is labelled an estimate', () => {
  const hi = resolveKey({ keyEst: { camelot: '8A', name: 'A minor', confidence: KEY_TRUST } });
  assert.equal(hi.source, 'estimate'); assert.equal(hi.trusted, true); assert.match(hi.label, /est/i);
  const lo = resolveKey({ keyEst: { camelot: '8A', name: 'A minor', confidence: KEY_TRUST - 0.01 } });
  assert.equal(lo.source, 'unsure'); assert.equal(lo.trusted, false); assert.equal(lo.camelot, '8A'); // still shown, never used
  assert.equal(resolveKey({}).source, 'none');
});

test('relation labels follow Camelot mixing rules', () => {
  assert.equal(relationLabel('8A', '8A'), 'same key');
  assert.equal(relationLabel('8A', '9A'), 'smooth');
  assert.equal(relationLabel('8A', '7A'), 'smooth');
  assert.equal(relationLabel('8A', '8B'), 'relative');
  assert.equal(relationLabel('8A', '10A'), 'energy lift');
  assert.equal(relationLabel('8A', '3A'), null);
});

const lib = [
  { id: 'a', name: 'A', bpm: 128, engineKey: '8A' },
  { id: 'b', name: 'B', bpm: 129, engineKey: '9A' },
  { id: 'c', name: 'C', bpm: 128, engineKey: '3A' },
  { id: 'd', name: 'D', bpm: 150, engineKey: '8A' },
  { id: 'e', name: 'E', bpm: 127, engineKey: '8B' },
  { id: 'f', name: 'F', bpm: 64, engineKey: '8A' },
];

test('with a trusted key, only compatible keys at a mixable tempo are suggested, best first', () => {
  const s = suggestNext(lib[0], lib);
  assert.equal(s.mode, 'key');
  assert.deepEqual(s.items.map((x) => x.id), ['b', 'e', 'f']); // smooth, relative, then the half-time one
  assert.ok(!s.items.some((x) => x.id === 'a' || x.id === 'c' || x.id === 'd'), 'self, clashing key and far tempo are out');
  assert.ok(s.items.every((x) => x.relation));
});

test('half and double time counts as mixable', () => {
  const s = suggestNext(lib[0], lib);
  assert.ok(s.items.some((x) => x.id === 'f'));
});

test('an uncertain key falls back to BPM only and says so', () => {
  const cur = { id: 'u', name: 'U', bpm: 128, keyEst: { camelot: '5A', name: 'C minor', confidence: 0.3 } };
  const s = suggestNext(cur, lib);
  assert.equal(s.mode, 'bpm');
  assert.ok(s.reason.length > 5);
  assert.ok(s.items.length >= 3 && !s.items.some((x) => x.id === 'd'));
  // and a candidate with no key does not block key mode
  const s2 = suggestNext(lib[0], [...lib, { id: 'g', name: 'G', bpm: 128 }]);
  assert.equal(s2.mode, 'key'); assert.ok(!s2.items.some((x) => x.id === 'g'));
  assert.ok(s2.skippedNoKey >= 1);
});

test('wheel geometry puts 12 numbers on two rings and marks compatible slots', () => {
  const w = wheelGeometry('8A');
  assert.equal(w.slots.length, 24);
  const by = Object.fromEntries(w.slots.map((x) => [x.camelot, x]));
  assert.equal(by['8A'].state, 'current');
  assert.deepEqual(['7A', '9A', '8B'].map((k) => by[k].state), ['compatible', 'compatible', 'compatible']);
  assert.equal(by['3A'].state, 'none');
  assert.equal(by['1A'].angle, 0); assert.ok(by['12B'].angle > by['1B'].angle);
  assert.ok(by['1A'].r < by['1B'].r, 'minor (A) is the inner ring');
  assert.ok(w.slots.every((x) => x.r > 0 && Number.isFinite(x.x) && Number.isFinite(x.y)));
});
