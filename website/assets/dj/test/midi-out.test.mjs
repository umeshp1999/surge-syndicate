// SURGE DJ — MIDI OUT to external DJ software + feedback IN, proven against a JS MIDI mock.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { CONTROLS, Core } from '../core.js';
import { SurgeDJ } from '../engine.js';
import * as B from '../bind-core.js';
import { buildChart, chartById, rigRows, VU, IND, FB_CH, RESERVED_CC, TICKS_PER_REV } from '../midi-chart.js';
import { MidiLink } from '../midi-link.js';

const rig = JSON.parse(fs.readFileSync(new URL('../../3d/controls.json', import.meta.url))).controls;
const chart = buildChart(CONTROLS), byId = chartById(chart);

// ---------------------------------------------------------------- JS MIDI mock (loopback-style ports)
function mockAccess(outNames = ['SURGE to DJ'], inNames = ['DJ to SURGE']) {
  const outputs = new Map(outNames.map((name, i) => [`o${i}`, { id: `o${i}`, name, sent: [], send(b) { this.sent.push([...b]); } }]));
  const inputs = new Map(inNames.map((name, i) => {
    const ls = new Set();
    return [`i${i}`, { id: `i${i}`, name, addEventListener: (_, f) => ls.add(f), removeEventListener: (_, f) => ls.delete(f), fire: (b) => ls.forEach((f) => f({ data: Uint8Array.from(b) })) }];
  }));
  return { outputs, inputs, onstatechange: null };
}
function rigUp() {
  const posted = [], dj = new SurgeDJ();
  dj.node = { port: { postMessage: (m) => posted.push(m) } };
  const access = mockAccess(), link = new MidiLink({ dj, rig, access });
  const out = access.outputs.get('o0'), inp = access.inputs.get('i0');
  link.selectOut('o0'); link.selectIn('i0');
  return { dj, link, posted, out, inp };
}

test('chart: every engine control has exactly one message and no two collide', () => {
  assert.deepEqual(chart.map((e) => e.id).sort(), CONTROLS.map((c) => c.id).sort());
  const seen = new Set();
  for (const e of chart) {
    assert.ok(e.ch >= 0 && e.ch < 15, `${e.id}: channel 16 is reserved for feedback`);
    const nums = e.kind === 'cc14' ? [e.num, e.lsb] : [e.num];
    for (const n of nums) {
      assert.ok(n >= 0 && n < 128, e.id);
      if (e.kind !== 'note') assert.ok(!RESERVED_CC.has(n), `${e.id}: CC ${n} is reserved by the MIDI spec`);
      const key = `${e.kind === 'note' ? 'n' : 'c'}:${e.ch}:${n}`;
      assert.ok(!seen.has(key), `${e.id} collides on ${key}`); seen.add(key);
    }
  }
  for (const d of ['d1', 'd2']) { const t = byId[`${d}.tempo`]; assert.equal(t.kind, 'cc14'); assert.equal(t.lsb, t.num + 32); assert.ok(t.num < 32); }
});

test('external mode: every control emits its charted message and nothing reaches the internal engine', () => {
  const { dj, link, posted, out } = rigUp();
  link.setMode('external'); posted.length = 0;
  let checked = 0;
  for (const c of CONTROLS) {
    const e = byId[c.id]; out.sent.length = 0;
    if (e.kind === 'note') {
      dj.press(c.id); dj.release(c.id);
      assert.deepEqual(out.sent, [[0x90 | e.ch, e.num, 127], [0x90 | e.ch, e.num, 0]], c.id);
    } else if (e.kind === 'rel') {
      const d = c.id.includes('jog') ? 4 / TICKS_PER_REV : 1;
      dj.turn(c.id, d); dj.turn(c.id, -d);
      const v = c.id.includes('jog') ? 4 : 1;
      assert.deepEqual(out.sent, [[0xB0 | e.ch, e.num, v], [0xB0 | e.ch, e.num, 128 - v]], c.id);
    } else if (e.kind === 'cc14') {
      dj.set(c.id, -1); dj.set(c.id, 0); dj.set(c.id, 1);
      assert.deepEqual(out.sent, [[0xB0 | e.ch, e.num, 0], [0xB0 | e.ch, e.lsb, 1], [0xB0 | e.ch, e.num, 64], [0xB0 | e.ch, e.lsb, 0], [0xB0 | e.ch, e.num, 127], [0xB0 | e.ch, e.lsb, 127]], c.id);
    } else if (e.positions) {
      e.values.forEach((v) => dj.set(c.id, v));
      assert.deepEqual(out.sent, e.values.map((_, i) => [0xB0 | e.ch, e.num, Math.round(i / (e.values.length - 1) * 127)]), c.id);
    } else {
      dj.set(c.id, 0); dj.set(c.id, 1);
      assert.deepEqual(out.sent, [[0xB0 | e.ch, e.num, 0], [0xB0 | e.ch, e.num, 127]], c.id);
    }
    checked++;
  }
  assert.equal(checked, CONTROLS.length);
  assert.deepEqual(posted.filter((m) => m.t === 'c'), []);
});

test('internal mode (default): controls reach the worklet and no MIDI is sent', () => {
  const { dj, link, posted, out } = rigUp();
  assert.equal(link.mode, 'internal');
  dj.press('d1.play'); dj.set('mix.crossfader', 0.3);
  assert.equal(posted.filter((m) => m.t === 'c').length, 2);
  assert.equal(out.sent.length, 0);
});

