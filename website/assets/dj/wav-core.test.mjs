import test from 'node:test';
import assert from 'node:assert/strict';
import { encodeWav } from './wav-core.js';

test('16-bit stereo WAV: header, sizes and clipped samples', () => {
  const buf = encodeWav(new Float32Array([0, 1, -2]), new Float32Array([0, -1, 0.5]), 48000);
  const v = new DataView(buf), tag = (o) => String.fromCharCode(...new Uint8Array(buf, o, 4));
  assert.equal(tag(0), 'RIFF'); assert.equal(tag(8), 'WAVE'); assert.equal(tag(36), 'data');
  assert.equal(v.getUint16(22, true), 2);
  assert.equal(v.getUint32(24, true), 48000);
  assert.equal(v.getUint32(40, true), 12);
  assert.equal(buf.byteLength, 56);
  assert.deepEqual([v.getInt16(44, true), v.getInt16(48, true), v.getInt16(50, true), v.getInt16(52, true)], [0, 32767, -32767, -32767]);
});
