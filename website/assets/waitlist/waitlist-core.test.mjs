import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeHandle, validateHandle, isMemberValue, readState, join, leave, stats, CAPACITY, SEED_COUNT, KEY } from './waitlist-core.js';

const mem = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), _m: m }; };

test('normalizeHandle trims, strips a leading @ and lowercases', () => {
  assert.equal(normalizeHandle('  @Night.Shift_01 '), 'night.shift_01');
});

test('validateHandle accepts instagram-style handles', () => {
  for (const h of ['abc', 'a_b.c9', 'x'.repeat(30)]) assert.equal(validateHandle(h).ok, true, h);
});

test('validateHandle rejects empty, long, spaces, symbols, edge/double dots', () => {
  const bad = ['', '   ', '@', 'x'.repeat(31), 'two words', 'a$b', '.abc', 'abc.', 'a..b', 'abé'];
  for (const h of bad) { const r = validateHandle(h); assert.equal(r.ok, false, JSON.stringify(h)); assert.ok(r.error.length > 5); }
});

test('isMemberValue mirrors the index.html rule (JSON with 6+ alphanumeric code)', () => {
  assert.equal(isMemberValue(JSON.stringify({ code: 'ABC123', since: 1 })), true);
  assert.equal(isMemberValue(JSON.stringify({ code: 'abc' })), false);
  assert.equal(isMemberValue(JSON.stringify({ code: 'abc 12345' })), false);
  assert.equal(isMemberValue('not json'), false);
  assert.equal(isMemberValue(null), false);
});

test('fresh state: spots left is capacity minus seeded crowd, no position', () => {
  const s = stats(readState(mem()));
  assert.equal(s.spotsLeft, CAPACITY - SEED_COUNT);
  assert.equal(s.position, null);
  assert.equal(s.joined, false);
});

test('join stores the handle, gives the next position and takes one spot', () => {
  const st = mem();
  const r = join(st, '@Ghost.Crew', 1000);
  assert.equal(r.ok, true);
  const s = stats(readState(st));
  assert.equal(s.handle, 'ghost.crew');
  assert.equal(s.position, SEED_COUNT + 1);
  assert.equal(s.spotsLeft, CAPACITY - SEED_COUNT - 1);
  assert.ok(st._m.has(KEY));
});

test('join rejects invalid handle without writing', () => {
  const st = mem();
  const r = join(st, 'bad handle');
  assert.equal(r.ok, false);
  assert.equal(st._m.size, 0);
});

test('duplicate handle already on the list is refused (case/@ insensitive)', () => {
  const st = mem();
  const r = join(st, '@NIGHTSHIFT.GOA');
  assert.equal(r.ok, false);
  assert.equal(r.code, 'duplicate');
  assert.equal(st._m.size, 0);
});

test('joining twice from the same device is refused and keeps the first place', () => {
  const st = mem();
  join(st, 'first_one');
  const r = join(st, 'second_one');
  assert.equal(r.ok, false);
  assert.equal(r.code, 'already');
  assert.equal(stats(readState(st)).handle, 'first_one');
});

test('leave removes the entry and returns the spot', () => {
  const st = mem();
  join(st, 'leaver');
  assert.equal(leave(st).ok, true);
  const s = stats(readState(st));
  assert.equal(s.joined, false);
  assert.equal(s.spotsLeft, CAPACITY - SEED_COUNT);
  assert.equal(leave(st).ok, false);
});

test('corrupt storage reads as empty instead of throwing', () => {
  const st = mem(); st.setItem(KEY, '{nope');
  assert.equal(stats(readState(st)).joined, false);
});

test('a full list refuses new joins', () => {
  const st = mem();
  const r = join(st, 'late_one', 1, { seedCount: CAPACITY });
  assert.equal(r.ok, false);
  assert.equal(r.code, 'full');
});