test('switching back to internal releases every note still held', () => {
  const { dj, link, out } = rigUp();
  link.setMode('external'); dj.press('d1.cue'); out.sent.length = 0;
  link.setMode('internal');
  const e = byId['d1.cue'];
  assert.deepEqual(out.sent, [[0x90 | e.ch, e.num, 0]]);
});

test('no output port selected: external mode drops the message instead of driving the internal engine', () => {
  const { dj, link, posted } = rigUp();
  link.selectOut(null); link.setMode('external'); posted.length = 0;
  dj.press('d1.play');
  assert.deepEqual(posted.filter((m) => m.t === 'c'), []);
});

test('warns when OUT and IN are the same loopback port (echo)', () => {
  const access = mockAccess(['loop'], ['loop']), link = new MidiLink({ dj: new SurgeDJ(), rig, access });
  link.selectOut('o0'); assert.equal(link.warning, '');
  link.selectIn('i0'); assert.match(link.warning, /same port/i);
});

const lit = (link, s) => B.leds(link.state(s), 0, true);

test('feedback IN: a note from the software lights the matching console LED, note-off / velocity 0 clears it', () => {
  const { link, inp } = rigUp(); link.setMode('external');
  const base = new Core({ sr: 44100 }).getState();
  let n = 0;
  for (const c of CONTROLS) {
    const e = byId[c.id]; if (e.kind !== 'note') continue;
    const names = rig.filter((r) => r.engine?.[0] === c.id).map((r) => r.name).filter((name) => name in B.leds(base, 0, true));
    if (!names.length) continue;
    for (const name of names) assert.ok(lit(link, base)[name].level < 0.5, `${name} must start dark`);
    inp.fire([0x90 | e.ch, e.num, 127]);
    for (const name of names) assert.equal(lit(link, base)[name].level, 1, `${c.id} -> ${name}`);
    inp.fire([0x90 | e.ch, e.num, 0]);
    for (const name of names) assert.ok(lit(link, base)[name].level < 0.5, `${name} off`);
    inp.fire([0x90 | e.ch, e.num, 127]); inp.fire([0x80 | e.ch, e.num, 0]);
    for (const name of names) assert.ok(lit(link, base)[name].level < 0.5, `${name} off by 0x80`);
    n++;
  }
  assert.ok(n >= 60, `only ${n} LED controls checked`);
});

test('feedback IN: indicator LEDs, play state and VU levels from the software', () => {
  const { dj, link, inp } = rigUp(); link.setMode('external');
  const base = new Core({ sr: 44100 }).getState();
  for (const [name, num] of Object.entries(IND)) {
    inp.fire([0x90 | FB_CH, num, 127]); assert.equal(lit(link, base)[name].level, 1, name);
    inp.fire([0x90 | FB_CH, num, 0]); assert.ok(lit(link, base)[name].level < 0.5, name);
  }
  const play = byId['d2.play'];
  inp.fire([0x90 | play.ch, play.num, 127]);
  assert.equal(link.state(base).decks[1].playing, true);
  assert.equal(link.state(base).decks[0].playing, false);
  inp.fire([0xB0 | FB_CH, VU.ch1, 127]); inp.fire([0xB0 | FB_CH, VU.ch2, 0]); inp.fire([0xB0 | FB_CH, VU.masterL, 127]); inp.fire([0xB0 | FB_CH, VU.masterR, 64]);
  assert.equal(dj.frame.meters.ch1, 1); assert.equal(dj.frame.meters.ch2, 0);
  assert.equal(dj.frame.meters.master[0], 1); assert.ok(Math.abs(dj.frame.meters.master[1] - 64 / 127) < 1e-9);
  // worklet frames must not overwrite the software's meters
  dj.onWorklet({ t: 'frame', d: { meters: { ch1: 0, ch2: 0, master: [0, 0] } } });
  assert.equal(dj.frame.meters.ch1, 1);
});

test('feedback IN is ignored in internal mode and the console LEDs stay the engine\'s own', () => {
  const { link, inp } = rigUp();
  const base = new Core({ sr: 44100 }).getState(), e = byId['d1.sync'];
  inp.fire([0x90 | e.ch, e.num, 127]);
  assert.equal(link.state(base), base);
});

test('chart covers 100% of controls.json: every hardware item has a message or a stated reason', () => {
  const rows = rigRows(rig, chart);
  assert.deepEqual(rows.map((r) => r.name).sort(), rig.map((r) => r.name).sort());
  for (const r of rows) assert.ok(r.messages.length || r.note, `${r.name} has neither a message nor a reason`);
  for (const r of rig) for (const id of r.engine || []) assert.ok(rows.find((x) => x.name === r.name).messages.some((m) => m.id === id), `${r.name}: ${id}`);
});

test('learn helper: sendTest() sends one control in either mode, without touching the engine', () => {
  const { link, posted, out } = rigUp();
  const sent = (id) => { out.sent.length = 0; link.sendTest(id); return out.sent; };
  const a = byId['d1.play'];
  assert.deepEqual(sent('d1.play'), [[0x90 | a.ch, a.num, 127], [0x90 | a.ch, a.num, 0]]);
  const f = byId['mix.ch1.fader'];
  assert.deepEqual(sent('mix.ch1.fader').map((b) => b[2]), [0, 127]);
  assert.equal(out.sent[0][1], f.num);
  assert.deepEqual(sent('br.rotary').map((b) => b[2]), [1]);
  assert.equal(sent('d1.tempo').length, 4);
  assert.equal(sent('mix.ch1.input').length, 3);
  for (const c of CONTROLS) assert.ok(sent(c.id).length, c.id);
  assert.equal(posted.filter((m) => m.t === 'c').length, 0);
});
