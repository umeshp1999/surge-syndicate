import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { findLandmarks } from './landmarks.js';

// synthetic tank: body x ±0.25 from y 0..0.5, shoulder slopes in to straps ±0.1 at y 0.6
function synth() {
  const pts = [];
  const prof = (y) => (y <= 0.5 ? 0.25 : 0.25 - (0.15 * (y - 0.5)) / 0.1);
  for (let y = 0; y <= 0.6001; y += 0.005) for (const s of [-1, 1]) for (const z of [-0.1, 0.1]) pts.push(s * prof(y), y, z);
  return new Float32Array(pts);
}

test('synthetic tank: height, chest width, hem found', () => {
  const lm = findLandmarks(synth());
  assert.ok(Math.abs(lm.height - 0.6) < 0.006);
  assert.ok(Math.abs(lm.chest.x1 - lm.chest.x0 - 0.5) < 0.004);
  assert.ok(Math.abs(lm.minY) < 0.006);
  assert.ok(lm.shoulder.y > lm.chest.y, 'shoulder above chest');
  assert.ok(lm.shoulder.x1 - lm.shoulder.x0 < lm.chest.x1 - lm.chest.x0 + 1e-6);
});

test('real tank.glb: landmarks are plausible and inside the garment bounds', () => {
  const d = fs.readFileSync(new URL('../3d/tank.glb', import.meta.url));
  const l = d.readUInt32LE(12); const j = JSON.parse(d.subarray(20, 20 + l).toString());
  const bs = 20 + l + 8; const a = j.accessors[j.meshes[0].primitives[0].attributes.POSITION]; const bv = j.bufferViews[a.bufferView];
  const off = bs + (bv.byteOffset || 0) + (a.byteOffset || 0);
  const pos = new Float32Array(a.count * 3);
  for (let i = 0; i < pos.length; i++) pos[i] = d.readFloatLE(off + i * 4);
  const lm = findLandmarks(pos);
  assert.ok(lm.height > 0.65 && lm.height < 0.75, 'height ' + lm.height);
  const cw = lm.chest.x1 - lm.chest.x0;
  assert.ok(cw > 0.48 && cw < 0.58, 'chest ' + cw);
  assert.ok(lm.shoulder.y > lm.chest.y && lm.shoulder.y < lm.maxY, 'shoulder y');
  assert.ok(lm.chest.y > lm.minY + 0.2 * lm.height, 'chest y');
});
