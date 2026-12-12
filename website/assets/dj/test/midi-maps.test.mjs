// SURGE DJ — the generated chart files and the Mixxx mapping, run against a mock of Mixxx's script API.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { buildChart, chartById, rigRows, VU, IND, FB_CH } from '../midi-chart.js';
import { files, mixxxTable } from '../midi-docs.js';

const rig = JSON.parse(fs.readFileSync(new URL('../../3d/controls.json', import.meta.url))).controls;
const chart = buildChart(), byId = chartById(chart);
const out = files(chart, rig);

test('files on disk are exactly what the chart generates (run midi/make.mjs after a change)', () => {
  for (const [name, text] of Object.entries(out)) assert.equal(fs.readFileSync(new URL(`../midi/${name}`, import.meta.url), 'utf8'), text, name);
});

test('CSV and MD charts list every engine control and every controls.json item', () => {
  for (const name of ['surge-midi-chart.csv', 'surge-midi-chart.md']) {
    for (const e of chart) assert.ok(out[name].includes(e.id), `${name} misses ${e.id}`);
    for (const r of rigRows(rig, chart)) assert.ok(out[name].includes(r.name), `${name} misses ${r.name}`);
  }
});

// ---------------------------------------------------------------- Mixxx mock
function mixxx() {
  const log = [], values = {}, conns = {};
  const k = (g, key) => `${g}${key}`;
  const engine = {
    setValue: (g, key, v) => { log.push(['set', g, key, v]); values[k(g, key)] = v; },
    getValue: (g, key) => values[k(g, key)] ?? 0,
    setParameter: (g, key, v) => { log.push(['param', g, key, v]); },
    makeConnection: (g, key, fn) => { conns[k(g, key)] = fn; return { trigger: () => fn(values[k(g, key)] ?? 0, g, key), disconnect: () => delete conns[k(g, key)] }; },
    scratchEnable: (deck) => { log.push(['scratchOn', deck]); values['scratch' + deck] = 1; },
    scratchDisable: (deck) => { log.push(['scratchOff', deck]); values['scratch' + deck] = 0; },
    isScratching: (deck) => !!values['scratch' + deck],
    scratchTick: (deck, n) => log.push(['tick', deck, n]),
  };
  const sent = [], midi = { sendShortMsg: (s, d1, d2) => sent.push([s, d1, d2]) };
  const script = { deckFromGroup: (g) => +g.match(/\d/)[0] };
  const S = new Function('engine', 'midi', 'script', `${out['SURGE-DJ-scripts.js']}\nreturn SurgeDJ;`)(engine, midi, script);
  S.init('SURGE', false);
  const press = (id, v = 127) => { const e = byId[id]; S.input(e.ch, e.num, v, (e.kind === 'note' ? 0x90 : 0xB0) | e.ch, ''); };
  const change = (g, key, v) => { values[k(g, key)] = v; conns[k(g, key)]?.(v, g, key); };
  return { S, log, sent, values, conns, press, change };
}

test('Mixxx XML: every binding is a charted message and calls SurgeDJ.input', () => {
  const xml = out['SURGE-DJ.midi.xml'], table = mixxxTable(chart);
  const blocks = [...xml.matchAll(/<control>([\s\S]*?)<\/control>/g)].map((m) => m[1]);
  assert.ok(blocks.length > 100, String(blocks.length));
  const bound = new Set();
  for (const b of blocks) {
    const status = Number(/<status>(0x[0-9A-F]{2})<\/status>/.exec(b)[1]), no = Number(/<midino>(0x[0-9A-F]{2})<\/midino>/.exec(b)[1]);
    assert.match(b, /<key>SurgeDJ\.input<\/key>/);
    assert.match(b, /<script-binding\/>/);
    bound.add(`${status}:${no}`);
  }
  assert.equal(bound.size, blocks.length, 'duplicate bindings');
  const want = new Set();
  for (const e of chart) if (table[e.id]) {
    if (e.kind === 'note') want.add(`${0x90 | e.ch}:${e.num}`);
    else { want.add(`${0xB0 | e.ch}:${e.num}`); if (e.kind === 'cc14') want.add(`${0xB0 | e.ch}:${e.lsb}`); }
  }
  assert.deepEqual([...bound].sort(), [...want].sort());
  assert.match(xml, /<file filename="SURGE-DJ-scripts\.js" functionprefix="SurgeDJ"\/>/);
});

