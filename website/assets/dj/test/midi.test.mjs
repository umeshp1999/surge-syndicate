import test from 'node:test';
import assert from 'node:assert/strict';
import { parseMidi, MidiMap, defaultMapping } from '../midi-core.js';
import { Core, CONTROLS } from '../core.js';

const rec = () => { const calls = []; return { calls, press: (id) => calls.push(['press', id]), release: (id) => calls.push(['release', id]), set: (id, v) => calls.push(['set', id, v]), turn: (id, v) => calls.push(['turn', id, v]), find: (id) => CONTROLS.find((c) => c.id === id) }; };

test('parseMidi: note on/off (velocity 0 = off), cc, channel', () => {
  assert.deepEqual(parseMidi([0x90, 60, 100]), { type: 'note', ch: 0, num: 60, value: 100, on: true });
  assert.deepEqual(parseMidi([0x91, 61, 0]), { type: 'note', ch: 1, num: 61, value: 0, on: false });
  assert.deepEqual(parseMidi([0x82, 62, 40]), { type: 'note', ch: 2, num: 62, value: 40, on: false });
  assert.deepEqual(parseMidi([0xB3, 7, 127]), { type: 'cc', ch: 3, num: 7, value: 127 });
  assert.equal(parseMidi([0xF8]), null);
});

test('MidiMap: buttons, absolute and relative encoders reach the control API', () => {
  const api = rec(), m = new MidiMap([
    { type: 'note', ch: 0, num: 11, id: 'd1.play' },
    { type: 'cc', ch: 0, num: 20, id: 'mix.ch1.fader' },
    { type: 'cc', ch: 0, num: 21, id: 'd1.tempo' },
    { type: 'cc', ch: 0, num: 22, id: 'd1.jog_turn' },
  ]);
  m.handle(parseMidi([0x90, 11, 127]), api); m.handle(parseMidi([0x80, 11, 0]), api);
  m.handle(parseMidi([0xB0, 20, 127]), api); m.handle(parseMidi([0xB0, 21, 0]), api); m.handle(parseMidi([0xB0, 21, 127]), api);
  m.handle(parseMidi([0xB0, 22, 1]), api); m.handle(parseMidi([0xB0, 22, 127]), api);
  assert.deepEqual(api.calls[0], ['press', 'd1.play']); assert.deepEqual(api.calls[1], ['release', 'd1.play']);
  assert.deepEqual(api.calls[2], ['set', 'mix.ch1.fader', 1]);
  assert.deepEqual(api.calls[3], ['set', 'd1.tempo', -1]); assert.deepEqual(api.calls[4], ['set', 'd1.tempo', 1]); // tempo is bipolar
  assert.equal(api.calls[5][0], 'turn'); assert.ok(api.calls[5][2] > 0); assert.ok(api.calls[6][2] < 0, 'two-complement relative');
});

test('MidiMap learn: next message binds to the armed control, then drives it', () => {
  const api = rec(), m = new MidiMap([]);
  m.learn('d2.cue'); assert.equal(m.learning, 'd2.cue');
  const r = m.handle(parseMidi([0x92, 33, 90]), api);
  assert.equal(r.learned, 'd2.cue'); assert.equal(m.learning, null); assert.equal(api.calls.length, 0, 'the learning message itself does not fire');
  m.handle(parseMidi([0x92, 33, 90]), api);
  assert.deepEqual(api.calls[0], ['press', 'd2.cue']);
  m.learn('mix.crossfader'); m.handle(parseMidi([0xB1, 5, 64]), api); m.handle(parseMidi([0xB1, 5, 127]), api);
  assert.deepEqual(api.calls.at(-1), ['set', 'mix.crossfader', 1]);
  const m2 = MidiMap.fromJSON(JSON.parse(JSON.stringify(m.toJSON()))); assert.equal(m2.table.length, 2);
  m.unmap('d2.cue'); assert.equal(m.table.length, 1);
});

test('defaultMapping covers every control without collisions and drives a real Core', () => {
  const t = defaultMapping(CONTROLS), seen = new Set();
  for (const e of t) { const k = `${e.type}:${e.ch}:${e.num}`; assert.ok(!seen.has(k), 'collision ' + k); seen.add(k); assert.ok(e.num >= 0 && e.num < 128 && e.ch >= 0 && e.ch < 16); }
  assert.equal(new Set(t.map((e) => e.id)).size, CONTROLS.length, 'every control mapped');
  const c = new Core({ sr: 44100 }), m = new MidiMap(t);
  const e = t.find((x) => x.id === 'mix.crossfader'); m.handle(parseMidi([0xB0 | e.ch, e.num, 127]), c); assert.equal(c.mix.xf, 1);
  const p = t.find((x) => x.id === 'mix.ch1.cue'); m.handle(parseMidi([0x90 | p.ch, p.num, 127]), c); assert.equal(c.mix.ch[0].cue, true);
});
