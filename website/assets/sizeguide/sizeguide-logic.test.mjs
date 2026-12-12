import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SIZES, SIZE_TABLE, MEASURES, recommend, measurementsFor, scaleFor } from './sizeguide-logic.js';

test('size table has S M L XL, each with all four measurements, ascending', () => {
  assert.deepEqual(SIZES, ['S', 'M', 'L', 'XL']);
  for (const m of MEASURES) {
    let prev = 0;
    for (const s of SIZES) { const v = SIZE_TABLE[s][m.key]; assert.ok(v > prev, `${m.key} ${s}`); prev = v; }
  }
});

test('table is flagged placeholder', () => {
  assert.equal(SIZE_TABLE.placeholder, true);
});

test('true fit keeps your usual size', () => {
  for (const s of SIZES) assert.equal(recommend(s, 'true').size, s);
});

test('boxy fit goes one size up, capped at XL', () => {
  assert.equal(recommend('S', 'boxy').size, 'M');
  assert.equal(recommend('M', 'boxy').size, 'L');
  assert.equal(recommend('L', 'boxy').size, 'XL');
  const top = recommend('XL', 'boxy');
  assert.equal(top.size, 'XL');
  assert.match(top.note, /largest/i);
});

test('recommendation reports chest difference in cm vs usual size', () => {
  const r = recommend('M', 'boxy');
  assert.equal(r.chestDeltaCm, SIZE_TABLE.L.chest - SIZE_TABLE.M.chest);
  assert.equal(recommend('M', 'true').chestDeltaCm, 0);
});

test('invalid input is rejected, not guessed', () => {
  assert.throws(() => recommend('XXL', 'true'), /size/i);
  assert.throws(() => recommend('M', 'slim'), /fit/i);
});

test('measurementsFor returns labelled rows in cm for a size', () => {
  const rows = measurementsFor('L');
  assert.equal(rows.length, 4);
  assert.deepEqual(rows.map((r) => r.key), ['chest', 'length', 'shoulder', 'armhole']);
  assert.equal(rows[0].cm, SIZE_TABLE.L.chest);
  assert.ok(rows.every((r) => r.label && typeof r.cm === 'number'));
});

test('scaleFor maps cm to model scale relative to the base size', () => {
  const base = scaleFor('M', 'M');
  assert.deepEqual(base, { chest: 1, length: 1, shoulder: 1, armhole: 1 });
  const xl = scaleFor('XL', 'M');
  assert.equal(xl.chest, SIZE_TABLE.XL.chest / SIZE_TABLE.M.chest);
  assert.ok(xl.length > 1);
});
