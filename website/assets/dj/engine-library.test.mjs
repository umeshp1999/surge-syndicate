// The browser runs the console in an AudioWorklet with its own copy of the library. These tests wire the
// main-thread engine to a Core through the same structured-cloned messages, so a split between the two shows up.
import test from 'node:test';
import assert from 'node:assert/strict';
import { SurgeDJ } from './engine.js';
import { Core } from './core.js';

const SR = 8000, tone = () => Float32Array.from({ length: SR * 2 }, (_, i) => Math.sin(i / 7) * 0.2);

function wired() {
  const dj = new SurgeDJ(), core = new Core(SR);
  dj.node = { port: { postMessage: (msg) => {
    const m = structuredClone(msg);
    if (m.t === 'addTrack') core.addTrack(m.track);
    else if (m.t === 'c') core.dispatch(m.id, m.k, m.v);
  } } };
  return { dj, core };
}
const add = (dj, name, key) => dj.addTrack({ name, key, bpm: 128, firstBeat: 0, sr: SR, L: tone(), R: tone() });

test('a star rating is visible to the screen (main thread) and to the filter (worklet)', async () => {
  const { dj, core } = wired();
  await add(dj, 'one', '8A');
  dj.set('br.rating', [0, 4]);
  assert.equal(dj.library[0].rating, 4);
  assert.equal(core.library[0].rating, 4);
});

test('a rating given before audio starts still reaches the worklet', async () => {
  const dj = new SurgeDJ();
  await add(dj, 'one', '8A');
  dj.set('br.rating', [0, 3]);
  assert.equal(dj.library[0].rating, 3);
  assert.equal(dj.library[0]._audio.rating, 3);
});

test('the track key reaches the worklet, as a string, so the SAME KEY filter can work', async () => {
  const { dj, core } = wired();
  await add(dj, 'one', '8A');
  await add(dj, 'two', { name: 'D MINOR' });
  assert.equal(core.library[0].key, '8A');
  assert.equal(dj.library[0].key, '8A');
  assert.equal(core.library[1].key, 'D MINOR');
});
