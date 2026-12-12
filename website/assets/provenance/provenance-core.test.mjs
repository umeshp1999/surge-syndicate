// node --test website/assets/provenance/provenance-core.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseSerial, findPiece, EDITION } from './provenance-core.js';

const data = JSON.parse(readFileSync(new URL('./provenance.json', import.meta.url), 'utf8'));

test('edition size is 40', () => assert.equal(EDITION, 40));

test('data file is marked as a mockup and has exactly 40 entries', () => {
  assert.equal(data.mockup, true);
  assert.match(data.notice, /mock/i);
  assert.equal(data.pieces.length, 40);
});

test('serials are the integers 1..40, each once', () => {
  const s = data.pieces.map((p) => p.serial).sort((a, b) => a - b);
  assert.deepEqual(s, Array.from({ length: 40 }, (_, i) => i + 1));
});

test('every piece has the full record', () => {
  for (const p of data.pieces) {
    for (const k of ['printDate', 'screen', 'puller', 'photo', 'photoCaption']) assert.ok(p[k], `serial ${p.serial} missing ${k}`);
    assert.match(p.printDate, /^2026-\d\d-\d\d$/);
    assert.ok(p.night && p.night.name && /^2026-\d\d-\d\d$/.test(p.night.date), `serial ${p.serial} night`);
    assert.equal(p.verified, true);
  }
});

test('first-worn night is never before the print date', () => {
  for (const p of data.pieces) assert.ok(p.night.date >= p.printDate, `serial ${p.serial}`);
});

test('tone: invite-only, never tickets or passes', () => {
  const blob = JSON.stringify(data);
  assert.doesNotMatch(blob, /\b(tickets?|passes|pass)\b/i);
});

test('parseSerial accepts the common ways a serial is typed or scanned', () => {
  for (const [input, want] of [['14', 14], [' 14 ', 14], ['14/40', 14], ['No. 14 / 40', 14], ['#14', 14], ['014', 14], ['SURGE-01-014', 14], ['40', 40], ['1', 1]]) {
    assert.equal(parseSerial(input), want, JSON.stringify(input));
  }
  assert.equal(parseSerial(14), 14);
});

test('parseSerial rejects anything that is not a serial in 1..40', () => {
  for (const bad of ['', '   ', '0', '41', '-3', 'abc', '14.5', '1e1', null, undefined, '14/41', '99999']) {
    assert.equal(parseSerial(bad), null, JSON.stringify(bad));
  }
});

test('findPiece returns the record or null', () => {
  assert.equal(findPiece(data, 14).serial, 14);
  assert.equal(findPiece(data, 41), null);
  assert.equal(findPiece(data, null), null);
});
