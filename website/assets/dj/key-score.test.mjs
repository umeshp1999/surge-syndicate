import test from 'node:test';
import assert from 'node:assert/strict';
import { keyRelation, scoreKeys } from './key-score.js';

test('relations read off the Camelot wheel', () => {
  assert.equal(keyRelation('A minor', '8A'), 'exact');
  assert.equal(keyRelation('C major', 'A minor'), 'relative');
  assert.equal(keyRelation('E minor', 'A minor'), 'fifth');
  assert.equal(keyRelation('D minor', 'A minor'), 'fifth');
  assert.equal(keyRelation('A major', 'A minor'), 'parallel');
  assert.equal(keyRelation('F# minor', 'A minor'), 'wrong');
  assert.equal(keyRelation('11B', '11A'), 'relative');
  assert.equal(keyRelation('12A', '1A'), 'fifth'); // wraps round the wheel
  assert.equal(keyRelation(null, '8A'), 'none');
});

test('scoreKeys reports exact, relative, fifth and compatible rates', () => {
  const s = scoreKeys([
    { estimate: '8A', truth: '8A' }, { estimate: '8B', truth: '8A' },
    { estimate: '9A', truth: '8A' }, { estimate: '3A', truth: '8A' },
  ]);
  assert.deepEqual([s.n, s.exact, s.relative, s.fifth, s.compatible], [4, 25, 25, 25, 75]);
});