test('Mixxx script: every mapped control does something in Mixxx', () => {
  const table = mixxxTable(chart);
  let n = 0;
  for (const e of chart) {
    if (!table[e.id] || /\.(shift|jog_mode|pm_\w+)$/.test(e.id)) continue;
    const m = mixxx(); m.log.length = 0;
    if (e.kind === 'rel') m.press(e.id, 3); else if (e.kind === 'cc14') { m.press(e.id, 100); const lsb = { ...e, num: e.lsb }; m.S.input(lsb.ch, lsb.num, 5, 0xB0 | lsb.ch, ''); } else m.press(e.id, 127);
    assert.ok(m.log.length > 0, `${e.id} did nothing`);
    n++;
  }
  assert.ok(n > 100, String(n));
});

test('Mixxx script: play toggles, cue is momentary, pads follow the pad mode, shift clears a hot cue', () => {
  const m = mixxx(), has = (...x) => m.log.some((l) => JSON.stringify(l) === JSON.stringify(x));
  m.press('d1.play'); m.press('d1.play', 0); assert.ok(has('set', '[Channel1]', 'play', 1));
  m.press('d1.play'); assert.ok(has('set', '[Channel1]', 'play', 0));
  m.press('d2.cue'); m.press('d2.cue', 0); assert.ok(has('set', '[Channel2]', 'cue_default', 1) && has('set', '[Channel2]', 'cue_default', 0));
  m.press('d1.pad3'); assert.ok(has('set', '[Channel1]', 'hotcue_3_activate', 1));
  m.press('d1.pad3', 0); m.press('d1.shift'); m.press('d1.pad3'); assert.ok(has('set', '[Channel1]', 'hotcue_3_clear', 1));
  m.press('d1.shift', 0); m.press('d1.pm_beatloop'); m.press('d1.pad5'); assert.ok(has('set', '[Channel1]', 'beatloop_4_toggle', 1));
  m.press('d1.pm_beatjump'); m.press('d1.pad1'); assert.ok(has('set', '[Channel1]', 'beatjump_1_backward', 1));
});

test('Mixxx script: 14-bit tempo, faders, jog scratch and browser encoder', () => {
  const m = mixxx(), t = byId['d1.tempo'];
  m.S.input(t.ch, t.num, 127, 0xB0, ''); m.S.input(t.ch, t.lsb, 127, 0xB0, '');
  assert.equal(m.values['[Channel1]rate'], 1);
  m.S.input(t.ch, t.num, 64, 0xB0, ''); m.S.input(t.ch, t.lsb, 0, 0xB0, '');
  assert.equal(m.values['[Channel1]rate'], 0);
  m.press('mix.ch1.fader', 127); assert.ok(m.log.some((l) => l[0] === 'param' && l[2] === 'volume' && l[3] === 1));
  m.press('d2.jog_touch'); m.press('d2.jog_turn', 126); m.press('d2.jog_touch', 0);
  assert.deepEqual(m.log.filter((l) => /^(scratch|tick)/.test(l[0])), [['scratchOn', 2], ['tick', 2, -2], ['scratchOff', 2]]);
  m.press('br.rotary', 127); assert.ok(m.log.some((l) => l[2] === 'MoveVertical' && l[3] === -1));
});

test('Mixxx script: LED and VU feedback are sent back on the charted messages', () => {
  const m = mixxx(), play = byId['d1.play'];
  m.sent.length = 0;
  m.change('[Channel1]', 'play_indicator', 1);
  assert.deepEqual(m.sent.at(-1), [0x90 | play.ch, play.num, 127]);
  m.change('[Channel1]', 'play_indicator', 0);
  assert.deepEqual(m.sent.at(-1), [0x90 | play.ch, play.num, 0]);
  m.change('[Channel2]', 'vu_meter', 0.5);
  assert.deepEqual(m.sent.at(-1), [0xB0 | FB_CH, VU.ch2, 64]);
  m.change('[Main]', 'peak_indicator', 1);
  assert.deepEqual(m.sent.at(-1), [0x90 | FB_CH, IND.master_clip, 127]);
  const pad = byId['d1.pad2'];
  m.change('[Channel1]', 'hotcue_2_status', 1);
  assert.deepEqual(m.sent.at(-1), [0x90 | pad.ch, pad.num, 127]);
  m.sent.length = 0; m.press('d1.pm_beatloop');
  assert.ok(m.sent.some((s) => s[1] === byId['d1.pm_beatloop'].num && s[2] === 127), 'mode button lights');
  assert.ok(m.sent.some((s) => s[1] === pad.num && s[2] === 0), 'hot cue light cleared in loop mode');
  m.sent.length = 0; m.S.shutdown();
  assert.ok(m.sent.length > 0 && m.sent.every((s) => s[2] === 0));
});
